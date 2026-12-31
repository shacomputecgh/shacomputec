import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import ReportCard from "../components/ReportCard";
import { Avatar, Badge, Card, CardHead, Empty, PageHead, plural } from "../components/ui";
import { useStore } from "../lib/StoreContext";
import { attendanceRate, rankedClass, sbaParts, studentTotal, teacherClasses } from "../lib/store";
import { printReportSheet, saveSheetPdf } from "../lib/pdf";
import { grade, wasceGrade } from "../lib/types";
import { prepareImage } from "../lib/image";

export default function StudentProfile() {
  const { id } = useParams();
  const { db, user, update } = useStore();
  const [term, setTerm] = useState(db.school.term);
  const [tab, setTab] = useState<"results" | "attendance" | "report" | "profile">("results");
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const student = db.students.find((s) => s.id === id);
  const isShs = db.classes.find((c) => c.id === student?.classId)?.level === "SHS";

  if (!student) {
    return (
      <>
        <PageHead title="Student record" subtitle="This student does not exist." />
        <Card>
          <Empty text="No student found." />
        </Card>
        <Link className="btn" to="/students" style={{ marginTop: 14 }}>
          Back to students
        </Link>
      </>
    );
  }

  if (user?.role === "teacher" && !teacherClasses(db, user).some((c) => c.id === student.classId)) {
    return (
      <>
        <PageHead title="Student record" subtitle="This pupil is not in your classes." />
        <Card>
          <Empty text="This pupil is not in a class you teach." />
        </Card>
        <Link className="btn" to="/students" style={{ marginTop: 14 }}>
          Back to students
        </Link>
      </>
    );
  }

  const schoolClass = db.classes.find((c) => c.id === student.classId);
  const ranked = rankedClass(db, student.classId, term);
  const position = ranked.find((r) => r.student.id === student.id);
  const totals = studentTotal(db, student.id, term);
  const attendance = attendanceRate(db, [student.id]);
  const attendanceRows = db.attendance
    .filter((a) => a.studentId === student.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <div className="page-head">
        <div className="profile-head">
          {student.photo ? (
            <img src={student.photo} alt={student.name} style={{ width: 62, height: 62, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--line)" }} />
          ) : (
            <Avatar name={student.name} />
          )}
          <div>
            <h1>{student.name}</h1>
            <div className="meta">
              {schoolClass?.name} · {student.admissionNo} · {student.gender === "M" ? "Boy" : "Girl"}
            </div>
          </div>
        </div>
        <div className="actions">
          <Link className="btn" to="/students">
            Back
          </Link>
          <button className="btn btn-primary" onClick={() => setTab("report")}>
            View report card
          </button>
        </div>
      </div>

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <div className="stat">
          <div className="stat-label">Average, term {term}</div>
          <div className="stat-value">{totals.average ? totals.average.toFixed(1) : "—"}</div>
          <div className="stat-foot">{plural(totals.count, "subject")} recorded</div>
        </div>
        <div className="stat">
          <div className="stat-label">Position in class</div>
          <div className="stat-value">{position && totals.average > 0 ? `${position.position}/${ranked.length}` : "—"}</div>
          <div className="stat-foot">Ranked by average</div>
        </div>
        <div className="stat">
          <div className="stat-label">Attendance</div>
          <div className="stat-value">{attendance.toFixed(0)}%</div>
          <div className="stat-foot">{plural(attendanceRows.length, "day")} marked</div>
        </div>
        <div className="stat">
          <div className="stat-label">Class teacher</div>
          <div className="stat-value" style={{ fontSize: 18, lineHeight: 1.4, marginTop: 14 }}>
            {db.teachers.find((t) => t.id === schoolClass?.teacherId)?.name ?? "—"}
          </div>
          <div className="stat-foot">{schoolClass?.level}</div>
        </div>
      </div>

      <div className="tabs no-print">
        {[
          ["results", "Results"],
          ["attendance", "Attendance"],
          ["profile", "Profile"],
          ["report", "Report card"],
        ].map(([key, label]) => (
          <button key={key} className={`tab${tab === key ? " active" : ""}`} onClick={() => setTab(key as typeof tab)}>
            {label}
          </button>
        ))}
        <div style={{ marginLeft: "auto", paddingBottom: 8 }}>
          <select value={term} onChange={(e) => setTerm(Number(e.target.value))} style={{ width: 130 }}>
            {[1, 2, 3].map((t) => (
              <option key={t} value={t}>
                Term {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tab === "results" ? (
        <Card>
          <CardHead title={`Subjects, term ${term}`} action={<span className="muted">Grade 1 is best, 9 is a fail</span>} />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Subject</th>
                  <th className="num">Score</th>
                  <th className="num">Grade</th>
                  <th>Remark</th>
                  <th className="num">Class average</th>
                </tr>
              </thead>
              <tbody>
                {db.subjects.map((subject) => {
                  const parts = sbaParts(db, student.id, subject.id, term);
                  const score = parts.total > 0 ? parts.total : undefined;
                  const peers = db.students.filter((x) => x.classId === student.classId);
                  const peerScores = peers.map((p) => sbaParts(db, p.id, subject.id, term).total).filter((t) => t > 0);
                  const avg = peerScores.length ? peerScores.reduce((sum, t) => sum + t, 0) / peerScores.length : 0;
                  const g = score !== undefined ? (isShs ? wasceGrade(score) : grade(score)) : null;
                  return (
                    <tr key={subject.id}>
                      <td>{subject.name}</td>
                      <td className="num">{score ?? "—"}</td>
                      <td className="num">{g ? <Badge tone={g.grade <= 3 ? "green" : g.grade <= 6 ? "amber" : "red"}>{g.grade}</Badge> : "—"}</td>
                      <td>{g ? g.remark : "No score yet"}</td>
                      <td className="num">{avg ? avg.toFixed(1) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {tab === "attendance" ? (
        <Card>
          <CardHead title="Attendance record" action={<span className="muted">{attendance.toFixed(0)}% present</span>} />
          {attendanceRows.length === 0 ? <Empty text="No attendance marked for this pupil yet." /> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {attendanceRows.map((row) => (
                  <tr key={row.date}>
                    <td>{new Date(row.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</td>
                    <td>
                      <Badge tone={row.status === "present" ? "green" : row.status === "late" ? "amber" : "red"}>
                        {row.status[0].toUpperCase() + row.status.slice(1)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </Card>
      ) : null}

      {tab === "profile" ? (
        <div className="grid grid-2">
          <Card>
            <CardHead title="Student details" />
            <div className="card-body">
              <dl className="kv">
                <dt>Passport picture</dt>
                <dd>
                  <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    {student.photo ? (
                      <img src={student.photo} alt={student.name} style={{ width: 48, height: 58, objectFit: "cover", borderRadius: 6, border: "1px solid var(--line)" }} />
                    ) : (
                      <span className="muted">No picture</span>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setPhotoError("");
                        try {
                          const photo = await prepareImage(file, 360);
                          update((current) => ({
                            ...current,
                            students: current.students.map((s) => (s.id === student.id ? { ...s, photo } : s)),
                          }));
                        } catch (err) {
                          setPhotoError(err instanceof Error ? err.message : "Could not read that image.");
                        }
                        e.target.value = "";
                      }}
                    />
                    {student.photo ? (
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          update((current) => ({
                            ...current,
                            students: current.students.map((s) => (s.id === student.id ? { ...s, photo: "" } : s)),
                          }))
                        }
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                  {photoError ? <div className="alert alert-error" style={{ marginTop: 8 }}>{photoError}</div> : null}
                </dd>
                <dt>Full name</dt>
                <dd>{student.name}</dd>
                <dt>Admission number</dt>
                <dd>{student.admissionNo}</dd>
                <dt>Class</dt>
                <dd>{schoolClass?.name}</dd>
                <dt>Date of birth</dt>
                <dd>{student.dob || "—"}</dd>
                <dt>Gender</dt>
                <dd>{student.gender === "M" ? "Boy" : "Girl"}</dd>
                <dt>Status</dt>
                <dd>{student.active ? "Active" : "Left the school"}</dd>
              </dl>
            </div>
          </Card>
          <Card>
            <CardHead title="Guardian" />
            <div className="card-body">
              <dl className="kv">
                <dt>Name</dt>
                <dd>{student.guardian || "—"}</dd>
                <dt>Phone</dt>
                <dd>{student.guardianPhone || "—"}</dd>
                <dt>School</dt>
                <dd>{db.school.name}</dd>
                <dt>Address</dt>
                <dd>{db.school.address}</dd>
              </dl>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "report" ? (
        <>
          <div className="actions no-print" style={{ justifyContent: "flex-end", marginBottom: 14 }}>
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await saveSheetPdf("report-sheet", `${student.name.replace(/\s+/g, "-")}-term-${term}.pdf`);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Making PDF…" : "Download PDF"}
            </button>
            <button className="btn btn-primary" onClick={printReportSheet}>
              Print report card
            </button>
          </div>
          {user ? <div className="sheet-scroll"><ReportCard db={db} student={student} term={term} /></div> : null}
        </>
      ) : null}
    </>
  );
}
