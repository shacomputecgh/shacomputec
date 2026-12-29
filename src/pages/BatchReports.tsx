import { useState } from "react";
import ReportCard from "../components/ReportCard";
import { CardHead, ClassOptions } from "../components/ui";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, rankedClass, sortClasses, teacherClasses } from "../lib/store";
import { printPage, saveSheetsPdf } from "../lib/pdf";

// The value that stands for every class on the list.
const ALL = "__all__";

export default function BatchReports() {
  const { db, user } = useStore();
  const classes = sortClasses(teacherClasses(db, user!));
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [term, setTerm] = useState(db.school.term);
  const every = classId === ALL;
  // Every class in turn, from KG 1 up to Basic 9.
  const rows = every
    ? classes.flatMap((c) => rankedClass(db, c.id, term))
    : classId
    ? rankedClass(db, classId, term)
    : [];
  const [busy, setBusy] = useState(false);

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Batch Report Cards</h1>
          <p>Every pupil in the class, one card after another. Print the whole set in one go.</p>
        </div>
        <div className="actions">
          <button
            className="btn"
            disabled={!rows.length || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await saveSheetsPdf(
                  "batch-cards",
                  every ? `Report-cards-all-classes-term-${term}.pdf` : `Report-cards-${classNameById(db, classId, "class")}-term-${term}.pdf`
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Making PDF…" : "Download PDF"}
          </button>
          <button className="btn btn-primary" onClick={printPage} disabled={!rows.length}>
            Print {rows.length} cards
          </button>
        </div>
      </div>

      <div className="card no-print" style={{ marginBottom: 18 }}>
        <div className="card-head"><h3>Choose the class</h3></div>
        <div className="card-body">
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={classes} />
                <option value={ALL}>Every class</option>
              </select>
            </div>
            <div className="field">
              <label>Term</label>
              <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
                {[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">
              {rows.length} cards · {every ? "every class" : classNameById(db, classId)}
            </div>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="card"><CardHead title="No pupils" /></div>
      ) : (
        <div id="batch-cards" style={{ display: "grid", gap: 22 }}>
          {rows.map((row) => (
            <div key={row.student.id} className="report-page sheet-scroll">
              <ReportCard db={db} student={row.student} term={term} id="" />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
