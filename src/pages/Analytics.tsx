import { useStore } from "../lib/StoreContext";
import {
  attendanceRate,
  collectedFor,
  expectedFor,
  displayClass,
  feeFor,
  gradeSpread,
  paidFor,
  scholarshipFor,
  studentsInClass,
} from "../lib/store";
import { pupilMarks, schoolTermSummary, signed, subjectAverages } from "../lib/insights";
import { Bar, Card, CardHead, PageHead, Stat } from "../components/ui";
import InsightsNav from "../components/InsightsNav";

export default function Analytics() {
  const { db } = useStore();
  const term = db.school.term;
  const activePupils = db.students.filter((s) => s.active);
  const allIds = activePupils.map((s) => s.id);
  const summary = schoolTermSummary(db, term);
  const bestBySubject = new Map<string, { name: string; avg: number }>();

  // Read the marks of each pupil once, so the page stays fast on large schools.
  const classRows = db.classes
    .map((c) => {
      const pupils = studentsInClass(db, c.id);
      const marks: number[] = [];
      const bySubject = new Map<string, { sum: number; count: number }>();
      for (const p of pupils) {
        for (const m of pupilMarks(db, p.id, term)) {
          marks.push(m.total);
          const entry = bySubject.get(m.subject.id) ?? { sum: 0, count: 0 };
          entry.sum += m.total;
          entry.count += 1;
          bySubject.set(m.subject.id, entry);
        }
      }
      for (const [subjectId, entry] of bySubject) {
        const avg = entry.count ? entry.sum / entry.count : 0;
        const prev = bestBySubject.get(subjectId);
        if (avg > 0 && (!prev || avg > prev.avg)) bestBySubject.set(subjectId, { name: c.name, avg });
      }
      const pupilsAverage = marks.length ? marks.reduce((sum, v) => sum + v, 0) / marks.length : 0;
      const pass = marks.length ? (marks.filter((v) => v >= 50).length / marks.length) * 100 : 0;
      // Awards lower the fee, so a fully paid class reaches 100% and no more.
      const netFee = (p: (typeof pupils)[number]) => Math.max(0, feeFor(db, p.classId) - scholarshipFor(db, p.id, term));
      const billed = pupils.reduce((sum, p) => sum + netFee(p), 0);
      const paid = pupils.reduce((sum, p) => sum + Math.min(paidFor(db, p.id, term), netFee(p)), 0);
      return {
        classroom: c,
        pupils: pupils.length,
        average: pupilsAverage,
        attendance: attendanceRate(db, pupils.map((p) => p.id)),
        pass,
        collection: billed ? (paid / billed) * 100 : 0,
      };
    })
    .sort((a, b) => b.average - a.average);

  const subjectRows = subjectAverages(db, term, allIds)
    .map((row) => ({
      subject: row.subject,
      avg: row.average,
      passRate: row.passRate,
      best: bestBySubject.get(row.subject.id) ?? null,
      entries: row.entries,
    }))
    .sort((a, b) => b.avg - a.avg);

  const gradedSubjects = subjectRows.filter((row) => row.entries > 0);
  const weakestSubject = gradedSubjects[gradedSubjects.length - 1];
  const spread = gradeSpread(db, db.classes.map((c) => c.id), term);
  const withMarks = classRows.filter((row) => row.average > 0);
  const topClass = withMarks[0];
  const lowClass = withMarks[withMarks.length - 1];
  const feesTarget = expectedFor(db, term);
  const feesCollected = collectedFor(db, term);

  return (
    <>
      <InsightsNav />
      <PageHead title="School Analytics" subtitle={`Whole school picture for term ${term}, from the same totals as the report sheet.`} />

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="School average" value={summary.marks ? summary.average.toFixed(1) : "—"} foot={<span>All classes, all subjects</span>} />
        <Stat label="Pass rate" value={summary.marks ? `${summary.passRate.toFixed(0)}%` : "—"} foot={<span>Marks of 50 and above</span>} />
        <Stat label="Best class" value={topClass ? displayClass(db, topClass.classroom) : "—"} foot={<span>{topClass ? `${topClass.average.toFixed(1)} average` : "No marks yet"}</span>} />
        <Stat
          label="Fee collection"
          value={feesTarget ? `${((feesCollected / feesTarget) * 100).toFixed(0)}%` : "—"}
          foot={<span>of the term target</span>}
        />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Class comparison" action={<span className="muted">Sorted by average</span>} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Class</th>
                <th>Level</th>
                <th className="num">Pupils</th>
                <th className="num">Average</th>
                <th className="num">Pass rate</th>
                <th className="num">Attendance</th>
                <th className="num">Fees</th>
              </tr>
            </thead>
            <tbody>
              {classRows.map((row, i) => (
                <tr key={row.classroom.id}>
                  <td>{i + 1}</td>
                  <td>{displayClass(db, row.classroom)}</td>
                  <td>{row.classroom.level}</td>
                  <td className="num">{row.pupils}</td>
                  <td className="num">{row.average > 0 ? row.average.toFixed(1) : "—"}</td>
                  <td className="num">{row.average > 0 ? `${row.pass.toFixed(0)}%` : "—"}</td>
                  <td className="num">{row.attendance > 0 ? `${row.attendance.toFixed(0)}%` : "—"}</td>
                  <td className="num">{row.collection.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-2">
        <Card>
          <CardHead title="Grade spread" action={<span className="muted">All subject marks</span>} />
          <div className="card-body">
            {spread.map((row) => (
              <Bar key={row.grade} label={`Grade ${row.grade}`} value={row.count} max={Math.max(...spread.map((s) => s.count), 1)} />
            ))}
            <p className="muted" style={{ marginBottom: 0 }}>
              Grade 1 is 80 and above. Grade 9 is below 45.
            </p>
          </div>
        </Card>

        <Card>
          <CardHead title="Subject ranking" />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Subject</th>
                  <th className="num">Average</th>
                  <th className="num">Pass rate</th>
                  <th>Best class</th>
                </tr>
              </thead>
              <tbody>
                {subjectRows.map((row) => (
                  <tr key={row.subject.id}>
                    <td>{row.subject.name}</td>
                    <td className="num">{row.entries ? row.avg.toFixed(1) : "—"}</td>
                    <td className="num">{row.entries ? `${row.passRate.toFixed(0)}%` : "—"}</td>
                    <td>{row.best?.name ?? "—"}</td>
                  </tr>
                ))}
                {subjectRows.length === 0 ? <tr><td colSpan={4}>No subject has marks for this term yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="What needs attention" />
        <div className="card-body">
          {lowClass ? (
            <p style={{ marginTop: 0 }}>
              <strong>{displayClass(db, lowClass.classroom)}</strong> has the lowest average ({lowClass.average.toFixed(1)}). Check its
              subject scores and attendance first.
              {topClass && topClass !== lowClass ? (
                <> <strong>{displayClass(db, topClass.classroom)}</strong> leads with {topClass.average.toFixed(1)}.</>
              ) : null}
            </p>
          ) : (
            <p style={{ marginTop: 0 }}>No class has marks for term {term} yet. Enter scores to compare classes.</p>
          )}
          <p style={{ marginBottom: 0 }}>
            {weakestSubject ? (
              <>
                {weakestSubject.subject.name} is the weakest subject across the school ({weakestSubject.avg.toFixed(1)}). It is the best
                place for staff training this term.
              </>
            ) : (
              "No subject has marks for this term yet. Enter scores to see the weakest subject."
            )}
          </p>
        </div>
      </Card>
      {topClass && lowClass ? (
        <p className="muted" style={{ marginTop: 10 }}>
          Gap between the best and the lowest class: {signed(topClass.average - lowClass.average)} marks.
        </p>
      ) : null}
    </>
  );
}
