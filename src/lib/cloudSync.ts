import type { DB, SyncMeta } from "./types";
import { PAST_QUESTIONS } from "./pastQuestions";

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

/** Each pupil photograph has its own small locked file online, so it never fills the main school file. */
async function photoSpaceId(code: string, studentId: string, hash: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`SHACOMPUTEC-SYNC-PHOTO:${code.trim().toLowerCase()}:${studentId}:${hash}`));
  return bytesToHex(new Uint8Array(digest)).slice(0, 32);
}

async function photoPackSalt(code: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`SHACOMPUTEC-SYNC-PHOTO-SALT:${code.trim().toLowerCase()}`));
  return new Uint8Array(digest).slice(0, 16);
}

const photoHashCache = new Map<string, string>();

async function photoHash(photo: string): Promise<string> {
  const cached = photoHashCache.get(photo);
  if (cached) return cached;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(photo));
  const hash = bytesToHex(new Uint8Array(digest)).slice(0, 20);
  if (photoHashCache.size > 1500) photoHashCache.clear();
  photoHashCache.set(photo, hash);
  return hash;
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

async function encryptDB(db: DB, passphrase: string, photos?: Record<string, string>): Promise<string> {
  const text = JSON.stringify(db);
  const compressed = await gzip(text);
  const body = compressed ?? new TextEncoder().encode(text);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, "encrypt");
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as unknown as BufferSource }, key, body as unknown as BufferSource));
  const envelope: { v: number; gz: number; salt: string; iv: string; data: string; photos?: Record<string, string> } = {
    v: 1,
    gz: compressed ? 1 : 0,
    salt: bytesToB64(salt),
    iv: bytesToB64(iv),
    data: bytesToB64(sealed),
  };
  if (photos && Object.keys(photos).length) envelope.photos = photos;
  return JSON.stringify(envelope);
}

interface DecryptedCloud {
  db: DB;
  photos?: Record<string, string>;
}

async function decryptDB(blob: string, passphrase: string): Promise<DecryptedCloud> {
  let envelope: { v?: unknown; gz?: unknown; salt?: unknown; iv?: unknown; data?: unknown; photos?: unknown };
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
    return { db: parsed, photos: readPhotoManifest(envelope.photos) };
  } catch {
    throw new Error("The online save does not have school records. Upload again from the school computer.");
  }
}

function readPhotoManifest(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [id, hash] of Object.entries(value as Record<string, unknown>)) {
    if (typeof hash === "string" && /^[a-f0-9]{20}$/.test(hash)) out[id] = hash;
  }
  return Object.keys(out).length ? out : undefined;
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

/* ---------------- Keeping the online school file small ---------------- */

/** Limit on one locked online file. The server refuses anything larger. */
export const CLOUD_SAVE_LIMIT = 2_500_000;
const PHOTO_FETCH_PARALLEL = 6;

/** Built-in standard questions that carry pictures. The app keeps these pictures. */
const BUILT_IN_FIGURES = new Map<string, string[]>();
for (const q of PAST_QUESTIONS) {
  if (Array.isArray(q.diagrams) && q.diagrams.length) BUILT_IN_FIGURES.set(q.id, q.diagrams);
}

/** Remove the built-in standard question pictures from a copy for the online file. */
export function stripBuiltInFigures(db: DB): DB {
  if (!Array.isArray(db.questions) || !BUILT_IN_FIGURES.size) return db;
  let changed = false;
  const questions = db.questions.map((q) => {
    if (!q || !BUILT_IN_FIGURES.has(q.id) || !q.diagrams) return q;
    changed = true;
    const copy = { ...q };
    delete copy.diagrams;
    return copy;
  });
  return changed ? { ...db, questions } : db;
}

/** Put the built-in standard question pictures back after a download. */
export function restoreBuiltInFigures(db: DB): DB {
  if (!Array.isArray(db.questions) || !BUILT_IN_FIGURES.size) return db;
  let changed = false;
  const questions = db.questions.map((q) => {
    const figures = q ? BUILT_IN_FIGURES.get(q.id) : undefined;
    if (!figures || (Array.isArray(q.diagrams) && q.diagrams.length)) return q;
    changed = true;
    return { ...q, diagrams: [...figures] };
  });
  return changed ? { ...db, questions } : db;
}

/** A copy for the online file without pupil photographs. They travel as small locked files. */
export function withoutPupilPhotos(db: DB): DB {
  if (!Array.isArray(db.students)) return db;
  let changed = false;
  const students = db.students.map((s) => {
    if (!s || !s.photo) return s;
    changed = true;
    const copy = { ...s };
    delete copy.photo;
    return copy;
  });
  return changed ? { ...db, students } : db;
}

interface PhotoEntry {
  id: string;
  photo: string;
  hash: string;
}

interface CloudPayload {
  payload: DB;
  photos: PhotoEntry[];
  manifest: Record<string, string>;
}

async function buildCloudPayload(db: DB): Promise<CloudPayload> {
  const photos: PhotoEntry[] = [];
  const manifest: Record<string, string> = {};
  for (const s of Array.isArray(db.students) ? db.students : []) {
    if (!s || !s.photo) continue;
    const hash = await photoHash(s.photo);
    photos.push({ id: s.id, photo: s.photo, hash });
    manifest[s.id] = hash;
  }
  return { payload: stripBuiltInFigures(withoutPupilPhotos(db)), photos, manifest };
}

function withResolvedPhotos(db: DB, photos: Map<string, string>): DB {
  if (!Array.isArray(db.students) || !photos.size) return db;
  let changed = false;
  const students = db.students.map((s) => {
    if (!s) return s;
    const photo = photos.get(s.id);
    if (!photo || s.photo === photo) return s;
    changed = true;
    return { ...s, photo };
  });
  return changed ? { ...db, students } : db;
}

async function encryptPhoto(photo: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as unknown as BufferSource }, key, new TextEncoder().encode(photo)));
  return JSON.stringify({ v: 1, iv: bytesToB64(iv), data: bytesToB64(sealed) });
}

async function decryptPhoto(blob: string, key: CryptoKey): Promise<string> {
  let envelope: { v?: unknown; iv?: unknown; data?: unknown };
  try {
    envelope = JSON.parse(blob) as typeof envelope;
  } catch {
    throw new Error("A pupil photograph online is damaged. Upload again from the school computer.");
  }
  if (!envelope || envelope.v !== 1 || typeof envelope.iv !== "string" || typeof envelope.data !== "string") {
    throw new Error("A pupil photograph online is damaged. Upload again from the school computer.");
  }
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(envelope.iv) as unknown as BufferSource },
      key,
      b64ToBytes(envelope.data) as unknown as BufferSource,
    );
    return new TextDecoder().decode(new Uint8Array(plain));
  } catch {
    throw new Error("The passphrase is not correct for the pupil photographs in this sync code.");
  }
}

/** Locked pupil photographs this device already sent online, by sync code and pupil id. */
const UPLOADED_PHOTOS_KEY = "sunrise.sync.photos-uploaded.v1";

function readUploadedStore(): Record<string, Record<string, string>> {
  try {
    if (typeof localStorage === "undefined") return {};
    const parsed = JSON.parse(localStorage.getItem(UPLOADED_PHOTOS_KEY) ?? "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, Record<string, string>> = {};
    for (const [code, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!list || typeof list !== "object" || Array.isArray(list)) continue;
      const clean: Record<string, string> = {};
      for (const [id, hash] of Object.entries(list as Record<string, unknown>)) {
        if (typeof hash === "string" && /^[a-f0-9]{20}$/.test(hash)) clean[id] = hash;
      }
      out[code] = clean;
    }
    return out;
  } catch {
    return {};
  }
}

function uploadedFor(code: string): Record<string, string> {
  return { ...(readUploadedStore()[code.trim().toLowerCase()] ?? {}) };
}

function rememberUploadedFor(code: string, photos: Record<string, string>): void {
  try {
    if (typeof localStorage === "undefined") return;
    const all = readUploadedStore();
    all[code.trim().toLowerCase()] = photos;
    localStorage.setItem(UPLOADED_PHOTOS_KEY, JSON.stringify(all));
  } catch {
    // Not saving this list only means the next upload checks the photos again.
  }
}

export interface CloudPictureUse {
  label: string;
  count: number;
  bytes: number;
}

/** Pictures that are still inside the main online school file, largest first. */
export function mainFilePictures(db: DB): CloudPictureUse[] {
  const groups: CloudPictureUse[] = [];
  const add = (label: string, values: unknown[]) => {
    let count = 0;
    let bytes = 0;
    for (const value of values) {
      if (typeof value === "string" && value.startsWith("data:")) {
        count += 1;
        bytes += value.length;
      }
    }
    if (count) groups.push({ label, count, bytes });
  };
  const gallery: unknown[] = [];
  if (db.website) {
    gallery.push(db.website.heroImage);
    for (const photo of db.website.gallery ?? []) gallery.push(photo?.src);
  }
  add("Website gallery photos", gallery);
  const ownPictures: unknown[] = [];
  for (const q of Array.isArray(db.questions) ? db.questions : []) {
    if (!q || BUILT_IN_FIGURES.has(q.id) || !Array.isArray(q.diagrams)) continue;
    for (const diagram of q.diagrams) ownPictures.push(diagram);
  }
  add("Pictures in your own questions", ownPictures);
  add("School logo and watermark", [db.school?.logo, db.school?.watermark?.image]);
  const signatures: unknown[] = [];
  for (const user of db.users ?? []) signatures.push(user?.signature);
  for (const teacher of db.teachers ?? []) signatures.push(teacher?.signature);
  add("Staff signatures", signatures);
  return groups.sort((a, b) => b.bytes - a.bytes);
}

async function lockedSize(payload: DB, manifest: Record<string, string>): Promise<number> {
  const text = JSON.stringify(payload);
  const compressed = await gzip(text);
  const bodyBytes = compressed ? compressed.byteLength + 16 : new TextEncoder().encode(text).byteLength + 16;
  const dataChars = Math.ceil(bodyBytes / 3) * 4;
  const template = JSON.stringify({ v: 1, gz: compressed ? 1 : 0, salt: "x".repeat(24), iv: "x".repeat(16), data: "" });
  let size = template.length - 2 + dataChars;
  if (Object.keys(manifest).length) size += `,"photos":${JSON.stringify(manifest)}`.length;
  return size;
}

export interface CloudFileSize {
  /** Locked size of the main online school file, in text characters. */
  blobSize: number;
  limit: number;
  free: number;
  fits: boolean;
  /** Pictures that still count toward the online file size. */
  pictures: CloudPictureUse[];
  /** Pupil photographs kept in the records, synced separately. */
  pupilPhotos: { count: number; bytes: number };
}

export function formatCloudSize(chars: number): string {
  return `${(chars / 1_000_000).toFixed(2)} MB`;
}

/** Measure what the next upload will send, before anyone clicks upload. */
export async function measureCloudFile(db: DB): Promise<CloudFileSize> {
  const { payload, photos, manifest } = await buildCloudPayload(db);
  const blobSize = await lockedSize(payload, manifest);
  let bytes = 0;
  for (const photo of photos) bytes += photo.photo.length;
  return {
    blobSize,
    limit: CLOUD_SAVE_LIMIT,
    free: Math.max(0, CLOUD_SAVE_LIMIT - blobSize),
    fits: blobSize <= CLOUD_SAVE_LIMIT,
    pictures: mainFilePictures(db),
    pupilPhotos: { count: photos.length, bytes },
  };
}

function tooLargeError(db: DB, size: number): string {
  const top = mainFilePictures(db)
    .slice(0, 2)
    .map((p) => `${p.label.toLowerCase()} (${formatCloudSize(p.bytes)})`);
  const hint = top.length ? ` Largest pictures: ${top.join(", ")}. Remove or shrink them and try again.` : " Remove some large pictures and try again.";
  return `The records are too large to upload (${formatCloudSize(size)} of ${formatCloudSize(CLOUD_SAVE_LIMIT)}).${hint} Pupil photos do not count here.`;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (true) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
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
    const { payload, photos, manifest } = await buildCloudPayload(db);
    const blob = await encryptDB(payload, passphrase, manifest);
    if (blob.length > CLOUD_SAVE_LIMIT) {
      return { ok: false, error: tooLargeError(db, blob.length) };
    }
    // Pupil photos travel as separate small locked files. They stay in the school
    // records for report sheets and ID cards, but do not fill the main online file.
    const uploaded = uploadedFor(code);
    let uploadedChanged = false;
    let photoKey: CryptoKey | null = null;
    for (const photo of photos) {
      if (uploaded[photo.id] === photo.hash) continue;
      if (!photoKey) photoKey = await deriveKey(passphrase, await photoPackSalt(code), "encrypt");
      const photoBlob = await encryptPhoto(photo.photo, photoKey);
      if (photoBlob.length > CLOUD_SAVE_LIMIT) {
        return { ok: false, error: "A pupil photograph is too large to upload. Choose a smaller picture and try again." };
      }
      const space = await photoSpaceId(code, photo.id, photo.hash);
      let response: Response;
      try {
        response = await fetchTimed(SAVE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ space, blob: photoBlob, baseVersion: 0, force: false }),
        });
      } catch (error) {
        return { ok: false, offline: true, error: networkProblem(error) };
      }
      const photoData = (await response.json().catch(() => null)) as (CloudPushResult & { ok?: boolean }) | null;
      if (!photoData) return { ok: false, error: "The online save server did not answer. Check your internet connection and try again." };
      // A photo with the same content was already uploaded from another computer.
      const alreadyThere = response.status === 409 && Boolean(photoData.conflict);
      if (!alreadyThere && (!response.ok || !photoData.ok)) {
        return { ok: false, error: photoData.error || `A pupil photograph could not be uploaded (status ${response.status}).` };
      }
      uploaded[photo.id] = photo.hash;
      uploadedChanged = true;
    }
    if (uploadedChanged) {
      const nextUploaded: Record<string, string> = {};
      for (const photo of photos) nextUploaded[photo.id] = photo.hash;
      rememberUploadedFor(code, nextUploaded);
    }
    const space = await spaceId(code);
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

export async function pullCloud(code: string, passphrase: string, localDb?: DB): Promise<CloudPullResult> {
  const problem = checkSyncInputs(code, passphrase);
  if (problem) return { ok: false, error: problem };
  if (!crypto?.subtle) return { ok: false, error: "This app cannot decrypt the save on this device." };

  let blobText = "";
  let version: number | undefined;
  let updatedAt: string | undefined;
  try {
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
    blobText = data.blob;
    version = data.version;
    updatedAt = data.updatedAt;
  } catch (error) {
    return { ok: false, offline: true, error: networkProblem(error) };
  }

  let decrypted: DecryptedCloud;
  try {
    decrypted = await decryptDB(blobText, passphrase);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "The online save could not be opened." };
  }

  let db = restoreBuiltInFigures(decrypted.db);
  const manifest = decrypted.photos;
  if (manifest && Object.keys(manifest).length) {
    // Use the photographs already on this computer when they match the online copy.
    const localPhotos = new Map<string, string>();
    for (const s of localDb && Array.isArray(localDb.students) ? localDb.students : []) {
      if (s?.photo) localPhotos.set(s.id, s.photo);
    }
    const resolved = new Map<string, string>();
    const wanted: { id: string; hash: string }[] = [];
    for (const [id, hash] of Object.entries(manifest)) {
      const localPhoto = localPhotos.get(id);
      if (localPhoto && (await photoHash(localPhoto)) === hash) resolved.set(id, localPhoto);
      else wanted.push({ id, hash });
    }
    if (wanted.length) {
      const photoKey = await deriveKey(passphrase, await photoPackSalt(code), "decrypt");
      type Got = { ok: true; id: string; photo: string } | { ok: false; offline?: boolean; error: string };
      const fetched = await mapLimit(wanted, PHOTO_FETCH_PARALLEL, async (item): Promise<Got> => {
        try {
          const space = await photoSpaceId(code, item.id, item.hash);
          const response = await fetchTimed(`${LOAD_URL}?space=${encodeURIComponent(space)}`, {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
          });
          const part = (await response.json().catch(() => null)) as { ok?: boolean; blob?: string; error?: string } | null;
          if (!part) return { ok: false, error: "The online save server did not answer. Check your internet connection and try again." };
          if (!response.ok || !part.ok || typeof part.blob !== "string") {
            return { ok: false, error: part.error || `A pupil photograph could not be downloaded (status ${response.status}).` };
          }
          const photo = await decryptPhoto(part.blob, photoKey);
          if (!photo.startsWith("data:image/") || (await photoHash(photo)) !== item.hash) {
            return { ok: false, error: "A pupil photograph online is damaged. Upload again from the school computer." };
          }
          return { ok: true, id: item.id, photo };
        } catch (error) {
          if (error instanceof Error && (error.name === "AbortError" || error instanceof TypeError)) {
            return { ok: false, offline: true, error: networkProblem(error) };
          }
          return { ok: false, error: error instanceof Error ? error.message : "A pupil photograph could not be downloaded." };
        }
      });
      for (const got of fetched) {
        if (!got.ok) return got.offline ? { ok: false, offline: true, error: got.error } : { ok: false, error: got.error };
        resolved.set(got.id, got.photo);
      }
    }
    db = withResolvedPhotos(db, resolved);
    // These locked photo files are now online, so the next upload can skip them.
    const known = uploadedFor(code);
    let added = false;
    for (const [id, hash] of Object.entries(manifest)) {
      if (known[id] !== hash) {
        known[id] = hash;
        added = true;
      }
    }
    if (added) rememberUploadedFor(code, known);
  }
  rememberSyncCode(code.trim());
  return { ok: true, db, version, updatedAt };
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

  const pulled = await pullCloud(state.code, state.passphrase, localDb);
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
