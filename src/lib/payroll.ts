import type {
  DB,
  PayrollMomoNetwork,
  PayrollPayMethod,
  PayrollProfile,
  PayrollRecord,
  PayrollSettings,
  PayrollStatus,
  PayrollTaxBand,
} from "./types";

export const PAY_METHODS: PayrollPayMethod[] = ["Bank Transfer", "Cash", "Cheque", "Mobile Money"];
export const MOMO_NETWORKS: PayrollMomoNetwork[] = ["MTN MoMo", "Telecel Cash", "AT Money"];

/** Keep only digits. Turn +233 / 233 numbers into the local 10-digit form. */
export function normalizeMomoNumber(raw: string): string {
  let digits = String(raw ?? "").replace(/[^\d]/g, "");
  if (digits.startsWith("233") && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (digits.length === 9) digits = `0${digits}`;
  return digits;
}

/** A Ghana Mobile Money number: 10 digits starting with 0 (for example 0244000000). */
export function isValidMomoNumber(raw: string): boolean {
  return /^0\d{9}$/.test(normalizeMomoNumber(raw));
}

/** Everyone who can be paid: teaching staff and non-teaching workers. */
export interface PayrollPerson {
  id: string;
  name: string;
  position: string;
  phone: string;
  isWorker: boolean;
}

export function payrollPeople(db: DB): PayrollPerson[] {
  const teaching: PayrollPerson[] = db.teachers.map((teacher) => ({
    id: teacher.id,
    name: teacher.name,
    position: db.staff.find((s) => s.teacherId === teacher.id)?.position ?? "Teacher",
    phone: teacher.phone ?? "",
    isWorker: false,
  }));
  const others: PayrollPerson[] = (db.payrollWorkers ?? []).map((worker) => ({
    id: worker.id,
    name: worker.name,
    position: worker.position || "Support staff",
    phone: worker.phone ?? "",
    isWorker: true,
  }));
  return [...teaching, ...others];
}

export function payrollPerson(db: DB, id: string): PayrollPerson {
  return (
    payrollPeople(db).find((person) => person.id === id) ?? {
      id,
      name: "—",
      position: "Staff",
      phone: "",
      isWorker: false,
    }
  );
}

/**
 * GRA monthly PAYE bands for resident employees from 1 September 2026
 * (Income Tax (Amendment) Act, 2026, Act 1178). Each rate applies only to
 * the slice of chargeable income inside its band.
 */
export const GRA_PAYE_BANDS_2026: PayrollTaxBand[] = [
  { upTo: 588, rate: 0 },
  { upTo: 668, rate: 5 },
  { upTo: 768, rate: 10 },
  { upTo: 3668, rate: 17.5 },
  { upTo: 19668, rate: 25 },
  { upTo: 50000, rate: 30 },
  { upTo: null, rate: 35 },
];

/** GRA monthly PAYE bands for resident employees before September 2026. */
export const GRA_PAYE_BANDS_BEFORE_SEP_2026: PayrollTaxBand[] = [
  { upTo: 490, rate: 0 },
  { upTo: 600, rate: 5 },
  { upTo: 730, rate: 10 },
  { upTo: 3896.67, rate: 17.5 },
  { upTo: 19896.67, rate: 25 },
  { upTo: 50416.67, rate: 30 },
  { upTo: null, rate: 35 },
];

/** The month the new GRA bands started. Earlier months use the older table. */
export const PAYE_NEW_BANDS_FROM = "2026-09";
export const DEFAULT_SSNIT_EMPLOYEE_RATE = 5.5;
export const DEFAULT_SSNIT_EMPLOYER_RATE = 13;

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** The current month as "YYYY-MM". */
export function thisPayMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function payrollMonthLabel(month: string): string {
  const [year, m] = month.split("-");
  const name = MONTH_NAMES[Number(m) - 1];
  return name && year ? `${name} ${year}` : month;
}

/** Move a "YYYY-MM" month forward or backward. */
export function shiftPayMonth(month: string, delta: number): string {
  const [year, m] = month.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(m)) return thisPayMonth();
  const d = new Date(year, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const copyBands = (bands: PayrollTaxBand[]): PayrollTaxBand[] => bands.map((band) => ({ ...band }));

export function defaultBandsForMonth(month?: string): PayrollTaxBand[] {
  return copyBands(month && month < PAYE_NEW_BANDS_FROM ? GRA_PAYE_BANDS_BEFORE_SEP_2026 : GRA_PAYE_BANDS_2026);
}

export function defaultPayrollSettings(month?: string): PayrollSettings {
  return {
    ssnitEmployeeRate: DEFAULT_SSNIT_EMPLOYEE_RATE,
    ssnitEmployerRate: DEFAULT_SSNIT_EMPLOYER_RATE,
    bands: defaultBandsForMonth(month),
  };
}

/** Keep saved bands clean: rates 0 to 100, rising limits, and a last band with no limit. */
function cleanBands(raw: unknown, fallback: PayrollTaxBand[]): PayrollTaxBand[] {
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  const out: PayrollTaxBand[] = [];
  let last = 0;
  let closed = false;
  for (const item of raw) {
    if (!item || typeof item !== "object") return fallback;
    const row = item as Partial<PayrollTaxBand>;
    const rate = Number(row.rate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return fallback;
    if (row.upTo === null) {
      out.push({ upTo: null, rate });
      closed = true;
      break;
    }
    const upTo = Number(row.upTo);
    if (!Number.isFinite(upTo) || upTo <= last) return fallback;
    out.push({ upTo, rate });
    last = upTo;
  }
  if (!out.length) return fallback;
  if (!closed) out.push({ upTo: null, rate: out[out.length - 1].rate });
  return out;
}

/** The SSNIT and PAYE settings for a pay month. Saved settings win; otherwise GRA defaults. */
export function payrollSettingsFor(db: DB, month?: string): PayrollSettings {
  const base = defaultPayrollSettings(month);
  const saved = db.payrollSettings;
  if (!saved) return base;
  const employee = Number(saved.ssnitEmployeeRate);
  const employer = Number(saved.ssnitEmployerRate);
  return {
    ssnitEmployeeRate: Number.isFinite(employee) && employee >= 0 && employee <= 100 ? employee : base.ssnitEmployeeRate,
    ssnitEmployerRate: Number.isFinite(employer) && employer >= 0 && employer <= 100 ? employer : base.ssnitEmployerRate,
    bands: cleanBands(saved.bands, base.bands),
    updatedAt: saved.updatedAt,
  };
}

/** PAYE for one month of chargeable income. Each band taxes only its own slice. */
export function payeFor(chargeableIncome: number, bands: PayrollTaxBand[]): number {
  if (!Number.isFinite(chargeableIncome) || chargeableIncome <= 0) return 0;
  let lower = 0;
  let tax = 0;
  for (const band of bands) {
    if (band.upTo === null) {
      if (chargeableIncome > lower) tax += ((chargeableIncome - lower) * band.rate) / 100;
      return roundMoney(tax);
    }
    if (chargeableIncome > lower) {
      tax += ((Math.min(chargeableIncome, band.upTo) - lower) * band.rate) / 100;
    }
    lower = band.upTo;
    if (chargeableIncome <= lower) break;
  }
  return roundMoney(tax);
}

export interface PayInput {
  basic: number;
  housingAllowance?: number;
  transportAllowance?: number;
  otherAllowance?: number;
  loanDeduction?: number;
  otherDeduction?: number;
}

export interface PayBreakdown {
  basic: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  gross: number;
  ssnitEmployee: number;
  ssnitEmployer: number;
  taxableIncome: number;
  paye: number;
  loanDeduction: number;
  otherDeduction: number;
  totalDeductions: number;
  net: number;
}

const amountOf = (value: number | undefined): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;

/** Work out gross pay, SSNIT, PAYE, total deductions and net pay. */
export function calcPay(input: PayInput, settings: PayrollSettings): PayBreakdown {
  const basic = amountOf(input.basic);
  const housingAllowance = amountOf(input.housingAllowance);
  const transportAllowance = amountOf(input.transportAllowance);
  const otherAllowance = amountOf(input.otherAllowance);
  const loanDeduction = amountOf(input.loanDeduction);
  const otherDeduction = amountOf(input.otherDeduction);
  const gross = roundMoney(basic + housingAllowance + transportAllowance + otherAllowance);
  const ssnitEmployee = roundMoney((basic * settings.ssnitEmployeeRate) / 100);
  const ssnitEmployer = roundMoney((basic * settings.ssnitEmployerRate) / 100);
  // The employee SSNIT share is taken off before PAYE.
  const taxableIncome = Math.max(0, roundMoney(gross - ssnitEmployee));
  const paye = payeFor(taxableIncome, settings.bands);
  const totalDeductions = roundMoney(ssnitEmployee + paye + loanDeduction + otherDeduction);
  return {
    basic,
    housingAllowance,
    transportAllowance,
    otherAllowance,
    gross,
    ssnitEmployee,
    ssnitEmployer,
    taxableIncome,
    paye,
    loanDeduction,
    otherDeduction,
    totalDeductions,
    net: roundMoney(gross - totalDeductions),
  };
}

/** True when a record has the detailed allowance and deduction breakdown. */
export function isDetailedPay(record: PayrollRecord): boolean {
  return (
    record.housingAllowance !== undefined ||
    record.transportAllowance !== undefined ||
    record.otherAllowance !== undefined ||
    record.ssnitEmployee !== undefined ||
    record.paye !== undefined ||
    record.loanDeduction !== undefined ||
    record.otherDeduction !== undefined
  );
}

/** Figures for one pay record. Older records keep their saved totals. */
export function payBreakdownOf(record: PayrollRecord, settings: PayrollSettings): PayBreakdown {
  if (isDetailedPay(record)) {
    const basic = amountOf(record.basic);
    const housingAllowance = amountOf(record.housingAllowance);
    const transportAllowance = amountOf(record.transportAllowance);
    const otherAllowance = amountOf(record.otherAllowance);
    const gross = roundMoney(basic + housingAllowance + transportAllowance + otherAllowance);
    const ssnitEmployee = amountOf(record.ssnitEmployee);
    const ssnitEmployer = roundMoney((basic * settings.ssnitEmployerRate) / 100);
    const paye = amountOf(record.paye);
    const loanDeduction = amountOf(record.loanDeduction);
    const otherDeduction = amountOf(record.otherDeduction);
    const totalDeductions = roundMoney(ssnitEmployee + paye + loanDeduction + otherDeduction);
    return {
      basic,
      housingAllowance,
      transportAllowance,
      otherAllowance,
      gross,
      ssnitEmployee,
      ssnitEmployer,
      taxableIncome: Math.max(0, roundMoney(gross - ssnitEmployee)),
      paye,
      loanDeduction,
      otherDeduction,
      totalDeductions,
      net: roundMoney(gross - totalDeductions),
    };
  }
  // Older records kept one allowance total and one deduction total.
  const basic = amountOf(record.basic);
  const otherAllowance = amountOf(record.allowance);
  const gross = roundMoney(basic + otherAllowance);
  const ssnitEmployer = roundMoney((basic * settings.ssnitEmployerRate) / 100);
  const totalDeductions = Math.min(amountOf(record.deduction), gross);
  return {
    basic,
    housingAllowance: 0,
    transportAllowance: 0,
    otherAllowance,
    gross,
    ssnitEmployee: 0,
    ssnitEmployer,
    taxableIncome: gross,
    paye: 0,
    loanDeduction: 0,
    otherDeduction: totalDeductions,
    totalDeductions,
    net: roundMoney(gross - totalDeductions),
  };
}

/** Draft, Approved or Paid. Older records with no status count as approved. */
export function statusOf(record: PayrollRecord): PayrollStatus {
  return record.status ?? "Approved";
}

export interface PayrollTotals {
  count: number;
  basic: number;
  allowances: number;
  gross: number;
  ssnitEmployee: number;
  paye: number;
  otherDeductions: number;
  totalDeductions: number;
  net: number;
  ssnitEmployer: number;
  totalCost: number;
}

/** Add up a list of pay records for one month. */
export function payrollTotals(rows: PayrollRecord[], settings: PayrollSettings): PayrollTotals {
  const totals: PayrollTotals = {
    count: rows.length,
    basic: 0,
    allowances: 0,
    gross: 0,
    ssnitEmployee: 0,
    paye: 0,
    otherDeductions: 0,
    totalDeductions: 0,
    net: 0,
    ssnitEmployer: 0,
    totalCost: 0,
  };
  for (const row of rows) {
    const b = payBreakdownOf(row, settings);
    totals.basic += b.basic;
    totals.allowances += b.housingAllowance + b.transportAllowance + b.otherAllowance;
    totals.gross += b.gross;
    totals.ssnitEmployee += b.ssnitEmployee;
    totals.paye += b.paye;
    totals.otherDeductions += b.loanDeduction + b.otherDeduction;
    totals.totalDeductions += b.totalDeductions;
    totals.net += b.net;
    totals.ssnitEmployer += b.ssnitEmployer;
  }
  totals.basic = roundMoney(totals.basic);
  totals.allowances = roundMoney(totals.allowances);
  totals.gross = roundMoney(totals.gross);
  totals.ssnitEmployee = roundMoney(totals.ssnitEmployee);
  totals.paye = roundMoney(totals.paye);
  totals.otherDeductions = roundMoney(totals.otherDeductions);
  totals.totalDeductions = roundMoney(totals.totalDeductions);
  totals.net = roundMoney(totals.net);
  totals.ssnitEmployer = roundMoney(totals.ssnitEmployer);
  totals.totalCost = roundMoney(totals.gross + totals.ssnitEmployer);
  return totals;
}

export function profileOf(db: DB, teacherId: string): PayrollProfile | undefined {
  return (db.payrollProfiles ?? []).find((profile) => profile.teacherId === teacherId);
}

/** Build a full pay record with the totals stored alongside the breakdown. */
export function recordFromPay(args: {
  id: string;
  teacherId: string;
  month: string;
  pay: PayInput;
  settings: PayrollSettings;
  note?: string;
  payMethod?: PayrollPayMethod;
  momoNetwork?: PayrollMomoNetwork;
  momoNumber?: string;
  status?: PayrollStatus;
  paidOn?: string;
  paymentRef?: string;
}): PayrollRecord {
  const b = calcPay(args.pay, args.settings);
  return {
    id: args.id,
    teacherId: args.teacherId,
    month: args.month,
    basic: b.basic,
    housingAllowance: b.housingAllowance,
    transportAllowance: b.transportAllowance,
    otherAllowance: b.otherAllowance,
    allowance: roundMoney(b.gross - b.basic),
    ssnitEmployee: b.ssnitEmployee,
    paye: b.paye,
    loanDeduction: b.loanDeduction,
    otherDeduction: b.otherDeduction,
    deduction: b.totalDeductions,
    status: args.status ?? "Draft",
    paidOn: args.paidOn,
    payMethod: args.payMethod ?? "Bank Transfer",
    momoNetwork: args.momoNetwork,
    momoNumber: args.momoNumber,
    paymentRef: args.paymentRef,
    note: args.note ?? "",
  };
}

/**
 * Draft pay records for every worker (teaching and non-teaching) with an active
 * salary setup who has no record for the month yet. Existing records and staff
 * with no setup are skipped.
 */
export function buildMonthlyPayroll(
  db: DB,
  month: string,
  settings: PayrollSettings,
  makeId: () => string
): { entries: PayrollRecord[]; skipped: number; noSetup: number } {
  const entries: PayrollRecord[] = [];
  let skipped = 0;
  let noSetup = 0;
  for (const person of payrollPeople(db)) {
    if (db.payroll.some((p) => p.teacherId === person.id && p.month === month)) {
      skipped += 1;
      continue;
    }
    const profile = profileOf(db, person.id);
    if (!profile || profile.active === false || !(profile.basic > 0)) {
      noSetup += 1;
      continue;
    }
    const payMethod = profile.payMethod ?? "Bank Transfer";
    entries.push(
      recordFromPay({
        id: makeId(),
        teacherId: person.id,
        month,
        pay: {
          basic: profile.basic,
          housingAllowance: profile.housingAllowance,
          transportAllowance: profile.transportAllowance,
          otherAllowance: profile.otherAllowance,
        },
        settings,
        status: "Draft",
        payMethod,
        momoNetwork: payMethod === "Mobile Money" ? profile.momoNetwork ?? "MTN MoMo" : undefined,
        momoNumber: payMethod === "Mobile Money" ? profile.momoNumber ?? "" : undefined,
      })
    );
  }
  return { entries, skipped, noSetup };
}
