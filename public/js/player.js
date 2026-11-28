import { connectGame } from "./live.js";
import { EVENT_TITLE, SHAPES, esc, fmt, setPill } from "./ui.js";

const $app = document.getElementById("app");
const SESSION_KEY = "cicquiz-player";
const DOTS = `<div class="dots"><span></span><span></span><span></span></div>`;

// Identificador de este dispositivo (sobrevive a recargar la página).
let pid = sessionStorage.getItem("cicquiz-pid");
if (!pid) {
  pid = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
  sessionStorage.setItem("cicquiz-pid", pid);
}

let conn = null;
let session = null; // { code, name }
let game = null;
let me = null;
let pending = null; // respuesta enviada que el servidor todavía no confirmó
let lastKey = "";

/* ------------------------------------------------------------ ingreso */
function joinForm(prefill = "", error = "") {
  setPill("");
  lastKey = "";
  $app.innerHTML = `
    <form class="center" id="join" autocomplete="off">
      <span class="eyebrow">${esc(EVENT_TITLE)}</span>
      <h1 style="font-size:40px">¡A jugar!</h1>
      <div class="stack">
        <input class="field code" id="code" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="Código" value="${esc(prefill)}" required>
        <input class="field" id="name" maxlength="20" placeholder="Tu nombre" required>
        <button class="btn lg" type="submit">Entrar</button>
      </div>
      <p class="err" id="err">${esc(error)}</p>
    </form>`;
  const $code = document.getElementById("code");
  const $name = document.getElementById("name");
  (prefill ? $name : $code).focus();
  document.getElementById("join").onsubmit = (ev) => {
    ev.preventDefault();
    const code = $code.value.trim();
    const name = $name.value.trim().replace(/\s+/g, " ").slice(0, 20);
    const err = document.getElementById("err");
    if (!/^\d{4}$/.test(code)) return (err.textContent = "El código tiene 4 números.");
    if (!name) return (err.textContent = "Escribí tu nombre.");
    $app.innerHTML = `<div class="center">${DOTS}</div>`;
    enter({ code, name });
  };
}

function enter(s) {
  session = s;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  conn?.close();
  conn = connectGame(s.code, { role: "player", pid }, {
    onState: (msg) => {
      game = msg.game;
      me = msg.me;
      if (!me) {
        if (game.state === "end") return leave("Esa partida ya terminó.");
        return conn.send({ t: "join", name: s.name });
      }
      if (me.answered != null || game.state !== "question") pending = null;
      render();
    },
    onError: () => leave("No encontramos esa partida. Revisá el código."),
  });
}

function leave(error) {
  conn?.close();
  conn = null;
  sessionStorage.removeItem(SESSION_KEY);
  joinForm(session?.code || "", error);
}

/* ------------------------------------------------------------ pantallas */
function render() {
  setPill(`${me.name} · ${fmt(me.score)} pts`);
  const answered = me.answered ?? pending;
  const key = JSON.stringify([game.state, game.qIndex, me.last?.q, answered]);
  if (key === lastKey) return;
  lastKey = key;

  switch (game.state) {
    case "lobby":
      return screen(`
        <span class="eyebrow">Ya estás adentro</span>
        <h1 style="font-size:40px">¡Hola, ${esc(me.name)}!</h1>
        <p class="muted">Mirá la pantalla, en un ratito arrancamos.</p>${DOTS}`);

    case "question":
      return answered != null ? answeredScreen(answered) : questionScreen();

    case "reveal":
    case "ranking":
      return me.last?.q === game.qIndex ? resultScreen() : screen(`<p class="muted">Calculando puntajes…</p>${DOTS}`);

    case "end":
      return screen(`
        <span class="eyebrow">Terminó el juego</span>
        <h1 style="font-size:40px">${me.rank === 1 ? "¡Ganaste! 🏆" : me.rank && me.rank <= 3 ? "¡Podio! 🎉" : "¡Gracias por jugar!"}</h1>
        <div class="card stack" style="align-items:center">
          <span class="muted">Quedaste en el puesto</span>
          <span class="stat">#${me.rank ?? "–"}</span>
          <span class="muted">con ${fmt(me.score)} puntos</span>
        </div>`);
  }
}

function screen(html) {
  $app.innerHTML = `<div class="center">${html}</div>`;
}

function questionScreen() {
  const q = game.question;
  $app.innerHTML = `
    <p class="qsmall">${esc(q.text)}</p>
    <div class="opts full${q.options.length === 2 ? " two" : ""}">${q.options
      .map((o, i) => `<button class="opt c${i}" data-i="${i}"><span class="shape">${SHAPES[i]}</span><span>${esc(o)}</span></button>`)
      .join("")}</div>`;
  $app.querySelectorAll("button.opt").forEach(
    (b) =>
      (b.onclick = () => {
        pending = Number(b.dataset.i);
        conn.send({ t: "answer", q: game.qIndex, choice: pending });
        render();
      })
  );
}

function answeredScreen(choice) {
  screen(`
    <div class="big-shape c${choice}">${SHAPES[choice]}</div>
    <h1 style="font-size:36px">¡Respuesta enviada!</h1>
    <p class="muted">A ver si acertaste…</p>${DOTS}`);
}

function resultScreen() {
  const l = me.last;
  const kind = l.choice == null ? "none" : l.correct ? "ok" : "bad";
  const title = { ok: "¡Correcto!", bad: "Incorrecto", none: "No respondiste" }[kind];
  const icon = { ok: "✓", bad: "✕", none: "…" }[kind];
  const correctText = game.question?.options?.[game.correct];
  screen(`
    <div class="result ${kind}">
      <div class="icon">${icon}</div>
      <h2>${title}</h2>
      <span class="plus">+${fmt(l.points)}</span>
    </div>
    ${kind !== "ok" && correctText ? `<p class="muted">La correcta era: <b>${esc(correctText)}</b></p>` : ""}
    <div class="card stack" style="align-items:center">
      <span class="muted">Vas en el puesto</span>
      <span class="stat">#${me.rank} <small class="muted" style="font-size:18px">de ${me.of}</small></span>
      <span class="muted">${fmt(me.score)} puntos en total</span>
    </div>`);
}

/* ------------------------------------------------------------ arranque */
const urlCode = new URLSearchParams(location.search).get("code") || "";
const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
if (saved && (!urlCode || urlCode === saved.code)) enter(saved);
else joinForm(urlCode);
