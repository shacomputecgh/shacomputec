import type { DB, User } from "./types";
import { attendanceRate, balanceFor, classNameById, studentsInClass } from "./store";
import { termDatesFor } from "./conduct";
import { askLiveAI, askLiveAIJson, hasLiveAI, loadAIConfig } from "./shacomputec";

/**
 * Short AI helpers for everyday school text: notices, guardian messages,
 * behaviour notes, comment-bank comments and homework.
 * Each one runs only when the user clicks a button.
 * It uses live AI when connected in Shacomputec AI, else the built-in templates.
 */
export interface AIDraft<T> {
  value: T;
  source: "live" | "offline";
  /** Set when live AI was connected but did not answer. The built-in draft is used instead. */
  liveError?: string;
}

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

async function withLive<T>(
  db: DB,
  user: User | undefined,
  prompt: string,
  parse: (reply: string) => T | null,
  fallback: T,
  images: string[] = []
): Promise<AIDraft<T>> {
  const config = loadAIConfig();
  if (!user || !hasLiveAI(config)) return { value: fallback, source: "offline" };
  try {
    let reply: string;
    if (images.length) {
      try {
        reply = await askLiveAIJson(config, prompt, images);
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        // Some connected AIs cannot read pictures. Try again with the sample text only.
        if (/(400|415|422|image|vision|multimodal|not support|unsupported)/i.test(message)) {
          reply = await askLiveAI(config, db, user, [{ role: "user", content: prompt }]);
        } else {
          throw err;
        }
      }
    } else {
      reply = await askLiveAI(config, db, user, [{ role: "user", content: prompt }]);
    }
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

function schoolDates(db: DB) {
  const saved = termDatesFor(db, db.school.term);
  return {
    vacation: saved?.vacationDate?.trim() || db.school.vacationDate?.trim() || "",
    nextTerm: saved?.nextTermDate?.trim() || db.school.nextTermDate?.trim() || "",
  };
}

function capitalize(text: string): string {
  const clean = text.trim();
  return clean ? clean[0].toUpperCase() + clean.slice(1) : clean;
}

function datesLine(vacation: string, nextTerm: string): string {
  if (!vacation && !nextTerm) return "";
  if (vacation && nextTerm) return ` School closes on ${vacation} and reopens on ${nextTerm}.`;
  if (vacation) return ` School closes on ${vacation}.`;
  return ` School reopens on ${nextTerm}.`;
}

/* ---------------- Notices ---------------- */

export interface NoticeDraft {
  title: string;
  body: string;
}

export async function draftNotice(db: DB, user: User | undefined, topicInput: string): Promise<AIDraft<NoticeDraft>> {
  const topic = topicInput.trim();
  const words = topic.toLowerCase();
  const school = db.school;
  const { vacation, nextTerm } = schoolDates(db);
  const when = datesLine(vacation, nextTerm);

  const fallback: NoticeDraft = (() => {
    if (/exam|test|assessment/.test(words)) {
      return {
        title: topic || "End-of-term examinations",
        body: `Dear parents and guardians, ${school.name} will write end-of-term examinations this term. Please help your child to revise at home and come to school early each day. Report cards will be ready after the examinations.${when} Thank you.`,
      };
    }
    if (/meeting|pta|assembly|gathering/.test(words)) {
      return {
        title: topic || "General meeting for parents and guardians",
        body: `Dear parents and guardians, ${school.name} invites you to a general meeting this term. Please attend and share your views on how we can help our pupils to learn better.${when} Thank you.`,
      };
    }
    if (/fee|fees|payment|levy|arrears/.test(words)) {
      return {
        title: topic || "School fees reminder",
        body: `Dear parents and guardians, please check the school fees balance of your child at the school office and make a payment this term. Prompt payment helps the school to run well and to serve our pupils better.${when} Thank you.`,
      };
    }
    if (/vacation|holiday|reopen|reopening|closing|close/.test(words)) {
      return {
        title: topic || `Vacation and reopening dates for Term ${school.term}`,
        body: `Dear parents and guardians, this is to remind you about the school calendar for Term ${school.term}, ${school.academicYear}.${when || " Please contact the school office for the exact dates."} Please help your child to read and revise at home during the holiday. Thank you.`,
      };
    }
    if (/sport|sports|games|athletics|football|festival/.test(words)) {
      return {
        title: topic || "School sports and games",
        body: `Dear parents and guardians, pupils of ${school.name} will take part in sports and games this term. Please encourage your child to take part and to dress in the school sports wear on the day.${when} Thank you.`,
      };
    }
    if (/admission|enrol|enroll|enrolment|enrollment/.test(words)) {
      return {
        title: topic || "Admission is open",
        body: `Dear parents and guardians, admission into ${school.name} is open for the new academic year. Please visit the school office or the school website for the online admission form and the list of requirements. Thank you.`,
      };
    }
    if (/health|immun|medical|clinic|sick/.test(words)) {
      return {
        title: topic || "School health notice",
        body: `Dear parents and guardians, the school will hold a health check for pupils this term. Please tell the class teacher about any health problem or medicine your child needs.${when} Thank you.`,
      };
    }
    const title = topic || `Notice from ${school.name}`;
    return {
      title,
      body: `Dear parents, guardians and pupils, ${title}. This is an important message from ${school.name} for Term ${school.term}, ${school.academicYear}.${when} Please contact the school office if you need more information. Thank you.`,
    };
  })();

  const prompt = [
    "Write a short school notice for parents, guardians and pupils. Use simple English. Under 90 words.",
    "Reply with one JSON object only: {\"title\": \"...\", \"body\": \"...\"}.",
    `School: ${school.name}, ${school.district || ""} ${school.region || ""}. Term: ${school.term}. Academic year: ${school.academicYear}.`,
    `Dates: vacation date ${vacation || "not set"}; next term begins ${nextTerm || "not set"}.`,
    `Topic from the user: ${topic || "general school notice"}.`,
  ].join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const body = typeof data.body === "string" ? data.body.trim().slice(0, 900) : "";
      if (!body) return null;
      const title = typeof data.title === "string" ? data.title.trim().slice(0, 110) : "";
      return { title: topic || title || fallback.title, body };
    },
    fallback
  );
}

/* ---------------- Guardian messages ---------------- */

export async function draftGuardianMessage(
  db: DB,
  user: User | undefined,
  input: { classId: string; channel: string }
): Promise<AIDraft<{ body: string }>> {
  const pupils = studentsInClass(db, input.classId);
  const className = classNameById(db, input.classId, "the class");
  const term = db.school.term;
  const { vacation, nextTerm } = schoolDates(db);
  const owed = pupils.filter((pupil) => balanceFor(db, pupil, term) > 0).length;
  const rate = Math.round(attendanceRate(db, pupils.map((pupil) => pupil.id)));
  const when = datesLine(vacation, nextTerm);

  let fallbackBody: string;
  if (!pupils.length) {
    fallbackBody = `Dear parent or guardian, please contact ${db.school.name} about your child in ${className}. Thank you.`;
  } else if (owed > 0) {
    fallbackBody = `Dear parent or guardian, our records show that school fees for ${owed === 1 ? "one pupil" : `${owed} pupils`} in ${className} are not fully paid for Term ${term}. Please visit the school office to check the balance and make a payment. Thank you. ${db.school.name}`;
  } else if (rate > 0 && rate < 80) {
    fallbackBody = `Dear parent or guardian, attendance in ${className} was ${rate}% this term. Please help your child to come to school every day and on time. Regular attendance helps learning. Thank you. ${db.school.name}`;
  } else {
    fallbackBody = `Dear parent or guardian, thank you for your support this term.${when || " Please check the school calendar for the vacation date."} Please help your child to read and revise at home during the holiday. ${db.school.name}`;
  }

  const prompt = [
    "Write a short message from a school to the parents and guardians of one class. Use simple English. Under 60 words.",
    "Reply with one JSON object only: {\"body\": \"...\"}.",
    `School: ${db.school.name}. Class: ${className}. Term: ${term}. Channel: ${input.channel}.`,
    `Pupils in class: ${pupils.length}. Pupils with unpaid fees: ${owed}. Attendance rate: ${rate}%.`,
    `Vacation date: ${vacation || "not set"}. Next term begins: ${nextTerm || "not set"}.`,
    "Be polite. Do not invent amounts, dates or names.",
  ].join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      const body = data && typeof data.body === "string" ? data.body.trim().slice(0, 420) : "";
      return body ? { body } : null;
    },
    { body: fallbackBody }
  );
}

/* ---------------- Behaviour log note ---------------- */

export async function draftConductNote(
  db: DB,
  user: User | undefined,
  input: { studentId: string; category: string; kind: string }
): Promise<AIDraft<{ note: string }>> {
  const pupil = db.students.find((student) => student.id === input.studentId);
  const name = pupil?.name ?? "The pupil";
  const first = name.split(" ").filter(Boolean)[0] || name;
  const notes: Record<string, string> = {
    "Helping others": `${first} helped a classmate with classwork today.`,
    "Answering questions": `${first} answered questions well during the lesson.`,
    "Neat work": `${first} wrote neat and complete classwork.`,
    "Late to class": `${first} came to class late today.`,
    "Homework not done": `${first} did not do the homework.`,
    "Uniform": `${first} came to school without the full uniform.`,
    "Fighting": `${first} quarrelled with a classmate during break.`,
    "Noise making": `${first} made noise during the lesson.`,
  };
  const fallback = { note: notes[input.category] ?? `${first}: ${input.category}.` };

  const prompt = [
    "Write one short note for a school behaviour log. Use simple English. Under 120 characters. One sentence.",
    "Reply with one JSON object only: {\"note\": \"...\"}.",
    `Pupil: ${name}. Class: ${classNameById(db, pupil?.classId, "unknown")}.`,
    `Category: ${input.category}. Type: ${input.kind === "positive" ? "good conduct" : "conduct concern"}.`,
    "Use the facts given. Do not invent events.",
  ].join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      const note = data && typeof data.note === "string" ? data.note.trim().slice(0, 180) : "";
      return note ? { note } : null;
    },
    fallback
  );
}

/* ---------------- Report comment bank ---------------- */

const COMMENT_TEMPLATES: Record<string, string[]> = {
  Excellent: [
    "An excellent result this term. Keep up the hard work.",
    "Outstanding performance. A good example to classmates.",
    "Very hardworking and consistent. Aim even higher.",
    "Brilliant work. Continue to read and practise at home.",
  ],
  Good: [
    "A good result this term. More effort will bring higher marks.",
    "Works well in class. Pay more attention to weaker subjects.",
    "Good progress. Keep up the steady effort.",
    "Shows good understanding. Revise regularly to improve.",
  ],
  Average: [
    "Fair result this term. More study at home will help.",
    "Satisfactory progress. Give more attention to classwork.",
    "Can do better with regular practice and revision.",
    "Shows some effort. Focus more during lessons.",
  ],
  Weak: [
    "Needs to work harder this term. Extra study is needed.",
    "Results need improvement. Regular practice will help.",
    "Needs more attention in class and at home.",
    "Weak result. Please give extra support with schoolwork.",
  ],
};

export async function draftComment(
  db: DB,
  user: User | undefined,
  band: string
): Promise<AIDraft<{ text: string }>> {
  const bandKey = COMMENT_TEMPLATES[band] ? band : "Good";
  const pool = COMMENT_TEMPLATES[bandKey];
  const existing = new Set(
    db.comments.filter((comment) => comment.band === bandKey).map((comment) => comment.text.trim().toLowerCase())
  );
  const fresh = pool.filter((text) => !existing.has(text.toLowerCase()));
  const fallback = { text: (fresh.length ? fresh : pool)[0] };

  const prompt = [
    "Write one short comment for a school report card. Use simple English. Under 110 characters. One or two sentences.",
    "Reply with one JSON object only: {\"text\": \"...\"}.",
    `Band: ${bandKey}. School: ${db.school.name}.`,
    "Do not use a pupil name. Make it general so any pupil in this band can use it.",
  ].join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      const text = data && typeof data.text === "string" ? data.text.trim().slice(0, 180) : "";
      return text ? { text } : null;
    },
    fallback
  );
}

/* ---------------- Homework ---------------- */

export async function draftHomework(
  db: DB,
  user: User | undefined,
  input: { classId: string; subjectId: string; title: string }
): Promise<AIDraft<{ title: string; detail: string }>> {
  const className = classNameById(db, input.classId, "the class");
  const subject = db.subjects.find((item) => item.id === input.subjectId)?.name ?? "the subject";
  const topic = input.title.trim();
  const fallbackTitle = topic || `${subject} revision exercise`;
  const fallback = {
    title: fallbackTitle,
    detail: `Do the exercises on ${fallbackTitle.toLowerCase()}. Show all your working in your exercise book. Ask your guardian to sign the work before you submit it.`,
  };

  const prompt = [
    "Write a short homework task for one school class. Use simple English.",
    "Reply with one JSON object only: {\"title\": \"...\", \"detail\": \"...\"}.",
    `Class: ${className}. Subject: ${subject}. School: ${db.school.name}. Term: ${db.school.term}.`,
    `Topic from the teacher: ${topic || "revision of this term's work"}.`,
    "Keep the title under 8 words and the instructions under 40 words.",
  ].join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const detail = typeof data.detail === "string" ? data.detail.trim().slice(0, 300) : "";
      if (!detail) return null;
      const title = typeof data.title === "string" ? data.title.trim().slice(0, 90) : "";
      return { title: topic || title || fallbackTitle, detail };
    },
    fallback
  );
}

/* ---------------- Admission settings and review notes ---------------- */

export type AdmissionTextKind = "requirements" | "instructions" | "offerNote" | "reviewNote";

export async function draftAdmissionText(
  db: DB,
  user: User | undefined,
  input: {
    level: "basic" | "shs";
    kind: AdmissionTextKind;
    academicYear?: string;
    status?: string;
    current?: string;
    applicant?: string;
  }
): Promise<AIDraft<{ text: string }>> {
  const levelName = input.level === "shs" ? "Senior High School (SHS 1 to 3)" : "Basic School (KG to Basic 9)";
  const year = input.academicYear?.trim() || db.school.academicYear;
  let fallbackText: string;
  if (input.kind === "requirements") {
    fallbackText = input.level === "shs"
      ? "1. BECE result slip or school placement letter.\n2. Birth certificate.\n3. Recent passport photograph.\n4. Junior high school report card.\n5. Parent or guardian phone number and address."
      : "1. Birth certificate or birth record.\n2. Recent passport photograph.\n3. Previous school report card (for Basic 2 to Basic 9).\n4. Transfer certificate (for pupils from another school).\n5. Parent or guardian phone number and address.";
  } else if (input.kind === "instructions") {
    fallbackText = "Use the online form to apply. Fill every required field and upload clear photographs or PDF files of the documents. Check your name, date of birth and phone number before you submit. You will get a reference number after you submit. Keep the reference number to check your status or to send corrections.";
  } else if (input.kind === "offerNote") {
    fallbackText = input.level === "shs"
      ? "Report to the school office on the reporting date with this letter, your birth certificate, your BECE result slip or placement letter and two passport photographs. Boarding students should bring the items on the prospectus list."
      : "Report to the school office on the reporting date with this letter, the birth certificate and two passport photographs. Keep the admission letter safe for your records.";
  } else {
    const status = input.status || "Under Review";
    if (status === "Corrections Requested") {
      fallbackText = "Please check the details on your form and upload clear copies of the documents needed for admission. Send them again with the same reference number. Contact the school office if you need help.";
    } else if (status === "Approved") {
      fallbackText = "Your application is approved. Download the admission letter and report to the school office on the reporting date with the documents listed in the letter.";
    } else if (status === "Rejected") {
      fallbackText = "Thank you for your application. The school cannot offer a place at this time. Please contact the school office for more information.";
    } else if (status === "Waitlist") {
      fallbackText = "Your application is on the waiting list. The school will contact you if a place becomes available.";
    } else {
      fallbackText = "Your application has been received. The school is reviewing it and will contact you about the next step.";
    }
  }

  const fieldLabel: Record<AdmissionTextKind, string> = {
    requirements: "admission requirements list for the online portal",
    instructions: "application instructions for the online portal",
    offerNote: "short note at the end of the admission letter",
    reviewNote: "short note for the applicant in the application review",
  };
  const prompt = [
    `Write the ${fieldLabel[input.kind]} for a school admissions office. Use simple English.`,
    input.kind === "requirements" ? "Use a numbered list. 4 to 6 short items." : "Under 70 words. Clear and polite.",
    "Reply with one JSON object only: {\"text\": \"...\"}.",
    `School: ${db.school.name}. Level: ${levelName}. Academic year: ${year}.`,
    input.applicant ? `Applicant: ${input.applicant}.` : "",
    input.status ? `Admission status: ${input.status}.` : "",
    input.current?.trim() ? `Current text to improve: ${input.current.trim()}` : "",
    "Use only likely school admission facts. Do not promise a place or invent fees or dates.",
  ].filter(Boolean).join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      const text = data && typeof data.text === "string" ? data.text.trim().slice(0, 1200) : "";
      return text ? { text } : null;
    },
    { text: fallbackText }
  );
}

/* ---------------- Attendance summary ---------------- */

export async function draftAttendanceSummary(
  db: DB,
  user: User | undefined,
  input: { classId: string; date?: string }
): Promise<AIDraft<{ text: string }>> {
  const pupils = studentsInClass(db, input.classId);
  const className = classNameById(db, input.classId, "the class");
  const ids = new Set(pupils.map((pupil) => pupil.id));
  const rows = db.attendance.filter((row) => ids.has(row.studentId));
  const dates = [...new Set(rows.map((row) => row.date))];
  const present = rows.filter((row) => row.status !== "absent").length;
  const rate = rows.length ? Math.round((present / rows.length) * 100) : 0;
  const day = input.date ? rows.filter((row) => row.date === input.date) : [];
  const dayAbsent = day.filter((row) => row.status === "absent").length;
  const dayLate = day.filter((row) => row.status === "late").length;
  const dayPresent = day.length - dayAbsent;
  const absentCounts = new Map<string, number>();
  for (const row of rows) {
    if (row.status === "absent") absentCounts.set(row.studentId, (absentCounts.get(row.studentId) ?? 0) + 1);
  }
  const frequent = [...absentCounts.values()].filter((count) => count >= 3).length;
  const dateText = input.date
    ? new Date(`${input.date}T00:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : "";

  let fallbackText: string;
  if (!rows.length) {
    fallbackText = `No attendance has been saved for ${className} yet. Save a register first.`;
  } else if (input.date && !day.length) {
    fallbackText = `No register is saved for ${className} on ${dateText}. Overall attendance is ${rate}% across ${dates.length} marked ${dates.length === 1 ? "day" : "days"}.`;
  } else {
    const parts = [`${className}: attendance is ${rate}% across ${dates.length} marked ${dates.length === 1 ? "day" : "days"}.`];
    if (day.length) parts.push(`On ${dateText}: ${dayPresent} present, ${dayLate} late, ${dayAbsent} absent.`);
    if (rate < 80) parts.push("Attendance is low. Follow up with guardians.");
    else if (rate >= 95) parts.push("Attendance is strong. Keep it up.");
    if (frequent) parts.push(`${frequent} ${frequent === 1 ? "pupil has" : "pupils have"} missed 3 or more days.`);
    fallbackText = parts.join(" ");
  }

  const prompt = [
    "Write a short attendance summary for a class teacher. Use simple English. Under 50 words.",
    "Reply with one JSON object only: {\"text\": \"...\"}.",
    `School: ${db.school.name}. Class: ${className}. Term: ${db.school.term}.`,
    `Marked days: ${dates.length}. Pupils: ${pupils.length}. Attendance rate: ${rate}%.`,
    input.date ? `On ${dateText}: ${dayPresent} present, ${dayLate} late, ${dayAbsent} absent.` : "",
    `Pupils with 3 or more absences: ${frequent}.`,
    "Give one clear action for the teacher if attendance is low. Do not invent facts.",
  ].filter(Boolean).join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      const text = data && typeof data.text === "string" ? data.text.trim().slice(0, 500) : "";
      return text ? { text } : null;
    },
    { text: fallbackText }
  );
}

/** Capitalise a short text for a button message or heading. */
export function plainTitle(text: string): string {
  return capitalize(text);
}

/* ---------------- Shared helpers for the AI helpers below ---------------- */

function cleanList(value: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim().slice(0, maxChars) : ""))
    .filter(Boolean)
    .slice(0, maxItems);
}

function parseText(reply: string): { text: string } | null {
  const data = parseJson(reply);
  const text = data && typeof data.text === "string" ? data.text.trim().slice(0, 900) : "";
  return text ? { text } : null;
}

/* ---------------- Lesson plan (AI Teacher Assistant) ---------------- */

export interface LessonPlanTable {
  title?: string;
  headers: string[];
  rows: string[][];
}

export interface LessonPlanSection {
  heading: string;
  lines: string[];
  tables: LessonPlanTable[];
  /** Index of a sample picture to show in this section, if any. */
  image?: number;
  /** Short search text for a picture to fetch from the web when the lesson needs one. */
  imagePrompt?: string;
}

export interface LessonPlanDraft {
  objectives: string[];
  steps: string[];
  /** Title copied from the sample plan. */
  title?: string;
  /** The small line under the title in the sample (for example school name and term). */
  subtitle?: string;
  /** Short label/value pairs copied from the sample header. */
  meta?: { label: string; value: string }[];
  /** Full sample structure with headings, lines and tables. */
  sections?: LessonPlanSection[];
  /** Index of a sample picture to show at the top of the plan, if any. */
  image?: number;
  /** Short search text for a picture to fetch from the web when the lesson needs one. */
  imagePrompt?: string;
}

function cleanCell(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, 260);
}

function parseLessonTables(value: unknown): LessonPlanTable[] {
  if (!Array.isArray(value)) return [];
  const out: LessonPlanTable[] = [];
  for (const raw of value.slice(0, 4)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    const rawHeaders = Array.isArray(item.headers)
      ? item.headers
      : Array.isArray(item.columns)
        ? item.columns
        : [];
    let headers = rawHeaders.map(cleanCell).slice(0, 8);
    let rows = Array.isArray(item.rows)
      ? item.rows
          .filter((row): row is unknown[] => Array.isArray(row))
          .map((row) => row.map(cleanCell).slice(0, 8))
          .filter((row) => row.some(Boolean))
          .slice(0, 24)
      : [];
    if (!headers.some(Boolean) && rows.length) headers = rows.shift() ?? [];
    if (!headers.some(Boolean) && !rows.length) continue;
    const width = headers.length;
    if (width > 0) {
      rows = rows.map((row) => (row.length >= width ? row.slice(0, width) : [...row, ...Array(width - row.length).fill("")]));
    }
    const title = typeof item.title === "string" ? item.title.trim().slice(0, 160) : "";
    out.push({ ...(title ? { title } : {}), headers, rows });
  }
  return out;
}

function parseLessonSections(value: unknown): LessonPlanSection[] {
  if (!Array.isArray(value)) return [];
  const out: LessonPlanSection[] = [];
  for (const raw of value.slice(0, 14)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const item = raw as Record<string, unknown>;
    const heading = cleanCell(item.heading ?? item.title ?? item.section).slice(0, 140);
    const linesSource = item.lines ?? item.content ?? item.body;
    const lineItems = typeof linesSource === "string" ? linesSource.split(/\n+/).map((s) => s.trim()) : linesSource;
    const lines = cleanList(lineItems, 20, 500);
    const tables = parseLessonTables(item.tables ?? (item.table ? [item.table] : []));
    const image = typeof item.image === "number" && Number.isFinite(item.image) ? Math.max(0, Math.floor(item.image)) : undefined;
    const imagePrompt = typeof item.imagePrompt === "string" ? item.imagePrompt.trim().slice(0, 120) : undefined;
    if (!heading && !lines.length && !tables.length && image === undefined) continue;
    // A section may have no heading, when the sample has a table straight after another section.
    out.push({ heading, lines, tables, ...(image !== undefined ? { image } : {}), ...(imagePrompt ? { imagePrompt } : {}) });
  }
  return out;
}

/** Lower-case letters and numbers only, so headings compare across spacing and punctuation. */
function plainKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function draftLessonPlan(
  db: DB,
  user: User | undefined,
  input: {
    className: string;
    subject: string;
    topic: string;
    /** Smaller part of the topic for this lesson, if any. */
    subTopic?: string;
    /** User-filled meta value: week ending date. */
    weekEnding?: string;
    /** User-filled meta value: day of the week. */
    day?: string;
    /** User-filled meta value: lesson duration. */
    duration?: string;
    /** User-filled meta value: strand. */
    strand?: string;
    /** User-filled meta value: class size. */
    classSize?: string;
    /** User-filled meta value: sub strand. */
    subStrand?: string;
    /** School stage: basic (KG to JHS) or shs (SHS 1 to 3). */
    stage?: "basic" | "shs";
    fallback: LessonPlanDraft;
    /** Text of the teacher's sample lesson plan. */
    sampleText?: string;
    /** Page or picture images of the sample lesson plan. */
    sampleImages?: string[];
  }
): Promise<AIDraft<LessonPlanDraft>> {
  const topic = input.topic.trim() || `${input.subject} revision`;
  const subTopic = (input.subTopic ?? "").trim();
  const weekEnding = (input.weekEnding ?? "").trim();
  const day = (input.day ?? "").trim();
  const duration = (input.duration ?? "").trim();
  const strand = (input.strand ?? "").trim();
  const classSize = (input.classSize ?? "").trim();
  const subStrand = (input.subStrand ?? "").trim();
  // User-filled meta values. When one is given, the plan must use it exactly.
  const metaLines: string[] = [];
  if (weekEnding) metaLines.push(`Week Ending: ${weekEnding}`);
  if (day) metaLines.push(`DAY: ${day}`);
  if (duration) metaLines.push(`Duration: ${duration}`);
  if (strand) metaLines.push(`Strand: ${strand}`);
  if (input.className) metaLines.push(`Class: ${input.className}`);
  if (classSize) metaLines.push(`Class Size: ${classSize}`);
  if (subStrand) metaLines.push(`Sub Strand: ${subStrand}`);
  if (input.subject) metaLines.push(`Subject: ${input.subject}`);
  const metaBlock = metaLines.length ? `User-filled meta values (use these exact values in the plan header; do not change them): ${metaLines.join(" | ")}.` : "";
  const sampleText = (input.sampleText ?? "").trim();
  const sampleImages = (input.sampleImages ?? []).filter(Boolean).slice(0, 4);
  const hasSample = Boolean(sampleText || sampleImages.length);
  // GES classes: SHS uses "students". Basic school uses "pupils".
  const isShs = input.stage === "shs";
  const learners = isShs ? "students" : "pupils";
  const stageText = isShs ? "Senior High School (SHS 1 to 3)" : "Basic school (KG to JHS)";
  const prompt = hasSample
    ? [
        "Copy the teacher's sample lesson plan format exactly. Use simple English. The plan is for a Ghana Education Service (GES) school.",
        "The attached pictures are pages or pictures of the sample. Copy its visual design: heading style and order, section names, boxes, tables, columns, column headings, row labels and overall layout.",
        'Reply with one JSON object only: {"title":"...","subtitle":"...","meta":[{"label":"...","value":"..."}],"objectives":["..."],"steps":["..."],"sections":[{"heading":"...","lines":["..."],"tables":[{"title":"...","headers":["..."],"rows":[["..."]]}]}]}.',
        `School: ${db.school.name}. Term: ${db.school.term}. Academic year: ${db.school.academicYear}. Class: ${input.className}. Stage: ${stageText}. Subject: ${input.subject}. Topic: ${topic}. Sub-topic: ${subTopic || "not given"}.`,
        metaBlock,
        'Write the new lesson plan for this class, subject and topic. Match every section heading, heading order, section label and table in the sample. Keep the same number of columns, the same column headings and the same row labels. Fill every cell with content for the new lesson.',
        'If the sample is one large table, put that same table in one section. Use the same columns, the same column headings and the same row labels, and fill every row with content for the new lesson. Put the top label/value rows (class, subject, week, date, period and so on) in "meta".',
        'Set "title" to the sample title only (for example "WEEKLY LESSON PLAN"), without the school name or the term. Put the small line under the title (for example the school name and term) in "subtitle". Use the school name, current term and academic year given here in the subtitle.',
        'If the sample contains pictures, keep each picture in the same place and record it with an "image" field holding its zero-based picture index (0 for the first sample picture): put it at the top of the plan or inside the matching section.',
        'If the new lesson needs a picture to teach or illustrate a point and the sample does not provide one, add an "imagePrompt" field with a short search phrase (3 to 6 words) for that picture, at the top of the plan or inside the matching section. Add at most 3 pictures in total. Only add a picture when it is truly needed.',
        'Write new content for the new lesson in every section, line, cell and row. Never copy the sample topic, examples, numbers, page numbers or sentences. Write a new evaluation task that fits the new topic. If a sub-topic is given, write the plan for that sub-topic. Put the sub-topic in the sample sub-topic line or meta when the sample has one. When a user-filled meta value is given, use it exactly for the matching meta label and do not change it. Do not write a page number unless the topic gives one.',
        `Write 3 learning objectives that start with "By the end of the lesson, ${learners} can". Match the ${stageText} level: use the language, examples and depth that GES teachers use for this stage. Put all other content in sections in the same order as the sample. Do not copy the sample topic, do not leave placeholder text and do not add a section heading or table title that is not in the sample. Do not shorten or skip any row of a sample table.`,
        "Use only the topic and class given. Do not invent facts about the pupils. Keep each line short and keep the whole plan short enough to fit on two A4 pages.",
        "SAMPLE LESSON PLAN TEXT (in page order; [TABLE] marks a table):",
        sampleText ? sampleText.slice(0, 12000) : "(No selectable text. Read the attached sample pictures.)",
      ].join("\n")
    : [
        "Write a 40-minute lesson plan for a GES school class in Ghana. Use simple English.",
        'Reply with one JSON object only: {"objectives": ["...", "...", "..."], "steps": ["Starter (5 min): ...", "Main teaching (15 min): ...", "Group activity (10 min): ...", "Assessment (5 min): ...", "Homework: ..."], "imagePrompt": "..."}.',
        `School: ${db.school.name}. Class: ${input.className}. Stage: ${stageText}. Subject: ${input.subject}. Topic: ${topic}. Sub-topic: ${subTopic || "not given"}.`,
        metaBlock,
        `Write 3 learning objectives that start with "By the end of the lesson, ${learners} can". Match the ${stageText} level: use the language, examples and depth that GES teachers use for this stage. If a sub-topic is given, focus the objectives on it. Write 5 steps with times and one clear example for the class. Keep each step under 35 words. Add an "imagePrompt" only if a picture is truly needed to teach the lesson, with a short search phrase of 3 to 6 words.`,
        `Use only the topic and class given. Do not invent facts about the ${learners}.`,
      ].join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const objectives = cleanList(data.objectives, 6, 240);
      const steps = cleanList(data.steps, 10, 400);
      let sections = parseLessonSections(data.sections);
      if ((objectives.length < 2 || steps.length < 3) && !sections.length) return null;
      const title = typeof data.title === "string" ? data.title.trim().slice(0, 160) : "";
      const subtitle = typeof data.subtitle === "string" ? data.subtitle.trim().slice(0, 160) : "";
      const image = typeof data.image === "number" && Number.isFinite(data.image) ? Math.max(0, Math.floor(data.image)) : undefined;
      const imagePrompt = typeof data.imagePrompt === "string" ? data.imagePrompt.trim().slice(0, 120) : undefined;
      // With a typed sample, keep only the headings and table titles that are really in the sample.
      // Then the new plan has the same sections as the sample, with no added heading.
      if (hasSample && sampleText) {
        const sampleKey = plainKey(sampleText);
        const titleKey = plainKey(title);
        sections = sections
          .map((section) => {
            const headingKey = plainKey(section.heading);
            const keepHeading = Boolean(headingKey) && headingKey !== titleKey && sampleKey.includes(headingKey);
            const tables = section.tables.map((table) => {
              if (!table.title) return table;
              const tableKey = plainKey(table.title);
              const keepTitle = Boolean(tableKey) && tableKey !== headingKey && sampleKey.includes(tableKey);
              if (keepTitle) return table;
              const { title: _drop, ...rest } = table;
              return rest;
            });
            return { ...section, heading: keepHeading ? section.heading : "", tables };
          })
          .filter((section) => section.heading || section.lines.length || section.tables.length);
      }
      const rawMeta = Array.isArray(data.meta) ? data.meta : [];
      const meta: { label: string; value: string }[] = [];
      for (const entry of rawMeta.slice(0, 8)) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const item = entry as Record<string, unknown>;
        const label = cleanCell(item.label ?? item.name).slice(0, 80);
        const value = cleanCell(item.value).slice(0, 180);
        if (label || value) meta.push({ label, value });
      }
      return {
        objectives,
        steps,
        ...(title ? { title } : {}),
        ...(subtitle ? { subtitle } : {}),
        ...(meta.length ? { meta } : {}),
        ...(sections.length ? { sections } : {}),
        ...(image !== undefined ? { image } : {}),
        ...(imagePrompt ? { imagePrompt } : {}),
      };
    },
    input.fallback,
    hasSample ? sampleImages : []
  );
}

/* ---------------- Exam readiness advice (BECE / WASSCE) ---------------- */

export interface ReadinessRow {
  name: string;
  score: number;
  average: number;
  attendance: number;
}

export async function draftReadinessAdvice(
  db: DB,
  user: User | undefined,
  input: { exam: "BECE" | "WASSCE"; rows: ReadinessRow[] }
): Promise<AIDraft<{ text: string }>> {
  const ready = input.rows.filter((row) => row.score >= 65);
  const risk = input.rows.filter((row) => row.score < 65);
  const average = input.rows.length
    ? Math.round(input.rows.reduce((sum, row) => sum + row.score, 0) / input.rows.length)
    : 0;
  let fallbackText: string;
  if (!input.rows.length) {
    fallbackText = `No ${input.exam} candidates are on the list yet. Add the class and their marks first, then ask again.`;
  } else {
    const parts = [
      `${ready.length} of ${input.rows.length} ${input.exam} candidates are on track (readiness 65 and above) and ${risk.length} need support. Average readiness is ${average}.`,
    ];
    if (risk.length) {
      parts.push(
        `Start with ${risk.slice(0, 5).map((row) => row.name).join(", ")}: small-group revision, past questions and a check on attendance.`
      );
    } else {
      parts.push("Keep the revision going with weekly practice papers and past questions.");
    }
    parts.push("Share progress with guardians each month and check the weakest subjects.");
    fallbackText = parts.join(" ");
  }

  const atRisk = risk
    .slice(0, 8)
    .map((row) => `${row.name} (readiness ${Math.round(row.score)}, average ${row.average.toFixed(1)}, attendance ${row.attendance.toFixed(0)}%)`);
  const prompt = [
    "Write short exam readiness advice for the head teacher of a school in Ghana. Use simple English. Under 70 words.",
    'Reply with one JSON object only: {"text": "..."}.',
    `School: ${db.school.name}. Exam: ${input.exam}. Term: ${db.school.term}.`,
    `Candidates: ${input.rows.length}. Ready (65 and above): ${ready.length}. Need support: ${risk.length}. Average readiness score: ${average}.`,
    input.rows.length ? `Top candidate: ${input.rows[0].name} (readiness ${Math.round(input.rows[0].score)}).` : "",
    atRisk.length ? `Candidates who need support: ${atRisk.join("; ")}.` : "",
    "Say how many are ready, how many need support, and give two practical actions. Use only the facts given. Do not invent names, marks or dates.",
  ].filter(Boolean).join("\n");

  return withLive(db, user, prompt, parseText, { text: fallbackText });
}

/* ---------------- School insights summary ---------------- */

export async function draftInsightsSummary(
  db: DB,
  user: User | undefined,
  input: { term: number; facts: string[]; fallback: string }
): Promise<AIDraft<{ text: string }>> {
  const prompt = [
    "Write a short summary of school performance for the head teacher. Use simple English. Three short sentences or fewer. Under 80 words.",
    'Reply with one JSON object only: {"text": "..."}.',
    `School: ${db.school.name}. Term: ${input.term}.`,
    ...input.facts,
    "Use only the facts given. Name the weakest area and give one clear action. Do not invent names, marks, dates or amounts.",
  ].join("\n");

  return withLive(db, user, prompt, parseText, { text: input.fallback });
}
