/**
 * Live AI gateway for SkulFlow.
 *
 * GET  /api/ai  -> { ready, provider, model, vision, free, trialHours }
 * POST /api/ai  -> OpenAI-compatible chat completion.
 *
 * Free AI for every user (no key, no sign-up, 2 hours each day per device):
 *   When no provider key is set on the server, the gateway uses a pool of public
 *   free AI services. The first request of the day starts a signed 2-hour window
 *   for that device and day. The token (which carries the day, UTC) is signed by
 *   the server and sent back in the X-Trial-Token header. After the 2 hours are
 *   used on that day the gateway answers 403 with code TRIAL_ENDED until the next
 *   day, when a new 2-hour window starts. A user's own key or a server key has no
 *   daily limit.
 *
 * Server environment variables (optional, one provider gives unlimited use):
 *   GEMINI_API_KEY          Google Gemini (OpenAI-compatible endpoint, reads pictures)
 *   OPENAI_API_KEY          OpenAI (reads pictures)
 *   ARK_API_KEY             BytePlus ModelArk (reads pictures)
 *   OPENROUTER_API_KEY      OpenRouter (reads pictures)
 *   AI_API_KEY              Any OpenAI-compatible provider. Also set AI_BASE_URL
 *                           and AI_MODEL (and AI_PROVIDER if it is gemini, ark or
 *                           openrouter) when the provider is not OpenAI.
 * Optional: AI_MODEL, AI_BASE_URL, AI_VISION=off, AI_TRIAL_SECRET, AI_TRIAL_HOURS
 *
 * No key is needed in the browser. A saved key in Shacomputec AI still works and
 * is used instead of this gateway for that browser only.
 */

import crypto from "node:crypto";

const LIVE_ORIGIN = "https://shacomputec-skulflow.vercel.app";
const USER_AGENT = "SkulFlow/1.0 (https://shacomputec-skulflow.vercel.app)";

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
    model: "gemini-3.5-flash-lite",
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

/* Public free AI services. No account and no key are needed for this pool.
   Vireonix and flm answer text. VLM Run reads picture pages and diagrams.
   Each service has a fair-use limit for the computer that calls it, and the
   gateway tries the next service when one is busy. */
const FREE_TEXT_PROVIDERS = [
  {
    name: "Vireonix",
    base: "https://vireonix.ai/v1",
    model: "auto",
    headers: {},
  },
  {
    name: "flm",
    base: "https://flm.stonech.at/v1",
    model: "auto",
    headers: { Authorization: "Bearer flm_anonymous" },
  },
  {
    name: "Pollinations",
    base: "https://text.pollinations.ai/openai",
    model: "openai-fast",
    headers: {},
    maxPromptChars: 14000,
  },
];

const FREE_VISION_PROVIDER = {
  name: "VLM Run",
  base: "https://gateway.vlm.run/openai",
  model: "qwen/qwen3.5-0.8b",
  headers: { Authorization: "Bearer vlmrun" },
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

/* ---------------- Daily free window (2 hours each day) ---------------- */

const DEFAULT_TRIAL_HOURS = 2;

function trialHours() {
  const raw = Number(first((process.env || {}).AI_TRIAL_HOURS));
  return Number.isFinite(raw) && raw > 0 && raw <= 24 ? raw : DEFAULT_TRIAL_HOURS;
}

function trialMs() {
  return trialHours() * 60 * 60 * 1000;
}

function trialSecret() {
  const env = process.env || {};
  return first(env.AI_TRIAL_SECRET, env.LICENSE_SIGNING_PRIVATE_KEY) || "skulflow-free-ai-trial-2026";
}

function b64url(buffer) {
  return Buffer.from(buffer).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function trialSignature(payload) {
  return b64url(crypto.createHmac("sha256", trialSecret()).update(payload).digest());
}

/** UTC date key. Ghana time is UTC, so the free time resets at midnight in Ghana. */
function dayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

function newTrialToken(now = Date.now()) {
  const payload = b64url(
    JSON.stringify({ s: now, e: now + trialMs(), d: dayKey(now), n: crypto.randomBytes(6).toString("hex") })
  );
  return `${payload}.${trialSignature(payload)}`;
}

function readTrialToken(token, now = Date.now()) {
  if (!token || typeof token !== "string" || token.length > 400) return { state: "none" };
  const dot = token.indexOf(".");
  if (dot <= 0) return { state: "invalid" };
  const payload = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(trialSignature(payload));
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return { state: "invalid" };
  }
  try {
    const json = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    const data = JSON.parse(json);
    const end = Number(data && data.e);
    const day = typeof (data && data.d) === "string" ? data.d : "";
    if (!Number.isFinite(end) || end <= 0) return { state: "invalid" };
    if (end <= now) return { state: "expired", expiresAt: end, day };
    return { state: "active", expiresAt: end, day };
  } catch {
    return { state: "invalid" };
  }
}

const TRIAL_ENDED_MESSAGE =
  "Your 2 hours of free AI for today have ended. Free AI starts again tomorrow. Open Shacomputec AI and save your own AI key to continue now.";

/* ---------------- Guards ---------------- */

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Trial-Token");
  res.setHeader("Access-Control-Expose-Headers", "X-Trial-Token");
  res.setHeader("Cache-Control", "no-store");
}

/* A small in-memory guard so one computer cannot use the school app's AI without limit.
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
const UPSTREAM_TIMEOUT_MS = 25_000;
const FREE_BUDGET_MS = 25_000;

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
  return { messages: out, images, textChars };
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
    else if (parsed && parsed.detail && parsed.detail.error && typeof parsed.detail.error.message === "string") {
      detail = parsed.detail.error.message;
    }
  } catch {
    // Keep the plain text answer.
  }
  detail = detail.replace(/\s+/g, " ").trim().slice(0, 320);
  return `The AI service answered with ${response.status}.${detail ? ` ${detail}` : ""}`;
}

/** Call one OpenAI-compatible chat endpoint and return its reply or a short error. */
async function fetchCompletion(provider, body, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    const headers = {
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
      ...(provider.headers || {}),
    };
    if (provider.key) headers.Authorization = `Bearer ${provider.key}`;
    const response = await fetch(upstreamUrl(provider.base), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const raw = await response.text();
    if (!response.ok) {
      return { ok: false, timedOut: false, error: errorMessage(response, raw) };
    }
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, timedOut: false, error: "The AI service returned an answer that could not be read." };
    }
    const message = data && data.choices && data.choices[0] && data.choices[0].message;
    if (message && Array.isArray(message.content)) {
      message.content = message.content.map((part) => (part && typeof part.text === "string" ? part.text : "")).join("");
    }
    if (!message || typeof message.content !== "string" || !message.content.trim()) {
      return { ok: false, timedOut: false, error: "The AI service returned an empty answer." };
    }
    return { ok: true, data };
  } catch (error) {
    const timedOut = error && error.name === "AbortError";
    return {
      ok: false,
      timedOut,
      error: timedOut
        ? "The AI service took too long to answer. Try again, or use a smaller file."
        : `The AI service could not be reached. ${error instanceof Error ? error.message : ""}`.trim(),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Try the free text services in order until one answers. */
async function completeFreeText(messages, temperature, textChars) {
  const deadline = Date.now() + FREE_BUDGET_MS;
  const list = FREE_TEXT_PROVIDERS.filter((provider) => !provider.maxPromptChars || textChars <= provider.maxPromptChars);
  for (let i = 0; i < list.length; i += 1) {
    const provider = list[i];
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
    const reserve = (list.length - i - 1) * 2000;
    const timeout = Math.max(2500, Math.min(remaining, remaining - reserve));
    const result = await fetchCompletion(
      provider,
      { model: provider.model, temperature, messages },
      timeout
    );
    if (result.ok) return { ok: true, data: result.data };
  }
  return { ok: false };
}

/** Ask the free picture model to read the pages and write questions. */
async function completeFreeVision(messages, temperature) {
  const provider = FREE_VISION_PROVIDER;
  const result = await fetchCompletion(
    provider,
    // The picture model is small. JSON mode stops it from wrapping or cutting the JSON.
    { model: provider.model, temperature, response_format: { type: "json_object" }, messages },
    FREE_BUDGET_MS
  );
  return result.ok ? { ok: true, data: result.data } : { ok: false };
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();

  const provider = resolveProvider();
  const free = !provider;

  if (req.method === "GET") {
    if (free) {
      return res.status(200).json({
        ready: true,
        provider: "Free AI",
        model: "auto",
        vision: true,
        free: true,
        trialHours: trialHours(),
        message: `Free AI is on. Every user gets ${trialHours()} hours every day on each device with no key. Free time starts again each day.`,
      });
    }
    return res.status(200).json({
      ready: true,
      provider: provider.name,
      model: provider.model,
      vision: provider.vision,
      free: false,
      trialHours: 0,
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: { message: "Use GET or POST." } });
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
  if (!free && !provider.vision && cleaned.images > 0) {
    return res.status(400).json({
      error: { message: "The connected AI model cannot read pictures. Set a vision AI model on the server to read scans and diagrams." },
    });
  }

  const rawTemperature = Number(body.temperature);
  const temperature = Number.isFinite(rawTemperature) ? Math.min(1, Math.max(0, rawTemperature)) : 0.2;

  /* ---------- Free AI pool (no server key) with the daily 2-hour window ---------- */
  if (free) {
    const tokenIn = String(req.headers["x-trial-token"] || body.trialToken || "").trim();
    const trial = readTrialToken(tokenIn);
    const today = dayKey();
    // Only today's used-up window is blocked. A token from an earlier day starts a new day.
    if (trial.state === "expired" && trial.day === today) {
      return res.status(403).json({
        error: { message: TRIAL_ENDED_MESSAGE, code: "TRIAL_ENDED" },
      });
    }

    const result =
      cleaned.images > 0
        ? await completeFreeVision(cleaned.messages, temperature)
        : await completeFreeText(cleaned.messages, temperature, cleaned.textChars);

    if (!result.ok) {
      return res.status(502).json({
        error: {
          message:
            cleaned.images > 0
              ? "The free image reader is busy right now. Send a file with selectable text, add your own AI key that reads pictures, or try again later."
              : "The free AI service is busy right now. Try again in a minute, or add your own AI key in Shacomputec AI.",
        },
      });
    }

    const token = trial.state === "active" && trial.day === today ? tokenIn : newTrialToken();
    res.setHeader("X-Trial-Token", token);
    return res.status(200).json(result.data);
  }

  /* ---------- School's own server AI key ---------- */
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

  const headers = {};
  if (provider.name === "OpenRouter") {
    headers["HTTP-Referer"] = LIVE_ORIGIN;
    headers["X-Title"] = "SkulFlow by shacomputec";
  }
  const result = await fetchCompletion(
    { base: provider.base, key: provider.key, headers },
    upstreamBody,
    UPSTREAM_TIMEOUT_MS
  );
  if (!result.ok) {
    return res.status(502).json({ error: { message: result.error } });
  }
  return res.status(200).json(result.data);
}
