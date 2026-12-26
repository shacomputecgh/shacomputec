import { useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { newId, todayISO } from "../lib/store";
import { draftComment } from "../lib/workAI";
import type { CommentTemplate, Question, QuestionType, Requisition, RequisitionStatus } from "../lib/types";
import { Badge, Card, Empty, Field, Modal, PageHead, Stat } from "../components/ui";

/* ---------------- Question Bank ---------------- */

const TYPES: QuestionType[] = ["Objective", "Short answer", "Essay"];
const LEVELS: Question["level"][] = ["All", "KG", "Primary", "JHS", "SHS"];
const EXAMS = ["All", "BECE", "WASSCE"];
const PAGE_SIZE = 25;

export function QuestionBank() {
  const { db, rawDb, update } = useStore();
  const [subjectId, setSubjectId] = useState("All");
  const [level, setLevel] = useState("All");
  const [exam, setExam] = useState("All");
  const [year, setYear] = useState("All");
  const [query, setQuery] = useState("");
  const [showAnswers, setShowAnswers] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subjectId: db.subjects[0]?.id ?? "", level: "Primary" as Question["level"], type: "Objective" as QuestionType, text: "", marks: "1" });
  const [error, setError] = useState("");

  // The question bank covers both levels, so subject names come from the full school list.
  const subjectNames = useMemo(() => new Map(rawDb.subjects.map((s) => [s.id, s.name])), [rawDb.subjects]);
  const subjectLabel = (id: string) => subjectNames.get(id) ?? id;
  const questionSubjects = useMemo(() => new Set(db.questions.map((q) => q.subjectId)), [db.questions]);
  const subjectOptions = useMemo(
    () => rawDb.subjects.filter((s) => questionSubjects.has(s.id)),
    [rawDb.subjects, questionSubjects]
  );
  const years = useMemo(
    () => [...new Set(db.questions.map((q) => q.year).filter((y): y is string => Boolean(y)))].sort().reverse(),
    [db.questions]
  );
  const beceCount = useMemo(() => db.questions.filter((q) => q.exam === "BECE").length, [db.questions]);
  const wassceCount = useMemo(() => db.questions.filter((q) => q.exam === "WASSCE").length, [db.questions]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return db.questions.filter((q) => {
      if (subjectId !== "All" && q.subjectId !== subjectId) return false;
      if (level !== "All" && q.level !== level) return false;
      if (exam !== "All" && q.exam !== exam) return false;
      if (year !== "All" && q.year !== year) return false;
      if (needle) {
        const subject = subjectNames.get(q.subjectId) ?? q.subjectId;
        const hay = `${q.text} ${q.topic ?? ""} ${q.answer ?? ""} ${subject} ${q.year ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [db.questions, subjectId, level, exam, year, query, subjectNames]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const start = (current - 1) * PAGE_SIZE;
  const visible = rows.slice(start, start + PAGE_SIZE);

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
        subtitle="Reusable questions with a standard bank of more than 500 BECE and WASSCE past questions and answers."
        actions={<>
          <button className="btn" onClick={() => setShowAnswers((v) => !v)}>{showAnswers ? "Hide answers" : "Show answers"}</button>
          <button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add question</button>
        </>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Questions" value={db.questions.length} />
        <Stat label="BECE" value={beceCount} foot="JHS past questions" />
        <Stat label="WASSCE" value={wassceCount} foot="SHS past questions" />
        <Stat label="Showing" value={rows.length} />
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Exam</label>
              <select value={exam} onChange={(e) => { setExam(e.target.value); setPage(1); }}>
                {EXAMS.map((x) => <option key={x}>{x}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Subject</label>
              <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setPage(1); }}>
                <option>All</option>
                {subjectOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Level</label>
              <select value={level} onChange={(e) => { setLevel(e.target.value); setPage(1); }}>
                <option>All</option>
                {LEVELS.filter((l) => l !== "All").map((l) => <option key={l}>{l}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Year</label>
              <select value={year} onChange={(e) => { setYear(e.target.value); setPage(1); }}>
                <option>All</option>
                {years.map((y) => <option key={y}>{y}</option>)}
              </select>
            </div>
            <div className="field" style={{ flex: 1, minWidth: 200 }}>
              <label>Search</label>
              <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Question, topic or keyword" />
            </div>
          </div>
        </div>
        {rows.length === 0 ? <Empty text="No questions match this filter." /> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Exam</th><th>Year</th><th>Subject</th><th>Level</th><th>Type</th><th>Question</th>
                  {showAnswers ? <th>Answer</th> : null}
                  <th className="num">Marks</th><th />
                </tr>
              </thead>
              <tbody>
                {visible.map((q) => (
                  <tr key={q.id}>
                    <td>{q.exam ? <Badge tone={q.exam === "BECE" ? "gold" : "navy"}>{q.exam}</Badge> : <Badge>School</Badge>}</td>
                    <td>{q.year ?? "—"}</td>
                    <td>{subjectLabel(q.subjectId)}</td>
                    <td>{q.level}</td>
                    <td><Badge tone={q.type === "Essay" ? "navy" : q.type === "Objective" ? "gold" : "neutral"}>{q.type}</Badge></td>
                    <td>
                      {q.text}
                      {q.topic ? <small style={{ display: "block", color: "var(--ink-soft)" }}>{q.topic}</small> : null}
                    </td>
                    {showAnswers ? <td>{q.answer ?? "—"}</td> : null}
                    <td className="num">{q.marks}</td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(q.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > PAGE_SIZE ? (
          <div className="card-body" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", paddingTop: 10, paddingBottom: 10 }}>
            <span className="muted">Page {current} of {totalPages} · showing {start + 1}–{Math.min(start + PAGE_SIZE, rows.length)} of {rows.length}</span>
            <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <button className="btn btn-sm" disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button>
              <button className="btn btn-sm" disabled={current >= totalPages} onClick={() => setPage(current + 1)}>Next</button>
            </span>
          </div>
        ) : null}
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
