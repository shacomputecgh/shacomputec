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
  whatsapp: { accountSid: string; authToken: string; from: string };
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
    whatsapp: { accountSid: "", authToken: "", from: "" },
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

/**
 * Send one message through the school's own gateway (their deployed /api/send-message).
 * The gateway URL and provider keys belong to the school, not to the developer.
 */
export async function sendIntegrationMessage(settings: SchoolIntegrations, payload: MessagePayload): Promise<SendResult> {
  const url = settings.gatewayUrl.trim();
  if (!url) {
    return {
      ok: false,
      detail: "No message gateway URL is set. Open API Settings, enter your gateway URL, then try again.",
    };
  }
  if (!payload.to.trim()) return { ok: false, detail: "No recipient is selected." };
  if (payload.channel !== "Call" && !payload.message.trim()) return { ok: false, detail: "Type the message first." };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(settings.gatewayKey.trim() ? { "x-gateway-key": settings.gatewayKey.trim() } : {}),
      },
      body: JSON.stringify({
        ...payload,
        credentials: {
          email: settings.email,
          sms: settings.sms,
          whatsapp: settings.whatsapp,
        },
      }),
    });
    const text = await response.text().catch(() => "");
    if (!response.ok) {
      return { ok: false, detail: `Gateway answered with ${response.status}. ${text.slice(0, 180)}`.trim() };
    }
    return { ok: true, detail: text.slice(0, 180) || "Sent to the gateway." };
  } catch (error) {
    return {
      ok: false,
      detail: `Cannot reach the gateway: ${error instanceof Error ? error.message : "network error"}. Check the URL and your internet connection.`,
    };
  }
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
