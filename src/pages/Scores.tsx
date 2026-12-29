import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import {
  averageLabel,
  classNameById,
  defaultClassId,
  sbaParts,
  studentsInClass,
  teacherClasses,
  teacherSubjectsForClass,
} from "../lib/store";
import { grade } from "../lib/types";
import { Badge, Card, CardHead, Empty, PageHead, ClassOptions, plural } from "../components/ui";

export default function Scores() {
  const { db, user, update } = useStore();
  // KG classes keep classwork and exam, each out of 50. Skills also go in KG Progress Entry.
  const classes = teacherClasses(db, user!);
  // A link from a class page can open this page on that class.
  const [params] = useSearchParams();
  const [classId, setClassId] = useState(() => {
    const wanted = params.get("class");
    return wanted && classes.some((c) => c.id === wanted) ? wanted : defaultClassId(db, classes);
  });
  const [subjectId, setSubjectId] = useState("");
  const [term, setTerm] = useState(db.school.term);
  const [draft, setDraft] = useState<Record<string, string>>({});
  // KG keeps classwork and exam, each out of 50.
  const [kgDraft, setKgDraft] = useState<Record<string, { classwork: string; exam: string }>>({});
  const [saved, setSaved] = useState(false);

  const pupils = useMemo(() => (classId ? studentsInClass(db, classId) : []), [db, classId]);
  const isKg = db.classes.find((c) => c.id === classId)?.level === "KG";
  const locked = term !== db.school.term;

  // The subjects the class studies, in curriculum order, for this user.
  const subjects = useMemo(() => teacherSubjectsForClass(db, user!, classId), [db, classId, user]);

  useEffect(() => {
    const next: Record<string, string> = {};
    const nextKg: Record<string, { classwork: string; exam: string }> = {};
    for (const p of pupils) {
      const row = db.scores.find((s) => s.studentId === p.id && s.subjectId === subjectId && s.term === term);
      next[p.id] = row?.score !== undefined ? String(row.score) : "";
      nextKg[p.id] = {
        classwork: row?.classwork !== undefined ? String(row.classwork) : "",
        exam: row?.exam !== undefined ? String(row.exam) : "",
      };
    }
    setDraft(next);
    setKgDraft(nextKg);
    setSaved(false);
    // Reload marks only when the class, subject or term changes; not on every save.
  }, [classId, subjectId, term, pupils.length]);

  useEffect(() => {
    if (!subjects.some((s) => s.id === subjectId)) setSubjectId(subjects[0]?.id ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);

  const entered = isKg
    ? pupils.filter((p) => (kgDraft[p.id]?.classwork ?? "") !== "" || (kgDraft[p.id]?.exam ?? "") !== "").length
    : Object.values(draft).filter((v) => v !== "").length;

  // Each pupil's average across the subjects that have marks, best first.
  const overview = useMemo(() => {
    return pupils
      .map((p) => {
        const marks = subjects.map((s) => sbaParts(db, p.id, s.id, term).total).filter((t) => t > 0);
        const average = marks.length ? marks.reduce((sum, t) => sum + t, 0) / marks.length : 0;
        return { pupil: p, marked: marks.length, average };
      })
      .sort((a, b) => b.average - a.average)
      .map((row, index) => ({ ...row, position: row.average > 0 ? index + 1 : 0 }));
  }, [db, pupils, subjects, term]);

  // Pupils with no SBA record in any class subject have no exam mark this term.
  const noExam = useMemo(
    () =>
      pupils.filter(
        (p) =>
          !db.sba.some(
            (s) => s.studentId === p.id && s.term === term && subjects.some((sub) => sub.id === s.subjectId)
          )
      ),
    [db.sba, pupils, subjects, term]
  );

  const withMarks = overview.filter((row) => row.average > 0);
  const classAverage = withMarks.length ? withMarks.reduce((sum, r) => sum + r.average, 0) / withMarks.length : 0;

  function setScore(studentId: string, value: string) {
    if (value !== "" && (Number(value) < 0 || Number(value) > 100)) return;
    setDraft((current) => ({ ...current, [studentId]: value }));
    setSaved(false);
  }

  /** KG classwork and exam, each out of 50. Their sum is the term mark. */
  function setKgScore(studentId: string, key: "classwork" | "exam", value: string) {
    if (value !== "" && (Number(value) < 0 || Number(value) > 50)) return;
    setKgDraft((current) => {
      const prev = current[studentId] ?? { classwork: "", exam: "" };
      return { ...current, [studentId]: { ...prev, [key]: value } };
    });
    setSaved(false);
  }

  function kgTotal(row: { classwork: string; exam: string } | undefined): number {
    return Math.round(((Number(row?.classwork ?? 0) || 0) + (Number(row?.exam ?? 0) || 0)) * 10) / 10;
  }

  function save() {
    if (!subjectId) return;
    update((current) => {
      if (isKg) {
        // A pupil changes when a box was typed in or cleared. An old mark nobody touched stays.
        const touched = new Set(
          pupils
            .filter((p) => {
              const row = current.scores.find((s) => s.studentId === p.id && s.subjectId === subjectId && s.term === term);
              const savedClasswork = row?.classwork !== undefined ? String(row.classwork) : "";
              const savedExam = row?.exam !== undefined ? String(row.exam) : "";
              const d = kgDraft[p.id];
              return d !== undefined && (d.classwork !== savedClasswork || d.exam !== savedExam);
            })
            .map((p) => p.id)
        );
        const kept = current.scores.filter((s) => !(s.subjectId === subjectId && s.term === term && touched.has(s.studentId)));
        // Both boxes empty means the mark is cleared: no score row is kept.
        const freshKg = pupils
          .filter((p) => touched.has(p.id) && ((kgDraft[p.id]?.classwork ?? "") !== "" || (kgDraft[p.id]?.exam ?? "") !== ""))
          .map((p) => ({
            studentId: p.id,
            subjectId,
            term,
            classwork: Number(kgDraft[p.id]?.classwork ?? 0) || 0,
            exam: Number(kgDraft[p.id]?.exam ?? 0) || 0,
            score: kgTotal(kgDraft[p.id]),
          }));
        return { ...current, scores: [...kept, ...freshKg] };
      }
      const others = current.scores.filter(
        (s) => !(s.subjectId === subjectId && s.term === term && pupils.some((p) => p.id === s.studentId))
      );
      const fresh = pupils
        .filter((p) => draft[p.id] !== "" && draft[p.id] !== undefined)
        .map((p) => ({ studentId: p.id, subjectId, term, score: Number(draft[p.id]) }));
      return { ...current, scores: [...others, ...fresh] };
    });
    setSaved(true);
  }

  // A teacher with no class has nothing to score here.
  if (classes.length === 0) {
    return (
      <>
        <PageHead title="Scores Management" subtitle="View, edit and analyse student scores." />
        <Card>
          <div className="card-body">
            <p style={{ marginTop: 0 }}>You have no class yet. Ask the School Administrator to assign one to you.</p>
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHead
        title="Scores Management"
        subtitle="View, edit and analyse student scores."
        actions={
          <Link className="btn btn-primary" to="/sba">
            Enter SBA scores
          </Link>
        }
      />

      <Card style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div style={{ display: "flex", gap: 24, alignItems: "center", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontFamily: "var(--font-display)", fontSize: 17 }}>
                Active Term: Term {db.school.term}, {db.school.academicYear}
              </div>
              <div className="muted" style={{ marginTop: 2 }}>
                Only scores for the active term can be edited or deleted.
              </div>
            </div>
            <div className="filter-row" style={{ margin: "0 0 0 auto" }}>
              <div className="field" style={{ minWidth: 150 }}>
                <label>Term</label>
                <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
                  {[1, 2, 3].map((t) => (
                    <option key={t} value={t}>
                      Term {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ minWidth: 150 }}>
                <label>Academic year</label>
                <select value={db.school.academicYear} disabled>
                  <option>{db.school.academicYear}</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <div className="alert alert-info">
        <b>Subject teachers:</b> for Basic 7-9 classes, you see only the subjects assigned to you. Contact your
        School Administrator to change your subject assignments.
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead
          title="Student Performance Overview"
          action={<span className="muted">Class average {classAverage > 0 ? averageLabel(classAverage) : "—"}</span>}
        />
        <div className="card-body" style={{ paddingBottom: 8 }}>
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field" style={{ minWidth: 220 }}>
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">
              {withMarks.length} of {plural(pupils.length, "pupil")} {pupils.length === 1 ? "has" : "have"} marks this term
            </div>
          </div>
          {isKg ? (
            <p className="muted" style={{ margin: "0 0 4px" }}>
              KG class: enter classwork out of 50 and exam out of 50. The two add up to the term mark out of 100. The
              skills go in <Link to="/kg-progress">KG Progress Entry</Link>.
            </p>
          ) : null}
        </div>
        {pupils.length === 0 ? (
          <Empty text="No pupils in this class." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="num">Pos</th>
                  <th>Student</th>
                  <th className="num">Subjects marked</th>
                  <th className="num">Average</th>
                  <th className="num">Grade</th>
                </tr>
              </thead>
              <tbody>
                {overview.map((row) => {
                  const g = row.average > 0 ? grade(row.average) : null;
                  return (
                    <tr key={row.pupil.id}>
                      <td className="num">{row.position || "—"}</td>
                      <td>
                        {row.pupil.name}
                        <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11.5 }}>
                          {row.pupil.admissionNo}
                        </small>
                      </td>
                      <td className="num">
                        {row.marked} of {subjects.length}
                      </td>
                      <td className="num">{row.average > 0 ? row.average.toFixed(1) : "—"}</td>
                      <td className="num">
                        {g ? <Badge tone={g.grade <= 3 ? "green" : g.grade <= 6 ? "gold" : "red"}>{g.grade}</Badge> : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {!isKg && noExam.length ? (
        <Card style={{ marginBottom: 16 }}>
          <CardHead
            title="Pupils with no exam mark this term"
            action={
              <Link className="link" to="/sba">
                Enter SBA scores
              </Link>
            }
          />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              These pupils have no SBA record for any subject, so their report sheet shows no exam mark.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {noExam.map((p) => (
                <Badge key={p.id} tone="neutral">
                  {p.name}
                </Badge>
              ))}
            </div>
          </div>
        </Card>
      ) : null}

      <Card>
                  <CardHead title={isKg ? "Enter classwork and exam" : "Enter one mark per subject"} />
        <div className="card-body" style={{ paddingBottom: 6 }}>
          {subjects.length === 0 ? (
            <div className="alert alert-error">You have no subject to score in this class. Ask the School Administrator to assign a subject to you.</div>
          ) : null}
          {locked ? (
            <div className="alert alert-error">
              Term {term} is not the active term. You can read the marks, but you cannot change them.
            </div>
          ) : null}
          {isKg ? (
            <p className="muted" style={{ marginTop: 0 }}>
              Classwork is out of 50. Exam is out of 50. The total is out of 100 and shows on the report card.
            </p>
          ) : (
            <p className="muted" style={{ marginTop: 0 }}>
              A mark saved here shows in the Total column. To show the SBA and exam split, use{" "}
              <Link className="link" to="/sba">
                SBA Scores Entry
              </Link>
              .
            </p>
          )}
          <div className="filter-row">
            <div className="field" style={{ minWidth: 150 }}>
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div className="field">
              <label>Subject</label>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 4 }}>
              <button className="btn btn-primary" onClick={save} disabled={!pupils.length || locked || !subjectId}>
                Save marks
              </button>
            </div>
          </div>
        </div>

        {saved ? <div className="alert alert-info">Saved. {plural(entered, "mark")} stored for this subject and term.</div> : null}

        <CardHead
          title={`${db.subjects.find((s) => s.id === subjectId)?.name ?? "Subject"} · ${classNameById(db, classId, "Class")}`}
          action={<span className="muted">{entered} of {pupils.length} entered</span>}
        />
        {pupils.length === 0 ? (
          <Empty text="No pupils in this class." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 40 }}>#</th>
                  <th>Student</th>
                  {isKg ? (
                    <>
                      <th style={{ width: 130 }}>Classwork / 50</th>
                      <th style={{ width: 130 }}>Exam / 50</th>
                      <th className="num" style={{ width: 100 }}>Total / 100</th>
                    </>
                  ) : (
                    <th style={{ width: 130 }}>Score / 100</th>
                  )}
                  <th className="num">Grade</th>
                  <th>Remark</th>
                </tr>
              </thead>
              <tbody>
                {pupils.map((p, i) => {
                  const value = draft[p.id] ?? "";
                  const kgRow = kgDraft[p.id] ?? { classwork: "", exam: "" };
                  // A mark from before the two boxes stays in the total until a box is filled.
                  const hasBox = kgRow.classwork !== "" || kgRow.exam !== "";
                  const total = isKg ? (hasBox ? kgTotal(kgRow) : value !== "" ? Number(value) : 0) : value !== "" ? Number(value) : 0;
                  const g = total > 0 ? grade(total) : null;
                  return (
                    <tr key={p.id}>
                      <td>{i + 1}</td>
                      <td>
                        {p.name}
                        <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11.5 }}>{p.admissionNo}</small>
                      </td>
                      {isKg ? (
                        <>
                          <td>
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={kgRow.classwork}
                              onChange={(e) => setKgScore(p.id, "classwork", e.target.value)}
                              placeholder="—"
                              disabled={locked}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              max={50}
                              value={kgRow.exam}
                              onChange={(e) => setKgScore(p.id, "exam", e.target.value)}
                              placeholder="—"
                              disabled={locked}
                            />
                          </td>
                          <td className="num">
                            {total > 0 ? total : "—"}
                            {total > 0 && !hasBox ? (
                              <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11 }}>old single mark</small>
                            ) : null}
                          </td>
                        </>
                      ) : (
                        <td>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={value}
                            onChange={(e) => setScore(p.id, e.target.value)}
                            placeholder="—"
                            disabled={locked}
                          />
                        </td>
                      )}
                      <td className="num">{g ? g.grade : "—"}</td>
                      <td>{g ? g.remark : ""}</td>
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
