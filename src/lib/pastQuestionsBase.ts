import type { Question } from "./types";

export type PastQuestionExam = "BECE" | "WASSCE" | "Mock";

/** A standard BECE or WASSCE past question with its answer or marking guide. */
export interface PastQuestion extends Question {
  exam: PastQuestionExam;
  year: string;
  topic: string;
  answer: string;
  standard: true;
}

/** One objective row: topic, question, correct option, then three wrong options. */
export type McqRow = [topic: string, prompt: string, correct: string, wrong1: string, wrong2: string, wrong3: string];

/** One written row: topic, type, marks, question, marking guide. */
export type TheoryRow = [topic: string, type: "Short answer" | "Essay" | "Practical", marks: number, prompt: string, answer: string];

/** A subject group: subject id, objective rows, and optional written rows. */
export type SubjectGroup = [subjectId: string, rows: McqRow[], theory?: TheoryRow[]];

const YEARS = ["2024", "2023", "2022", "2021", "2020", "2019"];
const LETTERS = ["A", "B", "C", "D"];

export function buildBank(
  exam: PastQuestionExam,
  level: "Basic" | "SHS",
  prefix: string,
  groups: SubjectGroup[],
  fixedYear?: string
): PastQuestion[] {
  const out: PastQuestion[] = [];
  let n = 0;
  let yearAt = 0;
  for (const [subjectId, rows, theory = []] of groups) {
    rows.forEach((row, i) => {
      const [topic, prompt, correct, w1, w2, w3] = row;
      const options = [correct, w1, w2, w3];
      // Rotate the options so the correct answer is not always option A.
      const shift = n % 4;
      const order = [...options.slice(shift), ...options.slice(0, shift)];
      const letter = LETTERS[order.indexOf(correct)];
      const text = `${prompt}  A. ${order[0]}  B. ${order[1]}  C. ${order[2]}  D. ${order[3]}`;
      const year = fixedYear ?? YEARS[(yearAt + i) % YEARS.length];
      out.push({
        id: `${prefix}${++n}`,
        subjectId,
        level,
        type: "Objective",
        text,
        marks: 1,
        exam,
        year,
        topic,
        answer: `${letter}. ${correct}`,
        standard: true,
      });
    });
    yearAt += rows.length;
    theory.forEach(([topic, type, marks, prompt, answer], i) => {
      out.push({
        id: `${prefix}${++n}`,
        subjectId,
        level,
        type,
        text: prompt,
        marks,
        exam,
        year: fixedYear ?? YEARS[(yearAt + i) % YEARS.length],
        topic,
        answer,
        standard: true,
      });
    });
    yearAt += theory.length;
  }
  return out;
}

/** One objective question in paper order: topic, question, options A to D, and the answer letter. */
export type PaperMcq = [topic: string, prompt: string, a: string, b: string, c: string, d: string, answer: "A" | "B" | "C" | "D"];

/** One written question: topic, type, marks, question, and the answer or marking guide. */
export type PaperTheory = [topic: string, type: "Short answer" | "Essay" | "Practical", marks: number, prompt: string, answer: string];

/** One subject group of a paper: subject id, objective rows, and written rows. */
export type PaperGroup = [subjectId: string, rows: PaperMcq[], theory?: PaperTheory[]];

/**
 * Build the questions of one paper. The option order and the answer letters stay
 * as printed on the paper. Use the same prefix for the same paper every time,
 * and a new prefix for a new paper, so the ids in saved school data stay the same.
 */
export function buildPaper(
  exam: PastQuestionExam,
  level: "Basic" | "SHS",
  prefix: string,
  groups: PaperGroup[],
  year: string
): PastQuestion[] {
  const out: PastQuestion[] = [];
  let n = 0;
  for (const [subjectId, rows, theory = []] of groups) {
    for (const [topic, prompt, a, b, c, d, answer] of rows) {
      const correct = [a, b, c, d][LETTERS.indexOf(answer)];
      out.push({
        id: `${prefix}${++n}`,
        subjectId,
        level,
        type: "Objective",
        text: `${prompt}  A. ${a}  B. ${b}  C. ${c}  D. ${d}`,
        marks: 1,
        exam,
        year,
        topic,
        answer: `${answer}. ${correct}`,
        standard: true,
      });
    }
    for (const [topic, type, marks, prompt, answer] of theory) {
      out.push({
        id: `${prefix}${++n}`,
        subjectId,
        level,
        type,
        text: prompt,
        marks,
        exam,
        year,
        topic,
        answer,
        standard: true,
      });
    }
  }
  return out;
}
