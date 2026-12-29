import type { LessonSheet } from "./workAI";
import { apiUrl } from "./purchase";

/** One lesson plan sent to the headteacher for vetting and signature. */
export interface LessonShareData {
  schoolName: string;
  /** School name and phone line shown at the top of the sheet. */
  issuer: string;
  termNumber: number;
  level?: string;
  classId: string;
  subjectId: string;
  topic: string;
  classroom: string;
  subject: string;
  week: string;
  weekEnding: string;
  day: string;
  duration: string;
  strand: string;
  classSize: string;
  subStrand: string;
  /** "Learner" for basic classes, "Student" for SHS. */
  difficultyWord: string;
  /** Picture link for the Resources column, if any. */
  image?: string;
  imagePrompt?: string;
  sheet: LessonSheet;
  teacherName: string;
  /** User account id of the teacher who sent the plan. */
  sharedBy?: string;
  /** Teacher record ids that must get the plan: the class teacher and the subject teacher. */
  teacherIds?: string[];
  /** True when this share holds many lesson plans (for example Basic 7, 8 and 9 Computing). */
  bulk?: boolean;
  /** The lesson plans in this bulk share. */
  plans?: LessonShareData[];
  createdAt: string;
}

export interface LessonShareRecord {
  id: string;
  status: "pending" | "vetted";
  data: LessonShareData | null;
  signature: string;
  headName: string;
  headNote: string;
  vettedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** A dated copy of a signed lesson plan, kept as evidence. */
export interface LessonShareCopy {
  id: string;
  shareId: string;
  data: LessonShareData | null;
  signature: string;
  headName: string;
  headNote: string;
  vettedAt: string;
  savedAt: string;
}

const LESSON_SHARE_URL = apiUrl("lesson-share");

/** The last plan shared from this browser, used to open it again on the teacher page. */
const SHARE_KEY = "skulflow.lesson-share.v1";
/** Every plan shared from this browser, listed on the Lesson Vetting page. */
const SHARE_LIST_KEY = "skulflow.lesson-shares.v1";

export interface SavedLessonShare {
  id: string;
  data: LessonShareData;
}

function cleanSaved(value: unknown): SavedLessonShare | null {
  if (!value || typeof value !== "object") return null;
  const item = value as { id?: unknown; data?: unknown };
  const data = item.data as LessonShareData | undefined;
  if (typeof item.id !== "string" || !/^[a-f0-9]{24}$/i.test(item.id) || !data || typeof data !== "object" || !data.sheet) return null;
  return { id: item.id.toLowerCase(), data };
}

/** The last shared plan on this browser, if any. */
export function readSavedLessonShare(): SavedLessonShare | null {
  try {
    const raw = localStorage.getItem(SHARE_KEY);
    return raw ? cleanSaved(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** All lesson plans shared from this browser, newest first. */
export function readSavedShares(): SavedLessonShare[] {
  try {
    const raw = localStorage.getItem(SHARE_LIST_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed) ? parsed.map(cleanSaved).filter((x): x is SavedLessonShare => x !== null) : [];
    const single = readSavedLessonShare();
    if (single && !list.some((x) => x.id === single.id)) list.unshift(single);
    return list;
  } catch {
    const single = readSavedLessonShare();
    return single ? [single] : [];
  }
}

/** Save a shared plan, or replace the older copy with the same link. */
export function rememberLessonShare(id: string, data: LessonShareData): void {
  const entry: SavedLessonShare = { id, data };
  try {
    localStorage.setItem(SHARE_KEY, JSON.stringify(entry));
    const rest = readSavedShares().filter((x) => x.id !== id);
    localStorage.setItem(SHARE_LIST_KEY, JSON.stringify([entry, ...rest].slice(0, 40)));
  } catch {
    // The link still works on this page.
  }
}

/** Remove one plan from this browser's list. The link on the server stays. */
export function forgetLessonShare(id: string): void {
  try {
    const rest = readSavedShares().filter((x) => x.id !== id);
    localStorage.setItem(SHARE_LIST_KEY, JSON.stringify(rest));
    const single = readSavedLessonShare();
    if (single?.id === id) localStorage.removeItem(SHARE_KEY);
  } catch {
    // Nothing else to do.
  }
}

/** Find the 24-letter plan code inside a pasted link or code. */
export function shareIdFromText(text: string): string {
  const value = text.trim();
  if (!value) return "";
  const fromLink = /[?&]id=([a-f0-9]{24})/i.exec(value);
  if (fromLink) return fromLink[1].toLowerCase();
  const plain = /^([a-f0-9]{24})$/i.exec(value);
  return plain ? plain[1].toLowerCase() : "";
}

/** The public link that opens the lesson plan for the headteacher. */
export function lessonVetUrl(id: string): string {
  const desktop = Boolean((window as unknown as { shacomputecDesktop?: unknown }).shacomputecDesktop);
  const configured = (import.meta.env.VITE_LICENSE_API_URL as string | undefined)?.trim() || "";
  let origin = window.location.origin;
  if (desktop && /^https?:\/\//i.test(configured)) {
    try {
      origin = new URL(configured).origin;
    } catch {
      origin = window.location.origin;
    }
  }
  return `${origin}/vet?id=${encodeURIComponent(id)}`;
}

/** Save a new plan link, or update the plan behind an existing link. */
export async function saveLessonShare(
  id: string | null,
  data: LessonShareData
): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    const response = await fetch(LESSON_SHARE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save", id: id ?? "", data }),
    });
    const reply = (await response.json().catch(() => null)) as { ok?: boolean; id?: string; error?: string } | null;
    if (!response.ok || !reply?.ok || !reply.id) {
      return { ok: false, error: reply?.error || `The server did not answer (${response.status}).` };
    }
    return { ok: true, id: reply.id };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check the internet connection and try again." };
  }
}

/** Load one shared lesson plan and its vetting status. */
export async function getLessonShare(id: string): Promise<{ ok: boolean; share?: LessonShareRecord; error?: string }> {
  try {
    const response = await fetch(`${LESSON_SHARE_URL}?id=${encodeURIComponent(id)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const reply = (await response.json().catch(() => null)) as
      | { ok?: boolean; share?: LessonShareRecord; error?: string }
      | null;
    if (!response.ok || !reply?.ok || !reply.share) {
      return { ok: false, error: reply?.error || `The server did not answer (${response.status}).` };
    }
    return { ok: true, share: reply.share };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check the internet connection and try again." };
  }
}

/** The plans sent back for one teacher (class teacher or subject teacher of the class and subject). */
export async function listLessonShares(
  teacherId: string
): Promise<{ ok: boolean; shares?: LessonShareRecord[]; error?: string }> {
  try {
    const response = await fetch(`${LESSON_SHARE_URL}?teacher=${encodeURIComponent(teacherId)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const reply = (await response.json().catch(() => null)) as
      | { ok?: boolean; shares?: LessonShareRecord[]; error?: string }
      | null;
    if (!response.ok || !reply?.ok || !Array.isArray(reply.shares)) {
      return { ok: false, error: reply?.error || `The server did not answer (${response.status}).` };
    }
    return { ok: true, shares: reply.shares };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check the internet connection and try again." };
  }
}

async function fetchLessonCopies(query: string): Promise<{ ok: boolean; copies?: LessonShareCopy[]; error?: string }> {
  try {
    const response = await fetch(`${LESSON_SHARE_URL}?${query}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    const reply = (await response.json().catch(() => null)) as
      | { ok?: boolean; copies?: LessonShareCopy[]; error?: string }
      | null;
    if (!response.ok || !reply?.ok || !Array.isArray(reply.copies)) {
      return { ok: false, error: reply?.error || `The server did not answer (${response.status}).` };
    }
    return { ok: true, copies: reply.copies };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check the internet connection and try again." };
  }
}

/** Saved signed copies of the plans for one teacher, newest first. */
export async function listLessonCopies(teacherId: string): Promise<{ ok: boolean; copies?: LessonShareCopy[]; error?: string }> {
  return fetchLessonCopies(`copies=${encodeURIComponent(teacherId)}`);
}

/** Saved signed copies of one lesson plan link, newest first. */
export async function listShareCopies(shareId: string): Promise<{ ok: boolean; copies?: LessonShareCopy[]; error?: string }> {
  return fetchLessonCopies(`share=${encodeURIComponent(shareId)}`);
}

/** The headteacher vets the plan and sends the signature back to the teacher. */
export async function vetLessonShare(
  id: string,
  input: { headName: string; headNote: string; signature: string }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(LESSON_SHARE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "vet", id, ...input }),
    });
    const reply = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!response.ok || !reply?.ok) {
      return { ok: false, error: reply?.error || `The server did not answer (${response.status}).` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Cannot reach the server. Check the internet connection and try again." };
  }
}

/** Shrink a signature picture so the link stays small. Saves it as a PNG data URL. */
export async function readSignatureFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that picture."));
    reader.readAsDataURL(file);
  });
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
  if (!bitmap.width || !bitmap.height) throw new Error("That picture is empty.");
  const maxW = 480;
  const maxH = 220;
  const scale = Math.min(1, maxW / bitmap.width, maxH / bitmap.height);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare the signature.");
  ctx.drawImage(bitmap, 0, 0, width, height);
  if (typeof bitmap.close === "function") bitmap.close();
  return canvas.toDataURL("image/png");
}
