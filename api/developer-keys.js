// Save the Paystack keys for license sales from the Developer Console.
// Header: Authorization: Bearer <DEVELOPER_ADMIN_KEY>
// Body: { publicKey?, secretKey?, reset? }
// Environment variables needed: DEVELOPER_ADMIN_KEY, BLOB_READ_WRITE_TOKEN.
import { sameSecret } from "./_license.js";
import { readPaystackKeys, saveDevKeys } from "./_devKeys.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  const adminKey = String(process.env.DEVELOPER_ADMIN_KEY || "").trim();
  if (!adminKey) {
    return res.status(503).json({ ok: false, error: "DEVELOPER_ADMIN_KEY is not set on the server." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Send JSON." });
    }
  }
  body = body || {};

  const auth = String(req.headers?.authorization || "");
  const provided = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
  if (!provided || !(await sameSecret(provided, adminKey))) {
    return res.status(401).json({ ok: false, error: "Wrong or missing developer admin key." });
  }

  const reset = body.reset === true;
  const publicKey = typeof body.publicKey === "string" ? body.publicKey.trim() : "";
  const secretKey = typeof body.secretKey === "string" ? body.secretKey.trim() : "";
  if (!reset && !publicKey && !secretKey) {
    return res.status(400).json({ ok: false, error: "Enter the Paystack public key or secret key you want to save." });
  }
  if (publicKey && !/^pk_(test|live)_[A-Za-z0-9]+$/.test(publicKey)) {
    return res.status(400).json({ ok: false, error: "The Paystack public key must start with pk_live_ or pk_test_." });
  }
  if (secretKey && !/^sk_(test|live)_[A-Za-z0-9]+$/.test(secretKey)) {
    return res.status(400).json({ ok: false, error: "The Paystack secret key must start with sk_live_ or sk_test_." });
  }

  try {
    const problem = await saveDevKeys({ publicKey, secretKey, reset });
    if (problem) return res.status(503).json({ ok: false, error: problem });
    if (reset) return res.status(200).json({ ok: true, reset: true });
    return res.status(200).json({ ok: true, publicKeySaved: Boolean(publicKey), secretKeySaved: Boolean(secretKey) });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: `Could not save the keys: ${error instanceof Error ? error.message : "server error"}`,
    });
  }
}

// Kept for callers that want to check the current key sources without exposing values.
export async function keySources() {
  const keys = await readPaystackKeys();
  return { publicKeySource: keys.publicKeySource, secretKeySource: keys.secretKeySource };
}
