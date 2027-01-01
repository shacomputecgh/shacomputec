import { LICENSE_PLANS, readPaystackMetadata, saleBuyerName, sameSecret } from "./_license.js";
import { readPaystackKeys } from "./_devKeys.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

/**
 * POST /api/paystack-sales
 * Header: Authorization: Bearer <DEVELOPER_ADMIN_KEY>
 * Body: { page? }
 * Lists successful Paystack payments for the Developer Console only.
 * Environment variables needed: PAYSTACK_SECRET_KEY, DEVELOPER_ADMIN_KEY.
 */
export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  const adminKey = String(process.env.DEVELOPER_ADMIN_KEY || "").trim();
  if (!adminKey) {
    return res.status(503).json({
      ok: false,
      error: "DEVELOPER_ADMIN_KEY is not set on the server. Add it in the hosting environment, then redeploy.",
    });
  }

  const { secretKey: secret } = await readPaystackKeys();
  if (!secret) {
    return res.status(500).json({ ok: false, error: "PAYSTACK_SECRET_KEY is not set on the server." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  body = body || {};

  const auth = String(req.headers?.authorization || "");
  const provided = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
  if (!provided || !(await sameSecret(provided, adminKey))) {
    return res.status(401).json({ ok: false, error: "Wrong or missing developer admin key." });
  }

  const page = Math.max(1, Number.parseInt(body.page, 10) || 1);

  try {
    const response = await fetch(`https://api.paystack.co/transaction?status=success&perPage=50&page=${page}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.status) {
      return res.status(502).json({
        ok: false,
        error: data.message || `Paystack answered with status ${response.status}.`,
      });
    }

    const rows = Array.isArray(data.data) ? data.data : [];
    const sales = rows.map((tx) => {
      const meta = readPaystackMetadata(tx.metadata);
      const plan = LICENSE_PLANS.find((p) => p.id === String(meta.planId || ""));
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

    return res.status(200).json({
      ok: true,
      sales,
      page,
      total: typeof data.meta?.total === "number" ? data.meta.total : null,
      hasMore: typeof data.meta?.pageCount === "number" ? page < data.meta.pageCount : rows.length === 50,
    });
  } catch (error) {
    return res.status(502).json({
      ok: false,
      error: `Could not load Paystack sales: ${error instanceof Error ? error.message : "network error"}`,
    });
  }
}
