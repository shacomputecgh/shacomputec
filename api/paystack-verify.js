import { LICENSE_PLANS, readPaystackMetadata, referenceNonce, signLicenseKey } from "./_license.js";
import { deliverLicense } from "./_notify.js";
import { readPaystackKeys } from "./_devKeys.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

/**
 * POST /api/paystack-verify
 * Body: { reference, planId, scopeId, buyerName, buyerEmail, buyerPhone }
 * Checks the payment with Paystack, then signs and sends one license key.
 * The plan and the exact scope name must match the payment metadata that was
 * sent when the Paystack window opened. One payment makes one key only.
 * Environment variables needed: PAYSTACK_SECRET_KEY, LICENSE_SIGNING_PRIVATE_KEY.
 * Optional send keys: RESEND_API_KEY, EMAIL_FROM, BULKSMSGH_API_KEY,
 * SMS_SENDER_ID, SMS_ENDPOINT, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN,
 * TWILIO_WHATSAPP_FROM.
 */
export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  const { secretKey: secret } = await readPaystackKeys();
  if (!secret) return res.status(500).json({ ok: false, error: "PAYSTACK_SECRET_KEY is not set on the server." });
  const signingKey = process.env.LICENSE_SIGNING_PRIVATE_KEY;
  if (!signingKey) return res.status(500).json({ ok: false, error: "LICENSE_SIGNING_PRIVATE_KEY is not set on the server." });

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Send JSON." });
    }
  }
  body = body || {};
  const reference = String(body.reference || "").trim();
  const planId = String(body.planId || "").trim();
  const scopeId = String(body.scopeId || "").trim();
  const buyerName = String(body.buyerName || "").trim();
  const buyerEmail = String(body.buyerEmail || "").trim();
  const buyerPhone = String(body.buyerPhone || "").trim();

  if (!reference || !planId || !scopeId) {
    return res.status(400).json({ ok: false, error: "reference, planId and scopeId are required." });
  }
  if (buyerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
    return res.status(400).json({ ok: false, error: "Enter a valid email address." });
  }
  const plan = LICENSE_PLANS.find((p) => p.id === planId);
  if (!plan) return res.status(400).json({ ok: false, error: "Unknown license plan." });

  try {
    const verify = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const data = await verify.json().catch(() => ({}));
    if (!verify.ok || !data.status || data.data?.status !== "success") {
      return res.status(402).json({ ok: false, error: "This payment was not successful." });
    }
    const tx = data.data;
    if (String(tx.reference || "") !== reference) {
      return res.status(402).json({ ok: false, error: "The payment reference did not match. Contact the developer with your receipt." });
    }

    const meta = readPaystackMetadata(tx.metadata);
    const paidPlanId = String(meta.planId || "").trim();
    const paidScopeId = String(meta.scopeId || "").trim();
    if (!paidPlanId || !paidScopeId) {
      return res.status(400).json({
        ok: false,
        error: "This payment has no license details. Start the purchase again from the Buy License page.",
      });
    }
    if (paidPlanId !== planId || paidScopeId !== scopeId) {
      return res.status(400).json({
        ok: false,
        error: "The plan or exact name does not match the payment. Start the purchase again with the same plan and name.",
      });
    }

    const currency = String(tx.currency || "").toUpperCase();
    const paidPesewas = Number(tx.amount || 0);
    if (currency !== "GHS" || paidPesewas !== plan.priceGhs * 100) {
      return res.status(402).json({
        ok: false,
        error: `The payment (${currency} ${paidPesewas / 100}) does not match the ${plan.name} plan price (GHS ${plan.priceGhs}).`,
      });
    }

    const info = await signLicenseKey(planId, scopeId, await referenceNonce(reference), signingKey);
    const message =
      `Shacomputec ${plan.name} license\n` +
      `Key: ${info.key}\n` +
      `For: ${info.scopeId}\n` +
      `Valid until: ${info.expiresAt}\n` +
      `Activate it in the app on the Activation screen with the same name.`;
    const paidPhone = String(
      meta.buyerPhone || tx.customer?.phone || tx.authorization?.mobile_number || ""
    ).trim();
    const delivery = await deliverLicense({
      toEmail: buyerEmail || String(tx.customer?.email || "").trim(),
      toPhone: buyerPhone || paidPhone,
      subject: "Your Shacomputec license key",
      text: message,
    });

    return res.status(200).json({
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
    return res.status(502).json({ ok: false, error: `Could not verify the payment: ${error instanceof Error ? error.message : "network error"}` });
  }
}
