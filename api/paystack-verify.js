import { verifyAndIssueLicense } from "./_paidLicense.js";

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
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Send JSON." });
    }
  }
  body = body || {};

  const result = await verifyAndIssueLicense({
    reference: body.reference,
    planId: body.planId,
    scopeId: body.scopeId,
    buyerName: body.buyerName,
    buyerEmail: body.buyerEmail,
    buyerPhone: body.buyerPhone,
  });
  if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
  return res.status(200).json(result);
}
