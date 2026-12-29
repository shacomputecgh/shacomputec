import type { Question, QuestionType, Subject } from "./types";

/** One past question read from a developer upload, before it gets an id. */
export interface ParsedPastQuestion {
  subjectId: string;
  level: Exclude<Question["level"], "All">;
  type: QuestionType;
  text: string;
  marks: number;
  exam: "BECE" | "WASSCE" | "Mock";
  year?: string;
  topic: string;
  answer?: string;
}

export interface UploadResult {
  questions: ParsedPastQuestion[];
  errors: string[];
}

export const UPLOAD_COLUMNS = [
  "Exam", "Year", "Subject", "Level", "Topic", "Type", "Question",
  "OptionA", "OptionB", "OptionC", "OptionD", "Answer", "Marks",
];

export const UPLOAD_TEMPLATE_ROWS: (string | number)[][] = [
  ["BECE", "2024", "Mathematics", "Basic", "Fractions", "Objective", "Simplify: 1/2 + 1/4", "3/4", "2/6", "1/6", "2/4", "A", 1],
  ["WASSCE", "2023", "English Language", "SHS", "Comprehension", "Objective", "Choose the word nearest in meaning to 'happy'.", "glad", "sad", "angry", "tired", "A", 1],
  ["WASSCE", "2022", "Economics", "SHS", "Inflation", "Short answer", "Explain two effects of inflation on a person with a fixed income.", "", "", "", "", "Inflation reduces the buying power of fixed income and makes savings lose value. Any two clear points, 2 marks each.", 4],
  ["Mock", "2026", "Computing", "Basic", "Word Processing", "Practical", "Type the passage below in Microsoft Word, make the heading bold and centred, and save the file as MySchool.docx.", "", "", "", "", "A file saved with the correct name; the heading typed in bold and centred; the passage typed with correct spacing and spelling. Award marks for each correct step.", 10],
];

const LETTERS = "ABCD";
const LEVELS = ["KG", "Primary", "Basic", "SHS"] as const;

const COLUMN_ALIASES: Record<string, string[]> = {
  exam: ["exam", "examination", "exambody", "paper"],
  year: ["year"],
  subject: ["subject", "subjectid", "subjectname"],
  level: ["level"],
  topic: ["topic", "strand", "subtopic"],
  type: ["type", "questiontype"],
  question: ["question", "questiontext", "prompt"],
  a: ["optiona", "option1", "a", "opta"],
  b: ["optionb", "option2", "b", "optb"],
  c: ["optionc", "option3", "c", "optc"],
  d: ["optiond", "option4", "d", "optd"],
  answer: ["answer", "correctanswer", "correct", "correctoption", "answerkey", "markingguide"],
  marks: ["marks", "mark", "score"],
};

function canonicalColumn(name: string): string | null {
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [column, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (aliases.includes(key)) return column;
  }
  return null;
}

/** A clean form of the question text, used to skip duplicates. */
export function normaliseQuestionText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Split CSV text into rows of cells. It handles quoted cells with commas inside. */
export function parseCSV(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((cells) => cells.map((cell) => cell.trim())).filter((cells) => cells.some(Boolean));
}

function findSubject(subjects: Subject[], input: string): Subject | undefined {
  const key = input.trim().toLowerCase();
  if (!key) return undefined;
  const loose = key.replace(/[^a-z0-9]/g, "");
  return (
    subjects.find((s) => s.id.toLowerCase() === key || s.name.toLowerCase() === key) ??
    subjects.find((s) => s.name.toLowerCase().replace(/[^a-z0-9]/g, "") === loose)
  );
}

function readRow(get: (key: string) => string, subjects: Subject[]): { question?: ParsedPastQuestion; error?: string } {
  const examRaw = get("exam").toLowerCase();
  if (examRaw !== "bece" && examRaw !== "wassce" && examRaw !== "mock") {
    return { error: "Exam must be BECE, WASSCE or Mock." };
  }
  const exam: "BECE" | "WASSCE" | "Mock" = examRaw === "bece" ? "BECE" : examRaw === "wassce" ? "WASSCE" : "Mock";

  let level: ParsedPastQuestion["level"] = exam === "WASSCE" ? "SHS" : "Basic";
  const levelRaw = get("level");
  if (levelRaw) {
    const found = LEVELS.find((x) => x.toLowerCase() === levelRaw.toLowerCase());
    if (!found) return { error: "Level must be KG, Primary, Basic or SHS." };
    level = found;
  }

  const subjectRaw = get("subject");
  const subject = findSubject(subjects, subjectRaw);
  if (!subject) {
    return { error: `Subject "${subjectRaw || "(blank)"}" was not found. Use a subject name such as Mathematics or English Language.` };
  }

  const topic = get("topic");
  if (!topic) return { error: "Topic is missing." };
  const prompt = get("question");
  if (!prompt) return { error: "Question is missing." };

  let type: QuestionType = "Objective";
  const typeRaw = get("type");
  if (typeRaw) {
    const key = typeRaw.toLowerCase().replace(/[\s_-]/g, "");
    if (key === "objective" || key === "mcq" || key === "multiplechoice") type = "Objective";
    else if (key === "shortanswer" || key === "short" || key === "theory") type = "Short answer";
    else if (key === "essay" || key === "essayquestion" || key === "longanswer") type = "Essay";
    else if (key === "practical" || key === "practicals" || key === "practicalwork" || key === "project") type = "Practical";
    else return { error: `Type "${typeRaw}" is not valid. Use Objective, Short answer, Essay or Practical.` };
  }

  const marksRaw = get("marks");
  const marks = Number(marksRaw);
  if (!marksRaw || !Number.isFinite(marks) || marks <= 0) return { error: "Marks must be a number above zero." };

  const year = get("year");
  let text = prompt;
  let answer = get("answer");

  if (type === "Objective") {
    const options = [get("a"), get("b"), get("c"), get("d")];
    if (options.filter(Boolean).length < 2) {
      return { error: "An objective question needs at least two options in OptionA and OptionB." };
    }
    if (!answer) return { error: "The answer is missing. Put the correct option letter (A to D) or the exact option text." };
    let index = -1;
    const letter = /^([A-Da-d])(?:[\.\)\s:\-–—]+(.*))?$/.exec(answer);
    if (letter) {
      const i = LETTERS.indexOf(letter[1].toUpperCase());
      const rest = (letter[2] ?? "").trim();
      if (options[i] && (!rest || rest.toLowerCase() === options[i].toLowerCase())) index = i;
    }
    if (index === -1) {
      index = options.findIndex((option) => Boolean(option) && option.toLowerCase() === answer.toLowerCase());
    }
    if (index === -1) {
      return { error: `Answer "${answer}" is not one of the options. Use the letter (A to D) or the exact option text.` };
    }
    const shown = options.map((option, i) => (option ? `${LETTERS[i]}. ${option}` : "")).filter(Boolean).join("  ");
    text = `${prompt}  ${shown}`;
    answer = `${LETTERS[index]}. ${options[index]}`;
  }

  return {
    question: {
      subjectId: subject.id,
      level,
      type,
      text,
      marks,
      exam,
      ...(year ? { year } : {}),
      topic,
      ...(answer ? { answer } : {}),
    },
  };
}

function parseJsonUpload(text: string, subjects: Subject[]): UploadResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("The JSON text is not valid. Check the commas, quotes and brackets.");
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object" && Array.isArray((data as { questions?: unknown }).questions)
      ? ((data as { questions: unknown[] }).questions)
      : null;
  if (!list) {
    throw new Error('The JSON must be a list of questions. Example: [{"exam":"BECE","subject":"Mathematics", ...}].');
  }

  const questions: ParsedPastQuestion[] = [];
  const errors: string[] = [];
  list.forEach((item, i) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`Item ${i + 1}: Each item must be a question object.`);
      return;
    }
    const map = new Map<string, string>();
    for (const [rawKey, rawValue] of Object.entries(item as Record<string, unknown>)) {
      if (rawValue === null || rawValue === undefined) continue;
      if (Array.isArray(rawValue)) {
        if (rawKey.toLowerCase().replace(/[^a-z]/g, "") === "options") {
          rawValue.slice(0, 4).forEach((option, n) => map.set(LETTERS[n].toLowerCase(), String(option ?? "").trim()));
        }
        continue;
      }
      const column = canonicalColumn(rawKey);
      if (column) map.set(column, String(rawValue).trim());
    }
    const result = readRow((column) => map.get(column) ?? "", subjects);
    if (result.question) questions.push(result.question);
    else errors.push(`Item ${i + 1}: ${result.error ?? "The item could not be read."}`);
  });
  return { questions, errors };
}

/**
 * Read past questions from CSV text or JSON text. Valid rows come back in
 * `questions`; rows with a problem come back in `errors` with their row number.
 */
export function parsePastQuestionUpload(text: string, subjects: Subject[]): UploadResult {
  const trimmed = text.trim();
  if (!trimmed) return { questions: [], errors: [] };
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) return parseJsonUpload(trimmed, subjects);

  const rows = parseCSV(trimmed);
  if (rows.length < 2) return { questions: [], errors: ["Add a heading row and at least one question row."] };
  const header = rows[0].map(canonicalColumn);
  if (!header.includes("question")) {
    return {
      questions: [],
      errors: ["The first row must be the column headings: Exam,Year,Subject,Level,Topic,Type,Question,OptionA,OptionB,OptionC,OptionD,Answer,Marks. Download the template to see them."],
    };
  }
  const index = (column: string) => header.indexOf(column);
  const questions: ParsedPastQuestion[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((cells, i) => {
    const get = (column: string) => {
      const at = index(column);
      return at === -1 ? "" : (cells[at] ?? "").trim();
    };
    const result = readRow(get, subjects);
    if (result.question) questions.push(result.question);
    else errors.push(`Row ${i + 2}: ${result.error ?? "The row could not be read."}`);
  });
  return { questions, errors };
}
