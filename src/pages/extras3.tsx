import { Fragment, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { downloadCSV, newId, todayISO } from "../lib/store";
import { UPLOAD_COLUMNS, UPLOAD_TEMPLATE_ROWS, normaliseQuestionText, parsePastQuestionUpload } from "../lib/pastQuestionUpload";
import type { UploadResult } from "../lib/pastQuestionUpload";
import { draftComment } from "../lib/workAI";
import type { CommentTemplate, Question, QuestionType, Requisition, RequisitionStatus } from "../lib/types";
import { Badge, Card, Empty, Field, Modal, PageHead, Stat } from "../components/ui";

/* ---------------- Question Bank ---------------- */

const TYPES: QuestionType[] = ["Objective", "Short answer", "Essay", "Practical"];
const LEVELS: Question["level"][] = ["All", "KG", "Primary", "JHS", "SHS"];
const EXAMS = ["All", "BECE", "WASSCE", "Mock"];
const PAGE_SIZE = 25;

/** A question with no topic is grouped under General. */
const groupOf = (q: Question) => q.topic?.trim() || "General";
const groupKey = (q: Question) => `${q.subjectId}|${groupOf(q)}`;

export function QuestionBank() {
  const navigate = useNavigate();
  const { db, rawDb, update, user } = useStore();
  const isDeveloper = user?.role === "developer";
  const [subjectId, setSubjectId] = useState("All");
  const [level, setLevel] = useState("All");
  const [exam, setExam] = useState("All");
  const [year, setYear] = useState("All");
  const [topic, setTopic] = useState("All");
  const [query, setQuery] = useState("");
  const [showAnswers, setShowAnswers] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subjectId: db.subjects[0]?.id ?? "", level: "Primary" as Question["level"], type: "Objective" as QuestionType, topic: "", text: "", marks: "1" });
  const [error, setError] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadText, setUploadText] = useState("");
  const [uploadMsg, setUploadMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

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
  const mockCount = useMemo(() => db.questions.filter((q) => q.exam === "Mock").length, [db.questions]);

  // Topics that fit the other filters. The Topic list changes with the subject.
  const topicOptions = useMemo(() => {
    const list = new Set<string>();
    for (const q of db.questions) {
      if (subjectId !== "All" && q.subjectId !== subjectId) continue;
      if (level !== "All" && q.level !== level) continue;
      if (exam !== "All" && q.exam !== exam) continue;
      if (year !== "All" && q.year !== year) continue;
      list.add(groupOf(q));
    }
    return [...list].sort((a, b) => a.localeCompare(b));
  }, [db.questions, subjectId, level, exam, year]);

  // Questions come out topic by topic: by subject, then by topic, objectives first.
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const typeOrder: Record<string, number> = { Objective: 0, "Short answer": 1, Practical: 2, Essay: 3 };
    const nameOf = (q: Question) => (subjectNames.get(q.subjectId) ?? q.subjectId).toLowerCase();
    const filtered = db.questions.filter((q) => {
      if (subjectId !== "All" && q.subjectId !== subjectId) return false;
      if (level !== "All" && q.level !== level) return false;
      if (exam !== "All" && q.exam !== exam) return false;
      if (year !== "All" && q.year !== year) return false;
      if (topic !== "All" && groupOf(q) !== topic) return false;
      if (needle) {
        const subject = subjectNames.get(q.subjectId) ?? q.subjectId;
        const hay = `${q.text} ${q.topic ?? ""} ${q.answer ?? ""} ${subject} ${q.year ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    return filtered.sort((a, b) => {
      const subjectDiff = nameOf(a).localeCompare(nameOf(b));
      if (subjectDiff !== 0) return subjectDiff;
      const topicDiff = groupOf(a).toLowerCase().localeCompare(groupOf(b).toLowerCase());
      if (topicDiff !== 0) return topicDiff;
      const typeDiff = (typeOrder[a.type] ?? 3) - (typeOrder[b.type] ?? 3);
      if (typeDiff !== 0) return typeDiff;
      const yearDiff = (b.year ?? "").localeCompare(a.year ?? "");
      if (yearDiff !== 0) return yearDiff;
      return a.text.localeCompare(b.text);
    });
  }, [db.questions, subjectId, level, exam, year, topic, query, subjectNames]);

  const groupCounts = useMemo(() => {
    const map = new Map<string, { total: number; objectives: number }>();
    for (const q of rows) {
      const key = groupKey(q);
      const entry = map.get(key) ?? { total: 0, objectives: 0 };
      entry.total += 1;
      if (q.type === "Objective") entry.objectives += 1;
      map.set(key, entry);
    }
    return map;
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const start = (current - 1) * PAGE_SIZE;
  const visible = rows.slice(start, start + PAGE_SIZE);

  // Topic headings for the rows on this page. A topic that runs on to the next
  // page gets its heading again at the top of that page.
  const groups = useMemo(() => {
    const out: { key: string; subject: string; topic: string; rows: Question[] }[] = [];
    for (const q of visible) {
      const key = groupKey(q);
      const last = out[out.length - 1];
      if (last && last.key === key) last.rows.push(q);
      else out.push({ key, subject: subjectLabel(q.subjectId), topic: groupOf(q), rows: [q] });
    }
    return out;
  }, [visible, subjectNames]);

  function examUrl(allQuestions: boolean): string {
    const params = new URLSearchParams();
    if (allQuestions) {
      params.set("exam", exam);
      params.set("subject", subjectId);
      if (topic !== "All") params.set("topic", topic);
      params.set("all", "1");
    } else {
      if (exam !== "All") params.set("exam", exam);
      if (subjectId !== "All") params.set("subject", subjectId);
      if (topic !== "All") params.set("topic", topic);
    }
    return `/exam-builder?${params.toString()}`;
  }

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
      ...(form.topic.trim() ? { topic: form.topic.trim() } : {}),
    };
    update((current) => ({ ...current, questions: [entry, ...current.questions] }));
    setForm({ ...form, topic: "", text: "", marks: "1" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, questions: current.questions.filter((q) => q.id !== id) }));
  }

  function loadUploadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setUploadText(String(reader.result ?? ""));
      setUploadMsg({ ok: true, text: `Loaded ${file.name}. Click "Upload questions" to check and add it.` });
    };
    reader.onerror = () => setUploadMsg({ ok: false, text: "Could not read the file. Try again." });
    reader.readAsText(file);
    if (uploadRef.current) uploadRef.current.value = "";
  }

  function uploadQuestions() {
    const text = uploadText.trim();
    if (!text) {
      setUploadMsg({ ok: false, text: "Choose a file or paste CSV rows first." });
      return;
    }
    let result: UploadResult;
    try {
      result = parsePastQuestionUpload(text, rawDb.subjects);
    } catch (err) {
      setUploadMsg({ ok: false, text: err instanceof Error ? err.message : "The file could not be read." });
      return;
    }
    const existing = new Set(db.questions.map((q) => `${q.subjectId}|${normaliseQuestionText(q.text)}`));
    const added: Question[] = [];
    let skipped = 0;
    for (const q of result.questions) {
      const key = `${q.subjectId}|${normaliseQuestionText(q.text)}`;
      if (existing.has(key)) {
        skipped += 1;
        continue;
      }
      existing.add(key);
      added.push({
        id: newId("pq"),
        subjectId: q.subjectId,
        level: q.level,
        type: q.type,
        text: q.text,
        marks: q.marks,
        exam: q.exam,
        ...(q.year ? { year: q.year } : {}),
        topic: q.topic,
        ...(q.answer ? { answer: q.answer } : {}),
      });
    }
    if (added.length) update((current) => ({ ...current, questions: [...added, ...current.questions] }));
    const parts: string[] = [];
    if (added.length) parts.push(`${added.length} question${added.length === 1 ? "" : "s"} added to the bank.`);
    if (skipped) parts.push(`${skipped} duplicate${skipped === 1 ? "" : "s"} skipped.`);
    const errCount = result.errors.length;
    if (errCount) parts.push(`${errCount} row${errCount === 1 ? "" : "s"} not added.`);
    if (!parts.length) parts.push("No questions were found in the file.");
    const shownErrors = result.errors.slice(0, 8).join(" ");
    const moreErrors = errCount > 8 ? ` And ${errCount - 8} more.` : "";
    setUploadMsg({
      ok: added.length > 0 || (skipped > 0 && errCount === 0),
      text: `${parts.join(" ")}${shownErrors ? ` ${shownErrors}${moreErrors}` : ""}`,
    });
    if (added.length) {
      setUploadText("");
      setTopic("All");
      setPage(1);
    }
  }

  return (
    <>
      <PageHead
        title="Question Bank"
        subtitle="Questions arranged topic by topic for every subject, with objective, written and practical questions for BECE, WASSCE and mock examinations."
        actions={<>
          <button className="btn" onClick={() => setShowAnswers((v) => !v)}>{showAnswers ? "Hide answers" : "Show answers"}</button>
          <button className="btn btn-primary" onClick={() => navigate(examUrl(false))}>Set exam / mock (AI)</button>
          <button className="btn" onClick={() => navigate(examUrl(true))}>Export / print</button>
          {isDeveloper ? <button className="btn" onClick={() => { setUploadMsg(null); setUploadOpen(true); }}>Upload past questions</button> : null}
          <button className="btn" onClick={() => { setError(""); setOpen(true); }}>Add question</button>
        </>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <Stat label="Questions" value={db.questions.length} />
        <Stat label="BECE" value={beceCount} foot="JHS questions" />
        <Stat label="WASSCE" value={wassceCount} foot="SHS questions" />
        <Stat label="Mock" value={mockCount} foot="Mock examination questions" />
        <Stat label="Showing" value={rows.length} foot={`${groupCounts.size} topics`} />
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Exam</label>
              <select value={exam} onChange={(e) => { setExam(e.target.value); setTopic("All"); setPage(1); }}>
                {EXAMS.map((x) => <option key={x}>{x}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Subject</label>
              <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setTopic("All"); setPage(1); }}>
                <option>All</option>
                {subjectOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Topic</label>
              <select value={topic} onChange={(e) => { setTopic(e.target.value); setPage(1); }}>
                <option>All</option>
                {topicOptions.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Level</label>
              <select value={level} onChange={(e) => { setLevel(e.target.value); setTopic("All"); setPage(1); }}>
                <option>All</option>
                {LEVELS.filter((l) => l !== "All").map((l) => <option key={l}>{l}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Year</label>
              <select value={year} onChange={(e) => { setYear(e.target.value); setTopic("All"); setPage(1); }}>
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
                {groups.map((group) => {
                  const counts = groupCounts.get(group.key) ?? { total: group.rows.length, objectives: 0 };
                  return (
                    <Fragment key={`${group.key}-${group.rows[0].id}`}>
                      <tr className="topic-row">
                        <td colSpan={showAnswers ? 9 : 8}>
                          <span>{group.subject} · {group.topic}</span>
                          <span className="muted" style={{ marginLeft: 10, fontWeight: 500 }}>
                            {counts.total} {counts.total === 1 ? "question" : "questions"} · {counts.objectives} objective
                          </span>
                        </td>
                      </tr>
                      {group.rows.map((q) => (
                        <tr key={q.id}>
                          <td>{q.exam ? <Badge tone={q.exam === "BECE" ? "gold" : q.exam === "Mock" ? "amber" : "navy"}>{q.exam}</Badge> : <Badge>School</Badge>}</td>
                          <td>{q.year ?? "—"}</td>
                          <td>{subjectLabel(q.subjectId)}</td>
                          <td>{q.level}</td>
                          <td><Badge tone={q.type === "Essay" ? "navy" : q.type === "Objective" ? "gold" : q.type === "Practical" ? "green" : "neutral"}>{q.type}</Badge></td>
                          <td>
                            {q.text}
                            {q.diagrams?.length ? (
                              <div className="q-diagrams">
                                {q.diagrams.map((src, i) => (
                                  <img key={i} src={src} alt={`Diagram ${i + 1} for this question`} />
                                ))}
                              </div>
                            ) : null}
                          </td>
                          {showAnswers ? <td>{q.answer ?? "—"}</td> : null}
                          <td className="num">{q.marks}</td>
                          <td className="num"><button className="btn btn-sm" onClick={() => remove(q.id)}>Remove</button></td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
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
          <Field label="Topic" hint="Used to group the question under its topic in the bank."><input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="e.g. Fractions" /></Field>
          <Field label="Question"><textarea rows={4} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} /></Field>
        </Modal>
      ) : null}

      {uploadOpen ? (
        <Modal
          title="Upload past questions"
          error={uploadMsg && !uploadMsg.ok ? uploadMsg.text : ""}
          onClose={() => { setUploadOpen(false); setUploadMsg(null); }}
          footer={<>
            <button className="btn" type="button" onClick={() => downloadCSV("past-questions-template.csv", [...UPLOAD_COLUMNS], UPLOAD_TEMPLATE_ROWS)}>Download CSV template</button>
            <button className="btn" onClick={() => { setUploadOpen(false); setUploadMsg(null); }}>Close</button>
            <button className="btn btn-primary" onClick={uploadQuestions}>Upload questions</button>
          </>}
        >
          <p className="muted" style={{ marginTop: 0 }}>
            Upload a CSV or JSON file of questions. Only the developer account sees this button.
            The columns are: Exam (BECE, WASSCE or Mock), Year, Subject, Level, Topic, Type (Objective, Short answer, Essay or Practical), Question, OptionA, OptionB, OptionC, OptionD, Answer, Marks.
          </p>
          <p className="muted">
            For an objective question, fill the options and put the correct letter (A to D) or the exact option text in Answer.
            For a written question, put the marking guide in Answer.
            Write the subject name, such as Mathematics or English Language. A question that already exists is skipped.
          </p>
          {uploadMsg && uploadMsg.ok ? <div className="alert alert-info">{uploadMsg.text}</div> : null}
          <Field label="Question file (CSV or JSON)">
            <input ref={uploadRef} type="file" accept=".csv,.json,text/csv,application/json" onChange={loadUploadFile} />
          </Field>
          <Field label="Or paste CSV or JSON rows" hint="The first row must be the column headings. Download the template to see the order.">
            <textarea rows={7} value={uploadText} onChange={(e) => setUploadText(e.target.value)} placeholder="Exam,Year,Subject,Level,Topic,Type,Question,OptionA,OptionB,OptionC,OptionD,Answer,Marks" />
          </Field>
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
