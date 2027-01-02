import { registerLicenseDevice } from "./purchase";

export type LicenseScope = "single" | "school" | "community" | "district" | "region";

export interface LicensePlan {
  id: LicenseScope;
  name: string;
  priceGhs: number;
  days: number;
  note: string;
  scopeHint: string;
}

export const LICENSE_PLANS: LicensePlan[] = [
  { id: "single", name: "Single User", priceGhs: 199, days: 365, note: "One person on one computer.", scopeHint: "Full name or email of the user" },
  { id: "school", name: "Single School", priceGhs: 499, days: 365, note: "One school on one computer.", scopeHint: "Exact school name" },
  { id: "community", name: "Community", priceGhs: 899, days: 365, note: "Schools in one community.", scopeHint: "Community name" },
  { id: "district", name: "District", priceGhs: 1499, days: 365, note: "Schools in one district.", scopeHint: "District name" },
  { id: "region", name: "Region", priceGhs: 2999, days: 365, note: "Schools in one region.", scopeHint: "Region name" },
];

export const TRIAL_DAYS = 30;
const DAY_MS = 86400000;
const LICENSE_KEY = "sunrise.license.v1";
const TRIAL_KEY = "sunrise.trial.v1";
const DEVICE_KEY = "sunrise.device.v1";

/**
 * Public part of the Shacomputec license signing key. The private part stays on
 * the server (Sites secret LICENSE_SIGNING_PRIVATE_KEY). The app can check a key
 * offline, but it cannot make a new valid key.
 */
const LICENSE_PUBLIC_JWK: JsonWebKey = {
  kty: "EC",
  crv: "P-256",
  x: "4XfYeNXyt6rcysJPRQ0YuHHF4iSB1HJP-zIVjdnrTKg",
  y: "sVrdadqwo4TCKqhUk8K8RqFvLl07siZ_0UO9MCxlb-U",
  key_ops: ["verify"],
  ext: true,
};

let publicKeyPromise: Promise<CryptoKey> | null = null;

function getPublicKey(): Promise<CryptoKey> {
  if (!publicKeyPromise) {
    publicKeyPromise = crypto.subtle.importKey(
      "jwk",
      LICENSE_PUBLIC_JWK,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
  }
  return publicKeyPromise;
}

export function scopeLabel(scope: LicenseScope): string {
  return { single: "Single User", school: "Single School", community: "Community", district: "District", region: "Region" }[scope];
}

function bytesToB64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function unb64url(text: string): string {
  try {
    return new TextDecoder().decode(b64urlToBytes(text));
  } catch {
    return "";
  }
}

async function sha256Bytes(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Strong scope code: 12 base64url characters from SHA-256 of the exact name. */
async function scopeCode(scopeId: string): Promise<string> {
  return bytesToB64url(await sha256Bytes(`SCOPE:${scopeId.trim().toLowerCase()}:SHACOMPUTEC`)).slice(0, 12);
}

/** Days since 1 January 1970 in local calendar time. */
function dayNumber(date: Date = new Date()): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

export function todayDay(): number {
  return dayNumber();
}

function dayToISO(day: number): string {
  const d = new Date(day * DAY_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export interface ParsedLicense {
  plan: LicensePlan;
  expiresDay: number;
  expiresAt: string;
  expired: boolean;
  scopeCode: string;
}

/**
 * Check a signed key (SCC2-...) with the public key. This works offline.
 * Old SCC1 keys are refused because anyone could make them.
 */
export async function verifyLicenseKey(raw: string): Promise<ParsedLicense | null> {
  const key = raw.trim();
  if (!key.startsWith("SCC2-")) return null;
  const rest = key.slice(5);
  const dot = rest.indexOf(".");
  if (dot <= 0 || dot === rest.length - 1 || rest.indexOf(".", dot + 1) !== -1) return null;
  const token = rest.slice(0, dot);
  const sigPart = rest.slice(dot + 1);

  let valid = false;
  try {
    const signature = b64urlToBytes(sigPart);
    const data = new TextEncoder().encode(`SCC2-${token}`);
    valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await getPublicKey(), signature, data);
  } catch {
    valid = false;
  }
  if (!valid) return null;

  const [planId, expB36, , scope] = unb64url(token).split("|");
  const plan = LICENSE_PLANS.find((p) => p.id === planId);
  const expiresDay = parseInt(expB36 ?? "", 36);
  if (!plan || !Number.isFinite(expiresDay) || !scope) return null;
  return { plan, expiresDay, expiresAt: dayToISO(expiresDay), expired: dayNumber() > expiresDay, scopeCode: scope };
}

/** The stable hardware ID passed by the desktop app. Empty on a web page. */
function desktopDeviceId(): string {
  if (typeof window === "undefined") return "";
  const desktop = (window as unknown as { shacomputecDesktop?: { deviceId?: string } }).shacomputecDesktop;
  const injected = (window as unknown as { __skulflowDesktopConfig?: { deviceId?: string } }).__skulflowDesktopConfig;
  return String(desktop?.deviceId || injected?.deviceId || "").trim();
}

/** A short name for this device, saved with the two-device record. */
function deviceLabel(): string {
  if (typeof window === "undefined") return "";
  const desktop = (window as unknown as { shacomputecDesktop?: { platform?: string } }).shacomputecDesktop;
  const platform = desktop?.platform || (typeof navigator !== "undefined" ? navigator.platform : "") || "";
  return String(platform).slice(0, 80);
}

export function getDeviceId(): string {
  // A desktop install uses the stable computer ID. A web page uses a strong saved ID.
  const hardwareId = desktopDeviceId();
  if (hardwareId) return hardwareId;
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    try {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      id = `DEV-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
    } catch {
      id = `DEV-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    }
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export interface StoredLicense {
  key: string;
  planId: LicenseScope;
  scopeId: string;
  buyerName?: string;
  buyerContact?: string;
  activatedAt: string;
  expiresAt: string;
  deviceId: string;
  /** True when this license is bound to the device ID above. */
  bound?: boolean;
  /** True when activation was offline and the two-device check must finish later. */
  deviceSyncPending?: boolean;
}

export interface LicenseState {
  status: "active" | "trial" | "expired";
  daysLeft: number;
  trialEndsAt: string;
  license?: StoredLicense;
  plan?: LicensePlan;
  expiredLicense?: StoredLicense;
}

export interface ActivationResult {
  ok: boolean;
  message: string;
  license?: StoredLicense;
}

/** True when this copy is the developer installation, which is exempt from the two-device limit. */
export function isDeveloperDevice(): boolean {
  if (typeof window === "undefined") return false;
  const desktop = (window as unknown as { shacomputecDesktop?: { installRole?: string } }).shacomputecDesktop;
  const injected = (window as unknown as { __skulflowDesktopConfig?: { role?: string } }).__skulflowDesktopConfig;
  return desktop?.installRole === "developer" || injected?.role === "developer";
}

export async function activateLicense(
  rawKey: string,
  scopeId: string,
  buyer?: { name?: string; contact?: string },
  options: { developer?: boolean } = {},
): Promise<ActivationResult> {
  const key = rawKey.trim();
  const cleanScope = scopeId.trim();
  if (!key) return { ok: false, message: "Paste the license or activation key." };
  if (!cleanScope) return { ok: false, message: "Enter the user, school, community, district or region name the key was made for." };
  const parsed = await verifyLicenseKey(key);
  if (!parsed) {
    return {
      ok: false,
      message: "This key is not a valid Shacomputec license key. Old keys no longer work. Buy a new key or contact the developer.",
    };
  }
  if (parsed.expired) return { ok: false, message: "This key has expired. Contact the developer for a new key." };
  if (parsed.scopeCode !== (await scopeCode(cleanScope))) {
    return {
      ok: false,
      message: `This key was made for a different ${scopeLabel(parsed.plan.id).toLowerCase()}. Type the exact name that was used when the key was bought.`,
    };
  }
  // A license key works on two devices only. The developer account is exempt.
  const deviceId = getDeviceId();
  let offlinePending = false;
  if (!(options.developer || isDeveloperDevice())) {
    const device = await registerLicenseDevice(key, deviceId, deviceLabel());
    if (!device.ok) {
      if (!device.offline) {
        return {
          ok: false,
          message: device.error || "This license key could not be checked for the two-device limit. Connect to the internet and try again.",
        };
      }
      // The signature, name and expiry are already checked on this computer.
      offlinePending = true;
    }
  }
  const license: StoredLicense = {
    key,
    planId: parsed.plan.id,
    scopeId: cleanScope,
    buyerName: buyer?.name?.trim() || undefined,
    buyerContact: buyer?.contact?.trim() || undefined,
    activatedAt: new Date().toISOString(),
    expiresAt: parsed.expiresAt,
    deviceId,
    bound: true,
    deviceSyncPending: offlinePending || undefined,
  };
  localStorage.setItem(LICENSE_KEY, JSON.stringify(license));
  const base = `${parsed.plan.name} license activated for ${cleanScope}. It is valid until ${parsed.expiresAt}.`;
  return {
    ok: true,
    message: offlinePending
      ? `${base} This computer is offline. The two-device check will finish when you connect to the internet.`
      : base,
    license,
  };
}

export function readStoredLicense(): StoredLicense | null {
  try {
    const raw = localStorage.getItem(LICENSE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredLicense> | null;
    if (!value || typeof value !== "object") return null;
    if (typeof value.key !== "string" || !value.key.trim()) return null;
    if (typeof value.planId !== "string" || typeof value.scopeId !== "string" || !value.scopeId.trim()) return null;
    return value as StoredLicense;
  } catch {
    return null;
  }
}

export function removeStoredLicense(): void {
  localStorage.removeItem(LICENSE_KEY);
}

/** Trial starts the first time the app runs. There is no demo mode. */
function trialStart(): number {
  const saved = localStorage.getItem(TRIAL_KEY);
  if (saved) {
    const time = Date.parse(saved);
    if (Number.isFinite(time)) return time;
  }
  const now = new Date().toISOString();
  localStorage.setItem(TRIAL_KEY, now);
  return Date.parse(now);
}

export async function getLicenseState(): Promise<LicenseState> {
  try {
    return await licenseStateNow();
  } catch {
    // Keep the activation screen usable if saved data or browser storage fails.
    return { status: "expired", daysLeft: 0, trialEndsAt: "" };
  }
}

async function licenseStateNow(): Promise<LicenseState> {
  const start = trialStart();
  const trialEndsMs = start + TRIAL_DAYS * DAY_MS;
  const trialEndsAt = new Date(trialEndsMs).toISOString().slice(0, 10);
  const trialLeft = Math.max(0, Math.ceil((trialEndsMs - Date.now()) / DAY_MS));
  let stored = readStoredLicense();
  if (stored) {
    const currentId = getDeviceId();
    if (stored.deviceId !== currentId) {
      if (stored.bound) {
        // This saved license belongs to another device. It cannot start on this one.
        stored = null;
      } else {
        // An older license had no bound device. Bind it to this computer once
        // and register this device with the server on the next online check.
        stored = { ...stored, deviceId: currentId, bound: true, deviceSyncPending: true };
        localStorage.setItem(LICENSE_KEY, JSON.stringify(stored));
      }
    }
  }
  if (stored && stored.deviceSyncPending && !isDeveloperDevice()) {
    const online = typeof navigator === "undefined" || navigator.onLine !== false;
    if (online) {
      const device = await registerLicenseDevice(stored.key, getDeviceId(), deviceLabel());
      if (device.ok) {
        stored = { ...stored, deviceSyncPending: false };
        localStorage.setItem(LICENSE_KEY, JSON.stringify(stored));
      } else if (!device.offline) {
        // The key is already active on two other devices. Remove it from this one.
        removeStoredLicense();
        stored = null;
      }
    }
  }
  if (stored) {
    const parsed = await verifyLicenseKey(stored.key);
    const matches = Boolean(parsed && parsed.scopeCode === (await scopeCode(stored.scopeId)) && parsed.plan.id === stored.planId);
    if (parsed && matches && !parsed.expired) {
      const left = Math.max(0, parsed.expiresDay - dayNumber() + 1);
      return { status: "active", daysLeft: left, trialEndsAt, license: stored, plan: parsed.plan };
    }
    if (parsed && matches && parsed.expired) {
      return { status: "expired", daysLeft: 0, trialEndsAt, expiredLicense: stored };
    }
  }
  if (trialLeft > 0) return { status: "trial", daysLeft: trialLeft, trialEndsAt };
  return { status: "expired", daysLeft: 0, trialEndsAt };
}
