// Message helpers for the serverless endpoints. School message keys come only
// from the request (the school admin's own keys). The hosting environment keys
// belong to the developer and are used only for license sales.
// No keys are stored in this file.
//
// Channels:
//   Email    - Resend (text and base64 attachments, for example a report PDF)
//   SMS      - BulkSMSGH or another HTTP SMS gateway (Ghana numbers)
//   WhatsApp - Twilio WhatsApp OR Meta WhatsApp Cloud API (text and PDF document)

function cleanAttachment(file) {
  if (!file || typeof file !== "object") return null;
  const name = String(file.filename || "attachment.pdf").replace(/[^\w.\-() ]+/g, "_").slice(0, 120) || "attachment.pdf";
  const raw = String(file.content || "");
  const content = raw.includes(",") && raw.startsWith("data:") ? raw.slice(raw.indexOf(",") + 1) : raw;
  if (!content || content.length > 4_000_000) return null;
  return { filename: name, contentType: String(file.contentType || "application/pdf"), content };
}

export async function sendEmail({ apiKey, from, to, subject, text, html, attachments }) {
  if (!apiKey) return { ok: false, detail: "No email API key set." };
  if (!from) return { ok: false, detail: "No from email address set." };
  if (!to) return { ok: false, detail: "No recipient email address." };
  try {
    const files = (Array.isArray(attachments) ? attachments : []).map(cleanAttachment).filter(Boolean);
    const payload = { from, to: [to], subject: subject || "Message from your school", text };
    if (html) payload.html = html;
    if (files.length) payload.attachments = files.map((f) => ({ filename: f.filename, content: f.content }));
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
    });
    const body = await response.text();
    if (!response.ok) return { ok: false, detail: `Email service error ${response.status}: ${body.slice(0, 160)}` };
    return { ok: true, detail: files.length ? `Email sent with ${files[0].filename}.` : "Email sent." };
  } catch (error) {
    return { ok: false, detail: `Email request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

export const BULKSMSGH_ENDPOINT = "https://clientlogin.bulksmsgh.com/smsapi";

const BULKSMSGH_CODES = {
  "1000": "SMS sent.",
  "1002": "SMS not sent by BulkSMSGH.",
  "1003": "SMS not sent: the BulkSMSGH account has no SMS credit.",
  "1004": "SMS not sent: the BulkSMSGH API key is not valid.",
  "1005": "SMS not sent: the phone number is not valid.",
  "1006": "SMS not sent: the BulkSMSGH sender ID is not valid or not approved.",
  "1008": "SMS not sent: the message is empty.",
};

export async function sendSms({ endpoint, apiKey, senderId, to, message }) {
  if (!endpoint) return { ok: false, detail: "No SMS gateway endpoint set. Add your own SMS endpoint in API settings." };
  if (!apiKey) return { ok: false, detail: "No SMS API key set. Add your own SMS API key in API settings." };
  if (!to) return { ok: false, detail: "No recipient phone number." };
  const url = endpoint;
  const isBulkSmsGh = /bulksmsgh\.com/i.test(url);
  try {
    const form = new URLSearchParams({ key: apiKey, to, msg: message, sender_id: senderId || "" });
    // BulkSMSGH reads the fields from the URL (GET). Other gateways get a POST form.
    const response = isBulkSmsGh
      ? await fetch(`${url}${url.includes("?") ? "&" : "?"}${form.toString()}`)
      : await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        });
    const body = (await response.text()).trim();
    if (!response.ok) return { ok: false, detail: `SMS gateway error ${response.status}: ${body.slice(0, 160)}` };
    // BulkSMSGH answers with JSON or a plain status code. 1000 means sent.
    let parsed = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
    let code = body.match(/^\d{4}$/)?.[0] || "";
    if (parsed && typeof parsed === "object") {
      code = String(parsed.code ?? "");
      if (parsed.success === true || code === "1000") return { ok: true, detail: "SMS sent." };
      if (code || parsed.success === false) {
        const why = BULKSMSGH_CODES[code] || String(parsed.message || "SMS gateway refused the message.").slice(0, 160);
        return { ok: false, detail: why };
      }
    }
    if (code && BULKSMSGH_CODES[code]) {
      return code === "1000" ? { ok: true, detail: BULKSMSGH_CODES[code] } : { ok: false, detail: BULKSMSGH_CODES[code] };
    }
    const low = body.toLowerCase();
    if (low.includes('"status":"error"') || low.includes('"ok":false') || low.includes("invalid")) {
      return { ok: false, detail: `SMS gateway refused the message: ${body.slice(0, 160)}` };
    }
    return { ok: true, detail: "SMS sent." };
  } catch (error) {
    return { ok: false, detail: `SMS request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

export async function sendWhatsApp({ accountSid, authToken, from, to, message, mediaUrl }) {
  if (!accountSid || !authToken) return { ok: false, detail: "Twilio Account SID or Auth Token is missing." };
  if (!from || !to) return { ok: false, detail: "WhatsApp from or recipient number is missing." };
  const cleanTo = to.startsWith("whatsapp:") ? to : `whatsapp:${to}`;
  const cleanFrom = from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;
  try {
    const form = new URLSearchParams({ From: cleanFrom, To: cleanTo, Body: message });
    if (mediaUrl) form.set("MediaUrl", mediaUrl);
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
    const body = await response.text();
    if (!response.ok) return { ok: false, detail: `WhatsApp service error ${response.status}: ${body.slice(0, 160)}` };
    return { ok: true, detail: "WhatsApp message sent." };
  } catch (error) {
    return { ok: false, detail: `WhatsApp request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

/** Meta WhatsApp Cloud API. Sends a text message, a PDF document or an approved template. */
export async function sendWhatsAppCloud({
  phoneNumberId,
  accessToken,
  to,
  message,
  pdf,
  templateName,
  templateLang,
  apiVersion = "v20.0",
}) {
  if (!phoneNumberId || !accessToken) return { ok: false, detail: "WhatsApp Cloud API phone number ID or access token is missing." };
  if (!to) return { ok: false, detail: "No WhatsApp recipient phone number." };
  const number = String(to).replace(/[^\d]/g, "");
  if (number.length < 8) return { ok: false, detail: "The WhatsApp phone number is not valid. Use the full number with the country code." };
  const base = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}`;
  const headers = { Authorization: `Bearer ${accessToken}` };
  try {
    let mediaId = "";
    const file = cleanAttachment(pdf);
    if (file) {
      const form = new FormData();
      form.set("messaging_product", "whatsapp");
      form.set("type", file.contentType);
      form.set("file", new Blob([Buffer.from(file.content, "base64")], { type: file.contentType }), file.filename);
      const upload = await fetch(`${base}/media`, { method: "POST", headers, body: form });
      const uploadText = await upload.text();
      if (!upload.ok) return { ok: false, detail: `WhatsApp media upload error ${upload.status}: ${uploadText.slice(0, 160)}` };
      let uploadJson = {};
      try {
        uploadJson = JSON.parse(uploadText);
      } catch {
        uploadJson = {};
      }
      mediaId = String(uploadJson.id || "");
      if (!mediaId) return { ok: false, detail: "WhatsApp did not return a media ID for the report." };
    }

    let payload;
    if (templateName) {
      const components = [];
      if (mediaId) {
        components.push({
          type: "header",
          parameters: [{ type: "document", document: { id: mediaId, filename: file.filename } }],
        });
      }
      components.push({ type: "body", parameters: [{ type: "text", text: String(message || "Your school report is ready.").slice(0, 900) }] });
      payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: number,
        type: "template",
        template: {
          name: templateName,
          language: { code: templateLang || "en" },
          components,
        },
      };
    } else if (mediaId) {
      payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: number,
        type: "document",
        document: { id: mediaId, filename: file.filename, caption: String(message || "").slice(0, 1000) },
      };
    } else {
      payload = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: number,
        type: "text",
        text: { preview_url: false, body: String(message || "").slice(0, 4000) },
      };
    }
    const response = await fetch(`${base}/messages`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.text();
    if (!response.ok) return { ok: false, detail: `WhatsApp Cloud API error ${response.status}: ${body.slice(0, 160)}` };
    return { ok: true, detail: mediaId ? `WhatsApp document sent (${file.filename}).` : "WhatsApp message sent." };
  } catch (error) {
    return { ok: false, detail: `WhatsApp request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

/** Which delivery channels are set on this server. It never returns a key. */
export function deliveryReadiness(env = process.env || {}) {
  const email = Boolean(env.RESEND_API_KEY);
  const sms = Boolean(env.BULKSMSGH_API_KEY);
  const whatsappTwilio = Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM);
  const whatsappCloud = Boolean(env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN);
  const mtnKey = Boolean(env.MTN_MOMO_SUBSCRIPTION_KEY);
  let whatsappSender = "missing";
  if (whatsappCloud) whatsappSender = "cloud";
  else if (whatsappTwilio) whatsappSender = /14155238886/.test(String(env.TWILIO_WHATSAPP_FROM)) ? "sandbox" : "twilio";
  return {
    email,
    sms,
    whatsapp: whatsappTwilio || whatsappCloud,
    whatsappTwilio,
    whatsappCloud,
    whatsappSender,
    mtnKey,
    emailFrom: env.EMAIL_FROM || env.LICENSE_FROM_EMAIL || "Shacomputec <onboarding@resend.dev>",
    smsSender: env.SMS_SENDER_ID || "Shacomputec",
  };
}

/** Try every channel that has a recipient and an API key. */
export async function deliverLicense({ toEmail, toPhone, subject, text }) {
  const results = {};
  if (toEmail && process.env.RESEND_API_KEY) {
    results.email = await sendEmail({
      apiKey: process.env.RESEND_API_KEY,
      from: process.env.EMAIL_FROM || process.env.LICENSE_FROM_EMAIL || "Shacomputec <onboarding@resend.dev>",
      to: toEmail,
      subject,
      text,
    });
  } else {
    results.email = { ok: false, detail: "Email not configured or no email given." };
  }
  if (toPhone && process.env.BULKSMSGH_API_KEY) {
    results.sms = await sendSms({
      endpoint: process.env.SMS_ENDPOINT || BULKSMSGH_ENDPOINT,
      apiKey: process.env.BULKSMSGH_API_KEY,
      senderId: process.env.SMS_SENDER_ID || "Shacomputec",
      to: toPhone,
      message: text,
    });
  } else {
    results.sms = { ok: false, detail: "SMS not configured or no phone given." };
  }
  if (toPhone && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN) {
    results.whatsapp = await sendWhatsAppCloud({
      phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
      accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
      to: toPhone,
      message: text,
      templateName: process.env.WHATSAPP_TEMPLATE_NAME || "",
      templateLang: process.env.WHATSAPP_TEMPLATE_LANG || "en",
    });
  } else if (toPhone && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM) {
    results.whatsapp = await sendWhatsApp({
      accountSid: process.env.TWILIO_ACCOUNT_SID,
      authToken: process.env.TWILIO_AUTH_TOKEN,
      from: process.env.TWILIO_WHATSAPP_FROM,
      to: toPhone,
      message: text,
    });
  } else {
    results.whatsapp = { ok: false, detail: "WhatsApp not configured or no phone given." };
  }
  return results;
}
