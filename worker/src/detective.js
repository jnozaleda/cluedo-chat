/**
 * POST /api/detective — modo "Solo con Mora".
 *
 * La web manda: el mensaje del jugador, la hora del juego, dónde está Mora,
 * qué está haciendo (si está ocupado), las pistas, el chat y lo que ha
 * hablado Mora con cada sospechoso.
 *
 * El Worker:
 *  1. Pregunta a Mora (Claude) qué contesta y si empieza alguna acción
 *     (ir a un sitio, preguntar a alguien, examinar algo).
 *  2. Comprueba que la acción se puede hacer (que la persona esté allí, etc.).
 *  3. Si hay que preguntar a un sospechoso, se lo pregunta ya (otra llamada a
 *     Claude, con lo que sabe ESE sospechoso) y devuelve la respuesta junto con
 *     cuántos minutos tarda. La web la enseña cuando pase ese tiempo.
 */

import * as D from "./stories/el-faro-detective.js";

const MAX_MESSAGE_CHARS = 500;
const MAX_TRANSCRIPT_ENTRIES = 40;
const MAX_ENTRY_CHARS = 600;
const MAX_INTERVIEW_ENTRIES = 12;

export function readDetectiveRequest(body, story) {
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) return { error: "Falta el mensaje" };
  if (message.length > MAX_MESSAGE_CHARS) {
    return { error: `El mensaje no puede pasar de ${MAX_MESSAGE_CHARS} caracteres` };
  }
  const clock = Number.isFinite(body?.clock) ? Math.max(0, Math.min(2 * 1440, Math.round(body.clock))) : D.START.clock;
  const location = D.PLACES[body?.location] ? body.location : D.START.location;
  const discovered = new Set(
    (Array.isArray(body?.discovered) ? body.discovered : []).filter((id) => story.clues[id]),
  );
  const busy = (Array.isArray(body?.busy) ? body.busy : [])
    .slice(0, 4)
    .filter((s) => s && ["ir", "preguntar", "examinar"].includes(s.kind))
    .map((s) => ({
      kind: s.kind,
      place: D.PLACES[s.place] ? s.place : undefined,
      person: D.PEOPLE.includes(s.person) ? s.person : undefined,
      exam: D.EXAMS[s.exam] ? s.exam : undefined,
      end: Number.isFinite(s.end) ? Math.round(s.end) : clock,
    }));
  const transcript = (Array.isArray(body?.transcript) ? body.transcript : [])
    .slice(-MAX_TRANSCRIPT_ENTRIES)
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .filter((m) => ["yo", "mora", "sistema"].includes(m.from))
    .map((m) => {
      const who = m.from === "yo" ? "Tú" : m.from === "mora" ? "Mora" : "Aviso del juego";
      return `[${who}] ${m.text.trim().slice(0, MAX_ENTRY_CHARS)}`;
    })
    .join("\n");
  const interviews = {};
  D.PEOPLE.forEach((id) => {
    const list = Array.isArray(body?.interviews?.[id]) ? body.interviews[id] : [];
    interviews[id] = list
      .slice(-MAX_INTERVIEW_ENTRIES)
      .filter((e) => e && typeof e.q === "string" && typeof e.a === "string")
      .map((e) => ({ q: e.q.slice(0, MAX_ENTRY_CHARS), a: e.a.slice(0, MAX_ENTRY_CHARS) }));
  });
  return { message, clock, location, discovered, busy, transcript, interviews };
}

/** Devuelve { text, steps, usage }. Lanza los errores de Claude tal cual. */
export async function runDetective({ client, model, maxTokens, story, req, cleanReply }) {
  const usage = { input_tokens: 0, output_tokens: 0 };
  const addUsage = (u) => {
    usage.input_tokens += u?.input_tokens || 0;
    usage.output_tokens += u?.output_tokens || 0;
  };

  // --- 1. Mora decide qué contesta y qué hace ---
  const response = await client.messages.create({
    model,
    max_tokens: maxTokens,
    output_config: { effort: "low", format: { type: "json_schema", schema: D.moraSchema() } },
    system: [{ type: "text", text: D.moraSystemPrompt(), cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: moraUserMessage(req, story) }],
  });
  addUsage(response.usage);
  if (response.stop_reason === "refusal") {
    return { text: "Eso no lo voy a hacer. Sigamos con el caso.", steps: [], usage };
  }
  let out = null;
  try {
    out = JSON.parse(response.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
  } catch {
    out = null;
  }
  let text = cleanReply(out?.mensaje, "Mora") || "Entendido.";

  // --- 2. Comprobar la acción y convertirla en pasos con su duración ---
  const plan = planSteps(out || {}, req);
  if (plan.override) text = plan.override;

  // --- 3. Hacer los pasos (preguntar a un sospechoso = otra llamada a Claude) ---
  const discovered = new Set(req.discovered);
  let location = req.location;
  const steps = [];
  for (const s of plan.steps) {
    if (s.kind === "ir") {
      const minutes = D.travelMinutes(location, s.place);
      location = s.place;
      const followUp = plan.steps.length > 1;
      steps.push({ kind: "ir", place: s.place, minutes, location: s.place, deliver: [arrivalText(s.place, discovered, followUp)], clues: [] });
    } else if (s.kind === "examinar") {
      const exam = D.EXAMS[s.exam];
      const clues = exam.clue && !discovered.has(exam.clue) ? [clueInfo(story, exam.clue)] : [];
      clues.forEach((c) => discovered.add(c.id));
      steps.push({ kind: "examinar", exam: s.exam, minutes: exam.minutes, deliver: [exam.text], clues });
    } else if (s.kind === "preguntar") {
      const r = await askPerson({ client, model, maxTokens, story, person: s.person, question: s.question, discovered, history: req.interviews[s.person], cleanReply });
      addUsage(r.usage);
      r.clueIds.forEach((id) => discovered.add(id));
      const name = D.personName(s.person);
      const deliver = r.text ? [`${name} dice: «${r.text}»`] : [`${name} no ha querido contestar a eso.`];
      if (r.text && r.gesture) deliver.push(r.gesture);
      steps.push({
        kind: "preguntar",
        person: s.person,
        minutes: D.MINUTES_PER_QUESTION,
        deliver,
        clues: r.clueIds.map((id) => clueInfo(story, id)),
        interview: { person: s.person, q: s.question, a: r.text || "(no contesta)" },
      });
    }
  }
  return { text, steps, usage };
}

/** Valida lo que Mora quiere hacer. Devuelve { steps, override }. */
function planSteps(out, req) {
  const action = out.accion || "ninguna";
  if (action === "ninguna") return { steps: [] };
  if (req.busy.length) {
    const now = req.busy[0];
    return { steps: [], override: `Ahora no puedo: estoy ${D.stepLabel(now)} hasta las ${D.hhmm(now.end)}. Cuando acabe, me dices.` };
  }
  const here = D.PLACES[req.location];
  const question = (out.pregunta || "").trim().slice(0, MAX_MESSAGE_CHARS);

  const personStep = (place) => {
    if (!out.persona) return null;
    if (!D.PLACES[place].people.includes(out.persona) || !question) return null;
    return { kind: "preguntar", person: out.persona, question };
  };
  const examStep = (place) => (out.examen && D.PLACES[place].exams.includes(out.examen) ? { kind: "examinar", exam: out.examen } : null);

  if (action === "ir") {
    if (!D.PLACES[out.lugar]) return { steps: [], override: "¿A dónde voy exactamente?" };
    const extra = [personStep(out.lugar), examStep(out.lugar)].filter(Boolean);
    if (out.lugar === req.location) {
      if (extra.length) return { steps: extra };
      return { steps: [], override: `Ya estoy en ${here.name}. ¿Qué hago?` };
    }
    return { steps: [{ kind: "ir", place: out.lugar }, ...extra] };
  }

  if (action === "preguntar") {
    if (!D.PEOPLE.includes(out.persona)) return { steps: [], override: "¿A quién se lo pregunto?" };
    const name = D.personName(out.persona);
    if (!here.people.includes(out.persona)) {
      const where = D.whereIs(out.persona);
      const mins = D.travelMinutes(req.location, where);
      return { steps: [], override: `${name} no está aquí: está en ${D.PLACES[where].name}, a ${D.duration(mins)} en coche. ¿Voy?` };
    }
    if (!question) return { steps: [], override: `¿Qué le pregunto a ${name}?` };
    return { steps: [{ kind: "preguntar", person: out.persona, question }] };
  }

  if (action === "examinar") {
    const exam = D.EXAMS[out.examen];
    if (!exam) return { steps: [], override: "¿Qué quieres que examine?" };
    if (!here.exams.includes(out.examen)) {
      const where = Object.keys(D.PLACES).find((id) => D.PLACES[id].exams.includes(out.examen));
      const mins = D.travelMinutes(req.location, where);
      return { steps: [], override: `Eso está en ${D.PLACES[where].name}, a ${D.duration(mins)} en coche. ¿Voy?` };
    }
    return { steps: [{ kind: "examinar", exam: out.examen }] };
  }
  return { steps: [] };
}

function arrivalText(place, discovered, followUp) {
  const p = D.PLACES[place];
  let t = p.arrival;
  if (place === "comisaria" && !discovered.has("forense")) t += " El informe del forense sigue en mi mesa.";
  if (followUp) return `${t} Voy con lo que me has pedido.`;
  return `${t} ${p.people.length && !p.exams.length ? "¿Qué le pregunto?" : "¿Qué hago?"}`;
}

function moraUserMessage(req, story) {
  const here = D.PLACES[req.location];
  const left = D.DEADLINE - req.clock;
  const lines = ["## Situación ahora", `- Hora: ${D.hhmm(req.clock)}. El juez archiva el caso a las ${D.hhmm(D.DEADLINE)} (${left > 0 ? `quedan ${D.duration(left)}` : "ya es la hora"}).`];
  lines.push(`- Estás en: ${here.name}.`);
  let from = req.location;
  let freeAt = req.clock;
  if (req.busy.length) {
    const parts = req.busy.map((s) => `${D.stepLabel(s)} (hasta las ${D.hhmm(s.end)})`);
    lines.push(`- Estado: OCUPADO. Ahora: ${parts[0]}.${parts.length > 1 ? ` Después: ${parts.slice(1).join("; ")}.` : ""} No puedes empezar nada nuevo hasta acabar.`);
    const last = req.busy[req.busy.length - 1];
    freeAt = last.end;
    from = req.busy.reduce((loc, s) => (s.kind === "ir" && s.place ? s.place : loc), req.location);
    if (from !== req.location) lines.push(`- Cuando acabes estarás en ${D.PLACES[from].name}.`);
  } else {
    lines.push("- Estado: libre, esperando órdenes.");
    lines.push(here.people.length ? `- Aquí puedes hablar con: ${here.people.map(D.personName).join(", ")}.` : "- Aquí no hay nadie a quien interrogar.");
    lines.push(here.exams.length ? `- Aquí puedes examinar: ${here.exams.map((e) => `${e} (${D.EXAMS[e].name}, ${D.EXAMS[e].minutes} min)`).join(", ")}.` : "- Aquí no hay nada que examinar.");
    lines.push(`- Preguntar algo a alguien lleva unos ${D.MINUTES_PER_QUESTION} min.`);
  }
  lines.push(`- En coche desde ${D.PLACES[from].name}:`);
  Object.keys(D.PLACES)
    .filter((id) => id !== from)
    .forEach((id) => {
      const m = D.travelMinutes(from, id);
      lines.push(`  - ${id} (${D.PLACES[id].name}): ${D.duration(m)}, llegarías a las ${D.hhmm(freeAt + m)}`);
    });
  lines.push("", "## Lo que sabéis hasta ahora (pistas confirmadas)");
  const known = [...req.discovered].map((id) => `- ${story.clues[id].text}`);
  lines.push(known.length ? known.join("\n") : "- Nada todavía, aparte de los hechos del caso.");
  lines.push("", "## Chat hasta ahora (del más antiguo al más reciente)", req.transcript || "(todavía no hay mensajes)");
  lines.push("", "## Nuevo mensaje de la otra persona", `«${req.message}»`, "", "Decide la acción y escribe tu mensaje.");
  return lines.join("\n");
}

async function askPerson({ client, model, maxTokens, story, person, question, discovered, history, cleanReply }) {
  const name = D.personName(person);
  const past = history.length
    ? history.map((e) => `Mora: ${e.q}\n${name} (tú): ${e.a}`).join("\n")
    : "(todavía no has hablado con Mora hoy)";
  const content = [
    "Lo que ya has hablado hoy con el detective Mora (del más antiguo al más reciente):",
    past,
    "",
    "Ahora Mora te dice, en persona:",
    `«${question}»`,
    "",
    `Contesta como ${name}.`,
  ].join("\n");
  const response = await client.messages.create({
    model,
    max_tokens: maxTokens,
    output_config: { effort: "low", format: { type: "json_schema", schema: story.personSchema(person, discovered) } },
    system: [{ type: "text", text: story.personPrompt(person, discovered), cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal") return { text: "", gesture: "", clueIds: [], usage: response.usage };
  let parsed = null;
  try {
    parsed = JSON.parse(response.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
  } catch {
    parsed = null;
  }
  const text = cleanReply(parsed?.respuesta, name);
  if (!text) return { text: "", gesture: "", clueIds: [], usage: response.usage };
  let gesture = cleanReply(parsed?.gesto, name).slice(0, 160);
  if (gesture) gesture = gesture.charAt(0).toUpperCase() + gesture.slice(1) + (/[.!?…]$/.test(gesture) ? "" : ".");
  const allowed = new Set(story.revealable(person, discovered));
  const clueIds = [...new Set(Array.isArray(parsed?.pistas) ? parsed.pistas : [])].filter((id) => allowed.has(id) && !discovered.has(id));
  return { text, gesture, clueIds, usage: response.usage };
}

function clueInfo(story, id) {
  return { id, text: story.clues[id].text, key: !!story.clues[id].key };
}
