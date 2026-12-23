import { sendEmail, sendSms, sendWhatsApp } from "./_notify.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-gateway-key");
}

/**
 * POST /api/send-message
 * Body: { channel: "SMS" | "Email" | "WhatsApp" | "Call", to, subject?, message, credentials? }
 * credentials = { email: {fromName, fromEmail, apiKey}, sms: {endpoint, apiKey, senderId}, whatsapp: {accountSid, authToken, from} }
 * A school enters its OWN keys in API Settings. They are sent here for that school's messages.
 * Server environment keys are used when a credential is not in the request.
 * If SEND_GATEWAY_KEY is set on the server, the request must send the same x-gateway-key header.
 */
export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  const gatewayKey = process.env.SEND_GATEWAY_KEY;
  if (gatewayKey && req.headers["x-gateway-key"] !== gatewayKey) {
    return res.status(401).json({ ok: false, error: "Wrong or missing gateway key." });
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
  const channel = String(body.channel || "");
  const to = String(body.to || "").trim();
  const subject = String(body.subject || "").trim();
  const message = String(body.message || "").trim();
  const creds = body.credentials || {};
  if (!to) return res.status(400).json({ ok: false, error: "Recipient is required." });
  if (channel !== "Call" && !message) return res.status(400).json({ ok: false, error: "Message is required." });

  let result;
  if (channel === "Email") {
    const from = creds.email?.fromEmail
      ? `${creds.email.fromName || "School"} <${creds.email.fromEmail}>`
      : process.env.EMAIL_FROM || "";
    result = await sendEmail({
      apiKey: creds.email?.apiKey || process.env.RESEND_API_KEY,
      from,
      to,
      subject: subject || "Message from your school",
      text: message,
    });
  } else if (channel === "SMS") {
    result = await sendSms({
      endpoint: creds.sms?.endpoint || process.env.SMS_ENDPOINT,
      apiKey: creds.sms?.apiKey || process.env.BULKSMSGH_API_KEY,
      senderId: creds.sms?.senderId || process.env.SMS_SENDER_ID,
      to,
      message,
    });
  } else if (channel === "WhatsApp") {
    result = await sendWhatsApp({
      accountSid: creds.whatsapp?.accountSid || process.env.TWILIO_ACCOUNT_SID,
      authToken: creds.whatsapp?.authToken || process.env.TWILIO_AUTH_TOKEN,
      from: creds.whatsapp?.from || process.env.TWILIO_WHATSAPP_FROM,
      to,
      message,
    });
  } else if (channel === "Call") {
    result = { ok: true, detail: "Call note saved. No call provider is connected." };
  } else {
    return res.status(400).json({ ok: false, error: "Unknown channel." });
  }

  if (!result.ok) return res.status(502).json({ ok: false, error: result.detail });
  return res.status(200).json({ ok: true, detail: result.detail });
}
