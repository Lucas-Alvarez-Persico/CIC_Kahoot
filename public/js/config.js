// 1) Pegá acá la configuración de tu app web de Firebase
//    (Consola de Firebase → Configuración del proyecto → Tus apps → SDK config).
// 2) Mientras projectId esté vacío, la app funciona en "modo prueba local":
//    sirve para probarla en una sola compu abriendo varias pestañas.
export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
};

// Segundos para responder cada pregunta (se puede pisar por pregunta en questions.js).
export const SECONDS_PER_QUESTION = 20;

export const EVENT_TITLE = "Quiz Equipo CIC";
