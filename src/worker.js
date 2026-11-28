// Servidor del quiz: un Worker de Cloudflare que sirve las páginas de /public
// y un Durable Object por partida que mantiene el estado y las conexiones en vivo.
import { DurableObject } from "cloudflare:workers";
import { QUESTIONS, SECONDS_PER_QUESTION } from "./questions.js";

const GAME_TTL_MS = 12 * 60 * 60 * 1000; // un código se puede reusar 12 h después de creado

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/new" && request.method === "POST") {
      for (let i = 0; i < 25; i++) {
        const code = String(1000 + Math.floor(Math.random() * 9000));
        const res = await gameStub(env, code).fetch("https://game/init", { method: "POST" });
        if (res.ok) {
          const { hostToken } = await res.json();
          return Response.json({ code, hostToken });
        }
      }
      return new Response("No hay códigos libres, probá de nuevo.", { status: 503 });
    }

    const ws = url.pathname.match(/^\/ws\/(\d{4})$/);
    if (ws) {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Se esperaba un WebSocket", { status: 426 });
      }
      return gameStub(env, ws[1]).fetch(request);
    }

    return new Response("No encontrado", { status: 404 });
  },
};

const gameStub = (env, code) => env.GAMES.get(env.GAMES.idFromName(code));
const secondsFor = (q) => QUESTIONS[q]?.seconds || SECONDS_PER_QUESTION;

export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.g = (await ctx.storage.get("g")) || null;
    });
  }

  save() {
    return this.ctx.storage.put("g", this.g);
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/init") {
      const g = this.g;
      if (g && g.state !== "end" && Date.now() - g.createdAt < GAME_TTL_MS) {
        return new Response("Código en uso", { status: 409 });
      }
      await this.ctx.storage.deleteAll();
      this.g = {
        hostToken: crypto.randomUUID(),
        createdAt: Date.now(),
        state: "lobby",
        qIndex: -1,
        total: QUESTIONS.length,
        players: {},
        answers: {},
        top: [],
      };
      await this.save();
      return Response.json({ hostToken: this.g.hostToken });
    }

    // Conexión en vivo de un presentador o un jugador.
    const role = url.searchParams.get("role");
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);

    const fail = (reason) => {
      server.send(JSON.stringify({ t: "error", reason }));
      server.close(4000, reason);
      return new Response(null, { status: 101, webSocket: client });
    };

    if (!this.g) return fail("notfound");
    if (role === "host") {
      if (url.searchParams.get("token") !== this.g.hostToken) return fail("forbidden");
      server.serializeAttachment({ role: "host" });
    } else {
      const pid = url.searchParams.get("pid") || "";
      if (!/^[a-z0-9]{8,32}$/.test(pid)) return fail("badpid");
      server.serializeAttachment({ role: "player", pid });
    }
    this.sendTo(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (!this.g) return;
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const who = ws.deserializeAttachment() || {};
    const g = this.g;

    if (who.role === "host") {
      switch (msg.t) {
        case "next": return this.nextQuestion();
        case "close": return g.state === "question" && this.closeQuestion();
        case "ranking":
          if (g.state === "reveal") {
            g.state = "ranking";
            await this.save();
            this.broadcast();
          }
          return;
      }
      return;
    }

    if (who.role === "player") {
      const pid = who.pid;
      if (msg.t === "join") {
        const name = String(msg.name || "").trim().replace(/\s+/g, " ").slice(0, 20);
        if (!name) return;
        if (!g.players[pid]) {
          g.players[pid] = { name, score: 0, joinedAt: Date.now() };
          await this.save();
        }
        this.sendTo(ws);
        this.sendToHosts();
        return;
      }
      if (msg.t === "answer") {
        const choice = Number(msg.choice);
        const q = QUESTIONS[g.qIndex];
        if (
          g.state !== "question" ||
          msg.q !== g.qIndex ||
          !g.players[pid] ||
          g.answers[pid] ||
          !Number.isInteger(choice) ||
          choice < 0 ||
          choice >= q.options.length
        ) {
          return this.sendTo(ws);
        }
        g.answers[pid] = { choice, at: Date.now() };
        await this.save();
        this.sendTo(ws);
        this.sendToHosts();
        if (Object.keys(g.answers).length >= Object.keys(g.players).length) {
          await this.closeQuestion();
        }
      }
    }
  }

  async webSocketClose(ws, code) {
    try {
      ws.close(code === 1005 ? 1000 : code);
    } catch {}
  }

  async alarm() {
    if (this.g?.state === "question" && Date.now() >= this.g.endsAt - 100) {
      await this.closeQuestion();
    }
  }

  /* ---------------------------------------------------------- juego */
  async nextQuestion() {
    const g = this.g;
    if (!["lobby", "reveal", "ranking"].includes(g.state)) return;
    const q = g.qIndex + 1;
    if (q >= QUESTIONS.length) {
      g.state = "end";
    } else {
      const now = Date.now();
      Object.assign(g, {
        state: "question",
        qIndex: q,
        startedAt: now,
        endsAt: now + secondsFor(q) * 1000,
        answers: {},
        counts: null,
        correct: null,
        answered: 0,
      });
      await this.ctx.storage.setAlarm(g.endsAt);
    }
    await this.save();
    this.broadcast();
  }

  async closeQuestion() {
    const g = this.g;
    if (g.state !== "question") return;
    const Q = QUESTIONS[g.qIndex];
    const limit = secondsFor(g.qIndex) * 1000;
    const counts = Q.options.map(() => 0);

    for (const [pid, p] of Object.entries(g.players)) {
      const a = g.answers[pid];
      let last = { q: g.qIndex, choice: null, correct: false, points: 0 };
      if (a) {
        counts[a.choice]++;
        const ok = a.choice === Q.correct;
        const elapsed = Math.max(0, a.at - g.startedAt);
        const points = ok ? Math.round(1000 - 500 * Math.min(1, elapsed / limit)) : 0;
        last = { q: g.qIndex, choice: a.choice, correct: ok, points };
      }
      p.score += last.points;
      p.last = last;
    }

    const sorted = Object.values(g.players).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    sorted.forEach((p, i) => {
      p.rank = i > 0 && p.score === sorted[i - 1].score ? sorted[i - 1].rank : i + 1;
    });

    Object.assign(g, {
      state: "reveal",
      counts,
      correct: Q.correct,
      answered: Object.keys(g.answers).length,
      top: sorted.slice(0, 10).map(({ name, score, rank }) => ({ name, score, rank })),
    });
    await this.ctx.storage.deleteAlarm();
    await this.save();
    this.broadcast();
  }

  /* ---------------------------------------------------------- envíos */
  publicState() {
    const g = this.g;
    const Q = QUESTIONS[g.qIndex];
    return {
      state: g.state,
      qIndex: g.qIndex,
      total: g.total,
      question: Q ? { text: Q.text, options: Q.options, seconds: secondsFor(g.qIndex) } : null,
      endsAt: g.endsAt ?? null,
      serverNow: Date.now(),
      correct: g.correct ?? null,
      counts: g.counts ?? null,
      answered: g.answered ?? 0,
      top: g.top || [],
      playerCount: Object.keys(g.players).length,
    };
  }

  messageFor(ws, base) {
    const who = ws.deserializeAttachment() || {};
    const g = this.g;
    if (who.role === "host") {
      return {
        t: "state",
        game: base,
        host: {
          players: Object.values(g.players)
            .sort((a, b) => a.joinedAt - b.joinedAt)
            .map((p) => p.name),
          answeredNow: Object.keys(g.answers).length,
        },
      };
    }
    const me = g.players[who.pid];
    return {
      t: "state",
      game: base,
      me: me
        ? {
            name: me.name,
            score: me.score,
            rank: me.rank ?? null,
            of: Object.keys(g.players).length,
            last: me.last ?? null,
            answered: g.answers[who.pid]?.choice ?? null,
          }
        : null,
    };
  }

  send(ws, base) {
    try {
      ws.send(JSON.stringify(this.messageFor(ws, base)));
    } catch {}
  }

  sendTo(ws) {
    this.send(ws, this.publicState());
  }

  sendToHosts() {
    const base = this.publicState();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.deserializeAttachment()?.role === "host") this.send(ws, base);
    }
  }

  broadcast() {
    const base = this.publicState();
    for (const ws of this.ctx.getWebSockets()) this.send(ws, base);
  }
}
