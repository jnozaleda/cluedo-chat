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

    // Panel de uso (privado): visitas/sesiones y partidas resueltas. No guarda mensajes.
    if (url.pathname === "/api/admin/stats" || url.pathname === "/stats") {
      if (request.method !== "GET") return json({ error: "Método no permitido" }, 405, cors);
      if (!env.ADMIN_TOKEN) return json({ error: "Falta configurar ADMIN_TOKEN en el Worker" }, 500, cors);
      const given = request.headers.get("x-admin-token") || url.searchParams.get("token") || "";
      if (given !== env.ADMIN_TOKEN) return json({ error: "No autorizado" }, 401, cors);
      let data;
      try {
        data = await readStats(env, url.searchParams.get("days"));
      } catch (err) {
        data = { error: "No se pudo leer la base de datos. ¿Has creado D1 y aplicado schema.sql? (" + String(err?.message || err) + ")" };
      }
      if (url.pathname === "/stats") {
        return html(statsPage(data, url.searchParams.get("token") || ""), 200);
      }
      return json(data, 200, cors);
    }

    const postRoutes = ["/api/chat", "/api/detective", "/api/event"];
    if (postRoutes.includes(url.pathname) && request.method !== "POST") {
      return json({ error: "Método no permitido" }, 405, cors);
    }
    if (request.method === "POST" && !postRoutes.includes(url.pathname)) {
      return json({ error: "No encontrado" }, 404, cors);
    }
    if (request.method !== "POST" && url.pathname !== "/" && url.pathname !== "/health" && url.pathname !== "/api/admin/stats" && url.pathname !== "/stats") {
      return json({ error: "No encontrado" }, 404, cors);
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

    // Registro de eventos desde la web (abrir página / caso resuelto). Sin contenido.
    if (url.pathname === "/api/event") {
      const kind = body?.kind;
      if (kind !== "open" && kind !== "solve") {
        return json({ error: "Evento desconocido" }, 400, cors);
      }
      const mode = body?.mode === "detective" ? "detective" : body?.mode === "group" ? "group" : null;
      const meta = {};
      if (Number.isFinite(body?.clues)) meta.clues = Math.max(0, Math.min(50, Math.round(body.clues)));
      if (typeof body?.result === "string") meta.result = body.result.slice(0, 30);
      await logEvent(env, { kind, mode, story: story.id, clientId: body?.clientId, sessionId: body?.sessionId, meta });
      return json({ ok: true }, 200, cors);
    }

    // --- Modo "Solo con Mora" ---
    if (url.pathname === "/api/detective") {
      const req = readDetectiveRequest(body, story);
      if (req.error) return json({ error: req.error }, 400, cors);
      const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
      try {
        const result = await runDetective({ client, model: MODEL, maxTokens: MAX_TOKENS, story, req, cleanReply });
        await logEvent(env, { kind: "detective", mode: "detective", story: story.id, clientId: body?.clientId, sessionId: body?.sessionId, meta: { clues: Array.isArray(body?.discovered) ? body.discovered.length : 0 } });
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
        await logEvent(env, { kind: "chat", mode: "group", story: story.id, clientId: body?.clientId, sessionId: body?.sessionId, meta: { to: character, refused: true } });
        return json({ character, text: null, refused: true }, 200, cors);
      }
      const clues = r.clueIds.map((id) => clueInfo(story, id));
      const solved = discovered.has("confesion") || r.clueIds.includes("confesion");
      await logEvent(env, { kind: "chat", mode: "group", story: story.id, clientId: body?.clientId, sessionId: body?.sessionId, meta: { to: character, clues: clues.length, solved } });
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
    await logEvent(env, { kind: "chat", mode: "group", story: story.id, clientId: body?.clientId, sessionId: body?.sessionId, meta: { to: GROUP, replies: replies.length, solved } });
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

// --- Registro de uso (sin contenido de mensajes) ---

async function logEvent(env, { kind, mode, story, clientId, sessionId, meta }) {
  if (!env.DB) return; // si no hay base enlazada, no rompe nada
  const ts = new Date().toISOString();
  const c = safeId(clientId);
  const s = safeId(sessionId);
  const m = meta && Object.keys(meta).length ? JSON.stringify(meta).slice(0, 500) : null;
  try {
    await env.DB.prepare(
      "INSERT INTO events (ts, kind, mode, story, client_id, session_id, meta) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
      .bind(ts, kind, mode || null, story || null, c, s, m)
      .run();
  } catch (err) {
    // El registro no debe romper el juego.
    console.log("logEvent error", String(err));
  }
}

function safeId(v) {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, 80);
  return /^[a-zA-Z0-9._-]+$/.test(s) ? s : null;
}

async function readStats(env, daysParam) {
  if (!env.DB) return { error: "Falta enlazar la base D1 (ver worker/README.md)" };
  const days = clampInt(daysParam, 1, 90, 30);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const q = (sql) => env.DB.prepare(sql).bind(since);

  const totals = await q(
    `SELECT
      COUNT(*) AS events,
      COUNT(DISTINCT client_id) AS people,
      COUNT(DISTINCT session_id) AS sessions,
      SUM(CASE WHEN kind='open' THEN 1 ELSE 0 END) AS opens,
      SUM(CASE WHEN kind='chat' THEN 1 ELSE 0 END) AS chat_turns,
      SUM(CASE WHEN kind='detective' THEN 1 ELSE 0 END) AS detective_turns,
      SUM(CASE WHEN kind IN ('chat','detective') THEN 1 ELSE 0 END) AS user_messages,
      SUM(CASE WHEN kind='solve' THEN 1 ELSE 0 END) AS solves
     FROM events WHERE ts >= ?1`,
  ).first();

  const byDay = (
    await q(
      `SELECT substr(ts,1,10) AS day,
        COUNT(DISTINCT client_id) AS people,
        COUNT(DISTINCT session_id) AS sessions,
        SUM(CASE WHEN kind='chat' THEN 1 ELSE 0 END) AS chat_turns,
        SUM(CASE WHEN kind='detective' THEN 1 ELSE 0 END) AS detective_turns,
        SUM(CASE WHEN kind IN ('chat','detective') THEN 1 ELSE 0 END) AS user_messages,
        SUM(CASE WHEN kind='solve' THEN 1 ELSE 0 END) AS solves
       FROM events WHERE ts >= ?1
       GROUP BY day ORDER BY day DESC LIMIT 90`,
    ).all()
  ).results;

  const byMode = (
    await q(
      `SELECT mode,
        COUNT(DISTINCT session_id) AS sessions,
        COUNT(DISTINCT client_id) AS people
       FROM events WHERE ts >= ?1 AND mode IS NOT NULL
       GROUP BY mode ORDER BY sessions DESC`,
    ).all()
  ).results;

  const recent = (
    await q(
      `SELECT ts, kind, mode, story, client_id, session_id, meta
       FROM events WHERE ts >= ?1
       ORDER BY ts DESC LIMIT 50`,
    ).all()
  ).results.map((r) => ({
    ...r,
    meta: safeParse(r.meta),
  }));

  return { ok: true, days, since, totals, byDay, byMode, recent };
}

function safeParse(s) {
  if (typeof s !== "string") return s || null;
  try { return JSON.parse(s); } catch { return s; }
}

function clampInt(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function html(body, status) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function statsPage(data, token) {
  const err = data?.error;
  const t = esc(token);
  const days = Number(data?.days || 30);
  const totals = data?.totals || {};
  const byDay = Array.isArray(data?.byDay) ? data.byDay : [];
  const byMode = Array.isArray(data?.byMode) ? data.byMode : [];
  const recent = Array.isArray(data?.recent) ? data.recent : [];

  const cards = [
    ["Personas (navegadores)", totals.people ?? 0, "Identificador anónimo guardado en el navegador"],
    ["Sesiones", totals.sessions ?? 0, "Cada vez que alguien empieza/abre una partida"],
    ["Aperturas", totals.opens ?? 0, "Veces que se abrió el juego"],
    ["Mensajes de usuario", totals.user_messages ?? 0, "Total de mensajes enviados (grupo + Mora)"],
    ["Turnos (chat grupo)", totals.chat_turns ?? 0, "Mensajes enviados al grupo"],
    ["Turnos (Solo con Mora)", totals.detective_turns ?? 0, "Mensajes enviados a Mora"],
    ["Casos resueltos", totals.solves ?? 0, "Partidas que llegaron al final"],
  ];

  const dayRows = byDay.map((d) => `
    <tr>
      <td>${esc(d.day)}</td>
      <td>${d.people ?? 0}</td>
      <td>${d.sessions ?? 0}</td>
      <td>${d.user_messages ?? ((d.chat_turns ?? 0) + (d.detective_turns ?? 0))}</td>
      <td>${d.chat_turns ?? 0}</td>
      <td>${d.detective_turns ?? 0}</td>
      <td>${d.solves ?? 0}</td>
    </tr>`).join("");

  const modeRows = byMode.map((m) => `
    <tr>
      <td>${esc(m.mode === "detective" ? "Solo con Mora" : m.mode === "group" ? "Chat de grupo" : m.mode)}</td>
      <td>${m.sessions ?? 0}</td>
      <td>${m.people ?? 0}</td>
    </tr>`).join("");

  const recentRows = recent.map((r) => {
    const meta = r.meta && typeof r.meta === "object" ? JSON.stringify(r.meta) : (r.meta || "");
    return `
    <tr>
      <td class="mono">${esc(String(r.ts || "").replace('T',' ').replace('Z',' UTC'))}</td>
      <td>${esc(r.kind)}</td>
      <td>${esc(r.mode || "")}</td>
      <td class="mono">${esc(shortId(r.session_id))}</td>
      <td class="mono">${esc(shortId(r.client_id))}</td>
      <td class="mono muted">${esc(meta)}</td>
    </tr>`;
  }).join("");

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>Uso — Cluedo Chat</title>
  <style>
    :root { --bg:#f6f3ee; --ink:#1e1d1b; --muted:#6a6661; --line:#e3ddd6; --card:#fff; --accent:#2f5f5a; }
    *{box-sizing:border-box} body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink);line-height:1.45}
    .wrap{max-width:1180px;margin:0 auto;padding:28px 20px 48px}
    h1{margin:0 0 6px;font-size:30px;font-weight:600;letter-spacing:-.01em}
    .sub{margin:0;color:var(--muted);font-size:14px}
    .top{display:flex;justify-content:space-between;gap:16px;align-items:flex-end;flex-wrap:wrap;margin-bottom:22px}
    .controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
    .pill,button,select{font:inherit;font-size:13px;padding:8px 12px;border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:8px}
    a.pill{text-decoration:none} button{cursor:pointer}
    .cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0 24px}
    .card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px 16px 14px}
    .card .label{font-size:12px;color:var(--muted);margin:0 0 8px}
    .card .value{font-size:30px;font-weight:600;line-height:1;margin:0 0 8px;color:var(--accent)}
    .card .note{font-size:11px;color:#8a8681;margin:0}
    .panel{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;margin-bottom:16px}
    .panel h2{margin:0 0 14px;font-size:15px;font-weight:600}
    table{width:100%;border-collapse:collapse;font-size:13px}
    th,td{padding:9px 10px;border-bottom:1px solid #ece8e2;text-align:left;vertical-align:top}
    th{font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:600}
    tr:last-child td{border-bottom:0}
    .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
    .muted{color:var(--muted)}
    .empty{color:var(--muted);font-size:14px;padding:10px 0}
    .error{background:#fff4f2;border:1px solid #f0d5cf;color:#8a3b2e;padding:14px 16px;border-radius:10px;margin:16px 0}
    .foot{margin-top:18px;font-size:12px;color:var(--muted)}
    @media (max-width:980px){.cards{grid-template-columns:repeat(3,minmax(0,1fr));}}
    @media (max-width:640px){.cards{grid-template-columns:repeat(2,minmax(0,1fr));}.wrap{padding:20px 14px 36px}table{font-size:12px}th,td{padding:8px 6px}}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <h1>Uso de Cluedo Chat</h1>
        <p class="sub">Últimos ${days} días · sin contenido de mensajes · actualizado al cargar</p>
      </div>
      <div class="controls">
        <a class="pill" href="/stats?token=${t}&days=7">7 días</a>
        <a class="pill" href="/stats?token=${t}&days=30">30 días</a>
        <a class="pill" href="/stats?token=${t}&days=90">90 días</a>
        <a class="pill" href="/api/admin/stats?token=${t}&days=${days}">Ver JSON</a>
      </div>
    </div>

    ${err ? `<div class="error"><strong>No se puede mostrar el panel.</strong> ${esc(err)}</div>` : `
    <div class="cards">
      ${cards.map(([label, value, note]) => `
        <div class="card">
          <p class="label">${esc(label)}</p>
          <p class="value">${esc(value)}</p>
          <p class="note">${esc(note)}</p>
        </div>`).join("")}
    </div>

    <div class="panel">
      <h2>Por día</h2>
      ${dayRows ? `<div style="overflow:auto"><table>
        <thead><tr><th>Día (UTC)</th><th>Personas</th><th>Sesiones</th><th>Mensajes usuario</th><th>Turnos grupo</th><th>Turnos Mora</th><th>Resueltos</th></tr></thead>
        <tbody>${dayRows}</tbody>
      </table></div>` : `<p class="empty">Aún no hay datos. Aparecerán cuando alguien use el juego (después de desplegar esta versión y aplicar la base de datos).</p>`}
    </div>

    <div class="panel">
      <h2>Por modo</h2>
      ${modeRows ? `<table>
        <thead><tr><th>Modo</th><th>Sesiones</th><th>Personas</th></tr></thead>
        <tbody>${modeRows}</tbody>
      </table>` : `<p class="empty">Sin datos todavía.</p>`}
    </div>

    <div class="panel">
      <h2>Actividad reciente</h2>
      ${recentRows ? `<div style="overflow:auto"><table>
        <thead><tr><th>Cuándo</th><th>Evento</th><th>Modo</th><th>Sesión</th><th>Persona</th><th>Detalle</th></tr></thead>
        <tbody>${recentRows}</tbody>
      </table></div>` : `<p class="empty">Sin actividad reciente.</p>`}
      <p class="foot">“Persona” = identificador anónimo aleatorio del navegador (no nombre, no correo, no IP). “Sesión” = una partida/visita. No se guarda el texto de los mensajes.</p>
    </div>`}
  </div>
</body>
</html>`;
}

function shortId(v) {
  if (typeof v !== "string" || !v) return "";
  return v.length > 12 ? v.slice(0, 6) + "…" + v.slice(-4) : v;
}
