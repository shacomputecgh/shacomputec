import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ReportCard from "../components/ReportCard";
import { printReportSheet, saveSheetPdf } from "../lib/pdf";
import { Card, CardHead, Empty, ClassOptions } from "../components/ui";
import { useStore } from "../lib/StoreContext";
import { defaultClassId, rankedClass, teacherClasses } from "../lib/store";

export default function Reports() {
  const { db, user, portalLevel } = useStore();
  const isShs = portalLevel === "shs";
  const classes = teacherClasses(db, user!);
  const [params, setParams] = useSearchParams();
  // Only a class this user may see can be opened from the address bar.
  const requestedClass = params.get("class");
  const firstClass = requestedClass && classes.some((c) => c.id === requestedClass)
    ? requestedClass
    : defaultClassId(db, classes);
  const requestedTerm = Number(params.get("term"));
  const firstTerm = [1, 2, 3].includes(requestedTerm) ? requestedTerm : db.school.term;
  const firstRows = firstClass ? rankedClass(db, firstClass, firstTerm) : [];
  const shsClasses = classes.filter((c) => c.level === "SHS");
  const programmes = [...new Set(shsClasses.map((c) => c.programme || "Not set"))];
  const [programme, setProgramme] = useState(() => {
    const chosen = classes.find((c) => c.id === firstClass);
    return chosen?.programme || programmes[0] || "";
  });
  const activeProgramme = programmes.includes(programme) ? programme : programmes[0] ?? "";
  const visibleClasses =
    isShs && programmes.length > 1
      ? classes.filter((c) => (c.programme || "Not set") === activeProgramme)
      : classes;
  const [classId, setClassId] = useState(firstClass);
  const [term, setTerm] = useState(firstTerm);
  function chooseProgramme(value: string) {
    setProgramme(value);
    const next = classes.find((c) => (c.programme || "Not set") === value && c.level === "SHS");
    if (next) setClassId(next.id);
  }
  const rows = classId ? rankedClass(db, classId, term) : [];
  const [studentId, setStudentId] = useState(() => {
    const wanted = params.get("student");
    return wanted && firstRows.some((r) => r.student.id === wanted) ? wanted : firstRows[0]?.student.id ?? "";
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!rows.some((r) => r.student.id === studentId)) {
      setStudentId(rows[0]?.student.id ?? "");
    }
  }, [rows, studentId]);

  useEffect(() => {
    const next = new URLSearchParams(params);
    if (classId) next.set("class", classId);
    next.set("term", String(term));
    if (studentId) next.set("student", studentId);
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, term, studentId]);

  const student = db.students.find((s) => s.id === studentId);

  async function downloadPDF() {
    if (!student) return;
    setBusy(true);
    try {
      await saveSheetPdf("report-sheet", `${student.name.replace(/\s+/g, "-")}-term-${term}.pdf`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Report cards</h1>
          <p>
            Choose a class and a term. Check the card, then print it.{" "}
            {isShs ? "Grades: A1 is best, F9 is a fail." : "Grades: 1 is best, 9 is a fail."}
          </p>
        </div>
        <div className="actions">
          <button className="btn" onClick={downloadPDF} disabled={!student || busy}>
            {busy ? "Making PDF…" : "Download PDF"}
          </button>
          <button className="btn btn-primary" onClick={printReportSheet} disabled={!student}>
            Print card
          </button>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "280px 1fr", alignItems: "start" }}>
        <Card className="no-print">
          <div className="card-body">
            {isShs && programmes.length > 1 ? (
              <div className="field">
                <label>Programme</label>
                <select value={activeProgramme} onChange={(e) => chooseProgramme(e.target.value)}>
                  {programmes.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={visibleClasses} />
              </select>
            </div>
            <div className="field">
              <label>Term</label>
              <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
                {[1, 2, 3].map((t) => (
                  <option key={t} value={t}>
                    Term {t}
                  </option>
                ))}
              </select>
            </div>
            <div className="divider" />
            <div className="stat-label" style={{ marginBottom: 8 }}>Class list</div>
            <div style={{ display: "grid", gap: 4, maxHeight: 440, overflowY: "auto" }}>
              {rows.length === 0 ? <span className="muted">No pupils.</span> : null}
              {rows.map((row) => (
                <button
                  key={row.student.id}
                  className={`nav-link${row.student.id === studentId ? " active" : ""}`}
                  style={{ background: row.student.id === studentId ? "#eef2f9" : "transparent", color: row.student.id === studentId ? "var(--navy-800)" : "var(--ink)", border: 0, textAlign: "left", cursor: "pointer", padding: "7px 9px", boxShadow: "none" }}
                  onClick={() => setStudentId(row.student.id)}
                >
                  <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--ink-soft)", width: 20 }}>{row.position}</span>
                  <span style={{ flex: 1 }}>{row.student.name}</span>
                  <span style={{ color: "var(--ink-soft)", fontSize: 12 }}>{row.average.toFixed(1)}</span>
                </button>
              ))}
            </div>
          </div>
        </Card>

        <div className="sheet-scroll">
          {student ? (
            <ReportCard db={db} student={student} term={term} />
          ) : (
            <Card>
              <CardHead title="Report card" />
              <Empty text="Choose a student from the class list." />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
