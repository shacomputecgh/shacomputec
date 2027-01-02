export const PAYSTACK_PUBLIC_KEY = (import.meta.env.VITE_PAYSTACK_PUBLIC_KEY as string | undefined)?.trim() ?? "";

export function apiUrl(name: string): string {
  const configured = (import.meta.env.VITE_LICENSE_API_URL as string | undefined)?.trim();
  const base = configured || "/api/paystack-verify";
  if (/^https?:\/\//i.test(base)) {
    try {
      const url = new URL(base);
      url.pathname = url.pathname.replace(/[^/]*$/, name);
      url.search = "";
      url.hash = "";
      return url.toString();
    } catch {
      return `/api/${name}`;
    }
  }
  return `/api/${name}`;
}

/** The live Vercel website. The desktop app and other hosts use it for the new server routes. */
const LIVE_SITE = "https://shacomputec-skulflow.vercel.app";

/** The live website address for server routes that change often (developer account, device limit). */
export function liveSiteOrigin(): string {
  if (typeof window === "undefined") return LIVE_SITE;
  const host = window.location.hostname;
  if (!host || host === "localhost" || host === "127.0.0.1" || host.endsWith("freebuff.site")) return LIVE_SITE;
  return window.location.origin;
}

/** URL of a server route on the live website. Uses /api on the website and the full address in the desktop app. */
export function liveApiUrl(name: string): string {
  const origin = liveSiteOrigin();
  if (typeof window !== "undefined" && /^https?:$/i.test(window.location.protocol) && origin === window.location.origin) {
    return `/api/${name}`;
  }
  return `${origin}/api/${name}`;
}

// License, payment and developer routes always use the live Vercel website.
// The hosted worker keeps the admission, website, lesson-share and cloud sync routes.
export const LICENSE_API_URL = liveApiUrl("paystack-verify");
export const LICENSE_CONFIG_URL = liveApiUrl("paystack-config");
export const LICENSE_SALES_URL = liveApiUrl("paystack-sales");
export const LICENSE_ISSUE_URL = liveApiUrl("license-issue");
export const LICENSE_KEYS_URL = liveApiUrl("developer-keys");
const DEVELOPER_API_URL = liveApiUrl("developer");
export const LICENSE_DEVICE_URL = DEVELOPER_API_URL;
export const DEVELOPER_AUTH_URL = DEVELOPER_API_URL;

interface PaystackSetup {
  key: string;
  email: string;
  amount: number;
  currency: string;
  ref: string;
  channels?: string[];
  metadata?: Record<string, unknown>;
  callback: (response: { reference: string }) => void;
  onClose: () => void;
}

declare global {
  interface Window {
    PaystackPop?: { setup(config: PaystackSetup): { openIframe(): void } };
  }
}

function loadPaystack(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.PaystackPop) {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-paystack="1"]');
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Cannot load Paystack. Check your internet connection.")));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v1/inline.js";
    script.async = true;
    script.dataset.paystack = "1";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Cannot load Paystack. Check your internet connection."));
    document.head.appendChild(script);
  });
}

export async function openPaystack(opts: {
  email: string;
  amountGhs: number;
  name: string;
  planName: string;
  /** Public key. Empty means use the build key. */
  key?: string;
  /** License sale details. They are saved inside the Paystack payment. */
  planId?: string;
  scopeId?: string;
  buyerPhone?: string;
  onSuccess: (reference: string) => void;
  onClose: () => void;
}): Promise<void> {
  const publicKey = (opts.key ?? PAYSTACK_PUBLIC_KEY).trim();
  if (!publicKey) throw new Error("Online payment is not set up in this build.");
  await loadPaystack();
  if (!window.PaystackPop) throw new Error("Paystack did not load.");
  const licenseMeta =
    opts.planId && opts.scopeId
      ? { planId: opts.planId, scopeId: opts.scopeId, buyerName: opts.name, buyerPhone: opts.buyerPhone ?? "" }
      : {};
  const handler = window.PaystackPop.setup({
    key: publicKey,
    email: opts.email,
    amount: Math.round(opts.amountGhs * 100),
    currency: "GHS",
    ref: `SCC-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    channels: ["card", "mobile_money", "bank_transfer", "ussd"],
    metadata: {
      ...licenseMeta,
      custom_fields: [
        { display_name: "Buyer", variable_name: "buyer_name", value: opts.name },
        { display_name: "Product", variable_name: "product", value: opts.planName },
      ],
    },
    callback: (response) => opts.onSuccess(response.reference),
    onClose: opts.onClose,
  });
  handler.openIframe();
}

/** Open Paystack for a school payment and wait for the reference. */
export function payWithPaystack(opts: {
  key: string;
  email: string;
  amountGhs: number;
  name: string;
  planName: string;
}): Promise<string> {
  return new Promise((resolve, reject) => {
    openPaystack({
      key: opts.key,
      email: opts.email,
      amountGhs: opts.amountGhs,
      name: opts.name,
      planName: opts.planName,
      onSuccess: (reference) => resolve(reference),
      onClose: () => reject(new Error("Payment window closed. The payment was not saved.")),
    }).catch((error) => reject(error instanceof Error ? error : new Error("Payment could not start.")));
  });
}

export interface DeliveryReadiness {
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  whatsappTwilio: boolean;
  whatsappCloud: boolean;
  whatsappSender?: string;
  mtnKey: boolean;
  emailFrom?: string;
  smsSender?: string;
}

export interface PaystackConfig {
  /** Public key from the server (or the build fallback). */
  publicKey: string;
  /** True only when the server has both keys and can check a payment. */
  ready: boolean;
  serverReachable: boolean;
  publicKeyConfigured: boolean;
  secretConfigured: boolean;
  adminConfigured: boolean;
  signingConfigured: boolean;
  liveMode: boolean;
  testMode: boolean;
  /** "console" when the key was saved in the Developer Console, "server" for server secrets. */
  publicKeySource?: string;
  secretKeySource?: string;
  /** Which delivery channels are set on the server. No key is returned. */
  delivery?: DeliveryReadiness;
  error?: string;
}

export interface SaveKeysResult {
  ok: boolean;
  error?: string;
}

export interface DeliveryTestResult {
  ok: boolean;
  results?: Record<string, { ok: boolean; detail: string }>;
  error?: string;
}

/** Send a test message from the server keys. Developer admin key only. */
export async function testDelivery(
  adminKey: string,
  payload: { email?: string; phone?: string },
): Promise<DeliveryTestResult> {
  try {
    const response = await fetch(LICENSE_CONFIG_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminKey}` },
      body: JSON.stringify({ action: "test-delivery", ...payload }),
    });
    const data = parseJson(await response.text()) as DeliveryTestResult | null;
    if (!data) return { ok: false, error: "The license server did not answer. Check your internet connection and try again." };
    if (!response.ok || !data.ok) {
      return { ok: false, error: data.error || `The server answered ${response.status}.` };
    }
    return data;
  } catch {
    return { ok: false, error: "Cannot reach the license server. Check your internet connection and try again." };
  }
}

/** Save the developer's own Paystack keys on the server. Authorised by the developer admin key. */
export async function saveDeveloperKeys(
  adminKey: string,
  keys: { publicKey?: string; secretKey?: string; reset?: boolean },
): Promise<SaveKeysResult> {
  try {
    const response = await fetch(LICENSE_KEYS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminKey}` },
      body: JSON.stringify(keys),
    });
    const data = parseJson(await response.text());
    if (!data) return { ok: false, error: "The license server did not answer. Check your internet connection and try again." };
    if (!response.ok || !data.ok) {
      return { ok: false, error: typeof data.error === "string" ? data.error : `The server answered ${response.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Cannot reach the license server. Check your internet connection and try again." };
  }
}

let configCache: PaystackConfig | null = null;

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Ask the license server if Paystack sales are ready.
 * A payment is allowed only when the server can check it. This prevents a buyer
 * from paying when no server is there to make the key.
 */
export async function loadPaystackConfig(force = false): Promise<PaystackConfig> {
  if (configCache && !force) return configCache;
  const fallbackKey = PAYSTACK_PUBLIC_KEY;
  let config: PaystackConfig = {
    publicKey: fallbackKey,
    ready: false,
    serverReachable: false,
    publicKeyConfigured: Boolean(fallbackKey),
    secretConfigured: false,
    adminConfigured: false,
    signingConfigured: false,
    liveMode: fallbackKey.startsWith("pk_live_"),
    testMode: fallbackKey.startsWith("pk_test_"),
    error: "Cannot reach the license server. Deploy the app and set the server keys first.",
  };
  try {
    const response = await fetch(LICENSE_CONFIG_URL, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const data = parseJson(await response.text());
    if (response.ok && data && data.ok) {
      const serverKey = typeof data.publicKey === "string" ? data.publicKey.trim() : "";
      const publicKey = serverKey || fallbackKey;
      config = {
        publicKey,
        ready: Boolean(data.ready && publicKey),
        serverReachable: true,
        publicKeyConfigured: Boolean(data.publicKeyConfigured),
        secretConfigured: Boolean(data.secretConfigured),
        adminConfigured: Boolean(data.adminConfigured),
        signingConfigured: Boolean(data.signingConfigured),
        liveMode: Boolean(data.liveMode),
        testMode: Boolean(data.testMode),
        publicKeySource: typeof data.publicKeySource === "string" ? data.publicKeySource : "",
        secretKeySource: typeof data.secretKeySource === "string" ? data.secretKeySource : "",
        delivery: data.delivery && typeof data.delivery === "object" ? (data.delivery as DeliveryReadiness) : undefined,
        error: data.ready && publicKey ? undefined : "The server is online, but the Paystack or license signing keys are not complete. Add them in the hosting environment, then redeploy.",
      };
    } else {
      config.error = data && typeof data.error === "string" ? data.error : "The license server did not answer correctly.";
    }
  } catch {
    // Keep the message above. The Buy page stays locked until the server is reachable.
  }
  configCache = config;
  return config;
}

export interface PurchaseResult {
  ok: boolean;
  key?: string;
  plan?: string;
  planId?: string;
  scopeId?: string;
  expiresAt?: string;
  error?: string;
  delivery?: Record<string, { ok: boolean; detail: string }>;
}

/** Ask the server to check the Paystack payment and make one license key. */
export async function verifyPurchase(payload: {
  reference: string;
  planId: string;
  scopeId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
}): Promise<PurchaseResult> {
  try {
    const response = await fetch(LICENSE_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const text = await response.text();
    const data = parseJson(text) as PurchaseResult | null;
    if (!data) {
      return { ok: false, error: "The license server did not answer. Check that the app is deployed with the api/ functions." };
    }
    if (!response.ok || !data.ok) {
      return { ok: false, error: data.error || `The payment check failed with status ${response.status}.` };
    }
    return data;
  } catch {
    return { ok: false, error: "Cannot reach the license server. Check your internet connection and try again." };
  }
}

export interface IssueResult {
  ok: boolean;
  key?: string;
  plan?: string;
  planId?: string;
  scopeId?: string;
  expiresAt?: string;
  error?: string;
}

/** Ask the server to sign one manual license key (Developer Console only). */
export async function issueLicenseKey(
  adminKey: string,
  payload: { planId: string; scopeId: string; buyerName?: string; buyerContact?: string },
): Promise<IssueResult> {
  try {
    const response = await fetch(LICENSE_ISSUE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminKey}` },
      body: JSON.stringify(payload),
    });
    const data = parseJson(await response.text()) as IssueResult | null;
    if (!data) {
      return { ok: false, error: "The license server did not answer. Check your internet connection and the server address." };
    }
    if (!response.ok || !data.ok) {
      return { ok: false, error: data.error || `Could not sign the key (status ${response.status}).` };
    }
    return data;
  } catch {
    return { ok: false, error: "Cannot reach the license server. Check your internet connection and try again." };
  }
}

export interface PaystackSale {
  reference: string;
  paidAt: string;
  amount: number;
  currency: string;
  email: string;
  buyerName: string;
  planId: string;
  planName: string;
  scopeId: string;
  channel: string;
}

export interface SalesResult {
  ok: boolean;
  sales?: PaystackSale[];
  page?: number;
  total?: number | null;
  hasMore?: boolean;
  error?: string;
}

export interface DeviceRegisterResult {
  ok: boolean;
  error?: string;
  /** True when the server could not be reached, so activation may continue offline. */
  offline?: boolean;
  code?: string;
  devices?: number;
  limit?: number;
}

/** Register this computer for a license key. A key works on two devices only. */
export async function registerLicenseDevice(
  key: string,
  deviceId: string,
  deviceName = "",
): Promise<DeviceRegisterResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(LICENSE_DEVICE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ kind: "device", action: "activate", key, deviceId, deviceName }),
      signal: controller.signal,
    });
    const data = parseJson(await response.text());
    if (!data) {
      return { ok: false, offline: true, error: "The license server did not answer. Check your internet connection and try again." };
    }
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        offline: response.status >= 500,
        code: typeof data.code === "string" ? data.code : undefined,
        error: typeof data.error === "string" ? data.error : `The license server answered ${response.status}.`,
      };
    }
    return {
      ok: true,
      devices: typeof data.devices === "number" ? data.devices : undefined,
      limit: typeof data.limit === "number" ? data.limit : undefined,
    };
  } catch {
    return { ok: false, offline: true, error: "Cannot reach the device server. The license can activate offline and finish the check later." };
  } finally {
    clearTimeout(timer);
  }
}

/** True when a developer account is registered on the server. */
export async function developerAuthStatus(): Promise<{ ok: boolean; registered: boolean; adminKeyRequired?: boolean; error?: string }> {
  try {
    const response = await fetch(DEVELOPER_AUTH_URL, { method: "GET", headers: { Accept: "application/json" }, cache: "no-store" });
    const data = parseJson(await response.text());
    if (!response.ok || !data || !data.ok) {
      return { ok: false, registered: false, error: data && typeof data.error === "string" ? data.error : `The server answered ${response.status}.` };
    }
    return { ok: true, registered: data.registered === true, adminKeyRequired: data.adminKeyRequired === true };
  } catch {
    return { ok: false, registered: false, error: "Cannot reach the server. Check your internet connection and try again." };
  }
}

/** Register the developer email and password on the server (first time only). */
export async function developerRegister(email: string, password: string, adminKey = ""): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(DEVELOPER_AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ kind: "auth", action: "register", email, password, ...(adminKey.trim() ? { adminKey: adminKey.trim() } : {}) }),
    });
    const data = parseJson(await response.text());
    if (!data) return { ok: false, error: "The server did not answer. Try again in a moment." };
    if (!response.ok || !data.ok) return { ok: false, error: typeof data.error === "string" ? data.error : `The server answered ${response.status}.` };
    return { ok: true };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check your internet connection and try again." };
  }
}

/** Check the developer email and password against the saved account. */
export async function developerLogin(email: string, password: string): Promise<{ ok: boolean; email?: string; error?: string }> {
  try {
    const response = await fetch(DEVELOPER_AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ kind: "auth", action: "login", email, password }),
    });
    const data = parseJson(await response.text());
    if (!data) return { ok: false, error: "The server did not answer. Try again in a moment." };
    if (!response.ok || !data.ok) return { ok: false, error: typeof data.error === "string" ? data.error : `The server answered ${response.status}.` };
    return { ok: true, email: typeof data.email === "string" ? data.email : email.trim().toLowerCase() };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check your internet connection and try again." };
  }
}

/** Load successful Paystack sales for the developer-only admin console. */
export async function loadPaystackSales(adminKey: string, page = 1): Promise<SalesResult> {
  try {
    const response = await fetch(LICENSE_SALES_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminKey}` },
      body: JSON.stringify({ page }),
    });
    const data = parseJson(await response.text()) as SalesResult | null;
    if (!data) {
      return { ok: false, error: "The developer API did not answer. Deploy the app to Vercel with the api/ functions first." };
    }
    if (!response.ok || !data.ok) {
      return { ok: false, error: data.error || `Could not load sales (status ${response.status}).` };
    }
    return data;
  } catch {
    return { ok: false, error: "Cannot reach the license server. Check your internet connection." };
  }
}
