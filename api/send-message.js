import { sendEmail, sendSms, sendWhatsApp, sendWhatsAppCloud } from "./_notify.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-gateway-key");
  res.setHeader("Cache-Control", "no-store");
}

/**
 * GET /api/send-message
 * Tells the app if the gateway is reachable. It never returns a key.
 * School messages use only the keys the school admin enters for the school.
 * The hosting environment keys belong to the developer (license sales), so
 * they are never reported here and never used for school messages.
 */
function serverReadiness() {
  const env = process.env || {};
  return {
    gatewayKeyRequired: Boolean(env.SEND_GATEWAY_KEY),
    email: false,
    sms: false,
    whatsappTwilio: false,
    whatsappCloud: false,
    whatsappTemplate: false,
  };
}

/**
 * POST /api/send-message
 * Body: { channel: "SMS" | "Email" | "WhatsApp" | "Call", to, subject?, message, attachments?, credentials? }
 * attachments = [{ filename, contentType, content }] where content is base64 (no data: prefix is also fine).
 * credentials = {
 *   email: {fromName, fromEmail, apiKey},
 *   sms: {endpoint, apiKey, senderId},
 *   whatsapp: {mode: "twilio" | "cloud", accountSid, authToken, from,
 *              phoneNumberId, accessToken, templateName, templateLang}
 * }
 * A school admin enters their OWN keys in Communication Settings (or API Settings). They are sent here
 * for that school's messages. The developer's server keys are never used for school messages.
 * If SEND_GATEWAY_KEY is set on the server, the request must send the same x-gateway-key header.
 */
export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();

  const gatewayKey = process.env.SEND_GATEWAY_KEY;
  const fetchReadiness = () => serverReadiness();

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, server: fetchReadiness() });
  }
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use GET or POST." });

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
  const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 3) : [];
  const creds = body.credentials || {};
  if (!to) return res.status(400).json({ ok: false, error: "Recipient is required." });
  if (channel !== "Call" && !message) return res.status(400).json({ ok: false, error: "Message is required." });

  let result;
  if (channel === "Email") {
    const from = creds.email?.fromEmail
      ? `${creds.email.fromName || "School"} <${creds.email.fromEmail}>`
      : "";
    result = await sendEmail({
      apiKey: creds.email?.apiKey,
      from,
      to,
      subject: subject || "Message from your school",
      text: message,
      attachments,
    });
  } else if (channel === "SMS") {
    result = await sendSms({
      endpoint: creds.sms?.endpoint,
      apiKey: creds.sms?.apiKey,
      senderId: creds.sms?.senderId,
      to,
      message,
    });
  } else if (channel === "WhatsApp") {
    const wa = creds.whatsapp || {};
    const cloud = wa.mode === "cloud" || (!wa.accountSid && Boolean(wa.phoneNumberId));
    if (cloud) {
      result = await sendWhatsAppCloud({
        phoneNumberId: wa.phoneNumberId,
        accessToken: wa.accessToken,
        to,
        message,
        pdf: attachments[0],
        templateName: wa.templateName || "",
        templateLang: wa.templateLang || "en",
      });
    } else {
      if (attachments.length) {
        result = { ok: false, detail: "Twilio WhatsApp cannot attach a file from this app. Use WhatsApp Cloud API for report PDFs, or send the document by email." };
      } else {
        result = await sendWhatsApp({
          accountSid: wa.accountSid,
          authToken: wa.authToken,
          from: wa.from,
          to,
          message,
        });
      }
    }
  } else if (channel === "Call") {
    result = { ok: true, detail: "Call note saved. No call provider is connected." };
  } else {
    return res.status(400).json({ ok: false, error: "Unknown channel." });
  }

  if (!result.ok) return res.status(502).json({ ok: false, error: result.detail });
  return res.status(200).json({ ok: true, detail: result.detail });
}
