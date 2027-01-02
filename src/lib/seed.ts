import { DAYS, PERIODS, defaultIdCardDesign } from "./types";
import { defaultCommSettings, defaultCommTemplates } from "./communication";
import type {
  Attendance,
  DB,
  Notice,
  Payment,
  SchoolClass,
  Score,
  Student,
  Subject,
  SubjectBand,
  Teacher,
  TimetableEntry,
} from "./types";
import { buildExtra } from "./extra";
import { fixTimetableClashes } from "./schedule";
import { addShsClasses } from "./store";

const ALL_BANDS: SubjectBand[] = ["KG", "Lower Primary", "Upper Primary", "Basic", "SHS"];

export const GHANAIAN_LANGUAGES: Subject[] = [
  { id: "gh-asante", name: "Akan (Asante Twi)", bands: ALL_BANDS },
  { id: "gh-akuapem", name: "Akan (Akuapem Twi)", bands: ALL_BANDS },
  { id: "gh-fante", name: "Akan (Fante)", bands: ALL_BANDS },
  { id: "gh-ewe", name: "Ewe", bands: ALL_BANDS },
  { id: "gh-ga", name: "Ga", bands: ALL_BANDS },
  { id: "gh-dangme", name: "Dangme (Adangme)", bands: ALL_BANDS },
  { id: "gh-nzema", name: "Nzema", bands: ALL_BANDS },
  { id: "gh-dagbani", name: "Dagbani", bands: ALL_BANDS },
  { id: "gh-dagaare", name: "Dagaare", bands: ALL_BANDS },
  { id: "gh-gonja", name: "Gonja", bands: ALL_BANDS },
  { id: "gh-kasem", name: "Kasem", bands: ALL_BANDS },
];

const subjects: Subject[] = [
  // Kindergarten
  { id: "lit", name: "Language and Literacy", bands: ["KG"] },
  { id: "num", name: "Numeracy", bands: ["KG"] },
  // Lower and upper primary
  { id: "eng", name: "English Language", bands: ["Lower Primary", "Upper Primary", "Basic", "SHS"] },
  { id: "mat", name: "Mathematics", bands: ["Lower Primary", "Upper Primary", "Basic", "SHS"] },
  { id: "sci", name: "Science", bands: ["Lower Primary", "Upper Primary", "Basic", "SHS"] },
  { id: "hist", name: "History", bands: ["Lower Primary", "Upper Primary", "SHS"] },
  { id: "art", name: "Creative Arts", bands: ["KG", "Lower Primary", "Upper Primary"] },
  { id: "owop", name: "Our World and Our People", bands: ["KG", "Lower Primary"] },
  { id: "pe", name: "Physical Education", bands: ["KG", "Lower Primary", "Upper Primary"] },
  { id: "ict", name: "Computing", bands: ["Upper Primary", "Basic", "SHS"] },
  { id: "rme", name: "Religious and Moral Education", bands: ["Lower Primary", "Upper Primary", "Basic"] },
  { id: "fre", name: "French Language", bands: ["Upper Primary", "Basic", "SHS"] },
  // Junior High School (Common Core Programme)
  { id: "soc", name: "Social Studies", bands: ["Basic", "SHS"] },
  { id: "cad", name: "Creative Arts and Design", bands: ["Basic"] },
  { id: "ct", name: "Career Technology", bands: ["Basic"] },
  { id: "arabic", name: "Arabic", bands: ["Basic", "SHS"] },
  { id: "phe", name: "Physical and Health Education", bands: ["Basic"] },
  // Senior High School (core and elective subjects)
  { id: "gsci", name: "General Science", bands: ["SHS"] },
  { id: "phy", name: "Physics", bands: ["SHS"] },
  { id: "chem", name: "Chemistry", bands: ["SHS"] },
  { id: "bio", name: "Biology", bands: ["SHS"] },
  { id: "emat", name: "Elective Mathematics", bands: ["SHS"] },
  { id: "econ", name: "Economics", bands: ["SHS"] },
  { id: "geog", name: "Geography", bands: ["SHS"] },
  { id: "gov", name: "Government", bands: ["SHS"] },
  { id: "liteng", name: "Literature in English", bands: ["SHS"] },
  { id: "acc", name: "Financial Accounting", bands: ["SHS"] },
  { id: "bus", name: "Business Management", bands: ["SHS"] },
  { id: "crs", name: "Christian Religious Studies", bands: ["SHS"] },
  { id: "irs", name: "Islamic Religious Studies", bands: ["SHS"] },
  { id: "td", name: "Technical Drawing", bands: ["SHS"] },
  { id: "wood", name: "Woodwork", bands: ["SHS"] },
  { id: "metal", name: "Metalwork", bands: ["SHS"] },
  { id: "elec", name: "Applied Electricity", bands: ["SHS"] },
  { id: "auto", name: "Auto Mechanics", bands: ["SHS"] },
  { id: "food", name: "Food and Nutrition", bands: ["SHS"] },
  { id: "cloth", name: "Clothing and Textiles", bands: ["SHS"] },
  { id: "gka", name: "General Knowledge in Art", bands: ["SHS"] },
];

const ALL_SUBJECTS: Subject[] = [...subjects, ...GHANAIAN_LANGUAGES];

function buildClassList(): { name: string; level: SchoolClass["level"]; fee: number }[] {
  // Order: KG 1A, KG 1B, KG 1C, KG 2A ... then Primary 1A ... then Basic 7A ...
  const out: { name: string; level: SchoolClass["level"]; fee: number }[] = [];
  const streams = ["A", "B", "C"];
  for (let n = 1; n <= 2; n++) {
    for (const stream of streams) out.push({ name: `KG ${n}${stream}`, level: "KG", fee: 240 });
  }
  for (let n = 1; n <= 6; n++) {
    for (const stream of streams) {
      out.push({ name: `Primary ${n}${stream}`, level: "Primary", fee: n <= 2 ? 280 : n <= 4 ? 300 : 320 });
    }
  }
  for (let n = 1; n <= 3; n++) {
    for (const stream of streams) out.push({ name: `Basic ${n + 6}${stream}`, level: "Basic", fee: n === 3 ? 420 : 380 });
  }
  return out;
}

const CLASSES = buildClassList();

const TEACHERS: { name: string; subjects: string[] }[] = [
  { name: "Akosua Bediako", subjects: ["eng", "rme"] },
  { name: "Yaa Ofori", subjects: ["eng", "mat"] },
  { name: "Kwame Appiah", subjects: ["mat", "ict"] },
  { name: "Abena Nyarko", subjects: ["eng"] },
  { name: "Yaw Asante", subjects: ["sci"] },
  { name: "Efua Danso", subjects: ["soc", "rme"] },
  { name: "Kojo Antwi", subjects: ["mat"] },
  { name: "Adwoa Serwaa", subjects: ["eng", "soc"] },
  { name: "Kofi Ansah", subjects: ["sci", "ict"] },
  { name: "Esi Agyeman", subjects: ["mat", "sci"] },
  { name: "Nana Yeboah", subjects: ["soc", "rme"] },
  { name: "Ama Amoako", subjects: ["eng", "rme"] },
  { name: "Kofi Owusu", subjects: ["mat", "sci"] },
  { name: "Abena Boakye", subjects: ["eng", "ict"] },
  { name: "Yaw Frimpong", subjects: ["sci", "soc"] },
  { name: "Adjoa Mensah", subjects: ["rme", "eng"] },
  { name: "Michael Osei", subjects: ["mat", "ict"] },
  { name: "Sarah Adjei", subjects: ["eng", "rme"] },
  { name: "Isaac Amoah", subjects: ["sci", "mat"] },
  { name: "Comfort Bonsu", subjects: ["soc", "eng"] },
  { name: "Bright Nyame", subjects: ["ict", "sci"] },
  { name: "Naomi Addo", subjects: ["rme", "soc"] },
  { name: "Samuel Koomson", subjects: ["mat", "soc"] },
  { name: "Esther Quansah", subjects: ["eng", "sci"] },
];

const male = [
  "Kofi", "Yaw", "Kwabena", "Kojo", "Kwasi", "Nana", "Emmanuel", "Isaac", "Michael", "Samuel", "Daniel",
  "Prince", "Joshua", "Eric", "Bright", "Elijah", "Felix", "Stephen", "Caleb", "Nathan", "Joel", "Israel",
];
const female = [
  "Ama", "Akosua", "Efua", "Adwoa", "Abena", "Esi", "Akua", "Yaa", "Afia", "Araba", "Comfort", "Mary",
  "Priscilla", "Grace", "Linda", "Ruth", "Sarah", "Esther", "Abigail", "Naomi", "Rebecca", "Hannah",
];
const surnames = [
  "Mensah", "Boateng", "Owusu", "Asante", "Nyarko", "Appiah", "Danso", "Antwi", "Serwaa", "Osei",
  "Agyeman", "Frimpong", "Addo", "Yeboah", "Tetteh", "Amankwah", "Amoah", "Addai", "Sapong", "Koomson",
  "Acquah", "Quaye", "Ankomah", "Baidoo", "Ofori", "Ampofo", "Acheampong",
];
const guardians = [
  "Mr. K. Boateng", "Mrs. A. Mensah", "Mr. S. Owusu", "Mrs. E. Adjei", "Mr. P. Boakye",
  "Mrs. G. Ofori", "Mr. J. Agyeman", "Mrs. D. Bonsu", "Mr. F. Sarpong", "Mrs. L. Quansah",
  "Mr. A. Quaye", "Mrs. P. Appiah",
];

function phoneFor(i: number): string {
  return `0${(20 + (i % 8)).toString()} ${(100 + ((i * 37) % 899)).toString()} ${(1000 + ((i * 91) % 8999)).toString()}`;
}

const PER_CLASS = 6;

export function buildSeed(): DB {
  const classes: SchoolClass[] = CLASSES.map((c, i) => ({
    id: `c${i + 1}`,
    name: c.name,
    stream: /[A-Z]$/.test(c.name) ? c.name.slice(-1) : "",
    level: c.level,
    fee: c.fee,
    teacherId: `t${(i % TEACHERS.length) + 1}`,
  }));

  const teachers: Teacher[] = TEACHERS.map((t, i) => ({
    id: `t${i + 1}`,
    name: t.name,
    email: `${t.name.toLowerCase().replace(/ /g, ".")}@shacomputec.edu`,
    phone: phoneFor(i + 100),
    subjectIds: t.subjects,
    classIds: classes.filter((c) => c.teacherId === `t${i + 1}`).map((c) => c.id),
  }));

  const students: Student[] = [];
  let index = 0;
  for (const classroom of classes) {
    for (let k = 0; k < PER_CLASS; k++) {
      const isMale = k % 2 === 0;
      const pool = isMale ? male : female;
      const j = index;
      students.push({
        id: `s${index + 1}`,
        name: `${pool[j % pool.length]} ${surnames[(j * 5) % surnames.length]}`,
        admissionNo: `SMS/2024/${String(index + 1).padStart(3, "0")}`,
        classId: classroom.id,
        gender: isMale ? "M" : "F",
        dob: `20${classroom.level === "KG" ? "18" : classroom.level === "Primary" ? "14" : "10"}-${String((index % 12) + 1).padStart(2, "0")}-${String((index % 27) + 1).padStart(2, "0")}`,
        guardian: guardians[index % guardians.length],
        guardianPhone: phoneFor(index),
        active: true,
      });
      index++;
    }
  }

  const bandOf = (c: SchoolClass): SubjectBand => {
    if (c.level === "KG") return "KG";
    if (c.level === "Basic") return "Basic";
    const n = Number(c.name.match(/\d+/)?.[0] ?? "1");
    return n <= 3 ? "Lower Primary" : "Upper Primary";
  };

  const scores: Score[] = [];
  students.forEach((s, i) => {
    const ability = 42 + ((i * 17) % 48);
    const classroom = classes.find((c) => c.id === s.classId)!;
    const band = bandOf(classroom);
    // Each class studies one Ghanaian language and French or Arabic, not both.
    const classIndex = classes.indexOf(classroom);
    const language = GHANAIAN_LANGUAGES[classIndex % GHANAIAN_LANGUAGES.length];
    const optionalLanguage = classIndex % 2 === 0 ? "fre" : "arabic";
    const offered = [
      ...subjects.filter((sub) => sub.bands?.includes(band) && !["fre", "arabic"].includes(sub.id)),
      language,
      ...subjects.filter((sub) => sub.id === optionalLanguage),
    ];
    offered.forEach((sub, si) => {
      for (let term = 1; term <= 3; term++) {
        const subBoost = (((si * 5 + i * 2) % 7) - 3) * 1.6;
        const noise = ((i * 7 + term * 5 + si * 3) % 9) - 4;
        const value = Math.max(22, Math.min(99, Math.round(ability + subBoost + noise + (term - 2) * 2)));
        scores.push({ studentId: s.id, subjectId: sub.id, term, score: value });
      }
    });
  });

  const attendance: Attendance[] = [];
  const days: string[] = [];
  const today = new Date();
  for (let back = 0; days.length < 10; back++) {
    const d = new Date(today);
    d.setDate(today.getDate() - back);
    const day = d.getDay();
    if (day !== 0 && day !== 6) days.push(d.toISOString().slice(0, 10));
  }
  students.forEach((s, i) => {
    days.forEach((date, idx) => {
      const r = (i * 11 + idx * 17 + 5) % 100;
      const status: Attendance["status"] = r < 7 ? "absent" : r < 12 ? "late" : "present";
      attendance.push({ studentId: s.id, date, status });
    });
  });

  const payments: Payment[] = [];
  students.forEach((s, i) => {
    const classroom = classes.find((c) => c.id === s.classId)!;
    const plan = i % 5;
    if (plan === 0) return;
    const amount = plan === 4 ? classroom.fee : Math.round((classroom.fee * (plan === 1 ? 0.5 : 0.75)) / 10) * 10;
    payments.push({
      id: `pay${i + 1}`,
      studentId: s.id,
      amount,
      term: 3,
      date: days[days.length - 1 - (i % 5)],
      method: i % 3 === 0 ? "Mobile Money" : i % 3 === 1 ? "Cash" : "Bank",
      reference: `RCP-${String(1000 + i)}`,
    });
  });

  const notices: Notice[] = [
    {
      id: "n1",
      title: "Term 3 examinations start on Monday",
      body: "All classes will write the end of term examination from Monday. Teachers must submit scores by Friday of the second week.",
      date: days[days.length - 1],
      author: "Head Teacher",
    },
    {
      id: "n2",
      title: "Parents and teachers meeting",
      body: "The meeting starts at 9:00 am in the assembly hall. Report cards will be given to guardians who have cleared the term fee.",
      date: days[days.length - 3] ?? days[days.length - 1],
      author: "School Administrator",
    },
    {
      id: "n3",
      title: "Library books",
      body: "Borrowed books must come back before the last week of term. The librarian will check the register each afternoon.",
      date: days[days.length - 5] ?? days[days.length - 1],
      author: "Head Teacher",
    },
  ];

  // A class gets only the subjects of its own level: KG, lower primary, upper primary or JHS.
  const timetable: TimetableEntry[] = [];
  for (const classroom of classes) {
    const band: SubjectBand =
      classroom.level === "KG"
        ? "KG"
        : classroom.level === "Basic"
          ? "Basic"
          : Number(classroom.name.match(/\d+/)?.[0] ?? "1") <= 3
            ? "Lower Primary"
            : "Upper Primary";
    const choices = subjects.filter((s) => !s.bands || s.bands.includes(band));
    for (const day of DAYS) {
      for (const period of PERIODS) {
        const subject = choices[(period + DAYS.indexOf(day) * 2 + classes.indexOf(classroom)) % choices.length];
        timetable.push({ classId: classroom.id, day, period, subjectId: subject.id });
      }
    }
  }

  const extra = buildExtra(students, teachers, classes);

  const seed: DB = {
    ...extra,
    idCardDesigns: {
      basic: defaultIdCardDesign("basic"),
      shs: defaultIdCardDesign("shs"),
    },
    website: {
      slug: "shacomputec-basic-school",
      published: false,
      level: "basic",
      tagline: "Knowledge, Discipline, Service",
      headline: "A strong start for every child.",
      welcome:
        "We teach children from Kindergarten to Basic 9 with care, good discipline and clear results. Our teachers know every pupil by name and work with parents at every step.",
      about:
        "SHACOMPUTEC BASIC SCHOOL is a basic school in East Legon, Accra. We follow the Ghana Education Service curriculum from KG to Basic 9 and help every pupil grow in knowledge, character and service.",
      headName: "Grace Ampofo",
      headMessage:
        "Every child who walks through our gate can learn and do well. We keep our classes small, we mark the work, and we speak with parents often. You are welcome to visit us.",
      admissions:
        "Admission is open for KG 1 to Basic 7. Visit the school office with the child's birth certificate, a passport picture and the last report card from the previous school. Call the office to book a visit.",
      history:
        "SHACOMPUTEC BASIC SCHOOL opened its doors in East Legon, Accra, to give families in the community a school where every child is known, guided and given a strong start in life.",
      mission:
        "To build confident, disciplined, creative and academically excellent learners for the future.",
      vision: "To be a leading basic school in Ghana where every child learns well and grows in character.",
      values: "Respect, Responsibility, Integrity, Hard Work",
      hours: "Monday to Friday, 7:30 am to 3:30 pm",
      facebook: "",
      instagram: "",
      whatsapp: "",
      gallery: [],
      leaders: [
        { name: "Nana Adjei", role: "School Administrator", note: "Day to day running of the school, fees and records." },
      ],
      email: "info@shacomputec.edu",
      phone: "030 254 8871",
      address: "12 Palm Road, East Legon, Accra",
      showNotices: true,
      showEvents: true,
      showGallery: true,
      showStaff: true,
    },
    school: {
      name: "SHACOMPUTEC BASIC SCHOOL",
      level: "basic",
      motto: "Knowledge, Discipline, Service",
      address: "12 Palm Road, East Legon, Accra",
      phone: "030 254 8871",
      academicYear: "2025 / 2026",
      term: 3,
      district: "East Legon",
      region: "Greater Accra",
      vacationDate: "17 Dec 2026",
      nextTermDate: "08 Jan 2027",
    },
    subjects: ALL_SUBJECTS,
    classes,
    teachers,
    students,
    scores,
    attendance,
    payments,
    notices,
    timetable,
    communicationContacts: [],
    communicationTemplates: defaultCommTemplates(),
    communicationQueue: [],
    communicationLogs: [],
    resultApprovals: [],
    communicationSettings: defaultCommSettings(),
    users: [
      // Super admin chain: regional > district > circuit > School IT > head teacher.
      { id: "u-reg", name: "Regional Director", email: "regional@shacomputec.edu", password: "SuperAdmin1@Shool", role: "regional", region: "Greater Accra" },
      { id: "u-dis", name: "District Director", email: "district@shacomputec.edu", password: "District1@Shool", role: "district", region: "Greater Accra", district: "East Legon", supervisorId: "u-reg" },
      { id: "u-cir", name: "Circuit Supervisor", email: "circuit@shacomputec.edu", password: "Circuit1@Shool", role: "circuit", region: "Greater Accra", district: "East Legon", circuit: "East Legon Circuit 1", supervisorId: "u-dis" },
      { id: "u-it", name: "School IT Admin", email: "it@shacomputec.edu", password: "IT1@Shool", role: "it", region: "Greater Accra", district: "East Legon", circuit: "East Legon Circuit 1", school: "SHACOMPUTEC BASIC SCHOOL", supervisorId: "u-cir" },
      { id: "u1", name: "Nana Adjei", email: "admin@shacomputec.edu", password: "Admin1@Shool", role: "admin" },
      { id: "u2", name: "Grace Ampofo", email: "head@shacomputec.edu", password: "Head1@Shool", role: "head", school: "SHACOMPUTEC BASIC SCHOOL", supervisorId: "u-it" },
      { id: "u3", name: "Kwame Appiah", email: "teacher@shacomputec.edu", password: "Teacher1@Shool", role: "teacher", teacherId: "t3" },
      // Every other teacher gets a sign-in account too.
      ...teachers
        .filter((t) => t.id !== "t3")
        .map((t) => ({ id: `u-${t.id}`, name: t.name, email: t.email, password: "Teacher1@Shool", role: "teacher" as const, teacherId: t.id })),
    ],
  };
  // Add the SHS classes and sample pupils so SHS works like Basic School.
  const fixed = fixTimetableClashes(seed).db;
  const withShs = addShsClasses(fixed);
  // No teacher may be in two classes in the same period.
  return fixTimetableClashes(withShs).db;
}
