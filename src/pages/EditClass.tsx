import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { GRADE_NAMES, SHS_CORE_SUBJECTS } from "../lib/store";
import { SHS_PROGRAMMES } from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, PageHead } from "../components/ui";

/** "KG 1A" with stream "A" gives base "KG 1". A class with no stream keeps its full name. */
function baseName(name: string, stream: string): string {
  if (!stream) return name;
  return name.endsWith(stream) ? name.slice(0, -stream.length).trim() : name;
}

export default function EditClass() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { db, user, update, portalLevel } = useStore();
  const classroom = db.classes.find((c) => c.id === id);
  const isShs = portalLevel === "shs";
  const gradeOptions = GRADE_NAMES.filter((grade) => (isShs ? grade.startsWith("SHS") : !grade.startsWith("SHS")));

  const [name, setName] = useState(() => {
    if (!classroom) return "";
    const stream = classroom.stream ?? (/[A-D]$/.test(classroom.name) ? classroom.name.slice(-1) : "");
    return baseName(classroom.name, stream);
  });
  const [stream, setStream] = useState(() => {
    if (!classroom) return "";
    return classroom.stream ?? (/[A-D]$/.test(classroom.name) ? classroom.name.slice(-1) : "");
  });
  const [programme, setProgramme] = useState(() => classroom?.programme ?? "");
  const [electives, setElectives] = useState<string[]>(() => classroom?.electives ?? []);
  const [error, setError] = useState("");

  if (user?.role === "teacher") {
    return (
      <>
        <PageHead title="Edit Class" subtitle="Only the school office can change a class." />
        <Card>
          <Empty text="Only the school office can edit a class." />
          <div className="card-body">
            <Link className="btn" to="/classes">
              Back to Class Management
            </Link>
          </div>
        </Card>
      </>
    );
  }

  if (!classroom) {
    return (
      <>
        <PageHead title="Edit Class" subtitle="This class does not exist." />
        <Card>
          <Empty text="Choose a class in Class Management." />
          <div className="card-body">
            <Link className="btn" to="/classes">
              Back to Class Management
            </Link>
          </div>
        </Card>
      </>
    );
  }

  const fullName = name.trim() + (stream || "");
  const level = /^shs\b/i.test(name.trim()) ? "SHS" : /^kg\b/i.test(name.trim()) ? "KG" : /^primary\b/i.test(name.trim()) ? "Primary" : /^(basic\s*[789]|jhs)\b/i.test(name.trim()) ? "Basic" : classroom.level;
  const shsElectiveOptions = db.subjects.filter(
    (s) => s.bands?.includes("SHS") && !SHS_CORE_SUBJECTS.includes(s.id) && !s.id.startsWith("gh-") && s.id !== "fre" && s.id !== "arabic"
  );

  function toggleElective(subjectId: string) {
    setElectives((current) => (current.includes(subjectId) ? current.filter((x) => x !== subjectId) : [...current, subjectId]));
  }

  function save() {
    if (!name.trim()) {
      setError("Class Name is required.");
      return;
    }
    if (db.classes.some((c) => c.id !== classroom!.id && c.name.toLowerCase() === fullName.toLowerCase())) {
      setError(`${fullName} already exists. Give the class a different name or stream.`);
      return;
    }
    // A class with no stream cannot sit beside streams of the same grade.
    if (!stream) {
      const clash = db.classes.find((c) => c.id !== classroom!.id && baseName(c.name, c.stream ?? "") === name.trim());
      if (clash) {
        setError(`${name.trim()} already has a class (${clash.name}). Choose a stream or another name.`);
        return;
      }
    }
    update((current) => ({
      ...current,
      classes: current.classes.map((c) =>
        c.id === classroom!.id
          ? {
              ...c,
              name: fullName,
              stream,
              level,
              programme: level === "SHS" ? programme.trim() || undefined : undefined,
              electives: level === "SHS" && electives.length ? electives : undefined,
            }
          : c
      ),
    }));
    navigate(`/classes/${classroom!.id}`);
  }

  return (
    <>
      <PageHead
        title="Edit Class"
        subtitle="Update the class information."
        actions={<Link className="btn" to={`/classes/${classroom.id}`}>Cancel</Link>}
      />

      <div style={{ maxWidth: 560 }}>
        <Card>
          <CardHead title="Class information" action={<Badge tone="gold">{classroom.level}</Badge>} />
          <div className="card-body">
            {error ? <div className="alert alert-error">{error}</div> : null}

            <Field label="Class Name *">
              <select value={name} onChange={(e) => setName(e.target.value)} autoFocus>
                {name && !gradeOptions.includes(name as (typeof gradeOptions)[number]) ? <option value={name}>{name}</option> : null}
                {!name ? <option value="">Choose a class</option> : null}
                {gradeOptions.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
              </select>
            </Field>

            <Field
              label="Stream (optional)"
              hint="Choose a stream when a school runs multiple classes per grade (e.g. KG 1A, KG 1B, KG 1C, KG 1D)."
            >
              <select value={stream} onChange={(e) => setStream(e.target.value)}>
                <option value="">No stream</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D</option>
              </select>
            </Field>

            {level === "SHS" ? (
              <>
                <Field label="Programme" hint="The programme this SHS class runs.">
                  <select value={programme} onChange={(e) => setProgramme(e.target.value)}>
                    <option value="">Not set</option>
                    {SHS_PROGRAMMES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Elective subjects"
                  hint="Core subjects (English, Core Mathematics, Integrated Science, Social Studies) are always added. Choose the electives for this class."
                >
                  <div className="elective-grid">
                    {shsElectiveOptions.map((subject) => (
                      <label key={subject.id} className="elective-pick">
                        <input
                          type="checkbox"
                          checked={electives.includes(subject.id)}
                          onChange={() => toggleElective(subject.id)}
                        />
                        <span>{subject.name}</span>
                      </label>
                    ))}
                  </div>
                </Field>
              </>
            ) : null}

            <div className="alert alert-info">
              This class will be named <strong>{fullName || "—"}</strong>.
            </div>

            <div className="actions" style={{ marginTop: 6 }}>
              <button className="btn btn-primary" onClick={save}>Save class</button>
              <Link className="btn" to={`/classes/${classroom.id}`}>Cancel</Link>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
