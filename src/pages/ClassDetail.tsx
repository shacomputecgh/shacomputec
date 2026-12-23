import { Link, useParams } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { attendanceRate, baseClassName, classAverage, formatPercent, money, paidFor, scholarshipFor, studentsInClass, subjectsForClass, teacherClasses } from "../lib/store";
import { Badge, Card, CardHead, Empty, PageHead, Stat } from "../components/ui";

export default function ClassDetail() {
  const { id } = useParams();
  const { db, user } = useStore();
  const classroom = db.classes.find((c) => c.id === id);
  const term = db.school.term;

  if (!classroom) {
    return (
      <Card>
        <Empty text="This class does not exist. Go back to Class Management and choose a class." />
      </Card>
    );
  }

  if (user?.role === "teacher" && !teacherClasses(db, user).some((c) => c.id === classroom.id)) {
    return (
      <>
        <PageHead title="Class record" subtitle="This class is not one of your classes." />
        <Card>
          <Empty text="You can open only the classes you teach." />
          <div className="card-body">
            <Link className="btn" to="/classes">Back to Class Management</Link>
          </div>
        </Card>
      </>
    );
  }

  const pupils = studentsInClass(db, classroom.id);
  const ids = pupils.map((p) => p.id);
  const average = classAverage(db, classroom.id, term);
  const attendance = attendanceRate(db, ids);
  const teacher = db.teachers.find((t) => t.id === classroom.teacherId);
  const base = baseClassName(classroom.name, classroom.stream);
  const streams = db.classes.filter((c) => baseClassName(c.name, c.stream) === base).length;
  // An award lowers what the class should pay, as it does on the Finance page.
  const expected = pupils.reduce((sum, p) => sum + Math.max(0, classroom.fee - scholarshipFor(db, p.id, term)), 0);
  const collected = pupils.reduce((sum, p) => sum + paidFor(db, p.id, term), 0);

  return (
    <>
      <PageHead
        title={base}
        subtitle={`${streams > 1 && classroom.stream ? `Stream ${classroom.stream} · ` : ""}${classroom.level} class · Term ${term} · ${db.school.academicYear}`}
        actions={
          <>
            {user?.role === "teacher" ? null : <Link className="btn" to={`/classes/${classroom.id}/edit`}>Edit class</Link>}
            <Link className="btn" to="/classes">All classes</Link>
            <Link className="btn" to={`/scores?class=${classroom.id}`}>Scores Management</Link>
            <Link className="btn btn-primary" to="/sba">Enter SBA scores</Link>
          </>
        }
      />

      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Pupils" value={pupils.length} foot={<span>{pupils.filter((p) => p.gender === "F").length} girls · {pupils.filter((p) => p.gender === "M").length} boys</span>} />
        <Stat label="Class average" value={average ? average.toFixed(1) : "—"} />
        <Stat label="Attendance" value={pupils.length ? formatPercent(attendance) : "—"} />
        <Stat label="Fees paid" value={money(collected)} foot={<span>of {money(expected)}</span>} />
      </div>

      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Class details" />
          <div className="card-body">
            <dl className="kv">
              <dt>Level</dt><dd>{classroom.level}</dd>
              <dt>Stream</dt><dd>{classroom.stream ? classroom.stream : "No stream"}</dd>
              <dt>Class teacher</dt><dd>{teacher?.name ?? "Not assigned"}</dd>
              <dt>Teacher phone</dt><dd>{teacher?.phone ?? "—"}</dd>
              <dt>Term fee</dt><dd>{money(classroom.fee)}</dd>
            </dl>
            <div className="actions" style={{ marginTop: 12 }}>
              <Link className="btn btn-sm" to="/attendance">Take attendance</Link>
              <Link className="btn btn-sm" to="/reports">Report cards</Link>
            </div>
          </div>
        </Card>
        <Card>
          <CardHead title="Quick marks" />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>Scores for this class in term {term}.</p>
            <table>
              <thead><tr><th>Subject</th><th className="num">Average</th></tr></thead>
              <tbody>
                {subjectsForClass(db, classroom.id).map((s) => {
                  const marks = db.scores.filter((x) => x.subjectId === s.id && x.term === term && ids.includes(x.studentId));
                  const avg = marks.length ? marks.reduce((sum, m) => sum + m.score, 0) / marks.length : 0;
                  return (
                    <tr key={s.id}>
                      <td>{s.name}</td>
                      <td className="num">{marks.length ? avg.toFixed(1) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card>
        <CardHead title="Pupils" action={<span className="muted">{pupils.length} on roll</span>} />
        {pupils.length === 0 ? <Empty text="No pupil is in this class." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Admission no.</th><th>Gender</th><th>Guardian</th><th>Phone</th></tr></thead>
              <tbody>
                {pupils.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="link" to={`/students/${p.id}`}>{p.name}</Link></td>
                    <td>{p.admissionNo}</td>
                    <td><Badge tone={p.gender === "F" ? "gold" : "navy"}>{p.gender}</Badge></td>
                    <td>{p.guardian}</td>
                    <td>{p.guardianPhone}</td>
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
