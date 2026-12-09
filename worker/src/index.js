/**
 * Cloudflare Worker proxy for the Cluedo chat demo.
 * - Keeps the Anthropic API key server-side (secret).
 * - Exposes a small /api/chat endpoint the GitHub Pages frontend can call.
 * - Optional: ACCESS_PASSWORD (simple shared password) and ALLOWED_ORIGIN.
 *
 * Secrets (set with `wrangler secret put ...`, never in code):
 *   ANTHROPIC_API_KEY  (required)
 *   ACCESS_PASSWORD    (optional) shared password; client sends x-access-password
 *   ALLOWED_ORIGIN     (optional) exact origin allowed, e.g. https://you.github.io
 */

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_MODEL = "claude-sonnet-4-5-20250929";
const MAX_BODY_BYTES = 60_000;
const MAX_MESSAGES = 40;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const cors = corsHeaders(origin, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return json({ ok: true, service: "cluedo-chat-proxy" }, 200, cors);
    }

    if (url.pathname !== "/api/chat") {
      return json({ error: "Not found" }, 404, cors);
    }

    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405, cors);
    }

    if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) {
      return json({ error: "Origin not allowed" }, 403, cors);
    }

    if (env.ACCESS_PASSWORD) {
      const given = request.headers.get("x-access-password") || "";
      if (given !== env.ACCESS_PASSWORD) {
        return json({ error: "Unauthorized" }, 401, cors);
      }
    }

    if (!env.ANTHROPIC_API_KEY) {
      return json({ error: "Server misconfigured: missing ANTHROPIC_API_KEY" }, 500, cors);
    }

    let body;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_BYTES) {
        return json({ error: "Request too large" }, 413, cors);
      }
      body = JSON.parse(raw);
    } catch {
      return json({ error: "Invalid JSON body" }, 400, cors);
    }

    const messages = Array.isArray(body?.messages) ? body.messages : null;
    const system = typeof body?.system === "string" ? body.system : "";
    if (!messages || messages.length === 0) {
      return json({ error: "Missing messages[]" }, 400, cors);
    }
    if (messages.length > MAX_MESSAGES) {
      return json({ error: "Too many messages" }, 400, cors);
    }

    // Allow only simple text messages to keep the proxy narrow.
    const safeMessages = [];
    for (const m of messages) {
      if (!m || (m.role !== "user" && m.role !== "assistant")) continue;
      if (typeof m.content !== "string" || !m.content.trim()) continue;
      safeMessages.push({ role: m.role, content: m.content.slice(0, 4000) });
    }
    if (safeMessages.length === 0) {
      return json({ error: "No valid messages" }, 400, cors);
    }

    const payload = {
      model: typeof body?.model === "string" ? body.model : DEFAULT_MODEL,
      max_tokens: clampInt(body?.max_tokens, 64, 1024, 700),
      temperature: clampNum(body?.temperature, 0, 1, 0.7),
      system,
      messages: safeMessages,
    };

    let upstream;
    try {
      upstream = await fetch(ANTHROPIC_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": env.ANTHROPIC_API_KEY,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      return json({ error: "Upstream request failed" }, 502, cors);
    }

    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return json({ error: "Invalid upstream response" }, 502, cors);
    }

    if (!upstream.ok) {
      return json(
        {
          error: "Anthropic error",
          status: upstream.status,
          message: data?.error?.message || "Request failed",
        },
        upstream.status,
        cors,
      );
    }

    const content = Array.isArray(data.content)
      ? data.content
          .filter((b) => b && b.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("\n")
      : "";

    return json(
      {
        content,
        stop_reason: data.stop_reason || null,
        usage: data.usage || null,
      },
      200,
      cors,
    );
  },
};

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
    "vary": "Origin",
  };
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), { status, headers });
}

function clampInt(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampNum(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}
