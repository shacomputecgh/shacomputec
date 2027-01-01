import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { GRADE_NAMES, SHS_CORE_SUBJECTS, addShsClasses, baseClassName, classAverage, classError, classLevelFor, money, newId, sortClasses, studentsInClass, subjectsForClass, teacherClasses } from "../lib/store";
import { SHS_PROGRAMMES, levelLabel } from "../lib/types";
import type { ClassLevel, SchoolClass } from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead } from "../components/ui";

/** "KG 1A" becomes "KG 1". Each group shows a heading before its streams. */
function groupName(name: string): string {
  return name.replace(/\s?[A-Z]$/, "");
}

/** How many streams this grade has in the whole school. */
function streamCount(classes: SchoolClass[], base: string): number {
  return classes.filter((c) => groupName(c.name) === base).length;
}

/** Elective subjects offered by each SHS programme. */
const PROGRAMME_ELECTIVES: Record<string, string[]> = {
  Science: ["phy", "chem", "bio", "emat"],
  Business: ["acc", "bus", "econ", "emat"],
  "General Arts": ["hist", "liteng", "gov", "geog", "crs"],
  "Technical & Vocational": ["td", "wood", "metal", "elec", "auto"],
  "Home Economics": ["food", "cloth", "gka", "bio"],
};

function groupClasses(classes: SchoolClass[]): { name: string; classes: SchoolClass[] }[] {
  const out: { name: string; classes: SchoolClass[] }[] = [];
  for (const c of classes) {
    const name = groupName(c.name);
    const found = out.find((g) => g.name === name);
    if (found) found.classes.push(c);
    else out.push({ name, classes: [c] });
  }
  return out;
}

export default function Classes() {
  const { db, user, update, portalLevel } = useStore();
  const navigate = useNavigate();
  const term = db.school.term;
  const isShs = portalLevel === "shs";
  const canSetup = user?.role !== "teacher";
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState("");
  const defaultLevel: ClassLevel = isShs ? "SHS" : "Primary";
  const [form, setForm] = useState<{
    name: string;
    stream: string;
    level: ClassLevel;
    fee: string;
    teacherId: string;
    programme: string;
    electives: string[];
  }>({
    name: "",
    stream: "",
    level: defaultLevel,
    fee: isShs ? "520" : "300",
    teacherId: db.teachers[0]?.id ?? "",
    programme: "",
    electives: [],
  });
  const shsForm = /^shs\b/i.test(form.name.trim());
  const electiveOptions = db.subjects.filter(
    (s) => s.bands?.includes("SHS") && !SHS_CORE_SUBJECTS.includes(s.id) && !s.id.startsWith("gh-") && s.id !== "fre" && s.id !== "arabic"
  );
  const gradeOptions = GRADE_NAMES.filter((grade) => (isShs ? grade.startsWith("SHS") : !grade.startsWith("SHS")));
  const previewName = form.stream ? `${baseClassName(form.name.trim())}${form.stream}` : form.name.trim();

  /** Streams of the chosen grade that already have a class. */
  function streamsTaken(grade: string): string[] {
    return db.classes
      .filter((c) => baseClassName(c.name, c.stream) === baseClassName(grade))
      .map((c) => c.stream ?? "");
  }

  /** The first free stream of the chosen grade, or none when all four are used. */
  function nextStream(grade: string): string {
    const taken = streamsTaken(grade);
    return ["A", "B", "C", "D"].find((s) => !taken.includes(s)) ?? "";
  }

  function chooseGrade(grade: string) {
    setError("");
    const taken = streamsTaken(grade);
    // A grade that already has streams needs a stream, so offer the next free one.
    setForm({ ...form, name: grade, stream: taken.length > 0 ? nextStream(grade) : "" });
  }

  function addClass() {
    const problem = classError(db, form.name, form.stream);
    if (problem) {
      setError(problem);
      return;
    }
    const fee = Number(form.fee);
    if (form.fee.trim() === "" || !Number.isFinite(fee) || fee < 0) {
      setError("Enter the term fee as zero or more.");
      return;
    }
    if (shsForm && !form.programme.trim()) {
      setError("Choose the SHS programme for this class.");
      return;
    }
    const classId = newId("cl");
    const name = form.stream ? `${baseClassName(form.name.trim())}${form.stream}` : form.name.trim();
    const level = classLevelFor(form.name, form.level);
    update((current) => {
      const electives = shsForm && form.electives.length ? form.electives : undefined;
      const nextDb = {
        ...current,
        classes: [
          ...current.classes,
          {
            id: classId,
            name,
            stream: form.stream || undefined,
            level,
            teacherId: form.teacherId,
            fee: fee > 0 ? fee : 0,
            programme: level === "SHS" ? form.programme.trim() || undefined : undefined,
            electives,
          },
        ],
        teachers: current.teachers.map((t) =>
          t.id === form.teacherId ? { ...t, classIds: [...new Set([...t.classIds, classId])] } : t
        ),
      };
      // Give the class teacher an assignment for each class subject, so SHS SBA works at once.
      const newAssignments = form.teacherId
        ? subjectsForClass(nextDb, classId).map((subject) => ({ classId, subjectId: subject.id, teacherId: form.teacherId }))
        : [];
      return { ...nextDb, assignments: [...(nextDb.assignments ?? []), ...newAssignments] };
    });
    setAddOpen(false);
    setError("");
    setForm({ name: "", stream: "", level: defaultLevel, fee: isShs ? "520" : "300", teacherId: db.teachers[0]?.id ?? "", programme: "", electives: [] });
  }
  const all = sortClasses(teacherClasses(db, user!));
  const [level, setLevel] = useState<"All" | ClassLevel>("All");
  const [openGrade, setOpenGrade] = useState("");

  /** One line for each grade this user can see, from KG 1 to SHS 3. */
  const grades = GRADE_NAMES.filter((grade) => all.some((c) => baseClassName(c.name, c.stream) === grade));
  const streamsToOpen = openGrade
    ? sortClasses(all.filter((c) => baseClassName(c.name, c.stream) === openGrade))
    : [];

  /** A grade with one class opens it. A grade with many streams asks which one. */
  function chooseGradeToOpen(grade: string) {
    setOpenGrade(grade);
    if (!grade) return;
    const found = sortClasses(all.filter((c) => baseClassName(c.name, c.stream) === grade));
    if (found.length === 1) {
      setOpenGrade("");
      navigate(`/classes/${found[0].id}`);
    }
  }
  const classes = level === "All" ? all : all.filter((c) => c.level === level);
  /** Pupils in the classes on show, not in the whole school. */
  const pupilCount = classes.reduce((sum, c) => sum + studentsInClass(db, c.id).length, 0);
  const levels = (["KG", "Primary", "Basic", "SHS"] as const)
    .map((name) => ({ name, classes: classes.filter((c) => c.level === name) }))
    .filter((l) => l.classes.length > 0);

  return (
    <>
      <PageHead
        title="Class Management"
        subtitle="Enrollment and performance for each class. Change a class teacher in Admin Settings."
        actions={
          user?.role === "teacher" ? undefined : (
            <button className="btn btn-primary" onClick={() => { setError(""); setAddOpen(true); }}>Add class</button>
          )
        }
      />

      <div className="filter-row">
        <div className="field" style={{ minWidth: 150 }}>
          <label>Level</label>
          <select
            value={level}
            onChange={(e) => {
              setLevel(e.target.value as typeof level);
              setOpenGrade("");
            }}
          >
            <option>All</option>
            {isShs ? <option>SHS</option> : <><option>KG</option><option>Primary</option><option value="Basic">Basic 7-9</option></>}
          </select>
        </div>
        <div className="field" style={{ minWidth: 180 }}>
          <label>Open class</label>
          <select value={openGrade} onChange={(e) => chooseGradeToOpen(e.target.value)}>
            <option value="">Choose a class</option>
            {grades.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
          </select>
        </div>
        {streamsToOpen.length > 1 ? (
          <div className="field" style={{ minWidth: 160 }}>
            <label>Stream</label>
            <select
              value=""
              onChange={(e) => {
                const id = e.target.value;
                if (!id) return;
                setOpenGrade("");
                navigate(`/classes/${id}`);
              }}
            >
              <option value="">Choose a stream</option>
              {streamsToOpen.map((c) => (
                <option key={c.id} value={c.id}>{c.stream ? `Stream ${c.stream}` : c.name}</option>
              ))}
            </select>
          </div>
        ) : null}
        <div style={{ paddingBottom: 9 }} className="muted">
          {classes.length} {classes.length === 1 ? "class" : "classes"} · {pupilCount} {pupilCount === 1 ? "pupil" : "pupils"} in total
        </div>
      </div>

      {classes.length === 0 ? (
        <Card>
          {isShs ? (
            <div className="card-body">
              <p style={{ marginTop: 0 }}>
                No SHS classes yet. Add SHS 1A to SHS 3C with Science, Business and General Arts streams, each with its
                electives and timetable.
              </p>
              {canSetup ? (
                <button className="btn btn-primary" onClick={() => update((current) => addShsClasses(current))}>
                  Add SHS classes
                </button>
              ) : (
                <p className="muted" style={{ marginBottom: 0 }}>Ask the school office to add the SHS classes.</p>
              )}
            </div>
          ) : (
            <Empty text="No classes yet." />
          )}
        </Card>
      ) : (
        levels.map((levelSection) => (
          <div key={levelSection.name} style={{ marginBottom: 10 }}>
            <h2 className="level-band">{levelLabel(levelSection.name)}</h2>
            {groupClasses(levelSection.classes).map((group) => {
              const pupils = group.classes.reduce((sum, c) => sum + studentsInClass(db, c.id).length, 0);
              const streams = streamCount(all, group.name);
              return (
                <section key={group.name} style={{ marginBottom: 8 }}>
                  {streams > 1 ? (
                    <div className="class-group">
                      <h3>{group.name}</h3>
                      <span>{streams} streams · {pupils} pupil{pupils === 1 ? "" : "s"}</span>
                    </div>
                  ) : null}
                  <div className="grid grid-3">
                {group.classes.map((c) => {
                  const pupilsIn = studentsInClass(db, c.id);
                  const average = classAverage(db, c.id, term);
                  const teacher = db.teachers.find((t) => t.id === c.teacherId);
                  const girls = pupilsIn.filter((p) => p.gender === "F").length;
                  return (
                    <Card key={c.id}>
                      <CardHead title={streams === 1 ? group.name : c.name} action={<Badge tone="gold">{levelLabel(c.level)}</Badge>} />
                      <div className="card-body">
                        <div style={{ display: "flex", gap: 26, marginBottom: 14 }}>
                          <div>
                            <div className="stat-label">Pupils</div>
                            <div style={{ fontSize: 22, fontFamily: "var(--font-display)" }}>{pupilsIn.length}</div>
                          </div>
                          <div>
                            <div className="stat-label">Average</div>
                            <div style={{ fontSize: 22, fontFamily: "var(--font-display)" }}>
                              {average ? average.toFixed(1) : "—"}
                            </div>
                          </div>
                          <div>
                            <div className="stat-label">Girls</div>
                            <div style={{ fontSize: 22, fontFamily: "var(--font-display)" }}>{girls}</div>
                          </div>
                        </div>
                        <dl className="kv" style={{ gridTemplateColumns: "110px 1fr" }}>
                          <dt>Class teacher</dt>
                          <dd>{teacher?.name ?? "Not assigned"}</dd>
                          {c.level === "SHS" && c.programme ? (
                            <>
                              <dt>Programme</dt>
                              <dd>{c.programme}</dd>
                            </>
                          ) : null}
                          <dt>Term fee</dt>
                          <dd>{money(c.fee)}</dd>
                        </dl>
                        <div className="divider" />
                        <div className="actions">
                          <Link className="btn btn-sm btn-primary" to={`/classes/${c.id}`}>
                            Open class
                          </Link>
                          <Link className="btn btn-sm" to="/sba">
                            Enter scores
                          </Link>
                          <Link className="btn btn-sm" to="/reports">
                            Report cards
                          </Link>
                          {user?.role === "teacher" ? null : (
                            <button className="btn btn-sm" onClick={() => navigate(`/classes/${c.id}/edit`)}>
                              Edit
                            </button>
                          )}
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        ))
      )}

      {addOpen ? (
        <Modal
          title="Add class"
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={addClass}>Add class</button>
            </>
          }
        >
          {error ? <div className="alert alert-error">{error}</div> : null}
          <Field label="Class Name *">
            <select value={form.name} onChange={(e) => chooseGrade(e.target.value)} autoFocus>
              <option value="">Choose a class</option>
              {form.name && !gradeOptions.includes(form.name as (typeof gradeOptions)[number]) ? <option value={form.name}>{form.name}</option> : null}
              {gradeOptions.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
            </select>
          </Field>
          <Field
            label="Stream (optional)"
            hint="Choose a stream when a school runs multiple classes per grade (e.g. KG 1A, KG 1B, KG 1C, KG 1D)."
          >
            <select value={form.stream} onChange={(e) => { setError(""); setForm({ ...form, stream: e.target.value }); }}>
              <option value="">No stream</option>
              {["A", "B", "C", "D"].map((s) => {
                const taken = form.name ? streamsTaken(form.name).includes(s) : false;
                return (
                  <option key={s} value={s} disabled={taken}>
                    {taken ? `${s} (already used)` : s}
                  </option>
                );
              })}
            </select>
          </Field>
          {shsForm ? (
            <>
              <Field label="Programme *" hint="The SHS programme this class runs. The report and SBA pages use it.">
                <select
                  value={form.programme}
                  onChange={(e) => {
                    const programme = e.target.value;
                    const defaults = (PROGRAMME_ELECTIVES[programme] ?? []).filter((sid) => db.subjects.some((s) => s.id === sid));
                    setError("");
                    setForm({ ...form, programme, electives: defaults });
                  }}
                >
                  <option value="">Choose a programme</option>
                  {SHS_PROGRAMMES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </Field>
              <Field
                label="Elective subjects"
                hint="Core subjects are always added. Choose the electives for this class."
              >
                <div className="elective-grid">
                  {electiveOptions.map((subject) => (
                    <label key={subject.id} className="elective-pick">
                      <input
                        type="checkbox"
                        checked={form.electives.includes(subject.id)}
                        onChange={() =>
                          setForm({
                            ...form,
                            electives: form.electives.includes(subject.id)
                              ? form.electives.filter((x) => x !== subject.id)
                              : [...form.electives, subject.id],
                          })
                        }
                      />
                      <span>{subject.name}</span>
                    </label>
                  ))}
                </div>
              </Field>
            </>
          ) : null}
          <div className="alert alert-info">
            This class will be named <strong>{previewName || "—"}</strong>.
          </div>
          <Field label="Term fee (GH₵)">
            <input type="number" min={0} value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
          </Field>
          <Field label="Class teacher">
            <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
              <option value="">Not assigned</option>
              {db.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
