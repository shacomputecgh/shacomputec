// Signed license key generator for the serverless endpoints.
// It must make the same key format as src/lib/license.ts in the app.
// The private signing key comes from the hosting environment only.
export const LICENSE_PLANS = [
  { id: "single", name: "Single User", priceGhs: 199, days: 365 },
  { id: "school", name: "Single School", priceGhs: 499, days: 365 },
  { id: "community", name: "Community", priceGhs: 899, days: 365 },
  { id: "district", name: "District", priceGhs: 1499, days: 365 },
  { id: "region", name: "Region", priceGhs: 2999, days: 365 },
];

const DAY_MS = 86400000;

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

function dayNumber(date = new Date()) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

function dayToISO(day) {
  const d = new Date(day * DAY_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Sign a key for one plan and one exact scope with ECDSA P-256.
 * Pass the same nonce for the same payment reference, so a retry returns the same key.
 */
export async function signLicenseKey(planId, scopeId, nonce, privateJwk) {
  const plan = LICENSE_PLANS.find((p) => p.id === planId);
  if (!plan) throw new Error("Unknown license plan.");
  const clean = String(scopeId || "").trim();
  if (!clean) throw new Error("The scope name is required.");
  if (!privateJwk) throw new Error("LICENSE_SIGNING_PRIVATE_KEY is not set on the server.");

  let jwk = privateJwk;
  if (typeof privateJwk === "string") {
    try {
      jwk = JSON.parse(privateJwk);
    } catch {
      throw new Error("LICENSE_SIGNING_PRIVATE_KEY is not valid JSON.");
    }
  }
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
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

export async function referenceNonce(reference) {
  const digest = await sha256Bytes(`PAYSTACK:${reference}`);
  return bytesToB64url(digest).slice(0, 6);
}

/** Compare two secret strings without an early exit on the first wrong byte. */
export async function sameSecret(provided, expected) {
  const [a, b] = await Promise.all([sha256Bytes(String(provided || "")), sha256Bytes(String(expected || ""))]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Paystack can return metadata as an object or as a JSON string. */
export function readPaystackMetadata(raw) {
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

/** Clean the buyer name from Paystack metadata, including payments made before the name fix. */
export function saleBuyerName(meta, planName, customer) {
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
