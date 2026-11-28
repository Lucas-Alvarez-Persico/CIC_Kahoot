// Listado de preguntas. Vive en el servidor: los celulares nunca reciben cuál es la correcta
// hasta que se cierra la pregunta.
//   text:    la pregunta
//   options: 4 opciones (o 2, para verdadero/falso)
//   correct: índice de la opción correcta (0 = la primera)
//   seconds: (opcional) tiempo propio para esa pregunta
export const SECONDS_PER_QUESTION = 20;

export const QUESTIONS = [
  // 1
  {
    text: "¿En qué año se fundó CIC?",
    options: ["2008", "2007", "2006", "2005"],
    correct: 1, // 2007
  },
  // 2
  {
    text: "¿Cuántas terapeutas formaron el primer equipo de CIC?",
    options: ["10", "3", "5", "8"],
    correct: 2, // 5
  },
  // 3
  {
    text: "¿En qué año comenzó el área de musicoterapia?",
    options: ["2021", "2022", "2023", "2024"],
    correct: 3, // 2024
  },
  // 4
  {
    text: "¿Cuándo comenzaron los talleres de habilidades sociales?",
    options: ["2019", "2021", "2018", "2020"],
    correct: 0, // 2019
  },
  // 5
  {
    text: "¿Con qué color se representa en CIC el área de fonoaudiología?",
    options: ["Rojo", "Azul", "Verde", "Amarillo"],
    correct: 3, // Amarillo
  },
  // 6
  {
    text: "El CIC se caracteriza por sus puertas de colores. ¿Qué color no está presente en ningún consultorio?",
    options: ["Naranja", "Rosa", "Marrón", "Violeta"],
    correct: 2, // Marrón
  },
  // 7
  {
    text: "¿En Equipo CIC se realizaron integraciones escolares?",
    options: ["Verdadero", "Falso"],
    correct: 0, // Verdadero
  },
  // 8
  {
    text: "En Equipo CIC se realizaron integraciones escolares desde 2014 al 2018. ¿Cuántas integraciones escolares se realizaron?",
    options: ["Entre 30 y 50", "Entre 51 y 100", "Entre 101 y 150", "Entre 151 y 200"],
    correct: 3, // Entre 151 y 200
  },
  // 9
  {
    text: "¿En Equipo CIC se realizó hidroterapia?",
    options: ["Verdadero", "Falso"],
    correct: 0, // Verdadero
  },
  // 10
  {
    text: "¿En cuántas sedes diferentes funcionó CIC? (por ahora…)",
    options: ["4", "6", "5", "7"],
    correct: 0, // 4
  },
  // 11
  {
    text: "¿El Equipo CIC tuvo a cargo un CET?",
    options: ["Verdadero", "Falso"],
    correct: 1, // Falso
  },
  // 12
  {
    text: "¿Quiénes fueron las ganadoras del prode 2026?",
    options: ["Ina Fernández, Jairo Narváez y Alejandra Arellano", "Mariana Banegas, Lara Bermúdez y Fabián Lini", "Lara Bermúdez, Ina Fernández y Alejandra Arellano", "Lara Bermúdez, Gisela Bisetto y Robert Corona"],
    correct: 2, // Lara Bermúdez, Ina Fernández y Alejandra Arellano
  },
  // 13
  {
    text: "¿Con qué color se representa en CIC el área de psicología?",
    options: ["Rojo", "Azul", "Violeta", "Verde"],
    correct: 0, // Rojo
  },
  // 14
  {
    text: "¿Quién diseñó el logo de CIC en 2007 cuando se creó CIC?",
    options: ["Un estudiante de diseño gráfico", "El Dr", "La Dra", "Ninguna de las anteriores"],
    correct: 2, // La Dra
  },
  // 15
  {
    text: "¿Qué hace enojar más a la Dra?",
    options: ["Que entren a su consultorio sin tocar la puerta", "Que no completen el foro", "Que den devoluciones en la sala de espera", "Todas las anteriores"],
    correct: 3, // Todas las anteriores
  },
];
