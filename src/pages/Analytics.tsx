import { useStore } from "../lib/StoreContext";
import {
  attendanceRate,
  collectedFor,
  expectedFor,
  classAverage,
  displayClass,
  feeFor,
  gradeSpread,
  paidFor,
  scholarshipFor,
  studentsInClass,
} from "../lib/store";
import { Bar, Card, CardHead, PageHead, Stat } from "../components/ui";

export default function Analytics() {
  const { db } = useStore();
  const term = db.school.term;
  const allIds = db.students.filter((s) => s.active).map((s) => s.id);
  const scores = db.scores.filter((s) => s.term === term && allIds.includes(s.studentId));
  const average = scores.length ? scores.reduce((sum, s) => sum + s.score, 0) / scores.length : 0;
  const passes = scores.filter((s) => s.score >= 50).length;
  const passRate = scores.length ? (passes / scores.length) * 100 : 0;

  const classRows = db.classes
    .map((c) => {
      const pupils = studentsInClass(db, c.id);
      const pupilsAverage = classAverage(db, c.id, term);
      const pupilScores = db.scores.filter((s) => s.term === term && pupils.some((p) => p.id === s.studentId));
      const pass = pupilScores.length ? (pupilScores.filter((s) => s.score >= 50).length / pupilScores.length) * 100 : 0;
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

  const subjectRows = db.subjects
    .map((subject) => {
      const rows = scores.filter((s) => s.subjectId === subject.id);
      const avg = rows.length ? rows.reduce((sum, r) => sum + r.score, 0) / rows.length : 0;
      const best = db.classes
        .map((c) => {
          const ids = new Set(studentsInClass(db, c.id).map((p) => p.id));
          const list = rows.filter((r) => ids.has(r.studentId));
          return { name: c.name, avg: list.length ? list.reduce((sum, r) => sum + r.score, 0) / list.length : 0, marked: list.length > 0 };
        })
        .filter((x) => x.marked)
        .sort((a, b) => b.avg - a.avg)[0];
      return { subject, avg, best, entries: rows.length };
    })
    .sort((a, b) => b.avg - a.avg);

  const gradedSubjects = subjectRows.filter((row) => row.entries > 0);
  const weakestSubject = gradedSubjects[gradedSubjects.length - 1];
  const spread = gradeSpread(db, db.classes.map((c) => c.id), term);
  const topClass = classRows[0];
  const lowClass = classRows[classRows.length - 1];
  const feesTarget = expectedFor(db, term);
  const feesCollected = collectedFor(db, term);

  return (
    <>
      <PageHead title="Analytics" subtitle={`Whole school picture for term ${term}.`} />

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="School average" value={average.toFixed(1)} foot={<span>All classes, all subjects</span>} />
        <Stat label="Pass rate" value={`${passRate.toFixed(0)}%`} foot={<span>Marks of 50 and above</span>} />
        <Stat label="Best class" value={topClass ? displayClass(db, topClass.classroom) : "—"} foot={<span>{topClass ? topClass.average.toFixed(1) : ""} average</span>} />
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
                  <td className="num">{row.average.toFixed(1)}</td>
                  <td className="num">{row.pass.toFixed(0)}%</td>
                  <td className="num">{row.attendance.toFixed(0)}%</td>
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
                  <th>Best class</th>
                </tr>
              </thead>
              <tbody>
                {subjectRows.map((row) => (
                  <tr key={row.subject.id}>
                    <td>{row.subject.name}</td>
                    <td className="num">{row.entries ? row.avg.toFixed(1) : "—"}</td>
                    <td>{row.best?.name ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="What needs attention" />
        <div className="card-body">
          <p style={{ marginTop: 0 }}>
            <strong>{lowClass ? displayClass(db, lowClass.classroom) : ""}</strong> has the lowest average ({lowClass?.average.toFixed(1)}). Check its
            subject scores and attendance first.
          </p>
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
    </>
  );
}
