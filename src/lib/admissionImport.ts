// Import an approved online admission form into the school records.
// Pending, rejected, waitlisted or unapproved forms never enter the management system.
import { newId } from "./store";
import { baseClassName } from "./store";
import type { AdmissionApplication, AdmissionLevel } from "./admissions";
import type { ClassLevel, DB, SchoolClass, Student } from "./types";

export interface AdmissionImportResult {
  db: DB;
  added: boolean;
  classCreated: boolean;
  className: string;
  message: string;
}

function norm(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The class level for the class the applicant applied for. */
export function classLevelForAdmission(level: AdmissionLevel, className: string): ClassLevel {
  if (level === "shs") return "SHS";
  const n = norm(className);
  if (/^(nursery|kg|kindergarten)\b/.test(n)) return "KG";
  if (/^(basic\s*[789]|jhs\s*[123])\b/.test(n)) return "Basic";
  return "Primary";
}

function findClass(db: DB, className: string, classLevel: ClassLevel): SchoolClass | undefined {
  const want = norm(className);
  if (!want) return undefined;
  const inLevel = db.classes.filter((c) => c.level === classLevel);
  const exact = inLevel.find((c) => {
    const names = [norm(c.name), norm(baseClassName(c.name, c.stream)), norm(`${c.name} ${c.stream || ""}`)];
    return names.includes(want);
  });
  if (exact) return exact;
  return inLevel.find((c) => {
    const base = norm(baseClassName(c.name, c.stream));
    return base.startsWith(want) || want.startsWith(base);
  });
}

/**
 * Turn an approved online application into one student record.
 * The reference number is the admission number, so the same form imports once only.
 */
export function importApprovedOnlineApplication(db: DB, app: AdmissionApplication): AdmissionImportResult {
  if (!app || app.status !== "Approved" || app.method !== "online") {
    return { db, added: false, classCreated: false, className: "", message: "Only approved online applications are imported." };
  }
  const reference = String(app.reference || "").trim();
  const data = (app.data || {}) as Record<string, unknown>;
  const name = (app.name || String(data.fullName || "")).trim();
  if (!reference || !name) {
    return { db, added: false, classCreated: false, className: "", message: "The application has no reference or name." };
  }
  if (db.students.some((s) => s.admissionNo.trim().toLowerCase() === reference.toLowerCase())) {
    return { db, added: false, classCreated: false, className: "", message: `${name} is already in the management system.` };
  }

  const className = String(app.className || data.className || "").trim();
  const classLevel = classLevelForAdmission(app.level, className);
  let classes = db.classes;
  let classroom = findClass(db, className, classLevel);
  let classCreated = false;
  if (!classroom) {
    classroom = {
      id: newId("c"),
      name: className || (app.level === "shs" ? "SHS 1" : "Basic 1"),
      stream: "",
      level: classLevel,
      teacherId: "",
      fee: 0,
    };
    classes = [...db.classes, classroom];
    classCreated = true;
  }

  const photo = typeof data.photo === "string" && data.photo.startsWith("data:image/") ? data.photo : undefined;
  const student: Student = {
    id: newId("s"),
    name,
    admissionNo: reference,
    classId: classroom.id,
    gender: data.gender === "F" ? "F" : "M",
    dob: typeof data.dob === "string" ? data.dob : "",
    guardian: typeof data.guardianName === "string" ? data.guardianName.trim() : "",
    guardianPhone: (app.phone || (typeof data.guardianPhone === "string" ? data.guardianPhone : "")).trim(),
    active: true,
    photo,
  };

  const shownClass = classroom.name;
  return {
    db: { ...db, classes, students: [...db.students, student] },
    added: true,
    classCreated,
    className: shownClass,
    message: `${name} was added to ${shownClass} in the ${app.level === "shs" ? "Senior High School" : "Basic School"} management system.`,
  };
}
