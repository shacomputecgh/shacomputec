import { parsePastQuestionUpload } from "./pastQuestionUpload";
import type { ParsedPastQuestion, UploadResult } from "./pastQuestionUpload";
import type { QuestionType, Subject } from "./types";

/** The exam, subject and level to give questions read from a PDF or pasted paper. */
export interface ExamPaperSettings {
  exam: "BECE" | "WASSCE" | "Mock";
  subjectId: string;
  level: "KG" | "Primary" | "Basic" | "SHS";
  year?: string;
  /** Topic used when the paper has no "Topic 1: ..." headings. */
  topic?: string;
  /** Type for questions that have no options. */
  writtenType?: "Short answer" | "Essay" | "Practical";
  writtenMarks?: number;
}

interface Draft {
  prompt: string;
  options: { letter: string; text: string }[];
  answer: string;
  topic: string;
  forcedType?: QuestionType;
}

const TOPIC_LINE = /^(?:topic|strand|unit)\s*\d*\s*[:\-–—.]\s*(.+)$/i;
const QUESTION_LINE = /^(?:question|q)\s*(\d{1,3})\s*(?:\([^)]*\))?\s*[.):\-–—]\s*(.+)$/i;
const NUMBERED_LINE = /^(\d{1,3})\s*[.)]\s+(.+)$/;
const PRACTICAL_LINE = /^(?:practical|experiment)\s*(\d{1,3})?\s*[.):\-–—]\s*(.+)$/i;
const ANSWER_LINE = /^(?:answer|ans|marking guide|marking scheme|expected answer)\s*[:\-–—]\s*(.+)$/i;

function readOptions(rawLine: string): { letter: string; text: string }[] {
  const line = rawLine.replace(/^[•●▪○◦*\-–—]\s*/, "").trim();
  const marker = /(^|\s)\(?([A-Da-d])\)?\s*[.):]\s+/g;
  const found: { at: number; letter: string; end: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = marker.exec(line))) {
    found.push({
      at: match.index + match[1].length,
      letter: match[2].toUpperCase(),
      end: match.index + match[0].length,
    });
  }
  if (!found.length || found[0].at !== 0) return [];
  const out: { letter: string; text: string }[] = [];
  for (let i = 0; i < found.length; i += 1) {
    const next = found[i + 1];
    const text = line.slice(found[i].end, next ? next.at : undefined).trim();
    if (text) out.push({ letter: found[i].letter, text });
  }
  return out;
}

function isPageNoise(line: string): boolean {
  return (
    /^page\s+\d+(\s+of\s+\d+)?$/i.test(line) ||
    /^camscanner$/i.test(line) ||
    /\bpage\s+\d+\s+of\s+\d+\b/i.test(line) ||
    /^academic prep\b/i.test(line)
  );
}

function isSectionNote(line: string): boolean {
  return /^other essay questions\b/i.test(line) || /^questions?\s+\d+\s*[-–—]\s*\d+\b/i.test(line);
}

/**
 * Read questions from the text of an exam paper, for example text taken from a
 * PDF. Numbered lines start a question, lettered lines are the options, and
 * "Topic 1: ..." lines group the questions under a topic. Answer lines fill
 * the answer or marking guide.
 */
export function parseExamPaperText(text: string, settings: ExamPaperSettings): UploadResult {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ ]+/g, " ").trim());

  const questions: ParsedPastQuestion[] = [];
  let current: Draft | null = null;
  let topic = settings.topic?.trim() || "General";
  let essayMode = false;

  function flush() {
    if (!current) return;
    const draft = current;
    current = null;
    const prompt = draft.prompt.trim();
    if (!prompt) return;
    const options = draft.options.map((o) => ({ ...o, text: o.text.trim() })).filter((o) => o.text);
    const hasOptions = options.length >= 2;
    const type: QuestionType = hasOptions
      ? "Objective"
      : draft.forcedType ?? (essayMode ? "Essay" : settings.writtenType ?? "Short answer");
    const marks = type === "Objective" ? 1 : Math.max(1, Number(settings.writtenMarks) || 5);
    let textOut = prompt;
    let answer = draft.answer.trim();
    if (hasOptions) {
      textOut = `${prompt}  ${options.map((o) => `${o.letter}. ${o.text}`).join("  ")}`;
      if (answer) {
        const letter = /^\(?([A-Da-d])\)?[.):\s-]*$/.exec(answer);
        const picked = letter
          ? options.find((o) => o.letter === letter[1].toUpperCase())
          : options.find((o) => o.text.toLowerCase() === answer.toLowerCase());
        if (picked) answer = `${picked.letter}. ${picked.text}`;
      }
    }
    questions.push({
      subjectId: settings.subjectId,
      level: settings.level,
      type,
      text: textOut,
      marks,
      exam: settings.exam,
      ...(settings.year?.trim() ? { year: settings.year.trim() } : {}),
      topic: draft.topic,
      ...(answer ? { answer } : {}),
    });
  }

  for (const line of lines) {
    if (!line) {
      flush();
      continue;
    }
    if (isPageNoise(line)) continue;
    if (isSectionNote(line)) {
      flush();
      continue;
    }
    if (/^paper\s*2\b.*essay/i.test(line) || /^essay\s+(topics?|questions?)\b/i.test(line)) {
      flush();
      essayMode = true;
      topic = settings.topic?.trim() || "General";
      continue;
    }
    if (/^(paper|part)\b/i.test(line)) {
      flush();
      topic = settings.topic?.trim() || "General";
      if (/^paper\s*(1|i)\b.*objective/i.test(line)) essayMode = false;
      continue;
    }
    const topicMatch = TOPIC_LINE.exec(line);
    if (topicMatch) {
      flush();
      topic = topicMatch[1].trim().replace(/[.\s]+$/, "");
      continue;
    }
    const answerMatch = ANSWER_LINE.exec(line);
    if (answerMatch && current) {
      const found: string = answerMatch[1].trim();
      current.answer = current.answer ? `${current.answer} ${found}` : found;
      continue;
    }
    const practicalMatch = PRACTICAL_LINE.exec(line);
    if (practicalMatch) {
      flush();
      current = { prompt: practicalMatch[2].trim(), options: [], answer: "", topic, forcedType: "Practical" };
      continue;
    }
    const questionMatch = QUESTION_LINE.exec(line) ?? NUMBERED_LINE.exec(line);
    if (questionMatch) {
      flush();
      current = { prompt: questionMatch[2].trim(), options: [], answer: "", topic };
      continue;
    }
    if (!current) continue;
    const options = readOptions(line);
    if (options.length) {
      current.options.push(...options);
      continue;
    }
    if (current.options.length) {
      const last = current.options[current.options.length - 1];
      last.text = `${last.text} ${line}`.trim();
    } else {
      current.prompt = `${current.prompt} ${line}`.trim();
    }
  }
  flush();

  if (!questions.length) {
    return {
      questions: [],
      errors: [
        "No questions were found by the text reader. Use \"Generate with AI & add\" to let the live AI read the pages, or paste numbered questions where each question starts with 1. or 1) and each option starts with A, B, C or D.",
      ],
    };
  }
  return { questions, errors: [] };
}

/** Read questions from PDF text, pasted paper text, or CSV or JSON text. */
export function parsePdfText(text: string, settings: ExamPaperSettings, subjects: Subject[]): UploadResult {
  const trimmed = text.trim();
  if (!trimmed) return { questions: [], errors: [] };
  const structured =
    trimmed.startsWith("[") || trimmed.startsWith("{") || /(^|\n)\s*(exam|subject)\s*,/i.test(trimmed);
  try {
    return structured ? parsePastQuestionUpload(trimmed, subjects) : parseExamPaperText(trimmed, settings);
  } catch (err) {
    return { questions: [], errors: [err instanceof Error ? err.message : "The text could not be read."] };
  }
}
