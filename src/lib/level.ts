import type { DB, SchoolLevel } from "./types";

/**
 * The level the visitor chose on the landing page. The management system
 * shows only Basic School (KG to JHS) or only Senior High School (SHS 1 to 3)
 * records for this level. It is kept in this browser only.
 */
const LEVEL_KEY = "skulflow.portal.level.v1";

export function readPortalLevel(): SchoolLevel | null {
  try {
    const value = localStorage.getItem(LEVEL_KEY);
    return value === "shs" || value === "basic" ? value : null;
  } catch {
    return null;
  }
}

export function writePortalLevel(level: SchoolLevel): void {
  try {
    localStorage.setItem(LEVEL_KEY, level);
  } catch {
    // The choice stays for this session.
  }
}

/** The title of the management system for a level. */
export function managementTitle(level: SchoolLevel): string {
  return level === "shs" ? "SHS Management System" : "Basic School Management System";
}

/** Subjects that belong to a level. SHS-only subjects are hidden in Basic mode. */
function subjectInLevel(db: DB, level: SchoolLevel, id: string): boolean {
  const subject = db.subjects.find((s) => s.id === id);
  if (!subject || !subject.bands || subject.bands.length === 0) return true;
  return level === "shs" ? subject.bands.includes("SHS") : subject.bands.some((b) => b !== "SHS");
}

/**
 * The school records for one level. The full school data stays in the saved
 * file. Pages inside the management shell read this copy, so Basic mode never
 * shows SHS classes and SHS mode never shows KG, Primary or JHS classes.
 */
export function scopeDb(db: DB, level: SchoolLevel): DB {
  const classes = db.classes.filter((c) => (level === "shs" ? c.level === "SHS" : c.level !== "SHS"));
  const schoolName =
    level === "shs" && /basic school/i.test(db.school.name)
      ? db.school.name.replace(/basic school/i, "Senior High School")
      : db.school.name;
  const classIds = new Set(classes.map((c) => c.id));
  const students = db.students.filter((s) => classIds.has(s.classId));
  const studentIds = new Set(students.map((s) => s.id));
  const subjects = db.subjects.filter((s) => {
    if (!s.bands || s.bands.length === 0) return true;
    return level === "shs" ? s.bands.includes("SHS") : s.bands.some((b) => b !== "SHS");
  });
  const subjectIds = new Set(subjects.map((s) => s.id));
  const inLevel = (id: string) => subjectInLevel(db, level, id);
  const scopedTeachers = db.teachers.filter((t) => {
    const hasClass = t.classIds.some((id) => classIds.has(id));
    const hasSubject = t.subjectIds.some((id) => subjectIds.has(id));
    const unassigned = t.classIds.length === 0 && t.subjectIds.length === 0;
    return hasClass || hasSubject || unassigned;
  });
  const teacherIds = new Set(scopedTeachers.map((t) => t.id));

  return {
    ...db,
    school: { ...db.school, level, name: schoolName },
    classes,
    students,
    subjects,
    scores: db.scores.filter((r) => studentIds.has(r.studentId) && subjectIds.has(r.subjectId)),
    sba: db.sba.filter((r) => studentIds.has(r.studentId) && subjectIds.has(r.subjectId)),
    shsSbaConfigs: level === "shs" ? db.shsSbaConfigs ?? [] : [],
    shsSbaScores:
      level === "shs"
        ? (db.shsSbaScores ?? []).filter(
            (r) => studentIds.has(r.studentId) && subjectIds.has(r.subjectId) && classIds.has(r.classId)
          )
        : [],
    shsSbaSheets:
      level === "shs"
        ? (db.shsSbaSheets ?? []).filter((r) => classIds.has(r.classId) && subjectIds.has(r.subjectId))
        : [],
    shsSbaAudit:
      level === "shs"
        ? (db.shsSbaAudit ?? []).filter(
            (r) =>
              (r.classId === "" && r.subjectId === "") ||
              (classIds.has(r.classId) && subjectIds.has(r.subjectId))
          )
        : [],
    teachers: scopedTeachers,
    teacherAttendance: (db.teacherAttendance ?? []).filter((r) => teacherIds.has(r.teacherId)),
    appraisals: (db.appraisals ?? []).filter((r) => teacherIds.has(r.teacherId)),
    questions: db.questions.filter((q) => subjectIds.has(q.subjectId)),
    attendance: db.attendance.filter((r) => studentIds.has(r.studentId)),
    payments: db.payments.filter((r) => studentIds.has(r.studentId)),
    conduct: db.conduct.filter((r) => studentIds.has(r.studentId)),
    conductAssessments: (db.conductAssessments ?? []).filter((r) => studentIds.has(r.studentId)),
    termDates: db.termDates ?? [],
    kgAssessments: level === "basic" ? (db.kgAssessments ?? []).filter((r) => studentIds.has(r.studentId)) : [],
    bece: level === "basic" ? (db.bece ?? []).filter((r) => studentIds.has(r.studentId)) : [],
    mockBece: level === "basic" ? (db.mockBece ?? []).filter((r) => studentIds.has(r.studentId)) : [],
    wasce: level === "shs" ? (db.wasce ?? []).filter((r) => studentIds.has(r.studentId)) : [],
    mockWasce: level === "shs" ? (db.mockWasce ?? []).filter((r) => studentIds.has(r.studentId)) : [],
    timetable: db.timetable.filter((r) => classIds.has(r.classId) && inLevel(r.subjectId)),
    exams: db.exams.filter((r) => classIds.has(r.classId) && inLevel(r.subjectId)),
    homework: db.homework.filter((r) => classIds.has(r.classId) && inLevel(r.subjectId)),
    assignments: db.assignments.filter((r) => classIds.has(r.classId) && inLevel(r.subjectId)),
    promotions: db.promotions.filter((r) => classIds.has(r.fromClassId) || classIds.has(r.toClassId)),
    messages: db.messages.filter((r) => !r.studentId || studentIds.has(r.studentId)),
    communicationContacts: (db.communicationContacts ?? []).filter(
      (c) => c.kind === "staff" || !c.studentId || studentIds.has(c.studentId)
    ),
    communicationTemplates: db.communicationTemplates ?? [],
    communicationQueue: db.communicationQueue ?? [],
    communicationLogs: db.communicationLogs ?? [],
    resultApprovals: (db.resultApprovals ?? []).filter((a) => classIds.has(a.classId)),
    health: db.health.filter((r) => studentIds.has(r.studentId)),
    loans: db.loans.filter((r) => studentIds.has(r.studentId)),
    riders: db.riders.filter((r) => studentIds.has(r.studentId)),
    scholarships: db.scholarships.filter((r) => studentIds.has(r.studentId)),
    meetings: db.meetings.filter((r) => studentIds.has(r.studentId)),
    dropouts: db.dropouts.filter((r) => studentIds.has(r.studentId)),
    clubMembers: db.clubMembers.filter((r) => studentIds.has(r.studentId)),
  };
}

/** True when the school has at least one class in this level. */
export function hasLevelClasses(db: DB, level: SchoolLevel): boolean {
  return db.classes.some((c) => (level === "shs" ? c.level === "SHS" : c.level !== "SHS"));
}
