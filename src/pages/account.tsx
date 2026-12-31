import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { applyAccessibility, newId, staffTitle, todayISO } from "../lib/store";
import type { Referral } from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat } from "../components/ui";

/* ---------------- Profile and security ---------------- */

export function ProfileSecurity() {
  const { db, user, update } = useStore();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [signature, setSignature] = useState(user?.signature ?? "");

  function saveName() {
    if (!user) return;
    const clean = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!clean) {
      setError("Enter a name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Enter a valid email address, for example your Gmail address.");
      return;
    }
    if (db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === cleanEmail)) {
      setError("Another user has this email address.");
      return;
    }
    update((currentDb) => ({
      ...currentDb,
      users: currentDb.users.map((u) => (u.id === user.id ? { ...u, name: clean, email: cleanEmail } : u)),
      // The teacher record uses the same name and email on the staff list and the report card.
      teachers: user.teacherId
        ? currentDb.teachers.map((t) => (t.id === user.teacherId ? { ...t, name: clean, email: cleanEmail } : t))
        : currentDb.teachers,
    }));
    setMessage("Profile saved. Use this email and password the next time you sign in.");
    setError("");
  }

  function onSignatureFile(file: File | null) {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError("Use a PNG, JPG or WebP image for the signature.");
      return;
    }
    if (file.size > 500 * 1024) {
      setError("The signature image must be smaller than 500 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setSignature(dataUrl);
      update((currentDb) => ({
        ...currentDb,
        users: currentDb.users.map((u) => (u.id === user!.id ? { ...u, signature: dataUrl } : u)),
        teachers: user!.teacherId
          ? currentDb.teachers.map((t) => (t.id === user!.teacherId ? { ...t, signature: dataUrl } : t))
          : currentDb.teachers,
      }));
      setMessage("Signature saved.");
      setError("");
    };
    reader.readAsDataURL(file);
  }

  function removeSignature() {
    setSignature("");
    update((currentDb) => ({
      ...currentDb,
      users: currentDb.users.map((u) => (u.id === user!.id ? { ...u, signature: undefined } : u)),
      teachers: user!.teacherId
        ? currentDb.teachers.map((t) => (t.id === user!.teacherId ? { ...t, signature: undefined } : t))
        : currentDb.teachers,
    }));
    setMessage("Signature removed.");
    setError("");
  }

  function changePassword() {
    if (!user) return;
    if (current !== user.password) {
      setError("The current password is not correct.");
      return;
    }
    if (next.length < 6) {
      setError("Use at least six characters.");
      return;
    }
    update((currentDb) => ({ ...currentDb, users: currentDb.users.map((u) => (u.id === user.id ? { ...u, password: next } : u)) }));
    setCurrent("");
    setNext("");
    setMessage("Password changed. Use it the next time you sign in.");
    setError("");
  }

  return (
    <>
      <PageHead title="My Profile & Security" subtitle="Change your name, email and password." />
      {message ? <div className="alert alert-info">{message}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      <div className="grid-2 grid">
        <Card>
          <CardHead title="Profile" />
          <div className="card-body">
            <Field label="Full name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Email" hint="Use a working email address, for example your Gmail address. It is the name you sign in with."><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Role"><input value={staffTitle(user)} readOnly /></Field>
            <div style={{ marginTop: 8 }}>
              <label style={{ display: "block", fontWeight: 600, marginBottom: 4 }}>Signature</label>
              {signature ? (
                <div style={{ marginBottom: 8 }}>
                  <img src={signature} alt="Signature" style={{ maxHeight: 60, border: "1px solid var(--line)", padding: 4, background: "#fff" }} />
                </div>
              ) : null}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => onSignatureFile(e.target.files?.[0] ?? null)} />
              {signature ? (
                <button type="button" className="btn btn-sm" style={{ marginTop: 6 }} onClick={removeSignature}>Remove signature</button>
              ) : null}
              <p className="muted" style={{ marginTop: 4, marginBottom: 0 }}>PNG, JPG or WebP, up to 500 KB. Used on printed report cards and sheets.</p>
            </div>
            <button className="btn btn-primary" onClick={saveName}>Save profile</button>
          </div>
        </Card>
        <Card>
          <CardHead title="Password" />
          <div className="card-body">
            <Field label="Current password"><input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
            <Field label="New password" hint="Six characters or more. Use letters, numbers and a symbol."><input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
            <button className="btn btn-primary" onClick={changePassword}>Change password</button>
            <p className="muted" style={{ marginBottom: 0 }}>You choose your own password. Keep it private. After you change it, sign in with your email and the new password.</p>
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------------- Accessibility ---------------- */

interface Prefs {
  largeText?: boolean;
  contrast?: boolean;
  motion?: boolean;
}

export function Accessibility() {
  const [prefs, setPrefs] = useState<Prefs>(() => {
    try {
      return JSON.parse(localStorage.getItem("sunrise.a11y.v1") ?? "{}") as Prefs;
    } catch {
      return {};
    }
  });

  function toggle(key: keyof Prefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    localStorage.setItem("sunrise.a11y.v1", JSON.stringify(next));
    applyAccessibility();
  }

  return (
    <>
      <PageHead title="Accessibility" subtitle="Make the pages easier to read." />
      <Card>
        <CardHead title="Display settings" />
        <div className="card-body">
          {([
            ["largeText", "Larger text", "Bigger letters for the whole app."],
            ["contrast", "Higher contrast", "Stronger lines and darker text."],
            ["motion", "Reduce motion", "Turn off smooth changes and animation."],
          ] as const).map(([key, label, hint]) => (
            <div key={key} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "12px 0", borderBottom: "1px solid var(--line)" }}>
              <div>
                <div style={{ fontWeight: 600 }}>{label}</div>
                <div className="muted">{hint}</div>
              </div>
              <button className={`btn${prefs[key] ? " btn-gold" : ""}`} onClick={() => toggle(key)}>{prefs[key] ? "On" : "Off"}</button>
            </div>
          ))}
          <p className="muted" style={{ marginBottom: 0 }}>Settings apply at once and stay on this device.</p>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Refer and earn ---------------- */

export function ReferEarn() {
  const { db, user, update } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", school: "" });
  const [error, setError] = useState("");
  const code = `SHACOMPUTEC-${(user?.name ?? "USER").split(" ")[0].toUpperCase()}`;
  const joined = db.referrals.filter((r) => r.status === "joined").length;

  function add() {
    if (!form.name.trim() || !form.phone.trim()) {
      setError("Enter the contact name and phone number.");
      return;
    }
    const referral: Referral = { id: newId("rf"), name: form.name.trim(), phone: form.phone.trim(), school: form.school.trim(), date: todayISO(), status: "pending" };
    update((current) => ({ ...current, referrals: [referral, ...current.referrals] }));
    setForm({ name: "", phone: "", school: "" });
    setOpen(false);
    setError("");
  }

  return (
    <>
      <PageHead title="Refer & Earn" subtitle="Tell another school about the system." actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add referral</button>} />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Your code" value={code} foot={<span>Share this code</span>} />
        <Stat label="Referrals" value={db.referrals.length} />
        <Stat label="Joined" value={joined} foot={<span className="trend-up">Schools on board</span>} />
        <Stat label="Reward due" value={`₵ ${(joined * 100).toLocaleString()}`} foot={<span>Sample rate: ₵100 per school</span>} />
      </div>
      <Card>
        <CardHead title="Your referrals" />
        {db.referrals.length === 0 ? <Empty text="No referrals yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>School</th><th>Contact</th><th>Phone</th><th>Date</th><th>Status</th></tr></thead>
              <tbody>
                {db.referrals.map((r) => (
                  <tr key={r.id}>
                    <td>{r.school || r.name}</td><td>{r.name}</td><td>{r.phone}</td>
                    <td>{new Date(r.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td><Badge tone={r.status === "joined" ? "green" : "amber"}>{r.status === "joined" ? "Joined" : "Pending"}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add referral" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <Field label="Contact name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="School"><input value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Support ---------------- */

export function Support() {
  const faqs = [
    { q: "How do I add a pupil?", a: "Open Student Management, choose the class and press Add student. Name, admission number and class are required." },
    { q: "Why is a score missing?", a: "Check the class, subject and term on Scores Management. A saved mark replaces the old one for that subject and term." },
    { q: "How do I change a class teacher?", a: "Open Admin Settings and pick another teacher in the class table." },
    { q: "Can I print a report card?", a: "Yes. Open Student Reports, choose the pupil and press Print card. The menu and buttons are hidden on paper." },
    { q: "Where is my data kept?", a: "On this computer in the browser, and in the online save when Hybrid cloud save is set up. Export a CSV before you clear browser data." },
  ];

  return (
    <>
      <PageHead title="My Support" subtitle="Help with the system and how to reach the school office." />
      <div className="grid-2 grid">
        <Card>
          <CardHead title="Common questions" />
          <div className="card-body">
            {faqs.map((f) => (
              <div key={f.q} style={{ marginBottom: 14 }}>
                <div style={{ fontWeight: 600 }}>{f.q}</div>
                <div className="muted">{f.a}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardHead title="Contact" />
          <div className="card-body">
            <dl className="kv">
              <dt>School office</dt><dd>030 254 8871</dd>
              <dt>Email</dt><dd>office@shacomputec.edu</dd>
              <dt>Hours</dt><dd>Monday to Friday, 7:30 am to 4:00 pm</dd>
              <dt>Tickets</dt><dd>Use My Support Tickets to send a problem to the administrator.</dd>
            </dl>
            <div className="divider" />
            <p className="muted" style={{ marginBottom: 0 }}>This is demo content. Replace the phone and email with your real school details.</p>
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------------- Tickets ---------------- */

export function Tickets() {
  const { db, user, update } = useStore();
  const office = user?.role !== "teacher";
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subject: "", message: "" });
  const [error, setError] = useState("");

  function add() {
    if (!form.subject.trim() || !form.message.trim()) {
      setError("Enter the subject and say what happened.");
      return;
    }
    update((current) => ({
      ...current,
      tickets: [{ id: newId("tk"), subject: form.subject.trim(), message: form.message.trim(), status: "open", createdAt: todayISO(), author: user!.name }, ...current.tickets],
    }));
    setForm({ subject: "", message: "" });
    setOpen(false);
    setError("");
  }

  function close(id: string) {
    if (!office) return;
    update((current) => ({ ...current, tickets: current.tickets.map((t) => (t.id === id ? { ...t, status: "closed" } : t)) }));
  }

  // Staff see their own tickets. The office sees every ticket.
  const shown = office ? db.tickets : db.tickets.filter((t) => t.author === user?.name);

  return (
    <>
      <PageHead
        title={office ? "Support Tickets" : "My Support Tickets"}
        subtitle={office ? "Tickets from staff. Close one when the problem is fixed." : "Send a problem and follow it up."}
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>New ticket</button>}
      />
      {office && db.tickets.length ? (
        <p className="muted" style={{ marginTop: -4 }}>
          {db.tickets.filter((t) => t.status === "open").length} open · {db.tickets.filter((t) => t.status === "closed").length} closed
        </p>
      ) : null}
      {shown.length === 0 ? <Card><Empty text="No tickets yet." /></Card> : (
        <div className="grid" style={{ gap: 12 }}>
          {shown.map((t) => (
            <Card key={t.id}>
              <div className="card-body" style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{t.subject}</div>
                  <div className="muted" style={{ marginBottom: 6 }}>{new Date(t.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · {t.author}</div>
                  <p style={{ margin: 0 }}>{t.message}</p>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
                  <Badge tone={t.status === "open" ? "amber" : "green"}>{t.status === "open" ? "Open" : "Closed"}</Badge>
                  {office && t.status === "open" ? <button className="btn btn-sm" onClick={() => close(t.id)}>Close</button> : null}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {open ? (
        <Modal title="New ticket" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Send</button></>}>
          <Field label="Subject"><input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} autoFocus /></Field>
          <Field label="What happened?"><textarea rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}
