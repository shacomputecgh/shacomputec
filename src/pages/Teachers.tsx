import { useState } from "react";
import { makeTeacher, useStore } from "../lib/StoreContext";
import { classNameById, newId, studentsInClass } from "../lib/store";
import { Avatar, Badge, Card, CardHead, Empty, Field, Modal, PageHead, SearchIcon, plural } from "../components/ui";

const blank = { name: "", email: "", phone: "", password: "" };

/** A ready password when the admin leaves the password box empty. */
function tempPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 8; i += 1) out += letters[Math.floor(Math.random() * letters.length)];
  return out;
}

export default function Teachers() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q
    ? db.teachers.filter((t) =>
        [t.name, t.email, t.phone, ...t.classIds.map((id) => classNameById(db, id, ""))]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
    : db.teachers;

  function save() {
    if (!form.name.trim() || !form.email.trim()) {
      setError("Name and email are required.");
      return;
    }
    const email = form.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid school email address.");
      return;
    }
    if (db.teachers.some((t) => t.email.trim().toLowerCase() === email) || db.users.some((u) => u.email.trim().toLowerCase() === email)) {
      setError("This email is already used by another member of staff or login.");
      return;
    }
    const typedPassword = form.password.trim();
    if (typedPassword && typedPassword.length < 6) {
      setError("The password needs at least 6 characters.");
      return;
    }
    const password = typedPassword || tempPassword();
    const teacher = makeTeacher({ name: form.name.trim(), email, phone: form.phone.trim() });
    update((current) => ({
      ...current,
      teachers: [...current.teachers, teacher],
      // Every teacher gets a saved login with this email and password.
      users: [
        ...current.users,
        { id: newId("u"), name: teacher.name, email, password, role: "teacher", title: "Subject Teacher", teacherId: teacher.id },
      ],
    }));
    setNote(`${teacher.name} was added with a login. Email: ${email} — password: ${password}. Give it to the teacher.`);
    setOpen(false);
    setForm(blank);
    setError("");
  }

  return (
    <>
      <PageHead
        title="Teachers"
        subtitle="Staff list with classes and subjects."
        actions={
          <button
            className="btn btn-primary"
            onClick={() => {
              setError("");
              setOpen(true);
            }}
          >
            Add teacher
          </button>
        }
      />

      {note ? (
        <div className="alert alert-info" role="button" style={{ cursor: "pointer" }} onClick={() => setNote("")}>
          {note} <span className="muted">(click to close)</span>
        </div>
      ) : null}

      <Card>
        <CardHead
          title={q ? `${shown.length} of ${db.teachers.length} members of staff` : `${db.teachers.length} members of staff`}
          action={
            <div className="field search" style={{ margin: 0 }}>
              <SearchIcon />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, email, phone or class" />
            </div>
          }
        />
        {shown.length === 0 ? <Empty text="No member of staff matches that search." /> : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Teacher</th>
                <th>Phone</th>
                <th>Classes</th>
                <th>Subjects</th>
                <th>Signature</th>
                <th>Class teacher of</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => {
                const homeroom = db.classes.filter((c) => c.teacherId === t.id);
                const pupils = homeroom.reduce((sum, c) => sum + studentsInClass(db, c.id).length, 0);
                return (
                  <tr key={t.id}>
                    <td>
                      <div className="cell-person">
                        <Avatar name={t.name} small />
                        <div>
                          {t.name}
                          <small>{t.email}</small>
                        </div>
                      </div>
                    </td>
                    <td>{t.phone || "—"}</td>
                    <td>
                      {t.classIds
                        .map((id) => classNameById(db, id, ""))
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                        {t.subjectIds.map((id) => (
                          <Badge key={id} tone="navy">
                            {db.subjects.find((s) => s.id === id)?.name.replace("Religious and Moral Education", "R.M.E.") ?? id}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                        {t.signature ? <img src={t.signature} alt="Signature" style={{ maxHeight: 32, border: "1px solid var(--line)", padding: 2, background: "#fff" }} /> : <span className="muted" style={{ fontSize: 12 }}>No signature</span>}
                        <input type="file" accept="image/png,image/jpeg,image/webp" style={{ fontSize: 11, maxWidth: 140 }} onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) { alert("Use PNG, JPG or WebP."); return; }
                          if (file.size > 500 * 1024) { alert("Signature must be under 500 KB."); return; }
                          const reader = new FileReader();
                          reader.onload = () => {
                            const dataUrl = String(reader.result || "");
                            update((currentDb) => ({ ...currentDb, teachers: currentDb.teachers.map((x) => (x.id === t.id ? { ...x, signature: dataUrl } : x)) }));
                          };
                          reader.readAsDataURL(file);
                        }} />
                        {t.signature ? (
                          <button type="button" className="btn btn-sm" onClick={() => update((currentDb) => ({ ...currentDb, teachers: currentDb.teachers.map((x) => (x.id === t.id ? { ...x, signature: undefined } : x)) }))}>Remove</button>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      {homeroom.length ? (
                        <span>
                          {homeroom.map((c) => c.name).join(", ")}
                          <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11.5 }}>{plural(pupils, "pupil")}</small>
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </Card>

      {open ? (
        <Modal
          title="Add teacher"
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={save}>
                Save teacher
              </button>
            </>
          }
        >
          {error ? <div className="alert alert-error">{error}</div> : null}
          <Field label="Full name">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="School email">
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Phone">
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Login password" hint="6 characters or more. Leave it empty and the system will make a ready password for you.">
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
