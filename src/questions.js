// Listado de preguntas. Vive en el servidor: los celulares nunca reciben cuál es la correcta
// hasta que se cierra la pregunta.
//   text:    la pregunta
//   options: 4 opciones (o 2, para verdadero/falso)
//   correct: índice de la opción correcta (0 = la primera)
//   seconds: (opcional) tiempo propio para esa pregunta
export const SECONDS_PER_QUESTION = 20;

export const QUESTIONS = [
  {
    text: "¿Qué es la Sala Snoezelen?",
    options: [
      "Un espacio de estimulación multisensorial",
      "La sala de espera con rincón de juego",
      "Un consultorio de kinesiología",
      "La sala de reuniones del equipo",
    ],
    correct: 0,
  },
  {
    text: "¿Cuántas disciplinas trabajan en red en Equipo CIC?",
    options: ["5", "6", "8", "10"],
    correct: 2,
  },
  {
    text: "¿En qué barrios de CABA están las sedes?",
    options: [
      "Palermo y Belgrano",
      "Flores y Monte Castro",
      "Caballito y Almagro",
      "Flores y Floresta",
    ],
    correct: 1,
  },
];
