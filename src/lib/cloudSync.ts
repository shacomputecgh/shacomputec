import type { DB } from "./types";

/**
 * Hybrid cloud save. The same encrypted copy of the records works on the
 * website and in the desktop app, so the two can share one school file.
 * The passphrase never travels to the server. Only encrypted text is stored.
 */

const CODE_KEY = "sunrise.sync.code.v1";
const AUTO_KEY = "sunrise.sync.auto.v1";

export interface AutoSyncState {
  enabled: boolean;
  code: string;
  passphrase: string;
  version: number;
  updatedAt: string;
  lastError: string;
}

export function loadAutoSync(): AutoSyncState {
  try {
    const raw = localStorage.getItem(AUTO_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<AutoSyncState>) : null;
    return {
      enabled: saved?.enabled === true,
      code: typeof saved?.code === "string" ? saved.code : loadSyncCode(),
      passphrase: typeof saved?.passphrase === "string" ? saved.passphrase : "",
      version: typeof saved?.version === "number" && Number.isFinite(saved.version) ? saved.version : 0,
      updatedAt: typeof saved?.updatedAt === "string" ? saved.updatedAt : "",
      lastError: typeof saved?.lastError === "string" ? saved.lastError : "",
    };
  } catch {
    return { enabled: false, code: loadSyncCode(), passphrase: "", version: 0, updatedAt: "", lastError: "" };
  }
}

export function saveAutoSync(state: AutoSyncState): void {
  try {
    localStorage.setItem(AUTO_KEY, JSON.stringify(state));
    if (state.enabled && state.code) rememberSyncCode(state.code.trim());
  } catch {
    // Auto save stays off when the device cannot store the setting.
  }
}

function apiUrl(name: string): string {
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

const LOAD_URL = apiUrl("cloud-load");
const SAVE_URL = apiUrl("cloud-save");

export function loadSyncCode(): string {
  try {
    return localStorage.getItem(CODE_KEY) ?? "";
  } catch {
    return "";
  }
}

function rememberSyncCode(code: string) {
  try {
    localStorage.setItem(CODE_KEY, code);
  } catch {
    // The code is only a convenience. The page still works if it cannot be saved.
  }
}

export function checkSyncInputs(code: string, passphrase: string): string {
  if (code.trim().length < 6) return "Enter a sync code with at least 6 letters or numbers. Use the same code on every computer and on the website.";
  if (passphrase.length < 8) return "Enter a passphrase with at least 8 letters or numbers. Use the same passphrase on every computer and on the website.";
  return "";
}

function bytesToB64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function b64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function spaceId(code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`SHACOMPUTEC-SYNC:${code.trim().toLowerCase()}`));
  return bytesToHex(new Uint8Array(digest)).slice(0, 32);
}

async function deriveKey(passphrase: string, salt: Uint8Array, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations: 210000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

async function gzip(text: string): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function encryptDB(db: DB, passphrase: string): Promise<string> {
  const text = JSON.stringify(db);
  const compressed = await gzip(text);
  const body = compressed ?? new TextEncoder().encode(text);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, "encrypt");
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as unknown as BufferSource }, key, body as unknown as BufferSource));
  return JSON.stringify({ v: 1, gz: compressed ? 1 : 0, salt: bytesToB64(salt), iv: bytesToB64(iv), data: bytesToB64(sealed) });
}

async function decryptDB(blob: string, passphrase: string): Promise<DB> {
  let envelope: { v?: unknown; gz?: unknown; salt?: unknown; iv?: unknown; data?: unknown };
  try {
    envelope = JSON.parse(blob) as typeof envelope;
  } catch {
    throw new Error("The online save is damaged. Upload from a computer that has the records.");
  }
  if (!envelope || envelope.v !== 1 || typeof envelope.salt !== "string" || typeof envelope.iv !== "string" || typeof envelope.data !== "string") {
    throw new Error("The online save is damaged. Upload from a computer that has the records.");
  }
  let plain: Uint8Array;
  try {
    const key = await deriveKey(passphrase, b64ToBytes(envelope.salt), "decrypt");
    plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: b64ToBytes(envelope.iv) as unknown as BufferSource },
        key,
        b64ToBytes(envelope.data) as unknown as BufferSource,
      ),
    );
  } catch {
    throw new Error("The passphrase is not correct for this sync code.");
  }
  let text: string;
  try {
    const bytes = envelope.gz === 1 ? await gunzip(plain) : plain;
    text = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(text) as DB;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !parsed.school ||
      typeof parsed.school !== "object" ||
      !Array.isArray(parsed.students) ||
      !Array.isArray(parsed.users) ||
      !Array.isArray(parsed.scores) ||
      !Array.isArray(parsed.classes)
    ) {
      throw new Error("bad shape");
    }
    return parsed;
  } catch {
    throw new Error("The online save does not have school records. Upload again from the school computer.");
  }
}

export interface CloudPushResult {
  ok: boolean;
  version?: number;
  updatedAt?: string;
  conflict?: boolean;
  error?: string;
}

export async function pushCloud(
  db: DB,
  code: string,
  passphrase: string,
  baseVersion: number,
  force = false,
): Promise<CloudPushResult> {
  const problem = checkSyncInputs(code, passphrase);
  if (problem) return { ok: false, error: problem };
  try {
    if (!crypto?.subtle) return { ok: false, error: "This app cannot encrypt the save on this device." };
    const space = await spaceId(code);
    const blob = await encryptDB(db, passphrase);
    const response = await fetch(SAVE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ space, blob, baseVersion, force }),
    });
    const data = (await response.json().catch(() => null)) as (CloudPushResult & { ok?: boolean }) | null;
    if (!data) return { ok: false, error: "The cloud save server did not answer. Check your internet connection and try again." };
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        conflict: Boolean(data.conflict),
        version: typeof data.version === "number" ? data.version : undefined,
        error: data.error || `The upload failed with status ${response.status}.`,
      };
    }
    rememberSyncCode(code.trim());
    return { ok: true, version: data.version, updatedAt: data.updatedAt };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Cannot reach the cloud save server." };
  }
}

export interface CloudPullResult {
  ok: boolean;
  db?: DB;
  version?: number;
  updatedAt?: string;
  error?: string;
}

export async function pullCloud(code: string, passphrase: string): Promise<CloudPullResult> {
  const problem = checkSyncInputs(code, passphrase);
  if (problem) return { ok: false, error: problem };
  try {
    if (!crypto?.subtle) return { ok: false, error: "This app cannot decrypt the save on this device." };
    const space = await spaceId(code);
    const response = await fetch(`${LOAD_URL}?space=${encodeURIComponent(space)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const data = (await response.json().catch(() => null)) as
      | { ok?: boolean; blob?: string; version?: number; updatedAt?: string; error?: string }
      | null;
    if (!data) return { ok: false, error: "The cloud save server did not answer. Check your internet connection and try again." };
    if (!response.ok || !data.ok || typeof data.blob !== "string") {
      return { ok: false, error: data.error || `The download failed with status ${response.status}.` };
    }
    const db = await decryptDB(data.blob, passphrase);
    rememberSyncCode(code.trim());
    return { ok: true, db, version: data.version, updatedAt: data.updatedAt };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Cannot reach the cloud save server." };
  }
}

export function formatCloudTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
