import type {
  CommChannel,
  CommContact,
  CommLog,
  CommQueueItem,
  CommSettings,
  CommTemplate,
  DB,
  ResultApproval,
  Student,
  User,
} from "./types";
import { grade, wasceGrade } from "./types";
import {
  classNameById,
  displayClass,
  newId,
  rankedClass,
  sbaParts,
  sortClasses,
  studentsInClass,
  subjectsForClass,
} from "./store";

export const COMM_CHANNELS: CommChannel[] = ["SMS", "Email", "WhatsApp", "InApp"];

export function channelLabel(channel: CommChannel): string {
  if (channel === "InApp") return "In-system notification";
  if (channel === "SMS") return "SMS";
  if (channel === "Email") return "Email";
  return "WhatsApp";
}

export function defaultCommSettings(): CommSettings {
  return {
    smsMaxChars: 160,
    smsMultiSplit: 153,
    smsCost: 0.05,
    reportSmsIncludeGrade: true,
    reportSmsIncludePosition: true,
    allowParentBulk: true,
    updatedAt: "",
    updatedBy: "",
  };
}

/** Default templates that are added to a school the first time it opens the center. */
export function defaultCommTemplates(): CommTemplate[] {
  const now = new Date().toISOString();
  const t = (id: string, name: string, category: CommTemplate["category"], subject: string, body: string): CommTemplate => ({
    id,
    name,
    category,
    subject,
    body,
    updatedAt: now,
    updatedBy: "System",
  });
  return [
    t(
      "ct-report-whatsapp",
      "Report sheet ready (WhatsApp / Email)",
      "Report",
      "Academic Report Sheet – {{student_name}}",
      "Dear Parent/Guardian,\n\nYour ward {{student_name}} of {{class_name}} has a report for {{term}} {{academic_year}}. Please find the report sheet attached.\n\nThank you for your support.\n\n{{school_name}}\nPowered by Skuflow by Shacomputec"
    ),
    t(
      "ct-result-sms",
      "Result SMS (grade and position only)",
      "Result",
      "",
      "{{school_name}}\nDear Parent, your ward {{student_name}} ({{class_name}}) has Grade {{overall_grade}} and Position {{class_position}} for {{term}} {{academic_year}}.\nThank you.\nSkuflow by Shacomputec"
    ),
    t(
      "ct-parent-pta",
      "PTA meeting notice",
      "Parent",
      "PTA Meeting Notice",
      "Dear Parent/Guardian,\n\nThere will be a PTA meeting on {{date}} at {{venue}}. Your presence is important.\n\n{{school_name}}"
    ),
    t(
      "ct-parent-reopen",
      "School reopening notice",
      "Parent",
      "School Reopening",
      "Dear Parent/Guardian,\n\n{{school_name}} reopens on {{date}} for {{term}} {{academic_year}}. Please make sure your ward comes on time.\n\nThank you."
    ),
    t(
      "ct-parent-fees",
      "Fees reminder",
      "Parent",
      "School Fees Reminder",
      "Dear Parent/Guardian,\n\nThis is a friendly reminder about the school fees for {{student_name}} ({{class_name}}). Kindly pay at the office.\n\n{{school_name}}"
    ),
    t(
      "ct-parent-exam",
      "Examination timetable",
      "Parent",
      "Examination Timetable",
      "Dear Parent/Guardian,\n\nThe examination for {{student_name}} starts on {{date}}. Please help your ward to prepare.\n\n{{school_name}}"
    ),
    t(
      "ct-parent-attendance",
      "Attendance alert",
      "Parent",
      "Attendance Alert",
      "Dear Parent/Guardian,\n\n{{student_name}} of {{class_name}} was absent from school on {{date}}. Please contact the school if you need help.\n\n{{school_name}}"
    ),
    t(
      "ct-parent-emergency",
      "Emergency announcement",
      "Parent",
      "Important Announcement",
      "URGENT: {{message}}\n\n{{school_name}}"
    ),
    t(
      "ct-staff-meeting",
      "Staff meeting notice",
      "Staff",
      "Staff Meeting",
      "Dear Staff,\n\nThere will be a staff meeting on {{date}} at {{venue}}. Please be on time.\n\nSchool Administration\n{{school_name}}"
    ),
    t(
      "ct-staff-reports",
      "Report sheet preparation notice",
      "Staff",
      "Report Sheets for Review",
      "Dear Staff,\n\nThe end-of-term report sheets for {{academic_year}} {{term}} are ready for review. Verify grades, positions, conduct and attendance. Finish all corrections by {{deadline}}.\n\nSchool Administration\n{{school_name}}"
    ),
    t(
      "ct-staff-deadline",
      "Examination result submission deadline",
      "Staff",
      "Deadline: Result Submission",
      "Dear Staff,\n\nPlease submit all examination scores for {{term}} {{academic_year}} by {{deadline}}.\n\nSchool Administration\n{{school_name}}"
    ),
    t(
      "ct-staff-circular",
      "Internal circular",
      "Staff",
      "Internal Circular",
      "Dear Staff,\n\n{{message}}\n\nSchool Administration\n{{school_name}}"
    ),
    t(
      "ct-general",
      "Blank message",
      "General",
      "",
      "Dear Parent/Guardian,\n\n{{message}}\n\n{{school_name}}"
    ),
  ];
}

export const TEMPLATE_VARS = [
  "{{school_name}}",
  "{{student_name}}",
  "{{class_name}}",
  "{{term}}",
  "{{academic_year}}",
  "{{guardian_name}}",
  "{{staff_name}}",
  "{{overall_grade}}",
  "{{class_position}}",
  "{{total_score}}",
  "{{average}}",
  "{{aggregate}}",
  "{{date}}",
  "{{venue}}",
  "{{deadline}}",
  "{{message}}",
];

export type TemplateVars = Record<string, string>;

export function renderTemplate(text: string, vars: TemplateVars): string {
  let out = String(text || "");
  for (const key of Object.keys(vars)) {
    out = out.split(`{{${key}}}`).join(vars[key] ?? "");
  }
  return out.replace(/\{\{[a-z_]+\}\}/g, "").replace(/[ \t]+\n/g, "\n").trim();
}

export const TERM_LABEL: Record<number, string> = { 1: "Term 1", 2: "Term 2", 3: "Term 3" };

/** The overall result of one student for one term, as used by the report sheet. */
export interface ResultSummary {
  total: number;
  average: number;
  grade: string;
  remark: string;
  position: number | null;
  classSize: number;
  aggregate: number;
  hasScores: boolean;
}

export function resultSummary(db: DB, student: Student, term: number): ResultSummary {
  const schoolClass = db.classes.find((c) => c.id === student.classId);
  const isShs = schoolClass?.level === "SHS";
  const subjects = subjectsForClass(db, student.classId);
  let total = 0;
  let count = 0;
  const grades: number[] = [];
  for (const subject of subjects) {
    const parts = sbaParts(db, student.id, subject.id, term);
    const done = isShs ? parts.shsStatus === "complete" : parts.total > 0;
    if (!done) continue;
    total += parts.total;
    count += 1;
    const g = isShs ? wasceGrade(parts.total) : grade(parts.total);
    grades.push(g.grade);
  }
  const average = count ? total / count : 0;
  const best6 = [...grades].sort((a, b) => a - b).slice(0, 6);
  const aggregate = best6.reduce((sum, g) => sum + g, 0);
  const g = isShs ? wasceGrade(average) : grade(average);
  const ranked = rankedClass(db, student.classId, term);
  const at = ranked.find((r) => r.student.id === student.id);
  return {
    total,
    average,
    grade: isShs && "label" in g ? String(g.label) : String(g.grade),
    remark: g.remark,
    position: average > 0 && at ? at.position : null,
    classSize: ranked.length,
    aggregate,
    hasScores: count > 0,
  };
}

export function varsForStudent(db: DB, student: Student, term: number, extra: TemplateVars = {}): TemplateVars {
  const classroom = db.classes.find((c) => c.id === student.classId);
  const summary = resultSummary(db, student, term);
  return {
    school_name: db.school.name,
    student_name: student.name,
    class_name: classroom ? displayClass(db, classroom) : classNameById(db, student.classId),
    term: TERM_LABEL[term] ?? `Term ${term}`,
    academic_year: db.school.academicYear,
    guardian_name: student.guardian || "Parent/Guardian",
    overall_grade: summary.hasScores ? summary.grade : "—",
    class_position: summary.position ? `${summary.position} of ${summary.classSize}` : "—",
    total_score: summary.hasScores ? summary.total.toFixed(2) : "—",
    average: summary.hasScores ? `${summary.average.toFixed(2)}%` : "—",
    aggregate: summary.hasScores && summary.aggregate ? String(summary.aggregate) : "—",
    ...extra,
  };
}

export function varsForStaff(db: DB, name: string, extra: TemplateVars = {}): TemplateVars {
  return {
    school_name: db.school.name,
    staff_name: name,
    term: TERM_LABEL[db.school.term] ?? `Term ${db.school.term}`,
    academic_year: db.school.academicYear,
    ...extra,
  };
}

/* ---------------- Contacts ---------------- */

/**
 * The parent and guardian contacts of one student.
 * Explicit contacts win. When a student has none, the guardian written on the
 * student record is used, so every student can be reached at once.
 */
export function contactsForStudent(db: DB, student: Student): CommContact[] {
  const explicit = (db.communicationContacts ?? []).filter((c) => c.kind === "parent" && c.studentId === student.id);
  if (explicit.length) return explicit;
  return [
    {
      id: `g-${student.id}`,
      studentId: student.id,
      kind: "parent",
      name: student.guardian || "Parent/Guardian",
      relationship: "Guardian",
      phone: student.guardianPhone || "",
      email: "",
      channels: ["SMS", "WhatsApp", "InApp"],
      consent: true,
      primary: true,
      note: "Taken from the student record",
      updatedAt: "",
      updatedBy: "Student record",
    },
  ];
}

export interface ParentContactRow extends CommContact {
  student: Student;
  /** True when the contact comes from the student record and has not been saved as a contact yet. */
  fromStudentRecord: boolean;
}

export function allParentContacts(db: DB): ParentContactRow[] {
  const out: ParentContactRow[] = [];
  for (const student of db.students.filter((s) => s.active)) {
    for (const contact of contactsForStudent(db, student)) {
      out.push({ ...contact, student, fromStudentRecord: contact.id.startsWith("g-") });
    }
  }
  return out.sort((a, b) => a.student.name.localeCompare(b.student.name) || Number(b.primary) - Number(a.primary));
}

export interface StaffContactRow {
  id: string;
  teacherId: string;
  name: string;
  phone: string;
  email: string;
}

export function allStaffContacts(db: DB): StaffContactRow[] {
  const fromTeachers: StaffContactRow[] = db.teachers.map((t) => ({
    id: `t-${t.id}`,
    teacherId: t.id,
    name: t.name,
    phone: t.phone || "",
    email: t.email || "",
  }));
  const extra: StaffContactRow[] = (db.communicationContacts ?? [])
    .filter((c) => c.kind === "staff")
    .map((c) => ({ id: c.id, teacherId: c.teacherId || "", name: c.name, phone: c.phone, email: c.email }));
  return [...fromTeachers, ...extra];
}

/* ---------------- SMS ---------------- */

/** Number of SMS parts and the cost for one message. */
export function smsEstimate(text: string, settings: CommSettings): { length: number; parts: number; cost: number } {
  const length = String(text || "").length;
  const single = Math.max(1, settings.smsMaxChars || 160);
  const split = Math.max(1, settings.smsMultiSplit || 153);
  const parts = length === 0 ? 1 : length <= single ? 1 : Math.ceil(length / split);
  const cost = Math.round(parts * (settings.smsCost || 0) * 100) / 100;
  return { length, parts, cost };
}

/* ---------------- Queue and log helpers ---------------- */

export function logEntry(partial: Omit<CommLog, "id" | "at"> & { at?: string }): CommLog {
  return {
    id: newId("cl"),
    at: partial.at ?? new Date().toISOString(),
    ...partial,
  };
}

/** Newest first. The store keeps the latest 2,000 entries so the saved data cannot grow without limit. */
export function pushLogs(db: DB, entries: CommLog[]): CommLog[] {
  if (!entries.length) return db.communicationLogs ?? [];
  return [...entries, ...(db.communicationLogs ?? [])].slice(0, 2000);
}

/** A new queue item in the Scheduled or Pending state. */
export function makeQueueItem(
  input: Omit<CommQueueItem, "id" | "createdAt" | "attempts" | "status" | "detail"> & {
    status?: CommQueueItem["status"];
  }
): CommQueueItem {
  return {
    ...input,
    id: newId("cm"),
    createdAt: new Date().toISOString(),
    attempts: 0,
    status: input.status ?? (input.scheduledAt ? "Scheduled" : "Pending"),
    detail: input.scheduledAt ? `Scheduled for ${new Date(input.scheduledAt).toLocaleString("en-GB")}` : "Waiting to send",
  };
}

export function campaignId(): string {
  return `cp${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** A message is due when its scheduled time has come. Pending items are due at once. */
export function isDue(item: CommQueueItem, now = Date.now()): boolean {
  if (item.status === "Pending") return true;
  if (item.status !== "Scheduled") return false;
  if (!item.scheduledAt) return true;
  const at = new Date(item.scheduledAt).getTime();
  return Number.isFinite(at) && at <= now;
}

/* ---------------- Results approval ---------------- */

export function approvalOf(db: DB, classId: string, term: number, year = db.school.academicYear): ResultApproval | undefined {
  return (db.resultApprovals ?? []).find(
    (a) => a.classId === classId && a.term === term && a.academicYear === year && a.status === "Approved"
  );
}

export function isApproved(db: DB, classId: string, term: number): boolean {
  return Boolean(approvalOf(db, classId, term));
}

/* ---------------- Dashboard summary ---------------- */

export function queueSummary(queue: CommQueueItem[]): { sent: number; failed: number; pending: number; scheduled: number } {
  const out = { sent: 0, failed: 0, pending: 0, scheduled: 0 };
  for (const q of queue) {
    if (q.status === "Sent") out.sent += 1;
    else if (q.status === "Failed") out.failed += 1;
    else if (q.status === "Scheduled") out.scheduled += 1;
    else if (q.status === "Pending") out.pending += 1;
  }
  return out;
}

/** Roles that may open and configure the communication center. */
export function canUseCommunication(role: User["role"] | undefined): boolean {
  return (
    role === "developer" ||
    role === "admin" ||
    role === "head" ||
    role === "regional" ||
    role === "district" ||
    role === "circuit" ||
    role === "it"
  );
}

/** Normalise a phone number to the digits the gateways expect (233... for Ghana local numbers). */
export function phoneForGateway(phone: string): string {
  let p = String(phone || "").replace(/[\s\-()]/g, "");
  if (p.startsWith("+")) p = p.slice(1);
  if (p.startsWith("0") && p.length === 10) p = `233${p.slice(1)}`;
  return p;
}

/** Class list in order. */
export function commClasses(db: DB) {
  return sortClasses(db.classes);
}

/** Students of one class in name order. */
export function commStudents(db: DB, classId: string): Student[] {
  return studentsInClass(db, classId);
}
