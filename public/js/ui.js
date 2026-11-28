export const SHAPES = ["▲", "◆", "●", "■"];

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

export const fmt = (n) => Number(n || 0).toLocaleString("es-AR");

export function setPill(text) {
  const el = document.getElementById("who");
  if (el) el.textContent = text || "";
}

export function localBanner(isLocal) {
  if (!isLocal) return;
  const b = document.createElement("div");
  b.className = "local-banner";
  b.textContent = "Modo prueba local: abrí varias pestañas en esta compu para simular jugadores.";
  document.body.prepend(b);
}

export function leaderboard(top = [], limit = 5) {
  if (!top.length) return `<p class="muted">Todavía no hay puntajes.</p>`;
  return `<ol class="board">${top
    .slice(0, limit)
    .map(
      (p, i) => `<li style="--i:${i}"><span class="pos">${p.rank ?? i + 1}</span>
        <span class="name">${esc(p.name)}</span><span class="pts">${fmt(p.score)}</span></li>`
    )
    .join("")}</ol>`;
}
