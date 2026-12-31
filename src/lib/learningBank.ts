import { extractDocxSource } from "./docxText";
import { extractPdfSource } from "./pdfText";
import type { AptitudeCategory, AptitudeQuestion } from "./aptitudeQuestions";
import { APTITUDE_CATEGORIES } from "./aptitudeQuestions";

/** Saved developer question and scheme uploads stay in this browser. */

const APT_KEY = "shacomputec.aptitude.custom.v1";
const SAMPLE_KEY = "shacomputec.learning.samples.v1";
const SCHEME_KEY = "shacomputec.schemes.saved.v1";

export interface LearningSample {
  id: string;
  kind: "aptitude" | "scheme";
  name: string;
  uploadedAt: string;
  text: string;
  words: number;
}

export interface SchemeRow {
  week: number;
  strand: string;
  subStrand: string;
  contentStandard: string;
  indicator: string;
  resources: string;
  assessment: string;
}

export interface SavedScheme {
  id: string;
  title: string;
  className: string;
  subjectName: string;
  term: number;
  academicYear: string;
  rows: SchemeRow[];
  updatedAt: string;
}

function readList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as T[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeList<T>(key: string, list: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // The browser storage may be full. The page shows a message from the caller.
  }
}

export function loadCustomAptitude(): AptitudeQuestion[] {
  return readList<AptitudeQuestion>(APT_KEY).filter(
    (q) => q && typeof q.q === "string" && Array.isArray(q.options) && q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length
  );
}

export function saveCustomAptitude(list: AptitudeQuestion[]): void {
  writeList(APT_KEY, list);
}

export function loadSamples(kind?: "aptitude" | "scheme"): LearningSample[] {
  const all = readList<LearningSample>(SAMPLE_KEY);
  return kind ? all.filter((item) => item.kind === kind) : all;
}

export function saveSamples(list: LearningSample[]): void {
  writeList(SAMPLE_KEY, list);
}

export function loadSavedSchemes(): SavedScheme[] {
  return readList<SavedScheme>(SCHEME_KEY);
}

export function saveSavedSchemes(list: SavedScheme[]): void {
  writeList(SCHEME_KEY, list);
}

/** Read the text of a PDF, Word .docx or plain text file. */
export async function extractFileText(file: File): Promise<{ text: string; images: string[]; pages: number }> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt") || file.type === "text/plain") {
    return { text: await file.text(), images: [], pages: 1 };
  }
  const buffer = await file.arrayBuffer();
  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const pdf = await extractPdfSource(buffer, { renderPages: false });
    return { text: pdf.text, images: [], pages: pdf.pages };
  }
  if (name.endsWith(".docx")) {
    const docx = await extractDocxSource(buffer);
    return { text: docx.text, images: docx.images, pages: 1 };
  }
  if (name.endsWith(".doc")) {
    throw new Error("Old Word .doc files cannot be read here. Open the file in Word and save it as .docx, then upload it.");
  }
  throw new Error("Upload a PDF, Word .docx or plain text file.");
}

/** Read numbered multiple-choice questions from the text of a sample paper. */
export function parseAptitudeText(text: string, category: AptitudeCategory = "Professional Practice"): AptitudeQuestion[] {
  const out: AptitudeQuestion[] = [];
  const clean = text.replace(/\r/g, "").replace(/\u00a0/g, " ");
  // A question starts with a number such as "1." or "12)".
  const chunks = clean.split(/\n(?=\s*\d{1,3}\s*[.)]\s+)/);
  for (const chunk of chunks) {
    const lines = chunk
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) continue;
    const first = lines[0].replace(/^\s*\d{1,3}\s*[.)]\s*/, "").trim();
    // Collect the question text until the first option line.
    let prompt = "";
    let optionStart = -1;
    const optionLines: string[] = [];
    const inlineOptions = (line: string) => /(^|\s)\(?[Aa][.)]\s+/.test(line) && /(^|\s)\(?[Bb][.)]\s+/.test(line);
    for (let i = 0; i < lines.length; i += 1) {
      const line = i === 0 ? first : lines[i];
      if (inlineOptions(line)) {
        prompt = prompt ? `${prompt} ${line.split(/(?=\s\(?[Aa][.)]\s+)/)[0].trim()}` : line.split(/(?=\s\(?[Aa][.)]\s+)/)[0].trim();
        optionStart = i;
        optionLines.push(line);
        break;
      }
      if (/^\(?[Aa][.)]\s+/.test(line)) {
        optionStart = i;
        optionLines.push(...lines.slice(i));
        break;
      }
      prompt = prompt ? `${prompt} ${line}` : line;
    }
    if (!prompt || optionStart < 0) continue;
    const joined = optionLines.join(" ");
    const parts = joined.split(/(?=(?:^|\s)\(?[A-Da-d][.)]\s+)/).map((part) => part.trim()).filter(Boolean);
    const options: string[] = [];
    for (const part of parts) {
      const match = /^\(?([A-Da-d])[.)]\s+(.+)$/.exec(part);
      if (match) options.push(match[2].trim());
    }
    if (options.length < 2) continue;
    const answerMatch = /(?:answer|ans|correct answer)\s*[:\-]?\s*\(?([A-Da-d])\)?/i.exec(chunk);
    let answer = answerMatch ? "ABCD".indexOf(answerMatch[1].toUpperCase()) : -1;
    if (answer < 0 || answer >= options.length) answer = 0;
    const explanationMatch = /(?:explanation|reason)\s*[:\-]\s*(.+)/i.exec(chunk);
    out.push({
      id: `apt-up-${Date.now()}-${out.length}`,
      category: APTITUDE_CATEGORIES.includes(category) ? category : "Professional Practice",
      q: prompt.slice(0, 500),
      options: options.slice(0, 4).map((option) => option.slice(0, 200)),
      answer: Math.min(answer, Math.min(options.length, 4) - 1),
      ...(explanationMatch ? { explanation: explanationMatch[1].trim().slice(0, 300) } : {}),
    });
  }
  return out;
}

/** Make a short row list from the text of a sample scheme of work. */
export function parseSchemeText(text: string): SchemeRow[] {
  const rows: SchemeRow[] = [];
  const lines = text.split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  for (const line of lines) {
    const match = /^(?:week\s*)?(\d{1,2})\b[\s.:|\-]+(.+)$/i.exec(line);
    if (!match) continue;
    const week = Number(match[1]);
    if (week < 1 || week > 16) continue;
    // Tables often separate cells with tabs or several spaces. After collapsing, try "|" first.
    const raw = line.split(/\s{2,}|\t|\|/).map((part) => part.trim()).filter(Boolean);
    if (raw.length >= 5) {
      rows.push({
        week,
        strand: raw[1] ?? "",
        subStrand: raw[2] ?? "",
        contentStandard: raw[3] ?? "",
        indicator: raw[4] ?? "",
        resources: raw[5] ?? "",
        assessment: raw[6] ?? "",
      });
    } else {
      rows.push({ week, strand: match[2].slice(0, 120), subStrand: "", contentStandard: "", indicator: "", resources: "", assessment: "" });
    }
  }
  // Keep one row per week number, in order.
  const unique = new Map<number, SchemeRow>();
  for (const row of rows) if (!unique.has(row.week)) unique.set(row.week, row);
  return [...unique.values()].sort((a, b) => a.week - b.week).slice(0, 16);
}
