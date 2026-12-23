import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, subjectsForClass, teacherClasses } from "../lib/store";
import { DAYS, PERIODS } from "../lib/types";
import { Badge, Card, CardHead, PageHead, ClassOptions, plural } from "../components/ui";

const slotKey = (day: string, period: number) => `${day}-${period}`;

export default function Timetable() {
  const { db, user, update } = useStore();
  const classes = teacherClasses(db, user!);
  const canEdit = user!.role !== "teacher";
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  // Edits wait here until the user presses Save timetable.
  const [draft, setDraft] = useState<Record<string, string>>({});

  const subjects = subjectsForClass(db, classId);
  const className = classNameById(db, classId, "Class");

  function entry(day: string, period: number) {
    return db.timetable.find((e) => e.classId === classId && e.day === day && e.period === period);
  }

  const savedValue = (day: string, period: number) => entry(day, period)?.subjectId ?? "";
  const valueOf = (day: string, period: number) => {
    const key = slotKey(day, period);
    return draft[key] !== undefined ? draft[key] : savedValue(day, period);
  };
  const slots = DAYS.flatMap((day) => PERIODS.map((period) => ({ day, period })));
  const changed = editing ? slots.filter((s) => valueOf(s.day, s.period) !== savedValue(s.day, s.period)) : [];

  function startEditing() {
    const next: Record<string, string> = {};
    for (const s of slots) next[slotKey(s.day, s.period)] = savedValue(s.day, s.period);
    setDraft(next);
    setMessage("");
    setEditing(true);
  }

  function stopEditing() {
    setEditing(false);
    setDraft({});
  }

  function save() {
    if (!changed.length) {
      setMessage("Nothing to save.");
      return;
    }
    const keys = new Set(changed.map((s) => slotKey(s.day, s.period)));
    // The same teacher cannot be in two classes in the same period.
    for (const s of changed) {
      const subjectId = valueOf(s.day, s.period);
      if (!subjectId) continue;
      const myTeacherId = db.assignments.find((a) => a.classId === classId && a.subjectId === subjectId)?.teacherId;
      if (!myTeacherId) continue;
      const other = db.timetable.find((e) => {
        if (e.classId === classId || e.day !== s.day || e.period !== s.period) return false;
        return db.assignments.find((a) => a.classId === e.classId && a.subjectId === e.subjectId)?.teacherId === myTeacherId;
      });
      if (other) {
        const teacherName = db.teachers.find((t) => t.id === myTeacherId)?.name ?? "This teacher";
        const otherClass = classNameById(db, other.classId, "another class");
        const otherSubject = db.subjects.find((x) => x.id === other.subjectId)?.name ?? "another subject";
        setMessage(`${teacherName} already teaches ${otherSubject} in ${otherClass} on ${s.day} period ${s.period}. Pick another period or subject.`);
        return;
      }
    }
    update((current) => {
      const keep = current.timetable.filter((e) => !(e.classId === classId && keys.has(slotKey(e.day, e.period))));
      const fresh = changed
        .filter((s) => valueOf(s.day, s.period))
        .map((s) => ({ classId, day: s.day, period: s.period, subjectId: valueOf(s.day, s.period) }));
      return { ...current, timetable: [...keep, ...fresh] };
    });
    setMessage(`Timetable saved for ${className}. ${changed.length} ${changed.length === 1 ? "period" : "periods"} changed.`);
    stopEditing();
  }

  const teacher = db.teachers.find((t) => t.id === db.classes.find((c) => c.id === classId)?.teacherId);

  return (
    <>
      <PageHead
        title="Timetable"
        subtitle="Weekly periods for each class."
        actions={
          canEdit ? (
            editing ? (
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn" onClick={stopEditing}>Cancel</button>
                <button className="btn btn-primary" onClick={save} disabled={!changed.length}>
                  Save timetable{changed.length ? ` (${changed.length})` : ""}
                </button>
              </div>
            ) : (
              <button className="btn" onClick={startEditing}>Edit timetable</button>
            )
          ) : undefined
        }
      />

      {message ? (
        <div className="alert alert-info" onClick={() => setMessage("")} role="button" style={{ cursor: "pointer" }}>
          {message} <span className="muted">(click to close)</span>
        </div>
      ) : null}

      {editing && changed.length ? (
        <div className="alert alert-info">
          {changed.length} {changed.length === 1 ? "period is" : "periods are"} changed. Press <b>Save timetable</b> to keep the changes.
        </div>
      ) : null}

      <Card>
        <CardHead
          title={`${className} · Term ${db.school.term}`}
          action={
            <span className="muted">
              Class teacher: {teacher?.name ?? "not assigned"} {editing ? <Badge tone="amber">Editing</Badge> : null}
            </span>
          }
        />
        <div className="card-body">
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select
                value={classId}
                disabled={editing}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setMessage("");
                }}
              >
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">
              {plural(subjects.length, "subject")} for this class
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 90 }}>Period</th>
                  {DAYS.map((day) => (
                    <th key={day}>{day}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERIODS.map((period) => (
                  <tr key={period}>
                    <td style={{ fontWeight: 600 }}>
                      {period}
                      <small style={{ display: "block", color: "var(--ink-soft)", fontWeight: 400, fontSize: 11 }}>
                        {period === 4 ? "Break after" : period === 1 ? "8 am" : ""}
                      </small>
                    </td>
                    {DAYS.map((day) => {
                      const value = valueOf(day, period);
                      const isChanged = editing && value !== savedValue(day, period);
                      return (
                        <td key={day} style={{ minWidth: 140, background: isChanged ? "var(--gold-100)" : undefined }}>
                          {editing ? (
                            <select
                              value={value}
                              onChange={(e) => setDraft({ ...draft, [slotKey(day, period)]: e.target.value })}
                              aria-label={`${day} period ${period}`}
                            >
                              <option value="">— Free —</option>
                              {subjects.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                            </select>
                          ) : value ? (
                            db.subjects.find((s) => s.id === value)?.name ?? "—"
                          ) : (
                            <span className="muted">Free</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            {editing
              ? "Pick a subject in each period, then press Save timetable. Cancel keeps the old timetable."
              : "Press Edit timetable to change a period. Teachers open this page read-only for their own classes."}
          </p>
        </div>
      </Card>
    </>
  );
}
