// Paystack webhook: makes and sends the license key as soon as a payment succeeds,
// even when the buyer closes the browser before the payment callback runs.
// Paystack sends charge.success for card, Mobile Money, bank and USSD payments.
// Set this endpoint as the webhook URL in the Paystack dashboard:
// https://shacomputec-skulflow.vercel.app/api/paystack-webhook
import crypto from "node:crypto";
import { LICENSE_PLANS } from "./_license.js";
import { readPaystackKeys } from "./_devKeys.js";

export const config = { api: { bodyParser: false } };

// The hosted worker checks the payment, signs the key and sends it by email, SMS or WhatsApp.
const WORKER_VERIFY = "https://sunrise-school-manager-4odb4g.freebuff.site/api/paystack-verify";

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return Buffer.from(req.body, "utf8");
  if (req.body && typeof req.body === "object") return Buffer.from(JSON.stringify(req.body), "utf8");
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function sameHex(a, b) {
  const left = Buffer.from(String(a || "").toLowerCase(), "utf8");
  const right = Buffer.from(String(b || "").toLowerCase(), "utf8");
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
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

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  const raw = await readRawBody(req);
  const { secretKey } = await readPaystackKeys();
  if (!secretKey) return res.status(500).json({ ok: false, error: "PAYSTACK_SECRET_KEY is not set on the server." });

  const header = req.headers?.["x-paystack-signature"];
  const signature = Array.isArray(header) ? header[0] : String(header || "");
  const expected = crypto.createHmac("sha512", secretKey).update(raw).digest("hex");
  if (!sameHex(signature, expected)) {
    return res.status(401).json({ ok: false, error: "Wrong Paystack signature." });
  }

  let event;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    return res.status(400).json({ ok: false, error: "The webhook body is not JSON." });
  }
  if (!event || event.event !== "charge.success") {
    return res.status(200).json({ ok: true, ignored: true });
  }

  const tx = event.data || {};
  const reference = String(tx.reference || "").trim();
  const meta = readMeta(tx.metadata);
  const planId = String(meta.planId || "").trim();
  const scopeId = String(meta.scopeId || "").trim();
  const plan = LICENSE_PLANS.find((p) => p.id === planId);
  if (!reference || !plan || !scopeId) {
    // Not a license sale, or it has no license details. Nothing to send.
    return res.status(200).json({ ok: true, ignored: true });
  }
  if (String(tx.status || "") !== "success") {
    return res.status(200).json({ ok: true, ignored: true });
  }

  const buyerName = String(meta.buyerName || "").trim();
  const buyerEmail = String(tx.customer?.email || meta.buyerEmail || "").trim();
  const buyerPhone = String(meta.buyerPhone || tx.customer?.phone || tx.authorization?.mobile_number || "").trim();

  try {
    const response = await fetch(WORKER_VERIFY, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ reference, planId, scopeId, buyerName, buyerEmail, buyerPhone }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      // Ask Paystack to try again later.
      return res.status(502).json({ ok: false, error: data.error || `The license server answered ${response.status}.` });
    }
    return res.status(200).json({ ok: true, reference, sent: data.delivery || {} });
  } catch (error) {
    return res.status(502).json({
      ok: false,
      error: `Could not send the license: ${error instanceof Error ? error.message : "network error"}`,
    });
  }
}
