import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, teacherClasses } from "../lib/store";
import { DAYS, PERIODS } from "../lib/types";
import { Card, CardHead, Empty, PageHead, Stat, ClassOptions } from "../components/ui";
import { draftMyTimetablePlan } from "../lib/timetableAI";
import type { MyTimetablePlanDraft } from "../lib/timetableAI";

export default function MyTimetable() {
  const { db, user } = useStore();
  const classes = teacherClasses(db, user!);
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [planBusy, setPlanBusy] = useState(false);
  const [plan, setPlan] = useState<MyTimetablePlanDraft | null>(null);
  const [planMsg, setPlanMsg] = useState("");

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

  async function makePlan() {
    if (planBusy) return;
    setPlanBusy(true);
    setPlanMsg("");
    const entries = db.timetable
      .filter((e) => e.classId === classId)
      .map((e) => ({
        day: e.day,
        period: e.period,
        subject: db.subjects.find((s) => s.id === e.subjectId)?.name ?? e.subjectId,
        teacher: db.teachers.find((t) => t.id === db.assignments.find((a) => a.classId === classId && a.subjectId === e.subjectId)?.teacherId)?.name ?? "",
      }))
      .sort((a, b) => DAYS.indexOf(a.day as (typeof DAYS)[number]) - DAYS.indexOf(b.day as (typeof DAYS)[number]) || a.period - b.period);
    const result = await draftMyTimetablePlan(db, user!, {
      className: classNameById(db, classId, "the class"),
      role: isTeacher ? "teacher" : user!.role,
      entries,
    });
    setPlan(result.value);
    const engine = result.source === "live" ? "live AI" : "built-in planner";
    setPlanMsg(`Plan written with the ${engine}.${result.liveError ? " Live AI failed, so the built-in planner was used." : ""}`);
    setPlanBusy(false);
  }

  return (
    <>
      <PageHead
        title="My Timetable"
        subtitle="Your classes and the periods you teach."
        actions={<button className="btn btn-primary" disabled={planBusy || !classId} title="Write a short weekly work plan from this timetable. Runs only when you click." onClick={() => void makePlan()}>{planBusy ? "Writing plan…" : "AI weekly plan"}</button>}
      />
      {plan ? (
        <Card style={{ marginBottom: 16 }}>
          <CardHead title="AI weekly plan" action={<span className="muted">{planMsg}</span>} />
          <div className="card-body">
            <p style={{ marginTop: 0 }}>{plan.summary}</p>
            <ul style={{ margin: "0 0 8px", paddingLeft: 18 }}>
              {plan.tips.map((tip) => <li key={tip} style={{ marginBottom: 6 }}>{tip}</li>)}
            </ul>
            <button className="btn btn-sm" type="button" onClick={() => setPlan(null)}>Close plan</button>
          </div>
        </Card>
      ) : null}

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
