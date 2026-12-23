import type { DB, Student, User } from "./types";
import {
  CONDUCT_IMPROVE_OPTIONS,
  CONDUCT_OPTIONS,
  CONDUCT_POSITIVE_OPTIONS,
  INTEREST_OPTIONS,
  REMARK_OPTIONS,
  assessmentFor,
  attendanceDaysPresent,
  autoHeadteacherRemark,
  splitChoices,
  studentTermAverage,
  totalSchoolDays,
} from "./conduct";
import { sbaParts, subjectsForClass } from "./store";
import { getShsSbaConfig } from "./shsSba";
import { askLiveAI, hasLiveAI, loadAIConfig } from "./shacomputec";

export interface ReportAIFill {
  conduct: string;
  conductComment: string;
  interest: string;
  remark: string;
  teacherRemarks: string;
  headteacherRemarks: string;
  source: "live" | "offline";
  /** Set when live AI was connected but did not answer. The built-in generator is used instead. */
  liveError?: string;
}

export interface ReportAIContext {
  db: DB;
  student: Student;
  term: number;
  user?: User;
  presentDays?: number;
  totalDays?: number;
}

/* ---------------- Facts from the school records ---------------- */

interface SubjectMark {
  id: string;
  name: string;
  total: number;
  /** SBA or classwork part as a percent of its own maximum. Null when it is not saved. */
  sbaPct: number | null;
  /** Examination part as a percent of its own maximum. Null when it is not saved. */
  examPct: number | null;
  /** Raw marks written as text, for the live AI prompt. */
  detail: string;
}

type ScorePattern = "sba-strong" | "exam-strong" | "balanced" | "unknown";

function fmt(n: number | null | undefined): string {
  return typeof n === "number" && Number.isFinite(n) ? String(Math.round(n * 100) / 100) : "—";
}

function percent(part: number | null | undefined, max: number | null | undefined): number | null {
  if (part === null || part === undefined || !max || max <= 0) return null;
  return Math.max(0, Math.min(100, (part / max) * 100));
}

function subjectMarks(db: DB, student: Student, term: number): SubjectMark[] {
  const level = db.classes.find((c) => c.id === student.classId)?.level;
  const shsConfig = level === "SHS" ? getShsSbaConfig(db, db.school.academicYear) : null;
  const marks: SubjectMark[] = [];
  for (const subject of subjectsForClass(db, student.classId)) {
    const p = sbaParts(db, student.id, subject.id, term);
    if (!(p.total > 0)) continue;
    let sbaPct: number | null = null;
    let examPct: number | null = null;
    let detail = `term mark ${p.total.toFixed(1)}% (one mark only, no SBA split saved)`;
    if (p.shsMode) {
      const iasMax = p.shsIasMax ?? shsConfig?.iasMax ?? 30;
      const examWeight = p.shsExamWeight ?? shsConfig?.examWeight ?? 70;
      const examMax = p.shsExamMax ?? shsConfig?.examMax ?? 100;
      const catMax = p.shsCatMax ?? shsConfig?.combinedMax ?? 100;
      sbaPct = percent(p.shsIas, iasMax);
      examPct = percent(p.shsExamContribution, examWeight);
      const raw = [p.test1, p.test2, p.group, p.project];
      const cats = shsConfig?.cats ?? [];
      const catText = raw
        .map((value, index) => {
          const cat = cats[index];
          return cat ? `${cat.name} ${fmt(value)}/${cat.maxScore}` : "";
        })
        .filter(Boolean)
        .join(", ");
      detail = `raw CAT ${fmt(p.shsRawTotal ?? p.sba)}/${catMax}${catText ? ` (${catText})` : ""}, IAS ${fmt(p.shsIas)}/${iasMax}, exam contribution ${fmt(p.shsExamContribution)}/${examWeight} (exam raw ${fmt(p.exam)}/${examMax})`;
    } else if (p.source === "kg") {
      sbaPct = percent(p.classwork, 50);
      examPct = percent(p.exam, 50);
      detail = `classwork ${fmt(p.classwork)}/50, exam ${fmt(p.exam)}/50`;
    } else if (p.source === "sba") {
      sbaPct = percent(p.sba50, 50);
      examPct = percent(p.exam, 100);
      detail = `SBA ${fmt(p.sba50)}/50 (test 1 ${fmt(p.test1)}/20, test 2 ${fmt(p.test2)}/20, group work ${fmt(p.group)}/40, project ${fmt(p.project)}/20), exam ${fmt(p.exam)}/100`;
    }
    marks.push({ id: subject.id, name: subject.name, total: p.total, sbaPct, examPct, detail });
  }
  return marks.sort((a, b) => b.total - a.total);
}

function factsFor(ctx: ReportAIContext) {
  const { db, student, term } = ctx;
  const marks = subjectMarks(db, student, term);
  const average = studentTermAverage(db, student, term);
  const saved = assessmentFor(db, student.id, term);
  const totalDays = ctx.totalDays && ctx.totalDays > 0 ? ctx.totalDays : totalSchoolDays(db, term);
  const present = typeof ctx.presentDays === "number"
    ? ctx.presentDays
    : typeof saved?.daysPresent === "number"
    ? saved.daysPresent
    : attendanceDaysPresent(db, student.id);
  const rate = totalDays > 0 ? (present / totalDays) * 100 : 0;
  const records = db.conduct.filter((row) => row.studentId === student.id);
  const positives = records.filter((row) => row.kind === "positive").length;
  const concerns = records.filter((row) => row.kind === "concern").length;
  const clubs = db.clubMembers
    .filter((member) => member.studentId === student.id)
    .map((member) => db.clubs.find((club) => club.id === member.clubId)?.name ?? "")
    .filter(Boolean);
  // Compare SBA and examination parts on the same 0 to 100 scale.
  const withSplit = marks.filter((mark) => mark.sbaPct !== null && mark.examPct !== null);
  const sbaAvg = withSplit.length
    ? withSplit.reduce((sum, mark) => sum + (mark.sbaPct ?? 0), 0) / withSplit.length
    : null;
  const examAvg = withSplit.length
    ? withSplit.reduce((sum, mark) => sum + (mark.examPct ?? 0), 0) / withSplit.length
    : null;
  const gap = sbaAvg !== null && examAvg !== null ? sbaAvg - examAvg : 0;
  const pattern: ScorePattern = !withSplit.length
    ? "unknown"
    : gap >= 10
    ? "sba-strong"
    : gap <= -10
    ? "exam-strong"
    : "balanced";
  const strongest = marks[0];
  const weakest = marks.length > 1 ? marks[marks.length - 1] : undefined;
  const first = student.name.split(" ").filter(Boolean)[0] || student.name;
  const level = db.classes.find((c) => c.id === student.classId)?.level ?? "Basic";
  return {
    marks, average, saved, totalDays, present, rate, positives, concerns, clubs,
    sbaAvg, examAvg, pattern, strongest, weakest, first, level,
  };
}

/* ---------------- Built-in generator (no internet needed) ---------------- */

const TOP_POSITIVE = [
  "Hardworking",
  "Models Good Citizenship",
  "Self-Disciplined",
  "A Role Model for Peers",
  "Responsible Learner",
  "Demonstrates Integrity",
  "Punctual",
  "Honest and Trustworthy",
  "Shows Leadership Qualities",
  "Attentive in Class",
  "Shows Commitment to Learning",
  "A Good Ambassador of the School",
];

const FOCUS_IMPROVE = [
  "Needs to Take Schoolwork More Seriously",
  "Needs to Improve Commitment to Learning",
  "Needs to Improve Attentiveness",
  "Needs to Improve Class Participation",
  "Needs to Improve Responsibility",
];

const BEHAVIOUR_IMPROVE = [
  "Needs to Improve Self-Discipline",
  "Needs to Improve Attentiveness",
  "Needs to Improve Obedience",
  "Needs to Improve Cooperation",
  "Needs to Improve Respect for Authority",
];

const SBA_POSITIVE = [
  "Shows Commitment to Learning",
  "Responsible Learner",
  "Hardworking",
  "Diligent in School Duties",
];

const CLUB_INTERESTS = [
  "Good at football",
  "Loves singing / Choir",
  "Good at drawing and painting",
  "Active in reading club",
  "Loves helping others",
  "Good at athletics",
  "Active in cadet corps",
  "Loves dancing",
  "Active in debate club",
  "Loves gardening",
  "Good at table tennis",
  "Active in science club",
];

function hashText(text: string): number {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash;
}

/** Pick a few items from a list with the same result for the same seed. */
function pick<T>(list: T[], seed: string, count: number): T[] {
  const pool = [...list];
  const out: T[] = [];
  let state = hashText(seed) || 1;
  while (pool.length && out.length < count) {
    state = (state * 1664525 + 1013904223) >>> 0;
    out.push(pool.splice(state % pool.length, 1)[0]);
  }
  return out;
}

function interestForSubject(name: string): string {
  const text = name.toLowerCase();
  if (text.includes("math")) return "Enjoys Mathematics";
  if (text.includes("english")) return "Enjoys English Language";
  if (text.includes("science")) return "Enjoys Science";
  if (text.includes("social")) return "Enjoys Social Studies";
  if (text.includes("ict") || text.includes("computing")) return "Enjoys ICT / Computing";
  if (text.includes("religious") || text.includes("moral")) return "Enjoys Religious and Moral Education";
  if (text.includes("creative") || text.includes("art")) return "Creative and imaginative";
  if (text.includes("ghanaian") || text.includes("language")) return "Loves storytelling";
  if (text.includes("french")) return "Loves writing stories and poems";
  if (text.includes("career") || text.includes("technology")) return "Interested in technology";
  return "Passionate about learning";
}

function remarkTier(average: number): string[] {
  if (average >= 85) return ["Outstanding performance", "Brilliant and hardworking", "Excellent performance, keep it up"];
  if (average >= 70) return ["Very hardworking, keep it up", "Consistent and determined", "Shows great potential"];
  if (average >= 60) return ["Good performance, can do better", "Improving steadily", "Good effort shown"];
  if (average >= 50) return ["Fair performance", "Keep up the good work", "Working hard to improve"];
  if (average >= 40) return ["Could perform better", "Needs to work harder", "Seek extra study support"];
  return ["Poor performance, needs serious attention", "Needs to work harder", "Seek extra study support"];
}

/** Built-in AI fill. It is fast and works offline, for one student or a whole page. */
export function offlineReportFill(ctx: ReportAIContext): ReportAIFill {
  const { student, term } = ctx;
  const info = factsFor(ctx);
  const { average, rate, positives, concerns, clubs, strongest, weakest, first, sbaAvg, examAvg, pattern } = info;
  const seed = `${student.id}|${term}|${average.toFixed(1)}|${info.present}|${pattern}`;

  // Conduct requiring improvement comes first, so the positive list keeps its room.
  const improvement: string[] = [];
  if (concerns > positives) improvement.push(...pick(BEHAVIOUR_IMPROVE, `${seed}|b`, 1));
  if (rate > 0 && rate < 75) improvement.push("Needs to Improve Punctuality");
  if (average > 0 && average < 50) {
    const fromSba = sbaAvg !== null && sbaAvg < 50;
    improvement.push(
      pick(
        fromSba || pattern === "exam-strong"
          ? ["Needs to Take Schoolwork More Seriously", "Needs to Improve Commitment to Learning"]
          : FOCUS_IMPROVE,
        `${seed}|f`,
        1
      )[0]
    );
  } else if (pattern === "exam-strong" && sbaAvg !== null && sbaAvg < 60) {
    improvement.push(
      pick(
        ["Needs to Improve Class Participation", "Needs to Improve Commitment to Learning", "Needs to Show Greater Initiative"],
        `${seed}|f`,
        1
      )[0]
    );
  }

  const conduct: string[] = [];
  const addConduct = (item: string | undefined) => {
    if (item && CONDUCT_OPTIONS.includes(item) && !conduct.includes(item) && conduct.length < 4) conduct.push(item);
  };
  const positiveCount = improvement.length
    ? average >= 65
      ? 2
      : 1
    : average >= 80 || average >= 65
    ? 3
    : 2;
  if (average >= 80) pick(TOP_POSITIVE, `${seed}|c`, positiveCount).forEach(addConduct);
  else pick(CONDUCT_POSITIVE_OPTIONS, `${seed}|c`, positiveCount).forEach(addConduct);
  // Strong SBA or classwork shows effort in class.
  if (sbaAvg !== null && sbaAvg >= 70 && average >= 50) {
    addConduct(pick(SBA_POSITIVE, `${seed}|sba`, 1)[0]);
  }
  if (rate >= 95 && average >= 60) addConduct("Punctual");
  for (const item of improvement.slice(0, 2)) addConduct(item);

  const hasImprovement = conduct.some((item) => CONDUCT_IMPROVE_OPTIONS.includes(item));
  const conductComment = hasImprovement
    ? `${first} is friendly and willing to learn. More consistency in behaviour and focus will help.`
    : pattern === "sba-strong"
    ? `${first} works hard on class tasks and projects. More attention in examinations will raise the results.`
    : pattern === "exam-strong"
    ? `${first} performs well in examinations. More effort on class tasks and projects will help.`
    : average >= 70
    ? `${first} is polite, cooperative and a good example to classmates.`
    : `${first} relates well with teachers and classmates.`;

  const interests: string[] = [];
  for (const club of clubs.slice(0, 2)) if (!interests.includes(club)) interests.push(club);
  if (strongest) {
    const fromSubject = interestForSubject(strongest.name);
    if (!interests.includes(fromSubject)) interests.push(fromSubject);
  }
  for (const item of pick(CLUB_INTERESTS, `${seed}|i`, 1)) {
    if (interests.length < 3 && !interests.includes(item)) interests.push(item);
  }
  if (!interests.length) interests.push("Passionate about learning");

  // Remark choices stay inside the saved Remark list, at most two items.
  const remarkParts: string[] = [pick(remarkTier(average), `${seed}|r`, 1)[0]];
  const addRemark = (item: string) => {
    if (remarkParts.length < 2 && REMARK_OPTIONS.includes(item) && !remarkParts.includes(item)) remarkParts.push(item);
  };
  if (weakest && weakest.total < 50) {
    if (weakest.name.toLowerCase().includes("math")) addRemark("Needs extra support in Mathematics");
    else if (weakest.name.toLowerCase().includes("english")) addRemark("Needs extra support in English");
    else if (weakest.name.toLowerCase().includes("science")) addRemark("Needs extra support in Science");
    else addRemark("Seek extra study support");
  } else if (pattern === "sba-strong" && examAvg !== null && examAvg < 50) {
    addRemark("Seek extra study support");
  } else if (pattern === "exam-strong" && sbaAvg !== null && sbaAvg < 50) {
    addRemark("Must do homework regularly");
  }

  const band = average >= 80
    ? "excellent"
    : average >= 70
    ? "very good"
    : average >= 60
    ? "good"
    : average >= 50
    ? "satisfactory"
    : average >= 40
    ? "fair"
    : average > 0
    ? "weak"
    : "not yet assessed";
  const sentences: string[] = [
    average > 0
      ? `${first} has ${band} performance this term with an average of ${average.toFixed(1)}%.`
      : `${first} has no recorded scores for this term yet.`,
  ];
  if (average > 0 && pattern === "sba-strong") {
    sentences.push("Class tasks and SBA marks are stronger than exam marks. More practice with exam questions will help.");
  } else if (average > 0 && pattern === "exam-strong") {
    sentences.push("Exam marks are stronger than class tasks and SBA. More effort on class tasks and homework will help.");
  } else if (strongest && weakest) {
    sentences.push(`${first} is strongest in ${strongest.name} and needs more practice in ${weakest.name}.`);
  } else if (strongest) {
    sentences.push(`${first} does best in ${strongest.name}.`);
  }
  if (rate > 0 && rate < 75) {
    const attendance = `Attendance was ${info.present} out of ${info.totalDays} days.`;
    sentences.push(rate < 60 ? `${attendance} Regular attendance is needed.` : attendance);
  }
  sentences.push(
    average >= 80
      ? "Keep up the excellent work."
      : average >= 70
      ? "Aim even higher next term."
      : average >= 60
      ? "More effort in weaker subjects will bring higher marks."
      : average >= 50
      ? "More study at home will help."
      : average >= 40
      ? "Extra study and support are needed."
      : average > 0
      ? "Regular study and extra support are needed."
      : "Enter the term scores so the report can be completed."
  );

  const head = autoHeadteacherRemark(average, info.present, info.totalDays);
  let headExtra = "";
  if (average > 0) {
    if (hasImprovement) headExtra = " Parents should support the school to guide conduct.";
    else if (pattern === "sba-strong" && examAvg !== null && examAvg < 50) headExtra = " More practice with exam questions will help.";
    else if (pattern === "exam-strong" && sbaAvg !== null && sbaAvg < 50) headExtra = " More effort on class tasks will help.";
  }

  return {
    conduct: conduct.join(", "),
    conductComment,
    interest: interests.join(", "),
    remark: remarkParts.join("; "),
    teacherRemarks: sentences.join(" "),
    headteacherRemarks: `${head}${headExtra}`,
    source: "offline",
  };
}

/* ---------------- Live AI (optional, when connected in Shacomputec AI) ---------------- */

function parseLiveJson(reply: string): Partial<ReportAIFill> | null {
  try {
    const raw = reply.replace(/```(?:json)?/gi, "");
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const data = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
    const text = (key: string) => (typeof data[key] === "string" ? String(data[key]).trim() : "");
    const out: Partial<ReportAIFill> = {};
    const conduct = text("conduct")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => CONDUCT_OPTIONS.includes(item));
    if (conduct.length) out.conduct = [...new Set(conduct)].slice(0, 4).join(", ");
    const interest = text("interest").slice(0, 160);
    if (interest) out.interest = interest;
    const remark = text("remark").slice(0, 180);
    if (remark) out.remark = remark;
    const conductComment = text("conductComment").slice(0, 160);
    if (conductComment) out.conductComment = conductComment;
    const teacherRemarks = text("teacherRemarks").slice(0, 320);
    if (teacherRemarks) out.teacherRemarks = teacherRemarks;
    const headteacherRemarks = text("headteacherRemarks").slice(0, 240);
    if (headteacherRemarks) out.headteacherRemarks = headteacherRemarks;
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

const PATTERN_TEXT: Record<ScorePattern, string> = {
  "sba-strong": "SBA and class tasks are stronger than examinations by 10 points or more",
  "exam-strong": "Examinations are stronger than SBA and class tasks by 10 points or more",
  balanced: "SBA and examinations are close",
  unknown: "SBA split is not saved; use the term marks only",
};

/**
 * Fill conduct, interest and remarks with live AI when connected, else with the built-in generator.
 * It runs only when a teacher clicks a fill button. It never runs on page load or on save.
 */
export async function generateReportFill(ctx: ReportAIContext): Promise<ReportAIFill> {
  const offline = offlineReportFill(ctx);
  const config = loadAIConfig();
  if (!ctx.user || !hasLiveAI(config)) return offline;
  try {
    const info = factsFor(ctx);
    const saved = info.saved;
    const prompt = [
      "Write termly report-sheet entries for one student. Use simple English. Be positive but honest.",
      "Use the SBA marks, examination marks and raw scores below, with attendance, behaviour records and clubs. Fill only what the data supports.",
      "Reply with one JSON object only. No extra text.",
      'Keys: "conduct" (1 to 4 items from the Positive Conduct or Conduct Requiring Improvement lists, separated by commas), "conductComment" (one short sentence, under 120 characters), "interest" (1 to 3 items from the interest list, separated by commas), "remark" (1 or 2 items from the Remark suggestions, separated by a semicolon), "teacherRemarks" (2 or 3 short sentences, under 260 characters), "headteacherRemarks" (1 or 2 short sentences, under 180 characters).',
      "Keep every field short so the text fits on the one-page report sheet.",
      "Student facts:",
      `- Name: ${ctx.student.name}`,
      `- Class: ${ctx.db.classes.find((c) => c.id === ctx.student.classId)?.name ?? ""} (${info.level})`,
      `- Term: ${ctx.term}, Academic year: ${ctx.db.school.academicYear}`,
      `- Term average: ${info.average.toFixed(1)}%`,
      `- Subject marks and raw scores: ${info.marks.map((m) => `${m.name}: ${m.total.toFixed(1)}% | ${m.detail}`).join("; ") || "no scores yet"}`,
      `- SBA average: ${info.sbaAvg !== null ? `${info.sbaAvg.toFixed(0)}%` : "not saved"} | Exam average: ${info.examAvg !== null ? `${info.examAvg.toFixed(0)}%` : "not saved"} | Pattern: ${PATTERN_TEXT[info.pattern]}`,
      `- Attendance: ${info.present} of ${info.totalDays} days (${info.rate.toFixed(0)}%)`,
      `- Behaviour log: ${info.positives} positive records, ${info.concerns} concerns`,
      `- Clubs: ${info.clubs.join(", ") || "none"}`,
      `- Existing conduct: ${saved?.conduct || "none"}; existing interest: ${saved?.interest || "none"}; existing remark: ${saved?.remark || "none"}`,
      `Positive Conduct list: ${CONDUCT_POSITIVE_OPTIONS.join("; ")}`,
      `Conduct Requiring Improvement list: ${CONDUCT_IMPROVE_OPTIONS.join("; ")}`,
      `Interest list: ${INTEREST_OPTIONS.join("; ")}`,
      `Remark suggestions: ${REMARK_OPTIONS.join("; ")}`,
    ].join("\n");
    const reply = await askLiveAI(config, ctx.db, ctx.user, [{ role: "user", content: prompt }]);
    const live = parseLiveJson(reply);
    if (!live) return { ...offline, liveError: "The live AI reply could not be read." };
    return { ...offline, ...live, source: "live" };
  } catch (error) {
    return { ...offline, liveError: error instanceof Error ? error.message : "The live AI did not answer." };
  }
}

/** True when a saved conduct text holds at least one improvement statement. */
export function needsConductImprovement(value: string): boolean {
  return splitChoices(value).some((item) => CONDUCT_IMPROVE_OPTIONS.includes(item));
}
