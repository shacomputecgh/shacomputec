import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { downloadCSV, money, newId, todayISO } from "../lib/store";
import {
  buildMonthlyPayroll,
  calcPay,
  defaultPayrollSettings,
  isDetailedPay,
  isValidMomoNumber,
  MOMO_NETWORKS,
  normalizeMomoNumber,
  payBreakdownOf,
  payrollMonthLabel,
  payrollPeople,
  payrollPerson,
  payrollSettingsFor,
  payrollTotals,
  roundMoney,
  shiftPayMonth,
  statusOf,
  thisPayMonth,
  PAY_METHODS,
} from "../lib/payroll";
import { finishPaystackOtp, sendPaystackMomo } from "../lib/payrollPay";
import { loadSchoolIntegrations } from "../lib/integrations";
import type {
  PayrollMomoNetwork,
  PayrollPayMethod,
  PayrollProfile,
  PayrollRecord,
  PayrollSettings,
  PayrollStatus,
  PayrollTaxBand,
} from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat } from "../components/ui";
import { printSheetsIn, saveFitPdf } from "../lib/pdf";

type Tab = "run" | "setup" | "tax";
type Tone = "green" | "navy" | "amber";

interface PayForm {
  teacherId: string;
  month: string;
  basic: string;
  housing: string;
  transport: string;
  other: string;
  loan: string;
  otherDeduction: string;
  note: string;
  payMethod: PayrollPayMethod;
  momoNetwork: PayrollMomoNetwork;
  momoNumber: string;
}

const emptyPayForm = (teacherId: string, month: string): PayForm => ({
  teacherId,
  month,
  basic: "",
  housing: "",
  transport: "",
  other: "",
  loan: "",
  otherDeduction: "",
  note: "",
  payMethod: "Bank Transfer",
  momoNetwork: "MTN MoMo",
  momoNumber: "",
});

/** Read a typed amount for the live preview. Bad text counts as zero. */
function typedAmount(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Read a typed amount for saving. Empty is zero. Bad text gives NaN. */
function parseAmount(value: string): number {
  const text = value.trim();
  if (!text) return 0;
  return Number(text);
}

const safeFile = (text: string) => text.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "") || "staff";
const statusTone = (status: PayrollStatus): Tone => (status === "Paid" ? "green" : status === "Approved" ? "navy" : "amber");

/** GRA monthly tax bands, with the last band carrying no limit. */
function bandsFromForm(bands: { upTo: string; rate: string }[]): PayrollTaxBand[] {
  return bands.map((band, index) => ({
    upTo: index === bands.length - 1 ? null : Number(band.upTo),
    rate: Number(band.rate),
  }));
}

export default function Payroll() {
  const { db, update } = useStore();
  const [tab, setTab] = useState<Tab>("run");
  const months = useMemo(() => [...new Set(db.payroll.map((p) => p.month))].sort().reverse(), [db.payroll]);
  const [month, setMonth] = useState(() => {
    const current = thisPayMonth();
    return months.includes(current) ? current : months[0] ?? current;
  });
  const [editOpen, setEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PayForm>(() => emptyPayForm("", thisPayMonth()));
  const [formError, setFormError] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [payslipId, setPayslipId] = useState<string | null>(null);
  const slipRef = useRef<HTMLDivElement | null>(null);

  // Mark as paid / Mobile Money payout dialog.
  const [payingId, setPayingId] = useState<string | null>(null);
  const [payForm, setPayForm] = useState({
    method: "Bank Transfer" as PayrollPayMethod,
    momoNetwork: "MTN MoMo" as PayrollMomoNetwork,
    momoNumber: "",
    paidOn: todayISO(),
    reference: "",
    otp: "",
  });
  const [payError, setPayError] = useState("");
  const [payInfo, setPayInfo] = useState("");
  const [payBusy, setPayBusy] = useState(false);
  const [paySecret, setPaySecret] = useState("");
  const [pendingTransfer, setPendingTransfer] = useState<{ transferCode: string; reference: string } | null>(null);

  const peopleSorted = useMemo(() => payrollPeople(db).sort((a, b) => a.name.localeCompare(b.name)), [db]);
  const settings = useMemo(() => payrollSettingsFor(db, month), [db, month]);
  const rows = useMemo(() => {
    const name = (id: string) => payrollPerson(db, id).name;
    return db.payroll
      .filter((p) => p.month === month)
      .sort((a, b) => name(a.teacherId).localeCompare(name(b.teacherId)));
  }, [db, month]);
  const totals = useMemo(() => payrollTotals(rows, settings), [rows, settings]);
  const history = useMemo(() => {
    const byMonth = new Map<string, PayrollRecord[]>();
    for (const p of db.payroll) {
      const list = byMonth.get(p.month) ?? [];
      list.push(p);
      byMonth.set(p.month, list);
    }
    return [...byMonth.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([m, list]) => {
        const monthSettings = payrollSettingsFor(db, m);
        return {
          month: m,
          count: list.length,
          totals: payrollTotals(list, monthSettings),
          open: list.filter((r) => statusOf(r) !== "Paid").length,
        };
      });
  }, [db]);

  const payslip = rows.find((r) => r.id === payslipId) ?? null;
  const payingRecord = payingId ? db.payroll.find((p) => p.id === payingId) ?? null : null;
  useEffect(() => {
    if (payslipId) slipRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [payslipId]);

  const draftCount = rows.filter((r) => statusOf(r) === "Draft").length;
  const approvedCount = rows.filter((r) => statusOf(r) === "Approved").length;
  const paidCount = rows.filter((r) => statusOf(r) === "Paid").length;

  function teacherName(id: string): string {
    return payrollPerson(db, id).name;
  }
  function positionOf(id: string): string {
    return payrollPerson(db, id).position;
  }
  function phoneOf(id: string): string {
    return payrollPerson(db, id).phone;
  }
  function profileFor(id: string): PayrollProfile | undefined {
    return (db.payrollProfiles ?? []).find((p) => p.teacherId === id);
  }
  /** Payment method saved on a record, or from salary setup for older records. */
  function methodOf(record: PayrollRecord): PayrollPayMethod {
    return record.payMethod ?? profileFor(record.teacherId)?.payMethod ?? "Bank Transfer";
  }
  function momoOf(record: PayrollRecord): { network: PayrollMomoNetwork; number: string } {
    const profile = profileFor(record.teacherId);
    return {
      network: record.momoNetwork ?? profile?.momoNetwork ?? "MTN MoMo",
      number: record.momoNumber ?? profile?.momoNumber ?? "",
    };
  }

  function changeMonth(next: string) {
    setMonth(next);
    setPayslipId(null);
    setPayingId(null);
  }

  // Fields for a new record, filled from the staff member's salary setup.
  function profileForm(teacherId: string, payMonth: string): PayForm {
    const p = profileFor(teacherId);
    return {
      ...emptyPayForm(teacherId, payMonth),
      basic: p && p.basic > 0 ? String(p.basic) : "",
      housing: p && p.housingAllowance > 0 ? String(p.housingAllowance) : "",
      transport: p && p.transportAllowance > 0 ? String(p.transportAllowance) : "",
      other: p && p.otherAllowance > 0 ? String(p.otherAllowance) : "",
      payMethod: p?.payMethod ?? "Bank Transfer",
      momoNetwork: p?.momoNetwork ?? "MTN MoMo",
      momoNumber: p?.momoNumber ?? "",
    };
  }

  // Fields for an existing record. Older records show their allowance and deduction totals.
  function recordForm(record: PayrollRecord): PayForm {
    const b = payBreakdownOf(record, payrollSettingsFor(db, record.month));
    const profile = profileFor(record.teacherId);
    return {
      teacherId: record.teacherId,
      month: record.month,
      basic: String(record.basic),
      housing: b.housingAllowance ? String(b.housingAllowance) : "",
      transport: b.transportAllowance ? String(b.transportAllowance) : "",
      other: b.otherAllowance ? String(b.otherAllowance) : "",
      loan: b.loanDeduction ? String(b.loanDeduction) : "",
      otherDeduction: b.otherDeduction ? String(b.otherDeduction) : "",
      note: record.note ?? "",
      payMethod: record.payMethod ?? profile?.payMethod ?? "Bank Transfer",
      momoNetwork: record.momoNetwork ?? profile?.momoNetwork ?? "MTN MoMo",
      momoNumber: record.momoNumber ?? profile?.momoNumber ?? "",
    };
  }

  function chooseTeacher(id: string) {
    setForm((f) => {
      const p = profileFor(id);
      return {
        ...f,
        teacherId: id,
        basic: p && p.basic > 0 ? String(p.basic) : "",
        housing: p && p.housingAllowance > 0 ? String(p.housingAllowance) : "",
        transport: p && p.transportAllowance > 0 ? String(p.transportAllowance) : "",
        other: p && p.otherAllowance > 0 ? String(p.otherAllowance) : "",
        payMethod: p?.payMethod ?? "Bank Transfer",
        momoNetwork: p?.momoNetwork ?? "MTN MoMo",
        momoNumber: p?.momoNumber ?? "",
      };
    });
  }

  function openAdd() {
    const person =
      peopleSorted.find((p) => !db.payroll.some((row) => row.teacherId === p.id && row.month === month)) ?? peopleSorted[0];
    setEditingId(null);
    setForm(person ? profileForm(person.id, month) : emptyPayForm("", month));
    setFormError("");
    setEditOpen(true);
  }

  function openEdit(record: PayrollRecord) {
    setEditingId(record.id);
    setForm(recordForm(record));
    setFormError("");
    setEditOpen(true);
  }

  function closeForm() {
    setEditOpen(false);
    setEditingId(null);
    setFormError("");
  }

  function saveRecord() {
    const inputs = {
      basic: parseAmount(form.basic),
      housing: parseAmount(form.housing),
      transport: parseAmount(form.transport),
      other: parseAmount(form.other),
      loan: parseAmount(form.loan),
      otherDeduction: parseAmount(form.otherDeduction),
    };
    if (Object.values(inputs).some((n) => !Number.isFinite(n) || n < 0)) {
      setFormError("Enter the salary and allowances as numbers zero or above.");
      return;
    }
    if (inputs.basic <= 0) {
      setFormError("Enter the basic salary above zero.");
      return;
    }
    if (!form.teacherId) {
      setFormError("Choose a staff member.");
      return;
    }
    const payMonth = form.month || thisPayMonth();
    if (!/^\d{4}-\d{2}$/.test(payMonth)) {
      setFormError("Choose the pay month.");
      return;
    }
    const duplicate = db.payroll.find(
      (p) => p.teacherId === form.teacherId && p.month === payMonth && p.id !== editingId
    );
    if (duplicate) {
      setFormError(
        `${teacherName(form.teacherId)} already has a pay record for ${payrollMonthLabel(payMonth)}. Open that record to change it.`
      );
      return;
    }
    const paySettings = payrollSettingsFor(db, payMonth);
    const b = calcPay(
      {
        basic: inputs.basic,
        housingAllowance: inputs.housing,
        transportAllowance: inputs.transport,
        otherAllowance: inputs.other,
        loanDeduction: inputs.loan,
        otherDeduction: inputs.otherDeduction,
      },
      paySettings
    );
    if (b.totalDeductions > b.gross) {
      setFormError(
        `Total deductions (${money(b.totalDeductions)}) are more than gross pay (${money(b.gross)}). Lower the deductions.`
      );
      return;
    }
    const useMomo = form.payMethod === "Mobile Money";
    let momoNumber = "";
    if (useMomo) {
      momoNumber = normalizeMomoNumber(form.momoNumber);
      if (!isValidMomoNumber(form.momoNumber)) {
        setFormError("Enter a valid 10-digit Mobile Money number, for example 0244000000.");
        return;
      }
    }
    const old = editingId ? db.payroll.find((p) => p.id === editingId) : undefined;
    const entry: PayrollRecord = {
      id: editingId ?? newId("py"),
      teacherId: form.teacherId,
      month: payMonth,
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
      status: old ? statusOf(old) : "Draft",
      paidOn: old?.paidOn,
      payMethod: form.payMethod,
      momoNetwork: useMomo ? form.momoNetwork : undefined,
      momoNumber: useMomo ? momoNumber : undefined,
      paymentRef: old?.paymentRef,
      note: form.note.trim(),
    };
    update((current) => ({
      ...current,
      payroll: old ? current.payroll.map((p) => (p.id === entry.id ? entry : p)) : [...current.payroll, entry],
    }));
    changeMonth(payMonth);
    closeForm();
    setMsg({
      ok: true,
      text: `${old ? "Saved" : "Added"} the pay record for ${teacherName(entry.teacherId)} (${payrollMonthLabel(payMonth)}).`,
    });
  }

  function removeRecord(record: PayrollRecord) {
    if (!window.confirm(`Remove the pay record for ${teacherName(record.teacherId)} for ${payrollMonthLabel(record.month)}?`)) return;
    update((current) => ({ ...current, payroll: current.payroll.filter((p) => p.id !== record.id) }));
    if (payslipId === record.id) setPayslipId(null);
    closeForm();
    setMsg({ ok: true, text: "Pay record removed." });
  }

  function setRecordStatus(record: PayrollRecord, status: "Draft" | "Approved") {
    update((current) => ({
      ...current,
      payroll: current.payroll.map((p) =>
        p.id === record.id ? { ...p, status, paidOn: undefined, paymentRef: undefined } : p
      ),
    }));
    setMsg({
      ok: true,
      text:
        status === "Approved"
          ? `${teacherName(record.teacherId)} is ready for payment.`
          : `${teacherName(record.teacherId)} reopened as a draft.`,
    });
  }

  function approveAllDrafts() {
    const ids = new Set(rows.filter((r) => statusOf(r) === "Draft").map((r) => r.id));
    if (!ids.size) return;
    update((current) => ({
      ...current,
      payroll: current.payroll.map((p) => (ids.has(p.id) ? { ...p, status: "Approved" } : p)),
    }));
    setMsg({ ok: true, text: `${ids.size} draft ${ids.size === 1 ? "record" : "records"} approved for ${payrollMonthLabel(month)}.` });
  }

  function markApprovedPaid() {
    const ids = new Set(rows.filter((r) => statusOf(r) === "Approved").map((r) => r.id));
    if (!ids.size) return;
    const day = todayISO();
    update((current) => ({
      ...current,
      payroll: current.payroll.map((p) => (ids.has(p.id) ? { ...p, status: "Paid", paidOn: p.paidOn ?? day } : p)),
    }));
    setMsg({ ok: true, text: `${ids.size} approved ${ids.size === 1 ? "record" : "records"} marked as paid.` });
  }

  function openPay(record: PayrollRecord) {
    const momo = momoOf(record);
    setPayForm({
      method: methodOf(record),
      momoNetwork: momo.network,
      momoNumber: momo.number,
      paidOn: todayISO(),
      reference: "",
      otp: "",
    });
    setPayError("");
    setPayInfo("");
    setPayBusy(false);
    setPendingTransfer(null);
    setPaySecret(loadSchoolIntegrations().paystackSecretKey.trim());
    setPayingId(record.id);
  }

  function closePay() {
    if (payBusy) return;
    setPayingId(null);
    setPayError("");
    setPayInfo("");
    setPendingTransfer(null);
  }

  function savePaid(
    record: PayrollRecord,
    details: { method: PayrollPayMethod; momoNetwork?: PayrollMomoNetwork; momoNumber?: string; paidOn: string; reference: string }
  ) {
    const isMomo = details.method === "Mobile Money";
    update((current) => ({
      ...current,
      payroll: current.payroll.map((p) =>
        p.id === record.id
          ? {
              ...p,
              status: "Paid" as PayrollStatus,
              paidOn: details.paidOn,
              payMethod: details.method,
              momoNetwork: isMomo ? details.momoNetwork : undefined,
              momoNumber: isMomo ? details.momoNumber : undefined,
              paymentRef: details.reference.trim() || undefined,
            }
          : p
      ),
    }));
  }

  function confirmPaid() {
    const record = payingRecord;
    if (!record) return;
    const paidOn = payForm.paidOn || todayISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) {
      setPayError("Choose the payment date.");
      return;
    }
    const isMomo = payForm.method === "Mobile Money";
    let momoNumber = "";
    if (isMomo) {
      momoNumber = normalizeMomoNumber(payForm.momoNumber);
      if (!isValidMomoNumber(payForm.momoNumber)) {
        setPayError("Enter a valid 10-digit Mobile Money number, for example 0244000000.");
        return;
      }
      if (!payForm.reference.trim()) {
        setPayError("Enter the Mobile Money transaction ID from the payment message.");
        return;
      }
    }
    savePaid(record, {
      method: payForm.method,
      momoNetwork: isMomo ? payForm.momoNetwork : undefined,
      momoNumber: isMomo ? momoNumber : undefined,
      paidOn,
      reference: payForm.reference,
    });
    const ref = payForm.reference.trim();
    setPayingId(null);
    setPayError("");
    setPayInfo("");
    setMsg({
      ok: true,
      text: isMomo
        ? `${teacherName(record.teacherId)} marked as paid by ${payForm.momoNetwork} (${momoNumber}). Transaction ID ${ref}.`
        : `${teacherName(record.teacherId)} marked as paid${ref ? ` (ref ${ref})` : ""}.`,
    });
  }

  function paystackReference(record: PayrollRecord): string {
    return `SAL-${record.month.replace("-", "")}-${record.teacherId}-${Date.now().toString(36)}`;
  }

  async function payViaPaystack() {
    const record = payingRecord;
    if (!record || payBusy || payForm.method !== "Mobile Money") return;
    const momoNumber = normalizeMomoNumber(payForm.momoNumber);
    if (!isValidMomoNumber(payForm.momoNumber)) {
      setPayError("Enter a valid 10-digit Mobile Money number, for example 0244000000.");
      return;
    }
    if (!paySecret) {
      setPayError("Add your school Paystack secret key in Settings to send Mobile Money payments.");
      return;
    }
    const b = payBreakdownOf(record, payrollSettingsFor(db, record.month));
    if (!(b.net > 0)) {
      setPayError("The net pay must be above zero to send money.");
      return;
    }
    if (!window.confirm(`Send ${money(b.net)} to ${teacherName(record.teacherId)} on ${payForm.momoNetwork} ${momoNumber} through Paystack?`)) return;
    setPayBusy(true);
    setPayError("");
    setPayInfo("");
    const reference = paystackReference(record);
    try {
      const result = await sendPaystackMomo({
        secretKey: paySecret,
        name: teacherName(record.teacherId),
        network: payForm.momoNetwork,
        number: momoNumber,
        amountGhs: b.net,
        reference,
        reason: `Salary ${payrollMonthLabel(record.month)} ${record.teacherId}`,
      });
      if (result.status === "otp") {
        setPendingTransfer({ transferCode: result.transferCode, reference: result.reference || reference });
        setPayInfo(result.message);
        return;
      }
      savePaid(record, {
        method: "Mobile Money",
        momoNetwork: payForm.momoNetwork,
        momoNumber,
        paidOn: payForm.paidOn || todayISO(),
        reference: result.reference || reference,
      });
      setPayingId(null);
      setPendingTransfer(null);
      setMsg({
        ok: true,
        text: `${teacherName(record.teacherId)} paid ${money(b.net)} by ${payForm.momoNetwork} through Paystack. ${
          result.status === "pending" ? "Transfer is pending. " : ""
        }Reference ${result.reference || reference}.`,
      });
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "Paystack could not send the payment.");
    } finally {
      setPayBusy(false);
    }
  }

  async function submitPaystackOtp() {
    const record = payingRecord;
    if (!record || payBusy || !pendingTransfer) return;
    const otp = payForm.otp.trim();
    if (!otp) {
      setPayError("Enter the one-time code (OTP) from Paystack.");
      return;
    }
    const b = payBreakdownOf(record, payrollSettingsFor(db, record.month));
    const momoNumber = normalizeMomoNumber(payForm.momoNumber);
    const reference = pendingTransfer.reference || paystackReference(record);
    setPayBusy(true);
    setPayError("");
    try {
      const result = await finishPaystackOtp({ secretKey: paySecret, transferCode: pendingTransfer.transferCode, otp });
      savePaid(record, {
        method: "Mobile Money",
        momoNetwork: payForm.momoNetwork,
        momoNumber,
        paidOn: payForm.paidOn || todayISO(),
        reference: result.reference || reference,
      });
      setPayingId(null);
      setPendingTransfer(null);
      setPayInfo("");
      setMsg({
        ok: true,
        text: `${teacherName(record.teacherId)} paid ${money(b.net)} by ${payForm.momoNetwork} through Paystack. Reference ${result.reference || reference}.`,
      });
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "Paystack could not finish the payment.");
    } finally {
      setPayBusy(false);
    }
  }

  function generateDrafts() {
    const { entries, skipped, noSetup } = buildMonthlyPayroll(db, month, payrollSettingsFor(db, month), () => newId("py"));
    if (!entries.length) {
      setMsg({
        ok: false,
        text: skipped
          ? `Every staff member already has a pay record for ${payrollMonthLabel(month)}.`
          : "No staff has a salary setup yet. Open Salary setup and set each salary first.",
      });
      return;
    }
    update((current) => ({ ...current, payroll: [...current.payroll, ...entries] }));
    setMsg({
      ok: true,
      text: `Added ${entries.length} draft pay ${entries.length === 1 ? "record" : "records"} for ${payrollMonthLabel(month)}.${
        skipped ? ` ${skipped} already had a record.` : ""
      }${noSetup ? ` ${noSetup} staff without a salary setup ${noSetup === 1 ? "was" : "were"} skipped.` : ""}`,
    });
  }

  function exportCsv() {
    if (!rows.length) return;
    downloadCSV(
      `Payroll-${month}.csv`,
      [
        "Month", "Staff", "Position", "Basic", "Housing allowance", "Transport allowance", "Other allowance",
        "Gross pay", "SSNIT employee", "PAYE", "Loan deduction", "Other deduction", "Total deductions",
        "Net pay", "Employer SSNIT", "Status", "Paid on", "Pay method", "Mobile Money network", "Mobile Money number",
        "Payment reference", "Note",
      ],
      rows.map((r) => {
        const b = payBreakdownOf(r, settings);
        const method = methodOf(r);
        const momo = momoOf(r);
        return [
          payrollMonthLabel(r.month), teacherName(r.teacherId), positionOf(r.teacherId), b.basic,
          b.housingAllowance, b.transportAllowance, b.otherAllowance, b.gross, b.ssnitEmployee, b.paye,
          b.loanDeduction, b.otherDeduction, b.totalDeductions, b.net, b.ssnitEmployer, statusOf(r),
          r.paidOn ?? "", method,
          method === "Mobile Money" ? momo.network : "", method === "Mobile Money" ? momo.number : "",
          r.paymentRef ?? "", r.note ?? "",
        ];
      })
    );
    setMsg({ ok: true, text: `Payroll for ${payrollMonthLabel(month)} saved as a CSV file.` });
  }

  function exportMomoList() {
    const list = rows
      .filter((r) => statusOf(r) === "Approved" && methodOf(r) === "Mobile Money")
      .map((r) => ({ row: r, momo: momoOf(r), net: payBreakdownOf(r, settings).net }))
      .filter((item) => item.net > 0);
    if (!list.length) {
      setMsg({
        ok: false,
        text: `No approved Mobile Money payments for ${payrollMonthLabel(month)}. Set the pay method to Mobile Money in Salary setup, generate drafts and approve them first.`,
      });
      return;
    }
    const total = roundMoney(list.reduce((sum, item) => sum + item.net, 0));
    downloadCSV(
      `MobileMoney-${month}.csv`,
      ["Month", "Staff", "Position", "MoMo network", "MoMo number", "Amount", "Payment reference", "Phone"],
      list.map(({ row, momo, net }) => [
        payrollMonthLabel(row.month), teacherName(row.teacherId), positionOf(row.teacherId), momo.network,
        momo.number, net, `SAL-${row.month.replace("-", "")}-${row.teacherId}`, phoneOf(row.teacherId),
      ])
    );
    setMsg({
      ok: true,
      text: `Mobile Money list for ${payrollMonthLabel(month)} saved as a CSV file: ${list.length} ${
        list.length === 1 ? "worker" : "workers"
      }, total ${money(total)}.`,
    });
  }

  function downloadPayslip(record: PayrollRecord) {
    void saveFitPdf("payslip-sheet", `Payslip-${safeFile(teacherName(record.teacherId))}-${record.month}.pdf`);
  }

  const formSettings = payrollSettingsFor(db, form.month || month);
  const preview = calcPay(
    {
      basic: typedAmount(form.basic),
      housingAllowance: typedAmount(form.housing),
      transportAllowance: typedAmount(form.transport),
      otherAllowance: typedAmount(form.other),
      loanDeduction: typedAmount(form.loan),
      otherDeduction: typedAmount(form.otherDeduction),
    },
    formSettings
  );

  const headActions =
    tab === "run" ? (
      <>
        <button className="btn" onClick={generateDrafts} title="Create draft pay records for every staff member with a salary setup.">
          Generate drafts
        </button>
        <button className="btn" onClick={exportCsv} disabled={!rows.length}>
          Export CSV
        </button>
        <button
          className="btn"
          onClick={exportMomoList}
          disabled={!rows.length}
          title="Download a Mobile Money payment list for approved workers who are paid by Mobile Money."
        >
          MoMo list
        </button>
        <button
          className="btn btn-primary"
          onClick={() => {
            setMsg(null);
            openAdd();
          }}
        >
          Add pay record
        </button>
      </>
    ) : undefined;

  return (
    <>
      <PageHead
        title="Staff Payroll"
        subtitle="Monthly salaries, allowances, SSNIT, PAYE, payslips and payment records for all staff."
        actions={headActions}
      />

      <div className="tabs no-print" role="tablist" aria-label="Payroll sections">
        {(
          [
            ["run", "Payroll run"],
            ["setup", "Salary setup"],
            ["tax", "PAYE & SSNIT settings"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`tab${tab === id ? " active" : ""}`}
            onClick={() => {
              setTab(id);
              setMsg(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "run" ? (
        <>
          {msg ? <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`}>{msg.text}</div> : null}

          <Card style={{ marginBottom: 16 }}>
            <div className="card-body" style={{ paddingBottom: 4 }}>
              <div className="filter-row">
                <div className="field">
                  <label>Pay month</label>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button className="btn btn-sm" onClick={() => changeMonth(shiftPayMonth(month, -1))} aria-label="Previous month">
                      ‹
                    </button>
                    <input
                      type="month"
                      aria-label="Payroll month"
                      value={month}
                      onChange={(e) => {
                        if (e.target.value) changeMonth(e.target.value);
                      }}
                      style={{ minWidth: 160 }}
                    />
                    <button className="btn btn-sm" onClick={() => changeMonth(shiftPayMonth(month, 1))} aria-label="Next month">
                      ›
                    </button>
                  </div>
                </div>
                <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">
                  {rows.length} staff · {paidCount} paid · {approvedCount} approved · {draftCount} draft
                </div>
              </div>
            </div>
          </Card>

          <div className="grid-stats grid" style={{ marginBottom: 16 }}>
            <Stat label="On payroll" value={rows.length} foot={<span>{payrollMonthLabel(month)}</span>} />
            <Stat label="Gross pay" value={money(totals.gross)} foot={<span>Basic and allowances</span>} />
            <Stat
              label="Deductions"
              value={money(totals.totalDeductions)}
              foot={<span>SSNIT {money(totals.ssnitEmployee)} · PAYE {money(totals.paye)}</span>}
            />
            <Stat
              label="Net pay"
              value={money(totals.net)}
              foot={<span>Cost to school {money(totals.totalCost)}</span>}
            />
          </div>

          {payslip ? (
            <div id="payslip-preview" ref={slipRef} style={{ marginBottom: 16 }}>
              <Card>
                <div className="card-body" style={{ paddingBottom: 10 }}>
                  <div className="actions no-print" style={{ marginBottom: 10 }}>
                    <button className="btn btn-primary" onClick={() => printSheetsIn("payslip-preview", ".payslip-sheet")}>
                      Print payslip
                    </button>
                    <button className="btn" onClick={() => downloadPayslip(payslip)}>
                      Download PDF
                    </button>
                    <button className="btn" onClick={() => setPayslipId(null)}>
                      Close payslip
                    </button>
                  </div>
                  <PayslipSheet record={payslip} settings={settings} />
                </div>
              </Card>
            </div>
          ) : null}

          <Card>
            <CardHead
              title={`${payrollMonthLabel(month)} payroll`}
              action={
                <div className="actions no-print">
                  {draftCount > 0 ? (
                    <button className="btn btn-sm" onClick={approveAllDrafts}>
                      Approve all drafts ({draftCount})
                    </button>
                  ) : null}
                  {approvedCount > 0 ? (
                    <button className="btn btn-sm" onClick={markApprovedPaid}>
                      Mark approved as paid ({approvedCount})
                    </button>
                  ) : null}
                </div>
              }
            />
            {rows.length === 0 ? (
              <Empty
                text={`No pay records for ${payrollMonthLabel(month)}. Click Generate drafts to make records for all staff with a salary setup, or add one record.`}
              />
            ) : (
              <div className="table-wrap">
                <table className="payroll-table">
                  <thead>
                    <tr>
                      <th>Staff</th>
                      <th className="num">Basic</th>
                      <th className="num">Allowances</th>
                      <th className="num">Gross</th>
                      <th className="num">SSNIT</th>
                      <th className="num">PAYE</th>
                      <th className="num">Other ded.</th>
                      <th className="num">Net pay</th>
                      <th>Status</th>
                      <th className="pay-actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const b = payBreakdownOf(r, settings);
                      const st = statusOf(r);
                      return (
                        <tr key={r.id}>
                          <td>
                            {teacherName(r.teacherId)}
                            <small style={{ display: "block", color: "var(--ink-soft)" }}>
                              {positionOf(r.teacherId)}
                              {methodOf(r) === "Mobile Money" ? " · Mobile Money" : ""}
                              {r.paidOn ? ` · paid ${r.paidOn}` : ""}
                              {r.note ? ` · ${r.note}` : ""}
                            </small>
                          </td>
                          <td className="num">{money(b.basic)}</td>
                          <td className="num">{money(b.housingAllowance + b.transportAllowance + b.otherAllowance)}</td>
                          <td className="num">{money(b.gross)}</td>
                          <td className="num">{money(b.ssnitEmployee)}</td>
                          <td className="num">{money(b.paye)}</td>
                          <td className="num">{money(b.loanDeduction + b.otherDeduction)}</td>
                          <td className="num">
                            <strong>{money(b.net)}</strong>
                          </td>
                          <td>
                            <Badge tone={statusTone(st)}>{st}</Badge>
                          </td>
                          <td className="num pay-actions">
                            <span style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                              <button
                                className="btn btn-sm"
                                onClick={() => {
                                  setPayslipId(r.id);
                                }}
                              >
                                Payslip
                              </button>
                              {st === "Draft" ? (
                                <button className="btn btn-sm" onClick={() => setRecordStatus(r, "Approved")}>
                                  Approve
                                </button>
                              ) : null}
                              {st === "Approved" ? (
                                <button className="btn btn-sm btn-primary" onClick={() => openPay(r)}>
                                  Mark paid
                                </button>
                              ) : null}
                              {st === "Paid" ? (
                                <button
                                  className="btn btn-sm"
                                  title="Reopen this record so it can be edited or removed."
                                  onClick={() => setRecordStatus(r, "Approved")}
                                >
                                  Reopen
                                </button>
                              ) : null}
                              {st !== "Paid" ? (
                                <button className="btn btn-sm" onClick={() => openEdit(r)}>
                                  Edit
                                </button>
                              ) : null}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="pay-total-row">
                      <th>Totals ({rows.length} staff)</th>
                      <th className="num">{money(totals.basic)}</th>
                      <th className="num">{money(totals.allowances)}</th>
                      <th className="num">{money(totals.gross)}</th>
                      <th className="num">{money(totals.ssnitEmployee)}</th>
                      <th className="num">{money(totals.paye)}</th>
                      <th className="num">{money(totals.otherDeductions)}</th>
                      <th className="num">{money(totals.net)}</th>
                      <th colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>

          <Card style={{ marginTop: 16 }}>
            <CardHead title="Payroll history" />
            {history.length === 0 ? (
              <Empty text="No payroll has been recorded yet." />
            ) : (
              <div className="table-wrap">
                <table className="payroll-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="num">Staff</th>
                      <th className="num">Gross pay</th>
                      <th className="num">Deductions</th>
                      <th className="num">Net pay</th>
                      <th className="num">Cost to school</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row) => (
                      <tr key={row.month}>
                        <td>{payrollMonthLabel(row.month)}</td>
                        <td className="num">{row.count}</td>
                        <td className="num">{money(row.totals.gross)}</td>
                        <td className="num">{money(row.totals.totalDeductions)}</td>
                        <td className="num">{money(row.totals.net)}</td>
                        <td className="num">{money(row.totals.totalCost)}</td>
                        <td>
                          {row.open ? <Badge tone="amber">{row.open} open</Badge> : <Badge tone="green">All paid</Badge>}
                        </td>
                        <td className="num">
                          <button
                            className="btn btn-sm"
                            disabled={row.month === month}
                            onClick={() => {
                              changeMonth(row.month);
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {editOpen ? (
            <Modal
              title={editingId ? "Edit pay record" : "Add pay record"}
              error={formError}
              onClose={closeForm}
              footer={
                <>
                  {editingId ? (
                    <button
                      className="btn btn-danger"
                      style={{ marginRight: "auto" }}
                      onClick={() => {
                        const old = db.payroll.find((p) => p.id === editingId);
                        if (old) removeRecord(old);
                      }}
                    >
                      Remove
                    </button>
                  ) : null}
                  <button className="btn" onClick={closeForm}>
                    Cancel
                  </button>
                  <button className="btn btn-primary" onClick={saveRecord}>
                    Save
                  </button>
                </>
              }
            >
              <div className="form-row">
                <Field label="Staff">
                  {editingId ? (
                    <input value={teacherName(form.teacherId)} disabled />
                  ) : (
                    <select value={form.teacherId} onChange={(e) => chooseTeacher(e.target.value)}>
                      {peopleSorted.some((p) => !p.isWorker) ? (
                        <optgroup label="Teaching staff">
                          {peopleSorted
                            .filter((p) => !p.isWorker)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </optgroup>
                      ) : null}
                      {peopleSorted.some((p) => p.isWorker) ? (
                        <optgroup label="Other workers">
                          {peopleSorted
                            .filter((p) => p.isWorker)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — {p.position}
                              </option>
                            ))}
                        </optgroup>
                      ) : null}
                    </select>
                  )}
                </Field>
                <Field label="Pay month">
                  <input
                    type="month"
                    value={form.month}
                    disabled={Boolean(editingId)}
                    onChange={(e) => setForm({ ...form, month: e.target.value || month })}
                  />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Basic salary (GH₵)">
                  <input type="number" min={0} step="0.01" value={form.basic} onChange={(e) => setForm({ ...form, basic: e.target.value })} />
                </Field>
                <Field label="Housing allowance">
                  <input type="number" min={0} step="0.01" value={form.housing} onChange={(e) => setForm({ ...form, housing: e.target.value })} />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Transport allowance">
                  <input type="number" min={0} step="0.01" value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value })} />
                </Field>
                <Field label="Other allowance">
                  <input type="number" min={0} step="0.01" value={form.other} onChange={(e) => setForm({ ...form, other: e.target.value })} />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Loan repayment">
                  <input type="number" min={0} step="0.01" value={form.loan} onChange={(e) => setForm({ ...form, loan: e.target.value })} />
                </Field>
                <Field label="Other deduction">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.otherDeduction}
                    onChange={(e) => setForm({ ...form, otherDeduction: e.target.value })}
                  />
                </Field>
              </div>
              <div className="form-row">
                <Field label="Payment method">
                  <select value={form.payMethod} onChange={(e) => setForm({ ...form, payMethod: e.target.value as PayrollPayMethod })}>
                    {PAY_METHODS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Note">
                  <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Extra classes, arrears…" />
                </Field>
              </div>
              {form.payMethod === "Mobile Money" ? (
                <div className="form-row">
                  <Field label="Mobile Money network">
                    <select
                      value={form.momoNetwork}
                      onChange={(e) => setForm({ ...form, momoNetwork: e.target.value as PayrollMomoNetwork })}
                    >
                      {MOMO_NETWORKS.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Mobile Money number">
                    <input
                      value={form.momoNumber}
                      onChange={(e) => setForm({ ...form, momoNumber: e.target.value })}
                      placeholder="0244000000"
                      inputMode="tel"
                    />
                  </Field>
                </div>
              ) : null}
              <div className="pay-preview">
                <div>
                  <span>Gross pay</span>
                  <strong>{money(preview.gross)}</strong>
                </div>
                <div>
                  <span>SSNIT ({formSettings.ssnitEmployeeRate}%)</span>
                  <strong>{money(preview.ssnitEmployee)}</strong>
                </div>
                <div>
                  <span>PAYE</span>
                  <strong>{money(preview.paye)}</strong>
                </div>
                <div>
                  <span>Total deductions</span>
                  <strong>{money(preview.totalDeductions)}</strong>
                </div>
                <div>
                  <span>Net pay</span>
                  <strong>{money(preview.net)}</strong>
                </div>
                <div>
                  <span>Employer SSNIT</span>
                  <strong>{money(preview.ssnitEmployer)}</strong>
                </div>
              </div>
            </Modal>
          ) : null}

          {payingRecord ? (
            <Modal
              title={`Mark as paid — ${teacherName(payingRecord.teacherId)}`}
              error={payError}
              onClose={closePay}
              footer={
                <>
                  <button className="btn" onClick={closePay} disabled={payBusy}>
                    Cancel
                  </button>
                  {payForm.method === "Mobile Money" && paySecret && !pendingTransfer ? (
                    <button className="btn btn-primary" onClick={() => void payViaPaystack()} disabled={payBusy}>
                      {payBusy
                        ? "Sending…"
                        : `Pay ${money(payBreakdownOf(payingRecord, payrollSettingsFor(db, payingRecord.month)).net)} with Paystack`}
                    </button>
                  ) : null}
                  {pendingTransfer ? (
                    <button className="btn btn-primary" onClick={() => void submitPaystackOtp()} disabled={payBusy}>
                      {payBusy ? "Checking…" : "Submit code and finish"}
                    </button>
                  ) : (
                    <button
                      className={`btn${payForm.method === "Mobile Money" && paySecret ? "" : " btn-primary"}`}
                      onClick={confirmPaid}
                      disabled={payBusy}
                    >
                      Mark as paid
                    </button>
                  )}
                </>
              }
            >
              <div className="pay-preview" style={{ marginBottom: 12 }}>
                <div>
                  <span>Staff</span>
                  <strong>{teacherName(payingRecord.teacherId)}</strong>
                </div>
                <div>
                  <span>Net pay</span>
                  <strong>{money(payBreakdownOf(payingRecord, payrollSettingsFor(db, payingRecord.month)).net)}</strong>
                </div>
                <div>
                  <span>Position</span>
                  <strong>{positionOf(payingRecord.teacherId)}</strong>
                </div>
                <div>
                  <span>Pay month</span>
                  <strong>{payrollMonthLabel(payingRecord.month)}</strong>
                </div>
              </div>
              {payInfo ? <div className="alert alert-info">{payInfo}</div> : null}
              <div className="form-row">
                <Field label="Payment method">
                  <select
                    value={payForm.method}
                    onChange={(e) => setPayForm({ ...payForm, method: e.target.value as PayrollPayMethod })}
                    disabled={Boolean(pendingTransfer)}
                  >
                    {PAY_METHODS.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Payment date">
                  <input
                    type="date"
                    value={payForm.paidOn}
                    onChange={(e) => setPayForm({ ...payForm, paidOn: e.target.value })}
                  />
                </Field>
              </div>
              {payForm.method === "Mobile Money" ? (
                <div className="form-row">
                  <Field label="Mobile Money network">
                    <select
                      value={payForm.momoNetwork}
                      onChange={(e) => setPayForm({ ...payForm, momoNetwork: e.target.value as PayrollMomoNetwork })}
                      disabled={Boolean(pendingTransfer)}
                    >
                      {MOMO_NETWORKS.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Mobile Money number">
                    <input
                      value={payForm.momoNumber}
                      onChange={(e) => setPayForm({ ...payForm, momoNumber: e.target.value })}
                      placeholder="0244000000"
                      inputMode="tel"
                      disabled={Boolean(pendingTransfer)}
                    />
                  </Field>
                </div>
              ) : null}
              {pendingTransfer ? (
                <Field
                  label="Paystack one-time code (OTP)"
                  hint="Paystack sends this code to the phone or email on the Paystack account."
                >
                  <input
                    value={payForm.otp}
                    onChange={(e) => setPayForm({ ...payForm, otp: e.target.value })}
                    placeholder="Enter OTP"
                    inputMode="numeric"
                  />
                </Field>
              ) : (
                <Field
                  label={
                    payForm.method === "Mobile Money"
                      ? "Mobile Money transaction ID"
                      : payForm.method === "Bank Transfer"
                        ? "Bank transfer reference (optional)"
                        : payForm.method === "Cheque"
                          ? "Cheque number (optional)"
                          : "Receipt number (optional)"
                  }
                  hint={
                    payForm.method === "Mobile Money"
                      ? "Copy the transaction ID from the Mobile Money payment message. Required when you mark the payment by hand."
                      : "Keep a reference for your records. You can leave it empty."
                  }
                >
                  <input
                    value={payForm.reference}
                    onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })}
                    placeholder={payForm.method === "Mobile Money" ? "For example 1234567890" : "Optional"}
                  />
                </Field>
              )}
              {payForm.method === "Mobile Money" ? (
                <p className="muted" style={{ marginBottom: 0 }}>
                  {paySecret
                    ? "Use Paystack to send the net pay straight to the Mobile Money number, or mark it as paid after you send it from your Mobile Money or bank app. Paystack Transfers must be enabled on your Paystack account."
                    : "To send money automatically, add your school Paystack secret key in Settings. You can still mark the payment as paid by hand and enter its transaction ID."}
                </p>
              ) : null}
            </Modal>
          ) : null}
        </>
      ) : tab === "setup" ? (
        <SalarySetupPanel />
      ) : (
        <PayeSettingsPanel />
      )}
    </>
  );
}

/* ---------------- Payslip ---------------- */

function PayslipSheet({ record, settings }: { record: PayrollRecord; settings: PayrollSettings }) {
  const { db } = useStore();
  const b = payBreakdownOf(record, settings);
  const person = payrollPerson(db, record.teacherId);
  const staff = db.staff.find((s) => s.teacherId === record.teacherId);
  const profile = (db.payrollProfiles ?? []).find((p) => p.teacherId === record.teacherId);
  const st = statusOf(record);
  const logo = db.school.logo;
  const method = record.payMethod ?? profile?.payMethod ?? "Bank Transfer";
  const momoNetwork = record.momoNetwork ?? profile?.momoNetwork ?? "MTN MoMo";
  const momoNumber = record.momoNumber ?? profile?.momoNumber ?? "";
  const account = [profile?.bank, profile?.bankAccount].filter(Boolean).join(" · ");
  const printed = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="payslip-sheet" id="payslip-sheet">
      <div className="payslip-head">
        <div className="payslip-school">
          {logo ? <img src={logo} alt="" /> : <span className="payslip-logo-mark">S</span>}
          <div>
            <h2>{db.school.name}</h2>
            <p>
              {db.school.address}
              {db.school.phone ? ` · ${db.school.phone}` : ""}
            </p>
          </div>
        </div>
        <div className="payslip-title">
          <span>PAYSLIP</span>
          <strong>{payrollMonthLabel(record.month)}</strong>
          <em>
            {st}
            {record.paidOn ? ` · paid ${record.paidOn}` : ""}
          </em>
        </div>
      </div>

      <div className="payslip-meta">
        <div>
          <span>Staff name</span>
          <strong>{person.name}</strong>
        </div>
        <div>
          <span>Position</span>
          <strong>{person.position}</strong>
        </div>
        <div>
          <span>Staff ID</span>
          <strong>{record.teacherId}</strong>
        </div>
        <div>
          <span>SSNIT No.</span>
          <strong>{profile?.ssnitNo || staff?.ssnit || "—"}</strong>
        </div>
        <div>
          <span>TIN</span>
          <strong>{profile?.tin || "—"}</strong>
        </div>
        {method === "Mobile Money" ? (
          <div>
            <span>Mobile Money</span>
            <strong>
              {momoNetwork} · {momoNumber || "—"}
            </strong>
          </div>
        ) : (
          <div>
            <span>Bank</span>
            <strong>{account || "—"}</strong>
          </div>
        )}
        <div>
          <span>Payment method</span>
          <strong>{method}</strong>
        </div>
        <div>
          <span>Pay month</span>
          <strong>{payrollMonthLabel(record.month)}</strong>
        </div>
      </div>

      <div className="payslip-cols">
        <table className="payslip-table">
          <thead>
            <tr>
              <th>Earnings</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Basic salary</td>
              <td className="num">{money(b.basic)}</td>
            </tr>
            <tr>
              <td>Housing allowance</td>
              <td className="num">{money(b.housingAllowance)}</td>
            </tr>
            <tr>
              <td>Transport allowance</td>
              <td className="num">{money(b.transportAllowance)}</td>
            </tr>
            <tr>
              <td>Other allowance</td>
              <td className="num">{money(b.otherAllowance)}</td>
            </tr>
            <tr className="total">
              <td>Gross pay</td>
              <td className="num">{money(b.gross)}</td>
            </tr>
          </tbody>
        </table>
        <table className="payslip-table">
          <thead>
            <tr>
              <th>Deductions</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>SSNIT (employee {settings.ssnitEmployeeRate}%)</td>
              <td className="num">{money(b.ssnitEmployee)}</td>
            </tr>
            <tr>
              <td>PAYE income tax</td>
              <td className="num">{money(b.paye)}</td>
            </tr>
            <tr>
              <td>Loan repayment</td>
              <td className="num">{money(b.loanDeduction)}</td>
            </tr>
            <tr>
              <td>Other deductions</td>
              <td className="num">{money(b.otherDeduction)}</td>
            </tr>
            <tr className="total">
              <td>Total deductions</td>
              <td className="num">{money(b.totalDeductions)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="payslip-net">
        <span>Net pay for {payrollMonthLabel(record.month)}</span>
        <strong>{money(b.net)}</strong>
      </div>

      <div className="payslip-employer">
        <span>
          Employer SSNIT ({settings.ssnitEmployerRate}% of basic): <strong>{money(b.ssnitEmployer)}</strong>
        </span>
        <span>
          Total cost to the school: <strong>{money(roundMoney(b.gross + b.ssnitEmployer))}</strong>
        </span>
      </div>

      {record.paymentRef?.trim() ? (
        <p className="payslip-note">
          <strong>Payment reference:</strong> {record.paymentRef}
        </p>
      ) : null}
      {record.note?.trim() ? (
        <p className="payslip-note">
          <strong>Note:</strong> {record.note}
        </p>
      ) : null}
      {!isDetailedPay(record) ? (
        <p className="payslip-note">
          Older pay record: SSNIT and PAYE were not split out. Edit and save this record to calculate them.
        </p>
      ) : null}
      <p className="payslip-note">
        PAYE is worked out on gross pay less the employee SSNIT contribution, using the monthly tax bands set in PAYE &amp;
        SSNIT settings.
      </p>

      <div className="payslip-sign">
        <div>
          Employee signature
          <span />
        </div>
        <div>
          Prepared by
          <span />
        </div>
      </div>

      <div className="payslip-foot">
        <span>SkulFlow by shacomputec · Staff Payroll</span>
        <span>Printed {printed}</span>
      </div>
    </div>
  );
}

/* ---------------- Salary setup ---------------- */

function SalarySetupPanel() {
  const { db, update } = useStore();
  const people = useMemo(() => payrollPeople(db).sort((a, b) => a.name.localeCompare(b.name)), [db]);
  const profiles = db.payrollProfiles ?? [];
  const configured = profiles.filter((p) => p.active !== false && p.basic > 0);
  const totalBasic = configured.reduce((sum, p) => sum + p.basic, 0);
  const totalAllowances = configured.reduce((sum, p) => sum + p.housingAllowance + p.transportAllowance + p.otherAllowance, 0);

  const [open, setOpen] = useState(false);
  const [teacherId, setTeacherId] = useState("");
  const [form, setForm] = useState({
    basic: "",
    housing: "",
    transport: "",
    other: "",
    ssnitNo: "",
    tin: "",
    bank: "",
    bankAccount: "",
    payMethod: "Bank Transfer" as PayrollPayMethod,
    momoNetwork: "MTN MoMo" as PayrollMomoNetwork,
    momoNumber: "",
    active: "yes",
  });
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Add or edit a non-teaching worker's details.
  const [workerOpen, setWorkerOpen] = useState(false);
  const [editingWorkerId, setEditingWorkerId] = useState<string | null>(null);
  const [workerForm, setWorkerForm] = useState({ name: "", position: "", phone: "" });
  const [workerError, setWorkerError] = useState("");
  const [workerMsg, setWorkerMsg] = useState("");

  const teacherName = (id: string) => payrollPerson(db, id).name;

  function openFor(id: string) {
    const p = profiles.find((row) => row.teacherId === id);
    const staff = db.staff.find((s) => s.teacherId === id);
    setTeacherId(id);
    setForm({
      basic: p && p.basic > 0 ? String(p.basic) : "",
      housing: p && p.housingAllowance > 0 ? String(p.housingAllowance) : "",
      transport: p && p.transportAllowance > 0 ? String(p.transportAllowance) : "",
      other: p && p.otherAllowance > 0 ? String(p.otherAllowance) : "",
      ssnitNo: p?.ssnitNo ?? staff?.ssnit ?? "",
      tin: p?.tin ?? "",
      bank: p?.bank ?? staff?.bank ?? "",
      bankAccount: p?.bankAccount ?? "",
      payMethod: p?.payMethod ?? "Bank Transfer",
      momoNetwork: p?.momoNetwork ?? "MTN MoMo",
      momoNumber: p?.momoNumber ?? "",
      active: p?.active === false ? "no" : "yes",
    });
    setError("");
    setOpen(true);
  }

  function saveProfile() {
    const basic = parseAmount(form.basic);
    const housing = parseAmount(form.housing);
    const transport = parseAmount(form.transport);
    const other = parseAmount(form.other);
    if ([basic, housing, transport, other].some((n) => !Number.isFinite(n) || n < 0)) {
      setError("Enter the salary and allowances as numbers zero or above.");
      return;
    }
    if (basic <= 0) {
      setError("Enter the basic salary above zero.");
      return;
    }
    const useMomo = form.payMethod === "Mobile Money";
    let momoNumber = "";
    if (useMomo) {
      momoNumber = normalizeMomoNumber(form.momoNumber);
      if (!isValidMomoNumber(form.momoNumber)) {
        setError("Enter a valid 10-digit Mobile Money number, for example 0244000000.");
        return;
      }
    } else if (form.momoNumber.trim()) {
      const digits = normalizeMomoNumber(form.momoNumber);
      momoNumber = isValidMomoNumber(digits) ? digits : form.momoNumber.trim();
    }
    const entry: PayrollProfile = {
      teacherId,
      basic,
      housingAllowance: housing,
      transportAllowance: transport,
      otherAllowance: other,
      ssnitNo: form.ssnitNo.trim(),
      tin: form.tin.trim(),
      bank: form.bank.trim(),
      bankAccount: form.bankAccount.trim(),
      payMethod: form.payMethod,
      momoNetwork: form.momoNetwork,
      momoNumber,
      active: form.active === "yes",
      updatedAt: new Date().toISOString(),
    };
    update((current) => {
      const list = current.payrollProfiles ?? [];
      return {
        ...current,
        payrollProfiles: list.some((p) => p.teacherId === teacherId)
          ? list.map((p) => (p.teacherId === teacherId ? entry : p))
          : [...list, entry],
      };
    });
    setOpen(false);
    setMsg({ ok: true, text: `Salary setup saved for ${teacherName(teacherId)}.` });
  }

  function openAddWorker() {
    setEditingWorkerId(null);
    setWorkerForm({ name: "", position: "", phone: "" });
    setWorkerError("");
    setWorkerOpen(true);
  }

  function openEditWorker(id: string) {
    const worker = (db.payrollWorkers ?? []).find((w) => w.id === id);
    if (!worker) return;
    setEditingWorkerId(id);
    setWorkerForm({ name: worker.name, position: worker.position, phone: worker.phone ?? "" });
    setWorkerError("");
    setWorkerOpen(true);
  }

  function saveWorker() {
    const name = workerForm.name.trim();
    if (!name) {
      setWorkerError("Enter the worker's name.");
      return;
    }
    const position = workerForm.position.trim() || "Support staff";
    const digits = normalizeMomoNumber(workerForm.phone);
    const phone = workerForm.phone.trim() ? digits.length >= 9 ? digits : workerForm.phone.trim() : "";
    if (editingWorkerId) {
      update((current) => ({
        ...current,
        payrollWorkers: (current.payrollWorkers ?? []).map((w) =>
          w.id === editingWorkerId ? { ...w, name, position, phone } : w
        ),
      }));
      setWorkerMsg(`${name} updated.`);
    } else {
      const id = newId("w");
      update((current) => ({
        ...current,
        payrollWorkers: [...(current.payrollWorkers ?? []), { id, name, position, phone }],
      }));
      setWorkerMsg(`${name} added. Click Set pay to set the salary and Mobile Money number.`);
    }
    setWorkerOpen(false);
    setWorkerError("");
  }

  function removeWorker() {
    if (!editingWorkerId) return;
    if (db.payroll.some((p) => p.teacherId === editingWorkerId)) {
      setWorkerError("This worker has pay records. Remove the pay records first, then remove the worker.");
      return;
    }
    if (!window.confirm(`Remove ${workerForm.name || "this worker"}?`)) return;
    const id = editingWorkerId;
    update((current) => ({
      ...current,
      payrollWorkers: (current.payrollWorkers ?? []).filter((w) => w.id !== id),
      payrollProfiles: (current.payrollProfiles ?? []).filter((p) => p.teacherId !== id),
    }));
    setWorkerOpen(false);
    setWorkerMsg("Worker removed.");
  }

  const setupGross = (p: PayrollProfile) => roundMoney(p.basic + p.housingAllowance + p.transportAllowance + p.otherAllowance);
  const formGross = typedAmount(form.basic) + typedAmount(form.housing) + typedAmount(form.transport) + typedAmount(form.other);

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        Set each worker&apos;s monthly salary, allowances, payment method and Mobile Money number. Monthly payroll uses these
        amounts to build draft pay records, SSNIT and PAYE for teaching staff and non-teaching workers, in both Basic and SHS.
        Use <strong>Add worker</strong> to add anyone who is not a teacher: accountant, secretary, security guard, cook, driver,
        cleaner and others.
      </p>
      {workerMsg ? <div className="alert alert-info">{workerMsg}</div> : null}
      {msg ? <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`}>{msg.text}</div> : null}

      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Workers with setup" value={configured.length} foot={<span>{people.length} workers in total</span>} />
        <Stat label="Monthly basic" value={money(totalBasic)} />
        <Stat label="Monthly allowances" value={money(totalAllowances)} />
        <Stat label="Monthly gross" value={money(roundMoney(totalBasic + totalAllowances))} />
      </div>

      <Card>
        <CardHead
          title="Staff salary setup"
          action={
            <button className="btn btn-sm" onClick={openAddWorker}>
              Add worker
            </button>
          }
        />
        {people.length === 0 ? (
          <Empty text="No staff records yet. Add teachers first, or use Add worker to add other workers." />
        ) : (
          <div className="table-wrap">
            <table className="payroll-table">
              <thead>
                <tr>
                  <th>Staff</th>
                  <th className="num">Basic</th>
                  <th className="num">Housing</th>
                  <th className="num">Transport</th>
                  <th className="num">Other</th>
                  <th className="num">Gross</th>
                  <th>Payment</th>
                  <th>SSNIT No.</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {people.map((t) => {
                  const p = profiles.find((row) => row.teacherId === t.id);
                  const hasPay = Boolean(p && p.basic > 0);
                  const status = !hasPay ? "Not set" : p?.active === false ? "Not included" : "Active";
                  const method = p?.payMethod ?? "Bank Transfer";
                  const staff = db.staff.find((s) => s.teacherId === t.id);
                  return (
                    <tr key={t.id}>
                      <td>
                        {t.name}
                        <small style={{ display: "block", color: "var(--ink-soft)" }}>
                          {t.position}
                          {t.isWorker ? ` · non-teaching${t.phone ? ` · ${t.phone}` : ""}` : ""}
                        </small>
                      </td>
                      <td className="num">{hasPay ? money(p!.basic) : "—"}</td>
                      <td className="num">{hasPay ? money(p!.housingAllowance) : "—"}</td>
                      <td className="num">{hasPay ? money(p!.transportAllowance) : "—"}</td>
                      <td className="num">{hasPay ? money(p!.otherAllowance) : "—"}</td>
                      <td className="num">{hasPay ? <strong>{money(setupGross(p!))}</strong> : "—"}</td>
                      <td>
                        {hasPay && method === "Mobile Money"
                          ? `Mobile Money · ${p?.momoNetwork ?? "MTN MoMo"}${p?.momoNumber ? ` · ${p.momoNumber}` : ""}`
                          : p?.bank || staff?.bank || (hasPay ? method : "—")}
                      </td>
                      <td>{p?.ssnitNo || staff?.ssnit || "—"}</td>
                      <td>
                        <Badge tone={status === "Active" ? "green" : status === "Not included" ? "amber" : "neutral"}>{status}</Badge>
                      </td>
                      <td className="num pay-actions">
                        <span style={{ display: "inline-flex", gap: 4 }}>
                          <button className="btn btn-sm" onClick={() => openFor(t.id)}>
                            {hasPay ? "Edit pay" : "Set pay"}
                          </button>
                          {t.isWorker ? (
                            <button
                              className="btn btn-sm"
                              onClick={() => openEditWorker(t.id)}
                              title="Edit worker name, position and phone."
                            >
                              Edit
                            </button>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal
          title={`Salary setup — ${teacherName(teacherId)}`}
          error={error}
          onClose={() => {
            setOpen(false);
            setError("");
          }}
          footer={
            <>
              <button
                className="btn"
                onClick={() => {
                  setOpen(false);
                  setError("");
                }}
              >
                Cancel
              </button>
              <button className="btn btn-primary" onClick={saveProfile}>
                Save salary
              </button>
            </>
          }
        >
          <div className="form-row">
            <Field label="Basic salary (GH₵)">
              <input type="number" min={0} step="0.01" value={form.basic} onChange={(e) => setForm({ ...form, basic: e.target.value })} />
            </Field>
            <Field label="Housing allowance">
              <input type="number" min={0} step="0.01" value={form.housing} onChange={(e) => setForm({ ...form, housing: e.target.value })} />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Transport allowance">
              <input type="number" min={0} step="0.01" value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value })} />
            </Field>
            <Field label="Other allowance">
              <input type="number" min={0} step="0.01" value={form.other} onChange={(e) => setForm({ ...form, other: e.target.value })} />
            </Field>
          </div>
          <div className="form-row">
            <Field label="SSNIT number">
              <input value={form.ssnitNo} onChange={(e) => setForm({ ...form, ssnitNo: e.target.value })} />
            </Field>
            <Field label="TIN">
              <input value={form.tin} onChange={(e) => setForm({ ...form, tin: e.target.value })} />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Bank">
              <input value={form.bank} onChange={(e) => setForm({ ...form, bank: e.target.value })} />
            </Field>
            <Field label="Bank account number">
              <input value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value })} />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Payment method">
              <select value={form.payMethod} onChange={(e) => setForm({ ...form, payMethod: e.target.value as PayrollPayMethod })}>
                {PAY_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
            <Field label="Mobile Money network">
              <select
                value={form.momoNetwork}
                onChange={(e) => setForm({ ...form, momoNetwork: e.target.value as PayrollMomoNetwork })}
              >
                {MOMO_NETWORKS.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Mobile Money number" hint="10 digits, for example 0244000000. Required when the payment method is Mobile Money.">
            <input
              value={form.momoNumber}
              onChange={(e) => setForm({ ...form, momoNumber: e.target.value })}
              placeholder="0244000000"
              inputMode="tel"
            />
          </Field>
          <Field label="Include in monthly payroll">
            <select value={form.active} onChange={(e) => setForm({ ...form, active: e.target.value })}>
              <option value="yes">Yes — include in monthly payroll</option>
              <option value="no">No — skip in monthly payroll</option>
            </select>
          </Field>
          <p className="muted" style={{ marginBottom: 0 }}>
            Gross monthly pay: <strong>{money(roundMoney(formGross))}</strong>
          </p>
        </Modal>
      ) : null}

      {workerOpen ? (
        <Modal
          title={editingWorkerId ? "Edit worker" : "Add worker"}
          error={workerError}
          onClose={() => {
            setWorkerOpen(false);
            setWorkerError("");
          }}
          footer={
            <>
              {editingWorkerId ? (
                <button className="btn btn-danger" style={{ marginRight: "auto" }} onClick={removeWorker}>
                  Remove
                </button>
              ) : null}
              <button
                className="btn"
                onClick={() => {
                  setWorkerOpen(false);
                  setWorkerError("");
                }}
              >
                Cancel
              </button>
              <button className="btn btn-primary" onClick={saveWorker}>
                Save worker
              </button>
            </>
          }
        >
          <p className="muted" style={{ marginTop: 0 }}>
            Add any worker who is not a teacher: accountant, secretary, security guard, cook, driver, cleaner and others. They
            are paid in the same monthly payroll as teaching staff.
          </p>
          <Field label="Worker name">
            <input
              value={workerForm.name}
              onChange={(e) => setWorkerForm({ ...workerForm, name: e.target.value })}
              placeholder="Full name"
            />
          </Field>
          <div className="form-row">
            <Field label="Position">
              <input
                value={workerForm.position}
                onChange={(e) => setWorkerForm({ ...workerForm, position: e.target.value })}
                placeholder="Accountant, Cook, Driver…"
              />
            </Field>
            <Field label="Phone">
              <input
                value={workerForm.phone}
                onChange={(e) => setWorkerForm({ ...workerForm, phone: e.target.value })}
                placeholder="0244000000"
                inputMode="tel"
              />
            </Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- PAYE and SSNIT settings ---------------- */

function PayeSettingsPanel() {
  const { db, update } = useStore();
  const first = payrollSettingsFor(db, thisPayMonth());
  const [employeeRate, setEmployeeRate] = useState(String(first.ssnitEmployeeRate));
  const [employerRate, setEmployerRate] = useState(String(first.ssnitEmployerRate));
  const [bands, setBands] = useState(() =>
    first.bands.map((b) => ({ upTo: b.upTo === null ? "" : String(b.upTo), rate: String(b.rate) }))
  );
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  function save() {
    const employee = Number(employeeRate);
    const employer = Number(employerRate);
    if (
      !Number.isFinite(employee) || employee < 0 || employee > 100 ||
      !Number.isFinite(employer) || employer < 0 || employer > 100
    ) {
      setMsg({ ok: false, text: "Enter the SSNIT rates as percentages from 0 to 100." });
      return;
    }
    let previous = 0;
    for (let i = 0; i < bands.length; i++) {
      const rate = Number(bands[i].rate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        setMsg({ ok: false, text: `Band ${i + 1}: enter the rate as a percentage from 0 to 100.` });
        return;
      }
      if (i < bands.length - 1) {
        const upTo = Number(bands[i].upTo);
        if (!Number.isFinite(upTo) || upTo <= previous || upTo <= 0) {
          setMsg({ ok: false, text: `Band ${i + 1}: the "up to" amount must be a number above ${previous}.` });
          return;
        }
        previous = upTo;
      }
    }
    const parsed: PayrollTaxBand[] = bandsFromForm(bands);
    update((current) => ({
      ...current,
      payrollSettings: {
        ssnitEmployeeRate: employee,
        ssnitEmployerRate: employer,
        bands: parsed,
        updatedAt: new Date().toISOString(),
      },
    }));
    setMsg({ ok: true, text: "Payroll settings saved. New and edited pay records use these rates." });
  }

  function resetDefaults() {
    const d = defaultPayrollSettings();
    setEmployeeRate(String(d.ssnitEmployeeRate));
    setEmployerRate(String(d.ssnitEmployerRate));
    setBands(d.bands.map((b) => ({ upTo: b.upTo === null ? "" : String(b.upTo), rate: String(b.rate) })));
    setMsg({ ok: true, text: "GRA and SSNIT defaults loaded. Click Save settings to use them." });
  }

  return (
    <>
      {msg ? <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`}>{msg.text}</div> : null}
      <div className="actions" style={{ marginBottom: 14 }}>
        <button className="btn btn-primary" onClick={save}>
          Save settings
        </button>
        <button className="btn" onClick={resetDefaults}>
          Reset to GRA defaults
        </button>
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="SSNIT contribution (% of basic salary)" />
        <div className="card-body">
          <div className="form-row">
            <Field label="Employee share (%)" hint="Deducted from the staff member before PAYE.">
              <input type="number" min={0} max={100} step="0.1" value={employeeRate} onChange={(e) => setEmployeeRate(e.target.value)} />
            </Field>
            <Field label="Employer share (%)" hint="Paid by the school on top of gross pay.">
              <input type="number" min={0} max={100} step="0.1" value={employerRate} onChange={(e) => setEmployerRate(e.target.value)} />
            </Field>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            SSNIT is charged on basic salary. The employee share is taken off before PAYE is worked out.
          </p>
        </div>
      </Card>

      <Card>
        <CardHead title="PAYE monthly tax bands (Ghana)" />
        <div className="card-body">
          <p className="muted" style={{ marginTop: 0 }}>
            PAYE is worked out on the chargeable income: gross pay less the employee SSNIT contribution. Each rate applies
            only to the part of the income inside its band.
          </p>
          <div className="table-wrap">
            <table className="payroll-table">
              <thead>
                <tr>
                  <th>Band</th>
                  <th className="num">Chargeable income up to (GH₵)</th>
                  <th className="num">Rate (%)</th>
                </tr>
              </thead>
              <tbody>
                {bands.map((band, i) => {
                  const last = i === bands.length - 1;
                  return (
                    <tr key={i}>
                      <td>{last ? "Above" : `Band ${i + 1}`}</td>
                      <td className="num">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={last ? "" : band.upTo}
                          placeholder={last ? "No limit" : ""}
                          disabled={last}
                          onChange={(e) =>
                            setBands((list) => list.map((row, idx) => (idx === i ? { ...row, upTo: e.target.value } : row)))
                          }
                          style={{ maxWidth: 160, textAlign: "right" }}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.1"
                          value={band.rate}
                          onChange={(e) =>
                            setBands((list) => list.map((row, idx) => (idx === i ? { ...row, rate: e.target.value } : row)))
                          }
                          style={{ maxWidth: 100, textAlign: "right" }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            Default bands follow GRA from 1 September 2026 (Act 1178): the first GH₵588 a month is free, then 5%, 10%,
            17.5%, 25%, 30%, and 35% above GH₵50,000. SSNIT is 5.5% from the employee and 13% from the employer. Check the
            rates each year and change them here when GRA or SSNIT changes them. Saved settings apply to new and edited pay
            records; records already saved keep their amounts until you edit and save them again.
          </p>
        </div>
      </Card>
    </>
  );
}
