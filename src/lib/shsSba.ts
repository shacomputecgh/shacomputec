import type {
  DB,
  SHSSBACatConfig,
  SHSSBAConfig,
  SHSSBAScore,
  SHSSBASheetStatus,
  SHSSBAStudentStatus,
} from "./types";

export const SHS_SBA_TERM_NAMES = ["First Term", "Second Term", "Third Term"] as const;

export function shsSbaTermName(term: number): string {
  return SHS_SBA_TERM_NAMES[Math.max(0, Math.min(2, term - 1))] ?? `Term ${term}`;
}

export function newSbaId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * School-configured SHS SBA allocation. The 20/30/20/30 CAT split is a suggested
 * school allocation, not a fixed national GES requirement. The policy is stored
 * per academic year and every save makes a new version.
 */
export function defaultShsSbaConfig(academicYear: string): SHSSBAConfig {
  return {
    academicYear,
    version: 1,
    updatedAt: "",
    updatedBy: "",
    combinedMax: 100,
    iasMax: 30,
    examWeight: 70,
    examMax: 100,
    rounding: 2,
    policyNote:
      "School-configured CAT allocation, not a fixed national GES requirement. This termly SBA/IAS policy is separate from WASSCE grading and certification.",
    cats: [
      {
        id: "cat1",
        name: "CAT 1 – Group Exercise",
        type: "Group Exercise",
        maxScore: 20,
        assessmentDate: "",
        dueDate: "",
        rubric: [
          { criterion: "Understanding of task", maxScore: 5 },
          { criterion: "Participation", maxScore: 5 },
          { criterion: "Teamwork and collaboration", maxScore: 5 },
          { criterion: "Presentation", maxScore: 5 },
        ],
      },
      {
        id: "cat2",
        name: "CAT 2 – Individual Class Test",
        type: "Individual Class Test",
        maxScore: 30,
        assessmentDate: "",
        dueDate: "",
        rubric: [
          { criterion: "Knowledge and understanding", maxScore: 10 },
          { criterion: "Application", maxScore: 10 },
          { criterion: "Analysis and problem-solving", maxScore: 10 },
        ],
      },
      {
        id: "cat3",
        name: "CAT 3 – Group Exercise",
        type: "Group Exercise",
        maxScore: 20,
        assessmentDate: "",
        dueDate: "",
        rubric: [
          { criterion: "Research and investigation", maxScore: 5 },
          { criterion: "Collaboration", maxScore: 5 },
          { criterion: "Creativity", maxScore: 5 },
          { criterion: "Presentation", maxScore: 5 },
        ],
      },
      {
        id: "cat4",
        name: "CAT 4 – Project Work",
        type: "Project Work",
        maxScore: 30,
        assessmentDate: "",
        dueDate: "",
        rubric: [
          { criterion: "Project preparation and planning", maxScore: 5 },
          { criterion: "Research and investigation", maxScore: 5 },
          { criterion: "Practical application", maxScore: 10 },
          { criterion: "Final product", maxScore: 5 },
          { criterion: "Report and presentation", maxScore: 5 },
        ],
      },
    ],
  };
}

/** The active policy for an academic year, or the default version 1 policy. */
export function getShsSbaConfig(db: DB, academicYear: string): SHSSBAConfig {
  const list = (db.shsSbaConfigs ?? []).filter((c) => c.academicYear === academicYear);
  if (!list.length) return defaultShsSbaConfig(academicYear);
  return [...list].sort((a, b) => b.version - a.version)[0];
}

/** Academic years with records, plus the current year and its neighbours. */
export function shsSbaYears(db: DB): string[] {
  const years = new Set<string>();
  const current = db.school.academicYear;
  if (current) years.add(current);
  const match = /^\s*(\d{4})\s*\/\s*(\d{4})\s*$/.exec(current);
  if (match) {
    const start = Number(match[1]);
    const sep = current.includes(" / ") ? " / " : "/";
    years.add(`${start - 1}${sep}${start}`);
    years.add(`${start + 1}${sep}${start + 2}`);
  }
  for (const c of db.shsSbaConfigs ?? []) if (c.academicYear) years.add(c.academicYear);
  for (const s of db.shsSbaSheets ?? []) if (s.academicYear) years.add(s.academicYear);
  for (const s of db.shsSbaScores ?? []) if (s.academicYear) years.add(s.academicYear);
  return [...years].sort().reverse();
}

export function shsSbaCatMaxTotal(config: SHSSBAConfig): number {
  return config.cats.reduce((sum, c) => sum + (Number(c.maxScore) || 0), 0);
}

export type ShsSbaCalcStatus = "complete" | "incomplete" | "absent" | "missing";

export interface ShsSbaCalc {
  status: ShsSbaCalcStatus;
  rawCatTotal: number | null;
  ias: number | null;
  examContribution: number | null;
  finalScore: number | null;
}

/**
 * Calculate one SHS SBA row. Full precision is kept internally; display
 * rounding is applied only when the number is shown. If marks are absent or
 * missing, no value is treated as zero.
 */
export function calcShsSbaRow(config: SHSSBAConfig, score?: SHSSBAScore | null): ShsSbaCalc {
  if (!score) {
    return { status: "incomplete", rawCatTotal: null, ias: null, examContribution: null, finalScore: null };
  }
  if (score.status === "absent") {
    return { status: "absent", rawCatTotal: null, ias: null, examContribution: null, finalScore: null };
  }
  if (score.status === "missing") {
    return { status: "missing", rawCatTotal: null, ias: null, examContribution: null, finalScore: null };
  }
  const cats = config.cats.map((c) => score.cats?.[c.id]);
  const catsComplete = cats.length > 0 && cats.every((m) => typeof m === "number" && Number.isFinite(m));
  const rawCatTotal = catsComplete ? (cats as number[]).reduce((sum, m) => sum + m, 0) : null;
  const ias =
    rawCatTotal !== null && config.combinedMax > 0 ? (rawCatTotal / config.combinedMax) * config.iasMax : null;
  const exam = score.exam;
  const examOk = typeof exam === "number" && Number.isFinite(exam);
  const examContribution = examOk && config.examMax > 0 ? ((exam as number) / config.examMax) * config.examWeight : null;
  const finalScore = ias !== null && examContribution !== null ? ias + examContribution : null;
  return {
    status: catsComplete && examContribution !== null ? "complete" : "incomplete",
    rawCatTotal,
    ias,
    examContribution,
    finalScore,
  };
}

/** Show a number with the configured display rounding. Empty stays a dash. */
export function fmtSba(value: number | null | undefined, rounding = 2): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return value.toFixed(Math.max(0, Math.min(2, rounding)));
}

/** A compact display for a mark, for example 24 or 52.5. */
export function fmtShort(value: number | null | undefined, rounding = 2): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const digits = Math.max(0, Math.min(2, rounding));
  return String(Number(value.toFixed(digits)));
}

/** Check one mark input against its maximum. Returns an error message or null. */
export function sbaMarkError(value: number | null, max: number, label: string): string | null {
  if (value === null) return null;
  if (!Number.isFinite(value)) return `${label} must be a number.`;
  if (value < 0) return `${label} cannot be negative.`;
  if (value > max) return `${label} cannot be more than ${max}.`;
  return null;
}

/** Validate the complete policy before an administrator saves a new version. */
export function validateShsSbaConfig(config: SHSSBAConfig): string | null {
  if (!config.academicYear.trim()) return "Enter the academic year.";
  if (config.cats.length !== 4) return "The SHS SBA policy needs exactly four CAT assessments.";
  for (const cat of config.cats) {
    if (!cat.name.trim()) return "Every CAT needs a name.";
    if (!cat.type.trim()) return "Every CAT needs an assessment type.";
    if (!Number.isFinite(cat.maxScore) || cat.maxScore <= 0) return `${cat.name} needs a maximum mark above zero.`;
    if (cat.rubric.some((r) => !r.criterion.trim() || !Number.isFinite(r.maxScore) || r.maxScore <= 0)) {
      return `${cat.name} has an empty rubric criterion or a maximum that is not above zero.`;
    }
  }
  if (!Number.isFinite(config.combinedMax) || config.combinedMax <= 0) return "Combined CAT maximum must be above zero.";
  if (shsSbaCatMaxTotal(config) > config.combinedMax + 1e-9) {
    return "The four CAT maximum marks cannot add up to more than the configured combined CAT maximum.";
  }
  if (!Number.isFinite(config.iasMax) || config.iasMax <= 0) return "IAS maximum must be above zero.";
  if (!Number.isFinite(config.examWeight) || config.examWeight <= 0) return "Examination weighting must be above zero.";
  if (!Number.isFinite(config.examMax) || config.examMax <= 0) return "Examination maximum must be above zero.";
  if (![0, 1, 2].includes(config.rounding)) return "Display rounding must be 0, 1 or 2 decimals.";
  return null;
}

/** Rubric criteria as editable lines: "Criterion = marks". */
export function rubricToText(cat: SHSSBACatConfig): string {
  return cat.rubric.map((r) => `${r.criterion} = ${r.maxScore}`).join("\n");
}

export function parseRubricText(text: string): { criterion: string; maxScore: number }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = Math.max(line.lastIndexOf("="), line.lastIndexOf(":"));
      const criterion = (at >= 0 ? line.slice(0, at) : line).trim();
      const markText = at >= 0 ? line.slice(at + 1).trim() : "";
      const maxScore = Number(markText);
      return { criterion, maxScore: Number.isFinite(maxScore) ? maxScore : 0 };
    });
}

export function statusLabel(status: SHSSBASheetStatus): string {
  return status === "draft"
    ? "Draft"
    : status === "submitted"
    ? "Submitted – locked"
    : status === "approved"
    ? "Approved – locked"
    : "Reopened for correction";
}

export function studentStatusLabel(status: SHSSBAStudentStatus): string {
  return status === "present" ? "Present" : status === "absent" ? "Absent" : "Missing";
}

export function calcStatusLabel(status: ShsSbaCalcStatus): string {
  return status === "complete"
    ? "Complete"
    : status === "absent"
    ? "Absent"
    : status === "missing"
    ? "Missing"
    : "Incomplete";
}
