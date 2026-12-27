import type { Paragraph as DocxParagraph } from "docx";
import type { DB, Question, QuestionType } from "./types";
import { saveFitPdf } from "./pdf";

export type PaperExam = "All" | "BECE" | "WASSCE" | "Mock";

export interface PaperOption {
  letter: string;
  text: string;
}

export interface PaperQuestion {
  id: string;
  type: QuestionType;
  topic: string;
  prompt: string;
  options: PaperOption[];
  answer?: string;
  marks: number;
  diagrams: string[];
}

export interface PaperSection {
  title: string;
  instruction: string;
  questions: PaperQuestion[];
}

export interface ExamPaper {
  title: string;
  schoolName: string;
  exam: PaperExam;
  subjectName: string;
  level: string;
  year: string;
  duration: string;
  instructions: string[];
  sections: PaperSection[];
  includeAnswers: boolean;
  totalMarks: number;
  createdAt: string;
}

/** Split the stored question text into the question and its A to D options. */
export function splitQuestionText(text: string): { prompt: string; options: PaperOption[] } {
  const matches = [...text.matchAll(/\s{2}([A-D])\.\s/g)];
  if (matches.length < 2) return { prompt: text.trim(), options: [] };
  const first = matches[0];
  if (first.index === undefined || first[1] !== "A") return { prompt: text.trim(), options: [] };
  const prompt = text.slice(0, first.index).trim();
  const options = matches
    .map((match, i) => {
      const start = (match.index ?? 0) + match[0].length;
      const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
      return { letter: match[1], text: text.slice(start, end).trim() };
    })
    .filter((option) => option.text);
  if (options.length < 2) return { prompt: text.trim(), options: [] };
  return { prompt, options };
}

export function toPaperQuestion(q: Question): PaperQuestion {
  const { prompt, options } = splitQuestionText(q.text);
  return {
    id: q.id,
    type: q.type,
    topic: q.topic?.trim() || "General",
    prompt,
    options: q.type === "Objective" ? options : [],
    answer: q.answer,
    marks: q.marks > 0 ? q.marks : 1,
    diagrams: q.diagrams ?? [],
  };
}

function seededRandom(seed: number) {
  let state = seed || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface BankSelectionOptions {
  exam: PaperExam;
  /** "All" or a subject id. */
  subjectId: string;
  /** Empty means every topic. */
  topics: string[];
  objectives: number;
  written: number;
  seed?: number;
}

export interface BankSelectionResult {
  questions: PaperQuestion[];
  availableObjectives: number;
  availableWritten: number;
}

/**
 * Pick questions from the bank for one exam paper. Objective questions are
 * taken topic by topic, so every chosen topic gets a fair share.
 */
export function selectBankQuestions(db: DB, options: BankSelectionOptions): BankSelectionResult {
  const pool = db.questions.filter((q) => {
    if (options.subjectId !== "All" && q.subjectId !== options.subjectId) return false;
    if (options.exam !== "All" && q.exam !== options.exam) return false;
    const topic = q.topic?.trim() || "General";
    if (options.topics.length && !options.topics.includes(topic)) return false;
    return true;
  });
  const random = seededRandom(options.seed ?? Date.now());
  const objectivePool = pool.filter((q) => q.type === "Objective").map(toPaperQuestion);
  const writtenPool = pool.filter((q) => q.type !== "Objective").map(toPaperQuestion);

  const byTopic = new Map<string, PaperQuestion[]>();
  for (const q of shuffle(objectivePool, random)) {
    const list = byTopic.get(q.topic) ?? [];
    list.push(q);
    byTopic.set(q.topic, list);
  }
  const topicOrder = shuffle([...byTopic.keys()], random);
  const objectiveTarget = Math.max(0, Math.floor(options.objectives));
  const chosenObjective: PaperQuestion[] = [];
  let step = 0;
  while (chosenObjective.length < objectiveTarget && topicOrder.length) {
    const topic = topicOrder[step % topicOrder.length];
    const next = byTopic.get(topic)?.shift();
    if (next) chosenObjective.push(next);
    step += 1;
    if (step > objectivePool.length + topicOrder.length * objectiveTarget) break;
  }

  const writtenTarget = Math.max(0, Math.floor(options.written));
  const chosenWritten = shuffle(writtenPool, random).slice(0, writtenTarget);
  return {
    questions: [...chosenObjective, ...chosenWritten],
    availableObjectives: objectivePool.length,
    availableWritten: writtenPool.length,
  };
}

export interface BuildPaperInput {
  questions: PaperQuestion[];
  exam: PaperExam;
  subjectName: string;
  level: string;
  year: string;
  duration: string;
  schoolName: string;
  includeAnswers: boolean;
  title?: string;
}

export function examLabel(exam: PaperExam): string {
  if (exam === "All") return "Question Bank";
  if (exam === "Mock") return "Mock Examination";
  return `${exam} Examination`;
}

export function buildExamPaper(input: BuildPaperInput): ExamPaper {
  const objective = input.questions.filter((q) => q.type === "Objective");
  const written = input.questions.filter((q) => q.type !== "Objective");
  const sections: PaperSection[] = [];
  if (objective.length) {
    sections.push({
      title: "SECTION A: OBJECTIVE TEST",
      instruction: "Answer ALL questions in this section. Each question carries 1 mark. Choose the correct option A, B, C or D.",
      questions: objective,
    });
  }
  if (written.length) {
    sections.push({
      title: "SECTION B: WRITTEN QUESTIONS",
      instruction: "Answer ALL questions in this section. Write your answers clearly. The marks are shown against each question.",
      questions: written,
    });
  }
  const totalMarks = input.questions.reduce((sum, q) => sum + (q.marks > 0 ? q.marks : 1), 0);
  return {
    title: input.title?.trim() || `${examLabel(input.exam)} – ${input.subjectName}`,
    schoolName: input.schoolName,
    exam: input.exam,
    subjectName: input.subjectName,
    level: input.level,
    year: input.year,
    duration: input.duration,
    instructions: [
      "Write your name, class and index number clearly on your answer sheet.",
      "Do not open this paper until you are told to do so.",
      "Answer ALL questions in the sections below.",
      "Show all your working where it is needed.",
    ],
    sections,
    includeAnswers: input.includeAnswers,
    totalMarks,
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

/** A safe file name for the saved paper. */
export function safeFileName(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "exam-paper";
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Save the visible exam sheet as a PDF file through the browser. */
export async function downloadPaperPdf(elementId: string, paper: ExamPaper): Promise<void> {
  await saveFitPdf(elementId, `${safeFileName(paper.title)}.pdf`, "portrait");
}

function imageInfo(dataUrl: string): { type: "png" | "jpg" | "gif" | "bmp"; data: string } | null {
  const match = /^data:image\/(png|jpe?g|gif|bmp);base64,/i.exec(dataUrl);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  return { type: raw === "jpeg" ? "jpg" : (raw as "png" | "jpg" | "gif" | "bmp"), data: dataUrl };
}

function imageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 480, height: img.naturalHeight || 320 });
    img.onerror = () => resolve({ width: 480, height: 320 });
    img.src = dataUrl;
  });
}

/** Build a real Word .docx file of the exam paper, with its diagrams. */
export async function buildPaperWordBlob(paper: ExamPaper): Promise<Blob> {
  const docx = await import("docx");
  const { Document, Packer, Paragraph, TextRun, AlignmentType, ImageRun, PageBreak } = docx;
  const children: DocxParagraph[] = [];
  const center = AlignmentType.CENTER;

  children.push(
    new Paragraph({
      alignment: center,
      spacing: { after: 60 },
      children: [new TextRun({ text: paper.schoolName.toUpperCase(), bold: true, size: 26 })],
    })
  );
  children.push(
    new Paragraph({
      alignment: center,
      spacing: { after: 60 },
      children: [new TextRun({ text: paper.title, bold: true, size: 32 })],
    })
  );
  const meta = [
    examLabel(paper.exam).toUpperCase(),
    paper.subjectName,
    paper.level,
    paper.year,
    `Time: ${paper.duration}`,
  ]
    .filter(Boolean)
    .join("  ·  ");
  children.push(
    new Paragraph({
      alignment: center,
      spacing: { after: 160 },
      children: [new TextRun({ text: meta, size: 20 })],
    })
  );

  children.push(
    new Paragraph({
      spacing: { after: 40 },
      children: [new TextRun({ text: "INSTRUCTIONS TO CANDIDATES", bold: true, size: 22 })],
    })
  );
  paper.instructions.forEach((line, index) => {
    children.push(
      new Paragraph({
        spacing: { after: 20 },
        indent: { left: 300, hanging: 300 },
        children: [new TextRun({ text: `${index + 1}. ${line}`, size: 20 })],
      })
    );
  });

  for (const section of paper.sections) {
    children.push(
      new Paragraph({
        spacing: { before: 260, after: 40 },
        children: [new TextRun({ text: section.title, bold: true, size: 24 })],
      })
    );
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: section.instruction, italics: true, size: 20 })],
      })
    );
    for (let i = 0; i < section.questions.length; i += 1) {
      const q = section.questions[i];
      const suffix = q.type === "Objective" ? "" : ` (${q.marks} mark${q.marks === 1 ? "" : "s"})`;
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 40 },
          children: [new TextRun({ text: `${i + 1}. ${q.prompt}${suffix}`, size: 22 })],
        })
      );
      for (const diagram of q.diagrams) {
        const info = imageInfo(diagram);
        if (!info) continue;
        const size = await imageSize(diagram);
        const scale = Math.min(1, 440 / size.width);
        try {
          children.push(
            new Paragraph({
              spacing: { after: 80 },
              children: [
                new ImageRun({
                  type: info.type,
                  data: info.data,
                  transformation: {
                    width: Math.max(40, Math.round(size.width * scale)),
                    height: Math.max(30, Math.round(size.height * scale)),
                  },
                }),
              ],
            })
          );
        } catch {
          // Skip a picture Word cannot take, so the rest of the paper is still saved.
        }
      }
      if (q.options.length) {
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            indent: { left: 360 },
            children: [
              new TextRun({
                text: q.options.map((o) => `${o.letter}. ${o.text}`).join("     "),
                size: 20,
              }),
            ],
          })
        );
      }
    }
  }

  if (paper.includeAnswers) {
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(
      new Paragraph({
        alignment: center,
        spacing: { after: 160 },
        children: [new TextRun({ text: "ANSWER KEY / MARKING GUIDE", bold: true, size: 28 })],
      })
    );
    for (const section of paper.sections) {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 40 },
          children: [new TextRun({ text: section.title, bold: true, size: 22 })],
        })
      );
      section.questions.forEach((q, i) => {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [new TextRun({ text: `${i + 1}. ${q.answer ?? "—"}`, size: 20 })],
          })
        );
      });
    }
  }

  const doc = new Document({ sections: [{ properties: {}, children }] });
  return Packer.toBlob(doc);
}

export async function downloadPaperWord(paper: ExamPaper): Promise<void> {
  const blob = await buildPaperWordBlob(paper);
  downloadBlob(blob, `${safeFileName(paper.title)}.docx`);
}
