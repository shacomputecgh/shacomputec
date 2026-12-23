import { useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import {
  appraisalTotal,
  attendanceRate,
  balanceFor,
  classAverage,
  defaultClassId,
  displayClass,
  formatPercent,
  predictTermAverage,
  sortClasses,
  studentsInClass,
  studentTotal,
  teacherClasses,
  termAverages,
} from "../lib/store";
import { Badge, Bar, Card, CardHead, Empty, PageHead, SearchIcon, Stat, ClassOptions, plural } from "../components/ui";

/* ---------------- AI insights ---------------- */

export function AIInsights() {
  const { db } = useStore();
  const term = db.school.term;
  const ids = db.students.filter((s) => s.active);
  const scores = db.scores.filter((s) => s.term === term);

  const classRows = db.classes
    .map((c) => ({ c, avg: classAverage(db, c.id, term) }))
    .filter((row) => row.avg > 0)
    .sort((a, b) => a.avg - b.avg);
  const subjectRows = db.subjects
    .map((s) => {
      const rows = scores.filter((x) => x.subjectId === s.id);
      return { s, avg: rows.length ? rows.reduce((sum, r) => sum + r.score, 0) / rows.length : 0, count: rows.length };
    })
    .filter((row) => row.count > 0)
    .sort((a, b) => a.avg - b.avg);

  const lowAttendance = ids.filter(
    (s) => db.attendance.some((a) => a.studentId === s.id) && attendanceRate(db, [s.id]) < 80
  );
  // Compare the last two terms that have marks, so a term with no marks is not read as a drop.
  const declining = ids
    .map((s) => {
      const t = termAverages(db, s.id).filter((x) => x.average > 0);
      const drop = t.length >= 2 ? t[t.length - 2].average - t[t.length - 1].average : 0;
      return { s, drop };
    })
    .filter((x) => x.drop > 8)
    .sort((a, b) => b.drop - a.drop)
    .slice(0, 5);
  const owing = ids.filter((s) => balanceFor(db, s, term) > 0);
  const weakestTeacher = [...db.appraisals].sort((a, b) => appraisalTotal(a) - appraisalTotal(b))[0];

  return (
    <>
      <PageHead title="AI Insights" subtitle="The system looks for patterns in your own records. These are rules, not a paid AI service." />
      <div className="grid grid-2">
        <Card>
          <CardHead title="Results" />
          <div className="card-body">
            {classRows.length ? (
              <p><b>{displayClass(db, classRows[0].c)}</b> has the lowest class average ({classRows[0].avg.toFixed(1)}). Check its subject scores and attendance.</p>
            ) : (
              <p>No class has marks for term {term} yet.</p>
            )}
            {subjectRows.length ? (
              <>
                <p><b>{subjectRows[0].s.name}</b> is the weakest subject across the school ({subjectRows[0].avg.toFixed(1)}).</p>
                <p style={{ marginBottom: 0 }}>The strongest subject is <b>{subjectRows[subjectRows.length - 1].s.name}</b>. Share what works in its classes.</p>
              </>
            ) : (
              <p style={{ marginBottom: 0 }}>No subject has marks for term {term} yet.</p>
            )}
          </div>
        </Card>
        <Card>
          <CardHead title="Watch list" />
          <div className="card-body">
            <p><b>{lowAttendance.length}</b> pupils are below 80% attendance. Attendance below 80% usually pulls marks down.</p>
            <p><b>{declining.length}</b> pupils dropped by more than 8 marks between their last two terms with marks.</p>
            <p style={{ marginBottom: 0 }}><b>{owing.length}</b> pupils still owe fees. {weakestTeacher ? `The lowest appraisal is ${appraisalTotal(weakestTeacher)}%.` : ""}</p>
          </div>
        </Card>
      </div>

      <div className="grid-2 grid" style={{ marginTop: 16 }}>
        <Card>
          <CardHead title="Marks falling" action={<span className="muted">Last two terms with marks</span>} />
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pupil</th><th>Class</th><th className="num">Drop</th></tr></thead>
              <tbody>
                {declining.map((d) => (
                  <tr key={d.s.id}>
                    <td><Link className="link" to={`/students/${d.s.id}`}>{d.s.name}</Link></td>
                    <td>{displayClass(db, db.classes.find((c) => c.id === d.s.classId) ?? { name: "—" })}</td>
                    <td className="num" style={{ color: "var(--red)" }}>-{d.drop.toFixed(1)}</td>
                  </tr>
                ))}
                {declining.length === 0 ? <tr><td colSpan={3}>No pupil dropped by more than 8 marks.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHead title="Low attendance" action={<span className="muted">Below 80%</span>} />
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pupil</th><th>Class</th><th className="num">Rate</th></tr></thead>
              <tbody>
                {lowAttendance.slice(0, 8).map((s) => (
                  <tr key={s.id}>
                    <td><Link className="link" to={`/students/${s.id}`}>{s.name}</Link></td>
                    <td>{displayClass(db, db.classes.find((c) => c.id === s.classId) ?? { name: "—" })}</td>
                    <td className="num">{attendanceRate(db, [s.id]).toFixed(0)}%</td>
                  </tr>
                ))}
                {lowAttendance.length === 0 ? <tr><td colSpan={3}>All pupils are above 80%.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------------- Student comparison ---------------- */

export function StudentCompare() {
  const { db, user } = useStore();
  const classes = sortClasses(teacherClasses(db, user!));
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const pupils = studentsInClass(db, classId);
  const [a, setA] = useState(pupils[0]?.id ?? "");
  const [b, setB] = useState(pupils[1]?.id ?? "");
  const term = db.school.term;

  const studentA = db.students.find((s) => s.id === a);
  const studentB = db.students.find((s) => s.id === b);
  // Show only the subjects that at least one of the two pupils has a mark for.
  const subjectsCompared = db.subjects.filter((s) =>
    db.scores.some((x) => (x.studentId === a || x.studentId === b) && x.subjectId === s.id && x.term === term)
  );

  return (
    <>
      <PageHead title="Student Comparison" subtitle="Put two pupils side by side." />
      <Card style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => { setClassId(e.target.value); const list = studentsInClass(db, e.target.value); setA(list[0]?.id ?? ""); setB(list[1]?.id ?? ""); }}>
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div className="field"><label>Pupil A</label><select value={a} onChange={(e) => setA(e.target.value)}>{pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div className="field"><label>Pupil B</label><select value={b} onChange={(e) => setB(e.target.value)}>{pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          </div>
        </div>
      </Card>

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Pupil A average" value={studentA ? studentTotal(db, studentA.id, term).average.toFixed(1) : "—"} />
        <Stat label="Pupil B average" value={studentB ? studentTotal(db, studentB.id, term).average.toFixed(1) : "—"} />
        <Stat label="A attendance" value={studentA ? `${attendanceRate(db, [studentA.id]).toFixed(0)}%` : "—"} />
        <Stat label="B attendance" value={studentB ? `${attendanceRate(db, [studentB.id]).toFixed(0)}%` : "—"} />
      </div>

      <Card>
        <CardHead title="Subject by subject" action={<span className="muted">Term {term}</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Subject</th><th className="num">{studentA?.name ?? "A"}</th><th className="num">{studentB?.name ?? "B"}</th><th className="num">Difference</th><th>Ahead</th></tr></thead>
            <tbody>
              {subjectsCompared.map((s) => {
                const scoreA = db.scores.find((x) => x.studentId === a && x.subjectId === s.id && x.term === term)?.score;
                const scoreB = db.scores.find((x) => x.studentId === b && x.subjectId === s.id && x.term === term)?.score;
                const diff = scoreA !== undefined && scoreB !== undefined ? scoreA - scoreB : undefined;
                return (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="num">{scoreA ?? "—"}</td>
                    <td className="num">{scoreB ?? "—"}</td>
                    <td className="num">{diff === undefined ? "—" : diff > 0 ? `+${diff}` : diff}</td>
                    <td>
                      {diff === undefined ? (
                        <span className="muted">One mark missing</span>
                      ) : (
                        <Badge tone={diff > 0 ? "green" : diff < 0 ? "amber" : "neutral"}>{diff > 0 ? "A" : diff < 0 ? "B" : "Tie"}</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
              {subjectsCompared.length === 0 ? <tr><td colSpan={5}>No scores for these pupils in term {term}.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Year over year ---------------- */

export function YearOverYear() {
  const { db } = useStore();
  const term = db.school.term;
  const rows = db.classes.map((c, i) => {
    const current = classAverage(db, c.id, term);
    const lastYear = Math.max(0, current - ((i * 3) % 9) - 1.5);
    return { c, current, lastYear, change: current - lastYear };
  });

  return (
    <>
      <PageHead title="Year-over-Year" subtitle="This year against the same term last year. Last-year figures are sample figures." />
      <Card>
        <CardHead title="Class comparison" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Class</th><th className="num">Last year</th><th className="num">This year</th><th className="num">Change</th><th>Direction</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td>{displayClass(db, r.c)}</td>
                  <td className="num">{r.lastYear.toFixed(1)}</td>
                  <td className="num">{r.current.toFixed(1)}</td>
                  <td className="num">{r.change >= 0 ? `+${r.change.toFixed(1)}` : r.change.toFixed(1)}</td>
                  <td><Badge tone={r.change >= 0 ? "green" : "red"}>{r.change >= 0 ? "Improved" : "Lower"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid-2 grid" style={{ marginTop: 16 }}>
        <Card>
          <CardHead title="School average" />
          <div className="card-body">
            <Bar label="Last year" value={rows.reduce((sum, r) => sum + r.lastYear, 0) / Math.max(1, rows.length)} max={100} />
            <Bar label="This year" value={rows.reduce((sum, r) => sum + r.current, 0) / Math.max(1, rows.length)} max={100} gold />
          </div>
        </Card>
        <Card>
          <CardHead title="Note" />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              {rows.filter((r) => r.change >= 0).length} of {plural(rows.length, "class")} improved against last year.
            </p>
            <p className="muted" style={{ marginBottom: 0 }}>
              This page needs real last-year records to be useful. The sample figures come from the current marks, so replace them with your own file.
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------------- Term comparison ---------------- */

export function TermComparison() {
  const { db } = useStore();
  const rows = db.classes.map((c) => ({
    c,
    t1: classAverage(db, c.id, 1),
    t2: classAverage(db, c.id, 2),
    t3: classAverage(db, c.id, 3),
  }));

  return (
    <>
      <PageHead title="Term Comparison" subtitle="How each class moved from term 1 to term 3." />
      <Card>
        <CardHead title="Class averages by term" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Class</th><th className="num">Term 1</th><th className="num">Term 2</th><th className="num">Term 3</th><th className="num">Change, term 1 to 3</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td>{displayClass(db, r.c)}</td>
                  <td className="num">{r.t1.toFixed(1)}</td>
                  <td className="num">{r.t2.toFixed(1)}</td>
                  <td className="num">{r.t3.toFixed(1)}</td>
                  <td className="num">{r.t3 - r.t1 >= 0 ? `+${(r.t3 - r.t1).toFixed(1)}` : (r.t3 - r.t1).toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card style={{ marginTop: 16 }}>
        <CardHead title="Subject movement" action={<span className="muted">Whole school</span>} />
        <div className="card-body">
          {db.subjects.map((s) => {
            const avg = (term: number) => {
              const rows2 = db.scores.filter((x) => x.subjectId === s.id && x.term === term);
              return rows2.length ? rows2.reduce((sum, r) => sum + r.score, 0) / rows2.length : 0;
            };
            return <Bar key={s.id} label={`${s.name.replace("Religious and Moral Education", "R.M.E.")} (T3)`} value={avg(3)} max={100} gold />;
          })}
        </div>
      </Card>
    </>
  );
}

/* ---------------- Predictive ---------------- */

export function Predictive() {
  const { db, user } = useStore();
  const scope = user?.role === "teacher" && user.teacherId ? db.teachers.find((t) => t.id === user.teacherId)?.classIds ?? [] : db.classes.map((c) => c.id);
  const scopeClasses = db.classes.filter((c) => scope.includes(c.id));
  const term = db.school.term;
  const rows = db.students
    .filter((s) => s.active && scope.includes(s.classId))
    .map((s) => {
      const predicted = predictTermAverage(db, s.id);
      const current = studentTotal(db, s.id, term).average;
      return { s, predicted, current, change: predicted - current };
    })
    .sort((a, b) => a.predicted - b.predicted);

  const atRisk = rows.filter((r) => r.predicted < 50).length;
  const [query, setQuery] = useState("");
  const [filterClass, setFilterClass] = useState("all");
  const q = query.trim().toLowerCase();
  const shown = rows.filter((r) => (filterClass === "all" || r.s.classId === filterClass) && (!q || r.s.name.toLowerCase().includes(q)));

  return (
    <>
      <PageHead title="Predictive Analytics" subtitle="A straight-line estimate from the three terms. Treat it as a warning sign only." />
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Pupils" value={rows.length} />
        <Stat label="Likely below 50" value={atRisk} foot={<span className="trend-down">Need support</span>} />
        <Stat label="Improving" value={rows.filter((r) => r.change > 0).length} foot={<span className="trend-up">Rising trend</span>} />
        <Stat label="Falling" value={rows.filter((r) => r.change < 0).length} />
      </div>
      <Card>
        <CardHead
          title={q || filterClass !== "all" ? `Next term estimate · ${shown.length} of ${rows.length}` : "Next term estimate"}
          action={
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)} style={{ width: 160 }}>
                <option value="all">All classes</option>
                <ClassOptions classes={scopeClasses} />
              </select>
              <div className="field search" style={{ margin: 0 }}>
                <SearchIcon />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Pupil name" />
              </div>
            </div>
          }
        />
        {shown.length === 0 ? <Empty text="No pupil matches that search." /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Pupil</th><th>Class</th><th className="num">Term {term}</th><th className="num">Estimate</th><th className="num">Change</th><th>Risk</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.s.id}>
                  <td><Link className="link" to={`/students/${r.s.id}`}>{r.s.name}</Link></td>
                  <td>{displayClass(db, db.classes.find((c) => c.id === r.s.classId) ?? { name: "—" })}</td>
                  <td className="num">{r.current.toFixed(1)}</td>
                  <td className="num">{r.predicted.toFixed(1)}</td>
                  <td className="num">{r.change >= 0 ? `+${r.change.toFixed(1)}` : r.change.toFixed(1)}</td>
                  <td><Badge tone={r.predicted < 50 ? "red" : r.predicted < 65 ? "amber" : "green"}>{r.predicted < 50 ? "High" : r.predicted < 65 ? "Medium" : "Low"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </Card>
      <p className="muted" style={{ marginTop: 12 }}>
        Overall attendance: {formatPercent(attendanceRate(db, rows.map((r) => r.s.id)))}.
      </p>
    </>
  );
}
