import { LICENSE_PLANS, sameSecret, signLicenseKey } from "./_license.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

/**
 * POST /api/license-issue
 * Header: Authorization: Bearer <DEVELOPER_ADMIN_KEY>
 * Body: { planId, scopeId, buyerName?, buyerContact? }
 * Signs one manual license key for the Developer Console.
 * Environment variables needed: DEVELOPER_ADMIN_KEY, LICENSE_SIGNING_PRIVATE_KEY.
 */
export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  const adminKey = String(process.env.DEVELOPER_ADMIN_KEY || "").trim();
  if (!adminKey) {
    return res.status(503).json({ ok: false, error: "DEVELOPER_ADMIN_KEY is not set on the server." });
  }
  const signingKey = process.env.LICENSE_SIGNING_PRIVATE_KEY;
  if (!signingKey) {
    return res.status(500).json({ ok: false, error: "LICENSE_SIGNING_PRIVATE_KEY is not set on the server." });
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

  const planId = String(body.planId || "").trim();
  const scopeId = String(body.scopeId || "").trim();
  const plan = LICENSE_PLANS.find((p) => p.id === planId);
  if (!plan) return res.status(400).json({ ok: false, error: "Unknown license plan." });
  if (!scopeId) return res.status(400).json({ ok: false, error: "Enter the exact name for the key." });

  try {
    const info = await signLicenseKey(planId, scopeId, "", signingKey);
    return res.status(200).json({
      ok: true,
      key: info.key,
      plan: plan.name,
      planId: plan.id,
      scopeId: info.scopeId,
      expiresAt: info.expiresAt,
    });
  } catch (error) {
    return res.status(500).json({ ok: false, error: `Could not sign the key: ${error instanceof Error ? error.message : "server error"}` });
  }
}
