import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, displayClass, downloadCSV, newId, sortClasses } from "../lib/store";
import { STAFF_TITLES, TITLE_ROLE, titleOfRole } from "../lib/types";
import { isHierarchyRole } from "../lib/hierarchy";
import type { StaffTitle, Teacher, User } from "../lib/types";
import { Badge, Card, CardHead, ClassOptions, Empty, Field, Modal, PageHead, SearchIcon } from "../components/ui";

/** The job title of a user. Older users have no title, so the access level decides. */
function titleOf(user: User): StaffTitle {
  return user.title ?? titleOfRole(user.role);
}

const PSS_KEY = "sunrise.primary-subject.v1";

function tempPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 8; i += 1) out += letters[Math.floor(Math.random() * letters.length)];
  return out;
}

/* ---------------- System administration: user management ---------------- */

export function UserManagement() {
  const { db, update } = useStore();
  const [tab, setTab] = useState<"users" | "alumni">("users");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [hideHelp, setHideHelp] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [primarySubject, setPrimarySubject] = useState(() => localStorage.getItem(PSS_KEY) === "1");
  const [primaryDraft, setPrimaryDraft] = useState(() => localStorage.getItem(PSS_KEY) === "1");
  const [draftRoles, setDraftRoles] = useState<Record<string, StaffTitle>>({});
  const [draftClasses, setDraftClasses] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");

  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState({ name: "", email: "", title: "Subject Teacher" as StaffTitle, classId: db.classes[0]?.id ?? "", password: "" });
  const [formError, setFormError] = useState("");

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");

  const [combineFor, setCombineFor] = useState<User | null>(null);
  const [combineIds, setCombineIds] = useState<string[]>([]);
  const [removeTarget, setRemoveTarget] = useState<User | null>(null);

  const teacherOf = (user: User) => db.teachers.find((t) => t.id === user.teacherId);
  const classOf = (user: User) => {
    const teacher = teacherOf(user);
    return teacher ? db.classes.find((c) => c.id === teacher.classIds[0]) : undefined;
  };

  const q = query.toLowerCase().trim();
  // Super admin accounts (regional, district, circuit, School IT, head teacher) are managed on the Super Admin page.
  const rows = db.users.filter((u) => !isHierarchyRole(u.role)).filter((u) => {
    if (!q) return true;
    return (
      u.email.toLowerCase().includes(q) ||
      u.name.toLowerCase().includes(q) ||
      titleOf(u).toLowerCase().includes(q) ||
      u.role.includes(q)
    );
  });
  const alumni = db.students.filter((s) => !s.active);

  function togglePicked(id: string) {
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  }

  const pendingCount = Object.keys(draftRoles).length + Object.keys(draftClasses).length;
  const rowChanged = (user: User) => draftRoles[user.id] !== undefined || draftClasses[user.id] !== undefined;

  function changeRole(user: User, title: StaffTitle) {
    setDraftRoles((draft) => ({ ...draft, [user.id]: title }));
  }

  function changeMainClass(user: User, classId: string) {
    if (!user.teacherId) return;
    setDraftClasses((draft) => ({ ...draft, [user.id]: classId }));
  }

  function discardPeople() {
    setDraftRoles({});
    setDraftClasses({});
    setNote("Changes discarded.");
  }

  function savePeople() {
    const teacherClass: Record<string, string> = {};
    for (const [userId, classId] of Object.entries(draftClasses)) {
      const person = db.users.find((u) => u.id === userId);
      if (person?.teacherId) teacherClass[person.teacherId] = classId;
    }
    update((current) => {
      const added: Teacher[] = [];
      const users = current.users.map((u) => {
        const title = draftRoles[u.id];
        if (!title) return u;
        const role = TITLE_ROLE[title];
        // A user who becomes a teacher needs a teacher record, so classes and marks work.
        if (role === "teacher" && !u.teacherId) {
          const teacher: Teacher = { id: newId("t"), name: u.name, email: u.email, phone: "", subjectIds: [], classIds: [] };
          added.push(teacher);
          return { ...u, role, title, teacherId: teacher.id };
        }
        return { ...u, role, title };
      });
      return {
        ...current,
        users,
        teachers: [
          ...current.teachers.map((t) => {
            const next = teacherClass[t.id];
            if (next === undefined) return t;
            return { ...t, classIds: next ? [next, ...t.classIds.filter((id) => id !== next)] : [] };
          }),
          ...added,
        ],
      };
    });
    setNote(`Saved ${pendingCount} change${pendingCount === 1 ? "" : "s"}.`);
    setDraftRoles({});
    setDraftClasses({});
  }

  function openCombine(user: User) {
    const teacher = teacherOf(user);
    setCombineFor(user);
    setCombineIds(teacher?.classIds ?? []);
  }

  function saveCombine() {
    if (!combineFor?.teacherId) return;
    const ids = combineIds.length ? combineIds : [];
    update((current) => ({
      ...current,
      teachers: current.teachers.map((t) => (t.id === combineFor.teacherId ? { ...t, classIds: ids } : t)),
    }));
    setNote(combineFor.name + " now teaches " + ids.length + (ids.length === 1 ? " class." : " combined classes."));
    setCombineFor(null);
  }

  function resetPassword(user: User) {
    const password = tempPassword();
    update((current) => ({ ...current, users: current.users.map((u) => (u.id === user.id ? { ...u, password } : u)) }));
    setNote(`New password for ${user.email}: ${password}. Give it to the staff member.`);
  }

  function removeUser(user: User) {
    update((current) => ({ ...current, users: current.users.filter((u) => u.id !== user.id) }));
    setPicked((list) => list.filter((id) => id !== user.id));
    setNote(`${user.name} was removed.`);
    setRemoveTarget(null);
  }

  function openAdd() {
    setEditing(null);
    setForm({ name: "", email: "", title: "Subject Teacher", classId: db.classes[0]?.id ?? "", password: "" });
    setFormError("");
    setAddOpen(true);
  }

  function openEdit(user: User) {
    setEditing(user);
    setForm({ name: user.name, email: user.email, title: titleOf(user), classId: classOf(user)?.id ?? db.classes[0]?.id ?? "", password: "" });
    setFormError("");
    setAddOpen(true);
  }

  function saveStaff() {
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    if (!name) return setFormError("Enter the full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFormError("Enter a valid, working email address, for example a Gmail address.");
    const taken = db.users.find((u) => u.email.toLowerCase() === email && u.id !== editing?.id);
    if (taken) return setFormError("Another user has this email address.");
    const passwordInput = form.password.trim();
    if (passwordInput && passwordInput.length < 6) return setFormError("Use at least 6 characters for the password.");

    const role = TITLE_ROLE[form.title];
    if (editing) {
      // A teacher on the Teachers page may have no login yet. Link this user to that record instead of making a new one.
      const other = db.teachers.find((t) => t.email.toLowerCase() === email && t.id !== editing.teacherId);
      const otherHasLogin = !!other && db.users.some((u) => u.id !== editing.id && u.teacherId === other.id);
      if (other && (otherHasLogin || editing.teacherId || role !== "teacher")) {
        return setFormError("A teacher record already uses this email address.");
      }
      const linked = other;
      const fresh: Teacher | undefined =
        !editing.teacherId && role === "teacher" && !linked
          ? { id: newId("t"), name, email, phone: "", subjectIds: [], classIds: form.classId ? [form.classId] : [] }
          : undefined;
      update((current) => ({
        ...current,
        users: current.users.map((u) =>
          u.id === editing.id
            ? { ...u, name, email, role, title: form.title, teacherId: u.teacherId ?? linked?.id ?? fresh?.id, password: passwordInput || u.password }
            : u
        ),
        teachers: [
          ...current.teachers.map((t) => {
            // Keep the teacher record in step with the login name and email.
            const linkedId = editing.teacherId ?? linked?.id;
            const updated = t.id === linkedId ? { ...t, name, email } : t;
            if (updated.id === editing.teacherId && form.classId) {
              return { ...updated, classIds: [form.classId, ...updated.classIds.filter((id) => id !== form.classId)] };
            }
            if (linked && updated.id === linked.id && form.classId && updated.classIds.length === 0) {
              return { ...updated, classIds: [form.classId] };
            }
            return updated;
          }),
          ...(fresh ? [fresh] : []),
        ],
      }));
      setNote(`${name} was updated.${passwordInput ? ` New password for ${email}: ${passwordInput}. Give it to the staff member.` : ""}`);
    } else {
      // A teacher added on the Teachers page may have no login yet. Link the login to that record.
      const unlinkedTeacher =
        role === "teacher"
          ? db.teachers.find(
              (t) => t.email.toLowerCase() === email && !db.users.some((u) => u.teacherId === t.id)
            )
          : undefined;
      const sameEmailTeacher = db.teachers.find((t) => t.email.toLowerCase() === email);
      if (sameEmailTeacher && !unlinkedTeacher) return setFormError("A teacher record already uses this email address.");
      const userId = newId("u");
      const teacherId = unlinkedTeacher ? unlinkedTeacher.id : role === "teacher" ? newId("t") : undefined;
      const password = passwordInput || tempPassword();
      update((current) => ({
        ...current,
        users: [
          ...current.users,
          { id: userId, name, email, password, role, title: form.title, teacherId },
        ],
        teachers: unlinkedTeacher
          ? current.teachers.map((t) =>
              t.id === unlinkedTeacher.id && form.classId && t.classIds.length === 0
                ? { ...t, classIds: [form.classId] }
                : t
            )
          : teacherId
            ? [...current.teachers, { id: teacherId, name, email, phone: "", subjectIds: [], classIds: form.classId ? [form.classId] : [] }]
            : current.teachers,
      }));
      setNote(`${name} was added. Login: ${email} — password: ${password}. Give it to the staff member.`);
    }
    setAddOpen(false);
  }

  function downloadStaffTemplate() {
    downloadCSV(
      "staff-upload-template.csv",
      ["Email", "Full name", "Role"],
      [["new.staff@school.edu", "Full Name", "Subject Teacher"]]
    );
  }

  function saveBulk() {
    const rawLines = bulkText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    // Skip the column heading line from the template (Email, Full name, Role) without counting it as skipped.
    const lines = rawLines.filter((line) => {
      const lower = line.toLowerCase();
      return !(lower.includes("email") && lower.includes("name") && lower.includes("role") && !line.includes("@"));
    });
    let added = 0;
    let skipped = 0;
    const created: string[] = [];
    update((current) => {
      const users = [...current.users];
      const teachers = [...current.teachers];
      for (const line of lines) {
        const parts = line.split(/[,;\t]/).map((part) => part.trim());
        const email = parts.find((part) => part.includes("@"))?.toLowerCase();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || users.some((u) => u.email.toLowerCase() === email)) {
          skipped += 1;
          continue;
        }
        const rest = parts.filter((part) => part !== email && part && !part.includes("@"));
        const roleText = rest.find((part) => /admin|head|teacher|master|mistress/i.test(part)) ?? "";
        const exact = STAFF_TITLES.find((t) => t.toLowerCase() === roleText.toLowerCase());
        const title: StaffTitle =
          exact ??
          (/admin/i.test(roleText)
            ? "School Administrator"
            : /head/i.test(roleText)
              ? "Head Teacher"
              : /kg/i.test(roleText)
                ? /subject/i.test(roleText)
                  ? "KG Subject Teacher"
                  : "KG Class Teacher"
                : /primary/i.test(roleText)
                  ? /subject/i.test(roleText)
                    ? "Primary Subject Teacher"
                    : "Primary Class Teacher"
                  : /jhs|basic/i.test(roleText)
                    ? /subject/i.test(roleText)
                      ? "Basic Subject Teacher"
                      : "Basic Class Master"
                    : /class|master|mistress/i.test(roleText)
                      ? "Class Teacher"
                      : "Subject Teacher");
        const name = rest.find((part) => part !== roleText) ?? email.split("@")[0];
        const role = TITLE_ROLE[title];
        const teacherId = role === "teacher" ? newId("t") : undefined;
        if (teacherId) teachers.push({ id: teacherId, name, email, phone: "", subjectIds: [], classIds: [] });
        const password = tempPassword();
        created.push(`${email} — ${password}`);
        users.push({ id: newId("u"), name, email, password, role, title, teacherId });
        added += 1;
      }
      return { ...current, users, teachers };
    });
    setBulkOpen(false);
    setBulkText("");
    setNote(
      `Bulk upload done: ${added} added, ${skipped} skipped.` +
        (created.length ? ` Passwords — give each one to the staff member: ${created.join("; ")}.` : "")
    );
  }

  function exportRows(): (string | number)[][] {
    const list = picked.length ? rows.filter((u) => picked.includes(u.id)) : rows;
    return list.map((u) => [u.email, u.name, titleOf(u), classOf(u)?.name ?? "", teacherOf(u)?.classIds.length ?? 0]);
  }

  function savePrimarySubject() {
    setPrimarySubject(primaryDraft);
    localStorage.setItem(PSS_KEY, primaryDraft ? "1" : "0");
    setNote(`Primary Subject Teaching is now ${primaryDraft ? "on" : "off"}.`);
  }

  const steps = [
    "Switch on Primary Subject Teaching.",
    'Add or edit the teacher and choose a role, for example Primary Subject Teacher.',
    "Go to Subject Assignments and give each teacher their subjects for each class.",
    "Keep one Class Teacher per class for attendance and report cards.",
  ];

  return (
    <>
      <PageHead title="System Administration" subtitle="Manage teachers and assign classes" />
      <div className="tabs">
        <button className={"tab" + (tab === "users" ? " active" : "")} onClick={() => setTab("users")}>User Management</button>
        <button className={"tab" + (tab === "alumni" ? " active" : "")} onClick={() => setTab("alumni")}>Alumni Reports</button>
      </div>

      {note ? (
        <div className="alert alert-info" onClick={() => setNote("")} role="button" style={{ cursor: "pointer" }}>
          {note} <span className="muted">(click to close)</span>
        </div>
      ) : null}

      {tab === "alumni" ? (
        <Card>
          <CardHead title="Alumni Reports" action={
            <button className="btn" onClick={() => downloadCSV("alumni.csv", ["Name", "Admission No", "Last class", "Guardian", "Phone"], alumni.map((s) => [s.name, s.admissionNo, db.classes.find((c) => c.id === s.classId)?.name ?? "", s.guardian, s.guardianPhone]))}>
              Export
            </button>
          } />
          {alumni.length === 0 ? (
            <Empty text="No alumni on record yet. A pupil who leaves the school is marked not active on the Student page." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th>Admission No</th><th>Last class</th><th>Guardian</th><th>Phone</th></tr></thead>
                <tbody>
                  {alumni.map((s) => (
                    <tr key={s.id}>
                      <td>{s.name}</td>
                      <td>{s.admissionNo}</td>
                      <td>{classNameById(db, s.classId)}</td>
                      <td>{s.guardian}</td>
                      <td>{s.guardianPhone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <>
          {!hideHelp ? (
            <div className="alert alert-info" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <div style={{ flex: 1 }}>
                <b>Multi-grade teacher?</b> Set the teacher's main class first, then click <b>Combined classes</b> under the class picker to add the other classes.
                <div>
                  <button className="link" style={{ marginTop: 4 }} onClick={() => setShowSteps((v) => !v)}>
                    {showSteps ? "Hide steps" : "Show steps"}
                  </button>
                </div>
                {showSteps ? (
                  <ol style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12.5 }}>
                    <li>Click <b>Combined classes</b> under the class picker.</li>
                    <li>Tick every class the teacher handles.</li>
                    <li>Press Save. The first class stays the main class.</li>
                  </ol>
                ) : null}
              </div>
              <button className="icon-btn" aria-label="Close" onClick={() => setHideHelp(true)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
          ) : null}

          <Card style={{ marginBottom: 16 }}>
            <div className="card-body">
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <b style={{ fontSize: 15 }}>Primary Subject Teaching</b>
                <Badge tone={primaryDraft ? "green" : "amber"}>{primaryDraft ? "On" : "Off"}</Badge>
                {primaryDraft !== primarySubject ? <Badge tone="amber">Not saved</Badge> : null}
                <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    className={"btn" + (primaryDraft ? " btn-gold" : "")}
                    onClick={() => setPrimaryDraft((on) => !on)}
                    aria-pressed={primaryDraft}
                  >
                    {primaryDraft ? "Switch off" : "Switch on"}
                  </button>
                  <button className="btn btn-primary" disabled={primaryDraft === primarySubject} onClick={savePrimarySubject}>
                    Save
                  </button>
                  {primaryDraft !== primarySubject ? (
                    <button className="btn" onClick={() => setPrimaryDraft(primarySubject)}>Cancel</button>
                  ) : null}
                </div>
              </div>
              <p className="muted" style={{ marginBottom: 6 }}>
                Does your school use different teachers for different subjects in a KG or Primary class? Switch this on yourself — no need to ask your District Admin.
              </p>
              <ol className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
                {steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </div>
          </Card>

          <Card>
            <CardHead
              title="User Management"
              action={<span className="muted">Assign roles and manage system users</span>}
            />
            <div className="card-body" style={{ paddingBottom: 8 }}>
              <div className="filter-row" style={{ alignItems: "flex-end" }}>
                <div className="field search" style={{ flex: 1, minWidth: 260 }}>
                  <label>Search</label>
                  <SearchIcon />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by email, name, or role…" />
                </div>
                <button className="btn" onClick={() => downloadCSV("system-users.csv", ["Email", "Full name", "Role", "Main class", "Classes"], exportRows())}>
                  Export ({picked.length || rows.length})
                </button>
                <button className="btn" onClick={openAdd}>Add Staff</button>
                <button className="btn" onClick={() => setBulkOpen(true)}>Bulk Upload</button>
              </div>
              {picked.length ? <p className="muted" style={{ margin: "4px 0 0" }}>{picked.length} selected.</p> : null}
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
                <button className="btn btn-primary" disabled={pendingCount === 0} onClick={savePeople}>
                  Save{pendingCount ? ` (${pendingCount})` : ""}
                </button>
                <button className="btn" disabled={pendingCount === 0} onClick={discardPeople}>
                  Discard
                </button>
                <span className="muted">A role or class change shows in yellow until you press Save.</span>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 34 }} />
                    <th>Email</th>
                    <th>Full Name</th>
                    <th>Role</th>
                    <th>Class Assignment</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((user) => {
                    const teacher = teacherOf(user);
                    const main = classOf(user);
                    return (
                      <tr key={user.id} style={rowChanged(user) ? { background: "#fffbe6" } : undefined}>
                        <td>
                          <input
                            type="checkbox"
                            checked={picked.includes(user.id)}
                            onChange={() => togglePicked(user.id)}
                            aria-label={`Select ${user.name}`}
                          />
                        </td>
                        <td>{user.email}</td>
                        <td>{user.name}</td>
                        <td>
                          <select value={draftRoles[user.id] ?? titleOf(user)} onChange={(e) => changeRole(user, e.target.value as StaffTitle)}>
                            {STAFF_TITLES.map((title) => (
                              <option key={title} value={title}>{title}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          {teacher ? (
                            <>
                              <select value={draftClasses[user.id] ?? main?.id ?? ""} onChange={(e) => changeMainClass(user, e.target.value)}>
                                <option value="">No class</option>
                                <ClassOptions classes={db.classes} />
                              </select>
                              <button className="link" style={{ display: "block", marginTop: 4, fontSize: 12 }} onClick={() => openCombine(user)}>
                                Combined{teacher.classIds.length > 1 ? ` (${teacher.classIds.length})` : ""}
                              </button>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className="icon-btn" aria-label={`Edit ${user.name}`} onClick={() => openEdit(user)}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
                            </button>
                            <button className="icon-btn" aria-label={`Reset password for ${user.name}`} title="New password" onClick={() => resetPassword(user)}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="8" cy="15" r="4" /><path d="m10.8 12.2 8-8M17 4l3 3M14 7l3 3" /></svg>
                            </button>
                            <button className="icon-btn" aria-label={`Remove ${user.name}`} onClick={() => setRemoveTarget(user)}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" /></svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length === 0 ? <Empty text="No user matches this search." /> : null}
          </Card>
        </>
      )}

      {addOpen ? (
        <Modal
          title={editing ? "Edit Staff" : "Add Staff"}
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setAddOpen(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveStaff}>{editing ? "Save changes" : "Add staff"}</button>
            </>
          }
        >
          {formError ? <div className="alert alert-error">{formError}</div> : null}
          <Field label="Full name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Celestina Annan-nunoo" /></Field>
          <Field label="Email" hint="Use a working email address, for example a Gmail address. This is the staff login name."><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@gmail.com" /></Field>
          <Field label="Role" hint="The role sets the access level and the title the staff member sees.">
            <select value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value as StaffTitle })}>
              {STAFF_TITLES.map((title) => (
                <option key={title} value={title}>{title}</option>
              ))}
            </select>
          </Field>
          {TITLE_ROLE[form.title] === "teacher" ? (
            <Field label="Main class" hint="You can add more classes later with Combined classes.">
              <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <option value="">No class</option>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
          ) : null}
          <Field label={editing ? "New password (optional)" : "Password (optional)"} hint={editing ? "Leave it blank to keep the current password. Use at least 6 characters." : "Leave it blank and the system makes a temporary password. Use at least 6 characters."}>
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" placeholder={editing ? "Keep current password" : "Set a password for the staff member"} />
          </Field>
          <p className="muted" style={{ marginBottom: 0 }}>After you save, the login email and password show in the message at the top. Give them to the staff member. They can change them in My Profile &amp; Security after sign in.</p>
        </Modal>
      ) : null}

      {bulkOpen ? (
        <Modal
          title="Bulk Upload Staff"
          onClose={() => setBulkOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setBulkOpen(false)}>Cancel</button>
              <button className="btn" onClick={downloadStaffTemplate}>
                Download Template
              </button>
              <button className="btn btn-primary" onClick={saveBulk}>Upload</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>Put one member of staff on each line: email, full name, role.</p>
          <p className="muted" style={{ marginTop: 0 }}>Press Download Template for a CSV file with the columns Email, Full name and Role. It has a header line and one example line. Change the example or remove it before upload. The header line is skipped.</p>
          <Field label="Staff list" hint="Role is one of the staff titles, for example Basic Class Master, Head Teacher or School Administrator. A line without a role becomes a Subject Teacher.">
            <textarea
              rows={8}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={"celestina@school.edu, Celestina Annan-nunoo, Basic Class Master\nhead@school.edu, Kofi Boateng, Head Teacher"}
            />
          </Field>
        </Modal>
      ) : null}

      {removeTarget ? (
        <Modal
          title={`Remove ${removeTarget.name}?`}
          onClose={() => setRemoveTarget(null)}
          footer={
            <>
              <button className="btn" onClick={() => setRemoveTarget(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={() => removeUser(removeTarget)}>Remove account</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            The sign-in account for {removeTarget.email} stops working. The teacher record and class history stay.
          </p>
        </Modal>
      ) : null}

      {combineFor ? (
        <Modal
          title={`Combined classes · ${combineFor.name}`}
          onClose={() => setCombineFor(null)}
          footer={
            <>
              <button className="btn" onClick={() => setCombineFor(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveCombine}>Save</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>Tick every class this teacher handles. The first class on the list is the main class.</p>
          <div style={{ display: "grid", gap: 6, maxHeight: 320, overflowY: "auto" }}>
            {sortClasses(db.classes).map((c) => (
              <label key={c.id} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={combineIds.includes(c.id)}
                  onChange={() =>
                    setCombineIds((ids) => (ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id]))
                  }
                />
                {displayClass(db, c)}
              </label>
            ))}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
