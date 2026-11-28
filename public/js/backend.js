// Capa de datos. Usa Firestore si hay configuración de Firebase;
// si no, un modo local (localStorage + BroadcastChannel) para probar en una sola compu.
import { firebaseConfig } from "./config.js";

export const isLocal = !firebaseConfig.projectId;

export function connect() {
  return isLocal ? localBackend() : firebaseBackend();
}

/* ---------------------------------------------------------------- Firebase */
async function firebaseBackend() {
  const base = "https://www.gstatic.com/firebasejs/10.12.2/";
  const { initializeApp } = await import(base + "firebase-app.js");
  const A = await import(base + "firebase-auth.js");
  const F = await import(base + "firebase-firestore.js");

  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app);
  const { user } = await A.signInAnonymously(auth);
  const uid = user.uid;
  const db = F.getFirestore(app);

  const gref = (c) => F.doc(db, "games", c);
  const pref = (c, u) => F.doc(db, "games", c, "players", u);
  const answersQ = (c, q) =>
    F.query(F.collection(db, "games", c, "answers"), F.where("q", "==", q));
  const ms = (t) => (t && t.toMillis ? t.toMillis() : t ?? null);
  const gdata = (s) => {
    if (!s.exists()) return null;
    const d = s.data({ serverTimestamps: "estimate" });
    return { ...d, startedAt: ms(d.startedAt) };
  };
  const pdata = (s) => (s.exists() ? { id: s.id, ...s.data() } : null);

  return {
    uid,
    getGame: async (c) => gdata(await F.getDocFromServer(gref(c))),
    createGame: (c, d) =>
      F.setDoc(gref(c), { ...d, createdAt: F.serverTimestamp() }),
    updateGame: (c, patch) => F.updateDoc(gref(c), patch),
    startQuestion: (c, q, question) =>
      F.updateDoc(gref(c), {
        state: "question",
        qIndex: q,
        question,
        startedAt: F.serverTimestamp(),
        correct: null,
        counts: null,
      }),
    watchGame: (c, cb) => F.onSnapshot(gref(c), (s) => cb(gdata(s))),

    joinGame: (c, name) =>
      F.setDoc(pref(c, uid), { name, score: 0, joinedAt: F.serverTimestamp() }),
    getPlayer: async (c, u) => pdata(await F.getDoc(pref(c, u))),
    watchPlayer: (c, u, cb) => F.onSnapshot(pref(c, u), (s) => cb(pdata(s))),
    watchPlayers: (c, cb) =>
      F.onSnapshot(F.collection(db, "games", c, "players"), (qs) =>
        cb(qs.docs.map((d) => ({ id: d.id, ...d.data() })))
      ),
    updatePlayers: async (c, patches) => {
      const entries = Object.entries(patches);
      for (let i = 0; i < entries.length; i += 450) {
        const batch = F.writeBatch(db);
        entries.slice(i, i + 450).forEach(([u, p]) => batch.update(pref(c, u), p));
        await batch.commit();
      }
    },

    submitAnswer: (c, q, choice) =>
      F.setDoc(F.doc(db, "games", c, "answers", `${q}_${uid}`), {
        pid: uid,
        q,
        choice,
        at: F.serverTimestamp(),
      }),
    watchAnswerCount: (c, q, cb) =>
      F.onSnapshot(answersQ(c, q), (qs) => cb(qs.size)),
    fetchAnswers: async (c, q) => {
      const qs = await F.getDocsFromServer(answersQ(c, q));
      return qs.docs.map((d) => {
        const x = d.data();
        return { ...x, at: ms(x.at) };
      });
    },
  };
}

/* ---------------------------------------------------- Modo prueba (local) */
function localBackend() {
  const KEY = "cicquiz-local-db";
  const channel = new BroadcastChannel("cicquiz-local");
  const listeners = new Set();

  const read = () => JSON.parse(localStorage.getItem(KEY) || "{}");
  let lastRaw = null;
  const fire = () => {
    const raw = localStorage.getItem(KEY);
    if (raw === lastRaw) return;
    lastRaw = raw;
    const db = JSON.parse(raw || "{}");
    listeners.forEach((l) => l(db));
  };
  const write = (fn) => {
    const db = read();
    fn(db);
    localStorage.setItem(KEY, JSON.stringify(db));
    channel.postMessage(1);
    setTimeout(fire, 0);
  };
  // Las pestañas en segundo plano pueden demorar los mensajes: también se
  // escucha el evento storage y se revisa cada segundo por las dudas.
  channel.onmessage = () => fire();
  addEventListener("storage", (e) => e.key === KEY && fire());
  setInterval(fire, 1000);

  const sub = (select, cb) => {
    const l = (db) => cb(select(db));
    listeners.add(l);
    setTimeout(() => l(read()), 0);
    return () => listeners.delete(l);
  };
  const children = (db, prefix) =>
    Object.entries(db)
      .filter(([k]) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"))
      .map(([k, v]) => ({ id: k.slice(prefix.length), ...v }));
  const clone = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));

  // Cada pestaña es un "dispositivo" distinto.
  let uid = sessionStorage.getItem("cicquiz-local-uid");
  if (!uid) {
    uid = Math.random().toString(36).slice(2, 12);
    sessionStorage.setItem("cicquiz-local-uid", uid);
  }

  const g = (c) => `games/${c}`;
  const p = (c, u) => `games/${c}/players/${u}`;

  return Promise.resolve({
    uid,
    getGame: async (c) => clone(read()[g(c)]),
    createGame: async (c, d) => write((db) => (db[g(c)] = { ...d, createdAt: Date.now() })),
    updateGame: async (c, patch) => write((db) => Object.assign(db[g(c)], patch)),
    startQuestion: async (c, q, question) =>
      write((db) =>
        Object.assign(db[g(c)], {
          state: "question",
          qIndex: q,
          question,
          startedAt: Date.now(),
          correct: null,
          counts: null,
        })
      ),
    watchGame: (c, cb) => sub((db) => clone(db[g(c)]), cb),

    joinGame: async (c, name) =>
      write((db) => (db[p(c, uid)] = { name, score: 0, joinedAt: Date.now() })),
    getPlayer: async (c, u) => {
      const x = read()[p(c, u)];
      return x ? { id: u, ...x } : null;
    },
    watchPlayer: (c, u, cb) =>
      sub((db) => (db[p(c, u)] ? { id: u, ...clone(db[p(c, u)]) } : null), cb),
    watchPlayers: (c, cb) => sub((db) => children(db, `games/${c}/players/`), cb),
    updatePlayers: async (c, patches) =>
      write((db) => {
        for (const [u, patch] of Object.entries(patches)) Object.assign(db[p(c, u)], patch);
      }),

    submitAnswer: async (c, q, choice) => {
      const db = read();
      const game = db[g(c)];
      const key = `games/${c}/answers/${q}_${uid}`;
      if (!game || game.state !== "question" || game.qIndex !== q || db[key])
        throw new Error("closed");
      write((d) => (d[key] = { pid: uid, q, choice, at: Date.now() }));
    },
    watchAnswerCount: (c, q, cb) =>
      sub((db) => children(db, `games/${c}/answers/`).filter((a) => a.q === q).length, cb),
    fetchAnswers: async (c, q) =>
      children(read(), `games/${c}/answers/`).filter((a) => a.q === q),
  });
}
