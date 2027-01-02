export type Role = "admin" | "head" | "teacher" | "developer" | "regional" | "district" | "circuit" | "it";

/** Full school administrator access. Super admin (regional) has the same school access as the admin. */
export function hasAdminAccess(role: Role | string | null | undefined): boolean {
  return role === "admin" || role === "developer" || role === "regional";
}

/** The two management systems: Basic School (KG to JHS) and Senior High School (SHS 1 to 3). */
export type SchoolLevel = "basic" | "shs";

/** The job title the school gives a staff member. The title sets the access level. */
export const STAFF_TITLES = [
  "School Administrator",
  "Head Teacher",
  "Basic Class Master",
  "Basic Subject Teacher",
  "SHS Form Master",
  "SHS Subject Teacher",
  "Primary Class Teacher",
  "Primary Subject Teacher",
  "KG Class Teacher",
  "KG Subject Teacher",
  "Class Teacher",
  "Subject Teacher",
] as const;

export type StaffTitle = (typeof STAFF_TITLES)[number];

/** The access level each title gives. */
export const TITLE_ROLE: Record<StaffTitle, Role> = {
  "School Administrator": "admin",
  "Head Teacher": "head",
  "Basic Class Master": "teacher",
  "Basic Subject Teacher": "teacher",
  "SHS Form Master": "teacher",
  "SHS Subject Teacher": "teacher",
  "Primary Class Teacher": "teacher",
  "Primary Subject Teacher": "teacher",
  "KG Class Teacher": "teacher",
  "KG Subject Teacher": "teacher",
  "Class Teacher": "teacher",
  "Subject Teacher": "teacher",
};

/** The title to show when a user has none saved yet. */
export function titleOfRole(role: Role): StaffTitle {
  if (role === "admin" || role === "developer" || role === "regional" || role === "district" || role === "circuit" || role === "it") return "School Administrator";
  if (role === "head") return "Head Teacher";
  return "Subject Teacher";
}

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  role: Role;
  /** The job title, for example "Basic Class Master". */
  title?: StaffTitle;
  teacherId?: string;
  /** Area and supervisor for the super admin chain: regional > district > circuit > School IT > head teacher. */
  region?: string;
  district?: string;
  circuit?: string;
  school?: string;
  /** The account directly above this one in the super admin chain. */
  supervisorId?: string;
  /** Handwritten signature image, stored as a data URL. */
  signature?: string;
}

/** The light mark the admin sets behind report sheets and printed pages. */
export interface PrintWatermark {
  enabled: boolean;
  /** "logo" uses the school logo, "picture" uses the uploaded picture, "text" uses the words below. */
  kind: "logo" | "picture" | "text";
  text: string;
  /** Uploaded watermark picture as a data URL. */
  image?: string;
  /** Ink strength in percent, 2 to 25. */
  opacity: number;
}

export interface School {
  name: string;
  motto: string;
  address: string;
  phone: string;
  academicYear: string;
  term: number;
  district?: string;
  region?: string;
  /** School logo as a data URL. */
  logo?: string;
  /** Watermark for the report sheet, admission sheets and printed pages. */
  watermark?: PrintWatermark;
  vacationDate?: string;
  nextTermDate?: string;
  /** School level: basic (KG to JHS) or shs (SHS 1 to 3). */
  level?: SchoolLevel;
}

export interface WebsitePhoto {
  /** The picture as a data URL. */
  src: string;
  caption: string;
}

export interface WebsiteLeader {
  name: string;
  role: string;
  note?: string;
}

/** Public school website content. It is shown to visitors at /site/<slug>. */
export interface WebsiteSettings {
  /** The address part of the public link, for example "shacomputec-basic-school". */
  slug: string;
  /** True after the school publishes the website to the server. */
  published: boolean;
  /** Short line under the school name. */
  tagline: string;
  /** Big heading on the home page. */
  headline: string;
  /** Welcome text on the home page. */
  welcome: string;
  /** About the school. */
  about: string;
  /** Head teacher name and message. */
  headName: string;
  headMessage: string;
  /** Message for parents who want to join the school. */
  admissions: string;
  /** Contact details shown on the website. */
  email: string;
  phone: string;
  address: string;
  /** School level shown on the landing page: basic (KG to JHS) or shs (SHS 1 to 3). */
  level?: SchoolLevel;
  /** About the school: history, mission, vision and core values. */
  history: string;
  mission: string;
  vision: string;
  /** Core values separated by commas. */
  values: string;
  /** School opening hours shown in the footer. */
  hours: string;
  /** Social media links. Empty links are hidden. */
  facebook: string;
  instagram: string;
  whatsapp: string;
  /** Big photo at the top of the landing page. */
  heroImage?: string;
  /** Photo gallery shown on the landing page. */
  gallery: WebsitePhoto[];
  /** School leadership team. The head teacher uses headName and headMessage. */
  leaders: WebsiteLeader[];
  /** Show the latest notices and events on the website. */
  showNotices: boolean;
  showEvents: boolean;
  showGallery: boolean;
  showStaff: boolean;
  updatedAt?: string;
}

export interface Teacher {
  id: string;
  name: string;
  email: string;
  phone: string;
  subjectIds: string[];
  classIds: string[];
  /** Handwritten signature image, stored as a data URL. */
  signature?: string;
}

export type SubjectBand = "KG" | "Lower Primary" | "Upper Primary" | "Basic" | "SHS";

export interface Subject {
  id: string;
  name: string;
  /** The class bands that study this subject. Empty means every band. */
  bands?: SubjectBand[];
}

export type ClassLevel = "KG" | "Primary" | "Basic" | "SHS";

/** The label to show for a class level. The old JHS level now shows as Basic 7-9. */
export function levelLabel(level: ClassLevel): string {
  return level === "Basic" ? "Basic 7-9" : level;
}

export interface SchoolClass {
  id: string;
  name: string;
  /** "A", "B", "C" or empty when the class has no stream. */
  stream?: string;
  level: ClassLevel;
  teacherId: string;
  fee: number;
  /** SHS programme, for example "Science" or "Business". */
  programme?: string;
  /** SHS elective subject ids studied by this class. */
  electives?: string[];
}

/** The programmes a Senior High School class can run. */
export const SHS_PROGRAMMES = [
  "Science",
  "Business",
  "General Arts",
  "Technical & Vocational",
  "Home Economics",
] as const;

export interface Student {
  id: string;
  name: string;
  admissionNo: string;
  classId: string;
  gender: "M" | "F";
  dob: string;
  guardian: string;
  guardianPhone: string;
  active: boolean;
  /** Passport picture as a data URL. */
  photo?: string;
}

export interface Score {
  studentId: string;
  subjectId: string;
  term: number;
  /** The term mark, out of 100. For KG it is classwork plus exam. */
  score: number;
  /** KG classwork, out of 50. */
  classwork?: number;
  /** KG exam, out of 50. */
  exam?: number;
}

export type AttendanceStatus = "present" | "absent" | "late";

export interface Attendance {
  studentId: string;
  date: string;
  status: AttendanceStatus;
}

export type PaymentMethod = "Cash" | "Mobile Money" | "Bank" | "Paystack";

export interface Payment {
  id: string;
  studentId: string;
  amount: number;
  term: number;
  date: string;
  method: PaymentMethod;
  reference: string;
  note?: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  date: string;
  author: string;
}

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;
export const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export interface TimetableEntry {
  classId: string;
  day: string;
  period: number;
  subjectId: string;
}

export interface ConductRecord {
  id: string;
  studentId: string;
  date: string;
  kind: "positive" | "concern";
  category: string;
  note: string;
  points: number;
}

/** Termly conduct and remarks for one student. Empty remarks use the automatic remark. */
export interface ConductAssessment {
  studentId: string;
  term: number;
  conduct: string;
  /** Optional short teacher comment about conduct. */
  conductComment?: string;
  interest: string;
  promotion: string;
  /** Days present this term. When missing, the attendance register is counted. */
  daysPresent?: number;
  remark: string;
  teacherRemarks: string;
  headteacherRemarks: string;
  /** Optional moral values ratings, keyed by value name. */
  moralValues?: Record<string, string>;
  updatedAt?: string;
}

/** Dates and total school days saved for a term. */
export interface TermDates {
  term: number;
  vacationDate: string;
  nextTermDate: string;
  totalSchoolDays: number;
}

export interface SBARecord {
  studentId: string;
  subjectId: string;
  term: number;
  /** Class test total, out of 40. Kept for older records. */
  classScore: number;
  /** Examination score, out of 100. */
  examScore: number;
  /** Test 1, out of 20. */
  test1?: number;
  /** Test 2, out of 20. */
  test2?: number;
  /** Group work, out of 40. */
  group?: number;
  /** Project work, out of 20. */
  project?: number;
}

/** One criteria line in an SHS SBA CAT marking rubric. */
export interface SHSSBARubricCriterion {
  criterion: string;
  maxScore: number;
}

/** One CAT (Class Assessment Task) in the school-configured SHS SBA policy. */
export interface SHSSBACatConfig {
  id: string;
  name: string;
  type: string;
  maxScore: number;
  assessmentDate?: string;
  dueDate?: string;
  rubric: SHSSBARubricCriterion[];
}

/** A versioned SHS SBA policy for one academic year. */
export interface SHSSBAConfig {
  academicYear: string;
  version: number;
  updatedAt: string;
  updatedBy: string;
  /** Combined raw CAT maximum. IAS = raw CAT total / combinedMax * iasMax. */
  combinedMax: number;
  iasMax: number;
  examWeight: number;
  examMax: number;
  /** Number of decimals shown on screen and reports (0 to 2). Internal maths keeps full precision. */
  rounding: number;
  policyNote: string;
  cats: SHSSBACatConfig[];
}

/** Status of one student in one SBA assessment sheet. Missing is not zero. */
export type SHSSBAStudentStatus = "present" | "absent" | "missing";

/** One student's CAT marks, examination score and feedback for one subject, term and year. */
export interface SHSSBAScore {
  id: string;
  academicYear: string;
  term: number;
  classId: string;
  subjectId: string;
  studentId: string;
  status: SHSSBAStudentStatus;
  /** Raw CAT marks keyed by CAT id. A blank or absent mark stays null and is not treated as zero. */
  cats: Record<string, number | null>;
  exam: number | null;
  feedback?: string;
  updatedAt: string;
  updatedBy: string;
}

export type SHSSBASheetStatus = "draft" | "submitted" | "approved" | "reopened";

/** The workflow record for one class, subject, term and academic year. */
export interface SHSSBASheet {
  id: string;
  academicYear: string;
  term: number;
  classId: string;
  subjectId: string;
  teacherId?: string;
  status: SHSSBASheetStatus;
  submittedBy?: string;
  submittedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  reopenedBy?: string;
  reopenedAt?: string;
  updatedAt?: string;
}

/** An immutable audit entry for submissions, approvals, reopenings and corrections. */
export interface SHSSBAAudit {
  id: string;
  at: string;
  actor: string;
  actorRole: string;
  action: string;
  academicYear: string;
  term: number;
  classId: string;
  subjectId: string;
  studentId?: string;
  detail: string;
  configVersion?: number;
}

export interface KGAssessment {
  studentId: string;
  term: number;
  skillId: string;
  rating: 1 | 2 | 3;
}

export interface BECEGrade {
  subjectId: string;
  grade: number;
}

export interface BECEResult {
  studentId: string;
  year: number;
  grades: BECEGrade[];
  aggregate: number;
  status: "completed" | "resit";
}

/** A real WASSCE result for one SHS 3 student. Grades are 1 (A1) to 9 (F9). */
export interface WASCEResult {
  studentId: string;
  year: number;
  grades: BECEGrade[];
  /** Best three core grades plus the best three elective grades. Lower is better. */
  aggregate: number;
  status: "completed" | "resit";
}

export interface MockScore {
  studentId: string;
  subjectId: string;
  year: number;
  score: number;
}

export interface TeacherMovement {
  id: string;
  /** Time the teacher left the school, "HH:mm". */
  outTime: string;
  /** Time the teacher came back, "HH:mm". Empty while the teacher is out. */
  inTime?: string;
  destination: string;
  reason?: string;
}

export interface TeacherAttendance {
  teacherId: string;
  date: string;
  status: "present" | "absent" | "late";
  /** Morning reporting time, "HH:mm". */
  reportingTime?: string;
  /** Leaving time for the day, "HH:mm". */
  leavingTime?: string;
  /** Movements out of the school and back during the day. */
  movements?: TeacherMovement[];
  /** True when times were recorded after a fingerprint or device screen-lock check. */
  biometric?: boolean;
  /** How the times were confirmed: fingerprint touch, or password on a device with no sensor. */
  method?: "fingerprint" | "password";
}

export interface Appraisal {
  teacherId: string;
  term: number;
  punctuality: number;
  preparation: number;
  delivery: number;
  results: number;
  conduct: number;
  note?: string;
}

export interface StaffRecord {
  teacherId: string;
  position: string;
  appointmentDate: string;
  ssnit: string;
  bank: string;
  qualification: string;
  leaveDays: number;
}

/** A child of the teacher, for the personal record. */
export interface RecordChild {
  name: string;
  gender: string;
  dob: string;
}

export interface RecordAcademic {
  qualification: string;
  institution: string;
  subjects: string;
  year: string;
}

export interface RecordProfessional {
  certificate: string;
  institution: string;
  from: string;
  to: string;
  number: string;
  dateAwarded: string;
}

export interface RecordPromotion {
  rank: string;
  effective: string;
  grade: string;
  scale: string;
  level: string;
  point: string;
}

export interface RecordPosting {
  institution: string;
  town: string;
  start: string;
  end: string;
  remark: string;
}

/** The full staff personal record form. It is saved per user account. */
export interface PersonalRecord {
  userId: string;
  // 1. Personal information
  surname: string;
  otherNames: string;
  staffNumber: string;
  registrationNumber: string;
  gender: string;
  title: string;
  dob: string;
  ghanaCard: string;
  ssnit: string;
  tin: string;
  nationality: string;
  hometown: string;
  homeDistrict: string;
  residentialAddress: string;
  postalAddress: string;
  phone: string;
  email: string;
  firstAppointment: string;
  confirmationDate: string;
  currentRank: string;
  lastPromotion: string;
  staffCategory: string;
  professionalStatus: string;
  // 2. Family information
  fatherName: string;
  fatherStatus: string;
  motherName: string;
  motherStatus: string;
  maritalStatus: string;
  spouseName: string;
  spouseOccupation: string;
  spouseContact: string;
  childrenCount: string;
  children: RecordChild[];
  nextOfKin: string;
  nextOfKinRelation: string;
  emergencyContact: string;
  // 3. Academic qualifications
  academics: RecordAcademic[];
  // 4. Professional qualifications
  professionals: RecordProfessional[];
  // 5. Promotions and upgrading
  promotions: RecordPromotion[];
  // 6. Current employment
  school: string;
  workDistrict: string;
  workRegion: string;
  stationAddress: string;
  datePosted: string;
  subjectsTaught: string;
  presentRank: string;
  salary: string;
  salaryLevel: string;
  // 7. Employment and posting history
  postings: RecordPosting[];
  // 8. Change of name
  formerName: string;
  nameChangeDate: string;
  nameChangeAuthority: string;
  // 9. Declaration
  teacherSignature: string;
  signedDate: string;
  headSignature: string;
  directorSignature: string;
  stamp: string;
  /** Drawn signatures as PNG data URLs. */
  teacherSignatureImage?: string;
  headSignatureImage?: string;
  directorSignatureImage?: string;
}

export interface SPIPItem {
  id: string;
  focus: string;
  activity: string;
  owner: string;
  due: string;
  status: "Not started" | "In progress" | "Done";
}

export interface TrainingEvent {
  id: string;
  title: string;
  date: string;
  venue: string;
  facilitator: string;
  audience: string;
}

export interface TrainingAttendance {
  eventId: string;
  teacherId: string;
  present: boolean;
}

export interface PLCSession {
  id: string;
  title: string;
  date: string;
  facilitator: string;
  notes: string;
}

export interface PLCAttendance {
  eventId: string;
  teacherId: string;
  present: boolean;
}

export interface Ticket {
  id: string;
  subject: string;
  message: string;
  status: "open" | "closed";
  createdAt: string;
  author: string;
}

export interface Referral {
  id: string;
  name: string;
  phone: string;
  school: string;
  date: string;
  status: "pending" | "joined";
}

export interface AccessCode {
  teacherId: string;
  code: string;
}

export interface SurveyResponse {
  id: string;
  kind: "pre" | "post";
  answers: Record<string, string>;
  date: string;
  author: string;
}

export interface TeachingAssignment {
  classId: string;
  subjectId: string;
  teacherId: string;
}

export interface LibraryBook {
  id: string;
  title: string;
  author: string;
  copies: number;
}

export interface LibraryLoan {
  id: string;
  bookId: string;
  studentId: string;
  dateOut: string;
  dueDate: string;
  returnedOn?: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  condition: "Good" | "Fair" | "Poor";
  location: string;
}

export interface LeaveRequest {
  id: string;
  teacherId: string;
  start: string;
  end: string;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
  decidedBy?: string;
}

export interface MessageLog {
  id: string;
  date: string;
  channel: "SMS" | "Call" | "WhatsApp";
  to: string;
  studentId?: string;
  body: string;
}

export interface PromotionLog {
  id: string;
  date: string;
  fromClassId: string;
  toClassId: string;
  count: number;
  by: string;
}

export interface Expense {
  id: string;
  date: string;
  item: string;
  category: string;
  amount: number;
  paidTo: string;
}

export interface HealthRecord {
  id: string;
  studentId: string;
  date: string;
  complaint: string;
  treatment: string;
  attendedBy: string;
  referred: boolean;
}

export interface Visitor {
  id: string;
  name: string;
  phone: string;
  purpose: string;
  personToSee: string;
  timeIn: string;
  timeOut?: string;
}

export interface ExamEntry {
  id: string;
  classId: string;
  subjectId: string;
  date: string;
  start: string;
  duration: number;
  venue: string;
}

export interface Homework {
  id: string;
  classId: string;
  subjectId: string;
  title: string;
  detail: string;
  assignedOn: string;
  dueDate: string;
  teacherId: string;
}

export interface TransportRoute {
  id: string;
  name: string;
  driver: string;
  phone: string;
  vehicle: string;
  seats: number;
}

export interface TransportRider {
  studentId: string;
  routeId: string;
}

export type EventKind = "Term" | "Exam" | "Sports" | "PTA" | "Holiday" | "Other";

export interface SchoolEvent {
  id: string;
  title: string;
  date: string;
  kind: EventKind;
  note: string;
}

export interface Scholarship {
  id: string;
  studentId: string;
  name: string;
  sponsor: string;
  amount: number;
  term: number;
  note: string;
}

export interface Club {
  id: string;
  name: string;
  patron: string;
  day: string;
  venue: string;
}

export interface ClubMember {
  clubId: string;
  studentId: string;
  role: string;
}

export interface DutyEntry {
  id: string;
  date: string;
  teacherId: string;
  duty: string;
  note: string;
}

export interface GuardianMeeting {
  id: string;
  studentId: string;
  date: string;
  staff: string;
  reason: string;
  note: string;
  followUp: string;
}

export type PayrollStatus = "Draft" | "Approved" | "Paid";
export type PayrollPayMethod = "Bank Transfer" | "Cash" | "Cheque" | "Mobile Money";
export type PayrollMomoNetwork = "MTN MoMo" | "Telecel Cash" | "AT Money";

/** A non-teaching worker paid through Staff Payroll (accountant, cook, driver, security…). */
export interface PayrollWorker {
  id: string;
  name: string;
  position: string;
  phone?: string;
}

export interface PayrollRecord {
  id: string;
  teacherId: string;
  month: string;
  basic: number;
  /** Total allowances. Older records store only this total. */
  allowance: number;
  /** Total deductions. Older records store only this total. */
  deduction: number;
  note: string;
  /** Detailed allowance breakdown. Missing on older records. */
  housingAllowance?: number;
  transportAllowance?: number;
  otherAllowance?: number;
  /** SSNIT employee share (5.5% of basic by default). */
  ssnitEmployee?: number;
  /** PAYE income tax for the month. */
  paye?: number;
  loanDeduction?: number;
  otherDeduction?: number;
  /** Missing on older records, which count as approved. */
  status?: PayrollStatus;
  /** Date the net pay was given to the staff member. */
  paidOn?: string;
  payMethod?: PayrollPayMethod;
  /** Mobile Money details saved on the pay record when it is paid by Mobile Money. */
  momoNetwork?: PayrollMomoNetwork;
  momoNumber?: string;
  /** Transaction ID or Paystack transfer reference for the payment. */
  paymentRef?: string;
}

/** The monthly salary setup of one staff member. */
export interface PayrollProfile {
  teacherId: string;
  basic: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  ssnitNo?: string;
  tin?: string;
  bank?: string;
  bankAccount?: string;
  /** Mobile Money network, number and the usual payment method for this worker. */
  payMethod?: PayrollPayMethod;
  momoNetwork?: PayrollMomoNetwork;
  momoNumber?: string;
  /** False skips this staff member when a month's payroll is generated. */
  active: boolean;
  updatedAt?: string;
}

/** One monthly PAYE band. `upTo` is the top of the band; null means no limit. */
export interface PayrollTaxBand {
  upTo: number | null;
  /** Tax rate in percent. */
  rate: number;
}

/** Rates the school uses to work out SSNIT and PAYE. */
export interface PayrollSettings {
  ssnitEmployeeRate: number;
  ssnitEmployerRate: number;
  bands: PayrollTaxBand[];
  updatedAt?: string;
}

export type QuestionType = "Objective" | "Short answer" | "Essay" | "Practical";

export interface Question {
  id: string;
  subjectId: string;
  level: "All" | "Primary" | "Basic" | "KG" | "SHS";
  type: QuestionType;
  text: string;
  marks: number;
  /** Exam body of a question: BECE (JHS), WASSCE (SHS) or a Mock examination. */
  exam?: "BECE" | "WASSCE" | "Mock";
  /** Examination year of the past question. */
  year?: string;
  /** Topic or strand of the question. */
  topic?: string;
  /** Correct answer for an objective question, or a marking guide. */
  answer?: string;
  /** True for a question in the built-in standard past-question bank. */
  standard?: boolean;
  /** Pictures (diagrams, figures or tables) that belong to the question, as image data URLs. */
  diagrams?: string[];
}

export interface CommentTemplate {
  id: string;
  band: "Excellent" | "Good" | "Average" | "Weak";
  text: string;
}

export type RequisitionStatus = "Pending" | "Approved" | "Issued" | "Rejected";

export interface Requisition {
  id: string;
  date: string;
  item: string;
  quantity: number;
  requestedBy: string;
  department: string;
  status: RequisitionStatus;
  note: string;
}

export interface SystemRating {
  id: string;
  stars: number;
  comment: string;
  date: string;
  author: string;
}

export interface Dropout {
  id: string;
  studentId: string;
  date: string;
  reason: string;
  destination: string;
  note: string;
}

export interface StaffMeeting {
  id: string;
  title: string;
  date: string;
  chair: string;
  attendees: string;
  agenda: string;
  minutes: string;
}

/** Card layout style for student ID cards. */
export type IdCardTemplate = "classic" | "modern" | "bold";

/** The look of the printed student ID card. The admin sets it on the ID Card page. */
export interface IdCardDesign {
  template: IdCardTemplate;
  orientation: "portrait" | "landscape";
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  photoShape: "rounded" | "circle" | "square";
  /** Corner roundness in pixels, 0 to 24. */
  radius: number;
  /** Card size as a percentage of the full size, 60 to 100. The admin can trim the card size. */
  scale: number;
  cardTitle: string;
  footerNote: string;
  showLogo: boolean;
  showPhoto: boolean;
  showMotto: boolean;
  showValidity: boolean;
  showProgramme: boolean;
  showGuardian: boolean;
  showAdmissionNo: boolean;
  showClass: boolean;
  showGender: boolean;
  showDob: boolean;
  showWatermark: boolean;
}

export const DEFAULT_ID_CARD_DESIGN: IdCardDesign = {
  template: "classic",
  orientation: "portrait",
  primaryColor: "#1e3a8a",
  accentColor: "#d3a52c",
  backgroundColor: "#ffffff",
  textColor: "#0e1a2b",
  photoShape: "rounded",
  radius: 12,
  scale: 100,
  cardTitle: "Student ID Card",
  footerNote: "Valid for the current academic year",
  showLogo: true,
  showPhoto: true,
  showMotto: true,
  showValidity: true,
  showProgramme: true,
  showGuardian: false,
  showAdmissionNo: true,
  showClass: true,
  showGender: true,
  showDob: true,
  showWatermark: true,
};

/** One saved ID card design for each level. Basic and SHS keep their own look. */
export type IdCardDesigns = Partial<Record<SchoolLevel, IdCardDesign>>;

/** The starter ID card design for a level. */
export function defaultIdCardDesign(level: SchoolLevel): IdCardDesign {
  const shs = level === "shs";
  return {
    ...DEFAULT_ID_CARD_DESIGN,
    cardTitle: shs ? "Senior High School Student ID Card" : "Basic School Student ID Card",
    showProgramme: shs,
  };
}

/** The saved ID card design for one level, with the starter design for missing parts. */
export function idCardDesignForLevel(
  db: Pick<DB, "idCardDesign" | "idCardDesigns" | "school">,
  level: SchoolLevel
): IdCardDesign {
  const base = defaultIdCardDesign(level);
  const saved = db.idCardDesigns?.[level];
  if (saved && typeof saved === "object") {
    return { ...base, ...saved, showProgramme: level === "shs" ? Boolean(saved.showProgramme) : false };
  }
  const legacy = db.idCardDesign;
  if (!legacy || typeof legacy !== "object") return base;
  // Older files have one design for the whole school. Keep its look on both
  // levels, but keep its words only on the level the school is set to.
  const ownLevel: SchoolLevel = db.school?.level === "shs" ? "shs" : "basic";
  const design: IdCardDesign = {
    ...base,
    ...legacy,
    cardTitle: ownLevel === level && legacy.cardTitle ? legacy.cardTitle : base.cardTitle,
    footerNote: ownLevel === level && legacy.footerNote ? legacy.footerNote : base.footerNote,
    showProgramme: ownLevel === level || level === "shs" ? Boolean(legacy.showProgramme) : false,
  };
  return design;
}

/** One channel of the School Communication & Report Distribution Center. */
export type CommChannel = "SMS" | "Email" | "WhatsApp" | "InApp";

/** A parent, guardian or staff contact for communication. */
export interface CommContact {
  id: string;
  /** Set for a parent or guardian contact. One student may have several guardians. */
  studentId?: string;
  /** Set for a staff contact. */
  teacherId?: string;
  kind: "parent" | "staff";
  name: string;
  relationship: string;
  phone: string;
  email: string;
  /** The channels this person agreed to receive. */
  channels: CommChannel[];
  /** Consent to receive school messages. */
  consent: boolean;
  primary: boolean;
  note?: string;
  updatedAt: string;
  updatedBy: string;
}

/** A reusable message template with placeholders such as {{student_name}}. */
export interface CommTemplate {
  id: string;
  name: string;
  category: "Parent" | "Staff" | "Report" | "Result" | "General";
  subject: string;
  body: string;
  updatedAt: string;
  updatedBy: string;
}

export type CommItemStatus = "Scheduled" | "Pending" | "Sent" | "Failed" | "Cancelled";

/** One message in the communication queue and delivery tracker. */
export interface CommQueueItem {
  id: string;
  campaignId: string;
  campaignName: string;
  channel: CommChannel;
  to: string;
  recipientName: string;
  studentId?: string;
  classId?: string;
  /** Message: text only. Result: SMS with grade and position. Report: PDF report sheet. */
  kind: "Message" | "Result" | "Report";
  subject: string;
  message: string;
  attachmentName?: string;
  reportStudentId?: string;
  reportTerm?: number;
  status: CommItemStatus;
  scheduledAt?: string;
  createdAt: string;
  sentAt?: string;
  attempts: number;
  detail: string;
  by: string;
}

/** Permanent audit trail of the communication center. */
export interface CommLog {
  id: string;
  at: string;
  by: string;
  action: "Queued" | "Sent" | "Failed" | "Retried" | "Cancelled" | "Approved" | "Revoked" | "Settings" | "Contact" | "Template" | "Notice";
  campaignId?: string;
  channel?: string;
  to?: string;
  recipientName?: string;
  studentId?: string;
  detail: string;
}

/** Headteacher or administrator approval of a class result before reports go out. */
export interface ResultApproval {
  id: string;
  classId: string;
  term: number;
  academicYear: string;
  status: "Approved";
  approvedBy: string;
  approvedById: string;
  approvedAt: string;
  note?: string;
}

/** School-wide settings for the communication center (no secret keys here). */
export interface CommSettings {
  /** Characters in one SMS part. */
  smsMaxChars: number;
  /** Characters in one part when an SMS is split into parts. */
  smsMultiSplit: number;
  /** Cost of one SMS part in Ghana cedis, for the cost estimate. */
  smsCost: number;
  /** Put the overall grade in the result SMS. */
  reportSmsIncludeGrade: boolean;
  /** Put the class position in the result SMS. */
  reportSmsIncludePosition: boolean;
  /** Allow general messages to parents and guardians. */
  allowParentBulk: boolean;
  updatedAt: string;
  updatedBy: string;
}

/** Hidden sync details stored inside the encrypted school file. Not shown on any page. */
export interface SyncMeta {
  /** Last local change time for each record, keyed by collection::recordKey. */
  changes: Record<string, string>;
  /** Last local delete time for each record, keyed by collection::recordKey. */
  tombstones: Record<string, string>;
}

export interface DB {
  /** Hidden sync change times and deletion markers. */
  syncMeta?: SyncMeta;
  /** Communication & Report Distribution Center records. */
  communicationContacts?: CommContact[];
  communicationTemplates?: CommTemplate[];
  communicationQueue?: CommQueueItem[];
  communicationLogs?: CommLog[];
  resultApprovals?: ResultApproval[];
  communicationSettings?: CommSettings;
  /** The saved look of the student ID cards. Older files hold one design for both levels. */
  idCardDesign?: IdCardDesign;
  /** The saved ID card design for Basic School and for SHS. */
  idCardDesigns?: IdCardDesigns;
  /** Public school website content. */
  website?: WebsiteSettings;
  dropouts: Dropout[];
  staffMeetings: StaffMeeting[];
  ratings: SystemRating[];
  payroll: PayrollRecord[];
  /** Monthly salary setup for each staff member. */
  payrollProfiles: PayrollProfile[];
  /** Non-teaching workers who are paid with the teaching staff. */
  payrollWorkers: PayrollWorker[];
  /** School rates for SSNIT and PAYE. Missing means the GRA defaults. */
  payrollSettings?: PayrollSettings;
  questions: Question[];
  comments: CommentTemplate[];
  requisitions: Requisition[];
  scholarships: Scholarship[];
  clubs: Club[];
  clubMembers: ClubMember[];
  duty: DutyEntry[];
  meetings: GuardianMeeting[];
  exams: ExamEntry[];
  homework: Homework[];
  routes: TransportRoute[];
  riders: TransportRider[];
  events: SchoolEvent[];
  school: School;
  assignments: TeachingAssignment[];
  expenses: Expense[];
  health: HealthRecord[];
  visitors: Visitor[];
  library: LibraryBook[];
  loans: LibraryLoan[];
  inventory: InventoryItem[];
  leave: LeaveRequest[];
  messages: MessageLog[];
  promotions: PromotionLog[];
  subjects: Subject[];
  classes: SchoolClass[];
  teachers: Teacher[];
  students: Student[];
  scores: Score[];
  attendance: Attendance[];
  payments: Payment[];
  notices: Notice[];
  timetable: TimetableEntry[];
  users: User[];
  conduct: ConductRecord[];
  conductAssessments: ConductAssessment[];
  termDates: TermDates[];
  sba: SBARecord[];
  /** SHS-only School-Based Assessment policy versions, marks, workflow sheets and audit log. */
  shsSbaConfigs: SHSSBAConfig[];
  shsSbaScores: SHSSBAScore[];
  shsSbaSheets: SHSSBASheet[];
  shsSbaAudit: SHSSBAAudit[];
  kgAssessments: KGAssessment[];
  bece: BECEResult[];
  mockBece: MockScore[];
  wasce: WASCEResult[];
  mockWasce: MockScore[];
  teacherAttendance: TeacherAttendance[];
  appraisals: Appraisal[];
  staff: StaffRecord[];
  personalRecords?: PersonalRecord[];
  spip: SPIPItem[];
  trainings: TrainingEvent[];
  trainingAttendance: TrainingAttendance[];
  plc: PLCSession[];
  plcAttendance?: PLCAttendance[];
  tickets: Ticket[];
  referrals: Referral[];
  accessCodes: AccessCode[];
  surveys: SurveyResponse[];
}

export function grade(score: number): { grade: number; remark: string } {
  if (score >= 80) return { grade: 1, remark: "Excellent" };
  if (score >= 70) return { grade: 2, remark: "Very Good" };
  if (score >= 65) return { grade: 3, remark: "Good" };
  if (score >= 60) return { grade: 4, remark: "Credit" };
  if (score >= 55) return { grade: 5, remark: "Credit" };
  if (score >= 50) return { grade: 6, remark: "Credit" };
  if (score >= 45) return { grade: 7, remark: "Pass" };
  if (score >= 40) return { grade: 8, remark: "Pass" };
  return { grade: 9, remark: "Fail" };
}

/**
 * WASSCE grade scale. Each band shows the grade number (1 to 9), the WAEC
 * letter and the remark.
 */
export const WASSCE_BANDS: { grade: number; label: string; remark: string; from: number; range: string }[] = [
  { grade: 1, label: "A1", remark: "Excellent", from: 80, range: "80–100" },
  { grade: 2, label: "B2", remark: "Very Good", from: 75, range: "75–79" },
  { grade: 3, label: "B3", remark: "Good", from: 70, range: "70–74" },
  { grade: 4, label: "C4", remark: "Credit", from: 65, range: "65–69" },
  { grade: 5, label: "C5", remark: "Credit", from: 60, range: "60–64" },
  { grade: 6, label: "C6", remark: "Credit", from: 55, range: "55–59" },
  { grade: 7, label: "D7", remark: "Pass", from: 50, range: "50–54" },
  { grade: 8, label: "E8", remark: "Pass", from: 45, range: "45–49" },
  { grade: 9, label: "F9", remark: "Fail", from: 0, range: "0–44" },
];

/** The WASSCE grade for a mark out of 100. */
export function wasceGrade(score: number): { grade: number; label: string; remark: string } {
  const band = WASSCE_BANDS.find((row) => score >= row.from) ?? WASSCE_BANDS[WASSCE_BANDS.length - 1];
  return { grade: band.grade, label: band.label, remark: band.remark };
}

/** The WASSCE letter for a grade number: 1 gives A1, 9 gives F9. */
export function wasceLabel(gradeNumber: number | null | undefined): string {
  const band = WASSCE_BANDS.find((row) => row.grade === gradeNumber);
  return band ? band.label : "—";
}

/**
 * WAEC BECE grade distribution (2026). WAEC ranks candidates from the
 * highest score to the lowest and gives each grade a share of them.
 * The shares add up to 100.
 */
export const WAEC_BANDS: { grade: number; share: number; label: string }[] = [
  { grade: 1, share: 4, label: "Highest Performance" },
  { grade: 2, share: 7, label: "Higher Performance" },
  { grade: 3, share: 12, label: "High Performance" },
  { grade: 4, share: 17, label: "High Average" },
  { grade: 5, share: 20, label: "Average" },
  { grade: 6, share: 17, label: "Low Average" },
  { grade: 7, share: 12, label: "Low Performance" },
  { grade: 8, share: 7, label: "Lower Performance" },
  { grade: 9, share: 4, label: "Lowest Performance" },
];

/** The BECE grade for one rank among `total` candidates. Rank 1 is the best. */
export function waecGrade(rank: number, total: number): { grade: number; label: string; share: number } {
  if (total < 1 || rank < 1) return { grade: 9, label: "Lowest Performance", share: 4 };
  let edge = 0;
  for (const band of WAEC_BANDS) {
    edge += band.share;
    // Use the same rounding as waecRankRanges, so the grade and the
    // rank range always agree.
    const upTo = Math.round((total * edge) / 100);
    if (rank <= upTo || band.grade === 9) return { grade: band.grade, label: band.label, share: band.share };
  }
  return { grade: 9, label: "Lowest Performance", share: 4 };
}

/** Rank range for each grade when `total` candidates sit the paper. */
export function waecRankRanges(total: number): { grade: number; share: number; label: string; from: number; to: number }[] {
  let seen = 0;
  return WAEC_BANDS.map((band) => {
    const from = Math.round((total * seen) / 100) + 1;
    seen += band.share;
    const to = Math.round((total * seen) / 100);
    return { ...band, from, to };
  });
}

/** GES descriptive band for a subject total. */
export function gesBand(score: number): string {
  if (score >= 80) return "Advanced";
  if (score >= 60) return "Proficient";
  if (score >= 50) return "Basic";
  return "Below Basic";
}
