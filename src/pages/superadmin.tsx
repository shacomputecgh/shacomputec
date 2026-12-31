import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { newId } from "../lib/store";
import {
  HIERARCHY,
  LEVEL_TITLE,
  areaOf,
  canControl,
  childrenOf,
  controlledRole,
  descendantsOf,
  isHierarchyRole,
} from "../lib/hierarchy";
import type { Role, User } from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat, plural } from "../components/ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function tempPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 8; i += 1) out += letters[Math.floor(Math.random() * letters.length)];
  return out;
}

/** The area name the manager must enter for the new account. */
function areaFieldLabel(role: Role): string {
  if (role === "regional") return "Region";
  if (role === "district") return "District";
  if (role === "circuit") return "Circuit";
  return "School";
}

function placeOfRole(user: User, role: Role): string {
  if (role === "regional") return user.region ?? "";
  if (role === "district") return user.district ?? "";
  if (role === "circuit") return user.circuit ?? "";
  return user.school ?? "";
}

export function SuperAdmin() {
  const { db, user, update } = useStore();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", place: "" });
  const [formError, setFormError] = useState("");
  const [editing, setEditing] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ name: "", email: "", place: "", extra: "", password: "" });
  const [editError, setEditError] = useState("");
  const [removeTarget, setRemoveTarget] = useState<User | null>(null);

  if (!user) return null;
  const isDeveloper = user.role === "developer";
  const targetRole = controlledRole(user.role);

  // Developer sees every super admin account. A manager sees the accounts directly below them.
  const children = isDeveloper ? db.users.filter((u) => isHierarchyRole(u.role) && u.role !== "regional") : childrenOf(db.users, user.id);
  // The developer may also create a Regional account, and can see regional accounts too.
  const regionalAccounts = isDeveloper ? db.users.filter((u) => u.role === "regional") : [];
  const managed = isDeveloper ? [...regionalAccounts, ...children] : children;
  const network = isDeveloper ? db.users.filter((u) => isHierarchyRole(u.role)) : descendantsOf(db.users, user.id);

  function openAdd() {
    const me: User = user as User;
    const place =
      targetRole === "regional" || targetRole === "district"
        ? ""
        : targetRole
          ? placeOfRole({ ...me, region: me.region ?? db.school.region, district: me.district ?? db.school.district, school: me.school ?? db.school.name }, targetRole)
          : "";
    setForm({ name: "", email: "", password: "", place });
    setFormError("");
    setAddOpen(true);
  }

  function addAccount() {
    if (!targetRole) {
      setFormError("This account does not control another level.");
      return;
    }
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const place = form.place.trim();
    if (!name) return setFormError("Enter the full name.");
    if (!EMAIL_RE.test(email)) return setFormError("Enter a valid, working email address, for example a Gmail address.");
    if (db.users.some((u) => u.email.toLowerCase() === email)) return setFormError("Another account has this email address.");
    if (!place) return setFormError(`Enter the ${areaFieldLabel(targetRole).toLowerCase()} name.`);
    const password = form.password.trim() || tempPassword();
    if (form.password.trim() && form.password.trim().length < 6) return setFormError("Use at least 6 characters for the password.");

    const me: User = user as User;
    const region = targetRole === "regional" ? place : me.region ?? db.school.region ?? "";
    const district = targetRole === "district" ? place : targetRole === "regional" ? "" : me.district ?? db.school.district ?? "";
    const circuit = targetRole === "circuit" ? place : ["regional", "district"].includes(targetRole) ? "" : me.circuit ?? "";
    const school = targetRole === "it" || targetRole === "head" ? place : "";
    const entry: User = {
      id: newId("u"),
      name,
      email,
      password,
      role: targetRole,
      region: region || undefined,
      district: district || undefined,
      circuit: circuit || undefined,
      school: school || undefined,
      supervisorId: isDeveloper ? undefined : me.id,
    };
    update((current) => ({ ...current, users: [...current.users, entry] }));
    setNote({
      ok: true,
      text: `${LEVEL_TITLE[targetRole]} account made for ${name} (${email}). Password: ${password}. Give it to them.`,
    });
    setAddOpen(false);
    setFormError("");
  }

  function openEdit(target: User) {
    setEditing(target);
    setEditForm({
      name: target.name,
      email: target.email,
      place: placeOfRole(target, target.role),
      extra: target.role === "district" ? target.region ?? "" : "",
      password: "",
    });
    setEditError("");
  }

  function saveEdit() {
    if (!editing || !canControl(user!, editing)) return;
    const name = editForm.name.trim();
    const email = editForm.email.trim().toLowerCase();
    const place = editForm.place.trim();
    const extra = editForm.extra.trim();
    const newPassword = editForm.password.trim();
    if (!name) return setEditError("Enter the full name.");
    if (!EMAIL_RE.test(email)) return setEditError("Enter a valid, working email address, for example a Gmail address.");
    if (newPassword && newPassword.length < 6) return setEditError("Use at least 6 characters for the password.");
    if (db.users.some((u) => u.id !== editing.id && u.email.toLowerCase() === email)) return setEditError("Another account has this email address.");
    if (!place) return setEditError(`Enter the ${areaFieldLabel(editing.role).toLowerCase()} name.`);
    if (editing.role === "district" && !extra) return setEditError("Enter the region name.");

    const role = editing.role;
    update((current) => {
      const below = new Set(descendantsOf(current.users, editing.id).map((u) => u.id));
      const users = current.users.map((u) => {
        if (u.id === editing.id) {
          return {
            ...u,
            name,
            email,
            password: newPassword || u.password,
            region: role === "regional" ? place : role === "district" ? extra : u.region,
            district: role === "district" ? place : role === "regional" ? undefined : u.district,
            circuit: role === "circuit" ? place : ["regional", "district"].includes(role) ? undefined : u.circuit,
            school: role === "it" || role === "head" ? place : undefined,
          };
        }
        if (!below.has(u.id)) return u;
        // The area of the manager flows down to every account under it.
        if (role === "regional") return { ...u, region: place };
        if (role === "district") return { ...u, region: extra, district: place };
        if (role === "circuit") return { ...u, circuit: place };
        return { ...u, school: place };
      });
      return { ...current, users };
    });
    setNote({ ok: true, text: `${name} was updated.${newPassword ? ` New password for ${email}: ${newPassword}. Give it to them.` : ""}` });
    setEditing(null);
    setEditError("");
  }

  function resetPassword(target: User) {
    if (!canControl(user!, target)) return;
    const password = tempPassword();
    update((current) => ({ ...current, users: current.users.map((u) => (u.id === target.id ? { ...u, password } : u)) }));
    setNote({ ok: true, text: `New password for ${target.email}: ${password}. Give it to them.` });
  }

  function removeAccount(target: User) {
    if (!canControl(user!, target)) return;
    const below = childrenOf(db.users, target.id);
    if (below.length) {
      setRemoveTarget(null);
      setNote({ ok: false, text: `Remove the ${plural(below.length, "account")} under ${target.name} first.` });
      return;
    }
    update((current) => ({ ...current, users: current.users.filter((u) => u.id !== target.id) }));
    setNote({ ok: true, text: `${target.name} was removed.` });
    setRemoveTarget(null);
  }

  const countOf = (role: Role) => db.users.filter((u) => u.role === role).length;
  const myPlace = areaOf(user);

  return (
    <>
      <PageHead
        title="Super Admin Control"
        subtitle="Regional controls District. District controls Circuit. Circuit controls School IT. School IT controls Head Teacher."
        actions={
          targetRole ? (
            <button className="btn btn-primary" onClick={openAdd}>
              Add {LEVEL_TITLE[targetRole]}
            </button>
          ) : undefined
        }
      />

      <div className="alert alert-info">
        <strong>You are {LEVEL_TITLE[user.role] ?? user.role}.</strong> {myPlace !== "—" ? `Area: ${myPlace}. ` : ""}
        {targetRole
          ? `You can create, edit, reset the password of and remove accounts at the ${LEVEL_TITLE[targetRole]} level.`
          : ""}
      </div>

      {note ? (
        <div className={`alert ${note.ok ? "alert-info" : "alert-error"}`} onClick={() => setNote(null)} role="button" style={{ cursor: "pointer" }}>
          {note.text} <span className="muted">(click to close)</span>
        </div>
      ) : null}

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        {HIERARCHY.map((role) => (
          <Stat
            key={role}
            label={LEVEL_TITLE[role]}
            value={countOf(role)}
            foot={<span>{user.role === role ? "You are here" : role === "head" ? "Bottom of the chain" : `Controls ${LEVEL_TITLE[HIERARCHY[HIERARCHY.indexOf(role) + 1]]}`}</span>}
          />
        ))}
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="How control works" />
        <div className="card-body">
          <p className="muted" style={{ marginTop: 0 }}>
            Each level controls only the level below it. A Regional account manages District accounts. A District
            account manages Circuit accounts. A Circuit account manages School IT accounts. A School IT account
            manages Head Teacher accounts. Higher levels can see every account below them.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            {HIERARCHY.map((role, index) => (
              <span key={role} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <Badge tone={user.role === role ? "gold" : index === 0 ? "navy" : "neutral"}>{LEVEL_TITLE[role]}</Badge>
                {index < HIERARCHY.length - 1 ? <span className="muted">→ controls →</span> : null}
              </span>
            ))}
          </div>
        </div>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title={isDeveloper ? "All super admin accounts" : `Accounts you control (${managed.length})`} />
        {managed.length === 0 ? (
          <Empty text={targetRole ? `No ${LEVEL_TITLE[targetRole]} account yet. Use the button at the top to add one.` : "Nothing to show."} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Level</th>
                  <th>Area</th>
                  <th>Controls</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {managed.map((account) => {
                  const below = childrenOf(db.users, account.id).length;
                  const editable = canControl(user, account);
                  return (
                    <tr key={account.id}>
                      <td>{account.name}</td>
                      <td>{account.email}</td>
                      <td>
                        <Badge tone={account.role === "head" ? "green" : "navy"}>{LEVEL_TITLE[account.role] ?? account.role}</Badge>
                      </td>
                      <td>{areaOf(account)}</td>
                      <td>{below ? plural(below, "account") : controlledRole(account.role) ? `Can add ${LEVEL_TITLE[controlledRole(account.role)!]}` : "—"}</td>
                      <td className="num">
                        {editable ? (
                          <span style={{ display: "flex", gap: 6, justifyContent: "flex-end", flexWrap: "wrap" }}>
                            <button className="btn btn-sm" onClick={() => openEdit(account)}>Edit</button>
                            <button className="btn btn-sm" onClick={() => resetPassword(account)}>Reset password</button>
                            <button className="btn btn-sm btn-danger" onClick={() => setRemoveTarget(account)}>Remove</button>
                          </span>
                        ) : (
                          <span className="muted">View only</span>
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

      <Card>
        <CardHead title="Accounts below you" action={<span className="muted">{plural(network.length, "account")}</span>} />
        {network.length === 0 ? (
          <Empty text="No account sits below you yet." />
        ) : (
          <div className="card-body">
            {HIERARCHY.map((role) => {
              const rows = network.filter((u) => u.role === role);
              if (!rows.length) return null;
              return (
                <div key={role} style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{LEVEL_TITLE[role]} ({rows.length})</div>
                  {rows.map((u) => (
                    <div key={u.id} className="muted" style={{ paddingLeft: 12, marginBottom: 2 }}>
                      {u.name} · {u.email} · {areaOf(u)}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {addOpen && targetRole ? (
        <Modal
          title={`Add ${LEVEL_TITLE[targetRole]}`}
          error={formError}
          onClose={() => { setAddOpen(false); setFormError(""); }}
          footer={
            <>
              <button className="btn" onClick={() => { setAddOpen(false); setFormError(""); }}>Cancel</button>
              <button className="btn btn-primary" onClick={addAccount}>Add account</button>
            </>
          }
        >
          <p className="muted" style={{ marginTop: 0 }}>
            This account reports to you.{" "}
            {controlledRole(targetRole)
              ? `It can control the ${LEVEL_TITLE[controlledRole(targetRole) as string]} level.`
              : "It sits at the bottom of the chain."}
          </p>
          <Field label="Full name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <Field label="Email" hint="Use a working email address, for example a Gmail address."><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@gmail.com" /></Field>
          <Field label={areaFieldLabel(targetRole)} hint={targetRole === "district" ? `Region: ${user.region ?? db.school.region ?? "—"}` : targetRole === "regional" ? "For example Greater Accra" : `Inherited: ${areaOf(user)}`}>
            <input value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} />
          </Field>
          <Field label="Password (optional)" hint="Leave it blank and the system makes a temporary password.">
            <input value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="off" />
          </Field>
        </Modal>
      ) : null}

      {editing ? (
        <Modal
          title={`Edit ${LEVEL_TITLE[editing.role] ?? editing.role}`}
          error={editError}
          onClose={() => { setEditing(null); setEditError(""); }}
          footer={
            <>
              <button className="btn" onClick={() => { setEditing(null); setEditError(""); }}>Cancel</button>
              <button className="btn btn-primary" onClick={saveEdit}>Save changes</button>
            </>
          }
        >
          <Field label="Full name"><input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></Field>
          <Field label="Email" hint="Use a working email address, for example a Gmail address."><input type="email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></Field>
          <Field label="New password (optional)" hint="Leave it blank to keep the current password. Use at least 6 characters.">
            <input type="password" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} autoComplete="new-password" placeholder="Keep current password" />
          </Field>
          {editing.role === "district" ? (
            <Field label="Region"><input value={editForm.extra} onChange={(e) => setEditForm({ ...editForm, extra: e.target.value })} /></Field>
          ) : null}
          <Field
            label={areaFieldLabel(editing.role)}
            hint={editing.role === "district" || editing.role === "regional" ? "The change also updates the accounts below this one." : "The change also updates the accounts below this one."}
          >
            <input value={editForm.place} onChange={(e) => setEditForm({ ...editForm, place: e.target.value })} />
          </Field>
        </Modal>
      ) : null}

      {removeTarget ? (
        <Modal
          title="Remove account"
          onClose={() => setRemoveTarget(null)}
          footer={
            <>
              <button className="btn" onClick={() => setRemoveTarget(null)}>Keep account</button>
              <button className="btn btn-danger" onClick={() => removeAccount(removeTarget)}>Remove account</button>
            </>
          }
        >
          <p style={{ marginTop: 0 }}>
            Remove <strong>{removeTarget.name}</strong> ({removeTarget.email})? That account can no longer sign in.
          </p>
        </Modal>
      ) : null}
    </>
  );
}
