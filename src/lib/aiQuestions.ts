import { askLiveAIJson, getServerAIInfo, hasLiveAI, loadAIConfig } from "./shacomputec";
import type { AIConfig } from "./shacomputec";
import type { ParsedPastQuestion } from "./pastQuestionUpload";
import type { PaperQuestion } from "./examPaper";
import { splitQuestionText } from "./examPaper";
import type { QuestionType } from "./types";
import { boxOverlap } from "./pageDiagrams";
import type { DiagramBox, DiagramPiece } from "./pageDiagrams";

export type { DiagramBox };

export interface GeneratedQuestion extends ParsedPastQuestion {
  diagrams?: string[];
  /** Box the AI gave for the drawing in diagrams[0]. Removed after the crop. */
  diagramBox?: DiagramBox;
}

export interface GenerateResult {
  questions: GeneratedQuestion[];
  errors: string[];
  notes: string[];
}

export interface FileSourceInput {
  text: string;
  /** PDF pages, in page order. The image is a JPEG data URL of the page. */
  pages?: { page: number; text: string; image: string; diagrams?: DiagramPiece[] }[];
  /** Pictures from a Word file, in reading order, as image data URLs. */
  images?: string[];
}

export interface FileQuestionSettings {
  exam: "BECE" | "WASSCE" | "Mock";
  subjectId: string;
  subjectName: string;
  level: "KG" | "Primary" | "Basic" | "SHS";
  year?: string;
  topic?: string;
  writtenMarks?: number;
}

interface MapSettings {
  exam: "BECE" | "WASSCE" | "Mock";
  subjectId: string;
  level: "KG" | "Primary" | "Basic" | "SHS";
  year?: string;
  topic?: string;
  writtenMarks?: number;
}

const LETTERS = ["A", "B", "C", "D"];

/** Read the box the AI gave around one drawing, in percent of the picture. */
function readDiagramBox(item: Record<string, unknown>): DiagramBox | null {
  const raw = item.diagramBox ?? item.diagram_box ?? item.diagramCrop ?? item.diagram_crop ?? item.box ?? item.bbox;
  if (!raw) return null;
  let nums: number[] = [];
  if (Array.isArray(raw)) {
    nums = raw.map((value) => Number(value));
  } else if (typeof raw === "object") {
    const r = raw as Record<string, unknown>;
    const left = Number(r.left ?? r.x ?? r.x1);
    const top = Number(r.top ?? r.y ?? r.y1);
    if (r.width !== undefined || r.w !== undefined) {
      nums = [left, top, Number(r.width ?? r.w), Number(r.height ?? r.h)];
    } else {
      nums = [left, top, Number(r.right ?? r.x2) - left, Number(r.bottom ?? r.y2) - top];
    }
  }
  if (nums.length < 4 || nums.slice(0, 4).some((n) => !Number.isFinite(n))) return null;
  // Some replies use 0..1000 instead of 0..100.
  const biggest = Math.max(...nums.slice(0, 4));
  const scale = biggest > 100 ? 10 : 1;
  let [left, top, width, height] = nums.slice(0, 4).map((n) => n / scale);
  left = Math.min(100, Math.max(0, left));
  top = Math.min(100, Math.max(0, top));
  width = Math.min(100 - left, width);
  height = Math.min(100 - top, height);
  if (width <= 0 || height <= 0) return null;
  // Too small to be a drawing, or almost the whole page: keep the full picture then.
  if (width < 3 || height < 3 || width * height > 85) return null;
  return { left, top, width, height };
}

/** Load a picture from a data URL. */
function loadPicture(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Cut only the drawing out of a page picture, so the question shows the diagram alone. */
async function cropDiagram(src: string, box: DiagramBox): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const img = await loadPicture(src);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;
  const pad = 1.5;
  const left = Math.max(0, box.left - pad);
  const top = Math.max(0, box.top - pad);
  const right = Math.min(100, box.left + box.width + pad);
  const bottom = Math.min(100, box.top + box.height + pad);
  const sx = Math.floor((left / 100) * img.naturalWidth);
  const sy = Math.floor((top / 100) * img.naturalHeight);
  const sw = Math.max(1, Math.min(img.naturalWidth - sx, Math.ceil(((right - left) / 100) * img.naturalWidth)));
  const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.ceil(((bottom - top) / 100) * img.naturalHeight)));
  if (sw < img.naturalWidth * 0.04 || sh < img.naturalHeight * 0.04) return null;
  const scale = Math.min(1, 1000 / sw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.86);
}

/** Replace each page picture with the cropped drawing, then drop the box data. */
async function applyDiagramCrops(questions: GeneratedQuestion[]): Promise<void> {
  for (const q of questions) {
    const box = q.diagramBox;
    delete q.diagramBox;
    if (!box || !q.diagrams?.length) continue;
    const cropped = await cropDiagram(q.diagrams[0], box);
    if (cropped) q.diagrams = [cropped, ...q.diagrams.slice(1)];
  }
}

/** A question text that points to a figure, graph, table or picture. */
const DIAGRAM_CUE =
  /\b(diagram|figure|fig\.|graph|chart|table|map|picture|image|photo|illustration|shown|below|above|drawn|sketch|curve|triangle|circle|rectangle|angle)\b/i;

function parseJsonObject(reply: string): Record<string, unknown> | null {
  try {
    const raw = reply.replace(/```(?:json)?/gi, "").trim();
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function normaliseType(value: unknown): QuestionType {
  const key = String(value ?? "").toLowerCase().replace(/[\s_-]/g, "");
  if (key.includes("practical") || key.includes("experiment") || key.includes("project")) return "Practical";
  if (key.includes("essay") || key.includes("long")) return "Essay";
  if (key.includes("short") || key.includes("theory") || key.includes("structured")) return "Short answer";
  if (key.includes("objective") || key.includes("mcq") || key.includes("multiple")) return "Objective";
  return "Short answer";
}

function readLevel(value: string): "KG" | "Primary" | "Basic" | "SHS" {
  return value === "KG" || value === "Primary" || value === "SHS" ? value : "Basic";
}

function mapAIQuestions(
  items: unknown[],
  settings: MapSettings,
  images: string[],
  pageDiagrams: DiagramPiece[][] = []
): GeneratedQuestion[] {
  const out: GeneratedQuestion[] = [];
  // How many questions have taken a drawing from each page, so the next one takes the next drawing.
  const used: Record<number, number> = {};
  for (const raw of items.slice(0, 120)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    const prompt = String(item.question ?? item.prompt ?? item.text ?? "").replace(/\s+/g, " ").trim();
    if (prompt.length < 3) continue;

    const rawOptions = Array.isArray(item.options)
      ? item.options
      : item.options && typeof item.options === "object"
        ? Object.values(item.options as Record<string, unknown>)
        : [];
    const options = rawOptions
      .map((option) => String(option ?? "").replace(/\s+/g, " ").trim())
      // Some models write "A) 3/6" or "B. 4 cm". Keep only the option text.
      .map((option) => option.replace(/^\(?[A-Da-d]\)?[.):-]\s*/, "").trim())
      .filter(Boolean)
      .slice(0, 4);
    let type: QuestionType = item.type ? normaliseType(item.type) : options.length >= 2 ? "Objective" : "Short answer";
    if (type === "Objective" && options.length < 2) type = "Short answer";

    let answer = String(item.answer ?? item.markingGuide ?? item.marking_guide ?? "").trim();
    let text = prompt;
    if (type === "Objective") {
      let index = -1;
      const exact = /^\(?([A-Da-d])\)?[.):]?$/.exec(answer);
      if (exact) {
        index = LETTERS.indexOf(exact[1].toUpperCase());
      } else {
        const withText = /^\(?([A-Da-d])\)?[.):]\s*(.+)$/.exec(answer);
        if (withText) {
          const at = LETTERS.indexOf(withText[1].toUpperCase());
          if (at >= 0 && options[at] && withText[2].trim().toLowerCase() === options[at].toLowerCase()) index = at;
        }
      }
      if (index < 0 || index >= options.length) {
        index = options.findIndex((option) => option.toLowerCase() === answer.toLowerCase());
      }
      if (index >= 0 && index < options.length) answer = `${LETTERS[index]}. ${options[index]}`;
      text = `${prompt}  ${options.map((option, i) => `${LETTERS[i]}. ${option}`).join("  ")}`;
    }

    const marksRaw = Number(item.marks ?? item.mark);
    const marks =
      Number.isFinite(marksRaw) && marksRaw > 0
        ? Math.min(100, marksRaw)
        : type === "Objective"
          ? 1
          : Math.min(100, Math.max(1, Number(settings.writtenMarks) || 5));
    const topic = String(item.topic ?? item.strand ?? "").trim() || settings.topic?.trim() || "General";

    const diagrams: string[] = [];
    const diagramRaw = item.diagram ?? item.diagramIndex ?? item.diagram_index ?? item.picture;
    const diagramNumber =
      typeof diagramRaw === "number" ? diagramRaw : typeof diagramRaw === "string" ? Number(diagramRaw) : NaN;
    let diagramBox: DiagramBox | null = null;
    if (Number.isFinite(diagramNumber) && diagramNumber >= 1 && diagramNumber <= images.length) {
      const pageIndex = Math.floor(diagramNumber) - 1;
      const pieces = pageDiagrams[pageIndex] ?? [];
      const box = readDiagramBox(item);
      if (pieces.length) {
        // The page has drawings cut out already. Use the one the AI named, or the next one in page order.
        let index = Math.min(used[pageIndex] ?? 0, pieces.length - 1);
        if (box && pieces.length > 1) {
          let best = -1;
          let bestScore = 0;
          pieces.forEach((piece, i) => {
            const score = boxOverlap(box, piece.box);
            if (score > bestScore) {
              bestScore = score;
              best = i;
            }
          });
          if (best >= 0 && bestScore >= 0.2) index = best;
        }
        diagrams.push(pieces[index].image);
        used[pageIndex] = index + 1;
      } else if (images[pageIndex]) {
        // No drawing was found on the page (for example a picture of a whole page). Keep the page.
        diagrams.push(images[pageIndex]);
        if (box) diagramBox = box;
      }
    }

    out.push({
      subjectId: settings.subjectId,
      level: settings.level,
      type,
      text,
      marks,
      exam: settings.exam,
      ...(settings.year?.trim() ? { year: settings.year.trim() } : {}),
      topic,
      ...(answer ? { answer } : {}),
      ...(diagrams.length ? { diagrams } : {}),
      ...(diagramBox ? { diagramBox } : {}),
    });
  }
  return out;
}

function filePrompt(settings: FileQuestionSettings, imageNote: string, text: string): string {
  return [
    "You are an experienced examination setter for Ghanaian schools. Read the file and write examinable questions from it for the school Question Bank.",
    `Exam: ${settings.exam}. Subject: ${settings.subjectName}. Level: ${settings.level}. Year: ${settings.year || "not given"}.`,
    imageNote,
    'Return ONE JSON object only, with no extra text: {"questions":[{"type":"Objective","topic":"...","question":"...","options":["...","...","...","..."],"answer":"A","marks":1,"diagram":1,"diagramBox":[10,30,40,20]}]}',
    "Rules:",
    "- Write one question for each question you can read in the file. Include practical questions and questions that use a diagram or table.",
    "- type must be Objective, Short answer, Essay or Practical.",
    "- For an Objective question, give exactly 4 options and the correct answer letter (A, B, C or D). Each objective question carries 1 mark.",
    "- For Short answer, Essay and Practical questions, put a clear marking guide in answer and give the marks.",
    "- topic is the topic or strand of the question, for example Fractions or Word Processing.",
    "- Set diagram to the number of the picture that holds a figure, diagram, graph, table, map or picture when the question mentions it or says 'below', 'above' or 'shown'. Otherwise leave out diagram.",
    "- When you set diagram, also set diagramBox to [left, top, width, height] in percent (0 to 100) of that picture. The box must cover only the drawing, graph, picture or table for this question. A page picture holds the whole page, so use the small area around the drawing only: no question text, no headings and no other question. Make the box a little wider than the drawing.",
    "- Write in simple English. Do not add page headers, page numbers or exam instructions as questions.",
    "- Use the facts in the file. You may write the answer or marking guide yourself.",
    "FILE TEXT:",
    text || "(No selectable text. Read the attached pictures.)",
  ].join("\n");
}

async function askForQuestions(
  config: AIConfig,
  prompt: string,
  images: string[],
  settings: FileQuestionSettings,
  hasText: boolean,
  pageDiagrams: DiagramPiece[][] = []
): Promise<{ questions?: GeneratedQuestion[]; error?: string }> {
  let usedImages = images;
  let textOnly = false;
  const fetchReply = async (): Promise<string> => {
    try {
      return await askLiveAIJson(config, prompt, textOnly ? [] : usedImages);
    } catch (err) {
      const message = err instanceof Error ? err.message : "The live AI did not answer.";
      if (!textOnly && images.length && hasText && /(400|415|422|image|vision|multimodal|not support|unsupported)/i.test(message)) {
        // The chosen model may not read pictures. Try again with the text only when the file has text.
        textOnly = true;
        usedImages = [];
        return askLiveAIJson(config, prompt);
      }
      throw new Error(message);
    }
  };
  let lastError = "The AI reply could not be read as a list of questions.";
  // Small free models sometimes wrap or cut the JSON. Try one more time.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let reply: string;
    try {
      reply = await fetchReply();
    } catch (err) {
      return { error: err instanceof Error ? err.message : lastError };
    }
    const data = parseJsonObject(reply);
    if (!data || !Array.isArray(data.questions)) {
      lastError = "The AI reply could not be read as a list of questions.";
      continue;
    }
    const questions = mapAIQuestions(data.questions, settings, usedImages, pageDiagrams);
    if (questions.length) {
      await applyDiagramCrops(questions);
      return { questions };
    }
    lastError = "The AI did not return any complete questions.";
  }
  return { error: lastError };
}

/**
 * Keep the page picture with a question that points to a figure, graph or
 * table when the model forgot to set "diagram". Each free page request holds
 * one page picture, so the picture belongs to that page.
 */
function keepPagePictures(
  questions: GeneratedQuestion[],
  images: string[],
  pageDiagrams: DiagramPiece[][] = []
): void {
  if (!images.length) return;
  // When the AI kept a picture for any question on this page, it read the page
  // and chose the pictures itself. Do not add the whole page to other questions.
  if (questions.some((q) => q.diagrams?.length)) return;
  const pieces = pageDiagrams[0] ?? [];
  let taken = 0;
  for (const q of questions) {
    if (q.diagrams?.length || !DIAGRAM_CUE.test(q.text)) continue;
    if (pieces.length) {
      const piece = pieces[Math.min(taken, pieces.length - 1)];
      q.diagrams = [piece.image];
      taken += 1;
    } else {
      q.diagrams = [images[0]];
    }
  }
}

/**
 * Ask the connected live AI to read a PDF or Word file and write examinable
 * questions from it. PDF pages are sent as pictures, so diagrams and scanned
 * pages are read too. A question that needs a diagram keeps the picture.
 */
export async function generateQuestionsFromFile(
  input: FileSourceInput,
  settings: FileQuestionSettings
): Promise<GenerateResult> {
  const config = loadAIConfig();
  if (!hasLiveAI(config)) {
    throw new Error(
      "Live AI is not available. Free AI gives every user 2 hours every day on each device with no key; after today's time, open Shacomputec AI and save your own AI key. The live AI reads the pages and diagrams and writes the questions."
    );
  }
  const questions: GeneratedQuestion[] = [];
  const errors: string[] = [];
  const notes: string[] = [];
  const pages = (input.pages ?? []).filter((page) => page.text.trim() || page.image);
  const maxPages = 20;

  if (pages.length) {
    const usePages = pages.slice(0, maxPages);
    if (pages.length > maxPages) {
      notes.push(`Only the first ${maxPages} pages were sent to the AI. Split the PDF into smaller files for the other pages.`);
    }
    // The free picture reader is a small model. One page per request keeps its
    // answers whole and keeps each diagram with the right page.
    const batchSize = getServerAIInfo().free ? 1 : 4;
    for (let start = 0; start < usePages.length; start += batchSize) {
      const batch = usePages.slice(start, start + batchSize);
      const batchImages = batch.map((page) => page.image).filter(Boolean);
      const picturePages = batch.filter((page) => page.image).map((page) => page.page);
      const imageNote = batchImages.length
        ? `The attached pictures, numbered 1 to ${batchImages.length}, are pages ${picturePages.join(", ")} of the file.`
        : "There are no pictures for these pages. Use the text below.";
      const text = batch
        .map((page) => (page.text.trim() ? `--- Page ${page.page} ---\n${page.text.trim()}` : ""))
        .filter(Boolean)
        .join("\n\n");
      const prompt = filePrompt(settings, imageNote, text);
      const batchDiagrams = batch.map((page) => page.diagrams ?? []);
      const result = await askForQuestions(config, prompt, batchImages, settings, Boolean(text.trim()), batchDiagrams);
      if (result.questions) {
        // With one page picture in the request, it belongs to this page.
        if (batchImages.length === 1) keepPagePictures(result.questions, batchImages, batchDiagrams);
        questions.push(...result.questions);
      } else {
        errors.push(`Pages ${batch[0].page} to ${batch[batch.length - 1].page}: ${result.error ?? "The AI did not answer."}`);
      }
    }
  } else {
    const images = (input.images ?? []).filter(Boolean).slice(0, 8);
    const text = input.text.trim();
    if (!text && !images.length) throw new Error("This file has no readable text or pictures.");
    if ((input.images ?? []).length > 8) notes.push("Only the first 8 pictures were sent to the AI.");
    const imageNote = images.length
      ? `The attached pictures, numbered 1 to ${images.length}, are the pictures in the file.`
      : "There are no pictures in the file. Use the text below.";
    const prompt = filePrompt(settings, imageNote, text);
    const result = await askForQuestions(config, prompt, images, settings, Boolean(text));
    if (result.questions) {
      // One picture in a Word file is the diagram for the questions that point to it.
      if (images.length === 1) keepPagePictures(result.questions, images);
      questions.push(...result.questions);
    } else {
      errors.push(result.error ?? "The AI did not answer.");
    }
  }

  if (!questions.length) {
    throw new Error(errors[0] ?? "The AI did not find any questions in this file.");
  }
  return { questions, errors, notes };
}

/* ---------------- AI exam paper ---------------- */

export interface AIExamInput {
  exam: "BECE" | "WASSCE" | "Mock";
  subjectName: string;
  level: string;
  year: string;
  topics: string[];
  objectives: number;
  written: number;
}

export interface AIExamResult {
  questions: PaperQuestion[];
  title?: string;
  duration?: string;
}

function durationText(value: unknown): string | undefined {
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 10) return undefined;
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? "" : "s"}`;
  if (minutes > 60) return `${Math.floor(minutes / 60)} hour${Math.floor(minutes / 60) === 1 ? "" : "s"} ${Math.round(minutes % 60)} minutes`;
  return `${Math.round(minutes)} minutes`;
}

/** Ask the connected live AI to write a new exam paper on the chosen topics. */
export async function generateExamQuestionsAI(input: AIExamInput): Promise<AIExamResult> {
  const config = loadAIConfig();
  if (!hasLiveAI(config)) {
    throw new Error(
      "Live AI is not available. Free AI gives every user 2 hours every day on each device with no key; after today's time, open Shacomputec AI and save your own AI key. The AI needs this to write new questions."
    );
  }
  const objectives = Math.max(0, Math.min(60, Math.floor(input.objectives)));
  const written = Math.max(0, Math.min(20, Math.floor(input.written)));
  const prompt = [
    "You are an experienced examination setter for Ghanaian schools. Write a complete examination paper.",
    `Exam: ${input.exam}. Subject: ${input.subjectName}. Level: ${input.level}. Year: ${input.year || new Date().getFullYear()}.`,
    `Topics: ${input.topics.length ? input.topics.join(", ") : "any topic in the subject"}.`,
    `Write ${objectives} objective question${objectives === 1 ? "" : "s"}. Each objective question must have exactly 4 options and one correct answer letter (A, B, C or D). Each objective question carries 1 mark.`,
    `Write ${written} written question${written === 1 ? "" : "s"} of type Short answer, Essay or Practical. Give the marks and a clear marking guide in answer for each one.`,
    'Return ONE JSON object only, with no extra text: {"title":"...","durationMinutes":90,"questions":[{"type":"Objective","topic":"...","question":"...","options":["...","...","...","..."],"answer":"A","marks":1},{"type":"Essay","topic":"...","question":"...","answer":"marking guide","marks":10}]}',
    "Rules:",
    "- Use simple English that fits the level.",
    "- Every question must come from the chosen topics. Do not repeat a question.",
    "- topic is the topic of the question.",
    "- Include practical questions when they fit the subject.",
  ].join("\n");

  const reply = await askLiveAIJson(config, prompt);
  const data = parseJsonObject(reply);
  if (!data || !Array.isArray(data.questions)) {
    throw new Error("The AI reply could not be read as a list of questions.");
  }
  const mapped = mapAIQuestions(
    data.questions,
    {
      exam: input.exam,
      subjectId: "",
      level: readLevel(input.level),
      year: input.year,
      topic: input.topics[0],
      writtenMarks: 5,
    },
    []
  );
  if (!mapped.length) throw new Error("The AI did not return any complete questions.");
  const stamp = Date.now();
  const questions: PaperQuestion[] = mapped.map((q, i) => {
    const split = splitQuestionText(q.text);
    return {
      id: `ai-${stamp}-${i}`,
      type: q.type,
      topic: q.topic,
      prompt: split.prompt,
      options: q.type === "Objective" ? split.options : [],
      answer: q.answer,
      marks: q.marks,
      diagrams: [],
    };
  });
  const title = typeof data.title === "string" && data.title.trim() ? data.title.trim() : undefined;
  return { questions, title, duration: durationText(data.durationMinutes) };
}
