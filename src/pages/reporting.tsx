import { useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import {
  attendanceRate,
  balanceFor,
  baseClassName,
  classAverage,
  beceAggregateOf,
  collectedFor,
  defaultClassId,
  displayClass,
  expectedFor,
  formatPercent,
  gradeSpread,
  money,
  newId,
  rankedClass,
  SHS_CORE_SUBJECTS,
  hasSubjectRecord,
  sbaParts,
  shortSubject,
  subjectDisplayMark,
  sortClasses,
  studentsInClass,
  studentTotal,
  subjectsForClass,
  teacherClasses,
  todayISO,
  wasceAggregateOf,
} from "../lib/store";
import { grade, wasceGrade } from "../lib/types";
import { printLandscape, printPage, saveFitPdf } from "../lib/pdf";
import DeveloperFooter from "../components/DeveloperFooter";
import type { DB, SchoolClass, SPIPItem, Student, Subject } from "../lib/types";
import { Bar, Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat, ClassOptions, plural } from "../components/ui";

/* ---------------- School overview ---------------- */

export function SchoolOverview() {
  const { db } = useStore();
  const term = db.school.term;
  const ids = db.students.filter((s) => s.active).map((s) => s.id);
  const totals = db.students
    .filter((s) => s.active)
    .flatMap((st) => subjectsForClass(db, st.classId).map((s) => sbaParts(db, st.id, s.id, term).total))
    .filter((t) => t > 0);
  const average = totals.length ? totals.reduce((sum, t) => sum + t, 0) / totals.length : 0;

  return (
    <>
      <PageHead title="School Overview" subtitle="One page for the whole school." />
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Pupils" value={ids.length} foot={<span>{plural(db.classes.length, "class")}</span>} />
        <Stat label="Teaching staff" value={db.teachers.length} foot={<span>{db.staff.length} on the payroll</span>} />
        <Stat label="School average" value={average.toFixed(1)} foot={<span>Term {term}</span>} />
        <Stat label="Attendance" value={formatPercent(attendanceRate(db, ids))} foot={<span>All classes</span>} />
      </div>
      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Class averages" action={<Link className="link" to="/broadsheet" style={{ fontSize: 12 }}>Broadsheet</Link>} />
          <div className="card-body">
            {db.classes.map((c) => <Bar key={c.id} label={displayClass(db, c)} value={classAverage(db, c.id, term)} max={100} gold />)}
          </div>
        </Card>
        <Card>
          <CardHead title="Fees and enrollment" />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>Term {term} collection</p>
            <div className="stat-value" style={{ fontSize: 26 }}>{money(collectedFor(db, term))}</div>
            <p className="muted">of {money(expectedFor(db, term))}</p>
            <div className="bar-track" style={{ height: 10, marginBottom: 14 }}>
              <span className="bar-fill gold" style={{ display: "block", width: `${expectedFor(db, term) ? (collectedFor(db, term) / expectedFor(db, term)) * 100 : 0}%` }} />
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              {(() => {
                const owing = db.students.filter((s) => balanceFor(db, s, term) > 0).length;
                return `${plural(owing, "pupil")} ${owing === 1 ? "still owes" : "still owe"} money.`;
              })()}
            </p>
          </div>
        </Card>
      </div>
      <Card>
        <CardHead title="Notices" action={<Link className="link" to="/notices" style={{ fontSize: 12 }}>All notices</Link>} />
        <div className="card-body">
          {db.notices.slice(0, 4).map((n) => (
            <div key={n.id} style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 600 }}>{n.title}</div>
              <div className="muted">{new Date(n.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} · {n.author}</div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

/* ---------------- Performance profile ---------------- */

export function PerformanceProfile() {
  const { db } = useStore();
  const term = db.school.term;
  const classRows = [...db.classes].map((c) => ({ c, avg: classAverage(db, c.id, term) })).filter((r) => r.avg > 0).sort((a, b) => b.avg - a.avg);
  const allClassRows = [...db.classes].map((c) => ({ c, avg: classAverage(db, c.id, term) })).sort((a, b) => b.avg - a.avg);
  const subjectRows = db.subjects
    .map((s) => {
      const rows = db.students.map((st) => sbaParts(db, st.id, s.id, term).total).filter((t) => t > 0);
      return { subject: s, avg: rows.length ? rows.reduce((sum, t) => sum + t, 0) / rows.length : 0, count: rows.length };
    })
    .filter((r) => r.count > 0)
    .sort((a, b) => a.avg - b.avg);
  const allTotals = db.students.flatMap((st) => db.subjects.map((s) => sbaParts(db, st.id, s.id, term).total)).filter((t) => t > 0);
  const passes = allTotals.filter((t) => t >= 50).length;
  const total = allTotals.length;

  return (
    <>
      <PageHead title="School Performance Profile" subtitle="A short profile of results, attendance and standards." />
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Pass rate" value={`${total ? ((passes / total) * 100).toFixed(0) : 0}%`} foot={<span>Marks of 50 and above</span>} />
        <Stat label="Best class" value={classRows[0]?.c.name ?? "—"} foot={<span>{classRows[0] ? `${classRows[0].avg.toFixed(1)} average` : "No marks yet"}</span>} />
        <Stat label="Weakest subject" value={subjectRows[0]?.subject.name.replace("Religious and Moral Education", "R.M.E.") ?? "—"} foot={<span>{subjectRows[0] ? `${subjectRows[0].avg.toFixed(1)} average` : "No marks yet"}</span>} />
        <Stat label="Strongest subject" value={subjectRows[subjectRows.length - 1]?.subject.name ?? "—"} foot={<span>{subjectRows[subjectRows.length - 1] ? `${subjectRows[subjectRows.length - 1].avg.toFixed(1)} average` : "No marks yet"}</span>} />
      </div>
      <div className="grid-2 grid">
        <Card>
          <CardHead title="Class ranking" />
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Class</th><th className="num">Average</th><th className="num">Attendance</th></tr></thead>
              <tbody>
                {allClassRows.map((r, i) => (
                  <tr key={r.c.id}>
                    <td>{i + 1}</td><td>{displayClass(db, r.c)}</td><td className="num">{r.avg.toFixed(1)}</td>
                    <td className="num">{attendanceRate(db, studentsInClass(db, r.c.id).map((p) => p.id)).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHead title="Summary for the file" />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              {db.school.name} has {plural(db.students.filter((s) => s.active).length, "pupil")} in {plural(db.classes.length, "class")}, with {plural(db.teachers.length, "teacher")}.
              The school average for term {term} is{" "}
              <b>{(allTotals.reduce((sum, t) => sum + t, 0) / Math.max(1, allTotals.length)).toFixed(1)}</b>.
            </p>
            {classRows.length ? (
              <p className="muted">
                {displayClass(db, classRows[0].c)} leads with {classRows[0].avg.toFixed(1)}. {classRows.length > 1 ? `${displayClass(db, classRows[classRows.length - 1].c)} needs support at ${classRows[classRows.length - 1].avg.toFixed(1)}.` : ""}
              </p>
            ) : (
              <p className="muted">No class has marks for term {term} yet.</p>
            )}
            <p className="muted" style={{ marginBottom: 0 }}>
              {subjectRows[0]
                ? `${subjectRows[0].subject.name} is the weakest subject. Put staff training and extra classes there first.`
                : "No subject has marks for this term yet. Enter scores to see the weakest subject."}
            </p>
          </div>
        </Card>
      </div>
      <Card style={{ marginTop: 16 }}>
        <CardHead title="Grade spread" />
        <div className="card-body">
          {gradeSpread(db, db.classes.map((c) => c.id), term).map((g) => (
            <Bar key={g.grade} label={`Grade ${g.grade}`} value={g.count} max={Math.max(...gradeSpread(db, db.classes.map((c) => c.id), term).map((x) => x.count), 1)} />
          ))}
        </div>
      </Card>
    </>
  );
}

/* ---------------- Broadsheet ---------------- */

export function Broadsheet() {
  const { db, user } = useStore();
  const classes = teacherClasses(db, user!);
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [term, setTerm] = useState(db.school.term);
  const rows = classId ? rankedClass(db, classId, term) : [];
  const [busy, setBusy] = useState(false);
  const listed = classId ? subjectsForClass(db, classId) : [];
  // Basic 7 to 9 (JHS) also show the best six aggregate and the BECE aggregate.
  const isJhs = db.classes.find((c) => c.id === classId)?.level === "Basic";

  /** The grades of the subjects that have a mark, lowest first. */
  function rowGrades(studentId: string): { id: string; g: number }[] {
    return listed
      .map((s) => {
        const mark = subjectDisplayMark(sbaParts(db, studentId, s.id, term));
        if (mark === null || !(mark > 0)) return null;
        const isShs = db.classes.find((c) => c.id === db.students.find((st) => st.id === studentId)?.classId)?.level === "SHS";
        return { id: s.id, g: isShs ? wasceGrade(mark).grade : grade(mark).grade };
      })
      .filter((x): x is { id: string; g: number } => x !== null);
  }

  /** The sum of the six best grades. A lower number is better. */
  function bestSix(studentId: string): number | string {
    const gs = rowGrades(studentId).map((x) => x.g).sort((a, b) => a - b).slice(0, 6);
    return gs.length === 6 ? gs.reduce((sum, g) => sum + g, 0) : "—";
  }

  /** The four core grades plus the two best elective grades. A lower number is better. */
  function beceAggregate(studentId: string): number | string {
    const agg = beceAggregateOf(rowGrades(studentId).map((x) => ({ subjectId: x.id, grade: x.g })));
    return agg ?? "—";
  }

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Class Broadsheet</h1>
          <p>All subjects, totals and positions for one class.</p>
        </div>
        <div className="actions">
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const cls = db.classes.find((c) => c.id === classId);
                const className = (cls ? displayClass(db, cls) : "class").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
                await saveFitPdf("broadsheet", `Broadsheet-${className}-term-${term}.pdf`, "landscape");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Making PDF…" : "Download PDF"}
          </button>
          <button className="btn btn-primary" onClick={printPage}>Print broadsheet</button>
        </div>
      </div>
      <Card className="no-print" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field"><label>Class</label><select value={classId} onChange={(e) => setClassId(e.target.value)}><ClassOptions classes={classes} /></select></div>
            <div className="field"><label>Term</label><select value={term} onChange={(e) => setTerm(Number(e.target.value))}>{[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}</select></div>
          </div>
        </div>
      </Card>

      <div className="report" id="broadsheet" style={{ maxWidth: "none" }}>
        <div className="report-head">
          <h1>{db.school.name}</h1>
          <div className="motto">{db.school.motto}</div>
          <h2>
            Class broadsheet — {db.classes.find((c) => c.id === classId) ? displayClass(db, db.classes.find((c) => c.id === classId)!) : "—"}
            {isJhs ? ` (Basic ${Number((db.classes.find((c) => c.id === classId)?.name.match(/\d+/)?.[0] ?? "1")) + 6})` : ""}, term {term}
          </h2>
        </div>
        <div className="table-wrap">
          <table className="broadsheet-table">
            <thead>
              <tr>
                <th>#</th><th>Student</th>
                {listed.map((s) => <th key={s.id} className="num">{shortSubject(s.name)}</th>)}
                <th className="num">Total</th><th className="num">Average</th><th className="num">Pos.</th>
                {isJhs ? <th className="num">Best 6</th> : null}
                {isJhs ? <th className="num">Agg 4C+2E</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.student.id}>
                  <td>{r.position}</td>
                  <td>{r.student.name}</td>
                  {listed.map((s) => {
                    const mark = subjectDisplayMark(sbaParts(db, r.student.id, s.id, term));
                    return <td key={s.id} className="num">{mark === null ? "—" : mark.toFixed(1)}</td>;
                  })}
                  <td className="num">{studentTotal(db, r.student.id, term).total}</td>
                  <td className="num">{r.average.toFixed(1)}</td>
                  <td className="num">{r.position}</td>
                  {isJhs ? <td className="num">{bestSix(r.student.id)}</td> : null}
                  {isJhs ? <td className="num">{beceAggregate(r.student.id)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isJhs ? (
          <p style={{ margin: "6px 4px 0", fontSize: 11, color: "#33415c" }}>
            Best 6: the six best grades added. Agg 4C+2E: the four core grades (English, Mathematics,
            Science, Social Studies) and the two best elective grades, added. A lower number is better.
          </p>
        ) : null}
        <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- Master sheets (one class, or a whole grade) ---------------- */

/** True for the language subjects, which only show when a class has a mark. */
const isLanguageSubject = (subjectId: string) =>
  subjectId.startsWith("gh-") || subjectId === "fre" || subjectId === "arabic";

/**
 * One row for each pupil: the raw mark and the grade of each subject, the
 * Total, the Aggregate and the Average. Rows are ordered by average, and the
 * position runs over every pupil in the list. Basic and SHS grades both work.
 */
function masterRowsFor(db: DB, pupils: Student[], listed: Subject[], term: number) {
  const shsOf = (student: Student) => db.classes.find((c) => c.id === student.classId)?.level === "SHS";
  return pupils
    .map((student) => {
      const isShs = shsOf(student);
      const cells = listed.map((s) => {
        const parts = sbaParts(db, student.id, s.id, term);
        const present = hasSubjectRecord(parts);
        if (!present) return { s, mark: "—", grade: "—", gradeNum: null as number | null, total: 0, recorded: false, complete: false };
        const complete = isShs ? parts.shsStatus === "complete" : parts.total > 0;
        const shown = subjectDisplayMark(parts);
        if (shown === null) {
          const special = isShs && (parts.shsStatus === "absent" || parts.shsStatus === "missing") ? parts.shsStatus : "—";
          return { s, mark: special === "—" ? "—" : special, grade: "—", gradeNum: null as number | null, total: 0, recorded: true, complete: false };
        }
        const g = isShs ? wasceGrade(shown) : grade(shown);
        return {
          s,
          mark: shown.toFixed(1),
          grade: complete ? (isShs ? wasceGrade(shown).label : String(g.grade)) : "—",
          gradeNum: complete ? g.grade : null,
          total: shown,
          recorded: true,
          complete,
        };
      });
      const done = cells.filter((c) => c.recorded && c.complete);
      const total = done.reduce((sum, c) => sum + c.total, 0);
      // Aggregate: like the report sheet. SHS takes the best three core grades
      // plus the best three elective grades. Basic takes the six best grades.
      // A lower number is better. "—" until enough grades are in.
      const grades = done.map((c) => ({ subjectId: c.s.id, grade: c.gradeNum }));
      const aggregate = isShs
        ? wasceAggregateOf(grades)
        : done.length
        ? [...grades].map((g) => g.grade ?? 0).sort((a, b) => a - b).slice(0, 6).reduce((sum, g) => sum + g, 0)
        : null;
      return { student, cells, total, aggregate, average: done.length ? total / done.length : 0 };
    })
    .sort((a, b) => b.average - a.average)
    .map((row, index) => ({ ...row, position: index + 1 }));
}

/* ---------------- Class master sheet ---------------- */

export function ClassMasterSheet() {
  const { db, user } = useStore();
  const classes = teacherClasses(db, user!);
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [term, setTerm] = useState(db.school.term);
  const [busy, setBusy] = useState(false);
  const classroom = db.classes.find((c) => c.id === classId);
  const isShs = classroom?.level === "SHS";
  const pupils = classId ? studentsInClass(db, classId) : [];

  // Show the subjects the class really studies: SHS core subjects and the
  // electives chosen for the class, and a language only when the class has a
  // mark in it. Each active subject gets one column pair: mark, then grade.
  const electives = classroom?.level === "SHS" ? classroom.electives ?? [] : [];
  const classHasMark = (subjectId: string) =>
    pupils.some((p) => hasSubjectRecord(sbaParts(db, p.id, subjectId, term)));
  const listed = (classId ? subjectsForClass(db, classId) : []).filter((s) => {
    if (isLanguageSubject(s.id)) return classHasMark(s.id);
    if (!isShs || SHS_CORE_SUBJECTS.includes(s.id)) return true;
    return electives.length ? electives.includes(s.id) : classHasMark(s.id);
  });
  const rows = masterRowsFor(db, pupils, listed, term);

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Class Master Sheet</h1>
          <p>
            Every pupil in the class, every subject. Each subject shows the raw mark first, then the grade.
            {isShs ? " SHS grades use WASSCE letters (A1 is best, F9 is a fail)." : " Grades run from 1 (best) to 9 (fail)."}
          </p>
        </div>
        <div className="actions">
          <button
            className="btn"
            disabled={busy || !rows.length}
            onClick={async () => {
              setBusy(true);
              try {
                const className = (classroom ? displayClass(db, classroom) : "class").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
                await saveFitPdf("master-sheet", `Class-Master-Sheet-${className}-term-${term}.pdf`, "landscape");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Making PDF…" : "Download PDF"}
          </button>
          <button className="btn btn-primary" onClick={printLandscape} disabled={!rows.length}>Print master sheet</button>
        </div>
      </div>
      <Card className="no-print" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field"><label>Class</label><select value={classId} onChange={(e) => setClassId(e.target.value)}><ClassOptions classes={classes} /></select></div>
            <div className="field"><label>Term</label><select value={term} onChange={(e) => setTerm(Number(e.target.value))}>{[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}</select></div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">
              {plural(rows.length, "pupil")} · {plural(listed.length, "subject")}
            </div>
          </div>
        </div>
      </Card>

      <div className="report" id="master-sheet" style={{ maxWidth: "none" }}>
        <div className="report-head">
          <h1>{db.school.name}</h1>
          <div className="motto">{db.school.motto}</div>
          <h2>
            Class master sheet — {classroom ? displayClass(db, classroom) : "—"}, term {term} · {db.school.academicYear}
          </h2>
        </div>
        {rows.length === 0 || listed.length === 0 ? (
          <Empty text="Choose a class with pupils and subjects to see the master sheet." />
        ) : (
          <div className="table-wrap">
            <table className="broadsheet-table master-table">
              <thead>
                <tr>
                  <th rowSpan={2}>#</th>
                  <th rowSpan={2}>Student</th>
                  {listed.map((s) => (
                    <th key={s.id} colSpan={2} className="num master-sub">{shortSubject(s.name)}</th>
                  ))}
                  <th rowSpan={2} className="num master-total">Total</th>
                  <th rowSpan={2} className="num master-total">Aggregate</th>
                  <th rowSpan={2} className="num master-total">Average</th>
                  <th rowSpan={2} className="num master-total">Pos.</th>
                </tr>
                <tr>
                  {listed.flatMap((s) => [
                    <th key={`${s.id}-mark`} className="num master-mark">Mark</th>,
                    <th key={`${s.id}-grade`} className="num master-grade">Grade</th>,
                  ])}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.student.id}>
                    <td className="num">{r.average > 0 ? r.position : "—"}</td>
                    <td>{r.student.name}</td>
                    {r.cells.flatMap((c) => [
                      <td key={`${r.student.id}-${c.s.id}-mark`} className="num master-mark">{c.mark}</td>,
                      <td key={`${r.student.id}-${c.s.id}-grade`} className={`num master-grade${c.grade !== "—" ? ` g-${c.grade}` : ""}`}>{c.grade}</td>,
                    ])}
                    <td className="num master-total">{r.total ? r.total.toFixed(1) : "—"}</td>
                    <td className="num master-total">{r.aggregate ?? "—"}</td>
                    <td className="num master-total">{r.average > 0 ? r.average.toFixed(1) : "—"}</td>
                    <td className="num master-total">{r.average > 0 ? r.position : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ margin: "6px 4px 0", fontSize: 11, color: "#33415c" }}>
          Each subject: raw mark first, then the grade. Total and average use only the subjects with a mark.
          {isShs
            ? " SHS grades: A1 is best, F9 is a fail. Aggregate: best three core grades plus best three elective grades; lower is better."
            : " Grades: 1 is best, 9 is a fail. Aggregate: sum of the six best grades; lower is better."}
        </p>
        <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- Grade master sheet (all classes of one grade) ---------------- */

export function GradeMasterSheet() {
  const { db, user } = useStore();
  const classes = teacherClasses(db, user!);
  // One group for each grade: every stream with the same base name, for
  // example "JHS 3" for JHS 3A, JHS 3B and JHS 3C.
  const grades: { name: string; classes: SchoolClass[] }[] = [];
  for (const c of sortClasses(classes)) {
    const name = baseClassName(c.name, c.stream);
    const found = grades.find((g) => g.name === name);
    if (found) found.classes.push(c);
    else grades.push({ name, classes: [c] });
  }
  const firstWithPupils = grades.find((g) => g.classes.some((c) => studentsInClass(db, c.id).length > 0));
  const [gradeName, setGradeName] = useState((firstWithPupils ?? grades[0])?.name ?? "");
  const [term, setTerm] = useState(db.school.term);
  const [busy, setBusy] = useState(false);

  const grade = grades.find((g) => g.name === gradeName);
  const gradeClasses = grade?.classes ?? [];
  const pupils = gradeClasses
    .flatMap((c) => studentsInClass(db, c.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const levelOf = (student: Student) => db.classes.find((c) => c.id === student.classId)?.level;
  const gradeIsShs = gradeClasses.length > 0 && gradeClasses.every((c) => c.level === "SHS");
  const gradeHasMark = (subjectId: string) =>
    pupils.some((p) => {
      const parts = sbaParts(db, p.id, subjectId, term);
      return levelOf(p) === "SHS" ? parts.shsStatus !== undefined : parts.total > 0;
    });

  // Every subject studied by any class in the grade, in subject order.
  const seen = new Set<string>();
  const union: Subject[] = [];
  for (const c of gradeClasses) {
    for (const s of subjectsForClass(db, c.id)) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      union.push(s);
    }
  }
  const electives = new Set(gradeClasses.flatMap((c) => (c.level === "SHS" ? c.electives ?? [] : [])));
  const listed = union.filter((s) => {
    if (isLanguageSubject(s.id)) return gradeHasMark(s.id);
    if (!gradeIsShs || SHS_CORE_SUBJECTS.includes(s.id)) return true;
    return electives.size ? electives.has(s.id) : gradeHasMark(s.id);
  });
  const rows = masterRowsFor(db, pupils, listed, term);
  // Two subjects can share a short name, for example Asante Twi and Akuapem
  // Twi. Give each one its own name in the heading.
  const shortNames = listed.map((s) => shortSubject(s.name));
  const labelFor = (s: Subject) => {
    const label = shortSubject(s.name);
    if (shortNames.filter((x) => x === label).length === 1) return label;
    return s.name.match(/\(([^)]+)\)/)?.[1] ?? label;
  };
  const classList = gradeClasses.map((c) => displayClass(db, c)).join(", ");
  const classOf = (student: Student) => {
    const c = db.classes.find((x) => x.id === student.classId);
    return c ? displayClass(db, c) : "—";
  };

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Grade Master Sheet</h1>
          <p>
            Every pupil in one grade, across all its classes. Each subject shows the raw mark first, then the grade.
            {gradeIsShs ? " SHS grades use WASSCE letters (A1 is best, F9 is a fail)." : " Grades run from 1 (best) to 9 (fail)."}
          </p>
        </div>
        <div className="actions">
          <button
            className="btn"
            disabled={busy || !rows.length}
            onClick={async () => {
              setBusy(true);
              try {
                const safeGrade = (gradeName || "grade").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
                await saveFitPdf("grade-master-sheet", `Grade-Master-Sheet-${safeGrade}-term-${term}.pdf`, "landscape");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Making PDF…" : "Download PDF"}
          </button>
          <button className="btn btn-primary" onClick={printLandscape} disabled={!rows.length}>Print master sheet</button>
        </div>
      </div>
      <Card className="no-print" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field">
              <label>Grade</label>
              <select value={gradeName} onChange={(e) => setGradeName(e.target.value)}>
                {grades.map((g) => (
                  <option key={g.name} value={g.name}>
                    {g.name}{g.classes.length > 1 ? ` (${g.classes.length} classes)` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="field"><label>Term</label><select value={term} onChange={(e) => setTerm(Number(e.target.value))}>{[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}</select></div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">
              {plural(rows.length, "pupil")} · {plural(gradeClasses.length, "class", "classes")} · {plural(listed.length, "subject")}
            </div>
          </div>
        </div>
      </Card>

      <div className="report" id="grade-master-sheet" style={{ maxWidth: "none" }}>
        <div className="report-head">
          <h1>{db.school.name}</h1>
          <div className="motto">{db.school.motto}</div>
          <h2>
            Grade master sheet — {gradeName || "—"}{classList ? ` (${classList})` : ""}, term {term} · {db.school.academicYear}
          </h2>
        </div>
        {rows.length === 0 || listed.length === 0 ? (
          <Empty text="Choose a grade with pupils and subjects to see the master sheet." />
        ) : (
          <div className="table-wrap">
            <table className="broadsheet-table master-table">
              <thead>
                <tr>
                  <th rowSpan={2}>#</th>
                  <th rowSpan={2}>Student</th>
                  <th rowSpan={2}>Class</th>
                  {listed.map((s) => (
                    <th key={s.id} colSpan={2} className="num master-sub">{labelFor(s)}</th>
                  ))}
                  <th rowSpan={2} className="num master-total">Total</th>
                  <th rowSpan={2} className="num master-total">Aggregate</th>
                  <th rowSpan={2} className="num master-total">Average</th>
                  <th rowSpan={2} className="num master-total">Pos.</th>
                </tr>
                <tr>
                  {listed.flatMap((s) => [
                    <th key={`${s.id}-mark`} className="num master-mark">Mark</th>,
                    <th key={`${s.id}-grade`} className="num master-grade">Grade</th>,
                  ])}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.student.id}>
                    <td className="num">{r.average > 0 ? r.position : "—"}</td>
                    <td>{r.student.name}</td>
                    <td>{classOf(r.student)}</td>
                    {r.cells.flatMap((c) => [
                      <td key={`${r.student.id}-${c.s.id}-mark`} className="num master-mark">{c.mark}</td>,
                      <td key={`${r.student.id}-${c.s.id}-grade`} className={`num master-grade${c.grade !== "—" ? ` g-${c.grade}` : ""}`}>{c.grade}</td>,
                    ])}
                    <td className="num master-total">{r.total ? r.total.toFixed(1) : "—"}</td>
                    <td className="num master-total">{r.aggregate ?? "—"}</td>
                    <td className="num master-total">{r.average > 0 ? r.average.toFixed(1) : "—"}</td>
                    <td className="num master-total">{r.average > 0 ? r.position : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ margin: "6px 4px 0", fontSize: 11, color: "#33415c" }}>
          Each subject: raw mark first, then the grade. Total and average use only the subjects with a mark.
          Position is across the whole grade.
          {gradeIsShs
            ? " SHS grades: A1 is best, F9 is a fail. Aggregate: best three core grades plus best three elective grades; lower is better."
            : " Grades: 1 is best, 9 is a fail. Aggregate: sum of the six best grades; lower is better."}
        </p>
        <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- Submit school report ---------------- */

interface SubmittedReport {
  id: string;
  term: number;
  date: string;
  enrollment: string;
  attendance: string;
  remarks: string;
  author: string;
}

const REPORT_KEY = "sunrise.reports.v1";

export function SchoolReport() {
  const { db, user } = useStore();
  const [list, setList] = useState<SubmittedReport[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(REPORT_KEY) ?? "[]") as unknown;
      return Array.isArray(parsed) ? (parsed as SubmittedReport[]) : [];
    } catch {
      return [];
    }
  });
  const [form, setForm] = useState({ enrollment: String(db.students.filter((s) => s.active).length), attendance: "", remarks: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function submit() {
    const enrollment = Number(form.enrollment);
    const attendance = Number(form.attendance);
    if (form.enrollment.trim() === "" || !Number.isInteger(enrollment) || enrollment < 0) {
      setError("Enter the enrollment as a whole number of zero or more.");
      setMessage("");
      return;
    }
    if (form.attendance.trim() === "" || !Number.isFinite(attendance) || attendance < 0 || attendance > 100) {
      setError("Enter the attendance rate as a number from 0 to 100.");
      setMessage("");
      return;
    }
    if (!form.remarks.trim()) {
      setError("Write your remarks.");
      setMessage("");
      return;
    }
    setError("");
    const entry: SubmittedReport = {
      id: newId("rep"),
      term: db.school.term,
      date: todayISO(),
      enrollment: String(enrollment),
      attendance: String(attendance),
      remarks: form.remarks.trim(),
      author: user!.name,
    };
    const next = [entry, ...list];
    setList(next);
    localStorage.setItem(REPORT_KEY, JSON.stringify(next));
    setForm({ ...form, attendance: "", remarks: "" });
    setMessage("Report submitted.");
  }

  return (
    <>
      <PageHead title="Submit School Report" subtitle="Send the term return to the district office." />
      <div className="grid-2 grid">
        <Card>
          <CardHead title={`Term ${db.school.term} return`} />
          <div className="card-body">
            {error ? <div className="alert alert-error">{error}</div> : null}
            {message ? <div className="alert alert-info">{message}</div> : null}
            <Field label="Enrollment"><input type="number" min={0} value={form.enrollment} onChange={(e) => setForm({ ...form, enrollment: e.target.value })} /></Field>
            <Field label="Attendance rate (%)"><input type="number" min={0} max={100} value={form.attendance} onChange={(e) => setForm({ ...form, attendance: e.target.value })} /></Field>
            <Field label="Remarks"><textarea rows={5} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="Key results, challenges and needs" /></Field>
            <button className="btn btn-primary" onClick={submit}>Submit report</button>
          </div>
        </Card>
        <Card>
          <CardHead title="Submitted reports" />
          {list.length === 0 ? <Empty text="No reports submitted yet." /> : (
            <div className="card-body">
              {list.map((r) => (
                <div key={r.id} style={{ marginBottom: 14 }}>
                  <div style={{ fontWeight: 600 }}>Term {r.term} · {new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div>
                  <div className="muted">Enrollment {r.enrollment} · attendance {r.attendance}% · {r.author}</div>
                  <div className="muted">{r.remarks}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

/* ---------------- SPIP ---------------- */

export function SPIP() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ focus: "", activity: "", owner: "", due: "" });
  const [error, setError] = useState("");
  const done = db.spip.filter((s) => s.status === "Done").length;

  function setStatus(id: string, status: SPIPItem["status"]) {
    update((current) => ({ ...current, spip: current.spip.map((s) => (s.id === id ? { ...s, status } : s)) }));
  }

  function add() {
    if (!form.focus.trim() || !form.activity.trim()) {
      setError("Give the focus area and the activity.");
      return;
    }
    setError("");
    update((current) => ({
      ...current,
      spip: [...current.spip, { id: newId("sp"), focus: form.focus.trim(), activity: form.activity.trim(), owner: form.owner || "Unassigned", due: form.due || todayISO(), status: "Not started" }],
    }));
    setForm({ focus: "", activity: "", owner: "", due: "" });
    setOpen(false);
  }

  return (
    <>
      <PageHead title="SPIP Management" subtitle="School Performance Improvement Plan: what we will fix, who owns it and when." actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add activity</button>} />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Activities" value={db.spip.length} />
        <Stat label="Done" value={done} foot={<span className="trend-up">{db.spip.length ? Math.round((done / db.spip.length) * 100) : 0}% complete</span>} />
        <Stat label="In progress" value={db.spip.filter((s) => s.status === "In progress").length} />
        <Stat label="Not started" value={db.spip.filter((s) => s.status === "Not started").length} />
      </div>
      <Card>
        <CardHead title="Plan" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Focus</th><th>Activity</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead>
            <tbody>
              {db.spip.map((s) => (
                <tr key={s.id}>
                  <td>{s.focus}</td><td>{s.activity}</td><td>{s.owner}</td>
                  <td>{new Date(s.due).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                  <td>
                    <select value={s.status} onChange={(e) => setStatus(s.id, e.target.value as SPIPItem["status"])} style={{ width: 140 }}>
                      {["Not started", "In progress", "Done"].map((v) => <option key={v}>{v}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {open ? (
        <Modal title="Add activity" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Add</button></>}>
          <Field label="Focus area"><input value={form.focus} onChange={(e) => setForm({ ...form, focus: e.target.value })} placeholder="Reading, attendance, fees" /></Field>
          <Field label="Activity"><textarea rows={3} value={form.activity} onChange={(e) => setForm({ ...form, activity: e.target.value })} /></Field>
          <div className="form-row">
            <Field label="Owner"><input value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })} /></Field>
            <Field label="Due date"><input type="date" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- ESP indicators ---------------- */

export function ESPIndicators() {
  const { db } = useStore();
  const term = db.school.term;
  const ids = db.students.filter((s) => s.active);
  const attendance = attendanceRate(db, ids.map((s) => s.id));
  const totals = db.students.flatMap((st) => subjectsForClass(db, st.classId).map((s) => sbaParts(db, st.id, s.id, term).total)).filter((t) => t > 0);
  const pass = totals.length ? (totals.filter((t) => t >= 50).length / totals.length) * 100 : 0;
  const girls = ids.filter((s) => s.gender === "F").length;
  const ratio = ids.length / Math.max(1, db.teachers.length);

  // Count only the store items that are textbooks. A school with none shows a dash.
  const textbooks = db.inventory.filter((i) => /textbook/i.test(i.name)).reduce((sum, i) => sum + i.quantity, 0);
  const perPupil = textbooks > 0 && ids.length ? Math.round((textbooks / ids.length) * 10) / 10 : null;

  const indicators: { name: string; value: number | null; target: number; unit: string }[] = [
    { name: "Enrollment (pupils)", value: ids.length, target: 100, unit: "" },
    { name: "Girls enrolled", value: girls, target: 50, unit: "" },
    { name: "Attendance rate", value: Math.round(attendance), target: 90, unit: "%" },
    { name: "Pass rate", value: Math.round(pass), target: 80, unit: "%" },
    { name: "Teacher to pupil ratio", value: Math.round(ratio), target: 30, unit: " : 1" },
    { name: "Textbooks per pupil", value: perPupil, target: 4, unit: "" },
  ];

  return (
    <>
      <PageHead title="ESP Indicators" subtitle="Education strategic plan indicators for this school." />
      <div className="grid grid-2">
        <Card>
          <CardHead title="Indicators" action={<span className="muted">Actual against target</span>} />
          <div className="card-body">
            {indicators.map((i) => (
              <div key={i.name} style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                  <span>{i.name}</span>
                  <b>{i.value === null ? "—" : `${i.value}${i.unit}`}</b>
                </div>
                {i.value === null ? (
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                    Not recorded. Add the textbooks in Inventory.
                  </div>
                ) : (
                  <>
                    <div className="bar-track" style={{ marginTop: 6 }}>
                      <span className="bar-fill" style={{ display: "block", width: `${Math.min(100, (i.value / i.target) * 100)}%` }} />
                    </div>
                    <div className="muted" style={{ fontSize: 11.5 }}>Target {i.target}{i.unit}</div>
                  </>
                )}
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHead title="Reading the numbers" />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>Green means the school meets the target. Use the gaps to choose SPIP activities.</p>
            <table>
              <thead><tr><th>Indicator</th><th>Status</th></tr></thead>
              <tbody>
                {indicators.map((i) => (
                  <tr key={i.name}>
                    <td>{i.name}</td>
                    <td>
                      {i.value === null ? (
                        <Badge tone="neutral">Not recorded</Badge>
                      ) : (
                        <Badge tone={i.value >= i.target ? "green" : "amber"}>{i.value >= i.target ? "On target" : "Below target"}</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted" style={{ marginBottom: 0 }}>Fees collected this term: {money(collectedFor(db, term))}.</p>
          </div>
        </Card>
      </div>
    </>
  );
}
