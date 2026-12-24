import type { DB, Subject } from "./types";
import { sbaParts, studentsInClass, subjectsForClass } from "./store";

export interface SubjectMark {
  subject: Subject;
  total: number;
}

/** The subject totals of one pupil for one term. Only subjects with a mark show. */
export function pupilMarks(db: DB, studentId: string, term: number): SubjectMark[] {
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return [];
  return subjectsForClass(db, student.classId)
    .map((subject) => ({ subject, total: sbaParts(db, studentId, subject.id, term).total }))
    .filter((row) => row.total > 0);
}

/** The term average of one pupil, from the same totals the report sheet uses. */
export function pupilTermAverage(db: DB, studentId: string, term: number): number {
  const rows = pupilMarks(db, studentId, term);
  return rows.length ? rows.reduce((sum, r) => sum + r.total, 0) / rows.length : 0;
}

/** The class average for one term, from the marks pupils really have. */
export function classTermAverage(db: DB, classId: string, term: number): number {
  const rows = studentsInClass(db, classId)
    .map((s) => pupilTermAverage(db, s.id, term))
    .filter((avg) => avg > 0);
  return rows.length ? rows.reduce((sum, avg) => sum + avg, 0) / rows.length : 0;
}

/** The terms of one pupil that have marks. */
export function pupilTermSeries(db: DB, studentId: string): { term: number; average: number }[] {
  return [1, 2, 3]
    .map((term) => ({ term, average: pupilTermAverage(db, studentId, term) }))
    .filter((row) => row.average > 0);
}

export interface SubjectAverage {
  subject: Subject;
  average: number;
  passRate: number;
  entries: number;
}

/** Average, pass rate and mark count for every subject in a group of pupils. */
export function subjectAverages(db: DB, term: number, studentIds: string[]): SubjectAverage[] {
  const bySubject = new Map<string, { subject: Subject; sum: number; passes: number; entries: number }>();
  for (const id of studentIds) {
    for (const row of pupilMarks(db, id, term)) {
      const entry = bySubject.get(row.subject.id) ?? { subject: row.subject, sum: 0, passes: 0, entries: 0 };
      entry.sum += row.total;
      if (row.total >= 50) entry.passes += 1;
      entry.entries += 1;
      bySubject.set(row.subject.id, entry);
    }
  }
  return Array.from(bySubject.values()).map((e) => ({
    subject: e.subject,
    average: e.entries ? e.sum / e.entries : 0,
    passRate: e.entries ? (e.passes / e.entries) * 100 : 0,
    entries: e.entries,
  }));
}

export interface TermSummary {
  average: number;
  passRate: number;
  marks: number;
  pupils: number;
}

/** Whole-school results for one term. */
export function schoolTermSummary(db: DB, term: number): TermSummary {
  const pupils = db.students.filter((s) => s.active);
  const totals: number[] = [];
  let marked = 0;
  for (const pupil of pupils) {
    const rows = pupilMarks(db, pupil.id, term);
    if (rows.length) marked += 1;
    for (const row of rows) totals.push(row.total);
  }
  return {
    average: totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : 0,
    passRate: totals.length ? (totals.filter((t) => t >= 50).length / totals.length) * 100 : 0,
    marks: totals.length,
    pupils: marked,
  };
}

/** A change with its sign, for example "+3.2" or "-1.4". */
export function signed(n: number, digits = 1): string {
  const text = Math.abs(n).toFixed(digits);
  if (Number(text) === 0) return (0).toFixed(digits);
  return n > 0 ? `+${text}` : `-${text}`;
}
