import type { DB, SyncMeta } from "./types";

/**
 * Hybrid online save. The desktop app and the website keep a local copy for
 * offline work. The same locked (encrypted) copy works on every device, so
 * one school file can sync between the website and the desktop app.
 * The passphrase never travels to the server. Only encrypted text is stored.
 */

const CODE_KEY = "sunrise.sync.code.v1";
const AUTO_KEY = "sunrise.sync.auto.v1";
const REQUEST_TIMEOUT = 15000;

export interface AutoSyncState {
  enabled: boolean;
  code: string;
  passphrase: string;
  version: number;
  updatedAt: string;
  lastError: string;
  /** True when this computer has changes that are not yet on the online copy. */
  pending: boolean;
  /** Last time this computer checked the online copy or finished an upload. */
  lastSyncAt: string;
}

function autoDefaults(): AutoSyncState {
  return { enabled: false, code: loadSyncCode(), passphrase: "", version: 0, updatedAt: "", lastError: "", pending: false, lastSyncAt: "" };
}

export function loadAutoSync(): AutoSyncState {
  try {
    const raw = localStorage.getItem(AUTO_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<AutoSyncState>) : null;
    const base = autoDefaults();
    return {
      enabled: saved?.enabled === true,
      code: typeof saved?.code === "string" ? saved.code : base.code,
      passphrase: typeof saved?.passphrase === "string" ? saved.passphrase : "",
      version: typeof saved?.version === "number" && Number.isFinite(saved.version) ? saved.version : 0,
      updatedAt: typeof saved?.updatedAt === "string" ? saved.updatedAt : "",
      lastError: typeof saved?.lastError === "string" ? saved.lastError : "",
      pending: saved?.pending === true,
      lastSyncAt: typeof saved?.lastSyncAt === "string" ? saved.lastSyncAt : "",
    };
  } catch {
    return autoDefaults();
  }
}

export function saveAutoSync(state: AutoSyncState): void {
  try {
    localStorage.setItem(AUTO_KEY, JSON.stringify(state));
    if (state.enabled && state.code) rememberSyncCode(state.code.trim());
  } catch {
    // Auto sync stays off when the device cannot store the setting.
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

/** Fetch with a time limit, so an offline computer never hangs on the network. */
async function fetchTimed(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function networkProblem(error: unknown): string {
  if (error instanceof Error && error.name === "AbortError") {
    return "The online save server took too long to answer. Check the internet connection and try again.";
  }
  return "Cannot reach the online save server. The records stay safe on this computer until internet returns.";
}

export interface CloudPushResult {
  ok: boolean;
  version?: number;
  updatedAt?: string;
  conflict?: boolean;
  offline?: boolean;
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
    const response = await fetchTimed(SAVE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ space, blob, baseVersion, force }),
    });
    const data = (await response.json().catch(() => null)) as (CloudPushResult & { ok?: boolean }) | null;
    if (!data) return { ok: false, error: "The online save server did not answer. Check your internet connection and try again." };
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
    return { ok: false, offline: true, error: networkProblem(error) };
  }
}

export interface CloudPullResult {
  ok: boolean;
  db?: DB;
  version?: number;
  updatedAt?: string;
  offline?: boolean;
  error?: string;
}

export async function pullCloud(code: string, passphrase: string): Promise<CloudPullResult> {
  const problem = checkSyncInputs(code, passphrase);
  if (problem) return { ok: false, error: problem };
  try {
    if (!crypto?.subtle) return { ok: false, error: "This app cannot decrypt the save on this device." };
    const space = await spaceId(code);
    const response = await fetchTimed(`${LOAD_URL}?space=${encodeURIComponent(space)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const data = (await response.json().catch(() => null)) as
      | { ok?: boolean; blob?: string; version?: number; updatedAt?: string; error?: string }
      | null;
    if (!data) return { ok: false, error: "The online save server did not answer. Check your internet connection and try again." };
    if (!response.ok || !data.ok || typeof data.blob !== "string") {
      return { ok: false, error: data.error || `The download failed with status ${response.status}.` };
    }
    const db = await decryptDB(data.blob, passphrase);
    rememberSyncCode(code.trim());
    return { ok: true, db, version: data.version, updatedAt: data.updatedAt };
  } catch (error) {
    return { ok: false, offline: true, error: networkProblem(error) };
  }
}

export function formatCloudTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/* ---------------- Joining offline edits with a newer online copy ---------------- */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** A stable key for one record, so the same record on both copies is not doubled. */
function recordKey(value: unknown): string {
  if (!isPlainObject(value)) return `j:${JSON.stringify(value)}`;
  if (typeof value.id === "string" && value.id) return `id:${value.id}`;
  const studentId = typeof value.studentId === "string" ? value.studentId : "";
  const teacherId = typeof value.teacherId === "string" ? value.teacherId : "";
  if (studentId) {
    const parts = [studentId];
    if (typeof value.subjectId === "string") parts.push(value.subjectId);
    if (typeof value.term === "number" || typeof value.term === "string") parts.push(`t${value.term}`);
    if (typeof value.year === "number" || typeof value.year === "string") parts.push(`y${value.year}`);
    if (typeof value.date === "string") parts.push(value.date);
    if (parts.length > 1) return `k:${parts.join("|")}`;
  }
  if (teacherId && typeof value.date === "string") return `ta:${teacherId}|${value.date}`;
  if (typeof value.year === "number" || typeof value.year === "string") {
    if (typeof value.term === "number" || typeof value.term === "string") return `yt:${value.year}|${value.term}`;
  }
  return `j:${JSON.stringify(value)}`;
}

const META_SEP = "::";

function emptyMeta(): SyncMeta {
  return { changes: {}, tombstones: {} };
}

function readMeta(db: DB | undefined): SyncMeta {
  const raw = db && db.syncMeta && typeof db.syncMeta === "object" ? db.syncMeta : undefined;
  const meta = emptyMeta();
  if (!raw) return meta;
  if (raw.changes && typeof raw.changes === "object") {
    for (const [key, value] of Object.entries(raw.changes)) if (typeof value === "string" && value) meta.changes[key] = value;
  }
  if (raw.tombstones && typeof raw.tombstones === "object") {
    for (const [key, value] of Object.entries(raw.tombstones)) if (typeof value === "string" && value) meta.tombstones[key] = value;
  }
  return meta;
}

function maxTime(a = "", b = ""): string {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

/**
 * Record local adds, edits and deletes without changing how any page works.
 * Every deleted record leaves a hidden marker, so the delete can travel to
 * other computers and to the online copy instead of the record coming back.
 */
export function withTrackedChanges(previous: DB, next: DB, now = new Date().toISOString()): DB {
  if (previous === next) return next;
  const prevMeta = readMeta(previous);
  const nextMeta = readMeta(next);
  const changes: Record<string, string> = { ...prevMeta.changes, ...nextMeta.changes };
  const tombstones: Record<string, string> = { ...prevMeta.tombstones, ...nextMeta.tombstones };
  const prevRecord = previous as unknown as Record<string, unknown>;
  const nextRecord = next as unknown as Record<string, unknown>;
  const collections = new Set([...Object.keys(prevRecord), ...Object.keys(nextRecord)]);
  let touched = false;
  for (const collection of collections) {
    if (collection === "syncMeta") continue;
    const prevValue = prevRecord[collection];
    const nextValue = nextRecord[collection];
    const prevList = Array.isArray(prevValue) ? (prevValue as unknown[]) : null;
    const nextList = Array.isArray(nextValue) ? (nextValue as unknown[]) : null;
    if (!prevList && !nextList) continue;
    const prevMap = new Map<string, unknown>();
    for (const item of prevList ?? []) prevMap.set(recordKey(item), item);
    const nextMap = new Map<string, unknown>();
    for (const item of nextList ?? []) nextMap.set(recordKey(item), item);
    for (const [key, item] of nextMap) {
      const old = prevMap.get(key);
      if (old === undefined || JSON.stringify(old) !== JSON.stringify(item)) {
        const id = `${collection}${META_SEP}${key}`;
        changes[id] = now;
        delete tombstones[id];
        touched = true;
      }
    }
    for (const key of prevMap.keys()) {
      if (!nextMap.has(key)) {
        const id = `${collection}${META_SEP}${key}`;
        tombstones[id] = now;
        delete changes[id];
        touched = true;
      }
    }
  }
  if (!touched) return next;
  return { ...next, syncMeta: { changes, tombstones } };
}

export interface MergeOptions {
  /** When this computer last finished a sync. Edits after this time are waiting offline edits. */
  lastSyncAt?: string;
}

/**
 * Join two copies of the school file.
 * - Old offline edits on this computer are kept, even when the online copy
 *   changed or removed that record while this computer was offline.
 * - Deletes travel through hidden deletion markers. A record deleted on one
 *   computer stays deleted unless the other computer edited it while offline.
 * - Records added online are kept.
 */
export function mergeDBs(local: DB, remote: DB, options: MergeOptions = {}): DB {
  const lastSyncAt = options.lastSyncAt ?? "";
  const localMeta = readMeta(local);
  const remoteMeta = readMeta(remote);
  const nextChanges: Record<string, string> = {};
  const nextTombstones: Record<string, string> = {};
  for (const source of [remoteMeta.changes, localMeta.changes]) {
    for (const [key, value] of Object.entries(source)) nextChanges[key] = maxTime(nextChanges[key], value);
  }
  for (const source of [remoteMeta.tombstones, localMeta.tombstones]) {
    for (const [key, value] of Object.entries(source)) nextTombstones[key] = maxTime(nextTombstones[key], value);
  }

  const result: Record<string, unknown> = { ...remote };
  const localRecord = local as unknown as Record<string, unknown>;
  const remoteRecord = remote as unknown as Record<string, unknown>;
  const collections = new Set<string>();
  for (const [key, value] of Object.entries(localRecord)) if (Array.isArray(value)) collections.add(key);
  for (const [key, value] of Object.entries(remoteRecord)) if (Array.isArray(value)) collections.add(key);
  for (const id of [...Object.keys(nextChanges), ...Object.keys(nextTombstones)]) {
    const at = id.indexOf(META_SEP);
    if (at > 0) collections.add(id.slice(0, at));
  }

  for (const collection of collections) {
    const localValue = localRecord[collection];
    const remoteValue = remoteRecord[collection];
    const hasList = Array.isArray(localValue) || Array.isArray(remoteValue);
    const localMap = new Map<string, unknown>();
    for (const item of Array.isArray(localValue) ? (localValue as unknown[]) : []) localMap.set(recordKey(item), item);
    const remoteMap = new Map<string, unknown>();
    for (const item of Array.isArray(remoteValue) ? (remoteValue as unknown[]) : []) remoteMap.set(recordKey(item), item);
    const keys = new Set<string>([...remoteMap.keys(), ...localMap.keys()]);
    const kept: unknown[] = [];

    // Keep the real change time of each record. Never stamp it with the merge
    // time: an invented time looks like a new edit and hides older edits on
    // the other computers.
    const keep = (id: string, record: unknown, timestamp: string) => {
      kept.push(record);
      delete nextTombstones[id];
      // The time must be the time of the record that won, not the newer of the
      // two copies: a losing online edit must not make this record look newer.
      if (timestamp) nextChanges[id] = timestamp;
      else delete nextChanges[id];
    };
    const remove = (id: string, timestamp: string) => {
      delete nextChanges[id];
      if (timestamp) nextTombstones[id] = timestamp;
      else delete nextTombstones[id];
    };

    for (const key of keys) {
      const id = `${collection}${META_SEP}${key}`;
      const lRec = localMap.get(key);
      const rRec = remoteMap.get(key);
      const lc = localMeta.changes[id] || "";
      const rc = remoteMeta.changes[id] || "";
      const lt = localMeta.tombstones[id] || "";
      const rt = remoteMeta.tombstones[id] || "";

      if (lRec === undefined && rRec === undefined) {
        if (lt || rt) remove(id, maxTime(lt, rt));
        else {
          delete nextChanges[id];
          delete nextTombstones[id];
        }
        continue;
      }

      if (lRec !== undefined && rRec === undefined) {
        if (rt) {
          // The online copy removed this record. Keep it only if this computer
          // has a recorded offline edit that is still waiting to upload.
          const localEdited = lc ? (!lastSyncAt || lc > lastSyncAt || lc > rt) : false;
          if (localEdited) keep(id, lRec, lc);
          else remove(id, rt);
        } else {
          keep(id, lRec, lc);
        }
        continue;
      }

      if (lRec === undefined && rRec !== undefined) {
        if (lt) {
          // This computer deleted it. Keep a newer online edit, otherwise keep the delete.
          const remoteEdited = Boolean(rc) && rc > lt;
          if (remoteEdited) keep(id, rRec, rc);
          else remove(id, lt);
        } else {
          keep(id, rRec, rc);
        }
        continue;
      }

      // Both copies have the record.
      if (JSON.stringify(lRec) === JSON.stringify(rRec)) {
        keep(id, lRec, maxTime(lc, rc));
        continue;
      }
      const remoteNewer = Boolean(rc) && Boolean(lc) && rc > lc;
      // Old offline edits (made after the last sync, or records from an older
      // app copy with no change time) win over the online copy for this record.
      const localEdited = lc ? (!lastSyncAt || lc > lastSyncAt || !rc || lc >= rc) : true;
      if (localEdited || !remoteNewer) keep(id, lRec, lc || rc);
      else keep(id, rRec, rc);
    }

    if (hasList) result[collection] = kept;
  }

  // Keep top-level settings as before: the copy on this computer wins.
  for (const [key, localValue] of Object.entries(localRecord)) {
    if (key === "syncMeta") continue;
    const remoteValue = remoteRecord[key];
    if (Array.isArray(localValue)) continue;
    if (isPlainObject(localValue) && isPlainObject(remoteValue)) {
      result[key] = { ...remoteValue, ...localValue };
    } else if (localValue !== undefined) {
      result[key] = localValue;
    }
  }
  result.syncMeta = { changes: nextChanges, tombstones: nextTombstones };
  return result as unknown as DB;
}

export interface AutoSyncOutcome {
  state: AutoSyncState;
  /** Present when the online copy replaced or joined the records on this computer. */
  db?: DB;
  action: "pushed" | "pulled" | "merged" | "none" | "offline" | "error";
  error?: string;
}

/**
 * One automatic sync pass.
 * - Offline edits wait safely and upload when internet returns.
 * - A newer online copy comes down when this computer has no pending edits.
 * - When both copies changed, they are joined: offline edits win for the same
 *   record and records added online are kept.
 * - A computer with no online copy yet uploads its records to start one.
 */
export async function runAutoSync(localDb: DB, state: AutoSyncState): Promise<AutoSyncOutcome> {
  const problem = checkSyncInputs(state.code, state.passphrase);
  if (problem) return { state: { ...state, lastError: problem }, action: "error", error: problem };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { state: { ...state, lastError: "" }, action: "offline" };
  }
  const finish = (next: AutoSyncState, action: AutoSyncOutcome["action"], db?: DB): AutoSyncOutcome => ({
    state: { ...next, lastError: "" },
    action,
    db,
  });

  const pulled = await pullCloud(state.code, state.passphrase);
  if (!pulled.ok || !pulled.db) {
    if (pulled.offline) return { state: { ...state, lastError: "" }, action: "offline" };
    const noCopy = /no online save/i.test(pulled.error ?? "");
    if (!noCopy) {
      const error = pulled.error ?? "The online save failed.";
      return { state: { ...state, lastError: error }, action: "error", error };
    }
    // First online copy: upload the records from this computer.
    const pushed = await pushCloud(localDb, state.code, state.passphrase, 0, false);
    if (pushed.offline) return { state: { ...state, lastError: "" }, action: "offline" };
    if (!pushed.ok) {
      const error = pushed.error ?? "The upload failed.";
      return { state: { ...state, lastError: error }, action: "error", error };
    }
    const now = new Date().toISOString();
    return finish(
      { ...state, version: pushed.version ?? 1, updatedAt: pushed.updatedAt ?? now, pending: false, lastSyncAt: now },
      "pushed",
    );
  }

  const remote = pulled.db;
  const remoteVersion = pulled.version ?? 0;
  const now = new Date().toISOString();

  if (!state.pending) {
    if (remoteVersion > state.version) {
      // Another device (or the website) saved newer records. Bring them here.
      return finish(
        { ...state, version: remoteVersion, updatedAt: pulled.updatedAt ?? state.updatedAt, pending: false, lastSyncAt: now },
        "pulled",
        remote,
      );
    }
    if (remoteVersion < state.version) {
      // The online copy is older than this computer (for example it was reset).
      const pushed = await pushCloud(localDb, state.code, state.passphrase, state.version, true);
      if (pushed.offline) return { state: { ...state, lastError: "" }, action: "offline" };
      if (!pushed.ok) {
        const error = pushed.error ?? "The upload failed.";
        return { state: { ...state, lastError: error }, action: "error", error };
      }
      return finish(
        { ...state, version: pushed.version ?? remoteVersion + 1, updatedAt: pushed.updatedAt ?? now, pending: false, lastSyncAt: now },
        "pushed",
      );
    }
    return finish({ ...state, lastSyncAt: now }, "none");
  }

  // This computer has offline changes. Join them with a newer online copy first.
  const bothChanged = remoteVersion > state.version;
  const uploadDb = bothChanged ? mergeDBs(localDb, remote, { lastSyncAt: state.lastSyncAt }) : localDb;
  const pushed = await pushCloud(uploadDb, state.code, state.passphrase, remoteVersion, false);
  if (pushed.offline) return { state: { ...state, lastError: "" }, action: "offline" };
  if (!pushed.ok) {
    if (pushed.conflict) {
      // Another device saved while we were working. Keep all records with this
      // computer's changes as the newest and replace the online copy.
      const forced = await pushCloud(uploadDb, state.code, state.passphrase, Math.max(remoteVersion, pushed.version ?? 0), true);
      if (forced.offline) return { state: { ...state, lastError: "" }, action: "offline" };
      if (forced.ok) {
        return finish(
          { ...state, version: forced.version ?? remoteVersion + 1, updatedAt: forced.updatedAt ?? now, pending: false, lastSyncAt: now },
          bothChanged ? "merged" : "pushed",
          bothChanged ? uploadDb : undefined,
        );
      }
      const error = forced.error ?? "The upload failed.";
      return { state: { ...state, lastError: error }, action: "error", error };
    }
    const error = pushed.error ?? "The upload failed.";
    return { state: { ...state, lastError: error }, action: "error", error };
  }
  return finish(
    { ...state, version: pushed.version ?? remoteVersion + 1, updatedAt: pushed.updatedAt ?? now, pending: false, lastSyncAt: now },
    bothChanged ? "merged" : "pushed",
    bothChanged ? uploadDb : undefined,
  );
}
