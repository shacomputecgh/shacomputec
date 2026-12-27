import { useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import {
  appraisalTotal,
  attendanceRate,
  balanceFor,
  defaultClassId,
  displayClass,
  formatPercent,
  sortClasses,
  studentsInClass,
  teacherClasses,
} from "../lib/store";
import {
  classTermAverage,
  pupilMarks,
  pupilTermAverage,
  pupilTermSeries,
  schoolTermSummary,
  signed,
  subjectAverages,
} from "../lib/insights";
import type { Subject } from "../lib/types";
import { Badge, Bar, Card, CardHead, Empty, PageHead, SearchIcon, Stat, ClassOptions, plural } from "../components/ui";
import InsightsNav from "../components/InsightsNav";
import { draftInsightsSummary } from "../lib/workAI";

/* ---------------- AI insights ---------------- */

export function AIInsights() {
  const { db, user } = useStore();
  const [advice, setAdvice] = useState("");
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [adviceMsg, setAdviceMsg] = useState("");
  const term = db.school.term;
  const pupils = db.students.filter((s) => s.active);
  const pupilIds = pupils.map((s) => s.id);
  const summary = schoolTermSummary(db, term);
  const attendance = attendanceRate(db, pupilIds);

  const classRows = db.classes
    .map((c) => ({ c, avg: classTermAverage(db, c.id, term), count: studentsInClass(db, c.id).length }))
    .filter((row) => row.avg > 0)
    .sort((a, b) => a.avg - b.avg);
  const subjectRows = subjectAverages(db, term, pupilIds).sort((a, b) => a.average - b.average);

  const lowAttendance = pupils
    .filter((s) => db.attendance.some((a) => a.studentId === s.id) && attendanceRate(db, [s.id]) < 80)
    .sort((a, b) => attendanceRate(db, [a.id]) - attendanceRate(db, [b.id]));

  // Compare the last two terms that have marks, so a term with no marks is not read as a drop.
  const declining = pupils
    .map((s) => {
      const t = pupilTermSeries(db, s.id);
      const drop = t.length >= 2 ? t[t.length - 2].average - t[t.length - 1].average : 0;
      return { s, drop };
    })
    .filter((x) => x.drop > 8)
    .sort((a, b) => b.drop - a.drop)
    .slice(0, 5);
  const rising = pupils
    .map((s) => {
      const t = pupilTermSeries(db, s.id);
      const gain = t.length >= 2 ? t[t.length - 1].average - t[t.length - 2].average : 0;
      return { s, gain };
    })
    .filter((x) => x.gain > 8)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 5);
  const top = pupils
    .map((s) => ({ s, average: pupilTermAverage(db, s.id, term) }))
    .filter((x) => x.average > 0)
    .sort((a, b) => b.average - a.average)
    .slice(0, 5);
  const owing = pupils
    .map((s) => ({ s, owed: balanceFor(db, s, term) }))
    .filter((x) => x.owed > 0)
    .sort((a, b) => b.owed - a.owed);
  const weakestTeacher = [...db.appraisals].sort((a, b) => appraisalTotal(a) - appraisalTotal(b))[0];
  const classOf = (studentId: string) => {
    const s = db.students.find((x) => x.id === studentId);
    const c = db.classes.find((x) => x.id === s?.classId);
    return c ? displayClass(db, c) : "—";
  };

  const summaryFacts: string[] = [];
  const fallbackParts: string[] = [];
  if (summary.marks) {
    summaryFacts.push(
      `School average: ${summary.average.toFixed(1)}. Pass rate (50 and above): ${summary.passRate.toFixed(0)}% on ${summary.marks} marks from ${summary.pupils} pupils.`
    );
    fallbackParts.push(`The school average is ${summary.average.toFixed(1)} with a pass rate of ${summary.passRate.toFixed(0)}%.`);
  } else {
    summaryFacts.push(`No marks have been entered for term ${term} yet.`);
    fallbackParts.push(`No marks have been entered for term ${term} yet.`);
  }
  if (classRows.length) {
    const low = classRows[0];
    const high = classRows[classRows.length - 1];
    summaryFacts.push(
      `Lowest class average: ${displayClass(db, low.c)} (${low.avg.toFixed(1)}). Highest class average: ${displayClass(db, high.c)} (${high.avg.toFixed(1)}).`
    );
    fallbackParts.push(`${displayClass(db, low.c)} has the lowest class average (${low.avg.toFixed(1)}); check its subject scores and attendance.`);
  }
  if (subjectRows.length) {
    const low = subjectRows[0];
    const high = subjectRows[subjectRows.length - 1];
    summaryFacts.push(
      `Weakest subject: ${low.subject.name} (average ${low.average.toFixed(1)}, pass rate ${low.passRate.toFixed(0)}%). Strongest subject: ${high.subject.name} (average ${high.average.toFixed(1)}).`
    );
    fallbackParts.push(`${low.subject.name} is the weakest subject; share what works in ${high.subject.name} and give more practice in ${low.subject.name}.`);
  }
  if (pupilIds.length) {
    const att = formatPercent(attendance);
    summaryFacts.push(`Attendance across active pupils: ${att}. Pupils below 80% attendance: ${lowAttendance.length}.`);
    fallbackParts.push(`Attendance is ${att}, with ${plural(lowAttendance.length, "pupil")} below 80%.`);
  }
  if (declining.length) {
    summaryFacts.push(`Pupils who dropped by more than 8 marks between their last two terms with marks: ${declining.length}.`);
    fallbackParts.push(`${plural(declining.length, "pupil")} dropped by more than 8 marks; check on them early.`);
  }
  summaryFacts.push(
    `Pupils who improved by more than 8 marks: ${rising.length}. Pupils who still owe fees: ${owing.length}.`
  );
  const summaryFallback = fallbackParts.join(" ") || "No records to summarise yet.";

  async function writeSummary() {
    if (adviceBusy) return;
    setAdviceBusy(true);
    setAdviceMsg("");
    const result = await draftInsightsSummary(db, user ?? undefined, { term, facts: summaryFacts, fallback: summaryFallback });
    setAdvice(result.value.text);
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAdviceMsg(`Summary written with ${engine}. Check it before you share it.${warning}`);
    setAdviceBusy(false);
  }

  return (
    <>
      <InsightsNav />
      <PageHead
        title="AI Insights"
        subtitle="The system reads the marks and records on this computer and points to what needs attention. The AI summary uses live AI when connected; the cards below are worked out by rules."
      />

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="School average" value={summary.marks ? summary.average.toFixed(1) : "—"} foot={<span>Term {term} · all subjects</span>} />
        <Stat label="Pass rate" value={summary.marks ? `${summary.passRate.toFixed(0)}%` : "—"} foot={<span>Marks of 50 and above</span>} />
        <Stat label="Pupils with marks" value={`${summary.pupils}/${pupils.length}`} foot={<span>Active pupils</span>} />
        <Stat label="Attendance" value={pupilIds.length ? formatPercent(attendance) : "—"} foot={<span>All active pupils</span>} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead
          title="AI summary"
          action={
            <button className="btn btn-sm btn-primary no-print" onClick={() => void writeSummary()} disabled={adviceBusy}>
              {adviceBusy ? "Writing…" : "Write summary with AI"}
            </button>
          }
        />
        <div className="card-body">
          {adviceMsg ? <div className="alert alert-info no-print">{adviceMsg}</div> : null}
          {advice ? (
            <p style={{ margin: 0 }}>{advice}</p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Ask AI to sum up these figures in a few sentences and suggest one action. It uses live AI when connected, with the same free daily AI as the rest of the app.
            </p>
          )}
        </div>
      </Card>

      <div className="grid grid-2">
        <Card>
          <CardHead title="Results" />
          <div className="card-body">
            {classRows.length ? (
              <p>
                <b>{displayClass(db, classRows[0].c)}</b> has the lowest class average ({classRows[0].avg.toFixed(1)}). Check its subject scores and attendance.
                {classRows.length > 1 ? (
                  <> The strongest class is <b>{displayClass(db, classRows[classRows.length - 1].c)}</b> ({classRows[classRows.length - 1].avg.toFixed(1)}).</>
                ) : null}
              </p>
            ) : (
              <p>No class has marks for term {term} yet.</p>
            )}
            {subjectRows.length ? (
              <>
                <p><b>{subjectRows[0].subject.name}</b> is the weakest subject across the school ({subjectRows[0].average.toFixed(1)}, {subjectRows[0].passRate.toFixed(0)}% pass).</p>
                <p style={{ marginBottom: 0 }}>The strongest subject is <b>{subjectRows[subjectRows.length - 1].subject.name}</b> ({subjectRows[subjectRows.length - 1].average.toFixed(1)}). Share what works in its classes.</p>
              </>
            ) : (
              <p style={{ marginBottom: 0 }}>No subject has marks for term {term} yet.</p>
            )}
          </div>
        </Card>
        <Card>
          <CardHead title="Watch list" />
          <div className="card-body">
            <p><b>{plural(lowAttendance.length, "pupil")}</b> below 80% attendance. Attendance below 80% usually pulls marks down.</p>
            <p><b>{plural(declining.length, "pupil")}</b> dropped by more than 8 marks between their last two terms with marks.</p>
            <p><b>{plural(owing.length, "pupil")}</b> still {owing.length === 1 ? "owes" : "owe"} fees. {weakestTeacher ? `The lowest staff appraisal is ${appraisalTotal(weakestTeacher)}%.` : ""}</p>
            <p style={{ marginBottom: 0 }}><b>{plural(rising.length, "pupil")}</b> improved by more than 8 marks between their last two terms with marks.</p>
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
                    <td>{classOf(d.s.id)}</td>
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
                    <td>{classOf(s.id)}</td>
                    <td className="num">{attendanceRate(db, [s.id]).toFixed(0)}%</td>
                  </tr>
                ))}
                {lowAttendance.length === 0 ? <tr><td colSpan={3}>All pupils are above 80%.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="grid-2 grid" style={{ marginTop: 16 }}>
        <Card>
          <CardHead title="Top pupils" action={<span className="muted">Term {term}</span>} />
          <div className="table-wrap">
            <table>
              <thead><tr><th>#</th><th>Pupil</th><th>Class</th><th className="num">Average</th></tr></thead>
              <tbody>
                {top.map((row, i) => (
                  <tr key={row.s.id}>
                    <td>{i + 1}</td>
                    <td><Link className="link" to={`/students/${row.s.id}`}>{row.s.name}</Link></td>
                    <td>{classOf(row.s.id)}</td>
                    <td className="num">{row.average.toFixed(1)}</td>
                  </tr>
                ))}
                {top.length === 0 ? <tr><td colSpan={4}>No marks for term {term} yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHead title="Fees still owed" action={<span className="muted">{owing.length} pupils</span>} />
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pupil</th><th>Class</th><th className="num">Balance (GH₵)</th></tr></thead>
              <tbody>
                {owing.slice(0, 5).map((row) => (
                  <tr key={row.s.id}>
                    <td><Link className="link" to={`/students/${row.s.id}`}>{row.s.name}</Link></td>
                    <td>{classOf(row.s.id)}</td>
                    <td className="num">{row.owed.toFixed(2)}</td>
                  </tr>
                ))}
                {owing.length === 0 ? <tr><td colSpan={3}>No pupil owes fees for term {term}.</td></tr> : null}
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
  const subjectsCompared = db.subjects.filter(
    (s) => pupilMarks(db, a, term).some((r) => r.subject.id === s.id) || pupilMarks(db, b, term).some((r) => r.subject.id === s.id)
  );
  const totalOf = (studentId: string, subjectId: string) => pupilMarks(db, studentId, term).find((r) => r.subject.id === subjectId)?.total;

  return (
    <>
      <InsightsNav />
      <PageHead title="Student Comparison" subtitle="Put two pupils side by side, subject by subject, using the same totals as the report sheet." />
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
        <Stat label="Pupil A average" value={studentA ? pupilTermAverage(db, studentA.id, term).toFixed(1) : "—"} />
        <Stat label="Pupil B average" value={studentB ? pupilTermAverage(db, studentB.id, term).toFixed(1) : "—"} />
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
                const scoreA = totalOf(a, s.id);
                const scoreB = totalOf(b, s.id);
                const diff = scoreA !== undefined && scoreB !== undefined ? scoreA - scoreB : undefined;
                return (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="num">{scoreA !== undefined ? scoreA.toFixed(1) : "—"}</td>
                    <td className="num">{scoreB !== undefined ? scoreB.toFixed(1) : "—"}</td>
                    <td className="num">{diff === undefined ? "—" : signed(diff)}</td>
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

/* ---------------- Year progress (real marks only) ---------------- */

export function YearOverYear() {
  const { db } = useStore();
  const term = db.school.term;
  const rows = db.classes.map((c) => {
    const series = [1, 2, 3]
      .map((t) => ({ t, avg: classTermAverage(db, c.id, t) }))
      .filter((x) => x.avg > 0);
    const first = series[0];
    const last = series[series.length - 1];
    return {
      c,
      terms: series.length,
      first: first?.avg ?? 0,
      firstTerm: first?.t ?? 0,
      last: last?.avg ?? 0,
      lastTerm: last?.t ?? 0,
      change: (last?.avg ?? 0) - (first?.avg ?? 0),
    };
  });
  const marked = rows.filter((r) => r.terms > 0);
  const withChange = marked.filter((r) => r.terms > 1);
  const avgFirst = withChange.length ? withChange.reduce((sum, r) => sum + r.first, 0) / withChange.length : 0;
  const avgLast = withChange.length ? withChange.reduce((sum, r) => sum + r.last, 0) / withChange.length : 0;

  return (
    <>
      <InsightsNav />
      <PageHead
        title="Year-over-Year"
        subtitle={`Real progress this year, term ${term}. Each class compares its first term with marks and its latest term with marks.`}
      />
      {marked.length === 0 ? (
        <Card><Empty text={`No class has marks yet this year. Enter scores to see the progress of each class.`} /></Card>
      ) : (
        <>
          <div className="grid grid-stats" style={{ marginBottom: 16 }}>
            <Stat label="Classes with marks" value={marked.length} />
            <Stat label="Classes that improved" value={withChange.filter((r) => r.change > 0).length} foot={<span>Of {withChange.length} with two or more terms</span>} />
            <Stat label="School first average" value={withChange.length ? avgFirst.toFixed(1) : "—"} />
            <Stat label="School latest average" value={withChange.length ? avgLast.toFixed(1) : "—"} foot={<span className={avgLast >= avgFirst ? "trend-up" : "trend-down"}>{withChange.length ? signed(avgLast - avgFirst) : ""}</span>} />
          </div>
          <Card>
            <CardHead title="Class progress this year" action={<span className="muted">Saved marks only</span>} />
            <div className="table-wrap">
              <table>
                <thead><tr><th>Class</th><th className="num">First term</th><th className="num">Latest term</th><th className="num">Change</th><th>Direction</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.c.id}>
                      <td>{displayClass(db, r.c)}</td>
                      <td className="num">{r.terms ? r.first.toFixed(1) : "—"}{r.terms ? <span className="muted"> · T{r.firstTerm}</span> : null}</td>
                      <td className="num">{r.terms ? r.last.toFixed(1) : "—"}{r.terms ? <span className="muted"> · T{r.lastTerm}</span> : null}</td>
                      <td className="num">{r.terms > 1 ? signed(r.change) : "—"}</td>
                      <td>
                        {r.terms === 0 ? (
                          <span className="muted">No marks</span>
                        ) : r.terms === 1 ? (
                          <Badge tone="neutral">One term only</Badge>
                        ) : (
                          <Badge tone={r.change > 0 ? "green" : r.change < 0 ? "red" : "neutral"}>{r.change > 0 ? "Improved" : r.change < 0 ? "Lower" : "Same"}</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <div className="grid-2 grid" style={{ marginTop: 16 }}>
            <Card>
              <CardHead title="School average" action={<span className="muted">Classes with two or more terms</span>} />
              <div className="card-body">
                <Bar label="First term with marks" value={Number(avgFirst.toFixed(1))} max={100} />
                <Bar label="Latest term with marks" value={Number(avgLast.toFixed(1))} max={100} gold />
              </div>
            </Card>
            <Card>
              <CardHead title="Note" />
              <div className="card-body">
                <p className="muted" style={{ marginTop: 0 }}>
                  {withChange.filter((r) => r.change > 0).length} of {plural(withChange.length, "class")} improved between their first and latest term with marks this year.
                </p>
                <p className="muted" style={{ marginBottom: 0 }}>
                  The system does not keep last year's marks, so this page uses only real saved marks. It does not invent sample figures.
                </p>
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

/* ---------------- Term comparison ---------------- */

export function TermComparison() {
  const { db } = useStore();
  const term = db.school.term;
  const pupils = db.students.filter((s) => s.active);
  const summary = [1, 2, 3].map((t) => ({ t, ...schoolTermSummary(db, t) }));

  const rows = db.classes.map((c) => ({
    c,
    t1: classTermAverage(db, c.id, 1),
    t2: classTermAverage(db, c.id, 2),
    t3: classTermAverage(db, c.id, 3),
  }));

  // One pass over the marks of each term keeps the page fast on large schools.
  const pupilIds = pupils.map((p) => p.id);
  const subjectMap = new Map<string, { s: Subject; t1: number; t2: number; t3: number }>();
  for (const t of [1, 2, 3] as const) {
    for (const row of subjectAverages(db, t, pupilIds)) {
      const entry = subjectMap.get(row.subject.id) ?? { s: row.subject, t1: 0, t2: 0, t3: 0 };
      entry[`t${t}`] = row.average;
      subjectMap.set(row.subject.id, entry);
    }
  }
  const subjectRows = Array.from(subjectMap.values()).filter((r) => r.t1 > 0 || r.t2 > 0 || r.t3 > 0);

  const latestOf = (r: { t1: number; t2: number; t3: number }) => (r.t3 > 0 ? r.t3 : r.t2 > 0 ? r.t2 : r.t1);
  const earliestOf = (r: { t1: number; t2: number; t3: number }) => (r.t1 > 0 ? r.t1 : r.t2 > 0 ? r.t2 : r.t3);
  const cell = (v: number) => (v > 0 ? v.toFixed(1) : "—");

  return (
    <>
      <InsightsNav />
      <PageHead title="Term Comparison" subtitle="How each class and each subject moved from term 1 to term 3. Current term is shown on the right." />

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        {summary.map((s) => (
          <Stat
            key={s.t}
            label={`Term ${s.t} average`}
            value={s.average > 0 ? s.average.toFixed(1) : "—"}
            foot={<span>{s.marks ? `${s.marks} marks · ${s.passRate.toFixed(0)}% pass` : "No marks"} · {s.t === term ? "Current" : " "}</span>}
          />
        ))}
      </div>

      <Card>
        <CardHead title="Class averages by term" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Class</th><th className="num">Term 1</th><th className="num">Term 2</th><th className="num">Term 3</th><th className="num">Change, term 1 to 3</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id}>
                  <td>{displayClass(db, r.c)}</td>
                  <td className="num">{cell(r.t1)}</td>
                  <td className="num">{cell(r.t2)}</td>
                  <td className="num">{cell(r.t3)}</td>
                  <td className="num">{r.t1 > 0 && r.t3 > 0 ? signed(r.t3 - r.t1) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="Subject movement" action={<span className="muted">Whole school · last term shown in bold</span>} />
        {subjectRows.length === 0 ? (
          <Empty text="No subject has marks yet this year." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Subject</th><th className="num">Term 1</th><th className="num">Term 2</th><th className="num">Term 3</th><th className="num">Change</th><th>Direction</th></tr></thead>
              <tbody>
                {subjectRows.map((r) => {
                  const change = latestOf(r) - earliestOf(r);
                  const moved = (r.t1 > 0 ? 1 : 0) + (r.t2 > 0 ? 1 : 0) + (r.t3 > 0 ? 1 : 0) > 1;
                  return (
                    <tr key={r.s.id}>
                      <td>{r.s.name}</td>
                      <td className="num">{cell(r.t1)}</td>
                      <td className="num">{cell(r.t2)}</td>
                      <td className="num"><b>{cell(r.t3)}</b></td>
                      <td className="num">{moved ? signed(change) : "—"}</td>
                      <td>{moved ? <Badge tone={change > 0 ? "green" : change < 0 ? "red" : "neutral"}>{change > 0 ? "Up" : change < 0 ? "Down" : "Same"}</Badge> : <span className="muted">One term only</span>}</td>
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

/* ---------------- Predictive ---------------- */

export function Predictive() {
  const { db, user } = useStore();
  const scope = user?.role === "teacher" && user.teacherId ? db.teachers.find((t) => t.id === user.teacherId)?.classIds ?? [] : db.classes.map((c) => c.id);
  const scopeClasses = db.classes.filter((c) => scope.includes(c.id));
  const term = db.school.term;
  const rows = db.students
    .filter((s) => s.active && scope.includes(s.classId))
    .map((s) => {
      const series = pupilTermSeries(db, s.id);
      const predicted = series.length >= 2 ? Math.max(0, Math.min(100, series[series.length - 1].average + (series[series.length - 1].average - series[series.length - 2].average))) : series[series.length - 1]?.average ?? 0;
      const current = pupilTermAverage(db, s.id, term);
      return { s, predicted, current, change: predicted - current };
    })
    .sort((a, b) => a.predicted - b.predicted);

  const atRisk = rows.filter((r) => r.predicted > 0 && r.predicted < 50).length;
  const [query, setQuery] = useState("");
  const [filterClass, setFilterClass] = useState("all");
  const q = query.trim().toLowerCase();
  const shown = rows.filter((r) => (filterClass === "all" || r.s.classId === filterClass) && (!q || r.s.name.toLowerCase().includes(q)));

  return (
    <>
      <InsightsNav />
      <PageHead title="Predictive Analytics" subtitle="A straight-line estimate from the terms that have marks. Treat it as a warning sign only." />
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
              <select value={filterClass} onChange={(e) => setFilterClass(e.target.value)} style={{ width: 160 }} aria-label="Class filter">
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
                    <td className="num">{r.current > 0 ? r.current.toFixed(1) : "—"}</td>
                    <td className="num">{r.predicted > 0 ? r.predicted.toFixed(1) : "—"}</td>
                    <td className="num">{r.predicted > 0 ? signed(r.change) : "—"}</td>
                    <td>
                      {r.predicted > 0 ? (
                        <Badge tone={r.predicted < 50 ? "red" : r.predicted < 65 ? "amber" : "green"}>{r.predicted < 50 ? "High" : r.predicted < 65 ? "Medium" : "Low"}</Badge>
                      ) : (
                        <span className="muted">No marks</span>
                      )}
                    </td>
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
