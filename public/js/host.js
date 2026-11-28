import { connect, isLocal } from "./backend.js";
import { QUESTIONS } from "./questions.js";
import { SECONDS_PER_QUESTION, EVENT_TITLE } from "./config.js";
import { SHAPES, esc, fmt, setPill, localBanner, leaderboard } from "./ui.js";

const $app = document.getElementById("app");
const HOST_KEY = "cicquiz-host-game";
localBanner(isLocal);

let api;
try {
  api = await connect();
} catch (e) {
  fatal(e);
}

let code = null;
let game = null;
let players = [];
let answeredCount = 0;
let unsubs = [];
let viewKey = "";
let timer = null;
let deadline = 0;
let deadlineQ = -1;
let closingQ = -1;
let ansUnsub = null;
let busy = false;

const secondsFor = (q) => QUESTIONS[q]?.seconds || SECONDS_PER_QUESTION;
const joinUrl = () => new URL(`./?code=${code}`, location.href).href;

/* ------------------------------------------------------------ inicio */
async function startScreen() {
  const saved = localStorage.getItem(HOST_KEY);
  let resumable = null;
  if (saved) {
    const g = await api.getGame(saved).catch(() => null);
    if (g && g.hostUid === api.uid && g.state !== "end") resumable = saved;
  }
  $app.innerHTML = `
    <div class="center">
      <span class="eyebrow">Pantalla del presentador</span>
      <h1 class="hero">${esc(EVENT_TITLE)}</h1>
      <p class="muted">${QUESTIONS.length} preguntas · ${SECONDS_PER_QUESTION} segundos cada una</p>
      <div class="row">
        <button class="btn lg" id="new">Crear partida</button>
        ${resumable ? `<button class="btn lg ghost" id="resume">Retomar partida ${resumable}</button>` : ""}
      </div>
      <p class="err" id="err"></p>
    </div>`;
  document.getElementById("new").onclick = createGame;
  if (resumable) document.getElementById("resume").onclick = () => open(resumable);
}

async function createGame() {
  if (busy) return;
  busy = true;
  try {
    let c;
    for (let i = 0; i < 20; i++) {
      c = String(Math.floor(1000 + Math.random() * 9000));
      if (!(await api.getGame(c))) break;
    }
    await api.createGame(c, {
      hostUid: api.uid,
      title: EVENT_TITLE,
      state: "lobby",
      qIndex: -1,
      total: QUESTIONS.length,
      top: [],
    });
    localStorage.setItem(HOST_KEY, c);
    open(c);
  } catch (e) {
    document.getElementById("err").textContent = "No se pudo crear la partida: " + e.message;
  } finally {
    busy = false;
  }
}

function open(c) {
  code = c;
  unsubs.forEach((u) => u());
  unsubs = [
    api.watchGame(code, (g) => {
      game = g;
      render();
    }),
    api.watchPlayers(code, (ps) => {
      players = ps;
      render();
    }),
  ];
}

/* ------------------------------------------------------------ render */
function render() {
  if (!game) return;
  setPill(`Código ${code} · ${players.length} ${players.length === 1 ? "jugador" : "jugadores"}`);
  const key = `${game.state}:${game.qIndex}`;
  const fresh = key !== viewKey;
  viewKey = key;
  if (game.state !== "question") stopTimer();

  switch (game.state) {
    case "lobby": return fresh ? lobby() : updateRoster();
    case "question": return fresh ? question() : updateAnswered();
    case "closed": return fresh && calculating();
    case "reveal": return fresh && reveal();
    case "ranking": return fresh && ranking();
    case "end": return fresh && finale();
  }
}

let qrSvg = "";
function lobby() {
  if (!qrSvg && window.qrcode) {
    const qr = window.qrcode(0, "M");
    qr.addData(joinUrl());
    qr.make();
    qrSvg = qr.createSvgTag(6, 0);
  }
  $app.innerHTML = `
    <div class="lobby">
      <div class="card joinbox">
        <span class="eyebrow">Entrá desde el celular</span>
        <div class="qr">${qrSvg}</div>
        <p class="url">${esc(joinUrl().replace(/^https?:\/\//, "").replace(/\?.*$/, ""))}</p>
        <p class="muted">Código de la partida</p>
        <div class="gamecode">${code}</div>
      </div>
      <div class="card roster">
        <div class="head">
          <h2>Jugadores</h2>
          <span class="stat" id="count">0</span>
        </div>
        <div class="chips" id="chips"></div>
        <div style="flex:1"></div>
        <button class="btn lg" id="go">Empezar</button>
      </div>
    </div>`;
  document.getElementById("go").onclick = nextQuestion;
  updateRoster();
}

function updateRoster() {
  const chips = document.getElementById("chips");
  if (!chips) return;
  document.getElementById("count").textContent = players.length;
  const sorted = [...players].sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0));
  chips.innerHTML = sorted.length
    ? sorted.map((p) => `<span class="chip">${esc(p.name)}</span>`).join("")
    : `<p class="muted">Esperando que se sume gente…</p>`;
  document.getElementById("go").disabled = players.length === 0;
}

function optsHtml(options, { correct = null, counts = null } = {}) {
  return `<div class="opts">${options
    .map((o, i) => {
      const dim = correct != null && i !== correct ? " dim" : "";
      const tick = correct === i ? `<span class="tick">✓</span>` : "";
      const n = counts ? `<span class="count">${counts[i] ?? 0}</span>` : "";
      return `<div class="opt c${i}${dim}"><span class="shape">${SHAPES[i]}</span><span>${esc(o)}</span>${n}${tick}</div>`;
    })
    .join("")}</div>`;
}

function qHeader(label) {
  return `<div class="qhead"><span class="eyebrow">Pregunta ${game.qIndex + 1} de ${game.total}</span>${label || ""}</div>`;
}

function question() {
  const q = game.question;
  $app.innerHTML = `
    ${qHeader(`<button class="btn ghost" id="skip">Cerrar ya</button>`)}
    <h2 class="qtext">${esc(q.text)}</h2>
    <div class="qmid">
      <div class="timer" id="timer"><span id="secs">${q.seconds}</span></div>
      <div class="answered"><b id="ans">0</b><span class="muted">respuestas</span></div>
    </div>
    ${optsHtml(q.options)}`;
  document.getElementById("skip").onclick = () => closeQuestion();

  const qi = game.qIndex;
  answeredCount = 0;
  if (ansUnsub) ansUnsub();
  ansUnsub = api.watchAnswerCount(code, qi, (n) => {
    if (game.qIndex !== qi) return;
    answeredCount = n;
    updateAnswered();
  });
  // Si se retoma la partida a mitad de pregunta, el tiempo sale de la hora de inicio.
  if (deadlineQ !== qi) deadline = (game.startedAt || Date.now()) + q.seconds * 1000;
  startTimer(q.seconds);
}

function updateAnswered() {
  const el = document.getElementById("ans");
  if (el) el.textContent = `${answeredCount}/${players.length}`;
  if (game.state === "question" && players.length > 0 && answeredCount >= players.length) {
    setTimeout(() => closeQuestion(), 600);
  }
}

function startTimer(total) {
  stopTimer();
  const tick = () => {
    const leftMs = Math.max(0, deadline - Date.now());
    const secs = document.getElementById("secs");
    const ring = document.getElementById("timer");
    if (secs) secs.textContent = Math.ceil(leftMs / 1000);
    if (ring) ring.style.setProperty("--p", leftMs / (total * 1000));
    if (leftMs <= 0) closeQuestion();
  };
  timer = setInterval(tick, 200);
  tick();
}
function stopTimer() {
  clearInterval(timer);
  timer = null;
}

function calculating() {
  $app.innerHTML = `<div class="center"><h1 class="hero">¡Tiempo!</h1><div class="dots"><span></span><span></span><span></span></div></div>`;
}

function reveal() {
  const q = QUESTIONS[game.qIndex];
  const counts = game.counts || [0, 0, 0, 0];
  const max = Math.max(1, ...counts);
  const last = game.qIndex + 1 >= game.total;
  $app.innerHTML = `
    ${qHeader(`<span class="muted">${game.answered ?? 0} de ${players.length} respondieron</span>`)}
    <h2 class="qtext" style="margin-bottom:18px">${esc(q.text)}</h2>
    <div class="bars">${q.options
      .map(
        (_, i) => `<div class="bar c${i}${i === game.correct ? "" : " dim"}">
          <span class="n">${counts[i] ?? 0}</span>
          <div class="track"><div class="fill" style="height:0%" data-h="${((counts[i] ?? 0) / max) * 100}"></div></div>
        </div>`
      )
      .join("")}</div>
    ${optsHtml(q.options, { correct: game.correct })}
    <div class="footer-actions">
      <button class="btn ghost" id="next">${last ? "Ver resultados finales" : "Siguiente pregunta"}</button>
      <button class="btn lg" id="rank">Ver ranking</button>
    </div>`;
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      document.querySelectorAll(".fill").forEach((f) => (f.style.height = Math.max(4, f.dataset.h) + "%"))
    )
  );
  document.getElementById("rank").onclick = () => api.updateGame(code, { state: "ranking" });
  document.getElementById("next").onclick = nextQuestion;
}

function ranking() {
  const last = game.qIndex + 1 >= game.total;
  $app.innerHTML = `
    <div class="center">
      <span class="eyebrow">Después de la pregunta ${game.qIndex + 1} de ${game.total}</span>
      <h1 class="hero">Ranking</h1>
      ${leaderboard(game.top, 5)}
      <button class="btn lg" id="next">${last ? "Ver resultados finales" : "Siguiente pregunta"}</button>
    </div>`;
  document.getElementById("next").onclick = nextQuestion;
}

function finale() {
  const top = game.top || [];
  const step = (p, cls, c) =>
    p
      ? `<div class="step ${cls}"><div class="pname">${esc(p.name)}</div><div class="ppts">${fmt(p.score)} pts</div>
         <div class="block ${c}">${cls.slice(1)}</div></div>`
      : `<div class="step ${cls}"></div>`;
  $app.innerHTML = `
    <div class="center">
      <span class="eyebrow">${esc(EVENT_TITLE)}</span>
      <h1 class="hero">¡Gracias por jugar!</h1>
      <div class="podium">${step(top[1], "p2", "c1")}${step(top[0], "p1", "c0")}${step(top[2], "p3", "c3")}</div>
      ${top.length > 3 ? leaderboard(top.slice(3).map((p) => ({ ...p })), 7) : ""}
      <button class="btn ghost" id="again">Nueva partida</button>
    </div>`;
  document.getElementById("again").onclick = () => {
    localStorage.removeItem(HOST_KEY);
    unsubs.forEach((u) => u());
    unsubs = [];
    game = null;
    code = null;
    qrSvg = "";
    viewKey = "";
    setPill("");
    startScreen();
  };
}

/* ------------------------------------------------------------ acciones */
async function nextQuestion() {
  if (busy) return;
  busy = true;
  try {
    const q = game.qIndex + 1;
    if (q >= QUESTIONS.length) {
      await api.updateGame(code, { state: "end" });
      return;
    }
    const Q = QUESTIONS[q];
    deadline = Date.now() + secondsFor(q) * 1000;
    deadlineQ = q;
    await api.startQuestion(code, q, { text: Q.text, options: Q.options, seconds: secondsFor(q) });
  } finally {
    busy = false;
  }
}

async function closeQuestion() {
  if (!game || game.state !== "question" || closingQ === game.qIndex) return;
  const qi = game.qIndex;
  closingQ = qi;
  stopTimer();
  await api.updateGame(code, { state: "closed" });

  const Q = QUESTIONS[qi];
  const limit = secondsFor(qi) * 1000;
  const fresh = await api.getGame(code);
  const startedAt = fresh.startedAt;
  const answers = await api.fetchAnswers(code, qi);

  const counts = Q.options.map(() => 0);
  const byPlayer = {};
  for (const a of answers) {
    counts[a.choice] = (counts[a.choice] || 0) + 1;
    const elapsed = Math.max(0, (a.at ?? startedAt + limit) - startedAt);
    const ok = a.choice === Q.correct;
    const points = ok ? Math.round(1000 - 500 * Math.min(1, elapsed / limit)) : 0;
    byPlayer[a.pid] = { choice: a.choice, correct: ok, points };
  }

  const scored = players.map((p) => {
    const r = byPlayer[p.id] || { choice: null, correct: false, points: 0 };
    return { id: p.id, name: p.name, score: (p.score || 0) + r.points, last: { q: qi, ...r } };
  });
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0;
  scored.forEach((p, i) => {
    if (i === 0 || p.score !== scored[i - 1].score) rank = i + 1;
    p.rank = rank;
  });

  const patches = {};
  scored.forEach((p) => (patches[p.id] = { score: p.score, rank: p.rank, last: p.last, of: scored.length }));
  await api.updatePlayers(code, patches);

  await api.updateGame(code, {
    state: "reveal",
    correct: Q.correct,
    counts,
    answered: answers.length,
    top: scored.slice(0, 10).map(({ name, score, rank }) => ({ name, score, rank })),
  });
}

function fatal(e) {
  console.error(e);
  $app.innerHTML = `<div class="center"><h2>No se pudo conectar</h2><p class="muted">${esc(e.message)}</p></div>`;
  throw e;
}

await startScreen();
