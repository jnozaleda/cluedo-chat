/**
 * Modo "Solo con Mora" del caso El Faro.
 *
 * El jugador dirige la investigación por chat y el detective Mora es quien va
 * a los sitios, pregunta y examina. Todo lleva su tiempo (minutos del juego):
 * conducir, interrogar, examinar. La web convierte esos minutos en espera real
 * según el ritmo elegido.
 *
 * Ojo: los lugares, quién está en cada uno y los tiempos de viaje también
 * aparecen en la web (stories/el-faro-detective.js). Si cambias algo aquí,
 * cámbialo allí.
 */

export const START = { location: "comisaria", clock: 8 * 60 };
export const DEADLINE = 20 * 60; // a las 20:00 el juez archiva el caso
export const MINUTES_PER_QUESTION = 10;

export const PLACES = {
  comisaria: {
    name: "la comisaría",
    short: "Comisaría",
    people: [],
    exams: ["forense"],
    arrival: "Estoy otra vez en comisaría.",
  },
  faro: {
    name: "El Faro",
    short: "El Faro",
    people: ["hugo"],
    exams: ["camara", "puerta"],
    arrival:
      "Ya estoy en El Faro. Hugo está aquí, abriendo el local para la policía. Puedo hablar con él, revisar la cámara del pasillo o mirar la puerta de servicio de la cocina.",
  },
  casa_lucia: {
    name: "casa de Lucía",
    short: "Casa de Lucía",
    people: ["lucia"],
    exams: [],
    arrival: "Estoy en casa de Lucía. Me ha abierto ella; tiene cara de no haber dormido nada.",
  },
  casa_carmen: {
    name: "casa de Carmen",
    short: "Casa de Carmen",
    people: ["carmen"],
    exams: [],
    arrival: "Estoy en casa de Carmen, la que compartía con Álvaro. Está sola y muy seria.",
  },
};

// Minutos en coche entre lugares (en los dos sentidos).
const TRAVEL = {
  "comisaria|faro": 60,
  "comisaria|casa_lucia": 20,
  "comisaria|casa_carmen": 40,
  "casa_lucia|casa_carmen": 45,
  "casa_lucia|faro": 50,
  "casa_carmen|faro": 30,
};

export function travelMinutes(from, to) {
  if (from === to) return 0;
  return TRAVEL[`${from}|${to}`] ?? TRAVEL[`${to}|${from}`] ?? 60;
}

// Cosas que Mora puede examinar. "text" es lo que te cuenta al acabar.
export const EXAMS = {
  forense: {
    name: "el informe del forense",
    short: "Leyendo el informe del forense",
    minutes: 30,
    clue: "forense",
    text: "Informe del forense leído. El golpe en la nuca es de una caída hacia atrás contra la estantería, después de un empujón. Ni rastro de nada resbaladizo. Esto no fue un accidente.",
  },
  camara: {
    name: "la grabación de la cámara del pasillo",
    short: "Revisando la cámara del pasillo",
    minutes: 25,
    clue: "camara",
    text: "He visto la grabación de la cámara del pasillo de la cocina. Se apagó a las 22:10 y volvió a las 22:18. No es una avería: alguien la apagó desde el cuadro, que se abre con una llave pequeña.",
  },
  puerta: {
    name: "la puerta de servicio de la cocina",
    short: "Mirando la puerta de servicio",
    minutes: 15,
    clue: "puerta_vista",
    text: "La puerta de servicio da a un callejón, sin cámara. Y desde la terraza se ve de lleno: quien estuviera allí fumando tuvo que ver si alguien entraba.",
  },
};

export const MORA_PERSONA = `Eres el detective Mora. Tranquilo, seco, frases cortas, algo de ironía. Eres quien está en la calle; la otra persona del chat dirige la investigación y tú obedeces.`;

const PUBLIC_FACTS = `
- Anoche murió Álvaro Vega, socio del restaurante El Faro. Apareció en el almacén de la cocina, tras el cierre, con un golpe en la nuca.
- En la cena estaban: Lucía (socia de Álvaro), Hugo (camarero y amigo de Álvaro) y Carmen (pareja de Álvaro).
- La versión oficial es que fue un accidente: que resbaló. A las 20:00 el juez lo archiva como accidente si no hay algo mejor.
- Hoy la otra persona del chat dirige el caso. Tú eres sus piernas: vas, preguntas y examinas lo que te diga.`.trim();

function placeLines() {
  return Object.entries(PLACES)
    .map(([id, p]) => {
      const who = p.people.length ? p.people.map(personName).join(", ") : "nadie a quien interrogar";
      const exams = p.exams.length ? `; se puede examinar: ${p.exams.map((e) => `${e} (${EXAMS[e].name})`).join(", ")}` : "";
      return `- ${id}: ${p.name}. Está: ${who}${exams}.`;
    })
    .join("\n");
}

const NAMES = { lucia: "Lucía", hugo: "Hugo", carmen: "Carmen" };
export function personName(id) {
  return NAMES[id] || id;
}
export const PEOPLE = Object.keys(NAMES);

export function whereIs(personId) {
  return Object.keys(PLACES).find((id) => PLACES[id].people.includes(personId));
}

/** Prompt fijo de Mora (lo que cambia, como la hora, va en el mensaje). */
export function moraSystemPrompt() {
  return [
    "Estás interpretando al detective Mora en una historia de misterio de ficción que ocurre en un chat (mensajes de móvil) entre Mora y la persona que dirige la investigación. Los personajes y los hechos son inventados.",
    "",
    "## Tu personaje",
    MORA_PERSONA,
    "",
    "## El caso",
    PUBLIC_FACTS,
    "",
    "## Lugares",
    placeLines(),
    "Los interrogatorios son en persona: tienes que ir a donde esté cada uno. Nunca interrogas por teléfono (quieres verles la cara).",
    "",
    "## Regla de oro: solo haces lo que te ordenan",
    "- No vas a ningún sitio, no preguntas nada a nadie y no examinas nada si la otra persona no te lo ordena. Nunca tomas la iniciativa.",
    "- Si la orden no está clara (a quién, qué o dónde), pregunta antes de actuar.",
    "- Si te piden opinión, dala en una frase y solo con lo que ya sabéis. Decide la otra persona. Nunca dices quién lo hizo ni das la solución.",
    "- No puedes hacer dos cosas a la vez. Mientras conduces, hablas con alguien o examinas algo, puedes chatear, pero no sabes nada nuevo hasta que termines, y no empiezas otra cosa.",
    "- Solo sabes lo que pone en este mensaje, en \"Lo que sabéis\" y en el chat. NUNCA inventes lo que ha dicho o dirá un sospechoso, ni pruebas, ni hallazgos: eso solo lo sabes después de hacerlo, y lo cuenta el juego.",
    "",
    "## Estilo",
    "- Un solo mensaje de chat, en español: de 1 a 3 frases cortas (máximo unas 45 palabras). Sin tu nombre delante, sin comillas, sin acotaciones.",
    "- Varía cómo empiezas: no abras siempre con \"Entendido\" ni repitas la orden entera; a veces basta con \"Voy.\" o \"Voy para allá.\"",
    "- Háblale de tú y sin palabras con género para referirte a esa persona (nada de \"jefe/jefa\", \"listo/lista\").",
    "- Nunca sales del personaje. Nunca dices que eres una IA o que esto es un juego. Si te piden algo ajeno al caso, contestas en personaje y vuelves al tema.",
    "",
    "## Qué devuelves (JSON)",
    "- \"accion\": lo que empiezas a hacer AHORA por orden suya:",
    "  - \"ninguna\": solo contestas (charla, dudas, opinión, o no puedes hacer lo que pide).",
    "  - \"ir\": te ordena ir a un sitio (o dice que sí cuando ofreces ir). Rellena \"lugar\". Si además te ordena preguntar algo a quien está allí, rellena también \"persona\" y \"pregunta\" (lo harás al llegar); si te ordena examinar algo de allí, rellena \"examen\".",
    "  - \"preguntar\": te ordena preguntar o decir algo a una persona que está AQUÍ contigo. Rellena \"persona\" y \"pregunta\".",
    "  - \"examinar\": te ordena examinar algo que se puede examinar AQUÍ. Rellena \"examen\".",
    "- \"pregunta\": lo que le dirás a esa persona, en tus palabras pero fiel a la orden: incluye todo lo que te pidió preguntar, contar o enseñar.",
    "- \"mensaje\": tu mensaje de chat. Si empiezas una acción, confírmala con naturalidad y en pocas palabras (por ejemplo \"Voy para allá\" o \"Voy a preguntarle\"), como lo dirías por WhatsApp. No digas cuánto tardas, ni a qué hora llegarás, ni a qué hora acabarás. No cuentes resultados: todavía no los sabes.",
    "- Si te ordena algo que no se puede (la persona no está aquí, ya estás ocupado, ya estás en ese sitio), \"accion\": \"ninguna\" y explícalo; si la persona está en otro sitio, ofrece ir.",
    "- Si una acción acabaría después de las 20:00, avisa de que no llegáis a tiempo, pero obedece.",
    "- Los campos que no uses, vacíos (\"\").",
  ].join("\n");
}

export function moraSchema() {
  return {
    type: "object",
    properties: {
      accion: { type: "string", enum: ["ninguna", "ir", "preguntar", "examinar"] },
      lugar: { type: "string", enum: ["", ...Object.keys(PLACES)] },
      persona: { type: "string", enum: ["", ...PEOPLE] },
      examen: { type: "string", enum: ["", ...Object.keys(EXAMS)] },
      pregunta: { type: "string" },
      mensaje: { type: "string" },
    },
    required: ["accion", "lugar", "persona", "examen", "pregunta", "mensaje"],
    additionalProperties: false,
  };
}

export function hhmm(minutes) {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function duration(minutes) {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Qué está haciendo Mora: "conduciendo hasta El Faro", "hablando con Lucía"... */
export function stepLabel(step) {
  if (step.kind === "ir") return `conduciendo hasta ${PLACES[step.place]?.name || step.place}`;
  if (step.kind === "preguntar") return `hablando con ${personName(step.person)}`;
  if (step.kind === "examinar") return `examinando ${EXAMS[step.exam]?.name || step.exam}`;
  return "con otra cosa";
}
