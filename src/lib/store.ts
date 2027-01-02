import { DAYS, PERIODS, DEFAULT_ID_CARD_DESIGN, defaultIdCardDesign, grade, waecGrade } from "./types";
import { calcShsSbaRow, getShsSbaConfig } from "./shsSba";
import { fixTimetableClashes } from "./schedule";
import { PAST_QUESTIONS } from "./pastQuestions";
import type { Attendance, ClassLevel, DB, Role, Score, SchoolClass, Student, Subject, SubjectBand, Teacher, TimetableEntry, User } from "./types";

const KEY = "sunrise.sms.v12";

export function loadDB(seed: DB): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(seed);
    const parsed = JSON.parse(raw) as DB;
    if (!parsed || typeof parsed !== "object") return structuredClone(seed);
    // Fill any missing list from an older saved copy, so one new list does not
    // throw away the school's records.
    const seeded = structuredClone(seed);
    const record = parsed as unknown as Record<string, unknown>;
    const listKeys = [
      "dropouts", "staffMeetings", "ratings", "payroll", "payrollProfiles", "questions", "comments", "requisitions",
      "scholarships", "clubs", "clubMembers", "duty", "meetings", "exams", "homework", "routes",
      "riders", "events", "assignments", "expenses", "health", "visitors", "library", "loans",
      "inventory", "leave", "messages", "promotions", "subjects", "classes", "teachers", "students",
      "communicationContacts", "communicationTemplates", "communicationQueue", "communicationLogs", "resultApprovals",
      "scores", "attendance", "payments", "notices", "timetable", "users", "conduct", "conductAssessments", "termDates", "sba",
      "shsSbaConfigs", "shsSbaScores", "shsSbaSheets", "shsSbaAudit",
      "kgAssessments", "bece", "mockBece", "wasce", "mockWasce", "teacherAttendance", "appraisals", "staff", "personalRecords",
      "spip", "trainings", "trainingAttendance", "plc", "plcAttendance", "tickets", "referrals", "accessCodes", "surveys",
    ] as const;
    let filledLists = false;
    // Older school files had no separate list of non-teaching workers. Start it empty
    // so demo workers are never added to a real school's payroll.
    if (!Array.isArray(record["payrollWorkers"])) {
      record["payrollWorkers"] = [];
      filledLists = true;
    }
    for (const key of listKeys) {
      if (!Array.isArray(record[key])) {
        record[key] = seeded[key];
        filledLists = true;
      }
    }
    // Add the standard BECE and WASSCE past-question bank. The school's own
    // questions stay, and a question the school removes stays removed.
    // `seen` remembers every standard question already offered, so new standard
    // questions can be added later without bringing removed ones back.
    const seenKey = "sunrise.past-questions.seen";
    const storedSeen = localStorage.getItem(seenKey);
    let seenIds: string[] = [];
    try {
      const parsedSeen = JSON.parse(storedSeen ?? "[]");
      if (Array.isArray(parsedSeen)) seenIds = parsedSeen.filter((x): x is string => typeof x === "string");
    } catch {
      seenIds = [];
    }
    const seen = new Set(seenIds);
    if (!storedSeen && localStorage.getItem("sunrise.past-questions.v1")) {
      // Older data already got the first bank (pb1..., pwc1..., pwe1...). Treat
      // all of those ids as seen, so a question the school removed does not come
      // back. The newer rows use pbx, pwx and pwy ids, so they are added once.
      for (const q of PAST_QUESTIONS) if (/^p(b|wc|we)\d+$/.test(q.id)) seen.add(q.id);
    }
    let addedPast = false;
    for (const q of PAST_QUESTIONS) {
      const at = parsed.questions.findIndex((x) => x.id === q.id);
      if (at !== -1) {
        // Keep the saved copy in line with the source paper, so a question
        // filed under the wrong subject is put under its right subject.
        const copy = structuredClone(q);
        if (JSON.stringify(parsed.questions[at]) !== JSON.stringify(copy)) {
          parsed.questions[at] = copy;
          addedPast = true;
        }
        seen.add(q.id);
        continue;
      }
      if (seen.has(q.id)) continue;
      parsed.questions.push(structuredClone(q));
      addedPast = true;
    }
    for (const q of PAST_QUESTIONS) seen.add(q.id);
    const seenNext = JSON.stringify([...seen]);
    if (seenNext !== storedSeen) localStorage.setItem(seenKey, seenNext);
    if (addedPast) filledLists = true;
    if (!parsed.school || typeof parsed.school !== "object") {
      parsed.school = seeded.school;
      filledLists = true;
    } else if (!parsed.school.level) {
      // Older school data has no school level yet. It is a basic school.
      parsed.school = { ...parsed.school, level: seeded.school.level ?? "basic" };
      filledLists = true;
    }
    // Add the ID card design to older saved data, and fill any new design option.
    if (!parsed.idCardDesign || typeof parsed.idCardDesign !== "object") {
      parsed.idCardDesign = { ...DEFAULT_ID_CARD_DESIGN };
      filledLists = true;
    } else {
      parsed.idCardDesign = { ...DEFAULT_ID_CARD_DESIGN, ...parsed.idCardDesign };
      const scale = Number(parsed.idCardDesign.scale);
      parsed.idCardDesign.scale = Number.isFinite(scale) && scale >= 50 && scale <= 150 ? scale : 100;
    }
    // Each level has its own ID card design. Fill missing parts from that level's starter design.
    if (parsed.idCardDesigns && typeof parsed.idCardDesigns === "object") {
      const savedDesigns = parsed.idCardDesigns as Record<string, unknown>;
      const cleanDesigns: NonNullable<DB["idCardDesigns"]> = {};
      for (const level of ["basic", "shs"] as const) {
        const saved = savedDesigns[level];
        if (!saved || typeof saved !== "object") continue;
        const design = { ...defaultIdCardDesign(level), ...(saved as Record<string, unknown>) };
        const scale = Number(design.scale);
        design.scale = Number.isFinite(scale) && scale >= 50 && scale <= 150 ? scale : 100;
        cleanDesigns[level] = design as NonNullable<DB["idCardDesigns"]>["basic"];
      }
      parsed.idCardDesigns = cleanDesigns;
    }
    // Add the public website settings to older saved data, and fill any new field.
    if (!parsed.website || typeof parsed.website !== "object") {
      parsed.website = seeded.website;
      filledLists = true;
    } else {
      parsed.website = { ...seeded.website, ...parsed.website };
    }
    // Add the communication center settings to older saved data.
    if (!parsed.communicationSettings || typeof parsed.communicationSettings !== "object") {
      parsed.communicationSettings = seeded.communicationSettings;
      filledLists = true;
    } else {
      parsed.communicationSettings = { ...(seeded.communicationSettings as NonNullable<DB["communicationSettings"]>), ...parsed.communicationSettings };
    }
    // Older files call the last basic classes JHS 1 to JHS 3. They are Basic 7 to Basic 9 now.
    const basicGradesKey = "sunrise.basic-grades.v1";
    if (!localStorage.getItem(basicGradesKey) && Array.isArray(parsed.classes) && Array.isArray(parsed.users)) {
      let renamed = false;
      for (const classroom of parsed.classes) {
        const match = /^JHS\s*([123])(.*)$/i.exec(classroom.name);
        if (match) {
          classroom.name = `Basic ${Number(match[1]) + 6}${match[2]}`;
          renamed = true;
        }
      }
      for (const account of parsed.users) {
        if (String(account.title) === "JHS Class Master") {
          account.title = "Basic Class Master";
          renamed = true;
        } else if (String(account.title) === "JHS Subject Teacher") {
          account.title = "Basic Subject Teacher";
          renamed = true;
        }
      }
      localStorage.setItem(basicGradesKey, "1");
      if (renamed) filledLists = true;
    }
    // Older school files use the level name JHS. The system now calls it Basic.
    const jhsToBasicKey = "sunrise.jhs-to-basic.v1";
    if (!localStorage.getItem(jhsToBasicKey)) {
      let changed = false;
      if (Array.isArray(parsed.classes)) {
        for (const c of parsed.classes) {
          if ((c.level as string) === "JHS") { c.level = "Basic"; changed = true; }
        }
      }
      if (Array.isArray(parsed.subjects)) {
        for (const s of parsed.subjects) {
          if (Array.isArray(s.bands)) {
            s.bands = s.bands.map((b: string) => (b === "JHS" ? "Basic" : b)) as SubjectBand[];
            changed = true;
          }
        }
      }
      if (Array.isArray(parsed.questions)) {
        for (const q of parsed.questions) {
          if ((q.level as string) === "JHS") { q.level = "Basic"; changed = true; }
        }
      }
      localStorage.setItem(jhsToBasicKey, "1");
      if (changed) filledLists = true;
    }
    // Add SHS subjects once, so older school data can run SHS classes too.
    const shsKey = "sunrise.shs-subjects.v1";
    if (!localStorage.getItem(shsKey) && Array.isArray(parsed.subjects)) {
      let changed = false;
      for (const subject of seeded.subjects) {
        if (!subject.bands?.includes("SHS")) continue;
        const found = parsed.subjects.find((s) => s.id === subject.id);
        if (!found) {
          parsed.subjects.push(subject);
          changed = true;
        } else if (!found.bands || !found.bands.includes("SHS")) {
          found.bands = [...(found.bands ?? []), "SHS"];
          changed = true;
        }
      }
      localStorage.setItem(shsKey, "1");
      if (changed) saveDB(parsed);
    }
    // Add the new SHS elective subjects and their bands to older saved data.
    const shsKey2 = "sunrise.shs-subjects.v2";
    if (!localStorage.getItem(shsKey2) && Array.isArray(parsed.subjects)) {
      let changed = false;
      for (const subject of seeded.subjects) {
        if (!subject.bands?.includes("SHS")) continue;
        const found = parsed.subjects.find((s) => s.id === subject.id);
        if (!found) {
          parsed.subjects.push(subject);
          changed = true;
        } else if (!found.bands || !found.bands.includes("SHS")) {
          found.bands = [...(found.bands ?? []), "SHS"];
          changed = true;
        }
      }
      localStorage.setItem(shsKey2, "1");
      if (changed) saveDB(parsed);
    }
    if (filledLists) saveDB(parsed);
    if (
      !parsed.students ||
      !parsed.scores ||
      !parsed.payments ||
      !parsed.timetable ||
      !parsed.conduct ||
      !parsed.assignments ||
      !parsed.library ||
      !parsed.loans ||
      !parsed.inventory ||
      !parsed.leave ||
      !parsed.messages ||
      !parsed.promotions ||
      !parsed.expenses ||
      !parsed.health ||
      !parsed.visitors ||
      !parsed.exams ||
      !parsed.homework ||
      !parsed.routes ||
      !parsed.riders ||
      !parsed.events ||
      !parsed.scholarships ||
      !parsed.clubs ||
      !parsed.clubMembers ||
      !parsed.duty ||
      !parsed.meetings ||
      !parsed.payroll ||
      !parsed.questions ||
      !parsed.comments ||
      !parsed.requisitions ||
      !parsed.ratings ||
      !parsed.dropouts ||
      !parsed.staffMeetings
    ) {
      return structuredClone(seed);
    }
    // Older saved data has no mock BECE marks or WASSCE results. Add the empty lists.
    if (!Array.isArray(parsed.mockBece)) parsed.mockBece = [];
    if (!Array.isArray(parsed.wasce)) parsed.wasce = [];
    if (!Array.isArray(parsed.mockWasce)) parsed.mockWasce = [];
    // Older demo data has leave dates with the last day before the first day. Swap them once.
    let swappedLeave = false;
    parsed.leave = parsed.leave.map((l) => {
      if (l.end < l.start) {
        swappedLeave = true;
        return { ...l, start: l.end, end: l.start };
      }
      return l;
    });
    if (swappedLeave) saveDB(parsed);
    // Older demo loans have a due date before the issue date. Give them two weeks.
    let fixedLoans = false;
    parsed.loans = parsed.loans.map((loan) => {
      if (loan.dueDate < loan.dateOut) {
        fixedLoans = true;
        const due = new Date(loan.dateOut);
        due.setDate(due.getDate() + 14);
        return { ...loan, dueDate: due.toISOString().slice(0, 10) };
      }
      return loan;
    });
    if (fixedLoans) saveDB(parsed);
    // Older demo conduct records call "Fighting" good conduct. The category decides the points.
    const goodConduct = ["Helping others", "Answering questions", "Neat work"];
    let fixedConduct = false;
    parsed.conduct = parsed.conduct.map((record) => {
      const kind = goodConduct.includes(record.category) ? "positive" : "concern";
      const points = kind === "positive" ? 2 : -1;
      if (record.kind !== kind || record.points !== points) {
        fixedConduct = true;
        return { ...record, kind, points };
      }
      return record;
    });
    if (fixedConduct) saveDB(parsed);
    // Older BECE results used the four best grades as the aggregate. The aggregate
    // is now the four core grades plus the two best electives, the same as Agg 4C+2E.
    let fixedBece = false;
    parsed.bece = parsed.bece.map((r) => {
      const aggregate = beceAggregateOf(r.grades) ?? 0;
      const status: "completed" | "resit" = aggregate > 0 && aggregate <= 24 ? "completed" : "resit";
      if (r.aggregate !== aggregate || r.status !== status) {
        fixedBece = true;
        return { ...r, aggregate, status };
      }
      return r;
    });
    if (fixedBece) saveDB(parsed);
    // Older demo timetables give a class a paper it does not study, and some use
    // many languages at once. A class keeps one language and only its own level.
    let fixedTimetable = false;
    const poolByBand = new Map<string, string[]>();
    const languageUsed = new Set<string>();
    parsed.timetable = parsed.timetable.map((entry) => {
      const band = subjectBand(parsed, entry.classId);
      if (!band) return entry;
      let pool = poolByBand.get(band);
      if (!pool) {
        pool = parsed.subjects
          .filter((s) => (!s.bands || s.bands.includes(band)) && !s.id.startsWith("gh-"))
          .map((s) => s.id);
        poolByBand.set(band, pool);
      }
      if (!pool.length) return entry;
      if (entry.subjectId.startsWith("gh-")) {
        // A class keeps one Ghanaian language. Any other language is replaced.
        const allowed = parsed.subjects.some((s) => s.id === entry.subjectId && (!s.bands || s.bands.includes(band)));
        if (allowed && !languageUsed.has(entry.classId)) {
          languageUsed.add(entry.classId);
          return entry;
        }
      } else if (pool.includes(entry.subjectId)) {
        return entry;
      }
      fixedTimetable = true;
      return { ...entry, subjectId: pool[(entry.period + entry.day.length) % pool.length] };
    });
    // The timetable must teach the same language that the report card shows.
    const languageByClass = new Map<string, string>();
    for (const c of parsed.classes) {
      const marked = markedSubjectIds(parsed, c.id);
      const language = parsed.subjects.find((s) => s.id.startsWith("gh-") && marked.has(s.id));
      if (language) languageByClass.set(c.id, language.id);
    }
    parsed.timetable = parsed.timetable.map((entry) => {
      const language = languageByClass.get(entry.classId);
      if (language && entry.subjectId.startsWith("gh-") && entry.subjectId !== language) {
        fixedTimetable = true;
        return { ...entry, subjectId: language };
      }
      return entry;
    });
    // A class that studies a Ghanaian language must see it in the timetable.
    // Every period is full, so the last period of Friday becomes the language lesson.
    for (const [classId, language] of languageByClass) {
      const rows = parsed.timetable.filter((e) => e.classId === classId);
      if (rows.some((e) => e.subjectId === language)) continue;
      const last = rows.find((e) => e.day === "Friday" && e.period === 8) ?? rows[rows.length - 1];
      if (!last) continue;
      parsed.timetable = parsed.timetable.map((e) =>
        e.classId === last.classId && e.day === last.day && e.period === last.period ? { ...e, subjectId: language } : e
      );
      fixedTimetable = true;
    }
    if (fixedTimetable) saveDB(parsed);
    // Drop assignments for subjects a class does not study.
    let prunedAssignments = false;
    const classSubjects = new Map<string, Set<string>>();
    for (const c of parsed.classes) {
      classSubjects.set(c.id, new Set(subjectsForClass(parsed, c.id).map((s) => s.id)));
    }
    parsed.assignments = parsed.assignments.filter((a) => {
      const keep = classSubjects.get(a.classId);
      const ok = keep ? keep.has(a.subjectId) : false;
      if (!ok) prunedAssignments = true;
      return ok;
    });
    if (prunedAssignments) saveDB(parsed);
    // A KG class teacher teaches every subject of the class. Fill the empty subject slots.
    let filledAssignments = false;
    for (const c of parsed.classes.filter((x) => x.level === "KG")) {
      if (!c.teacherId) continue;
      for (const s of subjectsForClass(parsed, c.id)) {
        if (!parsed.assignments.some((a) => a.classId === c.id && a.subjectId === s.id)) {
          parsed.assignments.push({ classId: c.id, subjectId: s.id, teacherId: c.teacherId });
          filledAssignments = true;
        }
      }
    }
    if (filledAssignments) saveDB(parsed);
    // Older SHS classes may not have a programme saved. Infer it from the class name
    // or the elective subjects so the programme selector and report sheet work.
    let fixedShsProgramme = false;
    parsed.classes = parsed.classes.map((c) => {
      if (c.level !== "SHS" || c.programme) return c;
      const text = c.name.toLowerCase();
      const ids = c.electives ?? [];
      let programme = "";
      if (/science/.test(text)) programme = "Science";
      else if (/business|commerce|account/.test(text)) programme = "Business";
      else if (/art/.test(text)) programme = "General Arts";
      else if (/technical|vocational|tvet/.test(text)) programme = "Technical & Vocational";
      else if (/home/.test(text)) programme = "Home Economics";
      else if (ids.some((id) => ["phy", "chem", "bio", "emat"].includes(id))) programme = "Science";
      else if (ids.some((id) => ["acc", "bus", "econ"].includes(id))) programme = "Business";
      else if (ids.some((id) => ["hist", "liteng", "gov", "geog", "crs"].includes(id))) programme = "General Arts";
      if (!programme && /^shs\s*\d/i.test(c.name.trim())) {
        const letter = c.stream || c.name.trim().match(/[A-D]$/)?.[0];
        if (letter === "A") programme = "Science";
        else if (letter === "B") programme = "Business";
        else if (letter === "C") programme = "General Arts";
      }
      if (!programme) return c;
      fixedShsProgramme = true;
      return { ...c, programme };
    });
    if (fixedShsProgramme) saveDB(parsed);
    // An SHS class teacher can record SBA for every subject of that class, including
    // the electives of Science, Business and other programmes. Fill the empty slots so
    // a teacher is not locked out of a programme's subjects.
    let filledShsAssignments = false;
    for (const c of parsed.classes.filter((x) => x.level === "SHS")) {
      if (!c.teacherId) continue;
      for (const s of subjectsForClass(parsed, c.id)) {
        if (!parsed.assignments.some((a) => a.classId === c.id && a.subjectId === s.id)) {
          parsed.assignments.push({ classId: c.id, subjectId: s.id, teacherId: c.teacherId });
          filledShsAssignments = true;
        }
      }
    }
    if (filledShsAssignments) saveDB(parsed);
    // A KG class sits no written paper. Drop any exam paper saved for one.
    const kgClasses = new Set(parsed.classes.filter((c) => c.level === "KG").map((c) => c.id));
    if (parsed.exams.some((e) => kgClasses.has(e.classId))) {
      parsed.exams = parsed.exams.filter((e) => !kgClasses.has(e.classId));
      saveDB(parsed);
    }
    // Give each teacher a sign-in account once. This runs one time only, so an
    // account the admin removes stays removed.
    const accountSeed = "sunrise.teacher-accounts.v1";
    if (!localStorage.getItem(accountSeed) && Array.isArray(parsed.users) && Array.isArray(parsed.teachers)) {
      const linked = new Set(parsed.users.map((u) => u.teacherId).filter(Boolean));
      for (const teacher of parsed.teachers) {
        if (linked.has(teacher.id)) continue;
        parsed.users.push({ id: `u-${teacher.id}`, name: teacher.name, email: teacher.email, password: "Teacher1@Shool", role: "teacher", teacherId: teacher.id });
      }
      localStorage.setItem(accountSeed, "1");
      saveDB(parsed);
    }
    // Give the school the super admin chain once. Existing school admins and head teachers stay.
    const superSeed = "sunrise.super-admins.v1";
    if (!localStorage.getItem(superSeed) && Array.isArray(parsed.users)) {
      const demo: User[] = [
        { id: "u-reg", name: "Regional Director", email: "regional@shacomputec.edu", password: "SuperAdmin1@Shool", role: "regional", region: "Greater Accra" },
        { id: "u-dis", name: "District Director", email: "district@shacomputec.edu", password: "District1@Shool", role: "district", region: "Greater Accra", district: "East Legon", supervisorId: "u-reg" },
        { id: "u-cir", name: "Circuit Supervisor", email: "circuit@shacomputec.edu", password: "Circuit1@Shool", role: "circuit", region: "Greater Accra", district: "East Legon", circuit: "East Legon Circuit 1", supervisorId: "u-dis" },
        { id: "u-it", name: "School IT Admin", email: "it@shacomputec.edu", password: "IT1@Shool", role: "it", region: "Greater Accra", district: "East Legon", circuit: "East Legon Circuit 1", school: "SHACOMPUTEC BASIC SCHOOL", supervisorId: "u-cir" },
      ];
      for (const u of demo) {
        if (!parsed.users.some((x) => x.id === u.id || x.email.toLowerCase() === u.email.toLowerCase())) {
          parsed.users.push(u);
        }
      }
      const itUser = parsed.users.find((x) => x.role === "it");
      if (itUser) {
        parsed.users = parsed.users.map((u) =>
          u.role === "head" && !u.supervisorId ? { ...u, school: u.school ?? parsed.school.name, supervisorId: itUser.id } : u
        );
      }
      localStorage.setItem(superSeed, "1");
      saveDB(parsed);
    }
    // Rename the school and its email domain to SHACOMPUTEC BASIC SCHOOL once.
    const rebrandKey = "sunrise.rebrand.shacomputec.v1";
    if (!localStorage.getItem(rebrandKey)) {
      let rebranded = false;
      if (parsed.school && /^sunrise/i.test(parsed.school.name ?? "")) {
        parsed.school.name = "SHACOMPUTEC BASIC SCHOOL";
        rebranded = true;
      }
      const fixEmail = (email: string) => email.replace(/@sunrise\.edu$/i, "@shacomputec.edu");
      const fixSchool = (school?: string) => (school && /^sunrise/i.test(school) ? "SHACOMPUTEC BASIC SCHOOL" : school);
      parsed.users = parsed.users.map((u) => {
        const email = fixEmail(u.email);
        const school = fixSchool(u.school);
        if (email !== u.email || school !== u.school) {
          rebranded = true;
          return { ...u, email, school };
        }
        return u;
      });
      parsed.teachers = parsed.teachers.map((t) => {
        const email = fixEmail(t.email);
        if (email !== t.email) {
          rebranded = true;
          return { ...t, email };
        }
        return t;
      });
      localStorage.setItem(rebrandKey, "1");
      if (rebranded) saveDB(parsed);
    }
    // Move old demo passwords to the new role pattern once. Passwords the user changed stay as they are.
    const credKey = "sunrise.credentials.pattern.v1";
    if (!localStorage.getItem(credKey) && Array.isArray(parsed.users)) {
      const swaps: Record<string, string> = {
        regional123: "SuperAdmin1@Shool",
        district123: "District1@Shool",
        circuit123: "Circuit1@Shool",
        it123: "IT1@Shool",
        admin123: "Admin1@Shool",
        head123: "Head1@Shool",
        teacher123: "Teacher1@Shool",
      };
      let changed = false;
      parsed.users = parsed.users.map((u) => {
        const next = u.password ? swaps[u.password] : undefined;
        if (!next) return u;
        changed = true;
        return { ...u, password: next };
      });
      localStorage.setItem(credKey, "1");
      if (changed) saveDB(parsed);
    }
    // No teacher may be in two classes in the same period. Repair old saved timetables.
    const repaired = fixTimetableClashes(parsed);
    if (repaired.changed) {
      saveDB(repaired.db);
      return repaired.db;
    }
    return parsed;
  } catch {
    return structuredClone(seed);
  }
}

export function saveDB(db: DB) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

export function resetDB(seed: DB): DB {
  const fresh = structuredClone(seed);
  saveDB(fresh);
  return fresh;
}

let idCounter = 0;

export function newId(prefix: string): string {
  // A running counter keeps ids from different records in the same list apart,
  // even when many are made in the same millisecond (for example a payroll run).
  idCounter = (idCounter + 1) % 1679616;
  return `${prefix}${Date.now().toString(36)}${idCounter.toString(36).padStart(4, "0")}${Math.floor(Math.random() * 1000)}`;
}

export const roleLabel: Record<Role, string> = {
  admin: "School Administrator",
  head: "Head Teacher",
  teacher: "Subject Teacher",
  developer: "System Developer",
  regional: "Regional Super Admin",
  district: "District Super Admin",
  circuit: "Circuit Super Admin",
  it: "School IT Super Admin",
};

/** The job title of a user, for example "Basic Class Master". */
export function staffTitle(user: User | undefined | null): string {
  if (!user) return "";
  if (user.role === "developer") return "System Developer";
  return user.title ?? roleLabel[user.role];
}

export function studentsInClass(db: DB, classId: string): Student[] {
  return db.students.filter((s) => s.classId === classId && s.active).sort((a, b) => a.name.localeCompare(b.name));
}

export function teacherOf(db: DB, classId: string): Teacher | undefined {
  const c = db.classes.find((x) => x.id === classId);
  return c ? db.teachers.find((t) => t.id === c.teacherId) : undefined;
}

export function scoreOf(db: DB, studentId: string, subjectId: string, term: number): number | undefined {
  return db.scores.find((s) => s.studentId === studentId && s.subjectId === subjectId && s.term === term)?.score;
}

export function studentTotal(db: DB, studentId: string, term: number): { total: number; average: number; count: number } {
  const student = db.students.find((s) => s.id === studentId);
  const subjectIds = new Set<string>();
  if (student) for (const s of subjectsForClass(db, student.classId)) subjectIds.add(s.id);
  for (const r of db.scores) if (r.studentId === studentId && r.term === term) subjectIds.add(r.subjectId);
  for (const r of db.sba) if (r.studentId === studentId && r.term === term) subjectIds.add(r.subjectId);
  let total = 0;
  let count = 0;
  for (const sid of subjectIds) {
    const parts = sbaParts(db, studentId, sid, term);
    if (parts.total > 0) {
      total += parts.total;
      count += 1;
    }
  }
  return { total, average: count ? total / count : 0, count };
}

export function classAverages(db: DB, classId: string, term: number): { student: Student; average: number }[] {
  return studentsInClass(db, classId).map((student) => ({
    student,
    average: studentTotal(db, student.id, term).average,
  }));
}

export function rankedClass(db: DB, classId: string, term: number): { student: Student; average: number; position: number }[] {
  const rows = classAverages(db, classId, term).sort((a, b) => b.average - a.average);
  return rows.map((row, index) => ({ ...row, position: index + 1 }));
}

export function classAverage(db: DB, classId: string, term: number): number {
  const rows = classAverages(db, classId, term).filter((r) => r.average > 0);
  if (!rows.length) return 0;
  return rows.reduce((sum, r) => sum + r.average, 0) / rows.length;
}

export function attendanceRate(db: DB, studentIds: string[]): number {
  const rows = db.attendance.filter((a) => studentIds.includes(a.studentId));
  if (!rows.length) return 0;
  return (rows.filter((r) => r.status !== "absent").length / rows.length) * 100;
}

export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function teacherClasses(db: DB, user: User): SchoolClass[] {
  if (user.role !== "teacher" || !user.teacherId) return db.classes;
  const t = db.teachers.find((x) => x.id === user.teacherId);
  if (!t) return [];
  return db.classes.filter((c) => t.classIds.includes(c.id));
}

export function teacherSubjects(db: DB, user: User) {
  if (user.role !== "teacher" || !user.teacherId) return db.subjects;
  const t = db.teachers.find((x) => x.id === user.teacherId);
  if (!t) return [];
  return db.subjects.filter((s) => t.subjectIds.includes(s.id));
}

/**
 * The subjects a user may score in one class. Subject Assignments chooses the
 * teacher for each subject. If the teacher has no assignment in this class
 * yet, the subject list on the teacher profile is used.
 */
export function teacherSubjectsForClass(db: DB, user: User, classId: string): Subject[] {
  const list = subjectsForClass(db, classId);
  if (user.role !== "teacher" || !user.teacherId) return list;
  const assigned = db.assignments.filter((a) => a.classId === classId && a.teacherId === user.teacherId).map((a) => a.subjectId);
  if (assigned.length) return list.filter((s) => assigned.includes(s.id));
  const t = db.teachers.find((x) => x.id === user.teacherId);
  return list.filter((s) => t?.subjectIds.includes(s.id));
}

/** The four core subjects of the BECE: English, Mathematics, Science, Social Studies. */
export const BECE_CORE_SUBJECTS = ["eng", "mat", "sci", "soc"];

/**
 * The WASSCE aggregate: the best three core grades plus the best three
 * elective grades. A lower number is better. Returns null when a grade is missing.
 */
export function wasceAggregateOf(grades: { subjectId: string; grade: number | null }[]): number | null {
  const marked = grades.filter((g): g is { subjectId: string; grade: number } => typeof g.grade === "number" && g.grade > 0);
  const core = marked
    .filter((g) => SHS_CORE_SUBJECTS.includes(g.subjectId))
    .map((g) => g.grade)
    .sort((a, b) => a - b)
    .slice(0, 3);
  const electives = marked
    .filter((g) => !SHS_CORE_SUBJECTS.includes(g.subjectId))
    .map((g) => g.grade)
    .sort((a, b) => a - b)
    .slice(0, 3);
  if (core.length < 3 || electives.length < 3) return null;
  return [...core, ...electives].reduce((sum, g) => sum + g, 0);
}

/** A WASSCE certificate needs credit (A1 to C6) in six or more subjects. */
export function wasceStatus(grades: { grade: number | null }[]): "completed" | "resit" {
  const credits = grades.filter((g) => typeof g.grade === "number" && g.grade >= 1 && g.grade <= 6).length;
  return credits >= 6 ? "completed" : "resit";
}

/**
 * The BECE aggregate: the four core grades plus the two best elective grades.
 * A lower number is better. Returns null when a mark is missing.
 */
export function beceAggregateOf(grades: { subjectId: string; grade: number | null }[]): number | null {
  const marked = grades.filter((g): g is { subjectId: string; grade: number } => typeof g.grade === "number" && g.grade > 0);
  const core = BECE_CORE_SUBJECTS.map((id) => marked.find((g) => g.subjectId === id)?.grade);
  const electives = marked
    .filter((g) => !BECE_CORE_SUBJECTS.includes(g.subjectId))
    .map((g) => g.grade)
    .sort((a, b) => a - b)
    .slice(0, 2);
  if (core.some((g) => g === undefined) || electives.length < 2) return null;
  return (core as number[]).reduce((sum, g) => sum + g, 0) + electives.reduce((sum, g) => sum + g, 0);
}

/** A short subject name for a wide table, for example "Eng" for "English Language". */
export function shortSubject(name: string): string {
  const list: [RegExp, string][] = [
    [/^Language and Literacy/, "Lit"],
    [/^Numeracy/, "Num"],
    [/^English/, "Eng"],
    [/^Mathematics/, "Maths"],
    [/^Science/, "Science"],
    [/^Social Studies/, "Soc Stud"],
    [/^Creative Arts and Design/, "C.A.D."],
    [/^Creative Arts/, "Creative"],
    [/^Career Technology/, "Car Tech"],
    [/^Computing/, "Comp"],
    [/^Religious and Moral/, "R.M.E."],
    [/^Physical and Health/, "P.H.E."],
    [/^Physical Education/, "P.E."],
    [/^Physics/, "Phy"],
    [/^Chemistry/, "Chem"],
    [/^Biology/, "Bio"],
    [/^Elective Mathematics/, "E.Math"],
    [/^Economics/, "Econ"],
    [/^Geography/, "Geog"],
    [/^Government/, "Gov"],
    [/^Literature/, "Lit"],
    [/^Financial Accounting/, "F. Acc"],
    [/^Business Management/, "Bus. Mgt"],
    [/^Christian Religious/, "C.R.S."],
    [/^Islamic Religious/, "I.R.S."],
    [/^Technical Drawing/, "Tech. Draw"],
    [/^Woodwork/, "Wood"],
    [/^Metalwork/, "Metal"],
    [/^Applied Electricity/, "App. Elec"],
    [/^Auto Mechanics/, "Auto Mech"],
    [/^Food and Nutrition/, "Food & Nut"],
    [/^Clothing and Textiles/, "Cloth & Tex"],
    [/^General Knowledge in Art/, "G.K.A."],
    [/^Core Mathematics/, "Core Maths"],
    [/^Integrated Science/, "Int. Science"],
    [/^French/, "French"],
    [/^Arabic/, "Arabic"],
    [/^Our World and Our People/, "O.W.O.P."],
    [/^Akan \(Asante/, "Twi"],
    [/^Akan \(Akuapem/, "Twi"],
    [/^Akan \(Fante/, "Fante"],
    [/^Dangme/, "Dangme"],
    [/^History/, "History"],
  ];
  return list.find(([test]) => test.test(name))?.[1] ?? name;
}

/** The class name without a stream, for example "KG 1" for "KG 1A". */
export function baseClassName(className: string, stream?: string): string {
  if (stream && className.endsWith(stream)) return className.slice(0, -stream.length).trim();
  const match = className.match(/^(.*\d)\s?[A-Z]$/);
  return match ? match[1].trim() : className;
}

/**
 * Check a new class name and stream. Returns a message to show, or "" when
 * the class can be saved. Used by Class Management and Admin Settings.
 */
export function classError(db: DB, rawName: string, stream: string): string {
  const base = baseClassName(rawName.trim());
  if (!base) return "Class Name is required.";
  const name = stream ? `${base}${stream}` : base;
  if (!stream && db.classes.some((c) => baseClassName(c.name, c.stream) === base)) {
    return `${base} already has a class. Choose a stream, for example ${base}A.`;
  }
  if (db.classes.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return `${name} already exists. Give the class a different name or stream.`;
  }
  return "";
}

/** The class name sets the level, so a "KG" class cannot become Primary by mistake. */
export function classLevelFor(rawName: string, fallback: ClassLevel): ClassLevel {
  const name = rawName.trim();
  if (/^kg\b/i.test(name)) return "KG";
  if (/^primary\b/i.test(name)) return "Primary";
  if (/^(basic\s*[789]|jhs)\b/i.test(name)) return "Basic";
  if (/^shs\b/i.test(name)) return "SHS";
  return fallback;
}

/** The grades of the school, in order, without a stream letter. */
export const GRADE_NAMES = [
  "KG 1",
  "KG 2",
  "Primary 1",
  "Primary 2",
  "Primary 3",
  "Primary 4",
  "Primary 5",
  "Primary 6",
  "Basic 7",
  "Basic 8",
  "Basic 9",
  "SHS 1",
  "SHS 2",
  "SHS 3",
];

const LEVEL_ORDER: Record<string, number> = { KG: 0, Primary: 1, Basic: 2, SHS: 3 };

/** True for the final basic class: Basic 9 (older files call it JHS 3). */
export function isBasic9(name: string | undefined): boolean {
  return /^(basic\s*9|jhs\s*3)\b/i.test((name ?? "").trim());
}

/** Classes in school order: KG 1, KG 2, Primary 1 to 6, Basic 7 to 9, then streams. */
export function sortClasses(classes: SchoolClass[]): SchoolClass[] {
  return [...classes].sort((a, b) => {
    const levelA = LEVEL_ORDER[a.level] ?? 9;
    const levelB = LEVEL_ORDER[b.level] ?? 9;
    if (levelA !== levelB) return levelA - levelB;
    const numberA = Number(a.name.match(/\d+/)?.[0] ?? 0);
    const numberB = Number(b.name.match(/\d+/)?.[0] ?? 0);
    if (numberA !== numberB) return numberA - numberB;
    return a.name.localeCompare(b.name);
  });
}

/** The name to show for a class. A grade with one stream shows its base name. */
export function displayClass(db: DB, classroom: { name: string; stream?: string }): string {
  const base = baseClassName(classroom.name, classroom.stream);
  const streams = db.classes.filter((c) => baseClassName(c.name, c.stream) === base).length;
  return streams > 1 ? classroom.name : base;
}

/** The name to show for a class id. */
export function classNameById(db: DB, classId: string | undefined, fallback = "—"): string {
  const classroom = db.classes.find((c) => c.id === classId);
  return classroom ? displayClass(db, classroom) : fallback;
}

/** The curriculum band for a class. */
export function subjectBand(db: DB, classId: string): SubjectBand | null {
  const classroom = db.classes.find((c) => c.id === classId);
  if (!classroom) return null;
  if (classroom.level === "KG") return "KG";
  if (classroom.level === "Basic") return "Basic";
  if (classroom.level === "SHS") return "SHS";
  const n = Number(classroom.name.match(/\d+/)?.[0] ?? "1");
  return n <= 3 ? "Lower Primary" : "Upper Primary";
}

/** Subject order on the SBA page and the report sheet. */
const CORE_SUBJECTS = ["lit", "num", "owop", "eng", "mat", "sci", "soc"];
const OPTIONAL_LANGUAGES = ["fre", "arabic"];

/** Subjects with marks in a class. The class studies the language that has marks. */
function markedSubjectIds(db: DB, classId: string): Set<string> {
  const students = new Set(studentsInClass(db, classId).map((s) => s.id));
  const marked = new Set<string>();
  for (const row of db.scores) if (students.has(row.studentId)) marked.add(row.subjectId);
  for (const row of db.sba) if (students.has(row.studentId)) marked.add(row.subjectId);
  return marked;
}

function subjectRank(subject: Subject, marked: Set<string>, index: number): number {
  const core = CORE_SUBJECTS.indexOf(subject.id);
  if (core >= 0) return 10 + core;
  const isGhanaian = subject.id.startsWith("gh-");
  const isOptional = OPTIONAL_LANGUAGES.includes(subject.id);
  if (isGhanaian) return marked.has(subject.id) ? 30 : 200 + index;
  if (subject.id === "ct") return 40;
  if (subject.id === "art" || subject.id === "cad") return 50;
  if (subject.id === "rme") return 60;
  if (isOptional) return marked.has(subject.id) ? 70 : 201 + index;
  return 100 + index;
}

/**
 * The subjects a class studies under the current curriculum, in this order:
 * core subjects, the Ghanaian language, Career Technology, Creative Arts and
 * Design, Religious and Moral Education, French or Arabic, then the rest.
 */
export function subjectsForClass(db: DB, classId: string): Subject[] {
  const band = subjectBand(db, classId);
  const classroom = db.classes.find((c) => c.id === classId);
  const all = !band ? db.subjects : db.subjects.filter((s) => !s.bands || s.bands.includes(band));
  const marked = markedSubjectIds(db, classId);
  // Show only the language the class studies. When no marks exist yet, show all
  // the languages so the user can choose one by entering marks.
  const languageChosen = all.some((s) => s.id.startsWith("gh-") && marked.has(s.id));
  const optionalChosen = all.some((s) => OPTIONAL_LANGUAGES.includes(s.id) && marked.has(s.id));
  let list = all.filter(
    (s) =>
      (!languageChosen || !s.id.startsWith("gh-") || marked.has(s.id)) &&
      (!optionalChosen || !OPTIONAL_LANGUAGES.includes(s.id) || marked.has(s.id))
  );
  // An SHS class studies the core subjects and the electives chosen for it.
  // An older SHS class with no electives saved yet keeps every SHS subject.
  const electives = classroom?.level === "SHS" ? classroom.electives : undefined;
  if (electives && electives.length) {
    list = list.filter(
      (s) =>
        SHS_CORE_SUBJECTS.includes(s.id) ||
        s.id.startsWith("gh-") ||
        OPTIONAL_LANGUAGES.includes(s.id) ||
        electives.includes(s.id)
    );
  }
  return list
    .map((subject, index) => ({ subject, index, rank: subjectRank(subject, marked, index) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((row) => row.subject);
}

/** The core subjects every Senior High School class studies. */
export const SHS_CORE_SUBJECTS = ["eng", "mat", "sci", "soc"];

/**
 * The subjects for WASSCE and Mock WASSCE. Core subjects come first, then the
 * electives chosen by the SHS 3 classes (or every elective when none are chosen).
 */
export function shsSubjects(db: DB): Subject[] {
  const all = db.subjects.filter((s) => !s.bands || s.bands.includes("SHS"));
  const candidates = db.classes.filter((c) => c.level === "SHS" && c.name.startsWith("SHS 3"));
  const pool = candidates.length ? candidates : db.classes.filter((c) => c.level === "SHS");
  const marked = new Set<string>();
  const chosen = new Set<string>();
  for (const c of pool) {
    for (const id of markedSubjectIds(db, c.id)) marked.add(id);
    for (const id of c.electives ?? []) chosen.add(id);
  }
  const isElective = (s: Subject) =>
    !SHS_CORE_SUBJECTS.includes(s.id) && !s.id.startsWith("gh-") && !OPTIONAL_LANGUAGES.includes(s.id);
  const hasChosenElective = all.some((s) => isElective(s) && (chosen.has(s.id) || marked.has(s.id)));
  // Languages and Arabic/French appear only after the class has marks in them.
  const list = all.filter((s) => {
    if (s.id.startsWith("gh-") || OPTIONAL_LANGUAGES.includes(s.id)) return marked.has(s.id);
    if (isElective(s) && hasChosenElective) return chosen.has(s.id) || marked.has(s.id);
    return true;
  });
  return list
    .map((subject, index) => ({ subject, index, rank: subjectRank(subject, marked, index) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((row) => row.subject);
}

/** Every SHS subject in paper order: core subjects first, then electives and languages. */
export function shsAllSubjects(db: DB): Subject[] {
  const all = db.subjects.filter((s) => !s.bands || s.bands.includes("SHS"));
  const rank = (s: Subject) => {
    const core = SHS_CORE_SUBJECTS.indexOf(s.id);
    if (core >= 0) return core;
    if (s.id.startsWith("gh-")) return 200;
    if (OPTIONAL_LANGUAGES.includes(s.id)) return 150;
    return 100;
  };
  return all
    .map((subject, index) => ({ subject, index, rank: rank(subject) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((row) => row.subject);
}

/**
 * The subjects for BECE and Mock BECE. Only basic 7 to 9 subjects appear, in the
 * same order as the SBA page. Languages come from the Basic 9 classes that sit
 * the examination.
 */
export function jhsSubjects(db: DB): Subject[] {
  const all = db.subjects.filter((s) => !s.bands || s.bands.includes("Basic"));
  const candidates = db.classes.filter((c) => isBasic9(c.name));
  const marked = new Set<string>();
  for (const c of candidates.length ? candidates : db.classes.filter((c) => c.level === "Basic")) {
    for (const id of markedSubjectIds(db, c.id)) marked.add(id);
  }
  const languageChosen = all.some((s) => s.id.startsWith("gh-") && marked.has(s.id));
  const optionalChosen = all.some((s) => OPTIONAL_LANGUAGES.includes(s.id) && marked.has(s.id));
  const list = all.filter(
    (s) =>
      (!languageChosen || !s.id.startsWith("gh-") || marked.has(s.id)) &&
      (!optionalChosen || !OPTIONAL_LANGUAGES.includes(s.id) || marked.has(s.id))
  );
  return list
    .map((subject, index) => ({ subject, index, rank: subjectRank(subject, marked, index) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((row) => row.subject);
}

export function upsertScore(db: DB, score: Score): DB {
  const others = db.scores.filter(
    (s) => !(s.studentId === score.studentId && s.subjectId === score.subjectId && s.term === score.term)
  );
  return { ...db, scores: [...others, score] };
}

export function upsertAttendance(db: DB, row: Attendance): DB {
  const others = db.attendance.filter((a) => !(a.studentId === row.studentId && a.date === row.date));
  return { ...db, attendance: [...others, row] };
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

export function averageLabel(value: number): string {
  return value > 0 ? value.toFixed(1) : "—";
}

export function money(value: number): string {
  return `₵\u00A0${value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function paidFor(db: DB, studentId: string, term: number): number {
  return db.payments.filter((p) => p.studentId === studentId && p.term === term).reduce((sum, p) => sum + p.amount, 0);
}

export function feeFor(db: DB, classId: string): number {
  return db.classes.find((c) => c.id === classId)?.fee ?? 0;
}

/** The value of a pupil's awards for one term. An award lowers what the guardian pays. */
export function scholarshipFor(db: DB, studentId: string, term: number): number {
  return (db.scholarships ?? [])
    .filter((s) => s.studentId === studentId && s.term === term)
    .reduce((sum, s) => sum + s.amount, 0);
}

export function balanceFor(db: DB, student: Student, term: number): number {
  return Math.max(0, feeFor(db, student.classId) - paidFor(db, student.id, term) - scholarshipFor(db, student.id, term));
}

export function collectedFor(db: DB, term: number): number {
  return db.payments.filter((p) => p.term === term).reduce((sum, p) => sum + p.amount, 0);
}

export function expectedFor(db: DB, term: number): number {
  const active = db.students.filter((s) => s.active);
  const activeIds = new Set(active.map((s) => s.id));
  const fees = active.reduce((sum, s) => sum + feeFor(db, s.classId), 0);
  // Only awards for pupils on the roll lower the fees counted here.
  const awards = (db.scholarships ?? [])
    .filter((s) => s.term === term && activeIds.has(s.studentId))
    .reduce((sum, s) => sum + s.amount, 0);
  return Math.max(0, fees - awards);
}

export function gradeSpread(db: DB, classIds: string[], term: number): { grade: number; count: number }[] {
  const ids = new Set(db.students.filter((s) => classIds.includes(s.classId)).map((s) => s.id));
  const rows = db.scores.filter((s) => s.term === term && ids.has(s.studentId));
  const counts = Array.from({ length: 9 }, (_, i) => ({ grade: i + 1, count: 0 }));
  for (const row of rows) counts[gradeValue(row.score) - 1].count++;
  return counts;
}

/** The grade number for a mark. It uses the same scale as the report sheet. */
function gradeValue(score: number): number {
  return grade(score).grade;
}

export function conductPoints(db: DB, studentId: string): number {
  return db.conduct.filter((c) => c.studentId === studentId).reduce((sum, c) => sum + c.points, 0);
}

export function sbaFinal(classScore: number, examScore: number): number {
  // SBA (100) is scaled to 50%. Exam (100) is scaled to 50%.
  return Math.round((classScore * 0.5 + examScore * 0.5) * 10) / 10;
}

export interface SBAParts {
  test1: number;
  test2: number;
  group: number;
  project: number;
  /** Class test + group work + project, out of 100. */
  sba: number;
  /** SBA scaled to 50%. For SHS this holds the IAS out of the configured IAS maximum. */
  sba50: number;
  exam: number;
  /** Exam scaled to 50%. For SHS this holds the examination contribution out of the configured weight. */
  exam50: number;
  /** Final total out of 100. */
  total: number;
  /** KG classwork, out of 50. Zero for other classes. */
  classwork: number;
  /** Where the numbers come from: a full SBA record, KG classwork and exam, one mark, or nothing. */
  source: "sba" | "kg" | "single" | "none";
  /** SHS-only values from the configured termly SBA policy. */
  shsMode?: boolean;
  shsRawTotal?: number | null;
  shsIas?: number | null;
  shsExamContribution?: number | null;
  shsFinalScore?: number | null;
  shsCatMax?: number;
  shsIasMax?: number;
  shsExamWeight?: number;
  shsExamMax?: number;
  shsRounding?: number;
  shsConfigVersion?: number;
  shsStatus?: "complete" | "incomplete" | "absent" | "missing";
  shsStudentStatus?: "present" | "absent" | "missing";
}

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Number.isFinite(n) ? n : 0));

/** True when a subject has a saved mark that should appear on the sheets. */
export function hasSubjectRecord(parts: SBAParts): boolean {
  if (parts.shsMode) return parts.shsStatus !== undefined;
  return parts.total > 0;
}

/**
 * The mark to show for a subject out of 100. SHS full records use the final score.
 * An SHS record that is not complete yet shows the parts entered so far, so
 * saved draft marks still appear on the report, master and grading sheets.
 */
export function subjectDisplayMark(parts: SBAParts): number | null {
  if (parts.shsMode) {
    if (parts.shsFinalScore !== null && parts.shsFinalScore !== undefined) return parts.shsFinalScore;
    const ias = parts.shsIas;
    const exam = parts.shsExamContribution;
    const hasIas = ias !== null && ias !== undefined;
    const hasExam = exam !== null && exam !== undefined;
    if (!hasIas && !hasExam) return null;
    return (hasIas ? ias : 0) + (hasExam ? exam : 0);
  }
  return parts.total > 0 ? parts.total : null;
}

/** The five SBA components and the final mark for one pupil and subject. */
export function sbaParts(db: DB, studentId: string, subjectId: string, term: number): SBAParts {
  // SHS uses the configured termly CAT + examination policy only. The old
  // 50/50 SBA path stays for Basic School and WASSCE grading stays separate.
  const shsStudent = db.students.find((s) => s.id === studentId);
  const shsClass = db.classes.find((c) => c.id === shsStudent?.classId);
  if (shsClass?.level === "SHS") {
    const config = getShsSbaConfig(db, db.school.academicYear);
    const score = (db.shsSbaScores ?? []).find(
      (s) =>
        s.studentId === studentId &&
        s.subjectId === subjectId &&
        s.term === term &&
        s.academicYear === db.school.academicYear
    );
    const calc = calcShsSbaRow(config, score);
    const zero = { test1: 0, test2: 0, group: 0, project: 0, sba: 0, sba50: 0, exam: 0, exam50: 0, total: 0, classwork: 0 };
    return {
      ...zero,
      source: calc.status === "complete" ? "sba" : "none",
      shsMode: true,
      shsRawTotal: calc.rawCatTotal,
      shsIas: calc.ias,
      shsExamContribution: calc.examContribution,
      shsFinalScore: calc.finalScore,
      shsCatMax: config.combinedMax,
      shsIasMax: config.iasMax,
      shsExamWeight: config.examWeight,
      shsExamMax: config.examMax,
      shsRounding: config.rounding,
      shsConfigVersion: config.version,
      shsStatus: score ? calc.status : undefined,
      shsStudentStatus: score?.status,
      test1: score?.cats?.[config.cats[0]?.id ?? ""] ?? 0,
      test2: score?.cats?.[config.cats[1]?.id ?? ""] ?? 0,
      group: score?.cats?.[config.cats[2]?.id ?? ""] ?? 0,
      project: score?.cats?.[config.cats[3]?.id ?? ""] ?? 0,
      sba: calc.rawCatTotal ?? 0,
      sba50: calc.ias ?? 0,
      exam: score?.exam ?? 0,
      exam50: calc.examContribution ?? 0,
      total: calc.finalScore ?? 0,
    };
  }
  const record = db.sba.find((s) => s.studentId === studentId && s.subjectId === subjectId && s.term === term);
  const row = db.scores.find((s) => s.studentId === studentId && s.subjectId === subjectId && s.term === term);
  const mark = row?.score;
  // KG keeps classwork and exam, each out of 50. Their sum is the term mark.
  if (row && (row.classwork !== undefined || row.exam !== undefined)) {
    const classwork = clamp(row.classwork ?? 0, 50);
    const exam = clamp(row.exam ?? 0, 50);
    const total = Math.round((classwork + exam) * 10) / 10;
    return { test1: 0, test2: 0, group: 0, project: 0, sba: classwork, sba50: classwork, exam, exam50: exam, total, classwork, source: "kg" };
  }
  const classScore = record ? record.classScore : mark === undefined ? 0 : Math.round((mark + 3) * 10) / 10;
  const exam = clamp(record ? record.examScore : mark === undefined ? 0 : Math.round((mark - 3) * 10) / 10, 100);
  const test1 = clamp(record?.test1 ?? classScore * 0.2, 20);
  const test2 = clamp(record?.test2 ?? classScore * 0.2, 20);
  const group = clamp(record?.group ?? classScore * 0.4, 40);
  const project = clamp(record?.project ?? classScore * 0.2, 20);
  const sba = Math.round((test1 + test2 + group + project) * 10) / 10;
  const sba50 = Math.round(sba * 0.5 * 10) / 10;
  const exam50 = Math.round(exam * 0.5 * 10) / 10;
  const source = record ? "sba" : mark === undefined ? "none" : "single";
  return { test1, test2, group, project, sba, sba50, exam, exam50, total: Math.round((sba50 + exam50) * 10) / 10, classwork: 0, source };
}

/**
 * The mock BECE grades for the Basic 9 pupils. WAEC ranks the candidates for
 * each paper on its own, so the mock scores are ranked the same way. The
 * aggregate is the four core grades plus the two best elective grades.
 * Zero means there are not enough grades yet.
 */
export function mockBECERows(db: DB, year: number): { studentId: string; grades: { subjectId: string; grade: number | null }[]; aggregate: number }[] {
  const jhs3 = db.students.filter((s) => isBasic9(db.classes.find((c) => c.id === s.classId)?.name));
  const subjects = jhsSubjects(db);
  const term = db.school.term;
  const rankOf = new Map<string, Map<string, number>>();
  for (const subject of subjects) {
    const scored = jhs3
      .map((p) => ({ id: p.id, score: mockScoreOf(db, p.id, subject.id, year) ?? scoreOf(db, p.id, subject.id, term) ?? 0 }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score);
    rankOf.set(subject.id, new Map(scored.map((row, i) => [row.id, i + 1])));
  }
  return jhs3.map((p) => {
    const grades = subjects.map((subject) => {
      const ranks = rankOf.get(subject.id) ?? new Map<string, number>();
      const rank = ranks.get(p.id);
      return { subjectId: subject.id, grade: rank ? waecGrade(rank, ranks.size).grade : null };
    });
    return { studentId: p.id, grades, aggregate: beceAggregateOf(grades) ?? 0 };
  });
}

/** The mock BECE score one pupil got in one subject, if it was entered. */
export function mockScoreOf(db: DB, studentId: string, subjectId: string, year: number): number | undefined {
  return db.mockBece?.find((m) => m.studentId === studentId && m.subjectId === subjectId && m.year === year)?.score;
}

/**
 * The mock WASSCE grades for the SHS 3 students. Each paper is ranked the
 * same way as the mock BECE. The aggregate is the best three core grades plus
 * the best three elective grades.
 */
export function mockWASCERows(db: DB, year: number): { studentId: string; grades: { subjectId: string; grade: number | null }[]; aggregate: number; credits: number }[] {
  const shs3 = db.students.filter((s) => {
    const c = db.classes.find((x) => x.id === s.classId);
    return c?.level === "SHS" && c.name.startsWith("SHS 3");
  });
  const subjects = shsSubjects(db);
  const term = db.school.term;
  const rankOf = new Map<string, Map<string, number>>();
  for (const subject of subjects) {
    const scored = shs3
      .map((p) => ({ id: p.id, score: mockWasceScoreOf(db, p.id, subject.id, year) ?? scoreOf(db, p.id, subject.id, term) ?? 0 }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score);
    rankOf.set(subject.id, new Map(scored.map((row, i) => [row.id, i + 1])));
  }
  return shs3.map((p) => {
    const grades = subjects.map((subject) => {
      const ranks = rankOf.get(subject.id) ?? new Map<string, number>();
      const rank = ranks.get(p.id);
      return { subjectId: subject.id, grade: rank ? waecGrade(rank, ranks.size).grade : null };
    });
    return {
      studentId: p.id,
      grades,
      aggregate: wasceAggregateOf(grades) ?? 0,
      credits: grades.filter((g) => typeof g.grade === "number" && g.grade >= 1 && g.grade <= 6).length,
    };
  });
}

/** The mock WASSCE score one student got in one subject, if it was entered. */
export function mockWasceScoreOf(db: DB, studentId: string, subjectId: string, year: number): number | undefined {
  return db.mockWasce?.find((m) => m.studentId === studentId && m.subjectId === subjectId && m.year === year)?.score;
}

export function termAverages(db: DB, studentId: string): { term: number; average: number }[] {
  return [1, 2, 3].map((term) => ({ term, average: studentTotal(db, studentId, term).average }));
}

export function predictTermAverage(db: DB, studentId: string): number {
  const rows = termAverages(db, studentId).filter((r) => r.average > 0);
  if (rows.length === 0) return 0;
  if (rows.length === 1) return rows[0].average;
  const last = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  return Math.max(0, Math.min(100, last.average + (last.average - prev.average)));
}

export function teacherAttendanceRate(db: DB, teacherId: string): number {
  const rows = db.teacherAttendance.filter((t) => t.teacherId === teacherId);
  if (!rows.length) return 0;
  return (rows.filter((r) => r.status !== "absent").length / rows.length) * 100;
}

export function appraisalTotal(a: { punctuality: number; preparation: number; delivery: number; results: number; conduct: number }): number {
  return Math.round(((a.punctuality + a.preparation + a.delivery + a.results + a.conduct) / 25) * 100);
}

export function applyAccessibility() {
  let prefs: { largeText?: boolean; contrast?: boolean; motion?: boolean } = {};
  try {
    const raw = localStorage.getItem("sunrise.a11y.v1");
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (parsed && typeof parsed === "object") prefs = parsed as typeof prefs;
  } catch {
    prefs = {};
  }
  document.body.classList.toggle("a11y-large", Boolean(prefs.largeText));
  document.body.classList.toggle("a11y-contrast", Boolean(prefs.contrast));
  document.body.classList.toggle("a11y-motion", Boolean(prefs.motion));
}

/** The class the pupils move to. A class without a stream letter also works. */
export function nextClassFor(db: DB, classId: string): SchoolClass | null {
  const classroom = db.classes.find((c) => c.id === classId);
  if (!classroom) return null;
  const base = baseClassName(classroom.name, classroom.stream);
  const match = base.match(/^(.+?)\s(\d)$/);
  if (!match) return null;
  const [, prefix, numText] = match;
  const num = Number(numText);
  let nextBase = "";
  if (prefix === "KG") nextBase = num === 1 ? "KG 2" : "Primary 1";
  else if (prefix === "Primary") nextBase = num === 6 ? "Basic 7" : `Primary ${num + 1}`;
  else if (prefix === "Basic" || prefix === "Basic") {
    // Older files name this level JHS 1 to JHS 3.
    const grade = prefix === "Basic" ? num + 6 : num;
    if (grade >= 9) return null;
    nextBase = `Basic ${grade + 1}`;
  } else if (prefix === "SHS") {
    if (num === 3) return null;
    nextBase = `SHS ${num + 1}`;
  } else return null;
  const stream = classroom.stream ?? "";
  const sameStream = db.classes.find((c) => baseClassName(c.name, c.stream) === nextBase && (c.stream ?? "") === stream);
  if (sameStream) return sameStream;
  // The next grade may have another stream. Take it only when it is the only class of that grade.
  const sameBase = db.classes.filter((c) => baseClassName(c.name, c.stream) === nextBase);
  return sameBase.length === 1 ? sameBase[0] : null;
}

/**
 * Add SHS 1 to SHS 3 classes with three streams each. Stream A is Science,
 * stream B is Business and stream C is General Arts, each with its electives
 * and a timetable. Classes that already exist are kept as they are.
 */
export function addShsClasses(db: DB): DB {
  const have = new Set(db.classes.map((c) => c.name.toLowerCase()));
  const fees = [520, 560, 620];
  const streams: { stream: string; programme: string; electives: string[] }[] = [
    { stream: "A", programme: "Science", electives: ["phy", "chem", "bio", "emat"] },
    { stream: "B", programme: "Business", electives: ["acc", "bus", "econ", "emat"] },
    { stream: "C", programme: "General Arts", electives: ["hist", "liteng", "gov", "geog", "crs"] },
  ];
  const languages = db.subjects.filter((s) => s.id.startsWith("gh-"));
  const newClasses: SchoolClass[] = [];
  const timetable: TimetableEntry[] = [];
  const extraClassIds = new Map<string, string[]>();
  let n = db.classes.length;
  for (let year = 1; year <= 3; year++) {
    for (const plan of streams) {
      const name = `SHS ${year}${plan.stream}`;
      if (have.has(name.toLowerCase())) continue;
      n += 1;
      const id = `cshs${n}`;
      const teacher = db.teachers.length ? db.teachers[n % db.teachers.length] : undefined;
      const electives = plan.electives.filter((sid) => db.subjects.some((s) => s.id === sid));
      newClasses.push({
        id,
        name,
        stream: plan.stream,
        level: "SHS",
        teacherId: teacher?.id ?? "",
        fee: fees[year - 1],
        programme: plan.programme,
        electives,
      });
      if (teacher) extraClassIds.set(teacher.id, [...(extraClassIds.get(teacher.id) ?? []), id]);
      const language = languages.length ? languages[n % languages.length] : undefined;
      const subjectIds = [
        ...SHS_CORE_SUBJECTS.filter((sid) => db.subjects.some((s) => s.id === sid)),
        ...electives,
        ...(language ? [language.id] : []),
      ];
      if (!subjectIds.length) continue;
      for (const day of DAYS) {
        for (const period of PERIODS) {
          const subjectId = subjectIds[(period + DAYS.indexOf(day) * 2 + n) % subjectIds.length];
          timetable.push({ classId: id, day, period, subjectId });
        }
      }
    }
  }
  const shsClassesWithoutStudents = db.classes.filter(
    (c) => c.level === "SHS" && !db.students.some((s) => s.classId === c.id && s.active)
  );
  if (!newClasses.length && shsClassesWithoutStudents.length === 0) return db;
  const classesToPopulate = [...newClasses, ...shsClassesWithoutStudents];
  // Add a small set of sample pupils to each new SHS class so pages such as
  // ID Card Builder, attendance and scores have pupils to work with.
  const maleNames = ["Kofi", "Yaw", "Kwabena", "Kojo", "Kwasi", "Emmanuel", "Isaac", "Michael", "Samuel", "Daniel"];
  const femaleNames = ["Ama", "Akosua", "Efua", "Adwoa", "Abena", "Esi", "Grace", "Ruth", "Sarah", "Esther"];
  const surnames = ["Mensah", "Boateng", "Owusu", "Asante", "Nyarko", "Appiah", "Danso", "Antwi", "Osei", "Frimpong"];
  const guardians = ["Mr. K. Boateng", "Mrs. A. Mensah", "Mr. S. Owusu", "Mrs. E. Adjei", "Mr. P. Boakye"];
  const newStudents: Student[] = [];
  let studentIndex = db.students.length;
  for (const classroom of classesToPopulate) {
    for (let k = 0; k < 6; k++) {
      const isMale = k % 2 === 0;
      const pool = isMale ? maleNames : femaleNames;
      const j = studentIndex;
      newStudents.push({
        id: `sshs${studentIndex + 1}`,
        name: `${pool[j % pool.length]} ${surnames[(j * 5) % surnames.length]}`,
        admissionNo: `SHS/2024/${String(studentIndex + 1).padStart(3, "0")}`,
        classId: classroom.id,
        gender: isMale ? "M" : "F",
        dob: `2008-${String((j % 12) + 1).padStart(2, "0")}-${String((j % 27) + 1).padStart(2, "0")}`,
        guardian: guardians[j % guardians.length],
        guardianPhone: `024 ${(100 + (j * 37) % 899).toString()} ${(1000 + (j * 91) % 8999).toString()}`,
        active: true,
      });
      studentIndex += 1;
    }
  }
  const nextDb = {
    ...db,
    classes: [...db.classes, ...newClasses],
    students: [...db.students, ...newStudents],
    teachers: db.teachers.map((t) =>
      extraClassIds.has(t.id) ? { ...t, classIds: [...new Set([...t.classIds, ...(extraClassIds.get(t.id) ?? [])])] } : t
    ),
    timetable: [...db.timetable, ...timetable],
  };
  // Give each new SHS class teacher an assignment for every subject of the class,
  // so SHS SBA works for every programme, not just General Arts.
  const newAssignments = [];
  for (const classroom of newClasses) {
    if (!classroom.teacherId) continue;
    for (const subject of subjectsForClass(nextDb, classroom.id)) {
      newAssignments.push({ classId: classroom.id, subjectId: subject.id, teacherId: classroom.teacherId });
    }
  }
  return {
    ...nextDb,
    assignments: [...(nextDb.assignments ?? db.assignments ?? []), ...newAssignments],
  };
}

export function defaultClassId(db: DB, classes: SchoolClass[]): string {
  return classes.find((c) => db.students.some((s) => s.classId === c.id && s.active))?.id ?? classes[0]?.id ?? "";
}

export function expenseTotal(db: DB, category?: string): number {
  return db.expenses.filter((e) => !category || e.category === category).reduce((sum, e) => sum + e.amount, 0);
}

export function openLoans(db: DB): number {
  return db.loans.filter((l) => !l.returnedOn).length;
}

export function isOverdue(dueDate: string): boolean {
  return dueDate < todayISO();
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const body = [headers.map(escape).join(","), ...rows.map((row) => row.map(escape).join(","))].join("\r\n");
  const blob = new Blob(["\uFEFF" + body], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
