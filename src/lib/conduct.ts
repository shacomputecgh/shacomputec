import type { ConductAssessment, DB, Student, TermDates } from "./types";
import { sbaParts, subjectsForClass } from "./store";

export interface OptionGroup {
  label: string;
  options: string[];
}

/** Positive conduct statements for Basic and SHS report sheets. */
export const CONDUCT_POSITIVE_OPTIONS = [
  "Hardworking",
  "Models Good Citizenship",
  "Self-Disciplined",
  "A Role Model for Peers",
  "Responsible Learner",
  "Demonstrates Integrity",
  "Respects Others' Opinions",
  "Dependable",
  "Punctual",
  "Honest and Trustworthy",
  "Obedient",
  "Respectful to Teachers",
  "Respectful to Colleagues",
  "Cooperative",
  "Shows Initiative",
  "Shows Leadership Qualities",
  "Caring and Compassionate",
  "Well-Mannered",
  "Courteous",
  "Neat and Orderly",
  "Observes School Rules",
  "Diligent in School Duties",
  "Participates Actively in Class",
  "Attentive in Class",
  "Takes Correction Positively",
  "Shows Self-Confidence",
  "Emotionally Mature",
  "Peaceful and Friendly",
  "Demonstrates Good Sportsmanship",
  "Shows Commitment to Learning",
  "Resourceful",
  "Perseveres in Difficult Tasks",
  "Maintains Good Relationships",
  "Respectful of School Property",
  "A Good Ambassador of the School",
  "Very good conduct",
  "Good conduct",
  "Fair conduct",
  "Well disciplined",
  "Respectful and obedient",
  "Kind and helpful",
  "Neat in appearance",
  "Regular and punctual",
];

/** Conduct statements that ask for improvement. */
export const CONDUCT_IMPROVE_OPTIONS = [
  "Needs to Improve Punctuality",
  "Needs to Improve Attentiveness",
  "Needs to Improve Self-Discipline",
  "Needs to Improve Obedience",
  "Needs to Improve Cooperation",
  "Needs to Improve Respect for Authority",
  "Needs to Improve Class Participation",
  "Needs to Improve Neatness",
  "Needs to Improve Responsibility",
  "Needs to Improve Commitment to Learning",
  "Often Distracts Others in Class",
  "Talks Excessively During Lessons",
  "Easily Distracted",
  "Requires Frequent Supervision",
  "Sometimes Disobedient",
  "Sometimes Careless",
  "Needs Encouragement to Participate",
  "Needs to Develop Leadership Skills",
  "Needs to Improve Emotional Control",
  "Needs to Improve Peer Relationships",
  "Needs to Take Schoolwork More Seriously",
  "Needs to Be More Dependable",
  "Needs to Show Greater Initiative",
  "Needs to Improve Respect for Others",
  "Needs to Be More Consistent in Behaviour",
  "Sometimes truant",
  "Often late to school",
  "Needs to be disciplined",
  "Stubborn",
];

export const CONDUCT_GROUPS: OptionGroup[] = [
  { label: "Positive Conduct", options: CONDUCT_POSITIVE_OPTIONS },
  { label: "Conduct Requiring Improvement", options: CONDUCT_IMPROVE_OPTIONS },
];

/** Flat list of every conduct option, for checks and older data. */
export const CONDUCT_OPTIONS = [...CONDUCT_POSITIVE_OPTIONS, ...CONDUCT_IMPROVE_OPTIONS];

/** GES-style interest statements: academic interests first, then sports and clubs. */
export const INTEREST_GROUPS: OptionGroup[] = [
  {
    label: "Academic",
    options: [
      "Passionate about learning",
      "Active in extracurriculars",
      "Creative and imaginative",
      "Strong artistic abilities",
      "Avid reader and explorer",
      "Aspires to make a difference",
      "Love sporting activities",
      "Good at drumming",
      "Good at music",
      "Reading",
      "Enjoys Mathematics",
      "Enjoys English Language",
      "Enjoys Science",
      "Enjoys ICT / Computing",
      "Enjoys Creative Arts",
      "Enjoys Ghanaian Language",
      "Enjoys Social Studies",
      "Enjoys Religious and Moral Education",
      "Loves storytelling",
      "Loves writing stories and poems",
      "Loves solving puzzles",
      "Curious about nature and environment",
      "Interested in technology",
    ],
  },
  {
    label: "Sports and Clubs",
    options: [
      "Good at football",
      "Good at athletics",
      "Good at volleyball",
      "Good at netball",
      "Good at table tennis",
      "Loves dancing",
      "Loves singing / Choir",
      "Good at drawing and painting",
      "Good at acting / Drama",
      "Active in debate club",
      "Active in science club",
      "Active in reading club",
      "Active in cadet corps",
      "Active in cultural troupe",
      "Active in Girls Guide / Boy Scout",
      "Loves gardening",
      "Loves cooking",
      "Loves sewing / bead making",
      "Shows leadership qualities",
      "Loves helping others",
      "Sports",
      "Music",
      "Science and Technology",
      "ICT",
      "Debate",
      "Creative Arts",
      "Cadetting",
      "Community Service",
      "Other",
    ],
  },
];

export const INTEREST_OPTIONS = [...new Set(INTEREST_GROUPS.flatMap((group) => group.options))];

/** GES-style remark options, grouped by performance. */
export const REMARK_GROUPS: OptionGroup[] = [
  {
    label: "Excellent / Very Good",
    options: [
      "Very hardworking, keep it up",
      "Excellent performance, keep it up",
      "Outstanding performance",
      "Brilliant and hardworking",
      "Very intelligent and focused",
      "Consistent and determined",
      "Shows great potential",
      "A role model to others",
      "Very active in class",
      "Participates in class well",
      "Collaborates well with others",
      "Effective in time management",
      "Neat and well organized",
      "Punctual and regular to school",
      "Well behaved and respectful",
    ],
  },
  {
    label: "Good / Average",
    options: [
      "Good performance, can do better",
      "Has improved",
      "Improving steadily",
      "Keep up the good work",
      "Fair performance",
      "Average performance",
      "Shows interest in learning",
      "Seek clarification when needed",
      "Good effort shown",
      "Working hard to improve",
    ],
  },
  {
    label: "Weak / Needs Improvement",
    options: [
      "Could perform better",
      "Needs to work harder",
      "Improve self-confidence",
      "Develop presentation skills",
      "Seek extra study support",
      "Needs extra support in Mathematics",
      "Needs extra support in English",
      "Needs extra support in Science",
      "Must improve in reading",
      "Must improve in writing",
      "Must be more serious with studies",
      "Must pay attention in class",
      "Must do homework regularly",
      "Must be punctual to school",
      "Must improve handwriting",
      "Talkative in class",
      "Easily distracted in class",
      "Needs encouragement",
      "Parents should supervise homework",
      "Absenteeism affecting performance",
      "Lazy towards school work",
      "Below average performance",
      "Poor performance, needs serious attention",
    ],
  },
];

export const REMARK_OPTIONS = [...new Set(REMARK_GROUPS.flatMap((group) => group.options))];

export const PROMOTION_OPTIONS = [
  "Promoted",
  "Promoted on trial",
  "Repeat",
  "Pending",
  "Completed",
  "Withdrawn",
];

export const MORAL_VALUES = [
  "Respect",
  "Honesty",
  "Responsibility",
  "Compassion",
  "Cooperation",
  "Discipline",
];

export const MORAL_RATINGS = ["Excellent", "Very good", "Good", "Satisfactory", "Needs improvement"];

export const DEFAULT_SCHOOL_DAYS = 100;

/** Split a saved multi-choice text value into single choices. */
export function splitChoices(value: string): string[] {
  return [...new Set(String(value || "").split(",").map((item) => item.trim()).filter(Boolean))];
}

/** Join several choices into one saved text value. */
export function joinChoices(items: string[]): string {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))].join(", ");
}

/** The subjects for the student's class and their average mark this term. */
export function studentTermAverage(db: DB, student: Student, term: number): number {
  const subjects = subjectsForClass(db, student.classId);
  const totals = subjects
    .map((subject) => sbaParts(db, student.id, subject.id, term).total)
    .filter((total) => total > 0);
  if (!totals.length) return 0;
  return totals.reduce((sum, total) => sum + total, 0) / totals.length;
}

/** Days the attendance register marks present or late for a student. */
export function attendanceDaysPresent(db: DB, studentId: string): number {
  return db.attendance.filter((row) => row.studentId === studentId && row.status !== "absent").length;
}

/** Automatic teacher remark from the termly average marks. */
export function autoTeacherRemark(average: number): string {
  if (average >= 80) return "Excellent performance. Keep up the good work.";
  if (average >= 70) return "Very good performance. Aim for excellence.";
  if (average >= 60) return "Good performance. Work harder for higher marks.";
  if (average >= 50) return "Satisfactory performance. Give more attention to weaker subjects.";
  if (average >= 40) return "Fair performance. More study and practice will help.";
  if (average > 0) return "Weak performance. Regular study and extra support are needed.";
  return "No scores are recorded for this term yet.";
}

/** Automatic headteacher remark from marks, attendance and conduct. */
export function autoHeadteacherRemark(average: number, presentDays: number, totalDays: number): string {
  const rate = totalDays > 0 ? (presentDays / totalDays) * 100 : 0;
  if (average >= 80) return "Outstanding progress. Keep this excellent standard.";
  if (average >= 70) return "Very good progress. Continue to work hard.";
  if (average >= 60) return "Good progress. Greater effort will bring improvement.";
  if (average >= 50) {
    return rate > 0 && rate < 70
      ? "Satisfactory progress. Better attendance will improve performance."
      : "Satisfactory progress. Greater effort will bring improvement.";
  }
  if (average >= 40) return "Fair progress. Regular study and extra support are needed.";
  if (average > 0) return "Weak progress. The school will arrange extra support.";
  return "No scores are recorded for this term yet.";
}

export function totalSchoolDays(db: DB, term: number): number {
  const saved = (db.termDates ?? []).find((row) => row.term === term);
  const days = Number(saved?.totalSchoolDays ?? DEFAULT_SCHOOL_DAYS);
  return Number.isFinite(days) && days > 0 ? Math.round(days) : DEFAULT_SCHOOL_DAYS;
}

export function termDatesFor(db: DB, term: number): TermDates | undefined {
  return (db.termDates ?? []).find((row) => row.term === term);
}

export function assessmentFor(db: DB, studentId: string, term: number): ConductAssessment | undefined {
  return (db.conductAssessments ?? []).find((row) => row.studentId === studentId && row.term === term);
}

/** Add or replace termly conduct records for one or more students. */
export function upsertAssessments(db: DB, records: ConductAssessment[]): DB {
  const keep = (db.conductAssessments ?? []).filter(
    (row) => !records.some((rec) => rec.studentId === row.studentId && rec.term === row.term)
  );
  return { ...db, conductAssessments: [...keep, ...records] };
}

/** Save dates for a term. The same dates also feed the report sheet header. */
export function saveTermDates(db: DB, dates: TermDates): DB {
  const total = Number.isFinite(dates.totalSchoolDays) && dates.totalSchoolDays > 0
    ? Math.min(365, Math.round(dates.totalSchoolDays))
    : DEFAULT_SCHOOL_DAYS;
  const next: TermDates = { ...dates, totalSchoolDays: total };
  const keep = (db.termDates ?? []).filter((row) => row.term !== next.term);
  return {
    ...db,
    termDates: [...keep, next].sort((a, b) => a.term - b.term),
    school: {
      ...db.school,
      vacationDate: next.vacationDate,
      nextTermDate: next.nextTermDate,
    },
  };
}

/** Add the current value to a drop-down list when saved data is not in the list. */
export function withOption(options: string[], value: string): string[] {
  if (!value || options.includes(value)) return options;
  return [...options, value];
}
