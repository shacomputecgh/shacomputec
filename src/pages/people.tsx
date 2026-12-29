import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { appraisalTotal, classNameById, displayClass, downloadCSV, money, staffTitle, studentsInClass, teacherAttendanceRate, todayISO } from "../lib/store";
import type { Appraisal as AppraisalType, PersonalRecord as PersonalRecordType, TeacherAttendance as TARecord } from "../lib/types";
import { Avatar, Badge, Card, CardHead, Empty, Field, PageHead, SearchIcon, Stat, plural } from "../components/ui";
import RecordSheet from "../components/RecordSheet";
import { printPage, saveFitPdf } from "../lib/pdf";
import { applyTimeCorrection, movementLine } from "../lib/staffAttendance";
import type { TimeCorrection } from "../lib/staffAttendance";

/* ---------------- Parents ---------------- */

export function Parents() {
  const { db } = useStore();
  const [query, setQuery] = useState("");
  const rows = db.students.filter((s) => {
    const q = query.toLowerCase().trim();
    return !q || s.name.toLowerCase().includes(q) || s.guardian.toLowerCase().includes(q) || s.guardianPhone.includes(q);
  });

  return (
    <>
      <PageHead
        title="Parent / Guardian Info"
        subtitle="Contact list for guardians. Keep the phone numbers current."
        actions={
          <button
            className="btn"
            onClick={() =>
              downloadCSV("guardians.csv", ["Pupil", "Class", "Guardian", "Phone"], rows.map((s) => [s.name, db.classes.find((c) => c.id === s.classId)?.name ?? "", s.guardian, s.guardianPhone]))
            }
          >
            Export CSV
          </button>
        }
      />
      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field search">
              <label>Search</label>
              <SearchIcon />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Pupil, guardian or phone" />
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">{plural(rows.length, "record")}</div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pupil</th><th>Class</th><th>Guardian</th><th>Phone</th><th>Pupils under this guardian</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{classNameById(db, s.classId)}</td>
                  <td>{s.guardian}</td>
                  <td>{s.guardianPhone}</td>
                  <td>{db.students.filter((x) => x.guardianPhone === s.guardianPhone).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

/* ---------------- HR ---------------- */

export function HR() {
  const { db } = useStore();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const staff = q
    ? db.staff.filter((s) =>
        [db.teachers.find((t) => t.id === s.teacherId)?.name, s.position, s.ssnit, s.bank, s.qualification]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
    : db.staff;
  // The real pay of this month, so the card agrees with Staff Payroll.
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthPayroll = db.payroll
    .filter((p) => p.month === monthKey)
    .reduce((sum, p) => sum + p.basic + p.allowance, 0);

  return (
    <>
      <PageHead
        title="HR Management"
        subtitle="Staff records: position, appointment, SSNIT, bank and leave."
        actions={
          <div className="actions">
            <Link className="btn btn-sm" to="/teacher-attendance">Teacher Attendance</Link>
            <Link className="btn btn-sm" to="/my-attendance">My Attendance (Fingerprint)</Link>
            <Link className="btn btn-sm" to="/leave">Staff Leave</Link>
          </div>
        }
      />
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Staff" value={db.staff.length} />
        <Stat label="Teaching staff" value={db.teachers.length} />
        <Stat label="Leave days used" value={db.staff.reduce((sum, s) => sum + s.leaveDays, 0)} />
        <Stat
          label="Payroll this month"
          value={money(monthPayroll)}
          foot={<span>{monthPayroll ? "Basic and allowance" : "No pay record yet"}</span>}
        />
      </div>
      <Card>
        <CardHead
          title={q ? `${staff.length} of ${db.staff.length} staff records` : "Staff records"}
          action={
            <div className="field search" style={{ margin: 0 }}>
              <SearchIcon />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, position or bank" />
            </div>
          }
        />
        {staff.length === 0 ? <Empty text="No staff record matches that search." /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Teacher</th><th>Position</th><th>Appointed</th><th>SSNIT</th><th>Bank</th><th>Qualification</th><th className="num">Leave days</th></tr></thead>
            <tbody>
              {staff.map((s) => {
                const teacher = db.teachers.find((t) => t.id === s.teacherId);
                return (
                  <tr key={s.teacherId}>
                    <td>{teacher?.name}</td>
                    <td>{s.position}</td>
                    <td>{new Date(s.appointmentDate).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</td>
                    <td>{s.ssnit}</td>
                    <td>{s.bank}</td>
                    <td>{s.qualification}</td>
                    <td className="num">{s.leaveDays}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </Card>
    </>
  );
}

/* ---------------- Teacher attendance ---------------- */

export function TeacherAttendance() {
  const { db, update } = useStore();
  const [date, setDate] = useState(todayISO());
  const [marks, setMarks] = useState<Record<string, TARecord["status"]>>({});
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<TimeCorrection | null>(null);
  const [editError, setEditError] = useState("");
  const [timeNote, setTimeNote] = useState("");

  // Load the saved register when the date changes, so an old day shows its own marks.
  useEffect(() => {
    const next: Record<string, TARecord["status"]> = {};
    for (const t of db.teachers) {
      next[t.id] = db.teacherAttendance.find((a) => a.teacherId === t.id && a.date === date)?.status ?? "present";
    }
    setMarks(next);
    setSaved(false);
    setEditing(null);
    setDraft(null);
    setEditError("");
    setTimeNote("");
    // Reload the register only when the date changes or the list of teachers changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, db.teachers.length]);

  function startEdit(row: TARecord, teacherName: string) {
    setEditing(row.teacherId);
    setDraft({
      reportingTime: row.reportingTime ?? "",
      leavingTime: row.leavingTime ?? "",
      movements: (row.movements ?? []).map((m) => ({ id: m.id, outTime: m.outTime, inTime: m.inTime ?? "" })),
    });
    setEditError("");
    setTimeNote(`Correcting times for ${teacherName}.`);
    setSaved(false);
  }

  function cancelEdit() {
    setEditing(null);
    setDraft(null);
    setEditError("");
    setTimeNote("");
  }

  function saveTimes(teacherId: string, teacherName: string) {
    if (!draft) return;
    const existing = rowFor(teacherId);
    if (!existing) {
      setEditError("Save the register first, then correct the times.");
      return;
    }
    const result = applyTimeCorrection(existing, draft);
    if (result.error) {
      setEditError(result.error);
      return;
    }
    update((current) => ({
      ...current,
      teacherAttendance: current.teacherAttendance.map((a) =>
        a.teacherId === teacherId && a.date === date ? result.row : a
      ),
    }));
    setEditing(null);
    setDraft(null);
    setEditError("");
    setTimeNote(`Times corrected for ${teacherName} on ${date}.`);
  }

  function setDraftTime(field: "reportingTime" | "leavingTime", value: string) {
    setDraft((d) => (d ? { ...d, [field]: value } : d));
    setEditError("");
  }

  function setMovementTime(id: string, field: "outTime" | "inTime", value: string) {
    setDraft((d) =>
      d ? { ...d, movements: d.movements.map((m) => (m.id === id ? { ...m, [field]: value } : m)) } : d
    );
    setEditError("");
  }

  function save() {
    update((current) => {
      const ids = new Set(current.teachers.map((t) => t.id));
      const kept = current.teacherAttendance.filter((a) => !(a.date === date && ids.has(a.teacherId)));
      return {
        ...current,
        teacherAttendance: [
          ...kept,
          ...current.teachers.map((t) => {
            const existing = current.teacherAttendance.find((a) => a.date === date && a.teacherId === t.id);
            // Keep fingerprint times and movements when the admin saves the register.
            return existing
              ? { ...existing, status: marks[t.id] ?? "present" }
              : { teacherId: t.id, date, status: marks[t.id] ?? "present" };
          }),
        ],
      };
    });
    setSaved(true);
  }

  function rowFor(teacherId: string) {
    return db.teacherAttendance.find((a) => a.teacherId === teacherId && a.date === date);
  }

  const counts = {
    present: db.teachers.filter((t) => marks[t.id] === "present").length,
    late: db.teachers.filter((t) => marks[t.id] === "late").length,
    absent: db.teachers.filter((t) => marks[t.id] === "absent").length,
  };
  // Saturday and Sunday are not school days, so no staff register is kept.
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

  return (
    <>
      <PageHead
        title="Teacher Attendance"
        subtitle="Daily staff register. Fingerprint reporting, movement and leaving times show here."
        actions={
          <div className="actions">
            <Link className="btn btn-sm" to="/my-attendance">My Attendance (Fingerprint)</Link>
            <Link className="btn btn-sm" to="/teacher-summary">Teacher Summary</Link>
          </div>
        }
      />
      {schoolDay ? null : (
        <div className="alert alert-info">
          {date ? `${longDate} is not a school day. There is no staff register to keep for this day.` : "Choose a date first."}
        </div>
      )}
      <Card>
        <div className="card-body">
          <div className="filter-row">
            <div className="field"><label>Date</label><input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} /></div>
            <div style={{ paddingBottom: 4 }}><button className="btn" disabled={!schoolDay} onClick={() => setMarks(Object.fromEntries(db.teachers.map((t) => [t.id, "present" as TARecord["status"]])))}>Mark all present</button></div>
            <div style={{ marginLeft: "auto", paddingBottom: 4 }}><button className="btn btn-primary" onClick={save} disabled={!schoolDay}>Save register</button></div>
          </div>
          {saved ? <div className="alert alert-info">{counts.present} present, {counts.late} late, {counts.absent} absent.</div> : null}
          {editError ? <div className="alert alert-error" role="alert">{editError}</div> : null}
          {timeNote && !editError ? <div className="alert alert-info">{timeNote}</div> : null}
          <p className="muted" style={{ margin: "0 0 10px" }}>
            Fingerprint times show on the row. Use <b>Edit times</b> to correct a time. Time changes save at once. Save register saves only the status choices.
          </p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Teacher</th><th>Classes</th><th style={{ width: 150 }}>Status</th><th>Reporting</th><th>Leaving</th><th>Movement</th><th>Times</th></tr></thead>
              <tbody>
                {db.teachers.map((t) => {
                  const row = rowFor(t.id);
                  const editDraft = editing === t.id ? draft : null;
                  const isEditing = editDraft !== null;
                  return (
                    <tr key={t.id}>
                      <td><div className="cell-person"><Avatar name={t.name} small /><div>{t.name}</div></div></td>
                      <td>{t.classIds.map((id) => classNameById(db, id, "")).filter(Boolean).join(", ") || "—"}</td>
                      <td>
                        <select value={marks[t.id] ?? "present"} disabled={!schoolDay || isEditing} onChange={(e) => { setMarks({ ...marks, [t.id]: e.target.value as TARecord["status"] }); setSaved(false); }}>
                          <option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option>
                        </select>
                      </td>
                      <td>
                        {isEditing ? (
                          <input type="time" aria-label={`Reporting time for ${t.name}`} value={editDraft.reportingTime} onChange={(e) => setDraftTime("reportingTime", e.target.value)} style={{ width: 112 }} />
                        ) : (
                          <>
                            {row?.reportingTime ?? "—"}
                            {row?.reportingTime && row.method === "password" ? (
                              <span className="muted" style={{ fontSize: 11 }}> password</span>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <input type="time" aria-label={`Leaving time for ${t.name}`} value={editDraft.leavingTime} onChange={(e) => setDraftTime("leavingTime", e.target.value)} style={{ width: 112 }} />
                        ) : (
                          <>
                            {row?.leavingTime ?? "—"}
                            {row?.leavingTime && row.method === "password" ? (
                              <span className="muted" style={{ fontSize: 11 }}> password</span>
                            ) : null}
                          </>
                        )}
                      </td>
                      <td>
                        {row?.movements?.length ? row.movements.map((m) => {
                          const mv = editDraft ? editDraft.movements.find((x) => x.id === m.id) : undefined;
                          if (isEditing && mv) {
                            return (
                              <div key={m.id} style={{ marginBottom: 4 }}>
                                <div style={{ fontSize: 11.5, marginBottom: 2 }}>To {m.destination}</div>
                                <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                                  <input type="time" aria-label={`Time out to ${m.destination} for ${t.name}`} value={mv.outTime} onChange={(e) => setMovementTime(m.id, "outTime", e.target.value)} style={{ width: 104 }} />
                                  <span style={{ fontSize: 11.5 }}>back</span>
                                  <input type="time" aria-label={`Return time from ${m.destination} for ${t.name}`} value={mv.inTime} onChange={(e) => setMovementTime(m.id, "inTime", e.target.value)} style={{ width: 104 }} />
                                </div>
                              </div>
                            );
                          }
                          return <div key={m.id} style={{ fontSize: 11.5 }}>{movementLine(m)}</div>;
                        }) : "—"}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {isEditing ? (
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="btn btn-sm btn-primary" onClick={() => saveTimes(t.id, t.name)}>Save times</button>
                            <button className="btn btn-sm" onClick={cancelEdit}>Cancel</button>
                          </div>
                        ) : row ? (
                          <button className="btn btn-sm" disabled={!schoolDay} onClick={() => startEdit(row, t.name)}>Edit times</button>
                        ) : (
                          <span className="muted" style={{ fontSize: 11.5 }}>Save register first</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Appraisal ---------------- */

export function Appraisal() {
  const { db, update } = useStore();
  const [saved, setSaved] = useState("");
  const term = db.school.term;

  function setScore(teacherId: string, field: keyof Pick<AppraisalType, "punctuality" | "preparation" | "delivery" | "results" | "conduct">, value: number) {
    update((current) => {
      const existing = current.appraisals.find((a) => a.teacherId === teacherId && a.term === term);
      const base: AppraisalType = existing ?? { teacherId, term, punctuality: 3, preparation: 3, delivery: 3, results: 3, conduct: 4 };
      const next: AppraisalType = { ...base, [field]: value };
      return {
        ...current,
        appraisals: [...current.appraisals.filter((a) => !(a.teacherId === teacherId && a.term === term)), next],
      };
    });
    setSaved("Saved.");
  }

  return (
    <>
      <PageHead title="Teacher Appraisal" subtitle="Score each area from 1 (weak) to 5 (strong)." />
      {saved ? <div className="alert alert-info">{saved}</div> : null}
      <Card>
        <CardHead title={`Term ${term} appraisal`} action={<span className="muted">Total is a percentage of 25 marks</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Teacher</th><th>Punctuality</th><th>Preparation</th><th>Delivery</th><th>Results</th><th>Conduct</th><th className="num">Total</th><th>Rating</th></tr></thead>
            <tbody>
              {db.teachers.map((t) => {
                // A teacher with no record yet still gets a row, so the first score can be entered.
                const a = db.appraisals.find((x) => x.teacherId === t.id && x.term === term) ?? {
                  teacherId: t.id,
                  term,
                  punctuality: 3,
                  preparation: 3,
                  delivery: 3,
                  results: 3,
                  conduct: 4,
                };
                const total = appraisalTotal(a);
                return (
                  <tr key={t.id}>
                    <td>{t.name}</td>
                    {(["punctuality", "preparation", "delivery", "results", "conduct"] as const).map((field) => (
                      <td key={field}>
                        <select value={a[field]} onChange={(e) => setScore(t.id, field, Number(e.target.value))} style={{ width: 70 }}>
                          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </td>
                    ))}
                    <td className="num">{total}%</td>
                    <td><Badge tone={total >= 80 ? "green" : total >= 60 ? "amber" : "red"}>{total >= 80 ? "Very good" : total >= 60 ? "Satisfactory" : "Support needed"}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Teacher summary ---------------- */

export function TeacherSummary() {
  const { db } = useStore();
  const term = db.school.term;
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const teachers = q ? db.teachers.filter((t) => `${t.name} ${t.email}`.toLowerCase().includes(q)) : db.teachers;
  return (
    <>
      <PageHead title="Teacher Summary" subtitle="Load, attendance and appraisal for each teacher." />
      <Card>
        <CardHead
          title={q ? `${teachers.length} of ${plural(db.teachers.length, "teacher")}` : plural(db.teachers.length, "teacher")}
          action={
            <div className="field search" style={{ margin: 0 }}>
              <SearchIcon />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Teacher name" />
            </div>
          }
        />
        {teachers.length === 0 ? <Empty text="No teacher matches that search." /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Teacher</th><th>Classes</th><th className="num">Pupils</th><th className="num">Subjects</th><th className="num">Attendance</th><th className="num">Appraisal</th><th className="num">CPD events</th></tr></thead>
            <tbody>
              {teachers.map((t) => {
                const classes = db.classes.filter((c) => t.classIds.includes(c.id));
                const pupils = classes.reduce((sum, c) => sum + studentsInClass(db, c.id).length, 0);
                const cpd = db.trainingAttendance.filter((x) => x.teacherId === t.id && x.present).length;
                const a = db.appraisals.find((x) => x.teacherId === t.id && x.term === term);
                return (
                  <tr key={t.id}>
                    <td>{t.name}</td>
                    <td>{classes.map((c) => c.name).join(", ") || "—"}</td>
                    <td className="num">{pupils}</td>
                    <td className="num">{t.subjectIds.length}</td>
                    <td className="num">{teacherAttendanceRate(db, t.id).toFixed(0)}%</td>
                    <td className="num">{a ? `${appraisalTotal(a)}%` : "—"}</td>
                    <td className="num">{cpd}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </Card>
    </>
  );
}

/* ---------------- Enrollment summary ---------------- */

export function EnrollmentSummary() {
  const { db } = useStore();
  const rows = db.classes.map((c) => {
    const pupils = studentsInClass(db, c.id);
    return { c, boys: pupils.filter((p) => p.gender === "M").length, girls: pupils.filter((p) => p.gender === "F").length, total: pupils.length };
  });
  const levels = (["KG", "Primary", "Basic", "SHS"] as const).map((level) => ({
    level,
    total: rows.filter((r) => r.c.level === level).reduce((sum, r) => sum + r.total, 0),
  }));

  return (
    <>
      <PageHead
        title="Enrollment Summary"
        subtitle="Pupil numbers by class and level."
        actions={<button className="btn" onClick={() => downloadCSV("enrollment.csv", ["Class", "Level", "Boys", "Girls", "Total"], rows.map((r) => [r.c.name, r.c.level === "Basic" ? "Basic 7-9" : r.c.level, r.boys, r.girls, r.total]))}>Export CSV</button>}
      />
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        {levels.map((l) => (
          <div className="stat" key={l.level}>
            <div className="stat-label">{l.level === "Basic" ? "Basic 7-9" : l.level}</div>
            <div className="stat-value">{l.total}</div>
            <div className="stat-foot">{plural(db.classes.filter((c) => c.level === l.level).length, "class")}</div>
          </div>
        ))}
      </div>
      <Card>
        <CardHead title="By class" action={<span className="muted">Total {plural(rows.reduce((sum, r) => sum + r.total, 0), "pupil")}</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Class</th><th>Level</th><th className="num">Boys</th><th className="num">Girls</th><th className="num">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id}><td>{displayClass(db, r.c)}</td><td>{r.c.level === "Basic" ? "Basic 7-9" : r.c.level}</td><td className="num">{r.boys}</td><td className="num">{r.girls}</td><td className="num">{r.total}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Personal record ---------------- */

function PersonalRecordSummary() {
  const { db, user } = useStore();
  const teacher = user?.teacherId ? db.teachers.find((t) => t.id === user.teacherId) : undefined;
  const staff = teacher ? db.staff.find((s) => s.teacherId === teacher.id) : undefined;
  const appraisal = teacher ? db.appraisals.find((a) => a.teacherId === teacher.id && a.term === db.school.term) : undefined;

  return (
    <>
      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Profile" />
          <div className="card-body">
            <dl className="kv">
              <dt>Name</dt><dd>{user?.name}</dd>
              <dt>Email</dt><dd>{user?.email}</dd>
              <dt>Role</dt><dd>{staffTitle(user)}</dd>
              <dt>Phone</dt><dd>{teacher?.phone ?? "—"}</dd>
              <dt>Position</dt><dd>{staff?.position ?? "—"}</dd>
              <dt>Qualification</dt><dd>{staff?.qualification ?? "—"}</dd>
              <dt>Appointed</dt><dd>{staff ? new Date(staff.appointmentDate).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—"}</dd>
            </dl>
          </div>
        </Card>
        <Card>
          <CardHead title="This term" />
          <div className="card-body">
            {teacher ? (
              <>
                <div className="grid grid-stats" style={{ gridTemplateColumns: "repeat(2, 1fr)", gap: 14 }}>
                  <div><div className="stat-label">Classes</div><div className="stat-value" style={{ fontSize: 24 }}>{teacher.classIds.length}</div></div>
                  <div><div className="stat-label">Attendance</div><div className="stat-value" style={{ fontSize: 24 }}>{teacherAttendanceRate(db, teacher.id).toFixed(0)}%</div></div>
                  <div><div className="stat-label">Appraisal</div><div className="stat-value" style={{ fontSize: 24 }}>{appraisal ? `${appraisalTotal(appraisal)}%` : "—"}</div></div>
                  <div><div className="stat-label">CPD</div><div className="stat-value" style={{ fontSize: 24 }}>{db.trainingAttendance.filter((x) => x.teacherId === teacher.id && x.present).length}</div></div>
                </div>
                <div className="divider" />
                <p className="muted" style={{ margin: 0 }}>Classes: {teacher.classIds.map((id) => classNameById(db, id, "")).join(", ")}</p>
                <p className="muted">Subjects: {teacher.subjectIds.map((id) => db.subjects.find((s) => s.id === id)?.name).join(", ")}</p>
              </>
            ) : (
              <p className="muted">This account is not linked to a teaching record.</p>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------------- Personal record form ---------------- */

function blankRecord(userId: string): PersonalRecordType {
  return {
    userId,
    surname: "",
    otherNames: "",
    staffNumber: "",
    registrationNumber: "",
    gender: "",
    title: "",
    dob: "",
    ghanaCard: "",
    ssnit: "",
    tin: "",
    nationality: "Ghanaian",
    hometown: "",
    homeDistrict: "",
    residentialAddress: "",
    postalAddress: "",
    phone: "",
    email: "",
    firstAppointment: "",
    confirmationDate: "",
    currentRank: "",
    lastPromotion: "",
    staffCategory: "",
    professionalStatus: "",
    fatherName: "",
    fatherStatus: "",
    motherName: "",
    motherStatus: "",
    maritalStatus: "",
    spouseName: "",
    spouseOccupation: "",
    spouseContact: "",
    childrenCount: "",
    children: [],
    nextOfKin: "",
    nextOfKinRelation: "",
    emergencyContact: "",
    academics: [],
    professionals: [],
    promotions: [],
    school: "",
    workDistrict: "",
    workRegion: "",
    stationAddress: "",
    datePosted: "",
    subjectsTaught: "",
    presentRank: "",
    salary: "",
    salaryLevel: "",
    postings: [],
    formerName: "",
    nameChangeDate: "",
    nameChangeAuthority: "",
    teacherSignature: "",
    signedDate: "",
    headSignature: "",
    directorSignature: "",
    stamp: "",
  };
}

function updateRow<T>(list: T[], index: number, patch: Partial<T>): T[] {
  return list.map((row, i) => (i === index ? { ...row, ...patch } : row));
}

/** A small pad. The teacher draws with a mouse, a pen or a finger. */
function SignaturePad({ label, value, onChange }: { label: string; value?: string; onChange: (data: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!value) return;
    const image = new Image();
    image.onload = () => ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.src = value;
  }, [value]);

  function point(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = ref.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function start(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    try { canvas.setPointerCapture(event.pointerId); } catch { /* A synthetic event has no live pointer. */ }
    const spot = point(event);
    ctx.beginPath();
    ctx.moveTo(spot.x, spot.y);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0f1c2e";
  }

  function move(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (event.buttons !== 1) return;
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const spot = point(event);
    ctx.lineTo(spot.x, spot.y);
    ctx.stroke();
  }

  function end() {
    const canvas = ref.current;
    if (canvas) onChange(canvas.toDataURL("image/png"));
  }

  function clear() {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    onChange("");
  }

  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <b style={{ fontSize: 13 }}>{label}</b>
        {value ? <button className="btn btn-sm" onClick={clear}>Clear</button> : null}
      </div>
      <canvas
        ref={ref}
        width={600}
        height={140}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
        style={{ width: "100%", maxWidth: 520, height: 120, border: "1px dashed var(--line-strong)", borderRadius: 10, background: "#fff", touchAction: "none", cursor: "crosshair" }}
      />
      <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>Draw the signature here. Use a mouse, a pen or a finger.</p>
    </div>
  );
}

export function PersonalRecord() {
  const { db, user, update } = useStore();
  const teacher = user?.teacherId ? db.teachers.find((t) => t.id === user.teacherId) : undefined;
  const staff = teacher ? db.staff.find((s) => s.teacherId === teacher.id) : undefined;
  const saved = (db.personalRecords ?? []).find((r) => r.userId === user?.id);
  const nameParts = (user?.name ?? "").split(" ");
  const [form, setForm] = useState<PersonalRecordType>(
    () =>
      saved ?? {
        ...blankRecord(user?.id ?? ""),
        surname: nameParts.length > 1 ? nameParts[nameParts.length - 1] : "",
        otherNames: nameParts.slice(0, -1).join(" "),
        phone: teacher?.phone ?? "",
        email: user?.email ?? "",
        ssnit: staff?.ssnit ?? "",
        firstAppointment: staff?.appointmentDate ?? "",
        currentRank: staff?.position ?? "",
        presentRank: staff?.position ?? "",
        school: db.school.name,
        workDistrict: db.school.district ?? "",
        workRegion: db.school.region ?? "",
        academics: staff?.qualification ? [{ qualification: staff.qualification, institution: "", subjects: "", year: "" }] : [],
      }
  );
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<"form" | "print">("form");
  const [busy, setBusy] = useState(false);

  function setField(key: keyof PersonalRecordType, value: string) {
    setForm((f) => ({ ...f, [key]: value }) as PersonalRecordType);
  }

  function save() {
    if (!form.surname.trim()) {
      setNote("Enter the surname first.");
      return;
    }
    update((current) => {
      const list = current.personalRecords ?? [];
      const exists = list.some((r) => r.userId === form.userId);
      return {
        ...current,
        personalRecords: exists ? list.map((r) => (r.userId === form.userId ? form : r)) : [...list, form],
      };
    });
    setNote("Personal record saved on this browser.");
  }

  async function downloadPDF() {
    setBusy(true);
    try {
      // The record sheet is long. Scale it to the page width and cut between rows.
      await saveFitPdf("record-sheet", `${form.surname.replace(/\s+/g, "-") || "staff"}-personal-record.pdf`);
    } finally {
      setBusy(false);
    }
  }

  function textField(label: string, key: keyof PersonalRecordType, type = "text", placeholder?: string) {
    return (
      <Field label={label}>
        <input type={type} value={String(form[key] ?? "")} placeholder={placeholder} onChange={(e) => setField(key, e.target.value)} />
      </Field>
    );
  }

  function selectField(label: string, key: keyof PersonalRecordType, options: string[]) {
    return (
      <Field label={label}>
        <select value={String(form[key] ?? "")} onChange={(e) => setField(key, e.target.value)}>
          <option value="">Choose</option>
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      </Field>
    );
  }

  return (
    <>
      <PageHead
        title="My Personal Record"
        subtitle="Your own staff record. Fill the form and save it on this device."
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-primary" onClick={save}>Save record</button>
            <button className="btn" onClick={() => setTab(tab === "form" ? "print" : "form")}>
              {tab === "form" ? "Print preview" : "Back to form"}
            </button>
          </div>
        }
      />
      {note ? <div className="alert alert-info" onClick={() => setNote("")} role="button" style={{ cursor: "pointer" }}>{note}</div> : null}

      <div style={{ display: tab === "form" ? undefined : "none" }}>
      <PersonalRecordSummary />

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="1. Personal Information" />
        <div className="card-body grid grid-2">
          {textField("Surname", "surname")}
          {textField("Other names", "otherNames")}
          {textField("Staff number", "staffNumber")}
          {textField("Registration number", "registrationNumber")}
          {selectField("Gender", "gender", ["Male", "Female"])}
          {selectField("Title", "title", ["Mr", "Mrs", "Miss", "Ms", "Dr", "Prof"])}
          {textField("Date of birth", "dob", "date")}
          {textField("Ghana Card number", "ghanaCard")}
          {textField("SSNIT number", "ssnit")}
          {textField("TIN", "tin")}
          {textField("Nationality", "nationality")}
          {textField("Hometown", "hometown")}
          {textField("Home district", "homeDistrict")}
          {textField("Residential address", "residentialAddress")}
          {textField("Postal address", "postalAddress")}
          {textField("Telephone number", "phone")}
          {textField("Email", "email", "email")}
          {textField("Date of first appointment", "firstAppointment", "date")}
          {textField("Date of confirmation", "confirmationDate", "date")}
          {textField("Current rank", "currentRank")}
          {textField("Date of last promotion", "lastPromotion", "date")}
          {selectField("Staff category", "staffCategory", ["Teaching", "Non-teaching", "Administration"])}
          {selectField("Professional status", "professionalStatus", ["Professional", "Non-professional", "Probation"])}
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="2. Family Information" />
        <div className="card-body grid grid-2">
          {textField("Father's name", "fatherName")}
          {selectField("Father's status", "fatherStatus", ["Alive", "Deceased"])}
          {textField("Mother's name", "motherName")}
          {selectField("Mother's status", "motherStatus", ["Alive", "Deceased"])}
          {selectField("Marital status", "maritalStatus", ["Single", "Married", "Divorced", "Widowed"])}
          {textField("Spouse's name", "spouseName")}
          {textField("Spouse's occupation", "spouseOccupation")}
          {textField("Spouse's contact", "spouseContact")}
          {textField("Number of children", "childrenCount")}
          {textField("Next of kin", "nextOfKin")}
          {textField("Relationship to next of kin", "nextOfKinRelation")}
          {textField("Emergency contact", "emergencyContact")}
        </div>
        <div className="card-body" style={{ paddingTop: 0 }}>
          <div style={{ display: "flex", alignItems: "center", marginBottom: 8 }}>
            <b>Children's names, gender and dates of birth</b>
            <button className="btn btn-sm" style={{ marginLeft: "auto" }} onClick={() => setForm((f) => ({ ...f, children: [...f.children, { name: "", gender: "", dob: "" }] }))}>
              Add child
            </button>
          </div>
          {form.children.length === 0 ? <p className="muted" style={{ margin: 0 }}>No child added.</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th>Gender</th><th>Date of birth</th><th /></tr></thead>
                <tbody>
                  {form.children.map((child, index) => (
                    <tr key={index}>
                      <td><input value={child.name} onChange={(e) => setForm((f) => ({ ...f, children: updateRow(f.children, index, { name: e.target.value }) }))} /></td>
                      <td>
                        <select value={child.gender} onChange={(e) => setForm((f) => ({ ...f, children: updateRow(f.children, index, { gender: e.target.value }) }))}>
                          <option value="">Choose</option><option>Male</option><option>Female</option>
                        </select>
                      </td>
                      <td><input type="date" value={child.dob} onChange={(e) => setForm((f) => ({ ...f, children: updateRow(f.children, index, { dob: e.target.value }) }))} /></td>
                      <td className="num"><button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, children: f.children.filter((_, i) => i !== index) }))}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="3. Academic Qualifications" action={<button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, academics: [...f.academics, { qualification: "", institution: "", subjects: "", year: "" }] }))}>Add qualification</button>} />
        {form.academics.length === 0 ? <div className="card-body"><p className="muted" style={{ margin: 0 }}>Add BECE, SSCE or WASSCE, diploma, degree and other certificates.</p></div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Qualification</th><th>Institution</th><th>Subjects</th><th>Year completed</th><th /></tr></thead>
              <tbody>
                {form.academics.map((row, index) => (
                  <tr key={index}>
                    <td><input value={row.qualification} placeholder="e.g. Bachelor's degree" onChange={(e) => setForm((f) => ({ ...f, academics: updateRow(f.academics, index, { qualification: e.target.value }) }))} /></td>
                    <td><input value={row.institution} onChange={(e) => setForm((f) => ({ ...f, academics: updateRow(f.academics, index, { institution: e.target.value }) }))} /></td>
                    <td><input value={row.subjects} onChange={(e) => setForm((f) => ({ ...f, academics: updateRow(f.academics, index, { subjects: e.target.value }) }))} /></td>
                    <td><input value={row.year} placeholder="2020" onChange={(e) => setForm((f) => ({ ...f, academics: updateRow(f.academics, index, { year: e.target.value }) }))} /></td>
                    <td className="num"><button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, academics: f.academics.filter((_, i) => i !== index) }))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="4. Professional Qualifications" action={<button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, professionals: [...f.professionals, { certificate: "", institution: "", from: "", to: "", number: "", dateAwarded: "" }] }))}>Add certificate</button>} />
        {form.professionals.length === 0 ? <div className="card-body"><p className="muted" style={{ margin: 0 }}>Add Certificate in Education, Diploma in Basic Education, B.Ed., Postgraduate Diploma, Master's degree or other certificates.</p></div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Certificate</th><th>Institution</th><th>From</th><th>To</th><th>Certificate number</th><th>Date awarded</th><th /></tr></thead>
              <tbody>
                {form.professionals.map((row, index) => (
                  <tr key={index}>
                    <td><input value={row.certificate} onChange={(e) => setForm((f) => ({ ...f, professionals: updateRow(f.professionals, index, { certificate: e.target.value }) }))} /></td>
                    <td><input value={row.institution} onChange={(e) => setForm((f) => ({ ...f, professionals: updateRow(f.professionals, index, { institution: e.target.value }) }))} /></td>
                    <td><input type="date" value={row.from} onChange={(e) => setForm((f) => ({ ...f, professionals: updateRow(f.professionals, index, { from: e.target.value }) }))} /></td>
                    <td><input type="date" value={row.to} onChange={(e) => setForm((f) => ({ ...f, professionals: updateRow(f.professionals, index, { to: e.target.value }) }))} /></td>
                    <td><input value={row.number} onChange={(e) => setForm((f) => ({ ...f, professionals: updateRow(f.professionals, index, { number: e.target.value }) }))} /></td>
                    <td><input type="date" value={row.dateAwarded} onChange={(e) => setForm((f) => ({ ...f, professionals: updateRow(f.professionals, index, { dateAwarded: e.target.value }) }))} /></td>
                    <td className="num"><button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, professionals: f.professionals.filter((_, i) => i !== index) }))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="5. Promotions and Upgrading" action={<button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, promotions: [...f.promotions, { rank: "", effective: "", grade: "", scale: "", level: "", point: "" }] }))}>Add promotion</button>} />
        {form.promotions.length === 0 ? <div className="card-body"><p className="muted" style={{ margin: 0 }}>Add each promotion: rank, effective date, grade and salary details.</p></div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rank</th><th>Effective date</th><th>Grade</th><th>Salary scale</th><th>Salary level</th><th>Point of entry</th><th /></tr></thead>
              <tbody>
                {form.promotions.map((row, index) => (
                  <tr key={index}>
                    <td><input value={row.rank} onChange={(e) => setForm((f) => ({ ...f, promotions: updateRow(f.promotions, index, { rank: e.target.value }) }))} /></td>
                    <td><input type="date" value={row.effective} onChange={(e) => setForm((f) => ({ ...f, promotions: updateRow(f.promotions, index, { effective: e.target.value }) }))} /></td>
                    <td><input value={row.grade} onChange={(e) => setForm((f) => ({ ...f, promotions: updateRow(f.promotions, index, { grade: e.target.value }) }))} /></td>
                    <td><input value={row.scale} onChange={(e) => setForm((f) => ({ ...f, promotions: updateRow(f.promotions, index, { scale: e.target.value }) }))} /></td>
                    <td><input value={row.level} onChange={(e) => setForm((f) => ({ ...f, promotions: updateRow(f.promotions, index, { level: e.target.value }) }))} /></td>
                    <td><input value={row.point} onChange={(e) => setForm((f) => ({ ...f, promotions: updateRow(f.promotions, index, { point: e.target.value }) }))} /></td>
                    <td className="num"><button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, promotions: f.promotions.filter((_, i) => i !== index) }))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="6. Current Employment Details" />
        <div className="card-body grid grid-2">
          {textField("Name of present school or office", "school")}
          {textField("District", "workDistrict")}
          {textField("Region", "workRegion")}
          {textField("Address of present station", "stationAddress")}
          {textField("Date posted", "datePosted", "date")}
          {textField("Subject taught or work schedule", "subjectsTaught")}
          {textField("Current rank", "presentRank")}
          {textField("Present salary", "salary")}
          {textField("Salary level", "salaryLevel")}
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="7. Employment and Posting History" action={<button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, postings: [...f.postings, { institution: "", town: "", start: "", end: "", remark: "" }] }))}>Add posting</button>} />
        {form.postings.length === 0 ? <div className="card-body"><p className="muted" style={{ margin: 0 }}>Add previous schools and offices, with dates and remarks.</p></div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Institution</th><th>Town or district</th><th>Date started</th><th>Date ended</th><th>Remarks</th><th /></tr></thead>
              <tbody>
                {form.postings.map((row, index) => (
                  <tr key={index}>
                    <td><input value={row.institution} onChange={(e) => setForm((f) => ({ ...f, postings: updateRow(f.postings, index, { institution: e.target.value }) }))} /></td>
                    <td><input value={row.town} onChange={(e) => setForm((f) => ({ ...f, postings: updateRow(f.postings, index, { town: e.target.value }) }))} /></td>
                    <td><input type="date" value={row.start} onChange={(e) => setForm((f) => ({ ...f, postings: updateRow(f.postings, index, { start: e.target.value }) }))} /></td>
                    <td><input type="date" value={row.end} onChange={(e) => setForm((f) => ({ ...f, postings: updateRow(f.postings, index, { end: e.target.value }) }))} /></td>
                    <td><input value={row.remark} placeholder="Transfer, study leave…" onChange={(e) => setForm((f) => ({ ...f, postings: updateRow(f.postings, index, { remark: e.target.value }) }))} /></td>
                    <td className="num"><button className="btn btn-sm" onClick={() => setForm((f) => ({ ...f, postings: f.postings.filter((_, i) => i !== index) }))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="8. Change of Name" />
        <div className="card-body grid grid-2">
          {textField("Former name", "formerName")}
          {textField("Date of change", "nameChangeDate", "date")}
          {textField("Legal authority for the change", "nameChangeAuthority")}
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="9. Declaration and Certification" />
        <div className="card-body grid grid-2">
          {textField("Teacher's name", "teacherSignature")}
          {textField("Date", "signedDate", "date")}
          {textField("Head of institution's name", "headSignature")}
          {textField("Director's name", "directorSignature")}
          {textField("Official stamp", "stamp", "text", "School or office stamp")}
        </div>
        <div className="card-body grid grid-2" style={{ paddingTop: 0 }}>
          <SignaturePad label="Teacher's signature" value={form.teacherSignatureImage} onChange={(data) => setForm((f) => ({ ...f, teacherSignatureImage: data }))} />
          <SignaturePad label="Head of institution's signature" value={form.headSignatureImage} onChange={(data) => setForm((f) => ({ ...f, headSignatureImage: data }))} />
          <SignaturePad label="Director's signature" value={form.directorSignatureImage} onChange={(data) => setForm((f) => ({ ...f, directorSignatureImage: data }))} />
        </div>
        <div className="card-body" style={{ paddingTop: 0 }}>
          <p className="muted" style={{ marginBottom: 0 }}>The names and the drawn signatures go into the saved record. The record stays in this browser.</p>
        </div>
      </Card>

      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
        <button className="btn btn-primary" onClick={save}>Save record</button>
        <span className="muted">Data stays on this device.</span>
      </div>
      </div>

      {tab === "print" ? (
        saved ? (
          <>
            <div className="actions no-print" style={{ justifyContent: "flex-end", marginBottom: 14 }}>
              <button className="btn" onClick={downloadPDF} disabled={busy}>{busy ? "Making PDF…" : "Download PDF"}</button>
              <button className="btn btn-primary" onClick={printPage}>Print record</button>
            </div>
            <RecordSheet record={saved} schoolName={db.school.name} schoolAddress={db.school.address} school={db.school} />
          </>
        ) : (
          <Card><div className="card-body"><p style={{ margin: 0 }}>Save the form first. Then the print sheet will show it.</p></div></Card>
        )
      ) : null}
    </>
  );
}

/* ---------------- Access codes ---------------- */

export function AccessCodes() {
  const { db, update } = useStore();
  const [message, setMessage] = useState("");

  function regenerate(teacherId: string) {
    const teacher = db.teachers.find((t) => t.id === teacherId);
    if (!teacher) return;
    const code = `SMS-${teacher.name.split(" ")[0].toUpperCase().slice(0, 4)}-${Math.floor(1000 + Math.random() * 9000)}`;
    update((current) => ({
      ...current,
      accessCodes: [...current.accessCodes.filter((c) => c.teacherId !== teacherId), { teacherId, code }],
    }));
    setMessage("New code made. Give it to the teacher.");
  }

  return (
    <>
      <PageHead title="Subject Teacher Access Codes" subtitle="Each subject teacher uses a code to enter scores for assigned classes." />
      {message ? <div className="alert alert-info">{message}</div> : null}
      <Card>
        <CardHead title={`${db.accessCodes.length} codes`} action={<span className="muted">Regenerate if a code is shared</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Teacher</th><th>Subjects</th><th>Access code</th><th /></tr></thead>
            <tbody>
              {db.accessCodes.map((c) => {
                const teacher = db.teachers.find((t) => t.id === c.teacherId);
                return (
                  <tr key={c.teacherId}>
                    <td>{teacher?.name ?? "—"}</td>
                    <td>{teacher?.subjectIds.map((id) => db.subjects.find((s) => s.id === id)?.name).join(", ")}</td>
                    <td><code style={{ background: "#f1f4fa", padding: "3px 8px", borderRadius: 6 }}>{c.code}</code></td>
                    <td className="num"><button className="btn btn-sm" onClick={() => regenerate(c.teacherId)}>Regenerate</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

