// Public payment configuration for the Buy License page and Developer Console.
// This endpoint never returns a secret key. It only says if each server key is set.
import { readPaystackKeys } from "./_devKeys.js";
import { deliveryReadiness } from "./_notify.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Use GET." });
  }

  const keys = await readPaystackKeys();
  const publicKey = keys.publicKey;
  const secretKey = keys.secretKey;
  const adminKey = String(process.env.DEVELOPER_ADMIN_KEY || "").trim();
  const signingKey = String(process.env.LICENSE_SIGNING_PRIVATE_KEY || "").trim();
  const keyLooksRight = /^pk_(test|live)_[A-Za-z0-9]+$/.test(publicKey);
  const liveMode = publicKey.startsWith("pk_live_") && secretKey.startsWith("sk_live_");

  return res.status(200).json({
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
    delivery: deliveryReadiness(),
  });
}
