import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import {
  attendanceRate,
  averageLabel,
  conductPoints,
  gradeSpread,
  mockWASCERows,
  mockWasceScoreOf,
  scoreOf,
  shsAllSubjects,
  shsSubjects,
  shortSubject,
  studentTotal,
  subjectsForClass,
  wasceAggregateOf,
  wasceStatus,
} from "../lib/store";
import { WASSCE_BANDS, waecGrade, wasceGrade, wasceLabel } from "../lib/types";
import type { WASCEResult } from "../lib/types";
import { printPage, saveFitPdf } from "../lib/pdf";
import DeveloperFooter from "../components/DeveloperFooter";
import { Badge, Bar, Card, CardHead, Empty, Field, PageHead, Stat, plural } from "../components/ui";
import { draftReadinessAdvice } from "../lib/workAI";

/** The active SHS 3 students in the SHS system. */
function shs3Students(db: ReturnType<typeof useStore>["db"]) {
  return db.students.filter((s) => {
    if (!s.active) return false;
    const c = db.classes.find((x) => x.id === s.classId);
    return c?.level === "SHS" && c.name.startsWith("SHS 3");
  });
}

/* ---------------- WASSCE results ---------------- */

/** The real WAEC WASSCE result for SHS 3 students. Grades are A1 to F9. */
export function WASSCEResults() {
  const { db, user, update } = useStore();
  const results = db.wasce ?? [];
  const [year, setYear] = useState(results[0]?.year ?? new Date().getFullYear());
  const [busy, setBusy] = useState(false);
  const canEdit = user!.role !== "teacher";
  // All SHS papers for entry. The result table shows the papers that have a grade.
  const papers = shsAllSubjects(db);
  const graded = new Set(results.flatMap((r) => r.grades.map((g) => g.subjectId)));
  const tableSubjects = graded.size ? papers.filter((s) => graded.has(s.id)) : papers;
  const yearResults = results.filter((r) => r.year === year);
  const passed = yearResults.filter((r) => r.status === "completed").length;
  const aggregates = yearResults.map((r) => r.aggregate).filter((n) => n > 0);
  const [paperId, setPaperId] = useState(papers[0]?.id ?? "");
  const activePaper = papers.some((s) => s.id === paperId) ? paperId : papers[0]?.id ?? "";
  // Active SHS 3 students plus anyone who already has a result for the year.
  const candidateIds = new Set<string>();
  for (const r of results) if (r.year === year) candidateIds.add(r.studentId);
  for (const s of shs3Students(db)) candidateIds.add(s.id);
  const candidates = db.students.filter((s) => candidateIds.has(s.id));
  const mockRows = mockWASCERows(db, year);

  const gradeOf = (studentId: string) =>
    results.find((r) => r.studentId === studentId && r.year === year)?.grades.find((g) => g.subjectId === activePaper)?.grade ?? 0;

  function setGrade(studentId: string, value: number) {
    update((current) => {
      const existing = (current.wasce ?? []).find((r) => r.studentId === studentId && r.year === year);
      const grades = (existing?.grades ?? []).filter((g) => g.subjectId !== activePaper);
      if (value > 0) grades.push({ subjectId: activePaper, grade: value });
      const rest = (current.wasce ?? []).filter((r) => !(r.studentId === studentId && r.year === year));
      if (!grades.length) return { ...current, wasce: rest };
      const aggregate = wasceAggregateOf(grades) ?? 0;
      const next: WASCEResult = { studentId, year, grades, aggregate, status: wasceStatus(grades) };
      return { ...current, wasce: [...rest, next] };
    });
  }

  return (
    <>
      <PageHead
        title="WASSCE Results"
        subtitle="The real WAEC result for SHS 3. Enter the grades from the WAEC slip here. It is not a term mark, and SBA Scores Entry does not change it."
        actions={
          <div className="actions no-print">
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await saveFitPdf("wasce-sheet", `WASSCE-results-${year}.pdf`, "landscape");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Making PDF…" : "Download PDF"}
            </button>
            <button className="btn btn-primary" onClick={printPage}>
              Print
            </button>
          </div>
        }
      />

      {canEdit ? (
        <Card className="no-print" style={{ marginBottom: 16 }}>
          <CardHead title="Enter the real WASSCE grades" action={<span className="muted">A1 is best, F9 is a fail</span>} />
          <div className="card-body" style={{ paddingBottom: 6 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Choose the year and the paper, then pick each student's grade from the WAEC slip. The aggregate is the
              best three core grades (English, Core Mathematics, Integrated Science, Social Studies) plus the best
              three elective grades. A certificate needs credit (A1 to C6) in six or more subjects.
            </p>
            <div className="filter-row" style={{ marginBottom: 0 }}>
              <div className="field" style={{ maxWidth: 120 }}>
                <label>Year</label>
                <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Paper</label>
                <select value={activePaper} onChange={(e) => setPaperId(e.target.value)}>
                  {papers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          {candidates.length === 0 ? (
            <Empty text="No SHS 3 students yet. Add SHS classes and SHS 3 students first." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th style={{ width: 160 }}>Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>
                        <select value={gradeOf(p.id)} onChange={(e) => setGrade(p.id, Number(e.target.value))}>
                          <option value={0}>—</option>
                          {WASSCE_BANDS.map((b) => (
                            <option key={b.grade} value={b.grade}>{b.label} — {b.remark}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      <div id="wasce-sheet">
        <div className="grid grid-stats" style={{ marginBottom: 16 }}>
          <Stat label="Candidates" value={yearResults.length} foot={<span>Students with a result, {year}</span>} />
          <Stat label="Certificate" value={passed} foot={<span>Credit in 6 or more subjects</span>} />
          <Stat label="Resit" value={yearResults.length - passed} foot={<span>Fewer than 6 credits</span>} />
          <Stat label="Best aggregate" value={aggregates.length ? Math.min(...aggregates) : "—"} foot={<span>Lower is better</span>} />
        </div>

        <Card style={{ marginBottom: 16 }}>
          <CardHead
            title={`WASSCE ${year}`}
            action={<span className="muted">Agg 3C+3E is the best 3 core grades plus the best 3 electives · lower is better</span>}
          />
          {yearResults.length === 0 ? (
            <Empty text="No WASSCE grades entered for this year yet." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    {tableSubjects.map((s) => (
                      <th key={s.id} className="num">{shortSubject(s.name)}</th>
                    ))}
                    <th className="num">Best 6</th>
                    <th className="num">Agg 3C+3E</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {yearResults.map((r) => {
                    const student = db.students.find((s) => s.id === r.studentId);
                    const gs = r.grades.filter((x) => x.grade > 0);
                    const six = gs.map((x) => x.grade).sort((a, b) => a - b).slice(0, 6);
                    const bestSix = six.length === 6 ? six.reduce((sum, g) => sum + g, 0) : "—";
                    const aggregate = wasceAggregateOf(r.grades) ?? "—";
                    return (
                      <tr key={r.studentId}>
                        <td>{student?.name}</td>
                        {tableSubjects.map((s) => {
                          const g = r.grades.find((x) => x.subjectId === s.id)?.grade;
                          return (
                            <td key={s.id} className="num">
                              {g ? <span className={`grade-cell g${g}`}>{wasceLabel(g)}</span> : "—"}
                            </td>
                          );
                        })}
                        <td className="num">{bestSix}</td>
                        <td className="num">{aggregate}</td>
                        <td>
                          <Badge tone={r.status === "completed" ? "green" : "amber"}>
                            {r.status === "completed" ? "Certificate" : "Resit"}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card style={{ marginBottom: 16 }}>
          <CardHead title="Mock against the real result" action={<span className="muted">Lower aggregate is better</span>} />
          <div className="card-body" style={{ paddingBottom: 0 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              The mock aggregate comes from the mock scores on the Mock WASSCE page. The real aggregate comes from
              the grades entered above.
            </p>
          </div>
          {mockRows.length === 0 ? (
            <Empty text="No mock WASSCE scores yet." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th className="num">Mock aggregate</th>
                    <th className="num">Real aggregate</th>
                    <th className="num">Change</th>
                    <th>Reading</th>
                  </tr>
                </thead>
                <tbody>
                  {mockRows.map((row) => {
                    const real = results.find((r) => r.studentId === row.studentId && r.year === year);
                    const diff = real && real.aggregate > 0 && row.aggregate > 0 ? row.aggregate - real.aggregate : null;
                    return (
                      <tr key={row.studentId}>
                        <td>{db.students.find((s) => s.id === row.studentId)?.name}</td>
                        <td className="num">{row.aggregate || "—"}</td>
                        <td className="num">{real ? real.aggregate || "—" : "—"}</td>
                        <td className="num">{diff === null ? "—" : diff === 0 ? "Same" : diff > 0 ? `+${diff}` : String(diff)}</td>
                        <td>
                          {diff === null
                            ? "No real result yet"
                            : diff > 0
                            ? "The real result is better"
                            : diff < 0
                            ? "The mock was better"
                            : "Same aggregate"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHead title="WASSCE Grading Scale" action={<span className="muted">WAEC grades A1 to F9</span>} />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              Each paper is marked out of 100. A1 is the best grade and F9 is a fail. Grades A1 to C6 are credit passes.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th className="num">Grade</th><th>Marks</th><th>Remark</th></tr>
                </thead>
                <tbody>
                  {WASSCE_BANDS.map((band) => (
                    <tr key={band.grade}>
                      <td className="num"><span className={`grade-cell g${band.grade}`}>{band.label}</span></td>
                      <td>{band.range}</td>
                      <td>{band.remark}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
        <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- Mock WASSCE ---------------- */

export function MockWASCE() {
  const { db, user, update } = useStore();
  const shs3 = shs3Students(db);
  const term = db.school.term;
  const subjects = shsSubjects(db);
  const canEdit = user!.role !== "teacher";
  const [year, setYear] = useState(db.wasce?.[0]?.year ?? new Date().getFullYear());
  const [draft, setDraft] = useState<Record<string, Record<string, string>>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // A mock score wins. If it is not entered, the class mark for the term is used.
  const mockScore = (studentId: string, subjectId: string) =>
    mockWasceScoreOf(db, studentId, subjectId, year) ?? scoreOf(db, studentId, subjectId, term) ?? 0;
  const averageOf = (studentId: string) => {
    const marks = subjects.map((s) => mockScore(studentId, s.id)).filter((n) => n > 0);
    return marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : 0;
  };

  useEffect(() => {
    const next: Record<string, Record<string, string>> = {};
    for (const p of shs3) {
      const row: Record<string, string> = {};
      for (const s of subjects) {
        const value = mockWasceScoreOf(db, p.id, s.id, year);
        row[s.id] = value === undefined ? "" : String(value);
      }
      next[p.id] = row;
    }
    setDraft(next);
    setSaved(false);
    // Load the saved mock scores when the year, the students or the papers change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, shs3.length, subjects.length]);

  function setMock(studentId: string, subjectId: string, value: string) {
    if (value !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100)) return;
    setDraft((current) => ({ ...current, [studentId]: { ...(current[studentId] ?? {}), [subjectId]: value } }));
    setSaved(false);
  }

  function saveMock() {
    update((current) => {
      const ids = new Set(shs3.map((p) => p.id));
      const kept = (current.mockWasce ?? []).filter((m) => !(m.year === year && ids.has(m.studentId)));
      const fresh = shs3.flatMap((p) =>
        subjects
          .filter((s) => (draft[p.id]?.[s.id] ?? "") !== "")
          .map((s) => ({ studentId: p.id, subjectId: s.id, year, score: Number(draft[p.id][s.id]) }))
      );
      return { ...current, mockWasce: [...kept, ...fresh] };
    });
    setSaved(true);
  }

  const rankOf = new Map<string, Map<string, number>>();
  for (const subject of subjects) {
    const scored = shs3
      .map((p) => ({ id: p.id, score: mockScore(p.id, subject.id) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score);
    rankOf.set(subject.id, new Map(scored.map((row, i) => [row.id, i + 1])));
  }
  const mockGrades = shs3
    .map((p) => {
      const grades = subjects.map((subject) => {
        const ranks = rankOf.get(subject.id) ?? new Map<string, number>();
        const rank = ranks.get(p.id);
        return { subjectId: subject.id, grade: rank ? waecGrade(rank, ranks.size).grade : null };
      });
      const nums = grades.map((g) => g.grade).filter((g): g is number => g !== null);
      const six = nums.slice().sort((a, b) => a - b).slice(0, 6);
      const bestSix = six.length === 6 ? six.reduce((sum, g) => sum + g, 0) : null;
      const aggregate = wasceAggregateOf(grades) ?? 0;
      const credits = grades.filter((g) => typeof g.grade === "number" && g.grade >= 1 && g.grade <= 6).length;
      return { student: p, grades, aggregate, bestSix, credits };
    })
    .sort((a, b) => (a.aggregate || 999) - (b.aggregate || 999));

  return (
    <>
      <PageHead
        title="Mock WASSCE"
        subtitle="A practice WASSCE for SHS 3. Enter the mock scores here. The page grades them on the WAEC scale. It is not a term report."
        actions={
          <div className="actions no-print">
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await saveFitPdf("mock-wasce-sheet", `Mock-WASSCE-${year}.pdf`, "landscape");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Making PDF…" : "Download PDF"}
            </button>
            <button className="btn btn-primary" onClick={printPage}>
              Print
            </button>
          </div>
        }
      />

      {canEdit ? (
        <Card className="no-print" style={{ marginBottom: 16 }}>
          <CardHead
            title="Enter mock WASSCE scores"
            action={<span className="muted">{shs3.length} candidates · each paper is out of 100</span>}
          />
          <div className="card-body" style={{ paddingBottom: 6 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Type each student's score for every paper, then click Save. Leave a box empty if the student did
              not sit that paper. The tables below change as soon as you save.
            </p>
            <div className="filter-row" style={{ marginBottom: 0 }}>
              <div className="field" style={{ maxWidth: 120 }}>
                <label>Year</label>
                <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
              </div>
              <div style={{ marginLeft: "auto", paddingBottom: 4 }}>
                <button className="btn btn-primary" onClick={saveMock} disabled={!shs3.length}>
                  Save mock scores
                </button>
              </div>
            </div>
          </div>
          {saved ? <div className="alert alert-info">Saved. Mock scores stored for all papers.</div> : null}
          {shs3.length === 0 ? (
            <Empty text="No SHS 3 students yet. Add SHS classes and SHS 3 students first." />
          ) : (
            <div className="table-wrap">
              <table className="sba-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    {subjects.map((s) => (
                      <th key={s.id} className="num">{shortSubject(s.name)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shs3.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      {subjects.map((s) => (
                        <td key={s.id} className="num">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draft[p.id]?.[s.id] ?? ""}
                            placeholder="—"
                            onChange={(e) => setMock(p.id, s.id, e.target.value)}
                            style={{ width: 62 }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      <div id="mock-wasce-sheet">
        <div className="grid-2 grid" style={{ marginBottom: 16 }}>
          <Card>
            <CardHead title="Paper plan" />
            <div className="card-body">
              <table>
                <thead><tr><th>Paper</th><th>Subject</th><th className="num">Marks</th></tr></thead>
                <tbody>
                  {subjects.map((s, i) => (
                    <tr key={s.id}><td>Paper {i + 1}</td><td>{s.name}</td><td className="num">100</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card>
            <CardHead title="Readiness" />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Mock average: <b>{shs3.length ? (shs3.reduce((sum, p) => sum + averageOf(p.id), 0) / shs3.length).toFixed(1) : "—"}</b>
              </p>
              <p className="muted">Students below 45 need extra classes before the real examination.</p>
              <p className="muted">Registered candidates: {shs3.length}</p>
              <p className="muted" style={{ marginBottom: 0 }}>
                The mock uses the scores entered on this page. If a student has no mock score for a paper, the
                class mark for Term {term} is used.
              </p>
            </div>
          </Card>
        </div>

        <Card style={{ marginBottom: 16 }}>
          <CardHead title={`Mock performance · ${year}`} />
          {shs3.length === 0 ? (
            <Empty text="No SHS 3 students yet." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th className="num">Average</th>
                    <th className="num">WASSCE grade</th>
                    <th className="num">Best subject</th>
                    <th className="num">Weakest subject</th>
                    <th>Attendance</th>
                    <th>Position</th>
                  </tr>
                </thead>
                <tbody>
                  {[...shs3]
                    .map((p) => ({
                      student: p,
                      average: averageOf(p.id),
                      subjects: subjects.map((s) => ({ name: s.name, score: mockScore(p.id, s.id) })),
                    }))
                    .sort((a, b) => b.average - a.average)
                    .map((row, i) => {
                      const band = waecGrade(i + 1, shs3.length);
                      return (
                        <tr key={row.student.id}>
                          <td>{row.student.name}</td>
                          <td className="num">{row.average.toFixed(1)}</td>
                          <td className="num">
                            <span className={`grade-cell g${band.grade}`}>{wasceLabel(band.grade)}</span>
                          </td>
                          <td className="num">{shortSubject([...row.subjects].sort((a, b) => b.score - a.score)[0]?.name ?? "")}</td>
                          <td className="num">{shortSubject([...row.subjects].sort((a, b) => a.score - b.score)[0]?.name ?? "")}</td>
                          <td>{attendanceRate(db, [row.student.id]).toFixed(0)}%</td>
                          <td>{i + 1}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHead
            title={`Mock WASSCE grades · ${year}`}
            action={<span className="muted">WAEC distribution · {shs3.length} candidate{shs3.length === 1 ? "" : "s"}</span>}
          />
          <div className="card-body" style={{ paddingBottom: 0 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Each paper is ranked from the highest score to the lowest, the same way as the mock BECE. Best 6 adds
              the six best grades. Agg 3C+3E adds the best three core grades (English, Core Mathematics, Integrated
              Science, Social Studies) and the best three electives. A lower number is better. A student earns a
              certificate with credit (A1 to C6) in six or more subjects.
            </p>
          </div>
          {shs3.length === 0 ? (
            <Empty text="No SHS 3 students yet." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    {subjects.map((s) => (
                      <th key={s.id} className="num">{shortSubject(s.name)}</th>
                    ))}
                    <th className="num">Best 6</th>
                    <th className="num">Agg 3C+3E</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {mockGrades.map((row) => (
                    <tr key={row.student.id}>
                      <td>{row.student.name}</td>
                      {row.grades.map((g) => (
                        <td key={g.subjectId} className="num">
                          {g.grade === null ? "—" : <span className={`grade-cell g${g.grade}`}>{wasceLabel(g.grade)}</span>}
                        </td>
                      ))}
                      <td className="num">{row.bestSix ?? "—"}</td>
                      <td className="num">{row.aggregate || "—"}</td>
                      <td>
                        <Badge tone={row.credits >= 6 ? "green" : "amber"}>
                          {row.credits >= 6 ? "Certificate" : "Resit"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- WASSCE grading ---------------- */

/** How WAEC marks each paper: the fixed WASSCE grade cut-offs, A1 to F9. */
export function WASSCEGrading() {
  const { db } = useStore();
  const term = db.school.term;
  const shs3 = shs3Students(db);
  const shs3Class = db.classes.find((c) => c.level === "SHS" && c.name.startsWith("SHS 3"));
  const papers = shs3Class ? subjectsForClass(db, shs3Class.id) : shsSubjects(db);
  const [subjectId, setSubjectId] = useState(() => {
    const counts = papers
      .map((s) => ({ id: s.id, n: shs3.filter((p) => (scoreOf(db, p.id, s.id, term) ?? 0) > 0).length }))
      .sort((a, b) => b.n - a.n);
    return counts[0]?.n ? counts[0].id : papers[0]?.id ?? "";
  });
  const activePaperId = papers.some((s) => s.id === subjectId) ? subjectId : papers[0]?.id ?? "";
  const paper = papers.find((s) => s.id === activePaperId);
  const marked = shs3
    .map((p) => ({ student: p, score: scoreOf(db, p.id, activePaperId, term) ?? 0 }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  const graded = marked.map((row, i) => ({ ...row, rank: i + 1, g: wasceGrade(row.score) }));
  const summary = WASSCE_BANDS.map((band) => ({
    ...band,
    got: graded.filter((row) => row.g.grade === band.grade).length,
  }));

  return (
    <>
      <PageHead
        title="WASSCE Grading"
        subtitle="Shows the WAEC WASSCE grade scale, A1 to F9. It reads the term marks only; you enter nothing here."
      />

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="SHS 3 candidates" value={shs3.length} foot={<span>On the school roll</span>} />
        <Stat label="Marked in this paper" value={marked.length} foot={<span>{paper?.name ?? "No paper"}</span>} />
        <Stat label="A1" value={graded.filter((row) => row.g.grade === 1).length} foot={<span>80 and above</span>} />
        <Stat label="F9" value={graded.filter((row) => row.g.grade === 9).length} foot={<span>Below 45</span>} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="WASSCE grade scale" action={<span className="muted">WAEC grades A1 to F9</span>} />
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <p className="muted" style={{ marginTop: 0 }}>
            Each paper is marked out of 100. A1 is the best grade and F9 is a fail. Grades A1 to C6 are credit passes.
          </p>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th className="num">Grade</th><th>Marks</th><th>Remark</th></tr>
            </thead>
            <tbody>
              {WASSCE_BANDS.map((band) => (
                <tr key={band.grade}>
                  <td className="num"><span className={`grade-cell g${band.grade}`}>{band.label}</span></td>
                  <td>{band.range}</td>
                  <td>{band.remark}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead
          title={`Grading sheet${paper ? ` · ${paper.name}` : ""}`}
          action={<span className="muted">Ranked from the highest mark to the lowest</span>}
        />
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <Field label="Paper">
            <select className="input" value={activePaperId} onChange={(e) => setSubjectId(e.target.value)}>
              {papers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </Field>
        </div>
        {graded.length === 0 ? (
          <div className="card-body"><p className="muted" style={{ margin: 0 }}>No SHS 3 student has a mark for this paper yet.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th className="num">Rank</th><th>Student</th><th className="num">Mark</th><th className="num">Grade</th><th>Remark</th></tr>
              </thead>
              <tbody>
                {graded.map((row) => (
                  <tr key={row.student.id}>
                    <td className="num">{row.rank}</td>
                    <td>{row.student.name}</td>
                    <td className="num">{row.score.toFixed(1)}</td>
                    <td className="num"><span className={`grade-cell g${row.g.grade}`}>{row.g.label}</span></td>
                    <td>{row.g.remark}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Students in each grade" action={<span className="muted">{marked.length} marked</span>} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th className="num">Grade</th><th>Marks</th><th>Remark</th><th className="num">Students</th></tr>
            </thead>
            <tbody>
              {summary.map((band) => (
                <tr key={band.grade}>
                  <td className="num"><span className={`grade-cell g${band.grade}`}>{band.label}</span></td>
                  <td>{band.range}</td>
                  <td>{band.remark}</td>
                  <td className="num">{band.got}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

/* ---------------- WASSCE readiness ---------------- */

/** A rule-based readiness estimate for SHS 3 from term marks, attendance and conduct. */
export function WASSCEReadiness() {
  const { db, user } = useStore();
  const [advice, setAdvice] = useState("");
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [adviceMsg, setAdviceMsg] = useState("");
  const shs3 = shs3Students(db);
  const term = db.school.term;
  const rows = [...shs3]
    .map((s) => {
      const average = studentTotal(db, s.id, term).average;
      const attendance = attendanceRate(db, [s.id]);
      const points = conductPoints(db, s.id);
      const score = Math.max(0, Math.min(100, average * 0.6 + attendance * 0.25 + Math.max(0, Math.min(100, 50 + points * 5)) * 0.15));
      return { student: s, average, attendance, points, score };
    })
    .sort((a, b) => b.score - a.score);
  const ready = rows.filter((r) => r.score >= 65).length;
  const classIds = db.classes.filter((c) => c.name.startsWith("SHS 3")).map((c) => c.id);
  const spread = gradeSpread(db, classIds, term);

  async function writeAdvice() {
    if (adviceBusy) return;
    setAdviceBusy(true);
    setAdviceMsg("");
    const result = await draftReadinessAdvice(db, user ?? undefined, {
      exam: "WASSCE",
      rows: rows.map((r) => ({ name: r.student.name, score: r.score, average: r.average, attendance: r.attendance })),
    });
    setAdvice(result.value.text);
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAdviceMsg(`Advice written with ${engine}. Check it before you share it.${warning}`);
    setAdviceBusy(false);
  }

  return (
    <>
      <PageHead
        title="WASSCE Readiness (AI)"
        subtitle="The readiness score is a rule-based estimate from term marks, attendance and conduct. The AI advice uses live AI when connected. It is a guide, not a prediction, and you enter no marks here."
      />
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Candidates" value={rows.length} />
        <Stat label="Ready" value={ready} foot={<span className="trend-up">65 and above</span>} />
        <Stat label="At risk" value={rows.length - ready} foot={<span className="trend-down">Need support</span>} />
        <Stat
          label="Average readiness"
          value={rows.length ? (rows.reduce((sum, r) => sum + r.score, 0) / rows.length).toFixed(0) : "—"}
        />
      </div>
      <Card style={{ marginBottom: 16 }}>
        <CardHead
          title="AI advice"
          action={
            <button className="btn btn-sm btn-primary no-print" onClick={() => void writeAdvice()} disabled={adviceBusy}>
              {adviceBusy ? "Writing…" : "Write advice with AI"}
            </button>
          }
        />
        <div className="card-body">
          {adviceMsg ? <div className="alert alert-info no-print">{adviceMsg}</div> : null}
          {advice ? (
            <p style={{ margin: 0 }}>{advice}</p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Ask AI for short advice on how to support these candidates. It uses live AI when connected, with the same free daily AI as the rest of the app.
            </p>
          )}
        </div>
      </Card>
      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Readiness score" action={<span className="muted">60% marks · 25% attendance · 15% conduct</span>} />
        <div className="card-body">
          {rows.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No SHS 3 students yet.</p>
          ) : (
            rows.map((r) => (
              <div key={r.student.id} style={{ marginBottom: 12 }}>
                <div className="bar-row" style={{ marginBottom: 4 }}>
                  <Link className="link" to={`/students/${r.student.id}`} style={{ fontSize: 13 }}>{r.student.name}</Link>
                  <span className="bar-track"><span className={`bar-fill${r.score < 65 ? "" : " gold"}`} style={{ width: `${r.score}%`, display: "block" }} /></span>
                  <span className="bar-value">{r.score.toFixed(0)}</span>
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Average {averageLabel(r.average)} · attendance {r.attendance.toFixed(0)}% · conduct {r.points}
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
      <Card>
        <CardHead title="Grade spread, SHS 3" action={<span className="muted">{plural(rows.length, "candidate")}</span>} />
        <div className="card-body">
          {spread.map((g) => (
            <Bar key={g.grade} label={wasceLabel(g.grade)} value={g.count} max={Math.max(...spread.map((x) => x.count), 1)} />
          ))}
        </div>
      </Card>
    </>
  );
}
