import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { downloadCSV, money, newId, todayISO } from "../lib/store";
import {
  buildMonthlyPayroll,
  calcPay,
  defaultPayrollSettings,
  isDetailedPay,
  payBreakdownOf,
  payrollMonthLabel,
  payrollSettingsFor,
  payrollTotals,
  roundMoney,
  shiftPayMonth,
  statusOf,
  thisPayMonth,
  PAY_METHODS,
} from "../lib/payroll";
import type {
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

  const teachersSorted = useMemo(() => [...db.teachers].sort((a, b) => a.name.localeCompare(b.name)), [db.teachers]);
  const settings = useMemo(() => payrollSettingsFor(db, month), [db, month]);
  const rows = useMemo(() => {
    const name = (id: string) => db.teachers.find((t) => t.id === id)?.name ?? "";
    return db.payroll
      .filter((p) => p.month === month)
      .sort((a, b) => name(a.teacherId).localeCompare(name(b.teacherId)));
  }, [db.payroll, db.teachers, month]);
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
  useEffect(() => {
    if (payslipId) slipRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [payslipId]);

  const draftCount = rows.filter((r) => statusOf(r) === "Draft").length;
  const approvedCount = rows.filter((r) => statusOf(r) === "Approved").length;
  const paidCount = rows.filter((r) => statusOf(r) === "Paid").length;

  function teacherName(id: string): string {
    return db.teachers.find((t) => t.id === id)?.name ?? "—";
  }
  function positionOf(id: string): string {
    return db.staff.find((s) => s.teacherId === id)?.position ?? "Staff";
  }
  function profileFor(id: string): PayrollProfile | undefined {
    return (db.payrollProfiles ?? []).find((p) => p.teacherId === id);
  }

  function changeMonth(next: string) {
    setMonth(next);
    setPayslipId(null);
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
    };
  }

  // Fields for an existing record. Older records show their allowance and deduction totals.
  function recordForm(record: PayrollRecord): PayForm {
    const b = payBreakdownOf(record, payrollSettingsFor(db, record.month));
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
      payMethod: record.payMethod ?? "Bank Transfer",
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
      };
    });
  }

  function openAdd() {
    const teacher =
      teachersSorted.find((t) => !db.payroll.some((p) => p.teacherId === t.id && p.month === month)) ?? teachersSorted[0];
    setEditingId(null);
    setForm(teacher ? profileForm(teacher.id, month) : emptyPayForm("", month));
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

  function setRecordStatus(record: PayrollRecord, status: PayrollStatus) {
    update((current) => ({
      ...current,
      payroll: current.payroll.map((p) =>
        p.id === record.id ? { ...p, status, paidOn: status === "Paid" ? p.paidOn ?? todayISO() : undefined } : p
      ),
    }));
    setMsg({
      ok: true,
      text:
        status === "Paid"
          ? `${teacherName(record.teacherId)} marked as paid.`
          : status === "Approved"
            ? `${teacherName(record.teacherId)} is ready for payment.`
            : "",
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
        "Net pay", "Employer SSNIT", "Status", "Paid on", "Pay method", "Note",
      ],
      rows.map((r) => {
        const b = payBreakdownOf(r, settings);
        return [
          payrollMonthLabel(r.month), teacherName(r.teacherId), positionOf(r.teacherId), b.basic,
          b.housingAllowance, b.transportAllowance, b.otherAllowance, b.gross, b.ssnitEmployee, b.paye,
          b.loanDeduction, b.otherDeduction, b.totalDeductions, b.net, b.ssnitEmployer, statusOf(r),
          r.paidOn ?? "", r.payMethod ?? "", r.note ?? "",
        ];
      })
    );
    setMsg({ ok: true, text: `Payroll for ${payrollMonthLabel(month)} saved as a CSV file.` });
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
                                <button className="btn btn-sm btn-primary" onClick={() => setRecordStatus(r, "Paid")}>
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
                      {teachersSorted.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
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
  const teacher = db.teachers.find((t) => t.id === record.teacherId);
  const staff = db.staff.find((s) => s.teacherId === record.teacherId);
  const profile = (db.payrollProfiles ?? []).find((p) => p.teacherId === record.teacherId);
  const st = statusOf(record);
  const logo = db.school.logo;
  const account = [profile?.bank || staff?.bank, profile?.bankAccount].filter(Boolean).join(" · ");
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
          <strong>{teacher?.name ?? "—"}</strong>
        </div>
        <div>
          <span>Position</span>
          <strong>{staff?.position ?? "Staff"}</strong>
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
        <div>
          <span>Bank</span>
          <strong>{account || "—"}</strong>
        </div>
        <div>
          <span>Payment method</span>
          <strong>{record.payMethod ?? "Bank Transfer"}</strong>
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
  const teachers = useMemo(() => [...db.teachers].sort((a, b) => a.name.localeCompare(b.name)), [db.teachers]);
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
    active: "yes",
  });
  const [error, setError] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const teacherName = (id: string) => db.teachers.find((t) => t.id === id)?.name ?? "—";
  const positionOf = (id: string) => db.staff.find((s) => s.teacherId === id)?.position ?? "Staff";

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

  const setupGross = (p: PayrollProfile) => roundMoney(p.basic + p.housingAllowance + p.transportAllowance + p.otherAllowance);
  const formGross = typedAmount(form.basic) + typedAmount(form.housing) + typedAmount(form.transport) + typedAmount(form.other);

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        Set each staff member&apos;s monthly salary and allowances. Monthly payroll uses these amounts to build draft pay
        records, SSNIT and PAYE. Payroll covers all staff, in both Basic and SHS.
      </p>
      {msg ? <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`}>{msg.text}</div> : null}

      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Staff with setup" value={configured.length} foot={<span>{teachers.length} staff in total</span>} />
        <Stat label="Monthly basic" value={money(totalBasic)} />
        <Stat label="Monthly allowances" value={money(totalAllowances)} />
        <Stat label="Monthly gross" value={money(roundMoney(totalBasic + totalAllowances))} />
      </div>

      <Card>
        <CardHead title="Staff salary setup" />
        {teachers.length === 0 ? (
          <Empty text="No staff records yet. Add teachers first." />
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
                  <th>Bank</th>
                  <th>SSNIT No.</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => {
                  const p = profiles.find((row) => row.teacherId === t.id);
                  const hasPay = Boolean(p && p.basic > 0);
                  const status = !hasPay ? "Not set" : p?.active === false ? "Not included" : "Active";
                  return (
                    <tr key={t.id}>
                      <td>
                        {t.name}
                        <small style={{ display: "block", color: "var(--ink-soft)" }}>{positionOf(t.id)}</small>
                      </td>
                      <td className="num">{hasPay ? money(p!.basic) : "—"}</td>
                      <td className="num">{hasPay ? money(p!.housingAllowance) : "—"}</td>
                      <td className="num">{hasPay ? money(p!.transportAllowance) : "—"}</td>
                      <td className="num">{hasPay ? money(p!.otherAllowance) : "—"}</td>
                      <td className="num">{hasPay ? <strong>{money(setupGross(p!))}</strong> : "—"}</td>
                      <td>{p?.bank || db.staff.find((s) => s.teacherId === t.id)?.bank || "—"}</td>
                      <td>{p?.ssnitNo || db.staff.find((s) => s.teacherId === t.id)?.ssnit || "—"}</td>
                      <td>
                        <Badge tone={status === "Active" ? "green" : status === "Not included" ? "amber" : "neutral"}>{status}</Badge>
                      </td>
                      <td className="num">
                        <button className="btn btn-sm" onClick={() => openFor(t.id)}>
                          {hasPay ? "Edit salary" : "Set salary"}
                        </button>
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
