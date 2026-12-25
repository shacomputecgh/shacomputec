import { useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { money, newId, todayISO } from "../lib/store";
import { draftComment } from "../lib/workAI";
import type { CommentTemplate, PayrollRecord, Question, QuestionType, Requisition, RequisitionStatus } from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat } from "../components/ui";

const monthLabel = (month: string) => {
  const [year, m] = month.split("-");
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${names[Number(m) - 1] ?? m} ${year}`;
};
const netPay = (p: PayrollRecord) => p.basic + p.allowance - p.deduction;
const positiveNumber = (value: string) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/* ---------------- Payroll ---------------- */

export function Payroll() {
  const { db, update } = useStore();
  const months = useMemo(() => [...new Set(db.payroll.map((p) => p.month))].sort().reverse(), [db.payroll]);
  const [month, setMonth] = useState(months[0] ?? thisMonth());
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ teacherId: db.teachers[0]?.id ?? "", month: months[0] ?? thisMonth(), basic: "", allowance: "0", deduction: "0", note: "" });
  const [error, setError] = useState("");

  const rows = db.payroll.filter((p) => p.month === month);
  const totalBasic = rows.reduce((sum, p) => sum + p.basic, 0);
  const totalNet = rows.reduce((sum, p) => sum + netPay(p), 0);

  function add() {
    const basic = Number(form.basic);
    const payMonth = form.month || thisMonth();
    if (!form.teacherId || !Number.isFinite(basic) || basic <= 0) {
      setError("Choose a teacher and enter the basic pay.");
      return;
    }
    if (db.payroll.some((p) => p.teacherId === form.teacherId && p.month === payMonth)) {
      setError("This staff member already has a pay record for this month. Remove the old record first.");
      return;
    }
    const allowance = positiveNumber(form.allowance);
    const deduction = positiveNumber(form.deduction);
    if (deduction > basic + allowance) {
      setError("Deduction cannot be more than basic pay plus allowance.");
      return;
    }
    const entry: PayrollRecord = {
      id: newId("py"),
      teacherId: form.teacherId,
      month: payMonth,
      basic,
      allowance,
      deduction,
      note: form.note.trim(),
    };
    update((current) => ({ ...current, payroll: [...current.payroll, entry] }));
    setMonth(entry.month);
    setForm({ ...form, basic: "", note: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, payroll: current.payroll.filter((p) => p.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Staff Payroll"
        subtitle="Basic pay, allowance and deduction for each member of staff, by month."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add pay record</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Staff paid" value={rows.length} foot={<span>{monthLabel(month)}</span>} />
        <Stat label="Basic pay" value={money(totalBasic)} />
        <Stat label="Net pay" value={money(totalNet)} />
        <Stat label="Average net" value={rows.length ? money(totalNet / rows.length) : "—"} />
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Month</label>
              <select value={month} onChange={(e) => setMonth(e.target.value)}>
                {(months.length ? months : [thisMonth()]).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">{money(totalNet)} to pay</div>
          </div>
        </div>
        {rows.length === 0 ? <Empty text="No pay records for this month." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Staff</th><th>Position</th><th className="num">Basic</th><th className="num">Allowance</th><th className="num">Deduction</th><th className="num">Net</th><th /></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const teacher = db.teachers.find((t) => t.id === p.teacherId);
                  return (
                    <tr key={p.id}>
                      <td>{teacher?.name ?? "—"}</td>
                      <td>{db.staff.find((s) => s.teacherId === p.teacherId)?.position ?? "Subject teacher"}</td>
                      <td className="num">{money(p.basic)}</td>
                      <td className="num">{money(p.allowance)}</td>
                      <td className="num">{money(p.deduction)}</td>
                      <td className="num"><strong>{money(netPay(p))}</strong></td>
                      <td className="num"><button className="btn btn-sm" onClick={() => remove(p.id)}>Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="Notes" />
        <div className="card-body">
          {rows.filter((p) => p.note).map((p) => (
            <p key={p.id} className="muted" style={{ marginTop: 0 }}>
              <strong>{db.teachers.find((t) => t.id === p.teacherId)?.name}:</strong> {p.note}
            </p>
          ))}
          {rows.filter((p) => p.note).length === 0 ? <p className="muted" style={{ margin: 0 }}>No notes for this month.</p> : null}
          <p className="muted" style={{ marginBottom: 0 }}>NET = BASIC + ALLOWANCE − DEDUCTION. Print this page and file it with the bank list.</p>
        </div>
      </Card>

      {open ? (
        <Modal title="Add pay record" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <div className="form-row">
            <Field label="Staff">
              <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
                {db.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Month"><input type="month" value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} /></Field>
          </div>
          <div className="form-row">
            <Field label="Basic pay (GH₵)"><input type="number" min={1} value={form.basic} onChange={(e) => setForm({ ...form, basic: e.target.value })} /></Field>
            <Field label="Allowance (GH₵)"><input type="number" min={0} value={form.allowance} onChange={(e) => setForm({ ...form, allowance: e.target.value })} /></Field>
          </div>
          <div className="form-row">
            <Field label="Deduction (GH₵)"><input type="number" min={0} value={form.deduction} onChange={(e) => setForm({ ...form, deduction: e.target.value })} /></Field>
            <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Question Bank ---------------- */

const TYPES: QuestionType[] = ["Objective", "Short answer", "Essay"];
const LEVELS: Question["level"][] = ["All", "KG", "Primary", "JHS", "SHS"];

export function QuestionBank() {
  const { db, update } = useStore();
  const [subjectId, setSubjectId] = useState("All");
  const [level, setLevel] = useState("All");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subjectId: db.subjects[0]?.id ?? "", level: "Primary" as Question["level"], type: "Objective" as QuestionType, text: "", marks: "1" });
  const [error, setError] = useState("");

  const rows = useMemo(
    () => db.questions.filter((q) => (subjectId === "All" || q.subjectId === subjectId) && (level === "All" || q.level === level)),
    [db.questions, subjectId, level]
  );
  const totalMarks = db.questions.reduce((sum, q) => sum + q.marks, 0);

  function add() {
    if (!form.text.trim()) {
      setError("Type the question.");
      return;
    }
    const marks = Number(form.marks);
    if (!Number.isFinite(marks) || marks <= 0) {
      setError("Enter the marks as a number above zero.");
      return;
    }
    const entry: Question = {
      id: newId("q"),
      subjectId: form.subjectId,
      level: form.level,
      type: form.type,
      text: form.text.trim(),
      marks,
    };
    update((current) => ({ ...current, questions: [entry, ...current.questions] }));
    setForm({ ...form, text: "", marks: "1" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, questions: current.questions.filter((q) => q.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Question Bank"
        subtitle="Reusable questions by subject, level and type."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add question</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Questions" value={db.questions.length} />
        <Stat label="Total marks" value={totalMarks} />
        <Stat label="Subjects covered" value={new Set(db.questions.map((q) => q.subjectId)).size} />
        <Stat label="Showing" value={rows.length} />
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Subject</label>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option>All</option>
                {db.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Level</label>
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option>All</option>
                {LEVELS.filter((l) => l !== "All").map((l) => <option key={l}>{l}</option>)}
              </select>
            </div>
          </div>
        </div>
        {rows.length === 0 ? <Empty text="No questions match this filter." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Subject</th><th>Level</th><th>Type</th><th>Question</th><th className="num">Marks</th><th /></tr></thead>
              <tbody>
                {rows.map((q) => (
                  <tr key={q.id}>
                    <td>{db.subjects.find((s) => s.id === q.subjectId)?.name ?? q.subjectId}</td>
                    <td>{q.level}</td>
                    <td><Badge tone={q.type === "Essay" ? "navy" : q.type === "Objective" ? "gold" : "neutral"}>{q.type}</Badge></td>
                    <td>{q.text}</td>
                    <td className="num">{q.marks}</td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(q.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add question" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <div className="form-row">
            <Field label="Subject">
              <select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })}>
                {db.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Level">
              <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as Question["level"] })}>
                {LEVELS.map((l) => <option key={l}>{l}</option>)}
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Type">
              <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as QuestionType })}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Marks"><input type="number" min={1} value={form.marks} onChange={(e) => setForm({ ...form, marks: e.target.value })} /></Field>
          </div>
          <Field label="Question"><textarea rows={4} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Comment Bank ---------------- */

const BANDS: CommentTemplate["band"][] = ["Excellent", "Good", "Average", "Weak"];

export function CommentBank() {
  const { db, user, update } = useStore();
  const [band, setBand] = useState("All");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ band: "Good" as CommentTemplate["band"], text: "" });
  const [error, setError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const [copyMsg, setCopyMsg] = useState("");

  async function aiDraft() {
    setAiBusy(true);
    setAiMsg("");
    const result = await draftComment(db, user!, form.band);
    setForm((current) => ({ ...current, text: result.value.text }));
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAiMsg(`Draft written with ${engine}. Check it before you save.${warning}`);
    setAiBusy(false);
  }

  const rows = db.comments.filter((c) => band === "All" || c.band === band);

  function add() {
    if (!form.text.trim()) {
      setError("Type the comment.");
      return;
    }
    const entry: CommentTemplate = { id: newId("cm"), band: form.band, text: form.text.trim() };
    update((current) => ({ ...current, comments: [...current.comments, entry] }));
    setForm({ ...form, text: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, comments: current.comments.filter((c) => c.id !== id) }));
  }

  async function copy(text: string) {
    setCopyMsg("");
    try {
      if (!navigator.clipboard) throw new Error("Clipboard is not available.");
      await navigator.clipboard.writeText(text);
      setCopyMsg("Comment copied.");
    } catch {
      // Some browsers block the clipboard. Try the older copy command instead.
      try {
        const box = document.createElement("textarea");
        box.value = text;
        box.setAttribute("readonly", "");
        box.style.position = "fixed";
        box.style.opacity = "0";
        document.body.appendChild(box);
        box.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(box);
        setCopyMsg(ok ? "Comment copied." : "Could not copy. Select the comment text and copy it by hand.");
      } catch {
        setCopyMsg("Could not copy. Select the comment text and copy it by hand.");
      }
    }
  }

  return (
    <>
      <PageHead
        title="Report Comment Bank"
        subtitle="Ready-made comments for report cards. Copy one and paste it on the report."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setAiMsg(""); setOpen(true); }}>Add comment</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Comments" value={db.comments.length} />
        {BANDS.map((b) => <Stat key={b} label={b} value={db.comments.filter((c) => c.band === b).length} />)}
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Band</label>
              <select value={band} onChange={(e) => setBand(e.target.value)}>
                <option>All</option>
                {BANDS.map((b) => <option key={b}>{b}</option>)}
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">{rows.length} comments</div>
          </div>
          {copyMsg ? <div className="muted" style={{ paddingBottom: 8 }}>{copyMsg}</div> : null}
        </div>
        {rows.length === 0 ? <Empty text="No comments in this band." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Band</th><th>Comment</th><th /></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td><Badge tone={c.band === "Excellent" ? "green" : c.band === "Good" ? "gold" : c.band === "Average" ? "navy" : "red"}>{c.band}</Badge></td>
                    <td>{c.text}</td>
                    <td className="num">
                      <span style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                        <button className="btn btn-sm" onClick={() => copy(c.text)}>Copy</button>
                        <button className="btn btn-sm" onClick={() => remove(c.id)}>Remove</button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add comment" error={error} onClose={() => { setOpen(false); setError(""); setAiMsg(""); }} footer={<><button className="btn" type="button" disabled={aiBusy} title="Write a comment for this band. Runs only when you click." onClick={() => void aiDraft()}>{aiBusy ? "Writing…" : "AI Draft"}</button><button className="btn" onClick={() => { setOpen(false); setError(""); setAiMsg(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          {aiMsg ? <div className="alert alert-info">{aiMsg}</div> : null}
          <Field label="Band">
            <select value={form.band} onChange={(e) => setForm({ ...form, band: e.target.value as CommentTemplate["band"] })}>
              {BANDS.map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
          <Field label="Comment"><textarea rows={4} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} autoFocus /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Store Requisitions ---------------- */

const STATUSES: RequisitionStatus[] = ["Pending", "Approved", "Issued", "Rejected"];

export function Requisitions() {
  const { db, user, update } = useStore();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("All");
  const [form, setForm] = useState({ item: "", quantity: "1", department: "Store", note: "" });
  const [error, setError] = useState("");

  const rows = db.requisitions.filter((r) => filter === "All" || r.status === filter);
  const pending = db.requisitions.filter((r) => r.status === "Pending").length;

  function add() {
    if (!form.item.trim()) {
      setError("Say what item you need.");
      return;
    }
    const quantity = Number(form.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      setError("Enter the quantity as a whole number of one or more.");
      return;
    }
    const entry: Requisition = {
      id: newId("rq"),
      date: todayISO(),
      item: form.item.trim(),
      quantity,
      requestedBy: user?.name ?? "Staff",
      department: form.department.trim() || "Store",
      status: "Pending",
      note: form.note.trim(),
    };
    update((current) => ({ ...current, requisitions: [entry, ...current.requisitions] }));
    setForm({ item: "", quantity: "1", department: "Store", note: "" });
    setOpen(false);
    setError("");
  }

  function setStatus(id: string, status: RequisitionStatus) {
    update((current) => ({ ...current, requisitions: current.requisitions.map((r) => (r.id === id ? { ...r, status } : r)) }));
  }

  function remove(id: string) {
    update((current) => ({ ...current, requisitions: current.requisitions.filter((r) => r.id !== id) }));
  }

  const canDecide = user?.role !== "teacher";

  return (
    <>
      <PageHead
        title="Store Requisitions"
        subtitle="Requests for items from the store, and their approval."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>New request</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Requests" value={db.requisitions.length} />
        <Stat label="Pending" value={pending} foot={<span className={pending ? "trend-down" : "trend-up"}>{pending ? "Waiting for approval" : "All decided"}</span>} />
        <Stat label="Approved" value={db.requisitions.filter((r) => r.status === "Approved").length} />
        <Stat label="Issued" value={db.requisitions.filter((r) => r.status === "Issued").length} />
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Status</label>
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option>All</option>
                {STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">{rows.length} lines</div>
          </div>
        </div>
        {rows.length === 0 ? <Empty text="No requests with this status." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Item</th><th className="num">Qty</th><th>From</th><th>Department</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td>
                      {r.item}
                      {r.note ? <small style={{ display: "block", color: "var(--ink-soft)" }}>{r.note}</small> : null}
                    </td>
                    <td className="num">{r.quantity}</td>
                    <td>{r.requestedBy}</td>
                    <td>{r.department}</td>
                    <td>
                      <Badge tone={r.status === "Issued" ? "green" : r.status === "Rejected" ? "red" : r.status === "Approved" ? "navy" : "amber"}>{r.status}</Badge>
                    </td>
                    <td className="num">
                      <span style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                        {canDecide && r.status === "Pending" ? <button className="btn btn-sm" onClick={() => setStatus(r.id, "Approved")}>Approve</button> : null}
                        {canDecide && r.status === "Approved" ? <button className="btn btn-sm" onClick={() => setStatus(r.id, "Issued")}>Issue</button> : null}
                        {canDecide && r.status === "Pending" ? <button className="btn btn-sm btn-danger" onClick={() => setStatus(r.id, "Rejected")}>Reject</button> : null}
                        <button className="btn btn-sm" onClick={() => remove(r.id)}>Remove</button>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="New request" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Send</button></>}>
          <Field label="Item"><input value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })} autoFocus placeholder="Chalk boxes" /></Field>
          <div className="form-row">
            <Field label="Quantity"><input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
            <Field label="Department"><input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></Field>
          </div>
          <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}
