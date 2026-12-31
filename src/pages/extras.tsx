import { useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, newId, sortClasses, studentsInClass, subjectsForClass, teacherClasses, todayISO } from "../lib/store";
import { draftHomework } from "../lib/workAI";
import { draftExamTimetable, fallbackExamPapers } from "../lib/timetableAI";
import type { ExamEntry, Homework, SchoolEvent, TransportRider, TransportRoute } from "../lib/types";
import { Badge, Bar, Card, CardHead, Empty, Field, Modal, PageHead, Stat, ClassOptions, plural } from "../components/ui";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/* ---------------- Exam Schedule ---------------- */

export function Exams() {
  const { db, user, update } = useStore();
  // Open on a class that sits papers, not on a KG class that sits none.
  const [classId, setClassId] = useState(() => db.exams[0]?.classId ?? defaultClassId(db, db.classes));
  const [open, setOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiNote, setAiNote] = useState("");
  const [aiForm, setAiForm] = useState({
    classId: db.exams[0]?.classId ?? defaultClassId(db, db.classes),
    startDate: todayISO(),
    days: "5",
    startTime: "08:30",
    duration: "90",
    venue: "Classroom",
    papersPerDay: "2",
  });
  const [form, setForm] = useState({
    classId: defaultClassId(db, db.classes),
    subjectId: db.subjects[0]?.id ?? "",
    date: todayISO(),
    start: "08:30",
    duration: "90",
    venue: "Classroom",
  });
  const [error, setError] = useState("");

  const rows = useMemo(
    () =>
      db.exams
        .filter((e) => e.classId === classId)
        .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
    [db.exams, classId]
  );
  const today = todayISO();
  const stillToSit = rows.filter((e) => e.date >= today).length;
  const venues = new Set(db.exams.map((e) => e.venue)).size;

  function add() {
    if (!form.subjectId || !form.date) {
      setError("Choose a subject and a date.");
      return;
    }
    if (db.classes.find((c) => c.id === form.classId)?.level === "KG") {
      setError("A KG class sits no written paper. Choose a Primary, Basic 7-9 or SHS class.");
      return;
    }
    const duration = Number(form.duration);
    if (!Number.isFinite(duration) || duration <= 0) {
      setError("Enter the duration in minutes as a number above zero.");
      return;
    }
    const entry: ExamEntry = {
      id: newId("exm"),
      classId: form.classId,
      subjectId: form.subjectId,
      date: form.date,
      start: form.start || "08:30",
      duration,
      venue: form.venue.trim() || "Classroom",
    };
    update((current) => ({ ...current, exams: [...current.exams, entry] }));
    setClassId(form.classId);
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, exams: current.exams.filter((e) => e.id !== id) }));
  }

  async function generateWithAI() {
    if (aiBusy) return;
    setAiError("");
    setAiNote("");
    const target = db.classes.find((c) => c.id === aiForm.classId);
    if (!target) {
      setAiError("Choose a class first.");
      return;
    }
    if (target.level === "KG") {
      setAiError("A KG class sits no written paper. Choose a Primary, Basic 7-9 or SHS class.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(aiForm.startDate)) {
      setAiError("Choose the first exam date.");
      return;
    }
    const subjects = subjectsForClass(db, aiForm.classId);
    if (!subjects.length) {
      setAiError("This class has no subjects yet. Add subjects to the class first.");
      return;
    }
    const days = Math.max(1, Math.min(15, Number(aiForm.days) || 5));
    const duration = Math.max(15, Math.min(300, Number(aiForm.duration) || 90));
    const papersPerDay = Math.max(1, Math.min(3, Number(aiForm.papersPerDay) || 2));
    const input = {
      subjects: subjects.map((s) => s.name),
      startDate: aiForm.startDate,
      days,
      startTime: aiForm.startTime || "08:30",
      duration,
      venue: aiForm.venue.trim() || "Classroom",
      papersPerDay,
    };
    setAiBusy(true);
    const result = await draftExamTimetable(db, user!, {
      className: target.name,
      ...input,
      fallback: fallbackExamPapers(input),
    });
    const byName = new Map(subjects.map((s) => [s.name.toLowerCase(), s.id]));
    const entries = result.value.papers
      .map((paper) => {
        const subjectId = byName.get(paper.subject.toLowerCase());
        return subjectId
          ? { id: newId("exm"), classId: aiForm.classId, subjectId, date: paper.date, start: paper.start, duration: paper.duration, venue: paper.venue }
          : null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    setAiBusy(false);
    if (!entries.length) {
      setAiError("The AI could not make a timetable. Try again.");
      return;
    }
    update((current) => ({
      ...current,
      // Replace the papers for this class from the start date, so a second run does not double the rows.
      exams: [...current.exams.filter((e) => !(e.classId === aiForm.classId && e.date >= aiForm.startDate)), ...entries],
    }));
    setClassId(aiForm.classId);
    setAiOpen(false);
    const engine = result.source === "live" ? "live AI" : "built-in planner";
    const warning = result.liveError ? " Live AI failed, so the built-in planner was used." : "";
    setAiNote(`${entries.length} papers arranged for ${target.name} with the ${engine}.${warning}${result.value.note ? ` ${result.value.note}` : ""}`);
  }

  return (
    <>
      <PageHead
        title="Examination Timetable"
        subtitle="The paper, date and room for each class."
        actions={
          <>
            <button className="btn" onClick={() => { setAiForm((current) => ({ ...current, classId })); setAiError(""); setAiNote(""); setAiOpen(true); }}>AI timetable</button>
            <button className="btn btn-primary" onClick={() => { setForm({ ...form, classId }); setError(""); setOpen(true); }}>Add paper</button>
          </>
        }
      />
      {aiNote ? <div className="alert alert-info">{aiNote}</div> : null}
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Papers this class" value={rows.length} />
        <Stat
          label="Papers still to sit"
          value={stillToSit}
          foot={<span>{stillToSit ? "Print and post the timetable" : "All done"}</span>}
        />
        <Stat label="Classes covered" value={new Set(db.exams.map((e) => e.classId)).size} />
        <Stat label="Rooms in use" value={venues} />
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={db.classes} />
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">{rows.length} papers</div>
          </div>
        </div>
        {rows.length === 0 ? <Empty text="No papers for this class yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Subject</th><th>Start</th><th className="num">Minutes</th><th>Room</th><th /></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td>{shortDate(e.date)}</td>
                    <td>{db.subjects.find((s) => s.id === e.subjectId)?.name ?? e.subjectId}</td>
                    <td>{e.start}</td>
                    <td className="num">{e.duration}</td>
                    <td>{e.venue}</td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(e.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add paper" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <div className="form-row">
            <Field label="Class">
              <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Subject">
              <select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })}>
                {db.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Start time"><input type="time" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field>
          </div>
          <div className="form-row">
            <Field label="Minutes"><input type="number" min={15} value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} /></Field>
            <Field label="Room"><input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}

      {aiOpen ? (
        <Modal
          title="AI examination timetable"
          error={aiError}
          onClose={() => { if (!aiBusy) { setAiOpen(false); setAiError(""); } }}
          footer={<>
            <button className="btn" disabled={aiBusy} onClick={() => { setAiOpen(false); setAiError(""); }}>Cancel</button>
            <button className="btn btn-primary" disabled={aiBusy} onClick={() => void generateWithAI()}>{aiBusy ? "Making timetable…" : "Make timetable with AI"}</button>
          </>}
        >
          <p className="muted" style={{ marginTop: 0 }}>
            AI arranges every subject for the class. It skips weekends and puts core subjects early. Papers for this class from the start date are replaced. Check the dates before you print.
          </p>
          <div className="form-row">
            <Field label="Class">
              <select value={aiForm.classId} onChange={(e) => setAiForm({ ...aiForm, classId: e.target.value })}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="First exam date"><input type="date" value={aiForm.startDate} onChange={(e) => setAiForm({ ...aiForm, startDate: e.target.value })} /></Field>
          </div>
          <div className="form-row">
            <Field label="School days to use" hint="Weekends are skipped."><input type="number" min={1} max={15} value={aiForm.days} onChange={(e) => setAiForm({ ...aiForm, days: e.target.value })} /></Field>
            <Field label="Papers in one day"><select value={aiForm.papersPerDay} onChange={(e) => setAiForm({ ...aiForm, papersPerDay: e.target.value })}><option value="1">1 paper</option><option value="2">2 papers</option><option value="3">3 papers</option></select></Field>
          </div>
          <div className="form-row">
            <Field label="First paper starts"><input type="time" value={aiForm.startTime} onChange={(e) => setAiForm({ ...aiForm, startTime: e.target.value })} /></Field>
            <Field label="Minutes per paper"><input type="number" min={15} max={300} value={aiForm.duration} onChange={(e) => setAiForm({ ...aiForm, duration: e.target.value })} /></Field>
          </div>
          <Field label="Venue"><input value={aiForm.venue} onChange={(e) => setAiForm({ ...aiForm, venue: e.target.value })} placeholder="Classroom or assembly hall" /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Homework Board ---------------- */

export function HomeworkBoard() {
  const { db, user, update } = useStore();
  const myTeacher = user?.role === "teacher" ? user.teacherId : undefined;
  const classes = sortClasses(teacherClasses(db, user!));

  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ classId: classes[0]?.id ?? "", subjectId: db.subjects[0]?.id ?? "", title: "", detail: "", dueDate: todayISO() });
  const [error, setError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");

  async function writeWithAI() {
    setAiBusy(true);
    setAiMsg("");
    const result = await draftHomework(db, user!, {
      classId: form.classId,
      subjectId: form.subjectId,
      title: form.title,
    });
    setForm((current) => ({ ...current, title: result.value.title, detail: result.value.detail }));
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAiMsg(`Draft written with ${engine}. Check it before you save.${warning}`);
    setAiBusy(false);
  }

  const rows = useMemo(
    () => db.homework.filter((h) => h.classId === classId).sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
    [db.homework, classId]
  );
  const today = todayISO();
  // Count the tasks of the class on show, so the tiles agree with the table.
  const late = rows.filter((h) => h.dueDate < today).length;

  function add() {
    if (!form.title.trim() || !form.classId) {
      setError("Give the homework a title.");
      return;
    }
    if (!form.dueDate) {
      setError("Choose a due date.");
      return;
    }
    const entry: Homework = {
      id: newId("hw"),
      classId: form.classId,
      subjectId: form.subjectId,
      title: form.title.trim(),
      detail: form.detail.trim(),
      assignedOn: todayISO(),
      dueDate: form.dueDate,
      teacherId: myTeacher ?? db.classes.find((c) => c.id === form.classId)?.teacherId ?? "",
    };
    update((current) => ({ ...current, homework: [entry, ...current.homework] }));
    setForm({ ...form, title: "", detail: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, homework: current.homework.filter((h) => h.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Homework Board"
        subtitle="What each class must do at home, and by when."
        actions={<button className="btn btn-primary" onClick={() => { setForm((f) => ({ ...f, classId: classes.some((c) => c.id === classId) ? classId : classes[0]?.id ?? "", dueDate: f.dueDate || todayISO() })); setError(""); setAiMsg(""); setOpen(true); }}>Set homework</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Tasks this class" value={rows.length} />
        <Stat label="Open tasks" value={rows.filter((h) => h.dueDate >= today).length} />
        <Stat label="Past due" value={late} foot={<span className={late ? "trend-down" : "trend-up"}>{late ? "Check who did not submit" : "All clear"}</span>} />
        <Stat label="Classes with work" value={new Set(db.homework.map((h) => h.classId)).size} />
      </div>

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">{rows.length} tasks</div>
          </div>
        </div>
        {rows.length === 0 ? <Empty text="No homework set for this class yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Due</th><th>Subject</th><th>Task</th><th>Set by</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((h) => (
                  <tr key={h.id}>
                    <td>{shortDate(h.dueDate)}</td>
                    <td>{db.subjects.find((s) => s.id === h.subjectId)?.name ?? h.subjectId}</td>
                    <td>
                      {h.title}
                      {h.detail ? <small style={{ display: "block", color: "var(--ink-soft)" }}>{h.detail}</small> : null}
                    </td>
                    <td>{db.teachers.find((t) => t.id === h.teacherId)?.name ?? "—"}</td>
                    <td><Badge tone={h.dueDate < today ? "red" : "green"}>{h.dueDate < today ? "Past due" : "Open"}</Badge></td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(h.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Set homework" error={error} onClose={() => { setOpen(false); setError(""); setAiMsg(""); }} footer={<><button className="btn" type="button" disabled={aiBusy} title="Write the homework title and instructions. Runs only when you click." onClick={() => void writeWithAI()}>{aiBusy ? "Writing…" : "AI Draft"}</button><button className="btn" onClick={() => { setOpen(false); setError(""); setAiMsg(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          {aiMsg ? <div className="alert alert-info">{aiMsg}</div> : null}
          <div className="form-row">
            <Field label="Class">
              <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <ClassOptions classes={classes} />
              </select>
            </Field>
            <Field label="Subject">
              <select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })}>
                {db.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Title"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus placeholder="Fractions worksheet" /></Field>
          <Field label="Instructions"><textarea rows={3} value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} placeholder="Questions 1 to 12. Show all working." /></Field>
          <Field label="Due date"><input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Transport Routes ---------------- */

export function Transport() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [form, setForm] = useState({ name: "", driver: "", phone: "", vehicle: "", seats: "30" });
  const [pick, setPick] = useState({ studentId: "", routeId: db.routes[0]?.id ?? "" });
  const [error, setError] = useState("");

  const pupils = classId ? studentsInClass(db, classId) : [];
  const ridersToday = db.riders.length;

  function addRoute() {
    if (!form.name.trim()) {
      setError("Give the route a name.");
      return;
    }
    const seats = Number(form.seats);
    if (!Number.isInteger(seats) || seats < 1) {
      setError("Enter the seats as a whole number of one or more.");
      return;
    }
    const entry: TransportRoute = {
      id: newId("rt"),
      name: form.name.trim(),
      driver: form.driver.trim() || "—",
      phone: form.phone.trim() || "—",
      vehicle: form.vehicle.trim() || "—",
      seats,
    };
    update((current) => ({ ...current, routes: [...current.routes, entry] }));
    setForm({ name: "", driver: "", phone: "", vehicle: "", seats: "30" });
    setOpen(false);
    setError("");
  }

  function assign() {
    const studentId = pick.studentId || pupils[0]?.id;
    if (!studentId || !pick.routeId) {
      setError("Choose a pupil and a route.");
      return;
    }
    const route = db.routes.find((r) => r.id === pick.routeId);
    const count = db.riders.filter((r) => r.routeId === pick.routeId && r.studentId !== studentId).length;
    if (route && count >= route.seats) {
      setError("This route is full. Choose another route.");
      return;
    }
    const entry: TransportRider = { studentId, routeId: pick.routeId };
    update((current) => ({
      ...current,
      riders: [...current.riders.filter((r) => r.studentId !== studentId), entry],
    }));
    setAssignOpen(false);
    setError("");
  }

  function removeRider(studentId: string) {
    update((current) => ({ ...current, riders: current.riders.filter((r) => r.studentId !== studentId) }));
  }

  return (
    <>
      <PageHead
        title="Transport Routes"
        subtitle="School buses, drivers and the pupils on each route."
        actions={<><button className="btn" onClick={() => { setError(""); setOpen(true); }}>Add route</button><button className="btn btn-primary" onClick={() => { setError(""); setPick({ ...pick, studentId: pupils[0]?.id ?? "" }); setAssignOpen(true); }}>Assign pupil</button></>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Routes" value={db.routes.length} />
        <Stat label="Seats" value={db.routes.reduce((sum, r) => sum + r.seats, 0)} />
        <Stat label="Pupils on a bus" value={ridersToday} />
        <Stat label="Fullest route" value={fullestRoute(db.routes, db.riders)} />
      </div>

      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Seat use" />
          <div className="card-body">
            {db.routes.map((r) => {
              const count = db.riders.filter((x) => x.routeId === r.id).length;
              return <Bar key={r.id} label={r.name.replace("Route ", "")} value={count} max={r.seats} gold />;
            })}
            {db.routes.length === 0 ? <p className="muted">No routes yet.</p> : null}
          </div>
        </Card>
        <Card>
          <CardHead title="Drivers" />
          <div className="card-body">
            {db.routes.map((r) => (
              <div key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
                <span>{r.driver}</span>
                <span className="muted">{r.phone} · {r.vehicle}</span>
              </div>
            ))}
            {db.routes.length === 0 ? <p className="muted">No drivers yet.</p> : null}
          </div>
        </Card>
      </div>

      <Card>
        <CardHead title="Routes" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Route</th><th>Driver</th><th>Vehicle</th><th className="num">Seats</th><th className="num">Pupils</th><th className="num">Free</th></tr></thead>
            <tbody>
              {db.routes.map((r) => {
                const count = db.riders.filter((x) => x.routeId === r.id).length;
                return (
                  <tr key={r.id}>
                    <td>{r.name}</td><td>{r.driver}</td><td>{r.vehicle}</td>
                    <td className="num">{r.seats}</td><td className="num">{count}</td>
                    <td className="num">{Math.max(0, r.seats - count)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="Pupils on a bus" action={<span className="muted">{plural(db.riders.length, "pupil")}</span>} />
        {db.riders.length === 0 ? <Empty text="No pupil is on a bus yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pupil</th><th>Class</th><th>Route</th><th /></tr></thead>
              <tbody>
                {db.riders.slice(0, 60).map((r) => {
                  const pupil = db.students.find((s) => s.id === r.studentId);
                  return (
                    <tr key={r.studentId}>
                      <td>{pupil?.name}</td>
                      <td>{classNameById(db, pupil?.classId)}</td>
                      <td>{db.routes.find((x) => x.id === r.routeId)?.name}</td>
                      <td className="num"><button className="btn btn-sm" onClick={() => removeRider(r.studentId)}>Take off</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add route" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={addRoute}>Add</button></>}>
          <Field label="Route name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus placeholder="Route E · Kpone" /></Field>
          <div className="form-row">
            <Field label="Driver"><input value={form.driver} onChange={(e) => setForm({ ...form, driver: e.target.value })} /></Field>
            <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          </div>
          <div className="form-row">
            <Field label="Vehicle number"><input value={form.vehicle} onChange={(e) => setForm({ ...form, vehicle: e.target.value })} placeholder="GT 1234-22" /></Field>
            <Field label="Seats"><input type="number" min={1} value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}

      {assignOpen ? (
        <Modal title="Assign pupil to a route" error={error} onClose={() => { setAssignOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setAssignOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={assign}>Assign</button></>}>
          <div className="form-row">
            <Field label="Class">
              <select value={classId} onChange={(e) => { const list = studentsInClass(db, e.target.value); setClassId(e.target.value); setPick({ ...pick, studentId: list[0]?.id ?? "" }); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Pupil">
              <select value={pick.studentId} onChange={(e) => setPick({ ...pick, studentId: e.target.value })}>
                {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Route">
            <select value={pick.routeId} onChange={(e) => setPick({ ...pick, routeId: e.target.value })}>
              {db.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <p className="muted" style={{ marginBottom: 0 }}>A pupil can be on one route only. The old route is replaced.</p>
        </Modal>
      ) : null}
    </>
  );
}

function fullestRoute(routes: TransportRoute[], riders: TransportRider[]): string {
  const scored = routes.map((r) => ({ name: r.name.replace("Route ", ""), use: riders.filter((x) => x.routeId === r.id).length / Math.max(1, r.seats) }));
  scored.sort((a, b) => b.use - a.use);
  return scored[0]?.name ?? "—";
}

/* ---------------- School Calendar ---------------- */

const KINDS: SchoolEvent["kind"][] = ["Term", "Exam", "Sports", "PTA", "Holiday", "Other"];

export function SchoolCalendar() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", date: todayISO(), kind: "Other" as SchoolEvent["kind"], note: "" });
  const [error, setError] = useState("");

  const today = todayISO();
  const coming = [...db.events].filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = [...db.events].filter((e) => e.date < today).sort((a, b) => b.date.localeCompare(a.date));

  function add() {
    if (!form.title.trim()) {
      setError("Give the event a name.");
      return;
    }
    const entry: SchoolEvent = {
      id: newId("ev"),
      title: form.title.trim(),
      date: form.date,
      kind: form.kind,
      note: form.note.trim(),
    };
    update((current) => ({ ...current, events: [...current.events, entry] }));
    setForm({ title: "", date: todayISO(), kind: "Other", note: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, events: current.events.filter((e) => e.id !== id) }));
  }

  const next = coming[0];

  return (
    <>
      <PageHead
        title="School Calendar"
        subtitle="Term dates, examinations, sports and meetings."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add event</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Events" value={db.events.length} />
        <Stat label="Coming up" value={coming.length} />
        <Stat label="Next event" value={next ? next.title : "—"} foot={<span>{next ? longDate(next.date) : ""}</span>} />
        <Stat label="Past events" value={past.length} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Coming up" action={<span className="muted">{plural(coming.length, "event")}</span>} />
        {coming.length === 0 ? <Empty text="No events coming up." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Event</th><th>Type</th><th>Note</th><th /></tr></thead>
              <tbody>
                {coming.map((e) => (
                  <tr key={e.id}>
                    <td>{longDate(e.date)}</td>
                    <td>{e.title}</td>
                    <td><Badge tone={e.kind === "Exam" ? "red" : e.kind === "Holiday" ? "amber" : e.kind === "Term" ? "navy" : "gold"}>{e.kind}</Badge></td>
                    <td>{e.note || "—"}</td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(e.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Past events" />
        {past.length === 0 ? <Empty text="No past events." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Event</th><th>Type</th><th>Note</th><th /></tr></thead>
              <tbody>
                {past.map((e) => (
                  <tr key={e.id}>
                    <td>{longDate(e.date)}</td>
                    <td>{e.title}</td>
                    <td><Badge tone="neutral">{e.kind}</Badge></td>
                    <td>{e.note || "—"}</td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(e.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add event" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Add</button></>}>
          <Field label="Event name"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></Field>
          <div className="form-row">
            <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Type">
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as SchoolEvent["kind"] })}>
                {KINDS.map((k) => <option key={k}>{k}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Note"><textarea rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}
