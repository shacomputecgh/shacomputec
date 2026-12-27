/**
 * Live AI gateway for SkulFlow.
 *
 * GET  /api/ai  -> { ready, provider, model, vision }
 * POST /api/ai  -> OpenAI-compatible chat completion, forwarded to the school app's
 *                  own AI provider. The key stays on the server and is never sent
 *                  to the browser or the desktop app.
 *
 * Server environment variables (set one provider):
 *   GEMINI_API_KEY          Google Gemini (OpenAI-compatible endpoint, reads pictures)
 *   OPENAI_API_KEY          OpenAI (reads pictures)
 *   ARK_API_KEY             BytePlus ModelArk (reads pictures)
 *   OPENROUTER_API_KEY      OpenRouter (reads pictures)
 *   AI_API_KEY              Any OpenAI-compatible provider. Also set AI_BASE_URL
 *                           and AI_MODEL (and AI_PROVIDER if it is gemini, ark or
 *                           openrouter) when the provider is not OpenAI.
 * Optional: AI_MODEL, AI_BASE_URL, AI_VISION=off, AI_ALLOWED_ORIGINS=*
 *
 * No key is needed in the browser. A saved key in Shacomputec AI still works and
 * is used instead of this gateway for that browser only.
 */

const LIVE_ORIGIN = "https://shacomputec-skulflow.vercel.app";

const PROVIDERS = {
  openai: {
    name: "OpenAI",
    base: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    vision: true,
  },
  gemini: {
    name: "Google Gemini",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    vision: true,
  },
  ark: {
    name: "BytePlus ModelArk",
    base: "https://ark.ap-southeast.bytepluses.com/api/v3",
    model: "dola-seed-2-1-turbo-260628",
    vision: true,
  },
  openrouter: {
    name: "OpenRouter",
    base: "https://openrouter.ai/api/v1",
    model: "google/gemini-2.5-flash",
    vision: true,
  },
};

function first(...values) {
  return values.map((value) => String(value ?? "").trim()).find(Boolean) || "";
}

function resolveProvider() {
  const env = process.env || {};
  const base = first(env.AI_BASE_URL);
  const model = first(env.AI_MODEL, env.BYTEPLUS_MODEL_NAME);
  const visionRaw = first(env.AI_VISION).toLowerCase();
  const vision = visionRaw ? !["off", "false", "0", "no"].includes(visionRaw) : undefined;

  const make = (kind, key) => {
    const known = PROVIDERS[kind] || PROVIDERS.openai;
    return {
      key,
      base: base || known.base,
      model: model || known.model,
      name: known.name,
      vision: vision === undefined ? known.vision : vision,
    };
  };

  const generic = first(env.AI_API_KEY);
  if (generic) {
    const kind = first(env.AI_PROVIDER).toLowerCase();
    return make(kind in PROVIDERS ? kind : "openai", generic);
  }
  const gemini = first(env.GEMINI_API_KEY, env.GOOGLE_API_KEY);
  if (gemini) return make("gemini", gemini);
  const openai = first(env.OPENAI_API_KEY);
  if (openai) return make("openai", openai);
  const ark = first(env.ARK_API_KEY, env.BYTEPLUS_API_KEY);
  if (ark) return make("ark", ark);
  const router = first(env.OPENROUTER_API_KEY);
  if (router) return make("openrouter", router);
  return null;
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

/* A small in-memory guard so one computer cannot use the school app's AI key without limit.
   Serverless instances may reset this, so it is a guard, not a full quota system. */
const RATE_LIMIT = 180;
const RATE_WINDOW = 10 * 60 * 1000;
const requestTimes = new Map();

function waitSeconds(ip) {
  const now = Date.now();
  const recent = (requestTimes.get(ip) || []).filter((time) => now - time < RATE_WINDOW);
  if (recent.length >= RATE_LIMIT) {
    return Math.max(1, Math.ceil((RATE_WINDOW - (now - recent[0])) / 1000));
  }
  recent.push(now);
  requestTimes.set(ip, recent);
  if (requestTimes.size > 4000) {
    for (const [key, times] of requestTimes) {
      if (!times.some((time) => now - time < RATE_WINDOW)) requestTimes.delete(key);
    }
  }
  return 0;
}

const MAX_BODY_CHARS = 3_800_000;
const MAX_TEXT_CHARS = 160_000;
const MAX_IMAGES = 8;
const MAX_IMAGE_URL = 1_600_000;

function cleanMessages(messages) {
  if (!Array.isArray(messages)) return { error: "Send a messages list." };
  const out = [];
  let textChars = 0;
  let images = 0;
  for (const raw of messages.slice(-24)) {
    if (!raw || typeof raw !== "object") continue;
    const role = raw.role === "assistant" ? "assistant" : raw.role === "system" ? "system" : "user";
    const content = raw.content;
    if (typeof content === "string") {
      textChars += content.length;
      out.push({ role, content });
      continue;
    }
    if (!Array.isArray(content)) continue;
    const parts = [];
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      if (part.type === "text" && typeof part.text === "string") {
        textChars += part.text.length;
        parts.push({ type: "text", text: part.text });
      } else if (part.type === "image_url") {
        const url = typeof part.image_url === "string" ? part.image_url : part.image_url && part.image_url.url;
        if (typeof url !== "string" || !/^(data:image\/|https:\/\/)/i.test(url)) continue;
        if (url.length > MAX_IMAGE_URL) {
          return { error: "One picture is too big for the AI. Use a smaller file or fewer pages." };
        }
        images += 1;
        parts.push({ type: "image_url", image_url: { url } });
      }
    }
    if (parts.length) out.push({ role, content: parts });
  }
  if (!out.length) return { error: "Write a message first." };
  if (textChars > MAX_TEXT_CHARS) {
    return { error: "The file text is too long for one AI request. Split it into smaller files." };
  }
  if (images > MAX_IMAGES) return { error: "Send 8 pictures or fewer in one AI request." };
  return { messages: out, images };
}

function upstreamUrl(base) {
  const clean = String(base || "").trim().replace(/\/+$/, "");
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return `${clean}/chat/completions`;
}

function errorMessage(response, raw) {
  let detail = String(raw || "").slice(0, 600);
  try {
    const parsed = JSON.parse(raw);
    const err = parsed && parsed.error;
    if (typeof err === "string") detail = err;
    else if (err && typeof err.message === "string") detail = err.message;
    else if (parsed && typeof parsed.message === "string") detail = parsed.message;
  } catch {
    // Keep the plain text answer.
  }
  detail = detail.replace(/\s+/g, " ").trim().slice(0, 320);
  return `The AI service answered with ${response.status}.${detail ? ` ${detail}` : ""}`;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();

  const provider = resolveProvider();

  if (req.method === "GET") {
    if (!provider) {
      return res.status(200).json({
        ready: false,
        provider: "",
        model: "",
        vision: false,
        message: "Live AI is not connected on the server yet.",
      });
    }
    return res.status(200).json({
      ready: true,
      provider: provider.name,
      model: provider.model,
      vision: provider.vision,
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: { message: "Use GET or POST." } });
  }

  if (!provider) {
    return res.status(503).json({
      error: {
        message:
          "Live AI is not connected on the server yet. Add GEMINI_API_KEY, OPENAI_API_KEY or AI_API_KEY in the hosting environment, then redeploy. You can also open Shacomputec AI and save your own key.",
      },
    });
  }

  const ip = String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || (req.socket && req.socket.remoteAddress) || "unknown")
    .split(",")[0]
    .trim();
  const wait = waitSeconds(ip);
  if (wait) {
    res.setHeader("Retry-After", String(wait));
    return res.status(429).json({ error: { message: `Too many AI requests from this computer. Try again in ${wait} seconds.` } });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: { message: "Send JSON." } });
    }
  }
  body = body || {};
  if (typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ error: { message: "Send a JSON object." } });
  }

  const cleaned = cleanMessages(body.messages);
  if (cleaned.error) return res.status(400).json({ error: { message: cleaned.error } });
  if (!provider.vision && cleaned.images > 0) {
    return res.status(400).json({
      error: { message: "The connected AI model cannot read pictures. Set a vision AI model on the server to read scans and diagrams." },
    });
  }

  const rawTemperature = Number(body.temperature);
  const temperature = Number.isFinite(rawTemperature) ? Math.min(1, Math.max(0, rawTemperature)) : 0.2;
  const upstreamBody = {
    model: provider.model,
    temperature,
    messages: cleaned.messages,
  };

  let serialized = "";
  try {
    serialized = JSON.stringify(upstreamBody);
  } catch {
    return res.status(400).json({ error: { message: "The request could not be read." } });
  }
  if (serialized.length > MAX_BODY_CHARS) {
    return res.status(413).json({
      error: { message: "The request is too big for the AI. Use a smaller file or fewer pages." },
    });
  }

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${provider.key}`,
  };
  if (provider.name === "OpenRouter") {
    headers["HTTP-Referer"] = LIVE_ORIGIN;
    headers["X-Title"] = "SkulFlow by shacomputec";
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 27000);
  let upstream;
  let rawReply = "";
  try {
    upstream = await fetch(upstreamUrl(provider.base), {
      method: "POST",
      headers,
      body: serialized,
      signal: controller.signal,
    });
    rawReply = await upstream.text();
  } catch (error) {
    clearTimeout(timer);
    const timedOut = error && error.name === "AbortError";
    return res.status(502).json({
      error: {
        message: timedOut
          ? "The AI service took too long to answer. Try again, or use a smaller file."
          : `The AI service could not be reached. ${error instanceof Error ? error.message : ""}`.trim(),
      },
    });
  }
  clearTimeout(timer);

  if (!upstream.ok) {
    return res.status(502).json({ error: { message: errorMessage(upstream, rawReply) } });
  }

  let data;
  try {
    data = JSON.parse(rawReply);
  } catch {
    return res.status(502).json({ error: { message: "The AI service returned an answer that could not be read." } });
  }
  const message = data && data.choices && data.choices[0] && data.choices[0].message;
  if (message && Array.isArray(message.content)) {
    message.content = message.content.map((part) => (part && typeof part.text === "string" ? part.text : "")).join("");
  }
  if (!message || typeof message.content !== "string" || !message.content.trim()) {
    return res.status(502).json({ error: { message: "The AI service returned an empty answer." } });
  }
  return res.status(200).json(data);
}
