/**
 * Integration settings for each school, kept on that school's computer only.
 * A school admin enters their OWN provider keys here. The developer keys live
 * in a separate vault and are never copied into these settings.
 */
export interface SchoolIntegrations {
  gatewayUrl: string;
  gatewayKey: string;
  paystackPublicKey: string;
  paystackSecretKey: string;
  licenseServerUrl: string;
  email: { fromName: string; fromEmail: string; apiKey: string };
  sms: { endpoint: string; apiKey: string; senderId: string };
  whatsapp: {
    /** "twilio" sends text only. "cloud" (Meta WhatsApp Cloud API) sends text and PDF documents. */
    mode: "twilio" | "cloud";
    accountSid: string;
    authToken: string;
    from: string;
    phoneNumberId: string;
    accessToken: string;
    templateName: string;
    templateLang: string;
  };
  updatedAt: string;
  updatedBy: string;
}

const SCHOOL_KEY = "sunrise.integrations.v1";

export function emptySchoolIntegrations(): SchoolIntegrations {
  return {
    gatewayUrl: "",
    gatewayKey: "",
    paystackPublicKey: "",
    paystackSecretKey: "",
    licenseServerUrl: "",
    email: { fromName: "", fromEmail: "", apiKey: "" },
    sms: { endpoint: "", apiKey: "", senderId: "" },
    whatsapp: {
      mode: "twilio",
      accountSid: "",
      authToken: "",
      from: "",
      phoneNumberId: "",
      accessToken: "",
      templateName: "",
      templateLang: "en",
    },
    updatedAt: "",
    updatedBy: "",
  };
}

export function loadSchoolIntegrations(): SchoolIntegrations {
  const base = emptySchoolIntegrations();
  try {
    const raw = localStorage.getItem(SCHOOL_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<SchoolIntegrations>;
    return {
      ...base,
      ...parsed,
      email: { ...base.email, ...(parsed.email ?? {}) },
      sms: { ...base.sms, ...(parsed.sms ?? {}) },
      whatsapp: { ...base.whatsapp, ...(parsed.whatsapp ?? {}) },
    };
  } catch {
    return base;
  }
}

export function saveSchoolIntegrations(value: SchoolIntegrations): void {
  localStorage.setItem(SCHOOL_KEY, JSON.stringify(value));
}

/**
 * Developer vault. It stays in this browser only, on the developer's computer.
 * It is never saved in the school database, never included in exports and
 * never copied to a school's own integration settings.
 * License-sales Paystack keys are not kept here. They belong only in the hosting environment.
 * Each school admin saves their own school-fees Paystack keys in Admin Settings.
 */
export interface DeveloperVault {
  supportName: string;
  supportEmail: string;
  supportPhone: string;
  supportWhatsapp: string;
  licenseServerUrl: string;
  licenseApiKey: string;
  emailApiKey: string;
  emailFrom: string;
  smsEndpoint: string;
  smsApiKey: string;
  smsSenderId: string;
  whatsappAccountSid: string;
  whatsappAuthToken: string;
  whatsappFrom: string;
  updateFeedUrl: string;
  notes: string;
}

const VAULT_KEY = "shacomputec.developer.v1";

export function emptyVault(): DeveloperVault {
  return {
    supportName: "Shacomputec",
    supportEmail: "shacomputecgh@gmail.com",
    supportPhone: "+233530941750",
    supportWhatsapp: "",
    licenseServerUrl: "",
    licenseApiKey: "",
    emailApiKey: "",
    emailFrom: "",
    smsEndpoint: "",
    smsApiKey: "",
    smsSenderId: "",
    whatsappAccountSid: "",
    whatsappAuthToken: "",
    whatsappFrom: "",
    updateFeedUrl: "",
    notes: "",
  };
}

export function loadVault(): DeveloperVault {
  const base = emptyVault();
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return base;
    return { ...base, ...(JSON.parse(raw) as Partial<DeveloperVault>) };
  } catch {
    return base;
  }
}

export function saveVault(value: DeveloperVault): void {
  localStorage.setItem(VAULT_KEY, JSON.stringify(value));
}

export type MessageChannel = "SMS" | "Email" | "WhatsApp" | "Call";

export interface MessagePayload {
  channel: MessageChannel;
  to: string;
  recipientName?: string;
  subject?: string;
  message: string;
}

export interface SendResult {
  ok: boolean;
  detail: string;
}

export interface SendAttachment {
  filename: string;
  contentType: string;
  /** Base64 content, with or without the data: prefix. */
  content: string;
}

/** The school gateway. When no URL is saved, the app's own /api/send-message is used. */
export function gatewayUrlOf(settings: SchoolIntegrations): string {
  return settings.gatewayUrl.trim() || "/api/send-message";
}

/**
 * Send one message through the school's message gateway, with optional attachments
 * (for example a report sheet PDF). Provider keys are sent per request or read
 * from the hosting environment on the server.
 */
export async function sendSchoolMessage(
  settings: SchoolIntegrations,
  payload: MessagePayload & { attachments?: SendAttachment[] }
): Promise<SendResult> {
  const url = gatewayUrlOf(settings);
  if (!payload.to.trim()) return { ok: false, detail: "No recipient is selected." };
  if (payload.channel !== "Call" && !payload.message.trim() && !payload.attachments?.length) {
    return { ok: false, detail: "Type the message first." };
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(settings.gatewayKey.trim() ? { "x-gateway-key": settings.gatewayKey.trim() } : {}),
      },
      body: JSON.stringify({
        ...payload,
        attachments: payload.attachments ?? [],
        credentials: {
          email: settings.email,
          sms: settings.sms,
          whatsapp: settings.whatsapp,
        },
      }),
    });
    const text = await response.text().catch(() => "");
    let detail = text.slice(0, 180);
    try {
      const json = JSON.parse(text) as { detail?: string; error?: string };
      detail = String(json.detail || json.error || detail);
    } catch {
      // Keep the plain answer.
    }
    if (!response.ok) {
      return { ok: false, detail: detail || `Gateway answered with ${response.status}.` };
    }
    return { ok: true, detail: detail || "Sent to the gateway." };
  } catch (error) {
    return {
      ok: false,
      detail: `Cannot reach the gateway: ${error instanceof Error ? error.message : "network error"}. Check the URL and your internet connection.`,
    };
  }
}

export interface GatewayReadiness {
  reachable: boolean;
  error?: string;
  server?: {
    gatewayKeyRequired: boolean;
    email: boolean;
    sms: boolean;
    whatsappTwilio: boolean;
    whatsappCloud: boolean;
    whatsappTemplate: boolean;
  };
}

/** Ask the gateway which channels have server keys. No key is returned. */
export async function readGatewayReadiness(settings: SchoolIntegrations): Promise<GatewayReadiness> {
  try {
    const response = await fetch(gatewayUrlOf(settings), {
      method: "GET",
      headers: settings.gatewayKey.trim() ? { "x-gateway-key": settings.gatewayKey.trim() } : {},
    });
    const json = (await response.json().catch(() => null)) as { ok?: boolean; server?: GatewayReadiness["server"] } | null;
    if (!response.ok || !json || !json.ok) return { reachable: false, error: `The gateway answered with ${response.status}.` };
    return { reachable: true, server: json.server };
  } catch (error) {
    return { reachable: false, error: error instanceof Error ? error.message : "network error" };
  }
}

/**
 * Send one message through the school's own gateway (their deployed /api/send-message).
 * The gateway URL and provider keys belong to the school, not to the developer.
 */
export async function sendIntegrationMessage(settings: SchoolIntegrations, payload: MessagePayload): Promise<SendResult> {
  return sendSchoolMessage(settings, payload);
}

export interface OutboxEntry {
  id: string;
  date: string;
  channel: MessageChannel;
  to: string;
  recipientName?: string;
  subject?: string;
  message: string;
  status: "Sent" | "Failed";
  detail: string;
  by: string;
}

const OUTBOX_KEY = "sunrise.outbox.v1";

export function loadOutbox(): OutboxEntry[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    const parsed = raw ? (JSON.parse(raw) as OutboxEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOutbox(entries: OutboxEntry[]): void {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(entries.slice(0, 300)));
}
