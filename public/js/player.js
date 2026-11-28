import { connect, isLocal } from "./backend.js";
import { EVENT_TITLE } from "./config.js";
import { SHAPES, esc, fmt, setPill, localBanner } from "./ui.js";

const $app = document.getElementById("app");
const SESSION_KEY = "cicquiz-player-game";
localBanner(isLocal);

const DOTS = `<div class="dots"><span></span><span></span><span></span></div>`;

let api;
try {
  api = await connect();
} catch (e) {
  console.error(e);
  $app.innerHTML = `<div class="center"><h2>No se pudo conectar</h2><p class="muted">Revisá tu conexión y recargá la página.</p></div>`;
  throw e;
}

let code = null;
let game = null;
let me = null;
let answers = {};
let sending = false;

/* ------------------------------------------------------------ ingreso */
function joinForm(prefill = "", error = "") {
  setPill("");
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
  document.getElementById("join").onsubmit = async (ev) => {
    ev.preventDefault();
    const c = $code.value.trim();
    const name = $name.value.trim().replace(/\s+/g, " ").slice(0, 20);
    const err = document.getElementById("err");
    if (!/^\d{4}$/.test(c)) return (err.textContent = "El código tiene 4 números.");
    if (!name) return (err.textContent = "Escribí tu nombre.");
    ev.submitter && (ev.submitter.disabled = true);
    try {
      const g = await api.getGame(c);
      if (!g) throw new Error("No encontramos esa partida. Revisá el código.");
      if (g.state === "end") throw new Error("Esa partida ya terminó.");
      const existing = await api.getPlayer(c, api.uid);
      if (!existing) await api.joinGame(c, name);
      enter(c);
    } catch (e) {
      err.textContent = e.message || "No se pudo entrar.";
      ev.submitter && (ev.submitter.disabled = false);
    }
  };
}

function enter(c) {
  code = c;
  sessionStorage.setItem(SESSION_KEY, c);
  answers = JSON.parse(sessionStorage.getItem(`cicquiz-ans-${c}`) || "{}");
  api.watchGame(c, (g) => {
    game = g;
    render();
  });
  api.watchPlayer(c, api.uid, (p) => {
    me = p;
    render();
  });
}

/* ------------------------------------------------------------ pantallas */
let lastKey = "";
function render() {
  if (!game || !me) {
    if (game === null && code) {
      $app.innerHTML = `<div class="center"><h2>La partida ya no existe</h2></div>`;
    }
    return;
  }
  setPill(`${me.name} · ${fmt(me.score)} pts`);
  const key = JSON.stringify([game.state, game.qIndex, me.last?.q, answers[game.qIndex]]);
  if (key === lastKey) return;
  lastKey = key;

  const q = game.qIndex;
  switch (game.state) {
    case "lobby":
      return screen(`
        <span class="eyebrow">Ya estás adentro</span>
        <h1 style="font-size:40px">¡Hola, ${esc(me.name)}!</h1>
        <p class="muted">Mirá la pantalla, en un ratito arrancamos.</p>${DOTS}`);

    case "question":
      if (answers[q] != null) return answeredScreen(answers[q]);
      return questionScreen();

    case "closed":
      return screen(`<h1 style="font-size:44px">¡Tiempo!</h1><p class="muted">Calculando puntajes…</p>${DOTS}`);

    case "reveal":
    case "ranking":
      if (me.last?.q !== q) return screen(`<p class="muted">Calculando puntajes…</p>${DOTS}`);
      return resultScreen();

    case "end":
      return screen(`
        <span class="eyebrow">Terminó el juego</span>
        <h1 style="font-size:40px">${me.rank === 1 ? "¡Ganaste! 🏆" : me.rank <= 3 ? "¡Podio! 🎉" : "¡Gracias por jugar!"}</h1>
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
    <div class="opts full">${q.options
      .map(
        (o, i) => `<button class="opt c${i}" data-i="${i}"><span class="shape">${SHAPES[i]}</span><span>${esc(o)}</span></button>`
      )
      .join("")}</div>`;
  $app.querySelectorAll("button.opt").forEach((b) => (b.onclick = () => answer(Number(b.dataset.i))));
}

async function answer(choice) {
  if (sending) return;
  sending = true;
  const q = game.qIndex;
  $app.querySelectorAll("button.opt").forEach((b) => {
    b.disabled = true;
    if (Number(b.dataset.i) !== choice) b.classList.add("dim");
  });
  try {
    await api.submitAnswer(code, q, choice);
    answers[q] = choice;
  } catch (e) {
    console.warn(e);
    answers[q] = -1; // llegó tarde o ya había respondido
  }
  sessionStorage.setItem(`cicquiz-ans-${code}`, JSON.stringify(answers));
  sending = false;
  render();
}

function answeredScreen(choice) {
  if (choice < 0) {
    return screen(`<h1 style="font-size:36px">Uy, se terminó el tiempo</h1><p class="muted">Esperá la próxima pregunta.</p>`);
  }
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
const params = new URLSearchParams(location.search);
const urlCode = params.get("code") || "";
const savedCode = sessionStorage.getItem(SESSION_KEY);

async function boot() {
  const c = savedCode || urlCode;
  if (c) {
    const [g, p] = await Promise.all([api.getGame(c), api.getPlayer(c, api.uid)]).catch(() => []);
    if (g && p && g.state !== "end") return enter(c);
  }
  joinForm(urlCode);
}
boot();
