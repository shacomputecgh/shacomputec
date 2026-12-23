import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, teacherClasses } from "../lib/store";
import { DAYS, PERIODS } from "../lib/types";
import { Card, CardHead, Empty, PageHead, Stat, ClassOptions } from "../components/ui";

export default function MyTimetable() {
  const { db, user } = useStore();
  const classes = teacherClasses(db, user!);
  const [classId, setClassId] = useState(defaultClassId(db, classes));

  const isTeacher = user!.role === "teacher";
  const mine = isTeacher && user!.teacherId ? db.assignments.filter((a) => a.teacherId === user!.teacherId) : [];
  const load = mine.map((a) => ({
    ...a,
    periods: db.timetable.filter((e) => e.classId === a.classId && e.subjectId === a.subjectId).length,
  }));

  function entry(day: string, period: number) {
    return db.timetable.find((e) => e.classId === classId && e.day === day && e.period === period);
  }

  function teacherFor(subjectId: string) {
    const found = db.assignments.find((a) => a.classId === classId && a.subjectId === subjectId);
    return db.teachers.find((t) => t.id === found?.teacherId)?.name ?? "—";
  }

  const periods = load.reduce((sum, row) => sum + row.periods, 0);

  return (
    <>
      <PageHead title="My Timetable" subtitle="Your classes and the periods you teach." />

      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label={isTeacher ? "My classes" : "All classes"} value={isTeacher ? classes.length : db.classes.length} />
        <Stat label={isTeacher ? "Subjects I teach" : "Subjects offered"} value={isTeacher ? mine.length : db.subjects.length} />
        <Stat label={isTeacher ? "My periods" : "Periods set"} value={isTeacher ? periods : db.timetable.length} />
        <Stat label="One class week" value={PERIODS.length * DAYS.length} foot={<span>{DAYS.length} days × {PERIODS.length} periods</span>} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title={isTeacher ? "My teaching load" : "How the load works"} />
        {!isTeacher ? (
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>This page shows the timetable you teach. An administrator sees every class here. A teacher sees only their own classes and subject load.</p>
          </div>
        ) : load.length === 0 ? <Empty text="No subject assignment for you yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Subject</th><th>Class</th><th className="num">Periods</th></tr></thead>
              <tbody>
                {load.map((row) => (
                  <tr key={row.classId + row.subjectId}>
                    <td>{db.subjects.find((s) => s.id === row.subjectId)?.name}</td>
                    <td>{classNameById(db, row.classId)}</td>
                    <td className="num">{row.periods}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Weekly grid" action={<span className="muted">Read only</span>} />
        <div className="card-body">
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={classes} />
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 90 }}>Period</th>
                  {DAYS.map((day) => <th key={day}>{day}</th>)}
                </tr>
              </thead>
              <tbody>
                {PERIODS.map((period) => (
                  <tr key={period}>
                    <td style={{ fontWeight: 600 }}>{period}</td>
                    {DAYS.map((day) => {
                      const row = entry(day, period);
                      return (
                        <td key={day}>
                          {row ? (
                            <>
                              <div>{db.subjects.find((s) => s.id === row.subjectId)?.name}</div>
                              <small className="muted">{teacherFor(row.subjectId)}</small>
                            </>
                          ) : <span className="muted">Free</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </>
  );
}
