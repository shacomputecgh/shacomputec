import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { classAverage, classNameById, displayClass, formatPercent, newId, studentsInClass, todayISO } from "../lib/store";
import { WAEC_BANDS } from "../lib/types";
import type { SchoolClass, Student, SystemRating } from "../lib/types";
import { Badge, Bar, Card, CardHead, Empty, Field, PageHead, Stat, ClassOptions } from "../components/ui";

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/* ---------------- Rate the system ---------------- */

export function RateSystem() {
  const { db, user, update } = useStore();
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");

  const average = db.ratings.length ? db.ratings.reduce((sum, r) => sum + r.stars, 0) / db.ratings.length : 0;
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, count: db.ratings.filter((r) => r.stars === n).length }));

  function submit() {
    if (stars === 0) {
      setError("Choose a star rating first.");
      return;
    }
    const entry: SystemRating = { id: newId("rt"), stars, comment: comment.trim(), date: todayISO(), author: user?.name ?? "Staff" };
    update((current) => ({ ...current, ratings: [entry, ...current.ratings] }));
    setSent("Thank you. Your rating is saved.");
    setStars(0);
    setComment("");
    setError("");
  }

  return (
    <>
      <PageHead title="System Usage Satisfaction" subtitle="Rate your overall experience. It helps us improve the platform." />
      {sent ? <div className="alert alert-info">{sent}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Average rating" value={average ? average.toFixed(1) : "—"} foot={<span>{db.ratings.length} ratings</span>} />
        <Stat label="5 stars" value={counts[0].count} />
        <Stat label="4 stars" value={counts[1].count} />
        <Stat label="3 stars or less" value={counts[2].count + counts[3].count + counts[4].count} />
      </div>

      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Give a rating" />
          <div className="card-body">
            <p style={{ marginTop: 0, marginBottom: 8 }}>Tap a star. One star is poor; five stars is excellent.</p>
            <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  className="icon-btn"
                  aria-label={`${n} star${n > 1 ? "s" : ""}`}
                  onClick={() => setStars(n)}
                  onMouseEnter={() => setHover(n)}
                  onMouseLeave={() => setHover(0)}
                  style={{ fontSize: 26, lineHeight: 1, color: (hover || stars) >= n ? "var(--gold-500)" : "var(--line)" }}
                >
                  ★
                </button>
              ))}
            </div>
            <Field label="Optional: share a short comment about your experience.">
              <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
            </Field>
            <button className="btn btn-primary" onClick={submit}>Submit rating</button>
          </div>
        </Card>
        <Card>
          <CardHead title="Score spread" />
          <div className="card-body">
            {counts.map((row) => <Bar key={row.n} label={`${row.n} stars`} value={row.count} max={Math.max(...counts.map((c) => c.count), 1)} gold />)}
            <p className="muted" style={{ marginBottom: 0 }}>Ratings stay in this browser with the rest of the school data.</p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHead title="Comments" action={<span className="muted">{db.ratings.filter((r) => r.comment).length} comments</span>} />
        {db.ratings.length === 0 ? <Empty text="No ratings yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Staff</th><th>Stars</th><th>Comment</th></tr></thead>
              <tbody>
                {[...db.ratings].sort((a, b) => b.date.localeCompare(a.date)).map((r) => (
                  <tr key={r.id}>
                    <td>{longDate(r.date)}</td>
                    <td>{r.author}</td>
                    <td><Badge tone={r.stars >= 4 ? "green" : r.stars === 3 ? "amber" : "red"}>{r.stars} / 5</Badge></td>
                    <td>{r.comment || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/* ---------------- Find a teacher ---------------- */

// The code comes from the saved teacher id, so it does not change when the list changes.
function teacherCode(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 100000;
  return `SLT-${100000 + hash}`;
}

export function FindTeacher() {
  const { db } = useStore();
  const [query, setQuery] = useState("");
  const [subjectId, setSubjectId] = useState("All");
  const [role, setRole] = useState("All");

  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    return db.teachers
      .map((t) => ({ t, code: teacherCode(t.id), position: db.staff.find((s) => s.teacherId === t.id)?.position ?? "Subject teacher" }))
      .filter(({ t, code, position }) => {
        if (subjectId !== "All" && !t.subjectIds.includes(subjectId)) return false;
        if (role !== "All" && position !== role) return false;
        if (!text) return true;
        const subjects = t.subjectIds.map((id) => db.subjects.find((s) => s.id === id)?.name ?? id).join(" ");
        const classes = t.classIds.map((id) => classNameById(db, id, id)).join(" ");
        return [t.name, t.email, t.phone, code, subjects, classes, position].join(" ").toLowerCase().includes(text);
      })
      .sort((a, b) => a.t.name.localeCompare(b.t.name));
  }, [db, query, subjectId, role]);

  const positions = [...new Set(db.teachers.map((t) => db.staff.find((s) => s.teacherId === t.id)?.position ?? "Subject teacher"))];

  return (
    <>
      <PageHead title="Find a Teacher" subtitle="Search by name, teacher ID, subject or class." />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Teachers" value={db.teachers.length} />
        <Stat label="Matches" value={rows.length} />
        <Stat label="Subjects" value={db.subjects.length} />
        <Stat label="Classes covered" value={new Set(db.teachers.flatMap((t) => t.classIds)).size} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div className="card-body">
          <Field label="Search by name, SLOAS Teacher ID or staff ID">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Asare, SLT-100100 or staff ID" />
          </Field>
          <div className="form-row" style={{ marginBottom: 0 }}>
            <Field label="Subject">
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                <option value="All">All subjects</option>
                {db.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Position">
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option>All</option>
                {positions.map((p) => <option key={p}>{p}</option>)}
              </select>
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardHead title="Results" action={<span className="muted">{rows.length} of {db.teachers.length}</span>} />
        {rows.length === 0 ? <Empty text="No teacher matches this search." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Teacher</th><th>Teacher ID</th><th>Position</th><th>Subjects</th><th>Classes</th><th>Phone</th></tr></thead>
              <tbody>
                {rows.map(({ t, code, position }) => (
                  <tr key={t.id}>
                    <td>
                      {t.name}
                      <small style={{ display: "block", color: "var(--ink-soft)" }}>{t.email}</small>
                    </td>
                    <td><code>{code}</code></td>
                    <td>{position}</td>
                    <td>{t.subjectIds.map((id) => db.subjects.find((s) => s.id === id)?.name ?? id).join(", ") || "—"}</td>
                    <td>{t.classIds.map((id) => classNameById(db, id, id)).join(", ") || "—"}</td>
                    <td>{t.phone || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/* ---------------- Pass rate summary ---------------- */

interface ClassRow {
  c: SchoolClass;
  enrolled: number;
  graded: number;
  average: number;
  passRate: number;
}

function classRows(db: ReturnType<typeof useStore>["db"], term: number): ClassRow[] {
  return db.classes.map((c) => {
    const enrolled = studentsInClass(db, c.id).length;
    const gradedStudents = studentsInClass(db, c.id).filter((s) => db.scores.some((x) => x.studentId === s.id && x.term === term));
    const passed = gradedStudents.filter((s) => {
      const rows = db.scores.filter((x) => x.studentId === s.id && x.term === term);
      const avg = rows.length ? rows.reduce((sum, r) => sum + r.score, 0) / rows.length : 0;
      return avg >= 50;
    });
    return {
      c,
      enrolled,
      graded: gradedStudents.length,
      average: classAverage(db, c.id, term),
      passRate: gradedStudents.length ? (passed.length / gradedStudents.length) * 100 : 0,
    };
  });
}

function levelOf(c: SchoolClass): string {
  const num = Number(c.name.match(/(\d)/)?.[1] ?? 0);
  if (c.level === "KG") return "KG";
  if (c.level === "JHS") return "JHS (Basic 7-9)";
  if (c.level === "SHS") return "SHS (SHS 1-3)";
  return num <= 3 ? "Lower Primary (Basic 1-3)" : "Upper Primary (Basic 4-6)";
}

const LEVEL_ORDER = ["KG", "Lower Primary (Basic 1-3)", "Upper Primary (Basic 4-6)", "JHS (Basic 7-9)", "SHS (SHS 1-3)"];

export function PassRate() {
  const { db } = useStore();
  const term = db.school.term;
  const [open, setOpen] = useState<string | null>("JHS (Basic 7-9)");
  const all = classRows(db, term);

  const enrolled = all.reduce((sum, r) => sum + r.enrolled, 0);
  const graded = all.reduce((sum, r) => sum + r.graded, 0);
  const awaiting = enrolled - graded;
  const gradedRows = all.filter((r) => r.graded > 0);
  const passRate = gradedRows.length ? gradedRows.reduce((sum, r) => sum + r.passRate, 0) / gradedRows.length : 0;

  return (
    <>
      <PageHead title="Pass Rate Summary" subtitle={`Term ${term} of ${db.school.academicYear}. A pupil passes with an average of 50 or more.`} />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Total enrolled" value={enrolled} />
        <Stat label="Graded students" value={graded} />
        <Stat label="Awaiting scores" value={awaiting} foot={<span className={awaiting ? "trend-down" : "trend-up"}>{awaiting ? "Enter the missing scores" : "All scores entered"}</span>} />
        <Stat label="Pass rate (graded)" value={formatPercent(passRate)} foot={<span className="trend-up">Average of graded classes</span>} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Classes by level" />
        <div className="card-body" style={{ paddingTop: 6 }}>
          {LEVEL_ORDER.map((level) => {
            const rows = all.filter((r) => levelOf(r.c) === level);
            if (rows.length === 0) return null;
            const pupils = rows.reduce((sum, r) => sum + r.enrolled, 0);
            const isOpen = open === level;
            return (
              <div key={level} style={{ borderBottom: "1px solid var(--line)", padding: "10px 0" }}>
                <button
                  className="nav-toggle"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : level)}
                  style={{ width: "100%", padding: 0 }}
                >
                  <span className="nav-toggle-label">{level}</span>
                  <span className="nav-count">{pupils} pupil{pupils === 1 ? "" : "s"} in {rows.length} class{rows.length === 1 ? "" : "es"}</span>
                  <svg className={`chev${isOpen ? " open" : ""}`} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>
                {isOpen ? (
                  <div className="table-wrap" style={{ marginTop: 8 }}>
                    <table>
                      <thead><tr><th>Class</th><th className="num">Enrolled</th><th className="num">Graded</th><th className="num">Average</th><th className="num">Pass rate</th></tr></thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.c.id}>
                            <td>{displayClass(db, r.c)}</td>
                            <td className="num">{r.enrolled}</td>
                            <td className="num">{r.graded}</td>
                            <td className="num">{r.average > 0 ? r.average.toFixed(1) : "—"}</td>
                            <td className="num">{r.graded ? formatPercent(r.passRate) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      <Card>
        <CardHead title="Grade bands" action={<span className="muted">GES Point 4 and WAEC BECE</span>} />
        <div className="card-body">
          <h4 style={{ marginTop: 0 }}>GES Point 4</h4>
          <div className="grade-bands">
            <div className="band band-green">Advanced<span>80-100%</span></div>
            <div className="band band-blue">Proficient<span>60-79%</span></div>
            <div className="band band-amber">Basic<span>50-59%</span></div>
            <div className="band band-red">Below Basic<span>0-49%</span></div>
          </div>
          <h4>WAEC BECE</h4>
          <p className="muted" style={{ marginTop: 0, fontSize: 12 }}>
            WAEC ranks candidates from the highest score to the lowest. Each grade takes a fixed share of the candidates, so the score cut-offs change every year.
          </p>
          <div className="grade-bands">
            {WAEC_BANDS.map((band) => (
              <div key={band.grade} className={`band ${
                band.grade <= 2 ? "band-green" : band.grade <= 4 ? "band-blue" : band.grade <= 7 ? "band-amber" : "band-red"
              }`}>
                {band.grade}
                <span>{band.share}% · {band.label}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Subject performance overview ---------------- */

export function SubjectPerformance() {
  const { db } = useStore();
  const term = db.school.term;
  const [classId, setClassId] = useState("All");

  const studentIds = classId === "All"
    ? db.students.filter((s) => s.active).map((s) => s.id)
    : studentsInClass(db, classId).map((s) => s.id);

  const rows = db.subjects
    .map((s) => {
      const marks = db.scores.filter((x) => x.subjectId === s.id && x.term === term && studentIds.includes(x.studentId));
      const average = marks.length ? marks.reduce((sum, m) => sum + m.score, 0) / marks.length : 0;
      const passed = marks.filter((m) => m.score >= 50).length;
      return { s, average, passRate: marks.length ? (passed / marks.length) * 100 : 0, entries: marks.length };
    })
    .sort((a, b) => b.average - a.average);

  // Only subjects with marks can be the best or the one that needs attention.
  const graded = rows.filter((r) => r.entries > 0);
  const best = graded[0];
  const worst = graded[graded.length - 1];
  const max = Math.max(...rows.map((r) => r.average), 1);

  return (
    <>
      <PageHead title="Subject Performance Overview" subtitle="Average score per subject. It shows where pupils do well and where they need help." />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Best subject" value={best?.s.name ?? "—"} foot={<span>{best ? best.average.toFixed(1) : ""}</span>} />
        <Stat label="Lowest subject" value={worst?.s.name ?? "—"} foot={<span>{worst ? worst.average.toFixed(1) : ""}</span>} />
        <Stat label="Marks recorded" value={rows.reduce((sum, r) => sum + r.entries, 0)} />
        <Stat label="Pupils" value={studentIds.length} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="All">All classes</option>
                <ClassOptions classes={db.classes} />
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">Term {term} · {db.school.academicYear}</div>
          </div>
        </div>
        <div className="card-body" style={{ paddingTop: 8 }}>
          {rows.map((r) => <Bar key={r.s.id} label={r.s.name} value={Number(r.average.toFixed(1))} max={max} gold />)}
        </div>
      </Card>

      <Card>
        <CardHead title="Subject table" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Subject</th><th className="num">Marks</th><th className="num">Average</th><th className="num">Pass rate</th><th>Grade band (GES)</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.s.id}>
                  <td>{r.s.name}</td>
                  <td className="num">{r.entries}</td>
                  <td className="num">{r.entries ? r.average.toFixed(1) : "—"}</td>
                  <td className="num">{r.entries ? formatPercent(r.passRate) : "—"}</td>
                  <td>
                    {r.entries ? (
                      <Badge tone={r.average >= 80 ? "green" : r.average >= 60 ? "navy" : r.average >= 50 ? "amber" : "red"}>
                        {r.average >= 80 ? "Advanced" : r.average >= 60 ? "Proficient" : r.average >= 50 ? "Basic" : "Below Basic"}
                      </Badge>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="Pupils with no mark" action={<Link className="link" to="/sba">Enter SBA scores</Link>} />
        <div className="card-body">
          {(() => {
            const missing = studentIds
              .map((id) => db.students.find((s) => s.id === id))
              .filter((s): s is Student => Boolean(s))
              .filter((s) => !db.scores.some((x) => x.studentId === s.id && x.term === term));
            if (missing.length === 0) return <p className="muted" style={{ margin: 0 }}>Every pupil in this group has at least one score.</p>;
            return (
              <>
                <p style={{ marginTop: 0 }}><b>{missing.length}</b> pupils have no score for this term. Their class will show a lower graded count.</p>
                <p className="muted" style={{ marginBottom: 0 }}>{missing.slice(0, 6).map((s) => s.name).join(", ")}{missing.length > 6 ? " and others" : ""}</p>
              </>
            );
          })()}
        </div>
      </Card>
    </>
  );
}
