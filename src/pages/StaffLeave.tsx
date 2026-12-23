import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { newId, todayISO } from "../lib/store";
import type { LeaveRequest } from "../lib/types";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat } from "../components/ui";

export default function StaffLeave() {
  const { db, user, update } = useStore();
  const isTeacher = user?.role === "teacher";
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ start: todayISO(), end: todayISO(), reason: "" });
  const [error, setError] = useState("");

  // A teacher account without a linked teacher record sees no leave records.
  const mine = isTeacher ? (user?.teacherId ? db.leave.filter((l) => l.teacherId === user.teacherId) : []) : db.leave;
  // A teacher sees only their own numbers. The office sees the whole school.
  const pending = mine.filter((l) => l.status === "Pending").length;

  function request() {
    if (!user?.teacherId) {
      setError("Only a teacher account can request leave.");
      return;
    }
    if (!form.start || !form.end) {
      setError("Give the first day and the last day.");
      return;
    }
    if (form.end < form.start) {
      setError("The last day must be on or after the first day.");
      return;
    }
    if (!form.reason.trim()) {
      setError("Say why you need the leave.");
      return;
    }
    const entry: LeaveRequest = {
      id: newId("lv"),
      teacherId: user.teacherId,
      start: form.start,
      end: form.end,
      reason: form.reason.trim(),
      status: "Pending",
    };
    update((current) => ({ ...current, leave: [entry, ...current.leave] }));
    setForm({ start: todayISO(), end: todayISO(), reason: "" });
    setOpen(false);
    setError("");
  }

  function decide(id: string, status: "Approved" | "Rejected") {
    update((current) => ({
      ...current,
      leave: current.leave.map((l) => (l.id === id ? { ...l, status, decidedBy: user!.name } : l)),
    }));
  }

  return (
    <>
      <PageHead
        title="Staff Leave"
        subtitle={isTeacher ? "Your leave requests." : "Approve or reject leave requests from staff."}
        actions={isTeacher ? <button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Request leave</button> : undefined}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Requests" value={mine.length} />
        <Stat label="Pending" value={pending} foot={<span className={pending ? "trend-down" : ""}>{pending ? "Waiting for a decision" : "All decided"}</span>} />
        <Stat label="Approved" value={mine.filter((l) => l.status === "Approved").length} />
        <Stat label="Rejected" value={mine.filter((l) => l.status === "Rejected").length} />
      </div>

      <Card>
        <CardHead title="Leave register" />
        {mine.length === 0 ? (
          <Empty text={isTeacher ? "No leave requests yet. Click Request leave to ask for leave." : "No leave requests yet."} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr>{!isTeacher ? <th>Teacher</th> : null}<th>From</th><th>To</th><th>Reason</th><th>Status</th><th /></tr></thead>
              <tbody>
                {mine.map((l) => (
                  <tr key={l.id}>
                    {!isTeacher ? <td>{db.teachers.find((t) => t.id === l.teacherId)?.name ?? "—"}</td> : null}
                    <td>{new Date(l.start).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td>{new Date(l.end).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td>{l.reason}</td>
                    <td>
                      <Badge tone={l.status === "Approved" ? "green" : l.status === "Rejected" ? "red" : "amber"}>{l.status}</Badge>
                      {l.decidedBy ? <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11 }}>{l.decidedBy}</small> : null}
                    </td>
                    <td className="num">
                      {!isTeacher && l.status === "Pending" ? (
                        <span style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                          <button className="btn btn-sm" onClick={() => decide(l.id, "Approved")}>Approve</button>
                          <button className="btn btn-sm btn-danger" onClick={() => decide(l.id, "Rejected")}>Reject</button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Request leave" onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={request}>Send request</button></>}>
          {error ? <div className="alert alert-error">{error}</div> : null}
          <div className="form-row">
            <Field label="First day"><input type="date" value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value })} /></Field>
            <Field label="Last day"><input type="date" value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></Field>
          </div>
          <Field label="Reason"><textarea rows={4} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}
