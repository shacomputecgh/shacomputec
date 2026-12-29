import { useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import {
  attendanceRate,
  balanceFor,
  classAverage,
  classNameById,
  collectedFor,
  defaultClassId,
  expectedFor,
  formatPercent,
  money,
  newId,
  paidFor,
  studentsInClass,
  todayISO,
} from "../lib/store";
import { printPage, savePagePdf } from "../lib/pdf";
import DeveloperFooter from "../components/DeveloperFooter";
import type { Dropout, StaffMeeting } from "../lib/types";
import { Bar, Card, CardHead, Empty, Field, Modal, PageHead, Stat, ClassOptions, plural } from "../components/ui";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/* ---------------- Situational report ---------------- */

export function SituationalReport() {
  const { db } = useStore();
  const term = db.school.term;
  const active = db.students.filter((s) => s.active);
  const ids = active.map((s) => s.id);

  const attendance = attendanceRate(db, ids);
  const graded = active.filter((s) => db.scores.some((x) => x.studentId === s.id && x.term === term)).length;
  const schoolAverage = (() => {
    const rows = db.classes.map((c) => classAverage(db, c.id, term)).filter((n) => n > 0);
    return rows.length ? rows.reduce((sum, n) => sum + n, 0) / rows.length : 0;
  })();

  const collected = collectedFor(db, term);
  const expected = expectedFor(db, term);
  const feeRate = expected ? (collected / expected) * 100 : 0;
  const pendingReq = db.requisitions.filter((r) => r.status === "Pending").length;
  const examsToCome = db.exams.filter((e) => e.date >= todayISO()).length;
  const lateExams = examsToCome;
  const onLeave = db.leave.filter((l) => l.status === "Approved" && l.end >= todayISO()).length;

  const levels = [
    { name: "KG", ids: db.classes.filter((c) => c.level === "KG").map((c) => c.id) },
    { name: "Primary", ids: db.classes.filter((c) => c.level === "Primary").map((c) => c.id) },
    { name: "Basic 7-9", ids: db.classes.filter((c) => c.level === "Basic").map((c) => c.id) },
    { name: "SHS", ids: db.classes.filter((c) => c.level === "SHS").map((c) => c.id) },
  ].filter((g) => g.ids.length > 0).map((g) => ({ ...g, count: active.filter((s) => g.ids.includes(s.classId)).length }));

  const watch: string[] = [];
  if (graded < active.length)
    watch.push(`${plural(active.length - graded, "pupil")} ${active.length - graded === 1 ? "has" : "have"} no score for term ${term}.`);
  if (feeRate < 90) {
    const unpaid = active.filter((s) => paidFor(db, s.id, term) === 0 && balanceFor(db, s, term) > 0).length;
    watch.push(`Fee collection is at ${formatPercent(feeRate)}. ${plural(unpaid, "pupil")} ${unpaid === 1 ? "has" : "have"} paid nothing.`);
  }
  if (attendance < 90) watch.push(`Attendance is below 90%. Call the guardians of pupils with low attendance.`);
  if (pendingReq > 0) watch.push(`${pendingReq} store requests wait for approval.`);
  if (db.dropouts.length > 0) watch.push(`${plural(db.dropouts.length, "pupil")} left the school this term.`);
  if (lateExams > 0) watch.push(`${lateExams} examination papers are still to come. Print the timetable.`);

  return (
    <>
      <PageHead
        title="Situational Report"
        subtitle="A short report on the school right now. Print it for a meeting or the circuit office."
        actions={
          <div className="actions no-print">
            <button className="btn" onClick={() => void savePagePdf("situational-sheet", "Situational-report.pdf")}>
              Download PDF
            </button>
            <button className="btn btn-primary" onClick={printPage}>
              Print report
            </button>
          </div>
        }
      />
      <div id="situational-sheet">
      <Card style={{ marginBottom: 16 }}>
        <div className="card-body">
          <h2 style={{ marginTop: 0, marginBottom: 4 }}>{db.school.name}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {db.school.address} · Term {term} · {db.school.academicYear} · Report made on {longDate(todayISO())}
          </p>
        </div>
      </Card>

      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Pupils on roll" value={active.length} foot={<span>{plural(db.classes.length, "class")}</span>} />
        <Stat label="Attendance" value={formatPercent(attendance)} />
        <Stat label="Pupils with scores" value={`${graded} / ${active.length}`} />
        <Stat label="School average" value={schoolAverage ? schoolAverage.toFixed(1) : "—"} />
      </div>

      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Fees collected" value={money(collected)} foot={<span>{formatPercent(feeRate)} of {money(expected)}</span>} />
        <Stat label="Staff on leave" value={onLeave} />
        <Stat label="Store requests pending" value={pendingReq} />
        <Stat label="Exam papers to come" value={examsToCome} />
      </div>

      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Enrolment by level" />
          <div className="card-body">
            {levels.map((l) => <Bar key={l.name} label={l.name} value={l.count} max={Math.max(...levels.map((x) => x.count), 1)} gold />)}
            <p className="muted" style={{ marginBottom: 0 }}>Active pupils only. {plural(db.students.length - active.length, "pupil")} {db.students.length - active.length === 1 ? "is" : "are"} marked as left.</p>
          </div>
        </Card>
        <Card>
          <CardHead title="What needs attention" />
          <div className="card-body">
            {watch.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nothing needs attention now.</p> : (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {watch.map((w) => <li key={w} style={{ marginBottom: 6 }}>{w}</li>)}
              </ul>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHead title="Classes at a glance" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Class</th><th>Class teacher</th><th className="num">Pupils</th><th className="num">Average</th><th className="num">Paid</th></tr></thead>
            <tbody>
              {db.classes.map((c) => {
                const pupils = studentsInClass(db, c.id);
                const paid = pupils.filter((s) => db.payments.some((p) => p.studentId === s.id && p.term === term)).length;
                return (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td>{db.teachers.find((t) => t.id === c.teacherId)?.name ?? "—"}</td>
                    <td className="num">{pupils.length}</td>
                    <td className="num">{classAverage(db, c.id, term) > 0 ? classAverage(db, c.id, term).toFixed(1) : "—"}</td>
                    <td className="num">{paid} / {pupils.length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- Dropouts ---------------- */

export function Dropouts() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [form, setForm] = useState({ studentId: "", date: todayISO(), reason: "", destination: "", note: "" });
  const [error, setError] = useState("");

  const pupils = classId ? studentsInClass(db, classId) : [];
  const rows = useMemo(() => [...db.dropouts].sort((a, b) => b.date.localeCompare(a.date)), [db.dropouts]);
  const yearStart = db.school.academicYear.match(/\d{4}/)?.[0] ?? String(new Date().getFullYear());
  const thisTerm = db.dropouts.filter((d) => d.date >= `${yearStart}-09-01`).length;

  function add() {
    const studentId = form.studentId || pupils[0]?.id;
    if (!studentId || !form.reason.trim()) {
      setError("Choose a pupil and give a reason.");
      return;
    }
    const entry: Dropout = {
      id: newId("dp"),
      studentId,
      date: form.date || todayISO(),
      reason: form.reason.trim(),
      destination: form.destination.trim() || "—",
      note: form.note.trim(),
    };
    update((current) => ({
      ...current,
      dropouts: [entry, ...current.dropouts],
      students: current.students.map((s) => (s.id === studentId ? { ...s, active: false } : s)),
    }));
    setForm({ studentId: "", date: todayISO(), reason: "", destination: "", note: "" });
    setOpen(false);
    setError("");
  }

  function restore(id: string, studentId: string) {
    update((current) => ({
      ...current,
      dropouts: current.dropouts.filter((d) => d.id !== id),
      students: current.students.map((s) => (s.id === studentId ? { ...s, active: true } : s)),
    }));
  }

  return (
    <>
      <PageHead
        title="Dropouts Register"
        subtitle="Pupils who left the school, why they left and where they went."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setForm({ ...form, studentId: pupils[0]?.id ?? "" }); setOpen(true); }}>Record a dropout</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Pupils who left" value={db.dropouts.length} />
        <Stat label="Still on roll" value={db.students.filter((s) => s.active).length} />
        <Stat label="Sent records away" value={db.dropouts.filter((d) => d.destination !== "—").length} />
        <Stat label="This year" value={thisTerm} />
      </div>

      <Card>
        <CardHead title="Register" />
        {rows.length === 0 ? <Empty text="No pupil has left the school." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Pupil</th><th>Class</th><th>Reason</th><th>Went to</th><th>Note</th><th /></tr></thead>
              <tbody>
                {rows.map((d) => {
                  const pupil = db.students.find((s) => s.id === d.studentId);
                  return (
                    <tr key={d.id}>
                      <td>{shortDate(d.date)}</td>
                      <td>{pupil?.name ?? "—"}</td>
                      <td>{classNameById(db, pupil?.classId)}</td>
                      <td>{d.reason}</td>
                      <td>{d.destination}</td>
                      <td>{d.note || "—"}</td>
                      <td className="num"><button className="btn btn-sm" onClick={() => restore(d.id, d.studentId)}>Put back</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="Note" />
        <div className="card-body">
          <p className="muted" style={{ margin: 0 }}>
            A pupil in this register is marked as left, so the class count and the pass rate drop by one. Press <b>Put back</b> to return the pupil to the class.
          </p>
        </div>
      </Card>

      {open ? (
        <Modal title="Record a dropout" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <div className="form-row">
            <Field label="Class">
              <select value={classId} onChange={(e) => { const list = studentsInClass(db, e.target.value); setClassId(e.target.value); setForm({ ...form, studentId: list[0]?.id ?? "" }); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Pupil">
              <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Went to"><input value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })} placeholder="Another school or town" /></Field>
          </div>
          <Field label="Reason"><input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} autoFocus /></Field>
          <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Staff meetings ---------------- */

export function StaffMeetings() {
  const { db, user, update } = useStore();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", date: todayISO(), chair: user?.name ?? "", attendees: "All teaching staff", agenda: "", minutes: "" });
  const [error, setError] = useState("");

  const rows = useMemo(() => [...db.staffMeetings].sort((a, b) => b.date.localeCompare(a.date)), [db.staffMeetings]);

  function add() {
    if (!form.title.trim()) {
      setError("Give the meeting a title.");
      return;
    }
    const entry: StaffMeeting = {
      id: newId("sm"),
      title: form.title.trim(),
      date: form.date || todayISO(),
      chair: form.chair.trim() || "—",
      attendees: form.attendees.trim(),
      agenda: form.agenda.trim(),
      minutes: form.minutes.trim(),
    };
    update((current) => ({ ...current, staffMeetings: [entry, ...current.staffMeetings] }));
    setForm({ title: "", date: todayISO(), chair: user?.name ?? "", attendees: "All teaching staff", agenda: "", minutes: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, staffMeetings: current.staffMeetings.filter((m) => m.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Staff Meetings"
        subtitle="Meeting notes, agenda and the decisions taken."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add meeting</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Meetings" value={db.staffMeetings.length} />
        <Stat label="This month" value={db.staffMeetings.filter((m) => m.date.slice(0, 7) === todayISO().slice(0, 7)).length} />
        <Stat label="Latest" value={rows[0] ? shortDate(rows[0].date) : "—"} foot={<span>{rows[0]?.title ?? ""}</span>} />
        <Stat label="Chairs" value={new Set(db.staffMeetings.map((m) => m.chair)).size} />
      </div>

      {rows.length === 0 ? <Card><Empty text="No meetings recorded." /></Card> : (
        <div style={{ display: "grid", gap: 12 }}>
          {rows.map((m) => {
            const isOpen = selected === m.id;
            return (
              <Card key={m.id}>
                <div className="card-body">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                    <div>
                      <h3 style={{ margin: 0 }}>{m.title}</h3>
                      <p className="muted" style={{ margin: "4px 0 0" }}>
                        {longDate(m.date)} · Chair: {m.chair} · {m.attendees || "—"}
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="btn btn-sm" onClick={() => setSelected(isOpen ? null : m.id)}>{isOpen ? "Hide" : "Open"}</button>
                      <button className="btn btn-sm btn-danger" onClick={() => remove(m.id)}>Remove</button>
                    </div>
                  </div>
                  {isOpen ? (
                    <div style={{ marginTop: 12 }}>
                      <h4 style={{ marginBottom: 4 }}>Agenda</h4>
                      <p style={{ marginTop: 0 }}>{m.agenda || "—"}</p>
                      <h4 style={{ marginBottom: 4 }}>Notes and decisions</h4>
                      <p style={{ marginTop: 0, marginBottom: 0 }}>{m.minutes || "—"}</p>
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {open ? (
        <Modal title="Add meeting" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <Field label="Title"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></Field>
          <div className="form-row">
            <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Chair"><input value={form.chair} onChange={(e) => setForm({ ...form, chair: e.target.value })} /></Field>
          </div>
          <Field label="Who came"><input value={form.attendees} onChange={(e) => setForm({ ...form, attendees: e.target.value })} /></Field>
          <Field label="Agenda"><textarea rows={2} value={form.agenda} onChange={(e) => setForm({ ...form, agenda: e.target.value })} /></Field>
          <Field label="Notes and decisions"><textarea rows={3} value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}
