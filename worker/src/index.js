/**
 * Proxy de Cloudflare Worker para Cluedo Chat (modo IA).
 *
 * - Guarda la clave de Claude en el servidor (secreto ANTHROPIC_API_KEY).
 * - POST /api/detective: modo "Solo con Mora" (ver src/detective.js).
 * - Expone POST /api/chat: la web manda "a qué personaje le pregunto (o a
 *   "todos"), qué le pregunto, por dónde va la historia y el chat hasta ahora"
 *   y recibe la respuesta del personaje (o las de quienes contesten).
 * - El prompt del caso vive aquí (src/stories/), no en la web: el proxy solo
 *   sirve para jugar, no como acceso general a Claude.
 *
 * Secretos (se ponen con `wrangler secret put ...`, nunca en el código):
 *   ANTHROPIC_API_KEY  (obligatorio)
 *   ACCESS_PASSWORD    (opcional) contraseña compartida; la web la manda en x-access-password
 *   ALLOWED_ORIGIN     (opcional) origen permitido exacto, p. ej. https://usuario.github.io
 */

import Anthropic from "@anthropic-ai/sdk";
import { STORY as EL_FARO } from "./stories/el-faro.js";
import { readDetectiveRequest, runDetective } from "./detective.js";

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 2000; // incluye el "pensamiento" del modelo; la respuesta visible es corta
const MAX_BODY_BYTES = 40_000;
const MAX_QUESTION_CHARS = 500;
const MAX_TRANSCRIPT_ENTRIES = 40;
const MAX_ENTRY_CHARS = 600;

const STORIES = { [EL_FARO.id]: EL_FARO };
const GROUP = "todos";

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json({ ok: true, service: "cluedo-chat-proxy", model: MODEL }, 200, cors);
    }

    if (url.pathname !== "/api/chat" && url.pathname !== "/api/detective") {
      return json({ error: "No encontrado" }, 404, cors);
    }
    if (request.method !== "POST") {
      return json({ error: "Método no permitido" }, 405, cors);
    }
    if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) {
      return json({ error: "Origen no permitido" }, 403, cors);
    }
    if (env.ACCESS_PASSWORD) {
      const given = request.headers.get("x-access-password") || "";
      if (given !== env.ACCESS_PASSWORD) {
        return json({ error: "Contraseña incorrecta" }, 401, cors);
      }
    }
    if (!env.ANTHROPIC_API_KEY) {
      return json({ error: "Falta configurar ANTHROPIC_API_KEY en el Worker" }, 500, cors);
    }

    // --- Leer y validar la petición ---
    let body;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) {
        return json({ error: "Petición demasiado grande" }, 413, cors);
      }
      body = JSON.parse(raw);
    } catch {
      return json({ error: "JSON no válido" }, 400, cors);
    }

    const story = STORIES[body?.story];
    if (!story) {
      return json({ error: "Caso desconocido" }, 400, cors);
    }

    // --- Modo "Solo con Mora" ---
    if (url.pathname === "/api/detective") {
      const req = readDetectiveRequest(body, story);
      if (req.error) return json({ error: req.error }, 400, cors);
      const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
      try {
        const result = await runDetective({ client, model: MODEL, maxTokens: MAX_TOKENS, story, req, cleanReply });
        return json(result, 200, cors);
      } catch (error) {
        return json(...upstreamError(error), cors);
      }
    }
    // "todos" = mensaje a todo el grupo: cada personaje decide si contesta.
    const character = body?.character;
    const toGroup = character === GROUP;
    if (!toGroup && !story.characterIds.includes(character)) {
      return json({ error: "Personaje desconocido" }, 400, cors);
    }
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question) {
      return json({ error: "Falta la pregunta" }, 400, cors);
    }
    if (question.length > MAX_QUESTION_CHARS) {
      return json({ error: `La pregunta no puede pasar de ${MAX_QUESTION_CHARS} caracteres` }, 400, cors);
    }
    // Pistas ya descubiertas: es lo que marca por dónde va la historia.
    const discovered = new Set(
      (Array.isArray(body?.discovered) ? body.discovered : []).filter((id) => story.clues[id]),
    );
    const transcript = cleanTranscript(body?.transcript, story);
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
    const ask = (id) => askCharacter({ client, story, character: id, discovered, transcript, question, toGroup });

    // --- Mensaje a una sola persona ---
    if (!toGroup) {
      let r;
      try {
        r = await ask(character);
      } catch (error) {
        return json(...upstreamError(error), cors);
      }
      if (!r.text) {
        return json({ character, text: null, refused: true }, 200, cors);
      }
      const clues = r.clueIds.map((id) => clueInfo(story, id));
      const solved = discovered.has("confesion") || r.clueIds.includes("confesion");
      return json({ character, text: r.text, clues, solved, usage: r.usage }, 200, cors);
    }

    // --- Mensaje a todos: se pregunta a cada personaje por separado y a la vez.
    // Así cada uno sigue sabiendo SOLO lo suyo (no se mezclan los secretos). ---
    const results = await Promise.allSettled(story.characterIds.map(ask));
    const ok = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
    if (!ok.length) {
      return json(...upstreamError(results[0].reason), cors);
    }
    // Si nadie tiene nada que decir (p. ej. "hola a todos"), contesta Mora,
    // que es quien creó el grupo: un grupo en silencio parece roto.
    if (!ok.some((r) => r.text) && story.characterIds.includes("mora")) {
      try {
        const fallback = await askCharacter({ client, story, character: "mora", discovered, transcript, question, toGroup: false });
        if (fallback.text) ok.push(fallback);
      } catch {
        // sin respuesta: la web avisa de que nadie contestó
      }
    }
    const seen = new Set();
    const replies = ok
      .filter((r) => r.text)
      // Los mensajes cortos se escriben antes: salen primero.
      .sort((a, b) => a.text.length - b.text.length)
      .map((r) => {
        const ids = r.clueIds.filter((id) => !seen.has(id));
        ids.forEach((id) => seen.add(id));
        return { character: r.character, text: r.text, clues: ids.map((id) => clueInfo(story, id)) };
      });
    const solved = discovered.has("confesion") || seen.has("confesion");
    const usage = ok.reduce(
      (acc, r) => ({
        input_tokens: acc.input_tokens + (r.usage?.input_tokens || 0),
        output_tokens: acc.output_tokens + (r.usage?.output_tokens || 0),
      }),
      { input_tokens: 0, output_tokens: 0 },
    );
    return json({ character: GROUP, group: true, replies, solved, usage }, 200, cors);
  },
};

/**
 * Pregunta a UN personaje. Devuelve { character, text, clueIds, usage }.
 * text = "" si no contesta (o, en un mensaje a todos, si prefiere callarse).
 */
async function askCharacter({ client, story, character, discovered, transcript, question, toGroup }) {
  const name = story.characterName(character);
  const system = story.systemPrompt(character, discovered);
  const userContent = [
    "Chat del grupo hasta ahora (del más antiguo al más reciente):",
    transcript || "(todavía no hay mensajes)",
    "",
    toGroup ? "Nuevo mensaje de Tú, dirigido a TODO el grupo:" : `Nuevo mensaje de Tú, dirigido a ${name}:`,
    `«${question}»`,
    "",
    toGroup
      ? [
          `Es un mensaje en el grupo. Contesta como ${name} solo si va contigo o tu personaje tiene algo útil que decir; si no, deja "mensaje" vacío (es lo normal: en un grupo no contesta todo el mundo a todo).`,
          "- Si pregunta algo a todos (por ejemplo, dónde estaba cada uno), contesta tu parte.",
          "- Si el mensaje nombra o va dirigido a otra persona, deja que conteste ella: tú solo intervienes si te acusa o te afecta directamente.",
          "- No repitas ni reformules la pregunta, y no hables por los demás (cada uno contesta por su cuenta).",
        ].join("\n")
      : `Escribe solo la respuesta de ${name} en el chat.`,
  ].join("\n");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    output_config: {
      // Charla corta: esfuerzo bajo = más rápido y barato.
      effort: "low",
      // Respuesta en JSON: el mensaje y las pistas que revela.
      format: { type: "json_schema", schema: story.responseSchema(character, discovered) },
    },
    // El prompt de cada personaje/fase no cambia: se cachea y sale más barato.
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: userContent }],
  });

  if (response.stop_reason === "refusal") {
    return { character, text: "", clueIds: [], usage: response.usage };
  }
  let parsed = null;
  try {
    parsed = JSON.parse(
      response.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join(""),
    );
  } catch {
    parsed = null;
  }
  const text = cleanReply(parsed?.mensaje, name);
  if (!text) {
    return { character, text: "", clueIds: [], usage: response.usage };
  }
  // Solo aceptamos pistas que este personaje puede revelar ahora y que son nuevas.
  const allowed = new Set(story.revealable(character, discovered));
  const clueIds = [...new Set(Array.isArray(parsed?.pistas) ? parsed.pistas : [])].filter(
    (id) => allowed.has(id) && !discovered.has(id),
  );
  return { character, text, clueIds, usage: response.usage };
}

function clueInfo(story, id) {
  return { id, text: story.clues[id].text, key: !!story.clues[id].key };
}

/** Convierte el historial que manda la web en texto, con límites de tamaño. */
function cleanTranscript(raw, story) {
  if (!Array.isArray(raw)) return "";
  return raw
    .slice(-MAX_TRANSCRIPT_ENTRIES)
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    // Solo remitentes conocidos (o avisos del sistema del propio juego).
    .filter((m) => m.from === "sistema" || story.names[m.from])
    .map((m) => {
      const who = m.from === "sistema" ? "Aviso del juego" : story.names[m.from];
      return `[${who}] ${m.text.trim().slice(0, MAX_ENTRY_CHARS)}`;
    })
    .join("\n");
}

/** Quita "Hugo:" o comillas si el modelo las añade, y recorta lo excesivo. */
function cleanReply(text, name) {
  let t = (text || "").trim();
  const prefixes = [`${name}:`, `[${name}]`, `**${name}:**`];
  for (const p of prefixes) {
    if (t.startsWith(p)) t = t.slice(p.length).trim();
  }
  if ((t.startsWith("«") && t.endsWith("»")) || (t.startsWith('"') && t.endsWith('"'))) {
    t = t.slice(1, -1).trim();
  }
  return t.slice(0, 1200);
}

/** Traduce los errores del SDK a [cuerpo, estado] para la web. */
function upstreamError(error) {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return [{ error: "La clave de Claude del Worker no es válida o no tiene permiso" }, 500];
  }
  if (error instanceof Anthropic.RateLimitError) {
    return [{ error: "Demasiadas peticiones a Claude. Prueba en un momento." }, 429];
  }
  if (error instanceof Anthropic.BadRequestError) {
    return [{ error: "Claude rechazó la petición", message: error.message }, 502];
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return [{ error: "No se pudo conectar con Claude" }, 502];
  }
  if (error instanceof Anthropic.APIError) {
    return [{ error: "Error de Claude", status: error.status ?? null }, 502];
  }
  return [{ error: "Error inesperado en el Worker" }, 500];
}

function corsHeaders(origin, env) {
  const allowOrigin =
    env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN
      ? origin
      : env.ALLOWED_ORIGIN
        ? "null"
        : origin || "*";
  return {
    "access-control-allow-origin": allowOrigin,
    "access-control-allow-methods": "POST, OPTIONS, GET",
    "access-control-allow-headers": "Content-Type, x-access-password",
    "access-control-max-age": "86400",
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    vary: "Origin",
  };
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers });
}
