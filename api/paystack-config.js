// Public payment configuration for the Buy License page and Developer Console.
// This endpoint never returns a secret key. It only says if each server key is set.
import { readPaystackKeys } from "./_devKeys.js";
import { deliveryReadiness, deliverLicense } from "./_notify.js";
import { sameSecret } from "./_license.js";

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

  if (req.method === "POST") {
    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ ok: false, error: "Send JSON." });
      }
    }
    body = body || {};
    if (String(body.action || "") !== "test-delivery") {
      return res.status(400).json({ ok: false, error: "Use action test-delivery." });
    }
    const testAdminKey = String(process.env.DEVELOPER_ADMIN_KEY || "").trim();
    if (!testAdminKey) {
      return res.status(503).json({ ok: false, error: "Set DEVELOPER_ADMIN_KEY on the server first." });
    }
    const auth = String(req.headers?.authorization || "");
    const provided = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
    if (!provided || !(await sameSecret(provided, testAdminKey))) {
      return res.status(403).json({ ok: false, error: "Enter the developer admin key in the vault and save it first." });
    }
    const toEmail = String(body.email || "").trim();
    const toPhone = String(body.phone || "").trim();
    if (!toEmail && !toPhone) {
      return res.status(400).json({ ok: false, error: "Enter an email address or a phone number for the test." });
    }
    const results = await deliverLicense({
      toEmail,
      toPhone,
      subject: "SkulFlow delivery test",
      text: "SkulFlow delivery test. License messages will arrive like this.",
    });
    return res.status(200).json({ ok: true, results });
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
