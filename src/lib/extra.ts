import type {
  Appraisal,
  AccessCode,
  BECEResult,
  ConductRecord,
  DB,
  Club,
  ClubMember,
  DutyEntry,
  ExamEntry,
  Expense,
  CommentTemplate,
  Dropout,
  GuardianMeeting,
  PayrollMomoNetwork,
  PayrollProfile,
  PayrollRecord,
  PayrollStatus,
  PayrollWorker,
  Question,
  Requisition,
  Scholarship,
  StaffMeeting,
  SystemRating,
  HealthRecord,
  Homework,
  SchoolEvent,
  TransportRider,
  TransportRoute,
  Visitor,
  InventoryItem,
  KGAssessment,
  LeaveRequest,
  LibraryBook,
  LibraryLoan,
  MessageLog,
  PLCSession,
  PromotionLog,
  SPIPItem,
  StaffRecord,
  TeacherAttendance,
  Ticket,
  TrainingAttendance,
  TrainingEvent,
  Referral,
  SchoolClass,
  Student,
  Teacher,
} from "./types";
import { beceAggregateOf } from "./store";
import { PAST_QUESTIONS } from "./pastQuestions";
import { defaultPayrollSettings, recordFromPay } from "./payroll";

export const KG_SKILLS = [
  { id: "k1", name: "Speaks clearly in short sentences" },
  { id: "k2", name: "Counts and matches numbers to 20" },
  { id: "k3", name: "Holds a pencil and writes own name" },
  { id: "k4", name: "Shares and plays well with others" },
];

const upcoming = (count: number): string[] => {
  const out: string[] = [];
  const today = new Date();
  for (let ahead = 1; out.length < count; ahead++) {
    const d = new Date(today);
    d.setDate(today.getDate() + ahead);
    const day = d.getDay();
    if (day !== 0 && day !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
};

const workdays = (count: number): string[] => {
  const out: string[] = [];
  const today = new Date();
  for (let back = 0; out.length < count; back++) {
    const d = new Date(today);
    d.setDate(today.getDate() - back);
    const day = d.getDay();
    if (day !== 0 && day !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
};

export function buildExtra(
  students: Student[],
  teachers: Teacher[],
  classes: SchoolClass[]
): Omit<DB, "school" | "subjects" | "classes" | "teachers" | "students" | "scores" | "attendance" | "payments" | "notices" | "timetable" | "users"> {
  const days = workdays(10);

  const conductCategories = ["Helping others", "Late to class", "Homework not done", "Uniform", "Fighting", "Neat work", "Answering questions", "Noise making"];
  const conductNotes = [
    "Helped a younger pupil carry books.",
    "Late for the first period.",
    "Did not do the mathematics homework.",
    "Uniform was not complete.",
    "Quarrelled with a classmate.",
    "Exercise book is clean and complete.",
    "Answered well during the lesson.",
    "Made noise during quiet reading.",
  ];

  const conduct: ConductRecord[] = [];
  students.forEach((s, i) => {
    if (i % 3 !== 0) return;
    const category = conductCategories[i % conductCategories.length];
    const kind: ConductRecord["kind"] = ["Helping others", "Neat work", "Answering questions"].includes(category)
      ? "positive"
      : "concern";
    conduct.push({
      id: `c${i}`,
      studentId: s.id,
      date: days[(i % 5) + 1] ?? days[0],
      kind,
      category,
      note: conductNotes[i % conductNotes.length],
      points: kind === "positive" ? 2 : -1,
    });
  });

  const kgAssessments: KGAssessment[] = [];
  students
    .filter((s) => classes.find((c) => c.id === s.classId)?.level === "KG")
    .forEach((s, i) => {
      KG_SKILLS.forEach((skill, k) => {
        const rating = (1 + ((i + k) % 3)) as 1 | 2 | 3;
        kgAssessments.push({ studentId: s.id, term: 3, skillId: skill.id, rating });
      });
    });

  const jhs3Ids = classes.filter((c) => c.name.startsWith("Basic 9")).map((c) => c.id);
  const bece: BECEResult[] = students
    .filter((s) => jhs3Ids.includes(s.classId))
    .map((s, i) => {
      const grades = ["eng", "mat", "sci", "soc", "ict", "rme"].map((subjectId, k) => ({
        subjectId,
        grade: 1 + ((i * 3 + k * 2) % 6),
      }));
      const aggregate = beceAggregateOf(grades) ?? 0;
      return { studentId: s.id, year: 2026, grades, aggregate, status: (aggregate > 0 && aggregate <= 24 ? "completed" : "resit") as "completed" | "resit" };
    });

  const teacherAttendance: TeacherAttendance[] = [];
  teachers.forEach((t, i) => {
    days.forEach((date, d) => {
      const r = (i * 13 + d * 19) % 100;
      const status: TeacherAttendance["status"] = r < 4 ? "absent" : r < 9 ? "late" : "present";
      teacherAttendance.push({ teacherId: t.id, date, status });
    });
  });

  const appraisals: Appraisal[] = teachers.map((t, i) => ({
    teacherId: t.id,
    term: 3,
    punctuality: 3 + ((i + 1) % 3),
    preparation: 3 + ((i + 2) % 3),
    delivery: 3 + (i % 3),
    results: 3 + ((i + 1) % 2),
    conduct: 4 + (i % 2),
    note: "Observed twice this term. Keep the class workbook up to date.",
  }));

  const positions = ["Subject teacher", "Class teacher", "Head of department", "Assistant head", "Head teacher"];
  const staff: StaffRecord[] = teachers.map((t, i) => ({
    teacherId: t.id,
    position: positions[i % positions.length],
    appointmentDate: `20${15 + (i % 8)}-09-01`,
    ssnit: `C${String(100000 + i * 7919).slice(0, 7)}`,
    bank: ["GCB Bank", "Ecobank", "Fidelity Bank", "Absa Bank"][i % 4],
    qualification: ["B.Ed Basic Education", "B.A English", "B.Sc Mathematics", "Diploma in Education"][i % 4],
    leaveDays: 5 + (i % 15),
  }));

  const spip: SPIPItem[] = [
    { id: "sp1", focus: "Reading fluency", activity: "Thirty minutes of guided reading each morning for Primary 3 to 6", owner: "Efua Danso", due: days[0], status: "In progress" },
    { id: "sp2", focus: "Mathematics clinic", activity: "Saturday clinic for pupils below 45 in Mathematics", owner: "Kwame Appiah", due: days[2] ?? days[0], status: "In progress" },
    { id: "sp3", focus: "Attendance", activity: "Call each guardian when a pupil misses two days", owner: "Grace Ampofo", due: days[4] ?? days[0], status: "Done" },
    { id: "sp4", focus: "Fees", activity: "Send reminders and agree payment plans with guardians", owner: "Nana Adjei", due: days[6] ?? days[0], status: "Not started" },
    { id: "sp5", focus: "Teacher CPD", activity: "Run a workshop on assessment for learning", owner: "Kofi Ansah", due: days[8] ?? days[0], status: "Not started" },
  ];

  const trainings: TrainingEvent[] = [
    { id: "tr1", title: "Assessment for learning", date: days[2] ?? days[0], venue: "Assembly hall", facilitator: "GES Circuit Office", audience: "All teachers" },
    { id: "tr2", title: "Reading recovery methods", date: days[5] ?? days[0], venue: "Library", facilitator: "Efua Danso", audience: "Primary teachers" },
    { id: "tr3", title: "Digital skills for the classroom", date: days[8] ?? days[0], venue: "ICT lab", facilitator: "Kofi Ansah", audience: "Basic teachers" },
  ];

  const trainingAttendance: TrainingAttendance[] = trainings.flatMap((event, i) =>
    teachers.map((t, k) => ({ eventId: event.id, teacherId: t.id, present: (i + k) % 5 !== 0 }))
  );

  const plc: PLCSession[] = [
    { id: "plc1", title: "Reading strategies for large classes", date: days[1] ?? days[0], facilitator: "Efua Danso", notes: "Each group tried a paired reading routine." },
    { id: "plc2", title: "Marking and feedback", date: days[4] ?? days[0], facilitator: "Grace Ampofo", notes: "Agreed on two written comments per exercise." },
    { id: "plc3", title: "Mathematics problem solving", date: days[7] ?? days[0], facilitator: "Kwame Appiah", notes: "Shared the bar model approach." },
  ];

  const plcAttendance = plc.flatMap((session, i) =>
    teachers.map((t, k) => ({ eventId: session.id, teacherId: t.id, present: (i + k) % 4 !== 0 }))
  );

  const tickets: Ticket[] = [
    { id: "tk1", subject: "Mock BECE scores not showing", message: "The Basic 9 mock scores show zero on my page. Please check the upload.", status: "open", createdAt: days[1] ?? days[0], author: "Kofi Ansah" },
    { id: "tk2", subject: "Wrong class teacher name", message: "Primary 4 shows the wrong class teacher on the report card.", status: "closed", createdAt: days[4] ?? days[0], author: "Efua Danso" },
  ];

  const referrals: Referral[] = [
    { id: "rf1", name: "Bright Academy", phone: "024 555 1188", school: "Bright Academy, Tema", date: days[3] ?? days[0], status: "joined" },
    { id: "rf2", name: "Hopeful Basic School", phone: "055 221 7740", school: "Hopeful Basic School, Kumasi", date: days[5] ?? days[0], status: "pending" },
  ];

  const accessCodes: AccessCode[] = teachers.map((t, i) => ({
    teacherId: t.id,
    code: `SMS-${t.name.split(" ")[0].toUpperCase().slice(0, 4)}-${String(1000 + i * 137)}`,
  }));

  const assignments = classes.flatMap((c, ci) =>
    ["eng", "mat", "sci", "soc", "ict", "rme"].map((subjectId, si) => {
      const teacher = teachers.find((t) => t.classIds.includes(c.id) && t.subjectIds.includes(subjectId)) ?? teachers[(ci + si) % teachers.length];
      return { classId: c.id, subjectId, teacherId: teacher.id };
    })
  );

  const library: LibraryBook[] = [
    { id: "b1", title: "The Cockerel and the Fox", author: "K. Asare", copies: 12 },
    { id: "b2", title: "Ghana Our Homeland", author: "Ministry of Education", copies: 20 },
    { id: "b3", title: "Mathematics for Basic Schools 4", author: "A. Mensah", copies: 15 },
    { id: "b4", title: "Stories from the Village", author: "E. Adjei", copies: 9 },
    { id: "b5", title: "Science Around Us", author: "Y. Owusu", copies: 14 },
    { id: "b6", title: "English Practice Book 6", author: "R. Boateng", copies: 18 },
    { id: "b7", title: "The Young Farmer", author: "S. Koomson", copies: 7 },
    { id: "b8", title: "Counting with Objects", author: "A. Nyarko", copies: 10 },
  ];

  const addDays = (iso: string, count: number) => {
    const date = new Date(iso);
    date.setDate(date.getDate() + count);
    return date.toISOString().slice(0, 10);
  };
  // Four books came back. Five are still out, and their due date has passed.
  const loans: LibraryLoan[] = students.slice(0, 9).map((s, i) => {
    const dateOut = days[i < 4 ? 1 + (i % 3) : 9] ?? days[0];
    return {
      id: `ln${i + 1}`,
      bookId: library[i % library.length].id,
      studentId: s.id,
      dateOut,
      dueDate: i < 4 ? addDays(dateOut, 14) : days[2] ?? days[0],
      returnedOn: i < 4 ? days[0] : undefined,
    };
  });

  const inventory: InventoryItem[] = [
    { id: "iv1", name: "Dual desks", category: "Furniture", quantity: 120, condition: "Good", location: "Classrooms" },
    { id: "iv2", name: "Teacher tables", category: "Furniture", quantity: 22, condition: "Good", location: "Classrooms" },
    { id: "iv3", name: "Laptops", category: "ICT", quantity: 12, condition: "Fair", location: "ICT lab" },
    { id: "iv4", name: "Printers", category: "ICT", quantity: 2, condition: "Poor", location: "Office" },
    { id: "iv5", name: "Exercise books (pack)", category: "Stationery", quantity: 60, condition: "Good", location: "Store" },
    { id: "iv6", name: "Chalk boxes", category: "Stationery", quantity: 40, condition: "Good", location: "Store" },
    { id: "iv7", name: "Football", category: "Sports", quantity: 3, condition: "Fair", location: "Store" },
    { id: "iv8", name: "First aid kits", category: "Health", quantity: 4, condition: "Good", location: "Sick bay" },
  ];

  const leave: LeaveRequest[] = [
    // days[0] is today and each index goes back one workday, so the start is the older date.
    { id: "lv1", teacherId: teachers[3]?.id ?? teachers[0].id, start: days[3] ?? days[0], end: days[2] ?? days[0], reason: "Family event out of town.", status: "Approved", decidedBy: "Grace Ampofo" },
    { id: "lv2", teacherId: teachers[5]?.id ?? teachers[0].id, start: days[1] ?? days[0], end: days[1] ?? days[0], reason: "Medical review at the hospital.", status: "Pending" },
    { id: "lv3", teacherId: teachers[7]?.id ?? teachers[0].id, start: days[5] ?? days[0], end: days[4] ?? days[0], reason: "Wedding in the family.", status: "Pending" },
  ];

  const messages: MessageLog[] = students.slice(0, 5).map((s, i) => ({
    id: `ms${i + 1}`,
    date: days[i] ?? days[0],
    channel: i % 2 === 0 ? "SMS" : "Call",
    to: s.guardianPhone,
    studentId: s.id,
    body: i % 2 === 0 ? "Please clear the term fee balance before the examination week." : "We called about two days of absence. Thank you.",
  }));

  const promotions: PromotionLog[] = [];

  const expenseData: [string, string, number, string][] = [
    ["Electricity bill", "Utilities", 680, "ECG"],
    ["Water bill", "Utilities", 240, "Ghana Water"],
    ["Printer repair", "Repairs", 350, "TechFix Ltd"],
    ["Exercise books", "Stationery", 1200, "Kingdom Books"],
    ["Chalk and markers", "Stationery", 180, "Kingdom Books"],
    ["Staff transport", "Transport", 420, "Adjei Transport"],
    ["Feeding week 3", "Feeding", 950, "Mama Ama Catering"],
    ["Desk repair", "Repairs", 260, "Kofi Carpentry"],
    ["Internet bundle", "Utilities", 300, "Vodafone"],
    ["Sports equipment", "Sports", 480, "Sports Hub"],
  ];
  const expenses: Expense[] = expenseData.map(([item, category, amount, paidTo], i) => ({
    id: `ex${i + 1}`,
    date: days[i % days.length] ?? days[0],
    item,
    category,
    amount,
    paidTo,
  }));

  const complaints = ["Headache", "Stomach pain", "Malaria", "Small cut", "Cough", "Toothache"];
  const health: HealthRecord[] = students.slice(0, 9).map((s, i) => ({
    id: `h${i + 1}`,
    studentId: s.id,
    date: days[i % days.length] ?? days[0],
    complaint: complaints[i % complaints.length],
    treatment: ["Given paracetamol and water", "Rest for one hour", "Wound cleaned and dressed", "Referred to clinic", "Given cough syrup"][i % 5],
    attendedBy: ["Nana Adjei", "Grace Ampofo", "Akosua Bediako"][i % 3],
    referred: i % 4 === 3,
  }));

  const visitors: Visitor[] = [
    { id: "v1", name: "Mr. K. Owusu", phone: "024 555 1122", purpose: "Fee payment", personToSee: "School Administrator", timeIn: "09:15", timeOut: "09:40" },
    { id: "v2", name: "Mrs. A. Serwaa", phone: "055 221 8890", purpose: "Pupil illness", personToSee: "Class teacher, Primary 3A", timeIn: "10:05" },
    { id: "v3", name: "GES Circuit Officer", phone: "030 222 4411", purpose: "Routine visit", personToSee: "Head Teacher", timeIn: "11:30", timeOut: "12:45" },
    { id: "v4", name: "Mr. P. Addai", phone: "020 778 3311", purpose: "Book delivery", personToSee: "Librarian", timeIn: "13:10", timeOut: "13:35" },
    { id: "v5", name: "Ms. R. Amoah", phone: "027 118 2299", purpose: "Meeting with head", personToSee: "Head Teacher", timeIn: "14:00" },
  ];

  const ahead = upcoming(10);

  // KG classes sit no written paper, and each level sits its own subjects.
  const examPapers: Record<string, string[]> = {
    KG: [],
    "Lower Primary": ["eng", "mat", "sci", "owop", "rme", "art"],
    "Upper Primary": ["eng", "mat", "sci", "hist", "ict", "rme"],
    Basic: ["eng", "mat", "sci", "soc", "ict", "rme"],
    SHS: ["eng", "mat", "sci", "soc", "ict"],
  };
  const bandOf = (c: { name: string; level: string }): string => {
    if (c.level === "KG") return "KG";
    if (c.level === "Basic") return "Basic";
    if (c.level === "SHS") return "SHS";
    return Number(c.name.match(/\d+/)?.[0] ?? "1") <= 3 ? "Lower Primary" : "Upper Primary";
  };
  const examDays = [ahead[1] ?? days[0], ahead[2] ?? days[0], ahead[3] ?? days[0]];
  const exams: ExamEntry[] = classes.flatMap((c) =>
    (examPapers[bandOf(c)] ?? []).map((subjectId, i) => ({
      id: `exm${c.id}${i}`,
      classId: c.id,
      subjectId,
      date: examDays[Math.floor(i / 2)] ?? examDays[0],
      start: i % 2 === 0 ? "08:30" : "11:00",
      duration: 90,
      venue: c.level === "Basic" ? "Assembly hall" : "Classroom",
    }))
  );

  const homeworkTitles: [string, string, string][] = [
    ["eng", "Read pages 24 to 27", "Answer questions 1 to 5 in the exercise book."],
    ["mat", "Fractions worksheet", "Complete questions 1 to 12. Show all working."],
    ["sci", "Draw and label a plant", "Use a full page. Name the stem, leaf and root."],
    ["soc", "My community interview", "Ask one elder about the history of your town."],
    ["ict", "Keyboard practice", "Practise the home row for ten minutes each night."],
    ["rme", "Memory verse", "Learn the verse and write it out twice."],
  ];
  const homework: Homework[] = classes.slice(0, 12).flatMap((c, ci) =>
    homeworkTitles.slice(0, 2).map(([subjectId, title, detail], k) => ({
      id: `hw${ci}${k}`,
      classId: c.id,
      subjectId,
      title,
      detail,
      assignedOn: days[k] ?? days[0],
      dueDate: ahead[k] ?? ahead[0],
      teacherId: c.teacherId,
    }))
  );

  const routes: TransportRoute[] = [
    { id: "rt1", name: "Route A · Adenta", driver: "Yaw Mensah", phone: "024 331 8877", vehicle: "GT 4521-22", seats: 34 },
    { id: "rt2", name: "Route B · Madina", driver: "Kojo Badu", phone: "055 902 1145", vehicle: "GR 7788-21", seats: 34 },
    { id: "rt3", name: "Route C · Tema Station", driver: "Issah Fuseini", phone: "020 447 6621", vehicle: "GW 1204-20", seats: 30 },
    { id: "rt4", name: "Route D · Ashaiman", driver: "Peter Nii", phone: "027 665 3390", vehicle: "GX 9932-19", seats: 30 },
  ];
  const riders: TransportRider[] = students
    .filter((_, i) => i % 4 === 0)
    .map((s, i) => ({ studentId: s.id, routeId: routes[i % routes.length].id }));

  const events: SchoolEvent[] = [
    { id: "ev1", title: "Third term examinations begin", date: ahead[1] ?? days[0], kind: "Exam", note: "All classes. Start at 08:30 each day." },
    { id: "ev2", title: "Inter-house sports", date: ahead[4] ?? days[0], kind: "Sports", note: "School field. Pupils come in house colours." },
    { id: "ev3", title: "PTA general meeting", date: ahead[6] ?? days[0], kind: "PTA", note: "Assembly hall at 10:00. Fee report will be shared." },
    { id: "ev4", title: "Term ends", date: ahead[9] ?? days[0], kind: "Term", note: "Report cards go home on the last day." },
    { id: "ev5", title: "Reading week", date: days[2] ?? days[0], kind: "Other", note: "Each class visits the library twice." },
    { id: "ev6", title: "Founder's day holiday", date: days[5] ?? days[0], kind: "Holiday", note: "School is closed. No lessons." },
    { id: "ev7", title: "Basic 9 mock examination", date: days[7] ?? days[0], kind: "Exam", note: "Basic 9 only. Timetable on the notice board." },
    { id: "ev8", title: "BECE registration closes", date: ahead[8] ?? days[0], kind: "Other", note: "Send the list to the circuit office." },
  ];

  const scholarshipData: [string, string, number, string][] = [
    ["Needy but brilliant pupil award", "SHACOMPUTEC Old Pupils", 600, "Full term fee covered."],
    ["Sports scholarship", "Adenta Youth Fund", 400, "Travel and kit for the athletics team."],
    ["Girl child science award", "Women in STEM Ghana", 550, "Books and a calculator."],
    ["Reading prize", "Palm Books Ltd", 250, "Book voucher for the library."],
    ["BECE top pupil support", "Mr. K. Owusu", 500, "Extra classes and mock papers."],
    ["Orphan support grant", "Hope Foundation", 700, "Feeding and uniform."],
    ["Music talent award", "SHACOMPUTEC PTA", 300, "Instrument lessons."],
    ["Attendance award", "School Management", 200, "Gift and certificate."],
  ];
  const scholarships: Scholarship[] = scholarshipData.map(([name, sponsor, amount, note], i) => {
    const student = students[(i * 17) % Math.max(1, students.length)];
    const fee = classes.find((c) => c.id === student?.classId)?.fee ?? amount;
    return {
      id: `sc${i + 1}`,
      studentId: student?.id ?? "",
      name,
      sponsor,
      // An award never costs more than the term fee of the pupil's class.
      amount: Math.min(amount, fee),
      term: 3,
      note,
    };
  });

  const clubs: Club[] = [
    { id: "cl1", name: "Science and Maths Club", patron: "Kwame Appiah", day: "Tuesday", venue: "ICT lab" },
    { id: "cl2", name: "Drama and Culture Club", patron: "Efua Danso", day: "Wednesday", venue: "Assembly hall" },
    { id: "cl3", name: "Football and Athletics", patron: "Kofi Ansah", day: "Thursday", venue: "School field" },
    { id: "cl4", name: "Reading Club", patron: "Akosua Bediako", day: "Monday", venue: "Library" },
    { id: "cl5", name: "Cadet Corps", patron: "Grace Ampofo", day: "Friday", venue: "School field" },
    { id: "cl6", name: "Environmental Club", patron: "Nana Adjei", day: "Friday", venue: "Science corner" },
  ];
  const memberRoles = ["Member", "Member", "Member", "Secretary", "Member", "Leader"];
  const clubMembers: ClubMember[] = clubs.flatMap((club, ci) =>
    students.slice(ci * 6, ci * 6 + 8).map((s, k) => ({
      clubId: club.id,
      studentId: s.id,
      role: memberRoles[(ci + k) % memberRoles.length],
    }))
  );

  const duties = ["Morning assembly", "Break supervision", "Closing duty", "Compound cleaning"];
  const duty: DutyEntry[] = ahead.slice(0, 8).flatMap((date, i) =>
    [0, 1].map((k) => ({
      id: `dt${i}${k}`,
      date,
      teacherId: teachers[(i * 2 + k) % Math.max(1, teachers.length)]?.id ?? "",
      duty: duties[(i + k) % duties.length],
      note: k === 0 ? "Report by 07:00." : "Check the compound before you leave.",
    }))
  );

  const meetingReasons = ["Low marks in Mathematics", "Fee balance", "Frequent absence", "Behaviour in class", "Reading progress", "Health follow-up"];
  const meetings: GuardianMeeting[] = students.slice(0, 6).map((s, i) => ({
    id: `gm${i + 1}`,
    studentId: s.id,
    date: days[i % days.length] ?? days[0],
    staff: ["Nana Adjei", "Grace Ampofo", "Kwame Appiah"][i % 3],
    reason: meetingReasons[i],
    note: "Guardian came to the office. We agreed on a plan for the term.",
    followUp: ahead[i % ahead.length] ?? ahead[0],
  }));

  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const paySettings = defaultPayrollSettings(month);
  const momoNetworks: PayrollMomoNetwork[] = ["MTN MoMo", "Telecel Cash", "AT Money"];
  const momoPrefix: Record<PayrollMomoNetwork, string> = { "MTN MoMo": "024", "Telecel Cash": "020", "AT Money": "027" };
  const momoDetails = (index: number): { network: PayrollMomoNetwork; number: string } => {
    const network = momoNetworks[index % momoNetworks.length];
    return { network, number: `${momoPrefix[network]}${String(4000000 + index * 137).slice(-7)}` };
  };
  const payroll: PayrollRecord[] = teachers.map((t, i) => {
    const basic = 1800 + (i % 8) * 320;
    const housingAllowance = 120 + (i % 3) * 40;
    const transportAllowance = 100 + (i % 4) * 30;
    const otherAllowance = i % 5 === 0 ? 150 : 0;
    const loanDeduction = i % 7 === 0 ? 200 : 0;
    const status: PayrollStatus = i < teachers.length - 5 ? "Paid" : i < teachers.length - 2 ? "Approved" : "Draft";
    const payMethod = i % 3 === 2 ? "Mobile Money" : "Bank Transfer";
    const momo = payMethod === "Mobile Money" ? momoDetails(i) : undefined;
    return recordFromPay({
      id: `py${i + 1}`,
      teacherId: t.id,
      month,
      pay: { basic, housingAllowance, transportAllowance, otherAllowance, loanDeduction },
      settings: paySettings,
      status,
      paidOn: status === "Paid" ? `${month}-25` : undefined,
      payMethod,
      momoNetwork: momo?.network,
      momoNumber: momo?.number,
      paymentRef: status === "Paid" && payMethod === "Mobile Money" ? `MM${month.replace("-", "")}${1000 + i}` : undefined,
      note: i % 6 === 0 ? "Extra classes paid this month." : "",
    });
  });
  const payrollProfiles: PayrollProfile[] = teachers.map((t, i) => {
    const row = payroll[i];
    const momo = row.payMethod === "Mobile Money" ? momoDetails(i) : undefined;
    return {
      teacherId: t.id,
      basic: row.basic,
      housingAllowance: row.housingAllowance ?? 0,
      transportAllowance: row.transportAllowance ?? 0,
      otherAllowance: row.otherAllowance ?? 0,
      ssnitNo: staff[i]?.ssnit ?? "",
      tin: `TIN-C${String(1000000 + i * 3571).slice(0, 7)}`,
      bank: staff[i]?.bank ?? "",
      bankAccount: `012${String(1000000 + i * 7919).slice(0, 7)}`,
      payMethod: row.payMethod ?? "Bank Transfer",
      momoNetwork: momo?.network,
      momoNumber: momo?.number,
      active: true,
      updatedAt: now.toISOString(),
    };
  });

  // Non-teaching workers are paid through the same monthly payroll.
  const payrollWorkers: PayrollWorker[] = [
    { id: "w1", name: "Kwesi Amankwah", position: "Accountant", phone: "0244000801" },
    { id: "w2", name: "Joyce Tetteh", position: "School Secretary", phone: "0208000802" },
    { id: "w3", name: "Musah Fuseini", position: "Security Guard", phone: "0244000803" },
    { id: "w4", name: "Mary Sackey", position: "Cook", phone: "0208000804" },
    { id: "w5", name: "Kofi Boateng", position: "Driver", phone: "0244000805" },
    { id: "w6", name: "Efua Quaye", position: "Cleaner", phone: "0208000806" },
  ];
  const workerPay: { basic: number; housing: number; transport: number; method: "Bank Transfer" | "Mobile Money"; status: PayrollStatus }[] = [
    { basic: 2600, housing: 260, transport: 180, method: "Bank Transfer", status: "Paid" },
    { basic: 1900, housing: 180, transport: 140, method: "Bank Transfer", status: "Paid" },
    { basic: 1400, housing: 120, transport: 100, method: "Mobile Money", status: "Paid" },
    { basic: 1300, housing: 100, transport: 90, method: "Mobile Money", status: "Approved" },
    { basic: 1600, housing: 130, transport: 120, method: "Mobile Money", status: "Paid" },
    { basic: 1250, housing: 100, transport: 80, method: "Mobile Money", status: "Draft" },
  ];
  payrollWorkers.forEach((worker, i) => {
    const info = workerPay[i];
    const momo = info.method === "Mobile Money" ? momoDetails(teachers.length + i) : undefined;
    const record = recordFromPay({
      id: `pyw${i + 1}`,
      teacherId: worker.id,
      month,
      pay: { basic: info.basic, housingAllowance: info.housing, transportAllowance: info.transport },
      settings: paySettings,
      status: info.status,
      paidOn: info.status === "Paid" ? `${month}-25` : undefined,
      payMethod: info.method,
      momoNetwork: momo?.network,
      momoNumber: momo?.number,
      paymentRef: info.status === "Paid" && info.method === "Mobile Money" ? `MM${month.replace("-", "")}${2000 + i}` : undefined,
      note: "",
    });
    payroll.push(record);
    payrollProfiles.push({
      teacherId: worker.id,
      basic: info.basic,
      housingAllowance: info.housing,
      transportAllowance: info.transport,
      otherAllowance: 0,
      ssnitNo: `W${String(100000 + (i + 1) * 37)}`,
      tin: `TIN-W${String(1000000 + i * 4111).slice(0, 7)}`,
      bank: info.method === "Bank Transfer" ? "GCB Bank" : "",
      bankAccount: info.method === "Bank Transfer" ? `014${String(1000000 + i * 6113).slice(0, 7)}` : "",
      payMethod: info.method,
      momoNetwork: momo?.network,
      momoNumber: momo?.number,
      active: true,
      updatedAt: now.toISOString(),
    });
  });

  const questionData: [string, Question["level"], Question["type"], string, number][] = [
    ["eng", "Primary", "Objective", "Choose the correct plural of 'child'. A. childs  B. children  C. childes", 1],
    ["eng", "Primary", "Short answer", "Write two sentences about your school.", 4],
    ["eng", "Basic", "Essay", "Write a letter to your friend about your last holiday. Use about 150 words.", 10],
    ["eng", "Basic", "Objective", "Which word is an adverb? A. quick  B. quickly  C. quickness", 1],
    ["mat", "Primary", "Objective", "What is 7 x 8? A. 54  B. 56  C. 58", 1],
    ["mat", "Primary", "Short answer", "Add 2/5 and 1/5. Write the answer in its simplest form.", 3],
    ["mat", "Basic", "Short answer", "Solve for x: 3x + 7 = 22.", 5],
    ["mat", "Basic", "Essay", "A trader buys 40 bags of maize at GH₵120 each. Show the full working for the profit.", 10],
    ["sci", "Primary", "Objective", "Which part of the plant makes food? A. root  B. leaf  C. stem", 1],
    ["sci", "Primary", "Short answer", "Name three sources of water in your community.", 3],
    ["sci", "Basic", "Short answer", "State two differences between living and non-living things.", 4],
    ["sci", "Basic", "Essay", "Explain the water cycle with a labelled diagram.", 10],
    ["soc", "Primary", "Short answer", "Name the capital town of the Greater Accra Region.", 2],
    ["soc", "Basic", "Objective", "The Volta River empties into the A. Atlantic Ocean  B. Lake Bosomtwe  C. Volta Lake", 1],
    ["ict", "Primary", "Objective", "Which key moves the cursor to the next line? A. Shift  B. Enter  C. Tab", 1],
    ["ict", "Basic", "Short answer", "Write the steps to save a document.", 4],
    ["rme", "Primary", "Short answer", "Name two ways to show respect to an elder.", 2],
    ["rme", "Basic", "Essay", "Describe the importance of honesty in school life.", 8],
    ["mat", "KG", "Objective", "Count the objects: how many apples? A. 3  B. 4  C. 5", 1],
    ["eng", "KG", "Short answer", "Say the sound of the letter 'b'. Give one word that starts with it.", 2],
  ];
  const questions: Question[] = questionData.map(([subjectId, level, type, text, marks], i) => ({
    id: `q${i + 1}`,
    subjectId,
    level,
    type,
    text,
    marks,
  }));

  const commentData: [CommentTemplate["band"], string][] = [
    ["Excellent", "An outstanding term. Keeps the same focus next term."],
    ["Excellent", "Works with care and finishes every task on time. A real example to the class."],
    ["Excellent", "Reads widely and asks good questions. Keep this standard."],
    ["Good", "A good term of work. More attention to spelling will lift the marks."],
    ["Good", "Steady progress. Answers well in class but must check the work before handing it in."],
    ["Good", "Works hard and takes part in lessons. Practise mathematics at home."],
    ["Average", "Fair work this term. More reading at home will help."],
    ["Average", "Shows effort but needs to complete homework on time."],
    ["Average", "The marks can improve with regular revision. Attend the Saturday clinic."],
    ["Weak", "Needs close support in reading and number work. Guardian should meet the class teacher."],
    ["Weak", "Misses many lessons. Attendance must improve before the next term."],
    ["Weak", "Struggles with the basics. A small group lesson is advised."],
  ];
  const comments: CommentTemplate[] = commentData.map(([band, text], i) => ({ id: `cm${i + 1}`, band, text }));

  const reqData: [string, number, string, string][] = [
    ["Exercise books (pack)", 6, "Efua Danso", "Primary 3"],
    ["Chalk boxes", 10, "Kwame Appiah", "Basic 7"],
    ["First aid kit", 2, "Akosua Bediako", "Sick bay"],
    ["Football", 2, "Kofi Ansah", "Sports"],
    ["Printer toner", 3, "Nana Adjei", "Office"],
    ["Dual desk", 8, "Grace Ampofo", "Primary 5"],
  ];
  const reqStatus: Requisition["status"][] = ["Issued", "Approved", "Pending", "Pending", "Issued", "Rejected"];
  const requisitions: Requisition[] = reqData.map(([item, quantity, requestedBy, department], i) => ({
    id: `rq${i + 1}`,
    date: days[i % days.length] ?? days[0],
    item,
    quantity,
    requestedBy,
    department,
    status: reqStatus[i],
    note: i === 5 ? "Wait for the next stock delivery." : "",
  }));

  const ratingData: [number, string, string][] = [
    [5, "The report cards save me hours at the end of term.", "Efua Danso"],
    [4, "Easy to use. I would like a page for bus routes.", "Kofi Ansah"],
    [4, "Score entry is fast and the totals are correct every time.", "Yaa Ofori"],
    [3, "Good, but the menu has many pages. A search box would help.", "Akosua Bediako"],
  ];
  const ratings: SystemRating[] = ratingData.map(([stars, comment, author], i) => ({
    id: `rt${i + 1}`,
    stars,
    comment,
    date: days[i % days.length] ?? days[0],
    author,
  }));

  // Take one pupil from each level, so no single class loses more than one pupil.
  const dropoutPupils = [students[2], students[100], students[students.length - 10]].filter(Boolean);
  const dropoutData: [string, string, string][] = [
    ["Moved to another town with the family", "Kumasi", "The guardian called the office."],
    ["Transferred to a private school", "Bright Academy, Tema", "Records sent on request."],
    ["Stayed home to help the family business", "—", "Class teacher will follow up next term."],
  ];
  const dropouts: Dropout[] = dropoutPupils.map((s, i) => {
    s.active = false;
    return {
      id: `dp${i + 1}`,
      studentId: s.id,
      date: days[i + 1] ?? days[0],
      reason: dropoutData[i][0],
      destination: dropoutData[i][1],
      note: dropoutData[i][2],
    };
  });

  const staffMeetings: StaffMeeting[] = [
    {
      id: "sm1",
      title: "End of term staff meeting",
      date: days[0],
      chair: "Nana Adjei",
      attendees: "All teaching staff",
      agenda: "Report cards, examination conduct, next term planning",
      minutes: "Each class teacher must finish the report cards by Friday. Examination papers are ready in the office.",
    },
    {
      id: "sm2",
      title: "Fees and records meeting",
      date: days[3] ?? days[0],
      chair: "Grace Ampofo",
      attendees: "Office staff and class teachers",
      agenda: "Fee balances, guardian calls, record keeping",
      minutes: "Send a reminder to every guardian with a balance above GH₵300. Keep a copy of every call in the message log.",
    },
    {
      id: "sm3",
      title: "Academic review",
      date: days[6] ?? days[0],
      chair: "Kwame Appiah",
      attendees: "Heads of department",
      agenda: "Subject averages, reading clinic, mathematics clinic",
      minutes: "English is the weakest subject this term. The reading clinic will run three mornings each week.",
    },
  ];

  return {
    dropouts,
    staffMeetings,
    ratings,
    payroll,
    payrollProfiles,
    payrollWorkers,
    questions: [...questions, ...PAST_QUESTIONS],
    comments,
    requisitions,
    scholarships,
    clubs,
    clubMembers,
    duty,
    meetings,
    exams,
    homework,
    routes,
    riders,
    events,
    expenses,
    health,
    visitors,
    promotions,
    messages,
    leave,
    inventory,
    library,
    loans,
    assignments,
    conduct,
    conductAssessments: [],
    termDates: [],
    sba: [],
    shsSbaConfigs: [],
    shsSbaScores: [],
    shsSbaSheets: [],
    shsSbaAudit: [],
    kgAssessments,
    bece,
    mockBece: [],
    wasce: [],
    mockWasce: [],
    teacherAttendance,
    appraisals,
    staff,
    spip,
    trainings,
    trainingAttendance,
    plc,
    plcAttendance,
    tickets,
    referrals,
    accessCodes,
    surveys: [],
  };
}

export const REGIONS = [
  { name: "Greater Accra", districts: 29, schools: 1240 },
  { name: "Ashanti", districts: 43, schools: 2110 },
  { name: "Bono", districts: 12, schools: 520 },
  { name: "Bono East", districts: 11, schools: 470 },
  { name: "Ahafo", districts: 6, schools: 260 },
  { name: "Central", districts: 22, schools: 880 },
  { name: "Eastern", districts: 33, schools: 1120 },
  { name: "Volta", districts: 18, schools: 760 },
  { name: "Oti", districts: 9, schools: 330 },
  { name: "Western", districts: 14, schools: 610 },
  { name: "Western North", districts: 9, schools: 360 },
  { name: "Northern", districts: 16, schools: 690 },
  { name: "Savannah", districts: 7, schools: 240 },
  { name: "North East", districts: 6, schools: 210 },
  { name: "Upper East", districts: 15, schools: 480 },
  { name: "Upper West", districts: 11, schools: 380 },
];
