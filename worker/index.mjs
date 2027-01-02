// Freebuff Sites Worker for SkulFlow by shacomputec.
// Serves the built app and the license payment API on one public address.
// Paystack keys, the license signing key and message keys come from Sites secrets (env), never from source.

const PLANS = [
  { id: "single", name: "Single User", priceGhs: 199, days: 365 },
  { id: "school", name: "Single School", priceGhs: 499, days: 365 },
  { id: "community", name: "Community", priceGhs: 899, days: 365 },
  { id: "district", name: "District", priceGhs: 1499, days: 365 },
  { id: "region", name: "Region", priceGhs: 2999, days: 365 },
];

const DAY_MS = 86400000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-gateway-key",
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

function preflight() {
  return new Response(null, { status: 204, headers: { ...CORS, "Cache-Control": "no-store" } });
}

function readMeta(raw) {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === "object" ? raw : {};
}

function saleBuyerName(meta, planName, customer) {
  let name = String(meta?.buyerName || "").trim();
  if (!name && Array.isArray(meta?.custom_fields)) {
    const field = meta.custom_fields.find((item) => item?.variable_name === "buyer_name" || item?.display_name === "Buyer");
    name = String(field?.value || "").trim();
  }
  if (!name && customer) {
    name = [customer.first_name, customer.last_name].filter(Boolean).join(" ").trim() || String(customer.email || "").trim();
  }
  if (planName) {
    const withDash = ` — ${planName}`;
    const withHyphen = ` - ${planName}`;
    if (name.endsWith(withDash)) name = name.slice(0, -withDash.length).trim();
    else if (name.endsWith(withHyphen)) name = name.slice(0, -withHyphen.length).trim();
  }
  return name;
}

function bytesToB64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64url(text) {
  return bytesToB64url(new TextEncoder().encode(text));
}

async function sha256Bytes(text) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

async function scopeCode(scopeId) {
  return bytesToB64url(await sha256Bytes(`SCOPE:${scopeId.trim().toLowerCase()}:SHACOMPUTEC`)).slice(0, 12);
}

async function referenceNonce(reference) {
  const digest = await sha256Bytes(`PAYSTACK:${reference}`);
  return bytesToB64url(digest).slice(0, 6);
}

async function sameSecret(provided, expected) {
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(String(provided || ""))),
    crypto.subtle.digest("SHA-256", encoder.encode(String(expected || ""))),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

function dayNumber(date = new Date()) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

function dayToISO(day) {
  const d = new Date(day * DAY_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

let cachedKeyText = "";
let cachedKey = null;

async function importSigningKey(raw) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("LICENSE_SIGNING_PRIVATE_KEY is not set on the server.");
  if (cachedKey && cachedKeyText === text) return cachedKey;
  let jwk;
  try {
    jwk = JSON.parse(text);
  } catch {
    throw new Error("LICENSE_SIGNING_PRIVATE_KEY is not valid JSON.");
  }
  cachedKey = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  cachedKeyText = text;
  return cachedKey;
}

/** Signed key format SCC2-<payload>.<signature>. Same as src/lib/license.ts and api/_license.js. */
async function signLicenseKey(env, planId, scopeId, nonce) {
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) throw new Error("Unknown license plan.");
  const clean = String(scopeId || "").trim();
  if (!clean) throw new Error("The scope name is required.");
  const key = await importSigningKey(env.LICENSE_SIGNING_PRIVATE_KEY);
  const expiresDay = dayNumber() + plan.days;
  const cleanNonce = String(nonce || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 12);
  const code = cleanNonce || bytesToB64url(crypto.getRandomValues(new Uint8Array(6)));
  const payload = `${plan.id}|${expiresDay.toString(36)}|${code}|${await scopeCode(clean)}`;
  const token = b64url(payload);
  const data = new TextEncoder().encode(`SCC2-${token}`);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, data));
  return {
    key: `SCC2-${token}.${bytesToB64url(signature)}`,
    plan,
    scopeId: clean,
    expiresAt: dayToISO(expiresDay),
  };
}

async function sendEmail({ apiKey, from, to, subject, text }) {
  if (!apiKey) return { ok: false, detail: "No email API key set." };
  if (!from) return { ok: false, detail: "No from email address set." };
  if (!to) return { ok: false, detail: "No recipient email address." };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from, to: [to], subject: subject || "Message from Shacomputec", text }),
    });
    const body = await response.text();
    if (!response.ok) return { ok: false, detail: `Email service error ${response.status}: ${body.slice(0, 160)}` };
    return { ok: true, detail: "Email sent." };
  } catch (error) {
    return { ok: false, detail: `Email request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

const BULKSMSGH_ENDPOINT = "https://clientlogin.bulksmsgh.com/smsapi";
const BULKSMSGH_CODES = {
  "1000": "SMS sent.",
  "1002": "SMS not sent by BulkSMSGH.",
  "1003": "SMS not sent: the BulkSMSGH account has no SMS credit.",
  "1004": "SMS not sent: the BulkSMSGH API key is not valid.",
  "1005": "SMS not sent: the phone number is not valid.",
  "1006": "SMS not sent: the BulkSMSGH sender ID is not valid or not approved.",
  "1008": "SMS not sent: the message is empty.",
};

async function sendSms({ endpoint, apiKey, senderId, to, message }) {
  if (!endpoint) return { ok: false, detail: "No SMS gateway endpoint set. Add your own SMS endpoint in API settings." };
  if (!apiKey) return { ok: false, detail: "No SMS API key set. Add your own SMS API key in API settings." };
  if (!to) return { ok: false, detail: "No recipient phone number." };
  const url = endpoint;
  const isBulkSmsGh = /bulksmsgh\.com/i.test(url);
  try {
    const form = new URLSearchParams({ key: apiKey, to, msg: message, sender_id: senderId || "" });
    const response = isBulkSmsGh
      ? await fetch(`${url}${url.includes("?") ? "&" : "?"}${form.toString()}`)
      : await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        });
    const body = (await response.text()).trim();
    if (!response.ok) return { ok: false, detail: `SMS gateway error ${response.status}: ${body.slice(0, 160)}` };
    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
    let code = body.match(/^\d{4}$/)?.[0] || "";
    if (parsed && typeof parsed === "object") {
      code = String(parsed.code ?? "");
      if (parsed.success === true || code === "1000") return { ok: true, detail: "SMS sent." };
      if (code || parsed.success === false) {
        const why = BULKSMSGH_CODES[code] || String(parsed.message || "SMS gateway refused the message.").slice(0, 160);
        return { ok: false, detail: why };
      }
    }
    if (code && BULKSMSGH_CODES[code]) {
      return code === "1000" ? { ok: true, detail: BULKSMSGH_CODES[code] } : { ok: false, detail: BULKSMSGH_CODES[code] };
    }
    return { ok: true, detail: "SMS sent." };
  } catch (error) {
    return { ok: false, detail: `SMS request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

async function sendWhatsApp({ accountSid, authToken, from, to, message }) {
  if (!accountSid || !authToken) return { ok: false, detail: "Twilio Account SID or Auth Token is missing." };
  if (!from || !to) return { ok: false, detail: "WhatsApp from or recipient number is missing." };
  const cleanTo = to.startsWith("whatsapp:") ? to : `whatsapp:${to}`;
  const cleanFrom = from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;
  try {
    const form = new URLSearchParams({ From: cleanFrom, To: cleanTo, Body: message });
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
    const body = await response.text();
    if (!response.ok) return { ok: false, detail: `WhatsApp service error ${response.status}: ${body.slice(0, 160)}` };
    return { ok: true, detail: "WhatsApp message sent." };
  } catch (error) {
    return { ok: false, detail: `WhatsApp request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

async function deliverLicense(env, { toEmail, toPhone, subject, text }) {
  const results = {};
  if (toEmail && env.RESEND_API_KEY) {
    results.email = await sendEmail({
      apiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM || env.LICENSE_FROM_EMAIL || "Shacomputec <onboarding@resend.dev>",
      to: toEmail,
      subject,
      text,
    });
  } else {
    results.email = { ok: false, detail: "Email not configured or no email given." };
  }
  if (toPhone && env.BULKSMSGH_API_KEY) {
    results.sms = await sendSms({
      endpoint: env.SMS_ENDPOINT || BULKSMSGH_ENDPOINT,
      apiKey: env.BULKSMSGH_API_KEY,
      senderId: env.SMS_SENDER_ID || "Shacomputec",
      to: toPhone,
      message: text,
    });
  } else {
    results.sms = { ok: false, detail: "SMS not configured or no phone given." };
  }
  if (toPhone && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM) {
    results.whatsapp = await sendWhatsApp({
      accountSid: env.TWILIO_ACCOUNT_SID,
      authToken: env.TWILIO_AUTH_TOKEN,
      from: env.TWILIO_WHATSAPP_FROM,
      to: toPhone,
      message: text,
    });
  } else {
    results.whatsapp = { ok: false, detail: "WhatsApp not configured or no phone given." };
  }
  return results;
}

async function handleConfig(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET" && request.method !== "POST") {
    return json({ ok: false, error: "Use GET." }, 405);
  }
  const keys = await readPaystackKeys(env);
  const publicKey = keys.publicKey;
  const secretKey = keys.secretKey;
  const adminKey = String(env.DEVELOPER_ADMIN_KEY || "").trim();
  const signingKey = String(env.LICENSE_SIGNING_PRIVATE_KEY || "").trim();
  const keyLooksRight = /^pk_(test|live)_[A-Za-z0-9]+$/.test(publicKey);
  const liveMode = publicKey.startsWith("pk_live_") && secretKey.startsWith("sk_live_");
  return json({
    ok: true,
    publicKey,
    publicKeyPrefix: publicKey.slice(0, 8),
    publicKeyConfigured: keyLooksRight,
    secretConfigured: Boolean(secretKey),
    adminConfigured: Boolean(adminKey),
    signingConfigured: Boolean(signingKey),
    ready: Boolean(keyLooksRight && secretKey && signingKey),
    liveMode,
    testMode: publicKey.startsWith("pk_test_") || secretKey.startsWith("sk_test_"),
    publicKeySource: keys.publicKeySource,
    secretKeySource: keys.secretKeySource,
  });
}

async function handleVerify(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  const { secretKey: secret } = await readPaystackKeys(env);
  if (!secret) return json({ ok: false, error: "PAYSTACK_SECRET_KEY is not set on the server." }, 500);
  if (!String(env.LICENSE_SIGNING_PRIVATE_KEY || "").trim()) {
    return json({ ok: false, error: "LICENSE_SIGNING_PRIVATE_KEY is not set on the server." }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Send JSON." }, 400);
  }
  body = body || {};
  const reference = String(body.reference || "").trim();
  const planId = String(body.planId || "").trim();
  const scopeId = String(body.scopeId || "").trim();
  const buyerName = String(body.buyerName || "").trim();
  const buyerEmail = String(body.buyerEmail || "").trim();
  const buyerPhone = String(body.buyerPhone || "").trim();

  if (!reference || !planId || !scopeId) {
    return json({ ok: false, error: "reference, planId and scopeId are required." }, 400);
  }
  if (buyerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
    return json({ ok: false, error: "Enter a valid email address." }, 400);
  }
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return json({ ok: false, error: "Unknown license plan." }, 400);

  try {
    const verify = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const data = await verify.json().catch(() => ({}));
    if (!verify.ok || !data.status || data.data?.status !== "success") {
      return json({ ok: false, error: "This payment was not successful." }, 402);
    }
    const tx = data.data;
    if (String(tx.reference || "") !== reference) {
      return json({ ok: false, error: "The payment reference did not match. Contact the developer with your receipt." }, 402);
    }

    const meta = readMeta(tx.metadata);
    const paidPlanId = String(meta.planId || "").trim();
    const paidScopeId = String(meta.scopeId || "").trim();
    if (!paidPlanId || !paidScopeId) {
      return json({ ok: false, error: "This payment has no license details. Start the purchase again from the Buy License page." }, 400);
    }
    if (paidPlanId !== planId || paidScopeId !== scopeId) {
      return json({ ok: false, error: "The plan or exact name does not match the payment. Start the purchase again with the same plan and name." }, 400);
    }

    const currency = String(tx.currency || "").toUpperCase();
    const paidPesewas = Number(tx.amount || 0);
    if (currency !== "GHS" || paidPesewas !== plan.priceGhs * 100) {
      return json({
        ok: false,
        error: `The payment (${currency} ${paidPesewas / 100}) does not match the ${plan.name} plan price (GHS ${plan.priceGhs}).`,
      }, 402);
    }

    const info = await signLicenseKey(env, planId, scopeId, await referenceNonce(reference));
    const message =
      `Shacomputec ${plan.name} license\n` +
      `Key: ${info.key}\n` +
      `For: ${info.scopeId}\n` +
      `Valid until: ${info.expiresAt}\n` +
      `Activate it in the app on the Activation screen with the same name.`;
    const delivery = await deliverLicense(env, {
      toEmail: buyerEmail || String(tx.customer?.email || "").trim(),
      toPhone: buyerPhone,
      subject: "Your Shacomputec license key",
      text: message,
    });

    return json({
      ok: true,
      key: info.key,
      plan: plan.name,
      planId: plan.id,
      scopeId: info.scopeId,
      expiresAt: info.expiresAt,
      buyerName: buyerName || String(tx.customer?.first_name || ""),
      delivery,
    });
  } catch (error) {
    return json({ ok: false, error: `Could not verify the payment: ${error instanceof Error ? error.message : "network error"}` }, 502);
  }
}

async function handleSales(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  const adminKey = String(env.DEVELOPER_ADMIN_KEY || "").trim();
  if (!adminKey) {
    return json({ ok: false, error: "DEVELOPER_ADMIN_KEY is not set on the server. Add it in Sites → Secrets, then deploy again." }, 503);
  }
  const { secretKey: secret } = await readPaystackKeys(env);
  if (!secret) return json({ ok: false, error: "PAYSTACK_SECRET_KEY is not set on the server." }, 500);

  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    body = {};
  }
  const auth = String(request.headers.get("authorization") || "");
  const provided = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
  if (!provided || !(await sameSecret(provided, adminKey))) {
    return json({ ok: false, error: "Wrong or missing developer admin key." }, 401);
  }

  const page = Math.max(1, Number.parseInt(body.page, 10) || 1);
  try {
    const response = await fetch(`https://api.paystack.co/transaction?status=success&perPage=50&page=${page}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.status) {
      return json({ ok: false, error: data.message || `Paystack answered with status ${response.status}.` }, 502);
    }
    const rows = Array.isArray(data.data) ? data.data : [];
    const sales = rows.map((tx) => {
      const meta = readMeta(tx.metadata);
      const plan = PLANS.find((p) => p.id === String(meta.planId || ""));
      return {
        reference: String(tx.reference || ""),
        paidAt: String(tx.paid_at || tx.transaction_date || tx.created_at || ""),
        amount: Number(tx.amount || 0) / 100,
        currency: String(tx.currency || "").toUpperCase(),
        email: String(tx.customer?.email || ""),
        buyerName: saleBuyerName(meta, plan?.name || "", tx.customer || null),
        planId: String(meta.planId || ""),
        planName: plan?.name || "",
        scopeId: String(meta.scopeId || ""),
        channel: String(tx.channel || ""),
      };
    });
    return json({
      ok: true,
      sales,
      page,
      total: typeof data.meta?.total === "number" ? data.meta.total : null,
      hasMore: typeof data.meta?.pageCount === "number" ? page < data.meta.pageCount : rows.length === 50,
    });
  } catch (error) {
    return json({ ok: false, error: `Could not load Paystack sales: ${error instanceof Error ? error.message : "network error"}` }, 502);
  }
}

async function handleIssue(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  const adminKey = String(env.DEVELOPER_ADMIN_KEY || "").trim();
  if (!adminKey) {
    return json({ ok: false, error: "DEVELOPER_ADMIN_KEY is not set on the server. Add it in Sites → Secrets." }, 503);
  }
  if (!String(env.LICENSE_SIGNING_PRIVATE_KEY || "").trim()) {
    return json({ ok: false, error: "LICENSE_SIGNING_PRIVATE_KEY is not set on the server." }, 500);
  }

  let body;
  try {
    body = (await request.json()) || {};
  } catch {
    return json({ ok: false, error: "Send JSON." }, 400);
  }
  const auth = String(request.headers.get("authorization") || "");
  const provided = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
  if (!provided || !(await sameSecret(provided, adminKey))) {
    return json({ ok: false, error: "Wrong or missing developer admin key." }, 401);
  }

  const planId = String(body.planId || "").trim();
  const scopeId = String(body.scopeId || "").trim();
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return json({ ok: false, error: "Unknown license plan." }, 400);
  if (!scopeId) return json({ ok: false, error: "Enter the exact name for the key." }, 400);

  try {
    const info = await signLicenseKey(env, planId, scopeId, "");
    return json({
      ok: true,
      key: info.key,
      plan: plan.name,
      planId: plan.id,
      scopeId: info.scopeId,
      expiresAt: info.expiresAt,
    });
  } catch (error) {
    return json({ ok: false, error: `Could not sign the key: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

async function handleSendMessage(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  const gatewayKey = String(env.SEND_GATEWAY_KEY || "").trim();
  if (gatewayKey && !(await sameSecret(request.headers.get("x-gateway-key") || "", gatewayKey))) {
    return json({ ok: false, error: "Wrong or missing gateway key." }, 401);
  }

  let body;
  try {
    body = (await request.json()) || {};
  } catch {
    return json({ ok: false, error: "Send JSON." }, 400);
  }
  const channel = String(body.channel || "");
  const to = String(body.to || "").trim();
  const subject = String(body.subject || "").trim();
  const message = String(body.message || "").trim();
  const creds = body.credentials || {};
  if (!to) return json({ ok: false, error: "Recipient is required." }, 400);
  if (channel !== "Call" && !message) return json({ ok: false, error: "Message is required." }, 400);

  let result;
  if (channel === "Email") {
    const from = creds.email?.fromEmail
      ? `${creds.email.fromName || "School"} <${creds.email.fromEmail}>`
      : "";
    result = await sendEmail({
      apiKey: creds.email?.apiKey,
      from,
      to,
      subject: subject || "Message from your school",
      text: message,
    });
  } else if (channel === "SMS") {
    result = await sendSms({
      endpoint: creds.sms?.endpoint,
      apiKey: creds.sms?.apiKey,
      senderId: creds.sms?.senderId,
      to,
      message,
    });
  } else if (channel === "WhatsApp") {
    result = await sendWhatsApp({
      accountSid: creds.whatsapp?.accountSid,
      authToken: creds.whatsapp?.authToken,
      from: creds.whatsapp?.from,
      to,
      message,
    });
  } else if (channel === "Call") {
    result = { ok: true, detail: "Call note saved. No call provider is connected." };
  } else {
    return json({ ok: false, error: "Unknown channel." }, 400);
  }

  if (!result.ok) return json({ ok: false, error: result.detail }, 502);
  return json({ ok: true, detail: result.detail });
}

const SYNC_SPACE_RE = /^[a-f0-9]{32}$/;
const MAX_SYNC_BLOB = 2_500_000;

async function ensureSyncTable(env) {
  if (!env.DB) return false;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS sync_blobs (space TEXT PRIMARY KEY, blob TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)"
  ).run();
  return true;
}

async function handleCloudLoad(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ ok: false, error: "Use GET." }, 405);
  try {
    if (!(await ensureSyncTable(env))) {
      return json({ ok: false, error: "Cloud save is not set up on the server yet." }, 503);
    }
    const space = String(new URL(request.url).searchParams.get("space") || "").toLowerCase();
    if (!SYNC_SPACE_RE.test(space)) return json({ ok: false, error: "Enter a valid sync code." }, 400);
    const row = await env.DB.prepare("SELECT blob, version, updated_at FROM sync_blobs WHERE space = ?").bind(space).first();
    if (!row) return json({ ok: false, error: "There is no online save for this sync code yet. Upload from the first computer first." }, 404);
    return json({ ok: true, blob: row.blob, version: Number(row.version), updatedAt: String(row.updated_at) });
  } catch (error) {
    return json({ ok: false, error: `Could not read the online save: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

async function handleCloudSave(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  let body;
  try {
    body = (await request.json()) || {};
  } catch {
    return json({ ok: false, error: "Send JSON." }, 400);
  }
  const space = String(body.space || "").toLowerCase();
  const blob = typeof body.blob === "string" ? body.blob : "";
  const baseVersion = Number.isInteger(body.baseVersion) ? body.baseVersion : -1;
  const force = body.force === true;
  if (!SYNC_SPACE_RE.test(space)) return json({ ok: false, error: "Enter a valid sync code." }, 400);
  if (!blob) return json({ ok: false, error: "There is nothing to upload." }, 400);
  if (blob.length > MAX_SYNC_BLOB) {
    return json({ ok: false, error: "The records are too large to upload. Remove some large images and try again." }, 413);
  }
  if (baseVersion < 0) return json({ ok: false, error: "The save version is missing. Reload the page and try again." }, 400);
  try {
    if (!(await ensureSyncTable(env))) {
      return json({ ok: false, error: "Cloud save is not set up on the server yet." }, 503);
    }
    const row = await env.DB.prepare("SELECT version FROM sync_blobs WHERE space = ?").bind(space).first();
    const current = row ? Number(row.version) : 0;
    if (!force && baseVersion !== current) {
      return json({
        ok: false,
        conflict: true,
        version: current,
        error: row
          ? "The online save is newer than this computer's save. Download it first, or choose Replace online copy."
          : "The online save was removed. Upload again to start a new one.",
      }, 409);
    }
    const next = current + 1;
    const now = new Date().toISOString();
    if (row) {
      await env.DB.prepare("UPDATE sync_blobs SET blob = ?, version = ?, updated_at = ? WHERE space = ?")
        .bind(blob, next, now, space)
        .run();
    } else {
      await env.DB.prepare("INSERT INTO sync_blobs (space, blob, version, updated_at) VALUES (?, ?, ?, ?)")
        .bind(space, blob, next, now)
        .run();
    }
    return json({ ok: true, version: next, updatedAt: now });
  } catch (error) {
    return json({ ok: false, error: `Could not upload the records: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

const DEV_KEY_NAMES = ["PAYSTACK_PUBLIC_KEY", "PAYSTACK_SECRET_KEY"];

async function ensureDevKeysTable(env) {
  if (!env.DB) return false;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS dev_keys (name TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)"
  ).run();
  return true;
}

/** Paystack keys saved from the Developer Console win over the server secrets. */
async function readPaystackKeys(env) {
  let storedPublic = "";
  let storedSecret = "";
  try {
    if (await ensureDevKeysTable(env)) {
      const rows = await env.DB.prepare(
        "SELECT name, value FROM dev_keys WHERE name IN ('PAYSTACK_PUBLIC_KEY','PAYSTACK_SECRET_KEY')"
      ).all();
      for (const row of rows.results || []) {
        if (row.name === "PAYSTACK_PUBLIC_KEY") storedPublic = String(row.value || "").trim();
        if (row.name === "PAYSTACK_SECRET_KEY") storedSecret = String(row.value || "").trim();
      }
    }
  } catch {
    // If the database is not ready, use the server secrets.
  }
  return {
    publicKey: storedPublic || String(env.PAYSTACK_PUBLIC_KEY || env.VITE_PAYSTACK_PUBLIC_KEY || "").trim(),
    secretKey: storedSecret || String(env.PAYSTACK_SECRET_KEY || "").trim(),
    publicKeySource: storedPublic ? "console" : "server",
    secretKeySource: storedSecret ? "console" : "server",
  };
}

async function handleDeveloperKeys(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);

  const adminKey = String(env.DEVELOPER_ADMIN_KEY || "").trim();
  if (!adminKey) return json({ ok: false, error: "DEVELOPER_ADMIN_KEY is not set on the server." }, 503);

  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    return json({ ok: false, error: "Send JSON." }, 400);
  }
  const auth = String(request.headers.get("authorization") || "");
  const provided = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
  if (!provided || !(await sameSecret(provided, adminKey))) {
    return json({ ok: false, error: "Wrong or missing developer admin key." }, 401);
  }
  try {
    if (!(await ensureDevKeysTable(env))) {
      return json({ ok: false, error: "The server database is not ready. Deploy again and try later." }, 503);
    }
  } catch (error) {
    return json({ ok: false, error: `Could not open the key store: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
  try {
    if (body.reset === true) {
      for (const name of DEV_KEY_NAMES) await env.DB.prepare("DELETE FROM dev_keys WHERE name = ?").bind(name).run();
      return json({ ok: true, reset: true });
    }
    const publicKey = typeof body.publicKey === "string" ? body.publicKey.trim() : "";
    const secretKey = typeof body.secretKey === "string" ? body.secretKey.trim() : "";
    if (!publicKey && !secretKey) {
      return json({ ok: false, error: "Enter the Paystack public key or secret key you want to save." }, 400);
    }
    if (publicKey && !/^pk_(test|live)_[A-Za-z0-9]+$/.test(publicKey)) {
      return json({ ok: false, error: "The Paystack public key must start with pk_live_ or pk_test_." }, 400);
    }
    if (secretKey && !/^sk_(test|live)_[A-Za-z0-9]+$/.test(secretKey)) {
      return json({ ok: false, error: "The Paystack secret key must start with sk_live_ or sk_test_." }, 400);
    }
    const now = new Date().toISOString();
    if (publicKey) {
      await env.DB.prepare(
        "INSERT INTO dev_keys (name, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
      ).bind("PAYSTACK_PUBLIC_KEY", publicKey, now).run();
    }
    if (secretKey) {
      await env.DB.prepare(
        "INSERT INTO dev_keys (name, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
      ).bind("PAYSTACK_SECRET_KEY", secretKey, now).run();
    }
    return json({ ok: true, publicKeySaved: Boolean(publicKey), secretKeySaved: Boolean(secretKey) });
  } catch (error) {
    return json({ ok: false, error: `Could not save the keys: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

/* ---------- Public school website (hybrid: manager + school website) ---------- */

const SITE_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,47}$/;

async function ensureSitesTable(env) {
  if (!env.DB) return false;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS sites (slug TEXT PRIMARY KEY, data TEXT NOT NULL, key_hash TEXT NOT NULL, updated_at TEXT NOT NULL)"
  ).run();
  return true;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameHash(a, b) {
  const x = String(a || "");
  const y = String(b || "");
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

function readSiteSlug(value) {
  const slug = String(value || "").trim().toLowerCase();
  return SITE_SLUG_RE.test(slug) ? slug : "";
}

async function handleSitePublish(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    return json({ ok: false, error: "Send JSON." }, 400);
  }
  const slug = readSiteSlug(body.slug);
  if (!slug) return json({ ok: false, error: "Enter a website address with 2 to 48 small letters, numbers or dashes." }, 400);
  try {
    if (!(await ensureSitesTable(env))) {
      return json({ ok: false, error: "The server database is not ready. Deploy again and try later." }, 503);
    }
  } catch (error) {
    return json({ ok: false, error: `Could not open the website store: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
  // Developer recovery: clear the claim on one address when the first browser lost its key.
  // Needs the developer admin key in the Authorization header. Never for normal publishers.
  if (body.reset === true) {
    const adminKey = String(env.DEVELOPER_ADMIN_KEY || "").trim();
    const auth = String(request.headers.get("authorization") || "");
    const provided = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!adminKey || !provided || !(await sameSecret(provided, adminKey))) {
      return json({ ok: false, error: "Wrong or missing developer admin key." }, 401);
    }
    try {
      await env.DB.prepare("DELETE FROM sites WHERE slug = ?").bind(slug).run();
      return json({ ok: true, slug, reset: true });
    } catch (error) {
      return json({ ok: false, error: `Could not reset the website: ${error instanceof Error ? error.message : "server error"}` }, 500);
    }
  }
  const key = typeof body.key === "string" ? body.key.trim() : "";
  if (key.length < 16) return json({ ok: false, error: "The publish key is missing. Reload the page and try again." }, 400);
  try {
    const keyHash = await sha256Hex(key);
    const rows = await env.DB.prepare("SELECT key_hash FROM sites WHERE slug = ?").bind(slug).all();
    const existing = (rows.results || [])[0];
    if (existing && !sameHash(String(existing.key_hash || ""), keyHash)) {
      return json({ ok: false, error: "This website address is already used by another copy. Choose another address in School Website." }, 403);
    }
    if (body.unpublish === true) {
      if (existing) await env.DB.prepare("DELETE FROM sites WHERE slug = ?").bind(slug).run();
      return json({ ok: true, unpublish: true, slug });
    }
    if (!body.site || typeof body.site !== "object") return json({ ok: false, error: "The website content is missing." }, 400);
    const data = JSON.stringify(body.site);
    if (data.length > 800000) {
      return json({ ok: false, error: "The website content is too large. Remove the school logo or shorten the text." }, 413);
    }
    const now = new Date().toISOString();
    if (existing) {
      await env.DB.prepare("UPDATE sites SET data = ?, updated_at = ? WHERE slug = ?").bind(data, now, slug).run();
    } else {
      await env.DB.prepare("INSERT INTO sites (slug, data, key_hash, updated_at) VALUES (?, ?, ?, ?)").bind(slug, data, keyHash, now).run();
    }
    return json({ ok: true, slug, updatedAt: now });
  } catch (error) {
    return json({ ok: false, error: `Could not save the website: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

async function handleSiteGet(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ ok: false, error: "Use GET." }, 405);
  const url = new URL(request.url);
  const slug = readSiteSlug(url.searchParams.get("slug"));
  if (!slug) return json({ ok: false, error: "Enter a school website address." }, 400);
  try {
    if (!(await ensureSitesTable(env))) return json({ ok: false, error: "The server database is not ready. Try later." }, 503);
    const rows = await env.DB.prepare("SELECT data, updated_at FROM sites WHERE slug = ?").bind(slug).all();
    const row = (rows.results || [])[0];
    if (!row) return json({ ok: false, published: false, error: "This school website is not published yet." }, 404);
    let site = null;
    try {
      site = JSON.parse(String(row.data || ""));
    } catch {
      site = null;
    }
    if (!site) return json({ ok: false, error: "The website data on the server is damaged." }, 500);
    return json({ ok: true, slug, site, updatedAt: row.updated_at });
  } catch (error) {
    return json({ ok: false, error: `Could not load the website: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

/* ---------- Hybrid admission system (online form + handwritten form upload) ---------- */

const ADM_LEVELS = ["basic", "shs"];
const ADM_STATUSES = ["Pending", "Under Review", "Corrections Requested", "Approved", "Rejected", "Waitlist"];
const ADM_KINDS = ["form", "birth", "photo", "report", "other"];
const ADM_MIME = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };
const ADM_MAX_FILES = 14;
const ADM_MAX_SETTINGS = 700000;
const ADM_MAX_TEMPLATE = 8 * 1024 * 1024;
const ADM_REF_RE = /^SKF-[A-Z0-9]{2,12}-[A-Z0-9]{4,12}$/;
const ADM_REF_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function admPhone(value) {
  return String(value || "").replace(/\D/g, "");
}

function admSamePhone(a, b) {
  const x = admPhone(a);
  const y = admPhone(b);
  if (x.length < 7 || y.length < 7) return false;
  if (x === y) return true;
  return x.length >= 9 && y.length >= 9 && x.slice(-9) === y.slice(-9);
}

function admToday() {
  return new Date().toISOString().slice(0, 10);
}

function admRandomCode(length) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes).map((b) => ADM_REF_CHARS[b % ADM_REF_CHARS.length]).join("");
}

function admSafeText(value, max = 200) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

async function ensureAdmissionTables(env) {
  if (!env.DB) return false;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS admission_schools (slug TEXT PRIMARY KEY, settings TEXT NOT NULL, updated_at TEXT NOT NULL)"
  ).run();
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS admission_applications (reference TEXT PRIMARY KEY, slug TEXT NOT NULL, level TEXT NOT NULL, method TEXT NOT NULL, status TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, class_name TEXT NOT NULL, academic_year TEXT NOT NULL, data TEXT NOT NULL, docs TEXT NOT NULL, history TEXT NOT NULL, correction TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
  ).run();
  return true;
}

async function readJsonBody(request, maxChars) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > maxChars) return { error: "The upload is too large.", status: 413 };
  let text = "";
  try {
    text = await request.text();
  } catch {
    return { error: "Send JSON.", status: 400 };
  }
  if (text.length > maxChars) return { error: "The upload is too large.", status: 413 };
  try {
    const body = JSON.parse(text);
    return body && typeof body === "object" ? { body } : { error: "Send JSON.", status: 400 };
  } catch {
    return { error: "Send JSON.", status: 400 };
  }
}

function admBase64ToBytes(raw) {
  const clean = String(raw || "").replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!clean) return new Uint8Array(0);
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function admBytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x4000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Check the real file type from its first bytes, not only the name. */
function admSniffMime(bytes) {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return "application/pdf";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  return "";
}

function admCleanFileName(value) {
  const name = String(value || "document")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return name || "document";
}

function admLevelConfig(settings, level) {
  return level === "shs" ? settings?.shs : settings?.basic;
}

function admLevelOpen(settings, level) {
  const config = admLevelConfig(settings, level);
  if (!config || config.open !== true) return { open: false, reason: "Admissions are closed for this level." };
  const deadline = admSafeText(config.deadline, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(deadline) && admToday() > deadline) {
    return { open: false, reason: "The application deadline has passed." };
  }
  return { open: true, reason: "" };
}

function admMaxFileBytes(settings) {
  const mb = Math.min(8, Math.max(1, Number(settings?.maxFileMb) || 4));
  return Math.round(mb * 1024 * 1024);
}

async function admSchoolSite(env, slug) {
  const rows = await env.DB.prepare("SELECT key_hash FROM sites WHERE slug = ?").bind(slug).all();
  const row = (rows.results || [])[0];
  return row ? { keyHash: String(row.key_hash || "") } : null;
}

/** Only the school office that published the website (same private key) can manage admissions. */
async function admRequireAdmin(env, body) {
  const slug = readSiteSlug(body.slug);
  if (!slug) return { error: "Enter the school website address.", status: 400 };
  const key = typeof body.key === "string" ? body.key.trim() : "";
  if (!key) {
    return { error: "Open Admission Management from the school admin page to set up the key.", status: 400 };
  }
  let site = await admSchoolSite(env, slug);
  if (!site || !site.keyHash) {
    // Auto-create a site row so admissions work without publishing the website.
    try {
      await ensureSitesTable(env);
      const data = { school: { name: slug }, website: { slug, published: true } };
      await env.DB.prepare("INSERT INTO sites (slug, key_hash, data, updated_at) VALUES (?, ?, ?, ?)")
        .bind(slug, await sha256Hex(key), JSON.stringify(data), new Date().toISOString())
        .run();
    } catch {
      // The row may already exist; reload it below.
    }
    site = await admSchoolSite(env, slug);
  }
  if (!site || !site.keyHash) {
    return { error: "Could not set up admission access. Try again.", status: 500 };
  }
  if (!sameHash(site.keyHash, await sha256Hex(key))) {
    return { error: "Only the school office that saved this admission key can manage admissions.", status: 403 };
  }
  return { slug };
}

async function admReadSettings(env, slug) {
  const rows = await env.DB.prepare("SELECT settings, updated_at FROM admission_schools WHERE slug = ?").bind(slug).all();
  const row = (rows.results || [])[0];
  if (!row) return null;
  try {
    const settings = JSON.parse(String(row.settings || ""));
    if (!settings || typeof settings !== "object") return null;
    return { settings, updatedAt: String(row.updated_at || "") };
  } catch {
    return null;
  }
}

const ADM_BASIC_CLASSES = [
  "Nursery", "KG 1", "KG 2", "Basic 1", "Basic 2", "Basic 3",
  "Basic 4", "Basic 5", "Basic 6", "Basic 7", "Basic 8", "Basic 9",
];
const ADM_SHS_CLASSES = ["SHS 1 (Placement)", "SHS 2 (Transfer)", "SHS 3 (Transfer)"];
const ADM_CORE_SUBJECTS = [
  "English Language", "Mathematics", "Social Studies", "General Science", "Physical Education and Health (PEH)",
];
const ADM_SHS_PROGRAMMES = [
  { name: "General Science", electives: ["Biology", "Chemistry", "Physics", "Additional Mathematics", "Computer Science", "Geography", "Agriculture"] },
  { name: "General Arts", electives: ["Economics", "Geography", "Government", "History", "Christian Religious Studies", "Islamic Religious Studies", "Literature in English", "Music"] },
  { name: "Business Studies", electives: ["Business Management", "Accounting", "Economics", "Computer Science (ICT in Business)", "Additional Mathematics"] },
  { name: "Home Economics", electives: ["Management in Living", "Food and Nutrition", "Clothing and Textiles", "Biology", "Chemistry"] },
  { name: "Agriculture", electives: ["Agriculture", "Agricultural Science", "Biology", "Chemistry", "Physics", "Geography", "Economics"] },
  { name: "Visual and Performing Arts", electives: ["Art and Design Foundation", "Art and Design Studio", "Music", "Performing Arts", "Design and Communication Technology"] },
  { name: "Applied Technology", electives: ["Design and Communication Technology", "Automobile and Metal Technology", "Building Construction and Wood Technology", "Electrical and Electronic Technology", "Physics", "Additional Mathematics"] },
  { name: "Languages", electives: ["Ghanaian Language", "French", "Arabic", "Spanish", "Literature in English"] },
  { name: "Global Studies", electives: ["Geography", "Law and Diplomacy", "Foreign Language (French, Arabic, Spanish)", "International Trade", "Economics", "Government", "History"] },
];
const ADM_BASIC_REQUIREMENTS =
  "Birth certificate or birth record.\nA recent passport-size photograph.\nThe last school report card (for Basic 2 to Basic 9).\nThe child's health record and immunisation card, where you have it.";
const ADM_BASIC_INSTRUCTIONS =
  "Apply online and download the completed form, or download the blank form and fill it by hand.\nUpload clear photos or a PDF scan of every page.\nKeep your reference number and guardian phone number safe to check your status.";
const ADM_SHS_REQUIREMENTS =
  "Placement form for SHS 1, or an approved transfer letter for SHS 2 and SHS 3.\nBirth certificate or birth record.\nA recent passport-size photograph.\nBECE results slip or the last school report card.";
const ADM_SHS_INSTRUCTIONS =
  "Choose your programme and three elective subjects from the courses your school offers.\nApply online and download the completed form, or download the blank form and fill it by hand.\nUpload clear photos or a PDF scan of every page with your supporting documents.\nKeep your reference number and guardian phone number safe to check your status.";

function admNextAcademicYear(now = new Date()) {
  const year = now.getFullYear();
  const start = now.getMonth() >= 7 ? year : year - 1;
  return `${start}/${start + 1}`;
}

function admClassList(names, capacity = 30) {
  return names.map((name) => ({ name, capacity }));
}

/** Default admission settings, built from the published school website. */
function admDefaultSettingsFromSite(siteData, now) {
  const site = siteData && typeof siteData === "object" ? siteData : {};
  const school = site.school && typeof site.school === "object" ? site.school : {};
  const website = site.website && typeof site.website === "object" ? site.website : {};
  const year = admNextAcademicYear();
  const offerNote =
    "Please come to the school office with the original documents before the reporting date. The admission is complete when the office checks your documents.";
  return {
    school: {
      name: admSafeText(school.name || website.name, 120) || "School",
      motto: admSafeText(school.motto || website.tagline, 160),
      address: admSafeText(website.address, 240),
      phone: admSafeText(website.phone, 60),
      email: admSafeText(website.email, 120),
      ...(typeof school.logo === "string" && school.logo ? { logo: school.logo } : {}),
    },
    basic: {
      open: true,
      academicYear: year,
      deadline: "",
      classes: admClassList(ADM_BASIC_CLASSES),
      requirements: ADM_BASIC_REQUIREMENTS,
      instructions: ADM_BASIC_INSTRUCTIONS,
      reportingDate: "",
      reportingTime: "8:00 AM",
      offerNote,
      coreSubjects: [],
      programmes: [],
    },
    shs: {
      open: true,
      academicYear: year,
      deadline: "",
      classes: admClassList(ADM_SHS_CLASSES),
      requirements: ADM_SHS_REQUIREMENTS,
      instructions: ADM_SHS_INSTRUCTIONS,
      reportingDate: "",
      reportingTime: "8:00 AM",
      offerNote,
      coreSubjects: [...ADM_CORE_SUBJECTS],
      programmes: ADM_SHS_PROGRAMMES.map((p) => ({ name: p.name, enabled: true, electives: [...p.electives] })),
    },
    maxFileMb: 4,
    updatedAt: now,
  };
}

async function admReadSiteData(env, slug) {
  try {
    const rows = await env.DB.prepare("SELECT data FROM sites WHERE slug = ?").bind(slug).all();
    const row = (rows.results || [])[0];
    if (!row) {
      // Admission does not need a published school website. Use a minimal record.
      return { school: { name: slug }, website: { slug, published: true } };
    }
    return JSON.parse(String(row.data || ""));
  } catch {
    return { school: { name: slug }, website: { slug, published: true } };
  }
}

/** Open a published school's portal with default settings when the office has not saved any yet. */
async function admEnsureSettings(env, slug) {
  const existing = await admReadSettings(env, slug);
  if (existing) return existing;
  const siteData = await admReadSiteData(env, slug);
  if (!siteData) return null;
  const now = new Date().toISOString();
  const settings = admDefaultSettingsFromSite(siteData, now);
  try {
    await env.DB.prepare("INSERT INTO admission_schools (slug, settings, updated_at) VALUES (?, ?, ?)")
      .bind(slug, JSON.stringify(settings), now)
      .run();
  } catch {
    // Another request may have created it at the same time.
    return admReadSettings(env, slug);
  }
  return { settings, updatedAt: now };
}

function admParseRow(row) {
  const parse = (value, fallback) => {
    try {
      const out = JSON.parse(String(value || ""));
      return out == null ? fallback : out;
    } catch {
      return fallback;
    }
  };
  return {
    reference: String(row.reference || ""),
    slug: String(row.slug || ""),
    level: row.level === "shs" ? "shs" : "basic",
    method: row.method === "manual" ? "manual" : "online",
    status: ADM_STATUSES.includes(row.status) ? row.status : "Pending",
    name: String(row.name || ""),
    phone: String(row.phone || ""),
    className: String(row.class_name || ""),
    academicYear: String(row.academic_year || ""),
    data: parse(row.data, {}),
    docs: parse(row.docs, []),
    history: parse(row.history, []),
    correction: String(row.correction || ""),
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
  };
}

function admSummary(app) {
  return {
    reference: app.reference,
    level: app.level,
    method: app.method,
    status: app.status,
    name: app.name,
    phone: app.phone,
    className: app.className,
    academicYear: app.academicYear,
    programme: typeof app.data?.programme === "string" ? app.data.programme : "",
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
    correction: app.correction,
    docs: (Array.isArray(app.docs) ? app.docs : []).map((d) => ({
      id: String(d.id || ""),
      kind: String(d.kind || "other"),
      name: String(d.name || "document"),
      mime: String(d.mime || ""),
      size: Number(d.size) || 0,
      verified: d.verified === true,
      verifiedBy: String(d.verifiedBy || ""),
      verifiedAt: String(d.verifiedAt || ""),
      uploadedAt: String(d.uploadedAt || ""),
    })),
  };
}

async function admNewReference(env, provided) {
  const clean = String(provided || "").trim().toUpperCase();
  if (ADM_REF_RE.test(clean)) {
    const taken = await env.DB.prepare("SELECT reference FROM admission_applications WHERE reference = ?").bind(clean).first();
    if (!taken) return clean;
  }
  for (let i = 0; i < 6; i += 1) {
    const ref = `SKF-${new Date().getFullYear()}-${admRandomCode(6)}`;
    const taken = await env.DB.prepare("SELECT reference FROM admission_applications WHERE reference = ?").bind(ref).first();
    if (!taken) return ref;
  }
  return `SKF-${new Date().getFullYear()}-${admRandomCode(8)}`;
}

function admValidOnlineData(level, settings, data) {
  const problems = [];
  if (!data || typeof data !== "object") return ["The application form is empty."];
  if (admSafeText(data.fullName, 120).length < 2) problems.push("Enter the applicant's full name.");
  if (data.gender !== "M" && data.gender !== "F") problems.push("Choose the applicant's gender.");
  if (!admSafeText(data.dob, 20)) problems.push("Enter the date of birth.");
  if (typeof data.photo !== "string" || !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(data.photo)) {
    problems.push("Upload the applicant's passport photograph.");
  }
  const config = admLevelConfig(settings, level) || {};
  const classes = Array.isArray(config.classes) ? config.classes.map((c) => String(c.name || "")) : [];
  if (!classes.includes(admSafeText(data.className, 80))) problems.push("Choose the class you are applying for.");
  if (admSafeText(data.guardianName, 120).length < 2) problems.push("Enter the parent or guardian's name.");
  if (admPhone(data.guardianPhone).length < 7) problems.push("Enter a valid parent or guardian phone number.");
  if (data.declaration !== true) problems.push("Accept the declaration before you submit.");
  if (level === "shs") {
    const programmes = Array.isArray(config.programmes) ? config.programmes.filter((p) => p && p.enabled !== false) : [];
    const programme = programmes.find((p) => p.name === admSafeText(data.programme, 80));
    if (!programme) problems.push("Choose your SHS programme.");
    const list = programme && Array.isArray(programme.electives) ? programme.electives : [];
    const picks = [data.elective1, data.elective2, data.elective3].map((v) => admSafeText(v, 80));
    if (programme && picks.some((v) => !v)) problems.push("Choose three elective subjects.");
    if (programme && picks.some((v) => v && !list.includes(v))) problems.push("Choose electives from the selected programme.");
    if (picks[0] && picks[1] && picks[0] === picks[1]) problems.push("Choose three different elective subjects.");
    if (picks[0] && picks[2] && picks[0] === picks[2]) problems.push("Choose three different elective subjects.");
    if (picks[1] && picks[2] && picks[1] === picks[2]) problems.push("Choose three different elective subjects.");
  }
  return problems;
}

function admCleanOnlineData(data, level, settings) {
  const config = admLevelConfig(settings, level) || {};
  const text = (key, max = 200) => admSafeText(data[key], max);
  const photo =
    typeof data.photo === "string" &&
    data.photo.length < 500000 &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(data.photo)
      ? data.photo
      : "";
  return {
    fullName: text("fullName", 120),
    surname: text("surname", 60),
    otherNames: text("otherNames", 80),
    gender: data.gender === "F" ? "F" : "M",
    dob: text("dob", 20),
    nationality: text("nationality", 60),
    hometown: text("hometown", 80),
    birthCertNo: text("birthCertNo", 60),
    className: text("className", 80),
    academicYear: text("academicYear", 20) || admSafeText(config.academicYear, 20),
    previousSchool: text("previousSchool", 120),
    previousClass: text("previousClass", 60),
    programme: level === "shs" ? text("programme", 80) : "",
    preferredProgramme: level === "shs" ? text("preferredProgramme", 80) : "",
    elective1: level === "shs" ? text("elective1", 80) : "",
    elective2: level === "shs" ? text("elective2", 80) : "",
    elective3: level === "shs" ? text("elective3", 80) : "",
    additionalElective: level === "shs" ? text("additionalElective", 80) : "",
    coreSubjects: level === "shs" ? (Array.isArray(config.coreSubjects) ? config.coreSubjects : []).map((s) => admSafeText(s, 80)).filter(Boolean) : [],
    guardianName: text("guardianName", 120),
    guardianRelation: text("guardianRelation", 60),
    guardianPhone: text("guardianPhone", 40),
    guardianAltPhone: text("guardianAltPhone", 40),
    guardianEmail: text("guardianEmail", 120),
    guardianOccupation: text("guardianOccupation", 80),
    guardianAddress: text("guardianAddress", 200),
    resultsSummary: text("resultsSummary", 200),
    achievements: text("achievements", 200),
    bloodGroup: text("bloodGroup", 20),
    allergies: text("allergies", 160),
    conditions: text("conditions", 160),
    medication: text("medication", 160),
    emergencyContact: text("emergencyContact", 120),
    nhisNumber: text("nhisNumber", 40),
    declaration: true,
    parentSignature: text("parentSignature", 80),
    applicantSignature: text("applicantSignature", 80),
    dateSigned: text("dateSigned", 20),
    photo,
  };
}

/* ----- Public endpoints ----- */

async function handleAdmissionSettings(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ ok: false, error: "Use GET." }, 405);
  const slug = readSiteSlug(new URL(request.url).searchParams.get("slug"));
  if (!slug) return json({ ok: false, error: "Enter a school website address." }, 400);
  try {
    if (!(await ensureAdmissionTables(env))) return json({ ok: false, error: "The server database is not ready." }, 503);
    const stored = await admEnsureSettings(env, slug);
    if (!stored) return json({ ok: false, error: "This school has not opened its admission portal yet." }, 404);
    // Vacancies use the approved applications for each class.
    const counts = { basic: {}, shs: {} };
    try {
      const rows = await env.DB.prepare(
        "SELECT level, class_name, COUNT(*) AS n FROM admission_applications WHERE slug = ? AND status = 'Approved' GROUP BY level, class_name"
      ).bind(slug).all();
      for (const row of rows.results || []) {
        const lv = row.level === "shs" ? "shs" : "basic";
        const key = String(row.class_name || "");
        if (key) counts[lv][key] = Number(row.n) || 0;
      }
    } catch {
      // The portal still opens without the counts.
    }
    return json({ ok: true, slug, settings: stored.settings, counts, updatedAt: stored.updatedAt });
  } catch (error) {
    return json({ ok: false, error: `Could not load admissions: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

async function handleAdmissionTemplate(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ ok: false, error: "Use GET." }, 405);
  const params = new URL(request.url).searchParams;
  const slug = readSiteSlug(params.get("slug"));
  const level = params.get("level") === "shs" ? "shs" : "basic";
  if (!slug) return json({ ok: false, error: "Enter a school website address." }, 400);
  try {
    if (!(await ensureAdmissionTables(env))) return json({ ok: false, error: "The server database is not ready." }, 503);
    if (!env.FILES) return json({ ok: false, error: "File storage is not set up on the server yet." }, 503);
    const stored = await admEnsureSettings(env, slug);
    const meta = stored?.settings?.templates?.[level];
    if (!meta) return json({ ok: false, error: "No official template has been uploaded. Use the generated blank form." }, 404);
    const object = await env.FILES.get(`admission-template/${slug}/${level}.pdf`);
    if (!object) return json({ ok: false, error: "The template file is missing on the server. Ask the school to upload it again." }, 404);
    const headers = {
      ...CORS,
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="admission-form-${level}.pdf"`,
      "Cache-Control": "no-store",
    };
    return new Response(object.body, { status: 200, headers });
  } catch (error) {
    return json({ ok: false, error: `Could not load the template: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

async function handleAdmissionOnline(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const parsed = await readJsonBody(request, 400000);
  if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
  const body = parsed.body;
  const slug = readSiteSlug(body.slug);
  const level = body.level === "shs" ? "shs" : "basic";
  if (!slug) return json({ ok: false, error: "The school is missing." }, 400);
  try {
    if (!(await ensureAdmissionTables(env))) return json({ ok: false, error: "The server database is not ready." }, 503);
    const stored = await admEnsureSettings(env, slug);
    if (!stored) return json({ ok: false, error: "This school has not opened its admission portal yet." }, 404);
    const open = admLevelOpen(stored.settings, level);
    if (!open.open) return json({ ok: false, error: open.reason }, 409);
    const problems = admValidOnlineData(level, stored.settings, body.data);
    if (problems.length) return json({ ok: false, error: problems[0], problems }, 400);
    const data = admCleanOnlineData(body.data, level, stored.settings);
    const provided = typeof body.data?.reference === "string" ? body.data.reference : "";
    const reference = await admNewReference(env, provided);
    const now = new Date().toISOString();
    const history = [{ at: now, action: "Application submitted", note: "Online application received.", by: "Applicant" }];
    await env.DB.prepare(
      "INSERT INTO admission_applications (reference, slug, level, method, status, name, phone, class_name, academic_year, data, docs, history, correction, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(reference, slug, level, "online", "Pending", data.fullName, data.guardianPhone, data.className, data.academicYear, JSON.stringify(data), "[]", JSON.stringify(history), "", now, now)
      .run();
    return json({ ok: true, reference, status: "Pending" });
  } catch (error) {
    return json({ ok: false, error: `Could not save the application: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

async function handleAdmissionManual(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const parsed = await readJsonBody(request, 48000000);
  if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
  const body = parsed.body;
  const slug = readSiteSlug(body.slug);
  const level = body.level === "shs" ? "shs" : "basic";
  if (!slug) return json({ ok: false, error: "The school is missing." }, 400);
  try {
    if (!(await ensureAdmissionTables(env))) return json({ ok: false, error: "The server database is not ready." }, 503);
    if (!env.FILES) return json({ ok: false, error: "File storage is not set up on the server yet." }, 503);
    const stored = await admEnsureSettings(env, slug);
    if (!stored) return json({ ok: false, error: "This school has not opened its admission portal yet." }, 404);
    const open = admLevelOpen(stored.settings, level);
    if (!open.open) return json({ ok: false, error: open.reason }, 409);
    const info = body.data && typeof body.data === "object" ? body.data : {};
    const fullName = admSafeText(info.fullName, 120);
    const guardianPhone = admSafeText(info.guardianPhone, 40);
    const className = admSafeText(info.className, 80);
    const config = admLevelConfig(stored.settings, level) || {};
    const classes = Array.isArray(config.classes) ? config.classes.map((c) => String(c.name || "")) : [];
    if (fullName.length < 2) return json({ ok: false, error: "Enter the applicant's full name." }, 400);
    if (admPhone(guardianPhone).length < 7) return json({ ok: false, error: "Enter a valid parent or guardian phone number." }, 400);
    if (!classes.includes(className)) return json({ ok: false, error: "Choose the class you are applying for." }, 400);
    const files = Array.isArray(body.files) ? body.files : [];
    if (!files.length) return json({ ok: false, error: "Upload the completed admission form." }, 400);
    if (files.length > ADM_MAX_FILES) return json({ ok: false, error: `Upload ${ADM_MAX_FILES} files or fewer at a time.` }, 400);
    const maxBytes = admMaxFileBytes(stored.settings);
    const prepared = [];
    let totalBytes = 0;
    for (const file of files) {
      if (!file || typeof file !== "object") return json({ ok: false, error: "One uploaded file is not valid." }, 400);
      const kind = ADM_KINDS.includes(file.kind) ? file.kind : "other";
      const mime = String(file.mime || "").toLowerCase();
      if (!ADM_MIME[mime]) return json({ ok: false, error: "Only PDF, JPG, JPEG and PNG files are allowed." }, 400);
      let bytes;
      try {
        bytes = admBase64ToBytes(file.data);
      } catch {
        return json({ ok: false, error: "One uploaded file could not be read. Choose the file again." }, 400);
      }
      if (!bytes.length) return json({ ok: false, error: "One uploaded file is empty." }, 400);
      if (bytes.length > maxBytes) {
        return json({ ok: false, error: `${admCleanFileName(file.name)} is larger than ${Math.round(maxBytes / (1024 * 1024))} MB.` }, 413);
      }
      totalBytes += bytes.length;
      if (totalBytes > maxBytes * ADM_MAX_FILES) return json({ ok: false, error: "The total upload is too large. Remove some files and try again." }, 413);
      const sniffed = admSniffMime(bytes);
      if (sniffed !== mime) return json({ ok: false, error: `${admCleanFileName(file.name)} is not a real ${ADM_MIME[mime].toUpperCase()} file.` }, 400);
      prepared.push({ kind, name: admCleanFileName(file.name), mime, bytes });
    }

    let reference = "";
    let existing = null;
    if (typeof info.reference === "string" && info.reference.trim()) {
      const wanted = info.reference.trim().toUpperCase();
      if (!ADM_REF_RE.test(wanted)) return json({ ok: false, error: "That reference number is not valid. Leave it blank to get a new one." }, 400);
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE reference = ?").bind(wanted).all();
      const row = (rows.results || [])[0];
      if (row) {
        const app = admParseRow(row);
        if (app.slug !== slug || !admSamePhone(app.phone, guardianPhone)) {
          return json({ ok: false, error: "That reference number belongs to another application. Leave it blank to get a new one." }, 409);
        }
        existing = app;
        reference = app.reference;
      } else {
        reference = wanted;
      }
    } else {
      reference = await admNewReference(env, "");
    }

    if (!existing && !prepared.some((p) => p.kind === "form")) {
      return json({ ok: false, error: "Upload at least one page of the completed admission form." }, 400);
    }

    const now = new Date().toISOString();
    const docs = existing ? [...existing.docs] : [];
    const uploadedKeys = [];
    try {
      for (const item of prepared) {
        const docId = `d${admRandomCode(8).toLowerCase()}`;
        const key = `admissions/${slug}/${reference}/${docId}`;
        await env.FILES.put(key, item.bytes, { httpMetadata: { contentType: item.mime } });
        uploadedKeys.push(key);
        docs.push({
          id: docId,
          kind: item.kind,
          name: item.name,
          mime: item.mime,
          size: item.bytes.length,
          verified: false,
          uploadedAt: now,
        });
      }
      const history = existing ? [...existing.history] : [];
      history.push({
        at: now,
        action: existing ? "Documents uploaded again" : "Manual application submitted",
        note: `${prepared.length} file${prepared.length === 1 ? "" : "s"} uploaded with the handwritten form.`,
        by: "Applicant",
      });
      if (existing) {
        await env.DB.prepare(
          "UPDATE admission_applications SET name = ?, phone = ?, class_name = ?, academic_year = ?, status = ?, docs = ?, history = ?, correction = ?, updated_at = ? WHERE reference = ?"
        )
          .bind(fullName, guardianPhone, className, admSafeText(admLevelConfig(stored.settings, level)?.academicYear, 20), "Under Review", JSON.stringify(docs), JSON.stringify(history), "", now, reference)
          .run();
      } else {
        history.unshift({ at: now, action: "Application submitted", note: "Handwritten form uploaded for review.", by: "Applicant" });
        const data = { fullName, guardianPhone, className, academicYear: admSafeText(admLevelConfig(stored.settings, level)?.academicYear, 20), reference };
        await env.DB.prepare(
          "INSERT INTO admission_applications (reference, slug, level, method, status, name, phone, class_name, academic_year, data, docs, history, correction, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
          .bind(reference, slug, level, "manual", "Pending", fullName, guardianPhone, className, data.academicYear, JSON.stringify(data), JSON.stringify(docs), JSON.stringify(history), "", now, now)
          .run();
      }
      return json({ ok: true, reference, status: existing ? "Under Review" : "Pending" });
    } catch (error) {
      for (const key of uploadedKeys) {
        try {
          await env.FILES.delete(key);
        } catch {
          // The file stays in storage. The database row was not saved.
        }
      }
      throw error;
    }
  } catch (error) {
    return json({ ok: false, error: `Could not save the application: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

async function handleAdmissionStatus(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const parsed = await readJsonBody(request, 10000);
  if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
  const body = parsed.body;
  const slug = readSiteSlug(body.slug);
  const reference = admSafeText(body.reference, 40).toUpperCase();
  const phone = admSafeText(body.phone, 40);
  if (!slug || !reference || !phone) return json({ ok: false, error: "Enter the reference number and the guardian phone number." }, 400);
  try {
    if (!(await ensureAdmissionTables(env))) return json({ ok: false, error: "The server database is not ready." }, 503);
    const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE reference = ? AND slug = ?").bind(reference, slug).all();
    const row = (rows.results || [])[0];
    if (!row) return json({ ok: false, error: "No application matches that reference number. Check the number and try again." }, 404);
    const app = admParseRow(row);
    if (!admSamePhone(app.phone, phone)) return json({ ok: false, error: "The phone number does not match this application." }, 403);
    const stored = (await admReadSettings(env, slug)) || (await admEnsureSettings(env, slug));
    return json({
      ok: true,
      application: app,
      settings: stored ? stored.settings : null,
      updatedAt: stored ? stored.updatedAt : "",
    });
  } catch (error) {
    return json({ ok: false, error: `Could not check the application: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

/* ----- Admin endpoint (school office key) ----- */

async function handleAdmissionAdmin(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const parsed = await readJsonBody(request, 30000000);
  if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
  const body = parsed.body;
  const auth = await admRequireAdmin(env, body);
  if (auth.error) return json({ ok: false, error: auth.error }, auth.status);
  const slug = auth.slug;
  const action = String(body.action || "");
  const actor = admSafeText(body.actor, 80) || "School office";
  try {
    if (!(await ensureAdmissionTables(env))) return json({ ok: false, error: "The server database is not ready." }, 503);

    if (action === "load") {
      const stored = await admReadSettings(env, slug);
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE slug = ? ORDER BY created_at DESC LIMIT 500").bind(slug).all();
      const applications = (rows.results || []).map((row) => admSummary(admParseRow(row)));
      return json({ ok: true, settings: stored ? stored.settings : null, updatedAt: stored ? stored.updatedAt : "", applications });
    }

    if (action === "full") {
      const stored = await admReadSettings(env, slug);
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE slug = ? ORDER BY created_at DESC LIMIT 500").bind(slug).all();
      const applications = (rows.results || []).map((row) => admParseRow(row));
      return json({ ok: true, settings: stored ? stored.settings : null, applications });
    }

    if (action === "save-settings") {
      const settings = body.settings;
      if (!settings || typeof settings !== "object") return json({ ok: false, error: "The admission settings are missing." }, 400);
      const raw = JSON.stringify(settings);
      if (raw.length > ADM_MAX_SETTINGS) return json({ ok: false, error: "The admission settings are too large. Use a smaller school logo." }, 413);
      const now = new Date().toISOString();
      const existing = await admReadSettings(env, slug);
      const next = { ...settings, updatedAt: now };
      if (existing) {
        await env.DB.prepare("UPDATE admission_schools SET settings = ?, updated_at = ? WHERE slug = ?").bind(JSON.stringify(next), now, slug).run();
      } else {
        await env.DB.prepare("INSERT INTO admission_schools (slug, settings, updated_at) VALUES (?, ?, ?)").bind(slug, JSON.stringify(next), now).run();
      }
      return json({ ok: true, settings: next, updatedAt: now });
    }

    if (action === "get") {
      const reference = admSafeText(body.reference, 40).toUpperCase();
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE reference = ? AND slug = ?").bind(reference, slug).all();
      const row = (rows.results || [])[0];
      if (!row) return json({ ok: false, error: "That application was not found." }, 404);
      return json({ ok: true, application: admParseRow(row) });
    }

    if (action === "review") {
      const reference = admSafeText(body.reference, 40).toUpperCase();
      const status = String(body.status || "");
      const note = admSafeText(body.note, 600);
      if (!ADM_STATUSES.includes(status)) return json({ ok: false, error: "Choose a valid admission status." }, 400);
      if (status === "Corrections Requested" && !note) return json({ ok: false, error: "Write what the applicant must correct." }, 400);
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE reference = ? AND slug = ?").bind(reference, slug).all();
      const row = (rows.results || [])[0];
      if (!row) return json({ ok: false, error: "That application was not found." }, 404);
      const app = admParseRow(row);
      const now = new Date().toISOString();
      const history = [...app.history];
      history.push({
        at: now,
        action: status === "Corrections Requested" ? "Corrections requested" : `Status changed to ${status}`,
        note,
        by: actor,
      });
      const correction = status === "Corrections Requested" ? note : "";
      await env.DB.prepare("UPDATE admission_applications SET status = ?, correction = ?, history = ?, updated_at = ? WHERE reference = ?")
        .bind(status, correction, JSON.stringify(history), now, reference)
        .run();
      return json({ ok: true, reference, status, updatedAt: now });
    }

    if (action === "verify-doc") {
      const reference = admSafeText(body.reference, 40).toUpperCase();
      const docId = admSafeText(body.docId, 40);
      const verified = body.verified === true;
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE reference = ? AND slug = ?").bind(reference, slug).all();
      const row = (rows.results || [])[0];
      if (!row) return json({ ok: false, error: "That application was not found." }, 404);
      const app = admParseRow(row);
      const doc = app.docs.find((d) => d.id === docId);
      if (!doc) return json({ ok: false, error: "That document was not found." }, 404);
      const now = new Date().toISOString();
      const docs = app.docs.map((d) =>
        d.id === docId ? { ...d, verified, verifiedBy: verified ? actor : "", verifiedAt: verified ? now : "" } : d
      );
      const history = [...app.history, { at: now, action: verified ? "Document verified" : "Document marked not verified", note: admCleanFileName(doc.name), by: actor }];
      await env.DB.prepare("UPDATE admission_applications SET docs = ?, history = ?, updated_at = ? WHERE reference = ?")
        .bind(JSON.stringify(docs), JSON.stringify(history), now, reference)
        .run();
      return json({ ok: true, docs: docs.map((d) => ({ ...d })) });
    }

    if (action === "doc") {
      const reference = admSafeText(body.reference, 40).toUpperCase();
      const docId = admSafeText(body.docId, 40);
      if (!env.FILES) return json({ ok: false, error: "File storage is not set up on the server yet." }, 503);
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE reference = ? AND slug = ?").bind(reference, slug).all();
      const row = (rows.results || [])[0];
      if (!row) return json({ ok: false, error: "That application was not found." }, 404);
      const app = admParseRow(row);
      const doc = app.docs.find((d) => d.id === docId);
      if (!doc) return json({ ok: false, error: "That document was not found." }, 404);
      const object = await env.FILES.get(`admissions/${slug}/${reference}/${docId}`);
      if (!object) return json({ ok: false, error: "The file is missing on the server." }, 404);
      const bytes = new Uint8Array(await object.arrayBuffer());
      return json({ ok: true, id: docId, name: String(doc.name || "document"), mime: String(doc.mime || "application/octet-stream"), size: bytes.length, data: admBytesToBase64(bytes) });
    }

    if (action === "template") {
      if (!env.FILES) return json({ ok: false, error: "File storage is not set up on the server yet." }, 503);
      const level = body.level === "shs" ? "shs" : "basic";
      const stored = await admReadSettings(env, slug);
      if (!stored) return json({ ok: false, error: "Save the admission settings first, then upload the official blank form." }, 409);
      let bytes;
      try {
        bytes = admBase64ToBytes(body.data);
      } catch {
        return json({ ok: false, error: "The template file could not be read. Choose the PDF again." }, 400);
      }
      if (!bytes.length) return json({ ok: false, error: "The template file is empty." }, 400);
      if (bytes.length > ADM_MAX_TEMPLATE) return json({ ok: false, error: "The template PDF must be 8 MB or smaller." }, 413);
      if (admSniffMime(bytes) !== "application/pdf") return json({ ok: false, error: "The blank admission template must be a PDF file." }, 400);
      const name = admCleanFileName(body.name || `admission-form-${level}.pdf`).slice(0, 80);
      await env.FILES.put(`admission-template/${slug}/${level}.pdf`, bytes, { httpMetadata: { contentType: "application/pdf" } });
      const now = new Date().toISOString();
      const settings = { ...stored.settings, templates: { ...(stored.settings.templates || {}), [level]: { name, size: bytes.length, updatedAt: now } }, updatedAt: now };
      await env.DB.prepare("UPDATE admission_schools SET settings = ?, updated_at = ? WHERE slug = ?").bind(JSON.stringify(settings), now, slug).run();
      return json({ ok: true, settings, updatedAt: now });
    }

    if (action === "template-remove") {
      const level = body.level === "shs" ? "shs" : "basic";
      const stored = await admReadSettings(env, slug);
      if (!stored) return json({ ok: false, error: "No admission settings are saved yet." }, 404);
      if (env.FILES) {
        try {
          await env.FILES.delete(`admission-template/${slug}/${level}.pdf`);
        } catch {
          // The record is still cleared below.
        }
      }
      const now = new Date().toISOString();
      const templates = { ...(stored.settings.templates || {}) };
      delete templates[level];
      const settings = { ...stored.settings, templates, updatedAt: now };
      await env.DB.prepare("UPDATE admission_schools SET settings = ?, updated_at = ? WHERE slug = ?").bind(JSON.stringify(settings), now, slug).run();
      return json({ ok: true, settings, updatedAt: now });
    }

    if (action === "delete") {
      const reference = admSafeText(body.reference, 40).toUpperCase();
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE reference = ? AND slug = ?").bind(reference, slug).all();
      const row = (rows.results || [])[0];
      if (!row) return json({ ok: false, error: "That application was not found." }, 404);
      const app = admParseRow(row);
      if (env.FILES) {
        for (const doc of app.docs) {
          try {
            await env.FILES.delete(`admissions/${slug}/${reference}/${doc.id}`);
          } catch {
            // The record is removed below.
          }
        }
      }
      await env.DB.prepare("DELETE FROM admission_applications WHERE reference = ? AND slug = ?").bind(reference, slug).run();
      return json({ ok: true, deleted: reference });
    }

    return json({ ok: false, error: "Unknown admission action." }, 400);
  } catch (error) {
    return json({ ok: false, error: `Admission request failed: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

/* ----- Developer endpoint: admission records for every school ----- */

async function handleAdmissionDeveloper(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405);
  const adminKey = String(env.DEVELOPER_ADMIN_KEY || "").trim();
  if (!adminKey) return json({ ok: false, error: "DEVELOPER_ADMIN_KEY is not set on the server." }, 503);
  const parsed = await readJsonBody(request, 10000);
  if (parsed.error) return json({ ok: false, error: parsed.error }, parsed.status);
  const body = parsed.body;
  const auth = String(request.headers.get("authorization") || "");
  const provided = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
  if (!provided || !(await sameSecret(provided, adminKey))) {
    return json({ ok: false, error: "Wrong or missing developer admin key." }, 401);
  }
  try {
    if (!(await ensureAdmissionTables(env))) return json({ ok: false, error: "The server database is not ready." }, 503);
    const slug = body.slug ? readSiteSlug(body.slug) : "";
    // Developer opens or closes online admission for one school at once.
    if (body.action === "set-open") {
      if (!slug) return json({ ok: false, error: "Enter the school website address." }, 400);
      const stored = await admEnsureSettings(env, slug);
      if (!stored) return json({ ok: false, error: "This school has no admission portal yet." }, 404);
      const level = body.level === "basic" || body.level === "shs" ? body.level : "all";
      const open = body.open === true;
      const settings = { ...stored.settings };
      const now = new Date().toISOString();
      for (const key of level === "all" ? ["basic", "shs"] : [level]) {
        settings[key] = { ...(settings[key] || {}), open };
      }
      settings.updatedAt = now;
      await env.DB.prepare("UPDATE admission_schools SET settings = ?, updated_at = ? WHERE slug = ?")
        .bind(JSON.stringify(settings), now, slug)
        .run();
      return json({ ok: true, slug, settings, updatedAt: now });
    }
    if (slug) {
      const stored = await admReadSettings(env, slug);
      const rows = await env.DB.prepare("SELECT * FROM admission_applications WHERE slug = ? ORDER BY created_at DESC LIMIT 500").bind(slug).all();
      const applications = (rows.results || []).map((row) => {
        const app = admParseRow(row);
        return { ...app, data: { ...app.data, photo: "" } };
      });
      return json({ ok: true, slug, settings: stored ? stored.settings : null, applications });
    }
    const schools = await env.DB.prepare("SELECT slug, settings, updated_at FROM admission_schools ORDER BY slug ASC LIMIT 200").all();
    const rows = await env.DB.prepare("SELECT * FROM admission_applications ORDER BY created_at DESC LIMIT 1000").all();
    const list = (schools.results || []).map((row) => {
      let schoolName = String(row.slug || "");
      let open = false;
      let basicOpen = false;
      let shsOpen = false;
      try {
        const s = JSON.parse(String(row.settings || ""));
        schoolName = String(s?.school?.name || schoolName);
        basicOpen = s?.basic?.open === true;
        shsOpen = s?.shs?.open === true;
        open = basicOpen || shsOpen;
      } catch {
        // Keep the slug as the school name.
      }
      return { slug: String(row.slug || ""), schoolName, open, basicOpen, shsOpen, updatedAt: String(row.updated_at || "") };
    });
    const applications = (rows.results || []).map((row) => {
      const app = admParseRow(row);
      return { ...app, data: { ...app.data, photo: "" } };
    });
    return json({ ok: true, schools: list, applications });
  } catch (error) {
    return json({ ok: false, error: `Could not load admission records: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

/* ---------- Lesson plan vetting links (headteacher vet and signature) ---------- */

const LESSON_SHARE_ID_RE = /^[a-f0-9]{24}$/;
const MAX_LESSON_DATA = 400000;
const MAX_SIGNATURE = 700000;

async function ensureLessonSharesTable(env) {
  if (!env.DB) return false;
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS lesson_shares (id TEXT PRIMARY KEY, data TEXT NOT NULL, status TEXT NOT NULL, signature TEXT NOT NULL, head_name TEXT NOT NULL, head_note TEXT NOT NULL, vetted_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
  ).run();
  // Every signed lesson plan keeps a dated copy as evidence, for the headteacher and the teacher.
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS lesson_share_copies (id TEXT PRIMARY KEY, share_id TEXT NOT NULL, teacher_ids TEXT NOT NULL, data TEXT NOT NULL, signature TEXT NOT NULL, head_name TEXT NOT NULL, head_note TEXT NOT NULL, vetted_at TEXT NOT NULL, saved_at TEXT NOT NULL)"
  ).run();
  return true;
}

function lessonCopyRow(row) {
  let data = null;
  try {
    data = JSON.parse(String(row.data || ""));
  } catch {
    data = null;
  }
  return {
    id: String(row.id),
    shareId: String(row.share_id || ""),
    data,
    signature: String(row.signature || ""),
    headName: String(row.head_name || ""),
    headNote: String(row.head_note || ""),
    vettedAt: String(row.vetted_at || ""),
    savedAt: String(row.saved_at || ""),
  };
}

function lessonShareRow(row) {
  let data = null;
  try {
    data = JSON.parse(String(row.data || ""));
  } catch {
    data = null;
  }
  return {
    id: String(row.id),
    status: row.status === "vetted" ? "vetted" : "pending",
    data,
    signature: String(row.signature || ""),
    headName: String(row.head_name || ""),
    headNote: String(row.head_note || ""),
    vettedAt: String(row.vetted_at || ""),
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || ""),
  };
}

function readSignatureData(value, max) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(text)) return "";
  if (text.length > max) return "";
  return text;
}

async function handleLessonShare(request, env) {
  if (request.method === "OPTIONS") return preflight();
  try {
    if (!(await ensureLessonSharesTable(env))) {
      return json({ ok: false, error: "The server database is not ready. Try later." }, 503);
    }
  } catch (error) {
    return json({ ok: false, error: `Could not open the lesson link store: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
  if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const copiesFor = String(params.get("copies") || "").trim();
    if (copiesFor) {
      // Saved signed copies for one teacher (class teacher or subject teacher).
      if (!/^[A-Za-z0-9_-]{2,64}$/.test(copiesFor)) return json({ ok: false, error: "The teacher code is not correct." }, 400);
      try {
        let rows = [];
        try {
          rows =
            (await env.DB.prepare(
              "SELECT * FROM lesson_share_copies WHERE EXISTS (SELECT 1 FROM json_each(lesson_share_copies.teacher_ids) WHERE json_each.value = ?) ORDER BY vetted_at DESC LIMIT 60"
            )
              .bind(copiesFor)
              .all()).results || [];
        } catch {
          rows = (await env.DB.prepare("SELECT * FROM lesson_share_copies ORDER BY vetted_at DESC LIMIT 200").all()).results || [];
        }
        const copies = rows.map(lessonCopyRow).filter((copy) => {
          if (!copy.data) return false;
          const ids = copy.data.teacherIds;
          return Array.isArray(ids) && ids.includes(copiesFor);
        });
        return json({ ok: true, copies });
      } catch (error) {
        return json({ ok: false, error: `Could not load the signed copies: ${error instanceof Error ? error.message : "server error"}` }, 500);
      }
    }
    const shareForCopies = String(params.get("share") || "").trim().toLowerCase();
    if (shareForCopies) {
      // Saved signed copies of one lesson plan, for the headteacher record.
      if (!LESSON_SHARE_ID_RE.test(shareForCopies)) return json({ ok: false, error: "This lesson plan link is not correct." }, 400);
      try {
        const rows =
          (await env.DB.prepare("SELECT * FROM lesson_share_copies WHERE share_id = ? ORDER BY vetted_at DESC LIMIT 60").bind(shareForCopies).all()).results || [];
        return json({ ok: true, copies: rows.map(lessonCopyRow) });
      } catch (error) {
        return json({ ok: false, error: `Could not load the signed copies: ${error instanceof Error ? error.message : "server error"}` }, 500);
      }
    }
    const teacher = String(params.get("teacher") || "").trim();
    if (teacher) {
      // Plans for the class teacher and the subject teacher of this class and subject.
      if (!/^[A-Za-z0-9_-]{2,64}$/.test(teacher)) return json({ ok: false, error: "The teacher code is not correct." }, 400);
      try {
        let rows = [];
        try {
          rows =
            (await env.DB.prepare(
              "SELECT * FROM lesson_shares WHERE EXISTS (SELECT 1 FROM json_each(lesson_shares.data, '$.teacherIds') WHERE json_each.value = ?) ORDER BY updated_at DESC LIMIT 100"
            )
              .bind(teacher)
              .all()).results || [];
        } catch {
          rows = (await env.DB.prepare("SELECT * FROM lesson_shares ORDER BY updated_at DESC LIMIT 200").all()).results || [];
        }
        const shares = rows.map(lessonShareRow).filter((share) => {
          if (!share.data) return false;
          const ids = share.data.teacherIds;
          return Array.isArray(ids) && ids.includes(teacher);
        });
        return json({ ok: true, shares });
      } catch (error) {
        return json({ ok: false, error: `Could not load the lesson plans: ${error instanceof Error ? error.message : "server error"}` }, 500);
      }
    }
    const id = String(params.get("id") || "").toLowerCase();
    if (!LESSON_SHARE_ID_RE.test(id)) return json({ ok: false, error: "This lesson plan link is not correct." }, 400);
    try {
      const row = ((await env.DB.prepare("SELECT * FROM lesson_shares WHERE id = ?").bind(id).all()).results || [])[0];
      if (!row) return json({ ok: false, error: "This lesson plan link was not found. Ask the teacher for a new link." }, 404);
      return json({ ok: true, share: lessonShareRow(row) });
    } catch (error) {
      return json({ ok: false, error: `Could not load the lesson plan: ${error instanceof Error ? error.message : "server error"}` }, 500);
    }
  }
  if (request.method !== "POST") return json({ ok: false, error: "Use GET or POST." }, 405);
  let body = {};
  try {
    body = (await request.json()) || {};
  } catch {
    return json({ ok: false, error: "Send JSON." }, 400);
  }
  const action = String(body.action || "");
  const now = new Date().toISOString();
  if (action === "save") {
    let dataText = "";
    try {
      dataText = JSON.stringify(body.data ?? null);
    } catch {
      dataText = "";
    }
    if (!dataText || dataText === "null" || dataText.length > MAX_LESSON_DATA) {
      return json({ ok: false, error: "The lesson plan is missing or too large to share." }, 400);
    }
    const id = String(body.id || "").toLowerCase();
    try {
      if (id) {
        if (!LESSON_SHARE_ID_RE.test(id)) return json({ ok: false, error: "This lesson plan link is not correct." }, 400);
        const row = ((await env.DB.prepare("SELECT id, data FROM lesson_shares WHERE id = ?").bind(id).all()).results || [])[0];
        if (!row) return json({ ok: false, error: "This lesson plan link was not found. Make a new link." }, 404);
        if (String(row.data) === dataText) {
          await env.DB.prepare("UPDATE lesson_shares SET updated_at = ? WHERE id = ?").bind(now, id).run();
        } else {
          // The plan changed. The headteacher must vet the new plan again.
          await env.DB.prepare(
            "UPDATE lesson_shares SET data = ?, status = 'pending', signature = '', head_name = '', head_note = '', vetted_at = '', updated_at = ? WHERE id = ?"
          )
            .bind(dataText, now, id)
            .run();
        }
        return json({ ok: true, id });
      }
      const bytes = crypto.getRandomValues(new Uint8Array(12));
      const newId = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
      await env.DB.prepare(
        "INSERT INTO lesson_shares (id, data, status, signature, head_name, head_note, vetted_at, created_at, updated_at) VALUES (?, ?, 'pending', '', '', '', '', ?, ?)"
      )
        .bind(newId, dataText, now, now)
        .run();
      return json({ ok: true, id: newId });
    } catch (error) {
      return json({ ok: false, error: `Could not save the lesson plan: ${error instanceof Error ? error.message : "server error"}` }, 500);
    }
  }
  if (action === "vet") {
    const id = String(body.id || "").toLowerCase();
    if (!LESSON_SHARE_ID_RE.test(id)) return json({ ok: false, error: "This lesson plan link is not correct." }, 400);
    const headName = String(body.headName || "").trim().slice(0, 80);
    const headNote = String(body.headNote || "").trim().slice(0, 600);
    const signature = readSignatureData(body.signature, MAX_SIGNATURE);
    if (!headName) return json({ ok: false, error: "Enter the name of the headteacher." }, 400);
    if (!signature) return json({ ok: false, error: "Upload a signature picture (PNG or JPG, under 500 KB)." }, 400);
    try {
      const row = ((await env.DB.prepare("SELECT id, data FROM lesson_shares WHERE id = ?").bind(id).all()).results || [])[0];
      if (!row) return json({ ok: false, error: "This lesson plan link was not found. Ask the teacher for a new link." }, 404);
      await env.DB.prepare(
        "UPDATE lesson_shares SET status = 'vetted', signature = ?, head_name = ?, head_note = ?, vetted_at = ?, updated_at = ? WHERE id = ?"
      )
        .bind(signature, headName, headNote, now, now, id)
        .run();
      // Keep a dated copy of the signed plan. It is the record that the headteacher
      // vetted this plan on this day and time. The teacher gets the same copy.
      try {
        let teacherIds = [];
        try {
          const parsed = JSON.parse(String(row.data || ""));
          if (Array.isArray(parsed?.teacherIds)) teacherIds = parsed.teacherIds.filter((t) => typeof t === "string");
        } catch {
          teacherIds = [];
        }
        const copyBytes = crypto.getRandomValues(new Uint8Array(12));
        const copyId = Array.from(copyBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
        await env.DB.prepare(
          "INSERT INTO lesson_share_copies (id, share_id, teacher_ids, data, signature, head_name, head_note, vetted_at, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
          .bind(copyId, id, JSON.stringify(teacherIds), String(row.data || ""), signature, headName, headNote, now, now)
          .run();
      } catch {
        // The vetting is saved. The copy will be made on the next vet.
      }
      return json({ ok: true, id, vettedAt: now });
    } catch (error) {
      return json({ ok: false, error: `Could not save the signature: ${error instanceof Error ? error.message : "server error"}` }, 500);
    }
  }
  return json({ ok: false, error: "Unknown action." }, 400);
}

async function handleAppVersion(request, env) {
  if (request.method === "OPTIONS") return preflight();
  if (request.method !== "GET") return json({ ok: false, error: "Use GET." }, 405);
  try {
    const indexUrl = new URL("/index.html", new URL(request.url).origin).toString();
    const response = await env.ASSETS.fetch(new Request(indexUrl, { method: "GET", headers: { Accept: "text/html" } }));
    const html = await response.text();
    const match = /\/assets\/index-[A-Za-z0-9_-]+\.js/.exec(html);
    if (!match) return json({ ok: false, error: "Could not read the current build." }, 500);
    return json({ ok: true, asset: match[0] });
  } catch (error) {
    return json({ ok: false, error: `Could not read the current build: ${error instanceof Error ? error.message : "server error"}` }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/paystack-config") return handleConfig(request, env);
    if (path === "/api/paystack-verify") return handleVerify(request, env);
    if (path === "/api/paystack-sales") return handleSales(request, env);
    if (path === "/api/license-issue") return handleIssue(request, env);
    if (path === "/api/send-message") return handleSendMessage(request, env);
    if (path === "/api/cloud-load") return handleCloudLoad(request, env);
    if (path === "/api/cloud-save") return handleCloudSave(request, env);
    if (path === "/api/app-version") return handleAppVersion(request, env);
    if (path === "/api/developer-keys") return handleDeveloperKeys(request, env);
    if (path === "/api/site-publish") return handleSitePublish(request, env);
    if (path === "/api/site-get") return handleSiteGet(request, env);
    if (path === "/api/lesson-share") return handleLessonShare(request, env);
    if (path === "/api/admission-settings") return handleAdmissionSettings(request, env);
    if (path === "/api/admission-template") return handleAdmissionTemplate(request, env);
    if (path === "/api/admission-online") return handleAdmissionOnline(request, env);
    if (path === "/api/admission-manual") return handleAdmissionManual(request, env);
    if (path === "/api/admission-status") return handleAdmissionStatus(request, env);
    if (path === "/api/admission-admin") return handleAdmissionAdmin(request, env);
    if (path === "/api/admission-developer") return handleAdmissionDeveloper(request, env);
    if (path.startsWith("/api/")) {
      if (request.method === "OPTIONS") return preflight();
      return json({ ok: false, error: "Not found." }, 404);
    }

    const response = await env.ASSETS.fetch(request);
    // Keep client-side routes working when an asset is not found.
    if (response.status === 404 && request.method === "GET" && !/\.[a-z0-9]+$/i.test(path)) {
      const indexRequest = new Request(new URL("/index.html", url.origin).toString(), request);
      return env.ASSETS.fetch(indexRequest);
    }
    return response;
  },
};
