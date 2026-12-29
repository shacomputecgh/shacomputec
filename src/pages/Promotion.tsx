import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, newId, nextClassFor, studentsInClass, todayISO } from "../lib/store";
import type { PromotionLog } from "../lib/types";
import { Badge, Card, CardHead, Empty, PageHead, Stat, ClassOptions, plural } from "../components/ui";

export default function Promotion() {
  const { db, user, update } = useStore();
  const [classId, setClassId] = useState(db.classes[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);

  const classroom = db.classes.find((c) => c.id === classId);
  const pupils = classId ? studentsInClass(db, classId) : [];
  const next = classroom ? nextClassFor(db, classroom.id) : null;
  const finalClass = classroom?.name.startsWith("Basic 9") || classroom?.name.startsWith("SHS 3");
  const graduating = finalClass;

  function promote() {
    if (!classroom || (!next && !graduating)) return;
    const targetId = next?.id ?? "";
    const entry: PromotionLog = {
      id: newId("pr"),
      date: todayISO(),
      fromClassId: classroom.id,
      toClassId: targetId,
      count: pupils.length,
      by: user!.name,
    };
    update((current) => ({
      ...current,
      // Pupils who left the school keep their last class.
      students: current.students.map((s) =>
        s.classId === classroom.id && s.active ? (next ? { ...s, classId: next.id } : { ...s, active: false }) : s
      ),
      promotions: [entry, ...current.promotions],
    }));
    setMessage(
      next
        ? `${plural(pupils.length, "pupil")} ${pupils.length === 1 ? "has" : "have"} moved to ${next.name}.`
        : `${plural(pupils.length, "pupil")} ${pupils.length === 1 ? "has" : "have"} completed ${classroom?.name.startsWith("SHS 3") ? "SHS 3" : "Basic 9"} and left the active roll.`
    );
    setConfirm(false);
  }

  return (
    <>
      <PageHead title="Student Promotion" subtitle="Move a whole class up one level at the end of the year." />
      {message ? <div className="alert alert-info">{message}</div> : null}
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Classes" value={db.classes.length} />
        <Stat label="Promotions done" value={db.promotions.length} />
        <Stat label="Pupils promoted" value={db.promotions.reduce((sum, p) => sum + p.count, 0)} />
        <Stat label="Active pupils" value={db.students.filter((s) => s.active).length} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Pick a class" />
        <div className="card-body">
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => { setClassId(e.target.value); setConfirm(false); setMessage(""); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </div>
            <div className="field">
              <label>Moves to</label>
              <div style={{ padding: "9px 0", fontWeight: 600 }}>
                {next ? next.name : graduating ? "Graduates (leaves school)" : "No next class yet"}
              </div>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 4 }}>
              {confirm ? (
                <div className="actions">
                  <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
                  <button className="btn btn-danger" onClick={promote}>Yes, move {plural(pupils.length, "pupil")}</button>
                </div>
              ) : (
                <button className="btn btn-primary" disabled={!pupils.length || (!next && !graduating)} onClick={() => setConfirm(true)}>
                  Promote class
                </button>
              )}
            </div>
          </div>
          {confirm ? (
            <div className="alert alert-error" style={{ marginTop: 14, marginBottom: 0 }}>
              This changes the class of every pupil in {classroom?.name}. It does not copy marks. Do it after the last report.
            </div>
          ) : null}
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title={`${classroom?.name ?? "Class"} · ${plural(pupils.length, "pupil")}`} action={<span className="muted">End of year action</span>} />
        {pupils.length === 0 ? <Empty text="No active pupils in this class." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pupil</th><th>Admission no</th><th>Current class</th><th>Next class</th></tr></thead>
              <tbody>
                {pupils.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td><td>{p.admissionNo}</td><td>{classroom?.name}</td>
                    <td>{next ? next.name : graduating ? <Badge tone="gold">Graduates</Badge> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Promotion history" />
        {db.promotions.length === 0 ? <Empty text="No promotions yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>From</th><th>To</th><th className="num">Pupils</th><th>Done by</th></tr></thead>
              <tbody>
                {db.promotions.map((p) => (
                  <tr key={p.id}>
                    <td>{new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td>{classNameById(db, p.fromClassId)}</td>
                    <td>{classNameById(db, p.toClassId, "Graduated")}</td>
                    <td className="num">{p.count}</td>
                    <td>{p.by}</td>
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
