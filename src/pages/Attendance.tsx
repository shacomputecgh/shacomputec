import { useEffect, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, studentsInClass, teacherClasses, todayISO } from "../lib/store";
import type { AttendanceStatus } from "../lib/types";
import { draftAttendanceSummary } from "../lib/workAI";
import { Avatar, Card, CardHead, Empty, PageHead, ClassOptions } from "../components/ui";

export default function Attendance() {
  const { db, user, update } = useStore();
  const classes = teacherClasses(db, user!);
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [date, setDate] = useState(todayISO());
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [saved, setSaved] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");

  async function writeSummary() {
    if (!classId) return;
    setAiBusy(true);
    setAiMsg("");
    const result = await draftAttendanceSummary(db, user!, { classId, date });
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAiMsg(`${result.value.text} (${engine}).${warning}`);
    setAiBusy(false);
  }

  const pupils = classId ? studentsInClass(db, classId) : [];

  useEffect(() => {
    const next: Record<string, AttendanceStatus> = {};
    for (const p of pupils) {
      next[p.id] = db.attendance.find((a) => a.studentId === p.id && a.date === date)?.status ?? "present";
    }
    setMarks(next);
    setSaved(false);
    // Reload the register only when the class or date changes; not on every save.
  }, [classId, date, pupils.length]);

  const counts = {
    present: pupils.filter((p) => marks[p.id] === "present").length,
    late: pupils.filter((p) => marks[p.id] === "late").length,
    absent: pupils.filter((p) => marks[p.id] === "absent").length,
  };

  // Saturday (6) and Sunday (0) are not school days, so no register is kept.
  const weekday = date ? new Date(`${date}T00:00:00`).getDay() : NaN;
  const schoolDay = Boolean(date) && weekday !== 0 && weekday !== 6;
  const longDate = date
    ? new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";

  function save() {
    update((current) => {
      const ids = new Set(pupils.map((p) => p.id));
      const kept = current.attendance.filter((a) => !(a.date === date && ids.has(a.studentId)));
      const fresh = pupils.map((p) => ({ studentId: p.id, date, status: marks[p.id] ?? "present" }));
      return { ...current, attendance: [...kept, ...fresh] };
    });
    setSaved(true);
  }

  const recent = Array.from(new Set(db.attendance.filter((a) => pupils.some((p) => p.id === a.studentId)).map((a) => a.date)))
    .sort()
    .reverse()
    .slice(0, 5);

  return (
    <>
      <PageHead title="Attendance" subtitle="Take the daily register. Sunday and Saturday are not school days." />

      <Card style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => { setClassId(e.target.value); setAiMsg(""); }}>
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div className="field">
              <label>Date</label>
              <input type="date" value={date} onChange={(e) => { setDate(e.target.value); setAiMsg(""); }} max={todayISO()} />
            </div>
            <div style={{ paddingBottom: 4, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                className="btn"
                disabled={!pupils.length || !schoolDay}
                onClick={() => setMarks(Object.fromEntries(pupils.map((p) => [p.id, "present" as AttendanceStatus])))}
              >
                Mark all present
              </button>
              <button
                className="btn"
                type="button"
                disabled={!pupils.length || aiBusy}
                title="Write a short summary from this class's attendance records. Runs only when you click."
                onClick={() => void writeSummary()}
              >
                {aiBusy ? "Writing…" : "AI Summary"}
              </button>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 4 }}>
              <button className="btn btn-primary" onClick={save} disabled={!pupils.length || !schoolDay}>
                Save register
              </button>
            </div>
          </div>
        </div>
      </Card>

      {schoolDay ? null : (
        <div className="alert alert-info">
          {date ? `${longDate} is not a school day. There is no register to keep for this day.` : "Choose a date first."}
        </div>
      )}

      {aiMsg ? <div className="alert alert-info">{aiMsg}</div> : null}

      {saved ? (
        <div className="alert alert-info">
          Register saved: {counts.present} present, {counts.late} late, {counts.absent} absent.
        </div>
      ) : null}

      <div className="grid grid-2">
        <Card>
          <CardHead
            title={`Register · ${classNameById(db, classId, "Class")}`}
            action={
              <span className="muted">
                {date ? new Date(date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "No date"}
              </span>
            }
          />
          {pupils.length === 0 ? (
            <Empty text="No pupils in this class." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th style={{ width: 150 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pupils.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={p.name} small />
                          <div>{p.name}</div>
                        </div>
                      </td>
                      <td>
                        <select
                          aria-label={`Attendance for ${p.name}`}
                          value={marks[p.id] ?? "present"}
                          disabled={!schoolDay}
                          onChange={(e) => {
                            setMarks({ ...marks, [p.id]: e.target.value as AttendanceStatus });
                            setSaved(false);
                          }}
                        >
                          <option value="present">Present</option>
                          <option value="late">Late</option>
                          <option value="absent">Absent</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHead title="Summary" />
          <div className="card-body">
            <div className="grid grid-stats" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 18 }}>
              <div>
                <div className="stat-label">Present</div>
                <div className="stat-value" style={{ fontSize: 24 }}>{counts.present}</div>
              </div>
              <div>
                <div className="stat-label">Late</div>
                <div className="stat-value" style={{ fontSize: 24 }}>{counts.late}</div>
              </div>
              <div>
                <div className="stat-label">Absent</div>
                <div className="stat-value" style={{ fontSize: 24 }}>{counts.absent}</div>
              </div>
            </div>
            <div className="stat-label" style={{ marginBottom: 8 }}>Last marked days</div>
            {recent.length === 0 ? (
              <p className="muted">No register saved for this class yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="num">Present</th>
                    <th className="num">Absent</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((d) => {
                    const rows = db.attendance.filter((a) => a.date === d && pupils.some((p) => p.id === a.studentId));
                    return (
                      <tr key={d}>
                        <td>{new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</td>
                        <td className="num">{rows.filter((r) => r.status !== "absent").length}</td>
                        <td className="num">{rows.filter((r) => r.status === "absent").length}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
