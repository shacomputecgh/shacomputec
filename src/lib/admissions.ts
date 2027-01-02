import { apiUrl } from "./purchase";
import type { DB, PrintWatermark } from "./types";
import { defaultWebsiteSettings, slugify } from "./website";
import { cleanWatermark } from "./watermark";

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

export type AdmissionLevel = "basic" | "shs";
export type AdmissionMethod = "online" | "manual";
export type AdmissionStatus = "Pending" | "Under Review" | "Corrections Requested" | "Approved" | "Rejected" | "Waitlist";
export type UploadKind = "form" | "birth" | "photo" | "report" | "other";

export const ADMISSION_STATUSES: AdmissionStatus[] = [
  "Pending",
  "Under Review",
  "Corrections Requested",
  "Approved",
  "Rejected",
  "Waitlist",
];

export const ADMISSION_LEVEL_NAMES: Record<AdmissionLevel, string> = {
  basic: "Basic School",
  shs: "Senior High School",
};

export interface AdmissionClassOption {
  name: string;
  capacity: number;
}

export interface AdmissionProgrammeOption {
  name: string;
  electives: string[];
  enabled: boolean;
}

export interface AdmissionLevelSettings {
  open: boolean;
  academicYear: string;
  deadline: string;
  classes: AdmissionClassOption[];
  requirements: string;
  instructions: string;
  reportingDate: string;
  reportingTime: string;
  offerNote: string;
  coreSubjects: string[];
  programmes: AdmissionProgrammeOption[];
}

export interface AdmissionTemplateMeta {
  name: string;
  size: number;
  updatedAt: string;
}

export interface AdmissionSettings {
  school: { name: string; motto: string; address: string; phone: string; email: string; logo?: string };
  /** The watermark the admin set for printed admission sheets. */
  watermark?: PrintWatermark;
  basic: AdmissionLevelSettings;
  shs: AdmissionLevelSettings;
  maxFileMb: number;
  templates?: Partial<Record<AdmissionLevel, AdmissionTemplateMeta>>;
  updatedAt?: string;
}

export interface ApplicantData {
  reference?: string;
  fullName: string;
  surname: string;
  otherNames: string;
  gender: "M" | "F" | "";
  dob: string;
  nationality: string;
  hometown: string;
  birthCertNo: string;
  className: string;
  academicYear: string;
  previousSchool: string;
  previousClass: string;
  programme: string;
  preferredProgramme: string;
  elective1: string;
  elective2: string;
  elective3: string;
  additionalElective: string;
  coreSubjects: string[];
  guardianName: string;
  guardianRelation: string;
  guardianPhone: string;
  guardianAltPhone: string;
  guardianEmail: string;
  guardianOccupation: string;
  guardianAddress: string;
  resultsSummary: string;
  achievements: string;
  bloodGroup: string;
  allergies: string;
  conditions: string;
  medication: string;
  emergencyContact: string;
  nhisNumber: string;
  declaration: boolean;
  parentSignature: string;
  applicantSignature: string;
  dateSigned: string;
  photo: string;
}

export interface AdmissionDocMeta {
  id: string;
  kind: UploadKind;
  name: string;
  mime: string;
  size: number;
  verified: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  uploadedAt: string;
}

export interface AdmissionHistoryEntry {
  at: string;
  action: string;
  note: string;
  by: string;
}

export interface AdmissionApplication {
  reference: string;
  slug: string;
  level: AdmissionLevel;
  method: AdmissionMethod;
  status: AdmissionStatus;
  name: string;
  phone: string;
  className: string;
  academicYear: string;
  data: Partial<ApplicantData> & Record<string, unknown>;
  docs: AdmissionDocMeta[];
  history: AdmissionHistoryEntry[];
  correction: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdmissionSummary {
  reference: string;
  level: AdmissionLevel;
  method: AdmissionMethod;
  status: AdmissionStatus;
  name: string;
  phone: string;
  className: string;
  academicYear: string;
  programme: string;
  createdAt: string;
  updatedAt: string;
  correction: string;
  docs: AdmissionDocMeta[];
}

export interface UploadFileInput {
  kind: UploadKind;
  name: string;
  mime: string;
  data: string;
}

export const ADMISSION_UPLOAD_KINDS: { kind: UploadKind; label: string; hint: string; required: boolean }[] = [
  { kind: "form", label: "Completed admission form", hint: "All pages, scanned or photographed clearly.", required: true },
  { kind: "birth", label: "Birth certificate", hint: "Birth certificate or birth record.", required: false },
  { kind: "photo", label: "Passport photograph", hint: "A recent passport-size picture. One file.", required: false },
  { kind: "report", label: "Previous school report", hint: "Last report card or results slip, where you have it.", required: false },
  { kind: "other", label: "Other required documents", hint: "Placement form, transfer letter or other papers.", required: false },
];

export const ADMISSION_ALLOWED_MIME = ["application/pdf", "image/jpeg", "image/png"];

export const ADMISSION_FILE_ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

/* ------------------------------------------------------------------ */
/* Defaults                                                           */
/* ------------------------------------------------------------------ */

export const BASIC_ADMISSION_CLASSES = [
  "Nursery",
  "KG 1",
  "KG 2",
  "Basic 1",
  "Basic 2",
  "Basic 3",
  "Basic 4",
  "Basic 5",
  "Basic 6",
  "Basic 7",
  "Basic 8",
  "Basic 9",
];

export const SHS_ADMISSION_CLASSES = ["SHS 1 (Placement)", "SHS 2 (Transfer)", "SHS 3 (Transfer)"];

export const DEFAULT_CORE_SUBJECTS = [
  "English Language",
  "Mathematics",
  "Social Studies",
  "General Science",
  "Physical Education and Health (PEH)",
];

export const DEFAULT_SHS_PROGRAMMES: AdmissionProgrammeOption[] = [
  {
    name: "General Science",
    enabled: true,
    electives: ["Biology", "Chemistry", "Physics", "Additional Mathematics", "Computer Science", "Geography", "Agriculture"],
  },
  {
    name: "General Arts",
    enabled: true,
    electives: [
      "Economics",
      "Geography",
      "Government",
      "History",
      "Christian Religious Studies",
      "Islamic Religious Studies",
      "Literature in English",
      "Music",
    ],
  },
  {
    name: "Business Studies",
    enabled: true,
    electives: ["Business Management", "Accounting", "Economics", "Computer Science (ICT in Business)", "Additional Mathematics"],
  },
  {
    name: "Home Economics",
    enabled: true,
    electives: ["Management in Living", "Food and Nutrition", "Clothing and Textiles", "Biology", "Chemistry"],
  },
  {
    name: "Agriculture",
    enabled: true,
    electives: ["Agriculture", "Agricultural Science", "Biology", "Chemistry", "Physics", "Geography", "Economics"],
  },
  {
    name: "Visual and Performing Arts",
    enabled: true,
    electives: ["Art and Design Foundation", "Art and Design Studio", "Music", "Performing Arts", "Design and Communication Technology"],
  },
  {
    name: "Applied Technology",
    enabled: true,
    electives: [
      "Design and Communication Technology",
      "Automobile and Metal Technology",
      "Building Construction and Wood Technology",
      "Electrical and Electronic Technology",
      "Physics",
      "Additional Mathematics",
    ],
  },
  {
    name: "Languages",
    enabled: true,
    electives: ["Ghanaian Language", "French", "Arabic", "Spanish", "Literature in English"],
  },
  {
    name: "Global Studies",
    enabled: true,
    electives: [
      "Geography",
      "Law and Diplomacy",
      "Foreign Language (French, Arabic, Spanish)",
      "International Trade",
      "Economics",
      "Government",
      "History",
    ],
  },
];

export const DEFAULT_BASIC_REQUIREMENTS =
  "Birth certificate or birth record.\nA recent passport-size photograph.\nThe last school report card (for Basic 2 to Basic 9).\nThe child's health record and immunisation card, where you have it.";

export const DEFAULT_BASIC_INSTRUCTIONS =
  "Apply online and download the completed form, or download the blank form and fill it by hand.\nUpload clear photos or a PDF scan of every page.\nKeep your reference number and guardian phone number safe to check your status.";

export const DEFAULT_SHS_REQUIREMENTS =
  "Placement form for SHS 1, or an approved transfer letter for SHS 2 and SHS 3.\nBirth certificate or birth record.\nA recent passport-size photograph.\nBECE results slip or the last school report card.";

export const DEFAULT_SHS_INSTRUCTIONS =
  "Choose your programme and three elective subjects from the courses your school offers.\nApply online and download the completed form, or download the blank form and fill it by hand.\nUpload clear photos or a PDF scan of every page with your supporting documents.\nKeep your reference number and guardian phone number safe to check your status.";

/** The next school year, written as 2026/2027. */
export function nextAcademicYear(now = new Date()): string {
  const year = now.getFullYear();
  const start = now.getMonth() >= 7 ? year : year - 1;
  return `${start}/${start + 1}`;
}

function defaultClasses(names: string[], capacity = 30): AdmissionClassOption[] {
  return names.map((name) => ({ name, capacity }));
}

function defaultBasic(academicYear: string): AdmissionLevelSettings {
  return {
    open: true,
    academicYear,
    deadline: "",
    classes: defaultClasses(BASIC_ADMISSION_CLASSES),
    requirements: DEFAULT_BASIC_REQUIREMENTS,
    instructions: DEFAULT_BASIC_INSTRUCTIONS,
    reportingDate: "",
    reportingTime: "8:00 AM",
    offerNote:
      "Please come to the school office with the original documents before the reporting date. The admission is complete when the office checks your documents.",
    coreSubjects: [],
    programmes: [],
  };
}

function defaultShs(academicYear: string): AdmissionLevelSettings {
  return {
    open: true,
    academicYear,
    deadline: "",
    classes: defaultClasses(SHS_ADMISSION_CLASSES),
    requirements: DEFAULT_SHS_REQUIREMENTS,
    instructions: DEFAULT_SHS_INSTRUCTIONS,
    reportingDate: "",
    reportingTime: "8:00 AM",
    offerNote:
      "Please come to the school office with the original documents before the reporting date. The admission is complete when the office checks your documents.",
    coreSubjects: [...DEFAULT_CORE_SUBJECTS],
    programmes: DEFAULT_SHS_PROGRAMMES.map((p) => ({ ...p, electives: [...p.electives] })),
  };
}

/** Default admission settings, built from the school records on this computer. */
export function defaultAdmissionSettings(db: DB): AdmissionSettings {
  const website = { ...defaultWebsiteSettings(db.school), ...(db.website ?? {}) };
  const year = nextAcademicYear();
  return {
    school: {
      name: db.school.name,
      motto: db.school.motto,
      address: website.address || db.school.address || "",
      phone: website.phone || db.school.phone || "",
      email: website.email || "",
      logo: db.school.logo,
    },
    basic: defaultBasic(year),
    shs: defaultShs(year),
    maxFileMb: 4,
  };
}

/** The school facts stored with admission settings, always taken from the school records. */
export function admissionSchoolInfo(db: DB): AdmissionSettings["school"] {
  const website = { ...defaultWebsiteSettings(db.school), ...(db.website ?? {}) };
  return {
    name: db.school.name,
    motto: db.school.motto,
    address: website.address || db.school.address || "",
    phone: website.phone || db.school.phone || "",
    email: website.email || "",
    logo: db.school.logo,
  };
}

/** Fill any missing part of settings loaded from older data. */
export function normalizeAdmissionSettings(raw: unknown): AdmissionSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const base = defaultBasic(nextAcademicYear());
  const baseShs = defaultShs(nextAcademicYear());
  const merge = (level: unknown, fallback: AdmissionLevelSettings): AdmissionLevelSettings => {
    const l = (level && typeof level === "object" ? level : {}) as Record<string, unknown>;
    const classes = Array.isArray(l.classes)
      ? l.classes
          .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === "object")
          .map((c) => ({ name: String(c.name ?? ""), capacity: Math.max(0, Number(c.capacity) || 0) }))
          .filter((c) => c.name)
      : fallback.classes;
    const programmes = Array.isArray(l.programmes)
      ? l.programmes
          .filter((p): p is Record<string, unknown> => Boolean(p) && typeof p === "object")
          .map((p) => ({
            name: String(p.name ?? ""),
            enabled: p.enabled !== false,
            electives: Array.isArray(p.electives) ? p.electives.map((e) => String(e)).filter(Boolean) : [],
          }))
          .filter((p) => p.name)
      : fallback.programmes;
    return {
      open: l.open === true,
      academicYear: typeof l.academicYear === "string" ? l.academicYear : fallback.academicYear,
      deadline: typeof l.deadline === "string" ? l.deadline.slice(0, 10) : "",
      classes,
      requirements: typeof l.requirements === "string" ? l.requirements : fallback.requirements,
      instructions: typeof l.instructions === "string" ? l.instructions : fallback.instructions,
      reportingDate: typeof l.reportingDate === "string" ? l.reportingDate.slice(0, 10) : "",
      reportingTime: typeof l.reportingTime === "string" ? l.reportingTime : fallback.reportingTime,
      offerNote: typeof l.offerNote === "string" ? l.offerNote : fallback.offerNote,
      coreSubjects: Array.isArray(l.coreSubjects) ? l.coreSubjects.map((s) => String(s)).filter(Boolean) : fallback.coreSubjects,
      programmes,
    };
  };
  const school = (r.school && typeof r.school === "object" ? r.school : {}) as Record<string, unknown>;
  const templates = (r.templates && typeof r.templates === "object" ? r.templates : {}) as Record<string, unknown>;
  const cleanTemplates: AdmissionSettings["templates"] = {};
  for (const level of ["basic", "shs"] as const) {
    const t = templates[level];
    if (t && typeof t === "object") {
      const t2 = t as Record<string, unknown>;
      cleanTemplates[level] = {
        name: String(t2.name ?? "admission-form.pdf"),
        size: Number(t2.size) || 0,
        updatedAt: String(t2.updatedAt ?? ""),
      };
    }
  }
  return {
    school: {
      name: String(school.name ?? ""),
      motto: String(school.motto ?? ""),
      address: String(school.address ?? ""),
      phone: String(school.phone ?? ""),
      email: String(school.email ?? ""),
      logo: typeof school.logo === "string" ? school.logo : undefined,
    },
    watermark: cleanWatermark(r.watermark),
    basic: merge(r.basic, base),
    shs: merge(r.shs, baseShs),
    maxFileMb: Math.min(8, Math.max(1, Number(r.maxFileMb) || 4)),
    templates: cleanTemplates,
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Excel / CSV export and register rows                               */
/* ------------------------------------------------------------------ */

export interface AdmissionExportRow {
  fields: string[];
  values: (string | number)[][];
}

function exportText(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.filter(Boolean).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value).replace(/\s+/g, " ").trim();
}

/** Flat table of every admission application, one row per applicant. */
export function buildAdmissionExport(apps: AdmissionApplication[]): AdmissionExportRow {
  const fields = [
    "Reference",
    "Status",
    "Method",
    "Level",
    "Academic year",
    "Class applied for",
    "Applicant full name",
    "Surname",
    "Other names",
    "Gender",
    "Date of birth",
    "Nationality",
    "Hometown",
    "Birth certificate no.",
    "SHS programme",
    "Preferred programme",
    "Elective 1",
    "Elective 2",
    "Elective 3",
    "Additional elective",
    "Core subjects",
    "Previous school",
    "Last class completed",
    "Results summary",
    "Achievements / special needs",
    "Guardian name",
    "Relationship",
    "Guardian phone",
    "Alternative phone",
    "Guardian email",
    "Guardian occupation",
    "Guardian address",
    "Blood group",
    "NHIS number",
    "Allergies",
    "Medical conditions",
    "Medication",
    "Emergency contact",
    "Declaration accepted",
    "Parent signature",
    "Applicant signature",
    "Date signed",
    "Documents uploaded",
    "Documents verified",
    "Documents waiting",
    "Document names",
    "Correction requested",
    "Submitted",
    "Last updated",
    "History",
  ];
  const values = apps.map((app) => {
    const d = (app.data || {}) as Record<string, unknown>;
    const docs = Array.isArray(app.docs) ? app.docs : [];
    const verified = docs.filter((x) => x.verified).length;
    const wait = docs.filter((x) => !x.verified).length;
    const docNames = docs.map((x) => `${x.name}${x.verified ? " (verified)" : ""}`).join("; ");
    const history = (app.history || []).map((h) => `${formatAdmissionDateTime(h.at)} ${h.action}${h.note ? `: ${h.note}` : ""} (${h.by || ""})`).join(" | ");
    return [
      app.reference,
      app.status,
      app.method === "online" ? "Online" : "Manual upload",
      ADMISSION_LEVEL_NAMES[app.level],
      app.academicYear || exportText(d.academicYear),
      app.className || exportText(d.className),
      app.name || exportText(d.fullName),
      exportText(d.surname),
      exportText(d.otherNames),
      d.gender === "M" ? "Male" : d.gender === "F" ? "Female" : "",
      exportText(d.dob),
      exportText(d.nationality),
      exportText(d.hometown),
      exportText(d.birthCertNo),
      exportText(d.programme),
      exportText(d.preferredProgramme),
      exportText(d.elective1),
      exportText(d.elective2),
      exportText(d.elective3),
      exportText(d.additionalElective),
      exportText(d.coreSubjects),
      exportText(d.previousSchool),
      exportText(d.previousClass),
      exportText(d.resultsSummary),
      exportText(d.achievements),
      exportText(d.guardianName),
      exportText(d.guardianRelation),
      app.phone || exportText(d.guardianPhone),
      exportText(d.guardianAltPhone),
      exportText(d.guardianEmail),
      exportText(d.guardianOccupation),
      exportText(d.guardianAddress),
      exportText(d.bloodGroup),
      exportText(d.nhisNumber),
      exportText(d.allergies),
      exportText(d.conditions),
      exportText(d.medication),
      exportText(d.emergencyContact),
      d.declaration === true ? "Yes" : app.method === "manual" ? "Signed on paper form" : "No",
      exportText(d.parentSignature),
      exportText(d.applicantSignature),
      exportText(d.dateSigned),
      docs.length,
      verified,
      wait,
      docNames,
      app.correction || "",
      app.createdAt ? formatAdmissionDateTime(app.createdAt) : "",
      app.updatedAt ? formatAdmissionDateTime(app.updatedAt) : "",
      history,
    ];
  });
  return { fields, values };
}

function xmlEscape(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Make a real Excel workbook (.xlsx, Open XML inside a ZIP).
 * The file opens in Microsoft Excel, WPS Office, LibreOffice and Google Sheets.
 * All cells are written as text so long numbers, phone numbers and reference
 * codes never lose a leading zero or change to a different value.
 */
export function buildXlsxBlob(sheetName: string, fields: string[], rows: (string | number)[][]): Blob {
  const enc = new TextEncoder();
  const safeName = (sheetName || "Admissions").replace(/[\\/?*\[\]:]/g, " ").slice(0, 31) || "Admissions";

  const colName = (index: number) => {
    let n = index + 1;
    let out = "";
    while (n > 0) {
      const r = (n - 1) % 26;
      out = String.fromCharCode(65 + r) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  };
  const cell = (value: string | number, ref: string, style: number) =>
    `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEscape(String(value ?? ""))}</t></is></c>`;
  const sheetRow = (values: (string | number)[], rowNumber: number, style: number) =>
    `<row r="${rowNumber}">${values
      .map((value, i) => (String(value ?? "") === "" ? "" : cell(value, `${colName(i)}${rowNumber}`, style)))
      .join("")}</row>`;
  const widths = fields.map((f, i) => {
    let len = String(f).length;
    for (const row of rows.slice(0, 200)) len = Math.max(len, Math.min(60, String(row[i] ?? "").length));
    return `<col min="${i + 1}" max="${i + 1}" width="${Math.max(10, Math.min(48, len + 2))}" customWidth="1"/>`;
  });
  const sheet2Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${sheetRow(fields, 1, 1)}${rows.map((row, r) => sheetRow(row, r + 2, 2)).join("")}</sheetData>` +
    '</worksheet>';
  const title = `Admissions export — ${safeName} — processed ${formatAdmissionDateTime(new Date().toISOString())}`;
  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="Admissions" sheetId="1" r:id="rId1"/><sheet name="Raw data" sheetId="2" r:id="rId2"/></sheets>' +
    '</workbook>';
  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '</Relationships>';
  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>';
  const styles =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF10284B"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF10284B"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>' +
    '<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '</cellXfs></styleSheet>';
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '</Types>';
  const core =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${xmlEscape(safeName)} admissions</dc:title><dc:creator>SkulFlow by shacomputec</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString()}</dcterms:created></cp:coreProperties>`;
  const firstSheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${widths.join("")}</cols>` +
    `<sheetData><row r="1">${cell(title, "A1", 3)}</row><row r="2"/>${sheetRow(fields, 3, 1)}${rows.map((row, r) => sheetRow(row, r + 4, 2)).join("")}</sheetData>` +
    `<autoFilter ref="A3:${colName(fields.length - 1)}${Math.max(3, rows.length + 3)}"/>` +
    '</worksheet>';

  const files: { path: string; text: string }[] = [
    { path: "[Content_Types].xml", text: contentTypes },
    { path: "_rels/.rels", text: rootRels },
    { path: "docProps/core.xml", text: core },
    { path: "xl/workbook.xml", text: workbook },
    { path: "xl/_rels/workbook.xml.rels", text: workbookRels },
    { path: "xl/styles.xml", text: styles },
    { path: "xl/worksheets/sheet1.xml", text: firstSheet },
    { path: "xl/worksheets/sheet2.xml", text: sheet2Xml },
  ];

  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c >>> 0;
    }
    return table;
  })();
  const crc32 = (bytes: Uint8Array) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
  const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const file of files) {
    const name = enc.encode(file.path);
    const data = enc.encode(file.text);
    const crc = crc32(data);
    const local = new Uint8Array([
      ...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(dosTime), ...u16(dosDate),
      ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0),
    ]);
    chunks.push(local, name, data);
    central.push(new Uint8Array([
      ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(dosTime), ...u16(dosDate),
      ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
    ]), name);
    offset += local.length + name.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array([
    ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), ...u16(0),
  ]);
  const all = [...chunks, ...central, end];
  const total = all.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of all) {
    out.set(part, pos);
    pos += part.length;
  }
  return new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

/** Save the applications as an Excel workbook (.xlsx). */
export function saveAdmissionsExcel(filename: string, sheetName: string, apps: AdmissionApplication[]): void {
  const { fields, values } = buildAdmissionExport(apps);
  saveBlob(buildXlsxBlob(sheetName, fields, values), filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

/** Save the applications as a CSV file that Excel opens directly. */
export function saveAdmissionsCsv(filename: string, apps: AdmissionApplication[]): void {
  const { fields, values } = buildAdmissionExport(apps);
  const esc = (value: string | number) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const body = [fields.map(esc).join(","), ...values.map((row) => row.map(esc).join(","))].join("\r\n");
  saveBlob(new Blob(["\uFEFF" + body], { type: "text/csv;charset=utf-8;" }), filename.endsWith(".csv") ? filename : `${filename}.csv`);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

export function levelConfig(settings: AdmissionSettings, level: AdmissionLevel): AdmissionLevelSettings {
  return level === "shs" ? settings.shs : settings.basic;
}

export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Open for new applications: switched on and the deadline has not passed. */
export function admissionOpen(settings: AdmissionSettings, level: AdmissionLevel): { open: boolean; reason: string } {
  const config = levelConfig(settings, level);
  if (!config.open) return { open: false, reason: "Admissions are closed for this level." };
  if (config.deadline && todayISO() > config.deadline) {
    return { open: false, reason: "The application deadline has passed." };
  }
  return { open: true, reason: "" };
}

export function maxFileBytes(settings: AdmissionSettings): number {
  return Math.min(8, Math.max(1, Number(settings.maxFileMb) || 4)) * 1024 * 1024;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatAdmissionDate(value?: string): string {
  if (!value) return "";
  const date = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function formatAdmissionDateTime(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function emptyApplicant(academicYear: string): ApplicantData {
  return {
    fullName: "",
    surname: "",
    otherNames: "",
    gender: "",
    dob: "",
    nationality: "Ghanaian",
    hometown: "",
    birthCertNo: "",
    className: "",
    academicYear,
    previousSchool: "",
    previousClass: "",
    programme: "",
    preferredProgramme: "",
    elective1: "",
    elective2: "",
    elective3: "",
    additionalElective: "",
    coreSubjects: [],
    guardianName: "",
    guardianRelation: "",
    guardianPhone: "",
    guardianAltPhone: "",
    guardianEmail: "",
    guardianOccupation: "",
    guardianAddress: "",
    resultsSummary: "",
    achievements: "",
    bloodGroup: "",
    allergies: "",
    conditions: "",
    medication: "",
    emergencyContact: "",
    nhisNumber: "",
    declaration: false,
    parentSignature: "",
    applicantSignature: "",
    dateSigned: "",
    photo: "",
  };
}

export function enabledProgrammes(settings: AdmissionSettings): AdmissionProgrammeOption[] {
  return settings.shs.programmes.filter((p) => p.enabled && p.name.trim());
}

export function findProgramme(settings: AdmissionSettings, name: string): AdmissionProgrammeOption | undefined {
  return settings.shs.programmes.find((p) => p.name === name);
}

/** A reference number made on this device. The server keeps it when it is free. */
export function newDraftReference(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const code = Array.from(bytes)
    .map((b) => chars[b % chars.length])
    .join("");
  return `SKF-${new Date().getFullYear()}-${code}`;
}

/** Problems that stop an online application. Empty means it can go. */
export function validateApplicant(level: AdmissionLevel, settings: AdmissionSettings, data: ApplicantData): string[] {
  const problems: string[] = [];
  const config = levelConfig(settings, level);
  if (data.fullName.trim().length < 2) problems.push("Enter the applicant's full name.");
  if (data.gender !== "M" && data.gender !== "F") problems.push("Choose the applicant's gender.");
  if (!data.dob) problems.push("Enter the date of birth.");
  if (!data.photo || !data.photo.startsWith("data:image/")) problems.push("Upload the applicant's passport photograph.");
  if (!data.className) problems.push("Choose the class you are applying for.");
  if (data.guardianName.trim().length < 2) problems.push("Enter the parent or guardian's name.");
  if (data.guardianPhone.replace(/\D/g, "").length < 7) problems.push("Enter a valid parent or guardian phone number.");
  if (!data.declaration) problems.push("Accept the declaration before you submit.");
  if (level === "shs") {
    const programmes = enabledProgrammes(settings);
    const programme = programmes.find((p) => p.name === data.programme);
    if (!programme) problems.push("Choose your SHS programme.");
    const picks = [data.elective1, data.elective2, data.elective3];
    if (programme) {
      if (picks.some((p) => !p)) problems.push("Choose three elective subjects.");
      if (picks.some((p) => p && !programme.electives.includes(p))) problems.push("Choose electives from the selected programme.");
      if (new Set(picks.filter(Boolean)).size < picks.filter(Boolean).length) problems.push("Choose three different elective subjects.");
    }
  }
  if (!config) problems.push("Admissions are not set up for this level.");
  return problems;
}

export function fileProblem(file: File, maxBytes: number): string {
  const mime = (file.type || "").toLowerCase();
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const okType = ADMISSION_ALLOWED_MIME.includes(mime) || (ext === "pdf" && !mime) || ((ext === "jpg" || ext === "jpeg") && !mime) || (ext === "png" && !mime);
  if (!okType) return `${file.name}: only PDF, JPG, JPEG and PNG files are allowed.`;
  if (!file.size) return `${file.name}: the file is empty.`;
  if (file.size > maxBytes) return `${file.name}: the file is larger than ${Math.round(maxBytes / (1024 * 1024))} MB.`;
  return "";
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}. Choose the file again.`));
    reader.readAsDataURL(file);
  });
}

/* ------------------------------------------------------------------ */
/* This browser: my applications, drafts and chosen level             */
/* ------------------------------------------------------------------ */

const MINE_KEY = "skulflow.admissions.mine.v1";
const DRAFT_PREFIX = "skulflow.admissions.draft.v1";
const LEVEL_KEY = "skulflow.admissions.level.v1";
const BACKUP_PREFIX = "skulflow.admissions.backup.v1";

export interface AdmissionBackup {
  savedAt: string;
  settings: AdmissionSettings | null;
  applications: AdmissionSummary[];
}

/** Keep a copy of the last server data in this browser, so the office can still read it offline. */
export function saveAdmissionBackup(
  slug: string,
  settings: AdmissionSettings | null,
  applications: AdmissionSummary[]
): void {
  try {
    const entry: AdmissionBackup = {
      savedAt: new Date().toISOString(),
      settings,
      applications: Array.isArray(applications) ? applications.slice(0, 500) : [],
    };
    localStorage.setItem(`${BACKUP_PREFIX}.${slug}`, JSON.stringify(entry));
  } catch {
    // The backup stays in memory only. The server still keeps the records.
  }
}

/** Read the last saved admission data kept in this browser. */
export function loadAdmissionBackup(slug: string): AdmissionBackup | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(`${BACKUP_PREFIX}.${slug}`) || "null") as Partial<AdmissionBackup> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.savedAt !== "string") return null;
    return {
      savedAt: parsed.savedAt,
      settings: normalizeAdmissionSettings(parsed.settings),
      applications: Array.isArray(parsed.applications) ? (parsed.applications as AdmissionSummary[]).filter((a) => a && typeof a.reference === "string") : [],
    };
  } catch {
    return null;
  }
}

export interface MyApplication {
  slug: string;
  reference: string;
  level: AdmissionLevel;
  method: AdmissionMethod;
  name: string;
  className: string;
  phone: string;
  status: AdmissionStatus;
  savedAt: string;
}

export function loadMine(): MyApplication[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(MINE_KEY) || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is MyApplication => Boolean(x) && typeof x === "object" && typeof (x as MyApplication).reference === "string");
  } catch {
    return [];
  }
}

export function saveMine(list: MyApplication[]): void {
  try {
    localStorage.setItem(MINE_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // The list stays in memory only.
  }
}

export function rememberApplication(entry: MyApplication): MyApplication[] {
  const next = [entry, ...loadMine().filter((x) => !(x.slug === entry.slug && x.reference === entry.reference))];
  saveMine(next);
  return next;
}

export function updateMineStatus(slug: string, reference: string, status: AdmissionStatus): MyApplication[] {
  const next = loadMine().map((x) => (x.slug === slug && x.reference === reference ? { ...x, status, savedAt: new Date().toISOString() } : x));
  saveMine(next);
  return next;
}

export function forgetApplication(slug: string, reference: string): MyApplication[] {
  const next = loadMine().filter((x) => !(x.slug === slug && x.reference === reference));
  saveMine(next);
  return next;
}

export function draftKey(slug: string, level: AdmissionLevel): string {
  return `${DRAFT_PREFIX}.${slug}.${level}`;
}

export interface OnlineDraft {
  reference: string;
  data: ApplicantData;
  savedAt: string;
}

export function loadDraft(slug: string, level: AdmissionLevel): OnlineDraft | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(draftKey(slug, level)) || "null") as OnlineDraft | null;
    if (!parsed || typeof parsed !== "object" || !parsed.data) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDraft(slug: string, level: AdmissionLevel, draft: OnlineDraft): void {
  try {
    localStorage.setItem(draftKey(slug, level), JSON.stringify(draft));
  } catch {
    // The draft stays in memory only.
  }
}

export function clearDraft(slug: string, level: AdmissionLevel): void {
  try {
    localStorage.removeItem(draftKey(slug, level));
  } catch {
    // Nothing to clear.
  }
}

export function readAdmissionLevel(): AdmissionLevel {
  try {
    return localStorage.getItem(LEVEL_KEY) === "shs" ? "shs" : "basic";
  } catch {
    return "basic";
  }
}

export function writeAdmissionLevel(level: AdmissionLevel): void {
  try {
    localStorage.setItem(LEVEL_KEY, level);
  } catch {
    // The tab keeps the level only.
  }
}

/** The school website address used for the admission portal. */
export function admissionSlug(db: DB): string {
  const website = { ...defaultWebsiteSettings(db.school), ...(db.website ?? {}) };
  return slugify(website.slug || defaultWebsiteSettings(db.school).slug || db.school.name) || "school";
}

/* ------------------------------------------------------------------ */
/* Server calls                                                       */
/* ------------------------------------------------------------------ */

const SETTINGS_URL = apiUrl("admission-settings");
const TEMPLATE_URL = apiUrl("admission-template");
const ONLINE_URL = apiUrl("admission-online");
const MANUAL_URL = apiUrl("admission-manual");
const STATUS_URL = apiUrl("admission-status");
const ADMIN_URL = apiUrl("admission-admin");

const NO_SERVER = "Cannot reach the school server. Check your internet connection and try again.";

async function fetchTimed(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function postJson<T extends { ok?: boolean; error?: string }>(url: string, payload: unknown): Promise<T> {
  try {
    const response = await fetchTimed(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    }, 15000);
    const data = (await response.json().catch(() => null)) as T | null;
    if (!data) return { ok: false, error: "The school server did not answer. Try again in a moment." } as T;
    if (!response.ok && data.ok !== false) return { ...data, ok: false, error: data.error || `The server answered ${response.status}.` };
    return data;
  } catch {
    return { ok: false, error: NO_SERVER } as T;
  }
}

export type AdmissionCounts = Record<AdmissionLevel, Record<string, number>>;

export function emptyAdmissionCounts(): AdmissionCounts {
  return { basic: {}, shs: {} };
}

function cleanCounts(raw: unknown): AdmissionCounts {
  const out = emptyAdmissionCounts();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const level of ["basic", "shs"] as const) {
    const src = r[level];
    if (!src || typeof src !== "object") continue;
    for (const [name, value] of Object.entries(src as Record<string, unknown>)) {
      const n = Number(value);
      if (name && Number.isFinite(n) && n > 0) out[level][name] = Math.floor(n);
    }
  }
  return out;
}

export async function loadAdmissionSettings(
  slug: string
): Promise<{ ok: boolean; settings?: AdmissionSettings; counts?: AdmissionCounts; updatedAt?: string; error?: string }> {
  try {
    const response = await fetchTimed(`${SETTINGS_URL}?slug=${encodeURIComponent(slug)}`, { headers: { Accept: "application/json" }, cache: "no-store" }, 8000);
    const data = (await response.json().catch(() => null)) as { ok?: boolean; settings?: unknown; counts?: unknown; updatedAt?: string; error?: string } | null;
    if (!data) return { ok: false, error: "The school server did not answer. Try again in a moment." };
    if (!response.ok || !data.ok) return { ok: false, error: data.error || `The server answered ${response.status}.` };
    const settings = normalizeAdmissionSettings(data.settings);
    if (!settings) return { ok: false, error: "The admission settings on the server are not complete." };
    return { ok: true, settings, counts: cleanCounts(data.counts), updatedAt: data.updatedAt };
  } catch {
    return { ok: false, error: NO_SERVER };
  }
}

export async function submitOnlineApplication(
  slug: string,
  level: AdmissionLevel,
  data: ApplicantData
): Promise<{ ok: boolean; reference?: string; status?: AdmissionStatus; error?: string; problems?: string[] }> {
  return postJson(ONLINE_URL, { slug, level, data });
}

export async function submitManualApplication(
  slug: string,
  level: AdmissionLevel,
  data: { fullName: string; reference?: string; className: string; academicYear: string; guardianPhone: string },
  files: UploadFileInput[]
): Promise<{ ok: boolean; reference?: string; status?: AdmissionStatus; error?: string }> {
  return postJson(MANUAL_URL, { slug, level, data, files });
}

export async function checkAdmissionStatus(
  slug: string,
  reference: string,
  phone: string
): Promise<{ ok: boolean; application?: AdmissionApplication; settings?: AdmissionSettings | null; error?: string }> {
  const res = await postJson<{ ok: boolean; application?: AdmissionApplication; settings?: unknown; error?: string }>(STATUS_URL, {
    slug,
    reference,
    phone,
  });
  if (!res.ok || !res.application) return { ok: false, error: res.error || "Could not load the application." };
  return { ok: true, application: res.application, settings: normalizeAdmissionSettings(res.settings) };
}

export interface AdminLoadResult {
  ok: boolean;
  settings?: AdmissionSettings | null;
  updatedAt?: string;
  applications?: AdmissionSummary[];
  error?: string;
}

export async function adminAdmission<T = Record<string, unknown>>(
  slug: string,
  key: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string } & T> {
  return postJson(ADMIN_URL, { slug, key, ...payload });
}

/** Developer view: every school with an admission portal and all applications. */
export interface DeveloperAdmissionSchool {
  slug: string;
  schoolName: string;
  open: boolean;
  basicOpen?: boolean;
  shsOpen?: boolean;
  updatedAt: string;
}

export interface DeveloperAdmissionResult {
  ok: boolean;
  schools?: DeveloperAdmissionSchool[];
  applications?: AdmissionApplication[];
  settings?: AdmissionSettings | null;
  error?: string;
}

/** Developer opens or closes online admission for a school. */
export async function setDeveloperAdmissionOpen(
  adminKey: string,
  slug: string,
  level: "basic" | "shs" | "all",
  open: boolean
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(apiUrl("admission-developer"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${adminKey}` },
      body: JSON.stringify({ action: "set-open", slug, level, open }),
    });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!data) return { ok: false, error: "The school server did not answer. Try again in a moment." };
    if (!response.ok || !data.ok) return { ok: false, error: data.error || `The server answered ${response.status}.` };
    return { ok: true };
  } catch {
    return { ok: false, error: NO_SERVER };
  }
}

export async function loadDeveloperAdmissions(adminKey: string, slug = ""): Promise<DeveloperAdmissionResult> {
  try {
    const response = await fetch(apiUrl("admission-developer"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${adminKey}` },
      body: JSON.stringify(slug ? { slug } : {}),
    });
    const data = (await response.json().catch(() => null)) as (DeveloperAdmissionResult & { settings?: unknown }) | null;
    if (!data) return { ok: false, error: "The school server did not answer. Try again in a moment." };
    if (!response.ok || !data.ok) return { ok: false, error: data.error || `The server answered ${response.status}.` };
    return {
      ok: true,
      schools: Array.isArray(data.schools) ? data.schools : [],
      applications: Array.isArray(data.applications) ? data.applications : [],
      settings: normalizeAdmissionSettings(data.settings),
    };
  } catch {
    return { ok: false, error: NO_SERVER };
  }
}

/** Load every application with its full applicant details (admin console). */
export async function adminLoadFullAdmissions(slug: string, key: string): Promise<{ ok: boolean; settings?: AdmissionSettings | null; applications?: AdmissionApplication[]; error?: string }> {
  const res = await adminAdmission<{ settings?: unknown; applications?: AdmissionApplication[] }>(slug, key, { action: "full" });
  if (!res.ok) return { ok: false, error: res.error || "Could not load admissions." };
  return {
    ok: true,
    settings: normalizeAdmissionSettings(res.settings),
    applications: Array.isArray(res.applications) ? res.applications : [],
  };
}

export async function adminLoadAdmissions(slug: string, key: string): Promise<AdminLoadResult> {
  const res = await adminAdmission<{ settings?: unknown; updatedAt?: string; applications?: AdmissionSummary[] }>(slug, key, { action: "load" });
  if (!res.ok) return { ok: false, error: res.error || "Could not load admissions." };
  return {
    ok: true,
    settings: normalizeAdmissionSettings(res.settings),
    updatedAt: res.updatedAt,
    applications: Array.isArray(res.applications) ? res.applications : [],
  };
}

/** Download the official blank form uploaded by the school. */
export async function downloadAdmissionTemplate(slug: string, level: AdmissionLevel): Promise<{ ok: boolean; blob?: Blob; error?: string }> {
  try {
    const response = await fetch(`${TEMPLATE_URL}?slug=${encodeURIComponent(slug)}&level=${level}`, { cache: "no-store" });
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: data?.error || `The server answered ${response.status}.` };
    }
    const blob = await response.blob();
    if (!blob.size) return { ok: false, error: "The template file is empty." };
    return { ok: true, blob };
  } catch {
    return { ok: false, error: NO_SERVER };
  }
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Add a new admission class to the settings list. */
export function addClassOption(settings: AdmissionSettings, level: AdmissionLevel): AdmissionSettings {
  const config = levelConfig(settings, level);
  return {
    ...settings,
    [level]: { ...config, classes: [...config.classes, { name: "", capacity: 30 }] },
  };
}
