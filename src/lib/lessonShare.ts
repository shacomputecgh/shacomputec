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

const LESSON_SHARE_URL = apiUrl("lesson-share");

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
