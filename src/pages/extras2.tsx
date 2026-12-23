import { useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, money, newId, studentsInClass, todayISO } from "../lib/store";
import type { Club, ClubMember, DutyEntry, GuardianMeeting, Scholarship } from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat, ClassOptions } from "../components/ui";

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/* ---------------- Scholarships ---------------- */

export function Scholarships() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [form, setForm] = useState({ studentId: "", name: "", sponsor: "", amount: "", note: "" });
  const [error, setError] = useState("");

  const pupils = classId ? studentsInClass(db, classId) : [];
  const total = db.scholarships.reduce((sum, s) => sum + s.amount, 0);
  const sponsors = new Set(db.scholarships.map((s) => s.sponsor)).size;
  const rows = useMemo(() => [...db.scholarships].sort((a, b) => a.name.localeCompare(b.name)), [db.scholarships]);

  function add() {
    const studentId = form.studentId || pupils[0]?.id;
    const amount = Number(form.amount);
    if (!studentId || !form.name.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError("Choose a pupil and give a name and an amount.");
      return;
    }
    const pupil = db.students.find((x) => x.id === studentId);
    const fee = db.classes.find((c) => c.id === pupil?.classId)?.fee ?? 0;
    const existing = db.scholarships
      .filter((s) => s.studentId === studentId && s.term === db.school.term)
      .reduce((sum, s) => sum + s.amount, 0);
    if (fee > 0 && existing + amount > fee) {
      setError("Awards for this pupil in this term cannot be more than the term fee.");
      return;
    }
    const entry: Scholarship = {
      id: newId("sc"),
      studentId,
      name: form.name.trim(),
      sponsor: form.sponsor.trim() || "School",
      amount,
      term: db.school.term,
      note: form.note.trim(),
    };
    update((current) => ({ ...current, scholarships: [entry, ...current.scholarships] }));
    setForm({ studentId: "", name: "", sponsor: "", amount: "", note: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, scholarships: current.scholarships.filter((s) => s.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Scholarships & Bursaries"
        subtitle="Awards that reduce what a guardian must pay."
        actions={<button className="btn btn-primary" onClick={() => { setForm({ ...form, studentId: pupils[0]?.id ?? "" }); setError(""); setOpen(true); }}>Add award</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Awards" value={db.scholarships.length} />
        <Stat label="Total value" value={money(total)} />
        <Stat label="Pupils supported" value={new Set(db.scholarships.map((s) => s.studentId)).size} />
        <Stat label="Sponsors" value={sponsors} />
      </div>

      <Card>
        <CardHead title="Award register" action={<span className="muted">Term {db.school.term}</span>} />
        {rows.length === 0 ? <Empty text="No awards yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pupil</th><th>Class</th><th>Award</th><th>Sponsor</th><th className="num">Value</th><th>Note</th><th /></tr></thead>
              <tbody>
                {rows.map((s) => {
                  const pupil = db.students.find((x) => x.id === s.studentId);
                  return (
                    <tr key={s.id}>
                      <td>{pupil?.name ?? "—"}</td>
                      <td>{classNameById(db, pupil?.classId)}</td>
                      <td>{s.name}</td>
                      <td>{s.sponsor}</td>
                      <td className="num">{money(s.amount)}</td>
                      <td>{s.note || "—"}</td>
                      <td className="num"><button className="btn btn-sm" onClick={() => remove(s.id)}>Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add award" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <div className="form-row">
            <Field label="Class">
              <select value={classId} onChange={(e) => { const list = studentsInClass(db, e.target.value); setClassId(e.target.value); setForm({ ...form, studentId: list[0]?.id ?? "" }); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Pupil">
              <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Award name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Reading prize" /></Field>
          <div className="form-row">
            <Field label="Sponsor"><input value={form.sponsor} onChange={(e) => setForm({ ...form, sponsor: e.target.value })} placeholder="PTA" /></Field>
            <Field label="Value (GH₵)"><input type="number" min={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          </div>
          <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Clubs ---------------- */

export function Clubs() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [form, setForm] = useState({ name: "", patron: "", day: "Monday", venue: "" });
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [pick, setPick] = useState({ studentId: "", clubId: db.clubs[0]?.id ?? "", role: "Member" });
  const [error, setError] = useState("");

  const pupils = classId ? studentsInClass(db, classId) : [];

  function addClub() {
    if (!form.name.trim()) {
      setError("Give the club a name.");
      return;
    }
    const entry: Club = { id: newId("cl"), name: form.name.trim(), patron: form.patron.trim() || "—", day: form.day, venue: form.venue.trim() || "—" };
    update((current) => ({ ...current, clubs: [...current.clubs, entry] }));
    setForm({ name: "", patron: "", day: "Monday", venue: "" });
    setOpen(false);
    setError("");
  }

  function join() {
    const studentId = pick.studentId || pupils[0]?.id;
    if (!studentId || !pick.clubId) {
      setError("Choose a pupil and a club.");
      return;
    }
    const entry: ClubMember = { clubId: pick.clubId, studentId, role: pick.role };
    update((current) => ({
      ...current,
      clubMembers: [...current.clubMembers.filter((m) => !(m.studentId === studentId && m.clubId === pick.clubId)), entry],
    }));
    setJoinOpen(false);
    setError("");
  }

  function leave(clubId: string, studentId: string) {
    update((current) => ({ ...current, clubMembers: current.clubMembers.filter((m) => !(m.clubId === clubId && m.studentId === studentId)) }));
  }

  const [selected, setSelected] = useState(db.clubs[0]?.id ?? "");
  const members = db.clubMembers.filter((m) => m.clubId === selected);

  return (
    <>
      <PageHead
        title="Clubs & Societies"
        subtitle="School clubs, the patron and the pupils in each club."
        actions={<><button className="btn" onClick={() => { setError(""); setOpen(true); }}>Add club</button><button className="btn btn-primary" onClick={() => { setPick({ ...pick, studentId: pupils[0]?.id ?? "" }); setError(""); setJoinOpen(true); }}>Add member</button></>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Clubs" value={db.clubs.length} />
        <Stat label="Members" value={db.clubMembers.length} />
        <Stat label="Largest club" value={largestClub(db.clubs, db.clubMembers)} />
        <Stat label="Pupils in a club" value={new Set(db.clubMembers.map((m) => m.studentId)).size} />
      </div>

      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Clubs" />
          <div className="table-wrap">
            <table>
              <thead><tr><th>Club</th><th>Patron</th><th>Day</th><th className="num">Members</th></tr></thead>
              <tbody>
                {db.clubs.map((c) => (
                  <tr key={c.id} style={{ cursor: "pointer" }} onClick={() => setSelected(c.id)}>
                    <td>{c.id === selected ? <strong>{c.name}</strong> : c.name}</td>
                    <td>{c.patron}</td><td>{c.day}</td>
                    <td className="num">{db.clubMembers.filter((m) => m.clubId === c.id).length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHead title={db.clubs.find((c) => c.id === selected)?.name ?? "Members"} action={<span className="muted">{members.length} members</span>} />
          {members.length === 0 ? <Empty text="No members in this club." /> : (
            <div className="table-wrap" style={{ maxHeight: 300, overflowY: "auto" }}>
              <table>
                <thead><tr><th>Pupil</th><th>Class</th><th>Role</th><th /></tr></thead>
                <tbody>
                  {members.map((m) => {
                    const pupil = db.students.find((s) => s.id === m.studentId);
                    return (
                      <tr key={m.clubId + m.studentId}>
                        <td>{pupil?.name}</td>
                        <td>{classNameById(db, pupil?.classId)}</td>
                        <td>{m.role === "Member" ? "—" : <Badge tone="gold">{m.role}</Badge>}</td>
                        <td className="num"><button className="btn btn-sm" onClick={() => leave(m.clubId, m.studentId)}>Remove</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHead title="Meeting times" />
        <div className="card-body">
          {db.clubs.map((c) => (
            <div key={c.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <span>{c.name}</span>
              <span className="muted">{c.day} · {c.venue}</span>
            </div>
          ))}
          {db.clubs.length === 0 ? <p className="muted">No clubs yet.</p> : null}
        </div>
      </Card>

      {open ? (
        <Modal title="Add club" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={addClub}>Add</button></>}>
          <Field label="Club name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <div className="form-row">
            <Field label="Patron"><input value={form.patron} onChange={(e) => setForm({ ...form, patron: e.target.value })} /></Field>
            <Field label="Meeting day">
              <select value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })}>
                {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((d) => <option key={d}>{d}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Venue"><input value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} /></Field>
        </Modal>
      ) : null}

      {joinOpen ? (
        <Modal title="Add member" error={error} onClose={() => { setJoinOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setJoinOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={join}>Add</button></>}>
          <div className="form-row">
            <Field label="Class">
              <select value={classId} onChange={(e) => { const list = studentsInClass(db, e.target.value); setClassId(e.target.value); setPick({ ...pick, studentId: list[0]?.id ?? "" }); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Pupil">
              <select value={pick.studentId} onChange={(e) => setPick({ ...pick, studentId: e.target.value })}>
                {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Club">
              <select value={pick.clubId} onChange={(e) => setPick({ ...pick, clubId: e.target.value })}>
                {db.clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Role">
              <select value={pick.role} onChange={(e) => setPick({ ...pick, role: e.target.value })}>
                {["Member", "Secretary", "Leader"].map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

function largestClub(clubs: Club[], members: ClubMember[]): string {
  const scored = clubs.map((c) => ({ name: c.name, n: members.filter((m) => m.clubId === c.id).length }));
  scored.sort((a, b) => b.n - a.n);
  return scored[0]?.name ?? "—";
}

/* ---------------- Duty Roster ---------------- */

export function DutyRoster() {
  const { db, user, update } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ date: todayISO(), teacherId: db.teachers[0]?.id ?? "", duty: "Morning assembly", note: "" });
  const [error, setError] = useState("");

  const today = todayISO();
  const coming = [...db.duty].filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = [...db.duty].filter((d) => d.date < today).sort((a, b) => b.date.localeCompare(a.date));
  const mine = user?.teacherId
    ? db.duty.filter((d) => d.teacherId === user.teacherId && d.date >= today).sort((a, b) => a.date.localeCompare(b.date))
    : [];

  function add() {
    if (!form.teacherId || !form.date) {
      setError("Choose a teacher and a date.");
      return;
    }
    const entry: DutyEntry = { id: newId("dt"), date: form.date, teacherId: form.teacherId, duty: form.duty, note: form.note.trim() };
    update((current) => ({ ...current, duty: [...current.duty, entry] }));
    setForm({ ...form, note: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, duty: current.duty.filter((d) => d.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Duty Roster"
        subtitle="Who is on duty on each school day."
        actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add duty</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Duties set" value={db.duty.length} />
        <Stat label="Coming up" value={coming.length} />
        <Stat label="Your duties" value={mine.length} foot={<span>{mine[0] ? `Next: ${shortDate(mine[0].date)}` : "None yet"}</span>} />
        <Stat label="Teachers on duty" value={new Set(db.duty.map((d) => d.teacherId)).size} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Coming up" />
        {coming.length === 0 ? <Empty text="No duties coming up." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Teacher</th><th>Duty</th><th>Note</th><th /></tr></thead>
              <tbody>
                {coming.map((d) => (
                  <tr key={d.id}>
                    <td>{longDate(d.date)}</td>
                    <td>{db.teachers.find((t) => t.id === d.teacherId)?.name ?? "—"}</td>
                    <td>{d.duty}</td>
                    <td>{d.note || "—"}</td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(d.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Past duties" />
        {past.length === 0 ? <Empty text="No past duties." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Teacher</th><th>Duty</th><th>Note</th><th /></tr></thead>
              <tbody>
                {past.map((d) => (
                  <tr key={d.id}>
                    <td>{longDate(d.date)}</td>
                    <td>{db.teachers.find((t) => t.id === d.teacherId)?.name ?? "—"}</td>
                    <td>{d.duty}</td>
                    <td>{d.note || "—"}</td>
                    <td className="num"><button className="btn btn-sm" onClick={() => remove(d.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add duty" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <div className="form-row">
            <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
            <Field label="Duty">
              <select value={form.duty} onChange={(e) => setForm({ ...form, duty: e.target.value })}>
                {["Morning assembly", "Break supervision", "Closing duty", "Compound cleaning", "Sick bay"].map((d) => <option key={d}>{d}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Teacher">
            <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
              {db.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Report by 07:00." /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Guardian Meetings ---------------- */

export function GuardianMeetings() {
  const { db, user, update } = useStore();
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [form, setForm] = useState({ studentId: "", reason: "", note: "", followUp: "" });
  const [error, setError] = useState("");

  const pupils = classId ? studentsInClass(db, classId) : [];
  const rows = useMemo(() => [...db.meetings].sort((a, b) => b.date.localeCompare(a.date)), [db.meetings]);
  const followUps = db.meetings.filter((m) => m.followUp >= todayISO()).length;

  function add() {
    const studentId = form.studentId || pupils[0]?.id;
    if (!studentId || !form.reason.trim()) {
      setError("Choose a pupil and say why you met.");
      return;
    }
    const entry: GuardianMeeting = {
      id: newId("gm"),
      studentId,
      date: todayISO(),
      staff: user?.name ?? "Office",
      reason: form.reason.trim(),
      note: form.note.trim(),
      followUp: form.followUp || "",
    };
    update((current) => ({ ...current, meetings: [entry, ...current.meetings] }));
    setForm({ studentId: "", reason: "", note: "", followUp: "" });
    setOpen(false);
    setError("");
  }

  function remove(id: string) {
    update((current) => ({ ...current, meetings: current.meetings.filter((m) => m.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Guardian Meetings"
        subtitle="A record of meetings with a guardian about a pupil."
        actions={<button className="btn btn-primary" onClick={() => { setForm({ ...form, studentId: pupils[0]?.id ?? "" }); setError(""); setOpen(true); }}>Log meeting</button>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Meetings" value={db.meetings.length} />
        <Stat label="Pupils discussed" value={new Set(db.meetings.map((m) => m.studentId)).size} />
        <Stat label="Follow-ups open" value={followUps} foot={<span className={followUps ? "trend-down" : ""}>{followUps ? "Call the guardians" : "All done"}</span>} />
        <Stat label="Staff involved" value={new Set(db.meetings.map((m) => m.staff)).size} />
      </div>

      <Card>
        <CardHead title="Meeting log" />
        {rows.length === 0 ? <Empty text="No meetings yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Pupil</th><th>Guardian</th><th>Reason</th><th>Staff</th><th>Follow-up</th><th /></tr></thead>
              <tbody>
                {rows.map((m) => {
                  const pupil = db.students.find((s) => s.id === m.studentId);
                  return (
                    <tr key={m.id}>
                      <td>{shortDate(m.date)}</td>
                      <td>{pupil?.name ?? "—"}</td>
                      <td>{pupil?.guardian ?? "—"}<small style={{ display: "block", color: "var(--ink-soft)" }}>{pupil?.guardianPhone}</small></td>
                      <td>
                        {m.reason}
                        {m.note ? <small style={{ display: "block", color: "var(--ink-soft)" }}>{m.note}</small> : null}
                      </td>
                      <td>{m.staff}</td>
                      <td>{m.followUp ? <Badge tone={m.followUp < todayISO() ? "neutral" : "amber"}>{shortDate(m.followUp)}</Badge> : "—"}</td>
                      <td className="num"><button className="btn btn-sm" onClick={() => remove(m.id)}>Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Log meeting" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <div className="form-row">
            <Field label="Class">
              <select value={classId} onChange={(e) => { const list = studentsInClass(db, e.target.value); setClassId(e.target.value); setForm({ ...form, studentId: list[0]?.id ?? "" }); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Pupil">
              <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Reason for the meeting"><input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Low marks in Mathematics" /></Field>
          <Field label="What was agreed"><textarea rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          <Field label="Follow-up date" hint="Leave empty if no follow-up is needed."><input type="date" value={form.followUp} onChange={(e) => setForm({ ...form, followUp: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}
