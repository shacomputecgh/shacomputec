import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { makeStudent, useStore } from "../lib/StoreContext";
import { attendanceRate, averageLabel, defaultClassId, downloadCSV, studentsInClass, studentTotal, teacherClasses } from "../lib/store";
import type { Student } from "../lib/types";
import { Avatar, Badge, Card, Empty, Field, Modal, PageHead, SearchIcon, ClassOptions } from "../components/ui";

const blank = {
  name: "",
  admissionNo: "",
  classId: "",
  gender: "M" as "M" | "F",
  dob: "",
  guardian: "",
  guardianPhone: "",
};

export default function Students() {
  const { db, user, update } = useStore();
  const classes = teacherClasses(db, user!);
  const canEdit = user!.role !== "teacher";
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");

  // "all" shows every pupil in the classes this user can see.
  const allClasses = classId === "all";

  const rows = useMemo(() => {
    const ids = new Set(classes.map((c) => c.id));
    const list = allClasses
      ? db.students.filter((s) => s.active && ids.has(s.classId)).sort((a, b) => a.name.localeCompare(b.name))
      : classId
        ? studentsInClass(db, classId)
        : [];
    const q = query.trim().toLowerCase();
    return list.filter(
      (s) => !q || s.name.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q)
    );
  }, [db, classId, allClasses, query, classes]);

  function openAdd() {
    setForm({ ...blank, classId: classId && classId !== "all" ? classId : classes[0]?.id || "" });
    setError("");
    setOpen(true);
  }

  function save() {
    if (!form.name.trim() || !form.admissionNo.trim() || !form.classId) {
      setError("Name, admission number and class are required.");
      return;
    }
    // Two pupils with the same admission number would share one payment and report record.
    const number = form.admissionNo.trim().toLowerCase();
    if (db.students.some((s) => s.admissionNo.trim().toLowerCase() === number)) {
      setError("That admission number is already used. Give this pupil a different number.");
      return;
    }
    const student: Student = makeStudent({
      ...form,
      name: form.name.trim(),
      admissionNo: form.admissionNo.trim(),
      guardian: form.guardian.trim(),
      guardianPhone: form.guardianPhone.trim(),
    });
    update((current) => ({ ...current, students: [...current.students, student] }));
    setOpen(false);
  }

  return (
    <>
      <PageHead
        title="Students"
        subtitle="Pupil records, guardians and this term's standing."
        actions={
          <>
            <button
              className="btn"
              disabled={rows.length === 0}
              onClick={() =>
                downloadCSV(
                  `students-${classId}.csv`,
                  ["Name", "Admission number", "Class", "Gender", "Guardian", "Guardian phone", "Average"],
                  rows.map((s) => [
                    s.name,
                    s.admissionNo,
                    db.classes.find((c) => c.id === s.classId)?.name ?? "",
                    s.gender === "M" ? "Boy" : "Girl",
                    s.guardian,
                    s.guardianPhone,
                    studentTotal(db, s.id, db.school.term).average.toFixed(1),
                  ])
                )
              }
            >
              Export CSV
            </button>
            {canEdit ? (
              <button className="btn btn-primary" onClick={openAdd}>
                Add student
              </button>
            ) : null}
          </>
        }
      />

      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="all">All classes</option>
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div className="field search">
              <label>Search</label>
              <SearchIcon />
              <input placeholder="Name or admission number" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }}>
              <span className="muted">
                {rows.length} {rows.length === 1 ? "student" : "students"}
              </span>
            </div>
          </div>
        </div>

        <div className="table-wrap">
          {rows.length === 0 ? (
            <Empty text="No students match this filter." />
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  {allClasses ? <th>Class</th> : null}
                  <th>Gender</th>
                  <th>Guardian</th>
                  <th>Average</th>
                  <th>Attendance</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const average = studentTotal(db, s.id, db.school.term).average;
                  const rate = attendanceRate(db, [s.id]);
                  return (
                    <tr key={s.id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={s.name} small />
                          <div>
                            {s.name}
                            <small>{s.admissionNo}</small>
                          </div>
                        </div>
                      </td>
                      {allClasses ? (
                        <td>{db.classes.find((c) => c.id === s.classId)?.name ?? "—"}</td>
                      ) : null}
                      <td>{s.gender === "M" ? "Boy" : "Girl"}</td>
                      <td>
                        {s.guardian}
                        <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11.5 }}>{s.guardianPhone}</small>
                      </td>
                      <td>
                        {averageLabel(average)}
                        {average ? (
                          <span style={{ marginLeft: 8 }}>
                            <Badge tone={average >= 50 ? "green" : "amber"}>{average >= 50 ? "Pass" : "Watch"}</Badge>
                          </span>
                        ) : null}
                      </td>
                      <td>{rate.toFixed(0)}%</td>
                      <td className="num">
                        <Link className="btn btn-sm" to={`/students/${s.id}`}>
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {open ? (
        <Modal
          title="Add student"
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={save}>
                Save student
              </button>
            </>
          }
        >
          {error ? <div className="alert alert-error">{error}</div> : null}
          <Field label="Full name">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <div className="form-row">
            <Field label="Admission number">
              <input value={form.admissionNo} onChange={(e) => setForm({ ...form, admissionNo: e.target.value })} placeholder="SMS/2026/001" />
            </Field>
            <Field label="Class">
              <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <option value="">Choose a class</option>
                <ClassOptions classes={classes} />
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Gender">
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as "M" | "F" })}>
                <option value="M">Boy</option>
                <option value="F">Girl</option>
              </select>
            </Field>
            <Field label="Date of birth">
              <input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} />
            </Field>
          </div>
          <div className="form-row">
            <Field label="Guardian name">
              <input value={form.guardian} onChange={(e) => setForm({ ...form, guardian: e.target.value })} />
            </Field>
            <Field label="Guardian phone">
              <input value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} />
            </Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
