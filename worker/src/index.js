/**
 * Proxy de Cloudflare Worker para Cluedo Chat (modo IA).
 *
 * - Guarda la clave de Claude en el servidor (secreto ANTHROPIC_API_KEY).
 * - Expone POST /api/chat: la web manda "a qué personaje le pregunto, qué le
 *   pregunto, por dónde va la historia y el chat hasta ahora" y recibe la
 *   respuesta del personaje.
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

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 2000; // incluye el "pensamiento" del modelo; la respuesta visible es corta
const MAX_BODY_BYTES = 40_000;
const MAX_QUESTION_CHARS = 500;
const MAX_TRANSCRIPT_ENTRIES = 40;
const MAX_ENTRY_CHARS = 600;

const STORIES = { [EL_FARO.id]: EL_FARO };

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

    if (url.pathname !== "/api/chat") {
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
    const character = body?.character;
    if (!story.characterIds.includes(character)) {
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

    // --- Montar el prompt ---
    const name = story.characterName(character);
    const system = story.systemPrompt(character, discovered);
    const userContent = [
      "Chat del grupo hasta ahora (del más antiguo al más reciente):",
      transcript || "(todavía no hay mensajes)",
      "",
      `Nuevo mensaje de Tú, dirigido a ${name}:`,
      `«${question}»`,
      "",
      `Escribe solo la respuesta de ${name} en el chat.`,
    ].join("\n");

    // --- Llamar a Claude ---
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
    let response;
    try {
      response = await client.messages.create({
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
    } catch (error) {
      return json(...upstreamError(error), cors);
    }

    if (response.stop_reason === "refusal") {
      return json({ character, text: null, refused: true }, 200, cors);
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
      return json({ character, text: null, refused: true }, 200, cors);
    }

    // Solo aceptamos pistas que este personaje puede revelar ahora y que son nuevas.
    const allowed = new Set(story.revealable(character, discovered));
    const newIds = [...new Set(Array.isArray(parsed?.pistas) ? parsed.pistas : [])].filter(
      (id) => allowed.has(id) && !discovered.has(id),
    );
    const clues = newIds.map((id) => ({ id, text: story.clues[id].text, key: !!story.clues[id].key }));
    const solved = discovered.has("confesion") || newIds.includes("confesion");

    return json({ character, text, clues, solved, usage: response.usage }, 200, cors);
  },
};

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
