import type { DB, User } from "./types";
import { askLiveAIJson, hasLiveAI, loadAIConfig } from "./shacomputec";
import type { AIDraft } from "./workAI";
import type { SchemeRow } from "./learningBank";

/** AI helpers for the examination timetable, personal timetable and scheme library. */

function parseJson(reply: string): Record<string, unknown> | null {
  try {
    const raw = reply.replace(/```(?:json)?/gi, "");
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function cleanList(value: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim().slice(0, maxChars) : ""))
    .filter(Boolean)
    .slice(0, maxItems);
}

async function withLive<T>(
  _db: DB,
  user: User | undefined,
  prompt: string,
  parse: (reply: string) => T | null,
  fallback: T
): Promise<AIDraft<T>> {
  const config = loadAIConfig();
  if (!user || !hasLiveAI(config)) return { value: fallback, source: "offline" };
  try {
    const reply = await askLiveAIJson(config, prompt);
    const value = parse(reply);
    if (!value) return { value: fallback, source: "offline", liveError: "The live AI reply could not be read." };
    return { value, source: "live" };
  } catch (error) {
    return {
      value: fallback,
      source: "offline",
      liveError: error instanceof Error ? error.message : "The live AI did not answer.",
    };
  }
}

/* ---------------- Examination timetable ---------------- */

export interface ExamPlanPaper {
  subject: string;
  date: string;
  start: string;
  duration: number;
  venue: string;
}

function isoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function nextSchoolDay(date: Date): Date {
  const next = new Date(date);
  while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1);
  return next;
}

function addMinutes(time: string, minutes: number): string {
  const [h, m] = time.split(":").map((n) => Number(n) || 0);
  const total = h * 60 + m + minutes;
  const hh = Math.floor((total % 1440) / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function fallbackExamPapers(input: {
  subjects: string[];
  startDate: string;
  days: number;
  startTime: string;
  duration: number;
  venue: string;
  papersPerDay: number;
}): ExamPlanPaper[] {
  const papers: ExamPlanPaper[] = [];
  if (!input.subjects.length) return papers;
  const perDay = Math.max(1, Math.min(3, input.papersPerDay || 2));
  const start = /^\d{4}-\d{2}-\d{2}$/.test(input.startDate) ? new Date(`${input.startDate}T00:00:00`) : new Date();
  let day = nextSchoolDay(start);
  let index = 0;
  let dayCount = 0;
  while (index < input.subjects.length && dayCount < Math.max(1, input.days) * 3) {
    for (let slot = 0; slot < perDay && index < input.subjects.length; slot += 1) {
      const startTime = addMinutes(input.startTime || "08:30", slot * (input.duration + 30));
      papers.push({
        subject: input.subjects[index],
        date: isoDate(day),
        start: slot === 0 ? input.startTime || "08:30" : startTime,
        duration: Math.max(15, input.duration || 90),
        venue: input.venue.trim() || "Classroom",
      });
      index += 1;
    }
    dayCount += 1;
    day = nextSchoolDay(new Date(day.getTime() + 86400000));
  }
  return papers;
}

export async function draftExamTimetable(
  db: DB,
  user: User | undefined,
  input: {
    className: string;
    subjects: string[];
    startDate: string;
    days: number;
    startTime: string;
    duration: number;
    venue: string;
    papersPerDay: number;
    fallback: ExamPlanPaper[];
  }
): Promise<AIDraft<{ papers: ExamPlanPaper[]; note: string }>> {
  const fallback = { papers: input.fallback, note: "" };
  if (!input.subjects.length) return { value: fallback, source: "offline" };
  const prompt = [
    "Make an examination timetable for one class in a Ghanaian school. Use simple English.",
    'Reply with one JSON object only: {"note":"...","papers":[{"subject":"...","date":"YYYY-MM-DD","start":"HH:MM","duration":90,"venue":"..."}]}.',
    `School: ${db.school.name}. Class: ${input.className}. Term: ${db.school.term}.`,
    `Subjects: ${input.subjects.join(", ")}.`,
    `Start date: ${input.startDate}. School days to use: ${input.days}. First paper starts at ${input.startTime}. Each paper takes ${input.duration} minutes. Venue: ${input.venue}. Up to ${input.papersPerDay} papers in one day.`,
    "Rules: use every subject exactly once. Do not put papers on Saturday or Sunday. Give at least 30 minutes between two papers on the same day. Put core subjects such as English and Mathematics early in the week. Keep the given duration, start time and venue. The note is one short sentence for the teacher.",
  ].join("\n");
  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data || !Array.isArray(data.papers)) return null;
      const lookup = new Map(input.subjects.map((s) => [s.toLowerCase(), s]));
      const papers: ExamPlanPaper[] = [];
      const seen = new Set<string>();
      for (const raw of data.papers) {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
        const item = raw as Record<string, unknown>;
        const name = String(item.subject ?? "").trim();
        const subject = lookup.get(name.toLowerCase());
        const date = String(item.date ?? "").trim();
        if (!subject || !/^\d{4}-\d{2}-\d{2}$/.test(date) || seen.has(subject)) continue;
        const start = /^\d{2}:\d{2}$/.test(String(item.start ?? "")) ? String(item.start) : input.startTime;
        const duration = Math.max(15, Math.min(300, Number(item.duration) || input.duration));
        const venue = String(item.venue ?? input.venue).trim().slice(0, 60) || input.venue;
        papers.push({ subject, date, start, duration, venue });
        seen.add(subject);
      }
      // Add any subject the AI left out, so the timetable is complete.
      for (const subject of input.subjects) {
        if (!seen.has(subject)) {
          const missing = fallbackExamPapers({ ...input, subjects: [subject] })[0];
          if (missing) papers.push(missing);
        }
      }
      if (!papers.length) return null;
      papers.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
      const note = typeof data.note === "string" ? data.note.trim().slice(0, 240) : "";
      return { papers, note };
    },
    fallback
  );
}

/* ---------------- My timetable weekly plan ---------------- */

export interface MyTimetablePlanDraft {
  summary: string;
  tips: string[];
}

export async function draftMyTimetablePlan(
  db: DB,
  user: User | undefined,
  input: { className: string; role: string; entries: { day: string; period: number; subject: string; teacher: string }[] }
): Promise<AIDraft<MyTimetablePlanDraft>> {
  const busy: Record<string, number> = {};
  for (const entry of input.entries) busy[entry.day] = (busy[entry.day] ?? 0) + 1;
  const busiest = Object.entries(busy).sort((a, b) => b[1] - a[1])[0];
  const fallback: MyTimetablePlanDraft = {
    summary: input.entries.length
      ? `${input.className}: ${input.entries.length} periods are set in the week${busiest ? `, with the busiest day on ${busiest[0]} (${busiest[1]} periods)` : ""}. This short plan helps you prepare and use free periods well.`
      : `${input.className} has no timetable periods yet. Open Timetable to set the subjects, then ask AI for a plan again.`,
    tips: [
      busiest ? `Prepare the ${busiest[0]} lessons on the day before.` : "Set the class timetable first.",
      "Use free periods for marking and for preparing the next lesson.",
      input.role === "teacher" ? "Check your subject periods and tell the timetable officer about any clash early." : "Check for teacher clashes before you publish the class timetable.",
      "Keep one folder for lesson notes and one for assessment records.",
    ],
  };
  if (!input.entries.length) return { value: fallback, source: "offline" };
  const prompt = [
    "Write a short weekly work plan for a teacher from their timetable. Use simple English.",
    'Reply with one JSON object only: {"summary":"...","tips":["..."]}.',
    `School: ${db.school.name}. Role: ${input.role}. Class: ${input.className}. Term: ${db.school.term}.`,
    `Timetable rows: ${input.entries.map((e) => `${e.day} period ${e.period}: ${e.subject}${e.teacher ? ` (${e.teacher})` : ""}`).join("; ")}.`,
    "Give a one-sentence summary and 3 practical tips for preparation, free periods and checking clashes. Do not invent facts.",
  ].join("\n");
  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const summary = typeof data.summary === "string" ? data.summary.trim().slice(0, 360) : "";
      const tips = cleanList(data.tips, 5, 220);
      if (!summary) return null;
      return { summary, tips: tips.length ? tips : fallback.tips };
    },
    fallback
  );
}

/* ---------------- Scheme of work ---------------- */

export async function draftSchemeRows(
  db: DB,
  user: User | undefined,
  input: {
    className: string;
    subjectName: string;
    term: number;
    weeks: number;
    sampleText?: string;
    fallback: SchemeRow[];
  }
): Promise<AIDraft<{ rows: SchemeRow[] }>> {
  const prompt = [
    "Write a termly scheme of work (scheme of learning) for a Ghanaian school. Use the GES / NaCCA format. Use simple English.",
    'Reply with one JSON object only: {"rows":[{"week":1,"strand":"...","subStrand":"...","contentStandard":"...","indicator":"...","resources":"...","assessment":"..."}]}.',
    `School: ${db.school.name}. Class: ${input.className}. Subject: ${input.subjectName}. Term: ${input.term}. Number of weeks: ${input.weeks}.`,
    "Write one row for each week. Weeks 1 to the last teaching week cover the term's work in a sensible order. The last one or two weeks are revision and examination. Strand and sub-strand must fit the class and subject. If you are not sure of an official NaCCA code, write the standard or indicator in words with no code. Never invent a code. Give short resources and one assessment activity per week.",
    input.sampleText?.trim() ? `Use this uploaded sample scheme as a guide for the format and level:\n${input.sampleText.slice(0, 6000)}` : "",
  ].filter(Boolean).join("\n");
  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data || !Array.isArray(data.rows)) return null;
      const rows: SchemeRow[] = [];
      data.rows.forEach((raw, i) => {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
        const item = raw as Record<string, unknown>;
        const week = Number(item.week) || i + 1;
        const strand = typeof item.strand === "string" ? item.strand.trim().slice(0, 120) : "";
        const subStrand = typeof item.subStrand === "string" ? item.subStrand.trim().slice(0, 120) : typeof item.sub_strand === "string" ? item.sub_strand.trim().slice(0, 120) : "";
        const contentStandard = typeof item.contentStandard === "string" ? item.contentStandard.trim().slice(0, 240) : typeof item.content_standard === "string" ? item.content_standard.trim().slice(0, 240) : "";
        const indicator = typeof item.indicator === "string" ? item.indicator.trim().slice(0, 280) : "";
        const resources = typeof item.resources === "string" ? item.resources.trim().slice(0, 200) : "";
        const assessment = typeof item.assessment === "string" ? item.assessment.trim().slice(0, 220) : "";
        if (!strand && !subStrand && !indicator) return;
        rows.push({ week, strand, subStrand, contentStandard, indicator, resources, assessment });
      });
      rows.sort((a, b) => a.week - b.week);
      return rows.length >= Math.min(3, input.weeks) ? { rows: rows.slice(0, 16) } : null;
    },
    { rows: input.fallback }
  );
}
