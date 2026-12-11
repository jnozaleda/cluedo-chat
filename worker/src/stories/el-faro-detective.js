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
    arrivalShort: "Ya estoy en El Faro. Hugo está aquí, abriendo el local para la policía.",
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
    "- \"ir_a\": el sitio al que vas AHORA, solo si la otra persona te lo ha ordenado en su último mensaje (o ha dicho que sí cuando ofreciste ir). Si no, \"\".",
    "- \"cita_ir\": las palabras EXACTAS de su último mensaje con las que te ordena ir o acepta que vayas (por ejemplo \"ve a casa de Carmen\", \"vamos con Hugo\", \"sí\", \"dale\"). Si no hay, \"\" (y entonces \"ir_a\" también \"\").",
    "- \"tareas\": lo que te ordena hacer, en el orden en que te lo pide (máximo 3). Si vas a algún sitio, las haces allí al llegar; si no, aquí.",
    "  - Preguntar: {\"tipo\": \"preguntar\", \"persona\": a quién, \"pregunta\": lo que le dirás, en tus palabras pero fiel a la orden (incluye todo lo que te pidió preguntar, contar o enseñar), \"examen\": \"\"}.",
    "  - Examinar: {\"tipo\": \"examinar\", \"examen\": qué, \"persona\": \"\", \"pregunta\": \"\"}. Si te pide examinar dos cosas, son dos tareas.",
    "  - Si solo charla, opina o pregunta algo, \"tareas\": [].",
    "- \"mensaje\": tu mensaje de chat. Si empiezas algo, confírmalo con naturalidad y en pocas palabras (por ejemplo \"Voy para allá\" o \"Voy a preguntarle\"), como lo dirías por WhatsApp. No digas cuánto tardas, ni a qué hora llegarás, ni a qué hora acabarás. No cuentes resultados: todavía no los sabes.",
    "",
    "## Cuidado con estas situaciones",
    "- Si te ordena preguntar a alguien que NO está donde estás, no vayas por tu cuenta: ofrece ir (\"está a X min, ¿voy?\") y deja \"ir_a\" y \"tareas\" vacíos. Solo vas si te lo dice.",
    "- Si te pide que preguntes SOBRE alguien (por ejemplo, sobre Hugo) y estás con otra persona, la pregunta es para quien está contigo. Si de verdad no sabes a quién se refiere, pregúntalo.",
    "- Si no puedes hacer lo que pide (estás ocupado, ya estás en ese sitio...), no hagas nada y explícalo.",
    "- Si algo acabaría después de las 20:00, avisa de que no llegáis a tiempo, pero obedece.",
  ].join("\n");
}

export function moraSchema() {
  return {
    type: "object",
    properties: {
      ir_a: { type: "string", enum: ["", ...Object.keys(PLACES)] },
      cita_ir: { type: "string" },
      tareas: {
        type: "array",
        items: {
          type: "object",
          properties: {
            tipo: { type: "string", enum: ["preguntar", "examinar"] },
            persona: { type: "string", enum: ["", ...PEOPLE] },
            examen: { type: "string", enum: ["", ...Object.keys(EXAMS)] },
            pregunta: { type: "string" },
          },
          required: ["tipo", "persona", "examen", "pregunta"],
          additionalProperties: false,
        },
      },
      mensaje: { type: "string" },
    },
    required: ["ir_a", "cita_ir", "tareas", "mensaje"],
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
