// Message helpers for the serverless endpoints. Keys come from the request
// (school's own keys) or from the hosting environment (developer's keys).
// No keys are stored in this file.

export async function sendEmail({ apiKey, from, to, subject, text }) {
  if (!apiKey) return { ok: false, detail: "No email API key set." };
  if (!from) return { ok: false, detail: "No from email address set." };
  if (!to) return { ok: false, detail: "No recipient email address." };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ from, to: [to], subject: subject || "Message from Shacomputec", text }),
    });
    const body = await response.text();
    if (!response.ok) return { ok: false, detail: `Email service error ${response.status}: ${body.slice(0, 160)}` };
    return { ok: true, detail: "Email sent." };
  } catch (error) {
    return { ok: false, detail: `Email request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

export async function sendSms({ endpoint, apiKey, senderId, to, message }) {
  if (!apiKey) return { ok: false, detail: "No SMS API key set." };
  if (!to) return { ok: false, detail: "No recipient phone number." };
  const url = endpoint || "https://sms.bulksmsgh.com/api/sms/send";
  try {
    const form = new URLSearchParams({ key: apiKey, to, msg: message, sender_id: senderId || "" });
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    const body = await response.text();
    if (!response.ok) return { ok: false, detail: `SMS gateway error ${response.status}: ${body.slice(0, 160)}` };
    return { ok: true, detail: "SMS sent." };
  } catch (error) {
    return { ok: false, detail: `SMS request failed: ${error instanceof Error ? error.message : "network error"}` };
  }
}

export async function sendWhatsApp({ accountSid, authToken, from, to, message }) {
  if (!accountSid || !authToken) return { ok: false, detail: "Twilio Account SID or Auth Token is missing." };
  if (!from || !to) return { ok: false, detail: "WhatsApp from or recipient number is missing." };
  const cleanTo = to.startsWith("whatsapp:") ? to : `whatsapp:${to}`;
  const cleanFrom = from.startsWith("whatsapp:") ? from : `whatsapp:${from}`;
  try {
    const form = new URLSearchParams({ From: cleanFrom, To: cleanTo, Body: message });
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
      endpoint: process.env.SMS_ENDPOINT || "https://sms.bulksmsgh.com/api/sms/send",
      apiKey: process.env.BULKSMSGH_API_KEY,
      senderId: process.env.SMS_SENDER_ID || "Shacomputec",
      to: toPhone,
      message: text,
    });
  } else {
    results.sms = { ok: false, detail: "SMS not configured or no phone given." };
  }
  if (toPhone && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM) {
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
