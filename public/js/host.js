import { connectGame } from "./live.js";
import { EVENT_TITLE, SHAPES, esc, fmt, setPill, leaderboard } from "./ui.js";

const $app = document.getElementById("app");
const HOST_KEY = "cicquiz-host";

let conn = null;
let code = null;
let game = null;
let host = { players: [], answeredNow: 0 };
let viewKey = "";
let timer = null;
let qrSvg = "";

const joinUrl = () => new URL(`./?code=${code}`, location.href).href;
const send = (t) => conn?.send({ t });

/* ------------------------------------------------------------ inicio */
function startScreen(error = "") {
  const saved = JSON.parse(localStorage.getItem(HOST_KEY) || "null");
  $app.innerHTML = `
    <div class="center">
      <span class="eyebrow">Pantalla del presentador</span>
      <h1 class="hero">${esc(EVENT_TITLE)}</h1>
      <div class="row">
        <button class="btn lg" id="new">Crear partida</button>
        ${saved ? `<button class="btn lg ghost" id="resume">Retomar partida ${esc(saved.code)}</button>` : ""}
      </div>
      <p class="err">${esc(error)}</p>
    </div>`;
  document.getElementById("new").onclick = createGame;
  if (saved) document.getElementById("resume").onclick = () => open(saved.code, saved.hostToken);
}

async function createGame(ev) {
  ev.target.disabled = true;
  try {
    const res = await fetch("/api/new", { method: "POST" });
    if (!res.ok) throw new Error(await res.text());
    const { code: c, hostToken } = await res.json();
    localStorage.setItem(HOST_KEY, JSON.stringify({ code: c, hostToken }));
    open(c, hostToken);
  } catch (e) {
    startScreen("No se pudo crear la partida: " + e.message);
  }
}

function open(c, token) {
  code = c;
  qrSvg = "";
  viewKey = "";
  conn = connectGame(c, { role: "host", token }, {
    onState: (msg) => {
      game = msg.game;
      host = msg.host;
      render();
    },
    onError: () => {
      localStorage.removeItem(HOST_KEY);
      startScreen("Esa partida ya no existe. Creá una nueva.");
    },
  });
}

/* ------------------------------------------------------------ render */
function render() {
  const n = host.players.length;
  setPill(`Código ${code} · ${n} ${n === 1 ? "jugador" : "jugadores"}`);
  const key = `${game.state}:${game.qIndex}`;
  const fresh = key !== viewKey;
  viewKey = key;
  if (game.state !== "question") stopTimer();

  switch (game.state) {
    case "lobby": return fresh ? lobby() : updateRoster();
    case "question": return fresh ? question() : updateAnswered();
    case "reveal": return fresh && reveal();
    case "ranking": return fresh && ranking();
    case "end": return fresh && finale();
  }
}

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
        <div class="head"><h2>Jugadores</h2><span class="stat" id="count">0</span></div>
        <div class="chips" id="chips"></div>
        <div style="flex:1"></div>
        <button class="btn lg" id="go">Empezar</button>
      </div>
    </div>`;
  document.getElementById("go").onclick = () => send("next");
  updateRoster();
}

let shownPlayers = 0;
function updateRoster() {
  const chips = document.getElementById("chips");
  if (!chips) return;
  const names = host.players;
  document.getElementById("count").textContent = names.length;
  document.getElementById("go").disabled = names.length === 0;
  if (!names.length) {
    shownPlayers = 0;
    chips.innerHTML = `<p class="muted">Esperando que se sume gente…</p>`;
    return;
  }
  if (shownPlayers === 0 || shownPlayers > names.length) chips.innerHTML = "";
  // Agrega solo los nuevos, para que la animación no se repita con cada ingreso.
  chips.insertAdjacentHTML(
    "beforeend",
    names.slice(chips.children.length).map((n) => `<span class="chip">${esc(n)}</span>`).join("")
  );
  shownPlayers = names.length;
}

function optsHtml(options, correct = null) {
  return `<div class="opts">${options
    .map((o, i) => {
      const dim = correct != null && i !== correct ? " dim" : "";
      const tick = correct === i ? `<span class="tick">✓</span>` : "";
      return `<div class="opt c${i}${dim}"><span class="shape">${SHAPES[i]}</span><span>${esc(o)}</span>${tick}</div>`;
    })
    .join("")}</div>`;
}

const qHeader = (right = "") =>
  `<div class="qhead"><span class="eyebrow">Pregunta ${game.qIndex + 1} de ${game.total}</span>${right}</div>`;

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
  document.getElementById("skip").onclick = () => send("close");
  updateAnswered();
  startTimer(q.seconds);
}

function updateAnswered() {
  const el = document.getElementById("ans");
  if (el) el.textContent = `${host.answeredNow}/${host.players.length}`;
}

function startTimer(total) {
  stopTimer();
  const tick = () => {
    const leftMs = Math.max(0, game.endsAt - conn.serverNow());
    const secs = document.getElementById("secs");
    const ring = document.getElementById("timer");
    if (secs) secs.textContent = Math.ceil(leftMs / 1000);
    if (ring) ring.style.setProperty("--p", leftMs / (total * 1000));
  };
  timer = setInterval(tick, 200);
  tick();
}
function stopTimer() {
  clearInterval(timer);
  timer = null;
}

const nextLabel = () => (game.qIndex + 1 >= game.total ? "Ver resultados finales" : "Siguiente pregunta");

function reveal() {
  const q = game.question;
  const counts = game.counts || [];
  const max = Math.max(1, ...counts);
  $app.innerHTML = `
    ${qHeader(`<span class="muted">${game.answered} de ${game.playerCount} respondieron</span>`)}
    <h2 class="qtext" style="margin-bottom:18px">${esc(q.text)}</h2>
    <div class="bars" style="grid-template-columns:repeat(${q.options.length},1fr)">${q.options
      .map(
        (_, i) => `<div class="bar c${i}${i === game.correct ? "" : " dim"}">
          <span class="n">${counts[i] ?? 0}</span>
          <div class="track"><div class="fill" style="height:0%" data-h="${((counts[i] ?? 0) / max) * 100}"></div></div>
        </div>`
      )
      .join("")}</div>
    ${optsHtml(q.options, game.correct)}
    <div class="footer-actions">
      <button class="btn ghost" id="next">${nextLabel()}</button>
      <button class="btn lg" id="rank">Ver ranking</button>
    </div>`;
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      document.querySelectorAll(".fill").forEach((f) => (f.style.height = Math.max(4, f.dataset.h) + "%"))
    )
  );
  document.getElementById("rank").onclick = () => send("ranking");
  document.getElementById("next").onclick = () => send("next");
}

function ranking() {
  $app.innerHTML = `
    <div class="center">
      <span class="eyebrow">Después de la pregunta ${game.qIndex + 1} de ${game.total}</span>
      <h1 class="hero">Ranking</h1>
      ${leaderboard(game.top, 5)}
      <button class="btn lg" id="next">${nextLabel()}</button>
    </div>`;
  document.getElementById("next").onclick = () => send("next");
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
      ${top.length > 3 ? leaderboard(top.slice(3), 7) : ""}
      <button class="btn ghost" id="again">Nueva partida</button>
    </div>`;
  document.getElementById("again").onclick = () => {
    localStorage.removeItem(HOST_KEY);
    conn.close();
    conn = null;
    setPill("");
    startScreen();
  };
}

startScreen();
