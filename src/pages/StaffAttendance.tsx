import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { Badge, Card, CardHead, Field, PageHead } from "../components/ui";
import { newId, todayISO } from "../lib/store";
import { hasAdminAccess } from "../lib/types";
import {
  attendanceFor,
  findTeacherForUser,
  movementLine,
  staffLinkKey,
  openMovement,
  recordLeaving,
  recordMovementIn,
  recordMovementOut,
  recordReporting,
  timeNow,
} from "../lib/staffAttendance";
import {
  enrollFingerprint,
  getBiometricEnrollment,
  getBiometricSupport,
  removeBiometricEnrollment,
  verifyFingerprint,
} from "../lib/biometric";
import type { BiometricEnrollment, BiometricSupport } from "../lib/biometric";

type ClockAction = "report" | "out" | "in" | "leave";

export default function StaffAttendance() {
  const { db, update, user } = useStore();
  const teacher = findTeacherForUser(db, user);
  const date = todayISO();
  const row = teacher ? attendanceFor(db, teacher.id, date) : undefined;
  const open = openMovement(row);

  const [support, setSupport] = useState<BiometricSupport | null>(null);
  const [enrollment, setEnrollment] = useState<BiometricEnrollment | null>(() =>
    teacher ? getBiometricEnrollment(teacher.id) : null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [destination, setDestination] = useState("");
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [pickTeacher, setPickTeacher] = useState("");

  useEffect(() => {
    let alive = true;
    void getBiometricSupport().then((result) => {
      if (alive) setSupport(result);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setEnrollment(teacher ? getBiometricEnrollment(teacher.id) : null);
    setNote(null);
    setPassword("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teacher?.id]);

  function linkMyRecord(selectedId?: string) {
    if (!user || busy) return;
    setBusy("link");
    const email = user.email.trim().toLowerCase();
    const match = selectedId
      ? db.teachers.find((t) => t.id === selectedId)
      : db.teachers.find((t) => t.email.trim().toLowerCase() === email) ??
        db.teachers.find((t) => t.name.trim().toLowerCase() === user.name.trim().toLowerCase());
    const teacherId = match?.id ?? newId("t");
    update((current) => ({
      ...current,
      teachers: match
        ? current.teachers
        : [
            ...current.teachers,
            { id: teacherId, name: user.name, email: user.email, phone: "", subjectIds: [], classIds: [] },
          ],
      // Link the sign-in to the staff record, so Teacher Attendance, HR and leave see the same person.
      users: current.users.map((u) => (u.id === user.id ? { ...u, teacherId } : u)),
    }));
    // The developer account is not stored in the school user list, so keep its link on this device.
    if (user.role === "developer") {
      try {
        localStorage.setItem(staffLinkKey(user.id), teacherId);
      } catch {
        // Ignore blocked storage. The email match still finds the record.
      }
    }
    setEnrollment(getBiometricEnrollment(teacherId));
    setPickTeacher("");
    setBusy(null);
  }

  if (!teacher) {
    const canLink = Boolean(user && ["admin", "head", "teacher", "developer"].includes(user.role));
    const linkedIds = new Set(db.users.filter((u) => u.id !== user?.id && u.teacherId).map((u) => u.teacherId));
    const choices = db.teachers.filter((t) => !linkedIds.has(t.id)).sort((a, b) => a.name.localeCompare(b.name));
    return (
      <>
        <PageHead title="My Attendance (Fingerprint)" subtitle="Touch the sensor to record reporting, movement and leaving times." />
        <Card>
          <div className="card-body">
            {canLink ? (
              <>
                <p style={{ marginTop: 0 }}>
                  Your sign-in is not linked to a staff record yet. Link it once to use fingerprint attendance. Your
                  record then shows in <b>Teacher Attendance</b> and <b>HR Management</b>.
                </p>
                {choices.length ? (
                  <Field label="Use an existing staff record">
                    <select value={pickTeacher} onChange={(e) => setPickTeacher(e.target.value)}>
                      <option value="">Choose a staff record</option>
                      {choices.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}{t.email ? ` · ${t.email}` : ""}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
                <div className="actions">
                  {choices.length ? (
                    <button
                      className="btn btn-primary"
                      onClick={() => linkMyRecord(pickTeacher)}
                      disabled={!pickTeacher || busy === "link"}
                    >
                      {busy === "link" ? "Linking…" : "Link my account"}
                    </button>
                  ) : null}
                  <button className="btn" onClick={() => linkMyRecord()} disabled={busy === "link"}>
                    {busy === "link" ? "Linking…" : "Create my staff record"}
                  </button>
                </div>
              </>
            ) : (
              <div className="alert alert-error">
                Your sign-in is not linked to a teacher record. Ask the school admin to link your account to your teacher
                record before you use fingerprint attendance.
              </div>
            )}
          </div>
        </Card>
      </>
    );
  }

  const day = new Date(`${date}T00:00:00`);
  const weekend = day.getDay() === 0 || day.getDay() === 6;
  const longDate = day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const sensorReady = Boolean(support?.supported);
  // The touch buttons turn on after the teacher sets up their fingerprint on this device.
  const ready = sensorReady && Boolean(enrollment);
  // On a device with no fingerprint sensor, the teacher confirms each time with the account password.
  // The developer account has no stored password, so it needs a fingerprint sensor or screen lock.
  const hasPassword = Boolean(user?.password);
  const passwordMode = support !== null && !sensorReady && hasPassword;
  const canRecord = ready || passwordMode;
  const busyText = ready ? "Touch sensor…" : "Checking…";
  const history = db.teacherAttendance
    .filter((a) => a.teacherId === teacher.id && (a.reportingTime || a.leavingTime || (a.movements?.length ?? 0) > 0))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);

  async function refreshSupport() {
    setSupport(null);
    setSupport(await getBiometricSupport());
  }

  async function setupFingerprint() {
    if (!teacher || busy) return;
    setBusy("setup");
    setNote(null);
    const result = await enrollFingerprint(teacher.id, teacher.name, teacher.email || user?.email || teacher.id);
    setBusy(null);
    if (!result.ok) {
      setNote({ ok: false, text: result.error || "Fingerprint setup did not finish. Try again." });
      return;
    }
    setEnrollment(getBiometricEnrollment(teacher.id));
    setNote({ ok: true, text: "Fingerprint is set up on this device. Touch the sensor to record your time." });
  }

  function removeFingerprint() {
    if (!teacher || busy) return;
    removeBiometricEnrollment(teacher.id);
    setEnrollment(null);
    setNote({ ok: true, text: "Fingerprint link removed from this app on this device. You can set it up again." });
  }

  async function perform(action: ClockAction) {
    if (!teacher || busy) return;
    if (!canRecord) {
      setNote({ ok: false, text: support?.reason || "Fingerprint is not ready on this device." });
      return;
    }
    const place = destination.trim();
    if (action === "out" && !place) {
      setNote({
        ok: false,
        text: ready ? "Type where you are going before you touch the sensor." : "Type where you are going first.",
      });
      return;
    }
    setBusy(action);
    setNote(null);
    let via: "fingerprint" | "password" = "fingerprint";
    if (ready) {
      const check = await verifyFingerprint(teacher.id);
      if (!check.ok) {
        setBusy(null);
        const again = enrollment ? " If this keeps failing, press Remove from this device, then Set up fingerprint again." : "";
        setNote({ ok: false, text: (check.error || "Fingerprint check did not finish. Try again.") + again });
        return;
      }
    } else {
      if (!password || password !== (user?.password ?? "")) {
        setBusy(null);
        setNote({ ok: false, text: "The password is not correct. Type your account password to record the time." });
        return;
      }
      via = "password";
    }
    const time = timeNow();
    const how = via === "password" ? " with password confirmation" : "";
    const againWord = via === "password" ? "Confirm again" : "Touch again";
    if (action === "report") {
      update((current) => recordReporting(current, teacher.id, date, time, via));
      setNote({ ok: true, text: `Morning reporting time saved at ${time}${how}.` });
    } else if (action === "out") {
      update((current) => recordMovementOut(current, teacher.id, date, time, place, reason, via));
      setDestination("");
      setReason("");
      setNote({ ok: true, text: `Movement out saved at ${time} to ${place}${how}. ${againWord} when you return.` });
    } else if (action === "in") {
      const from = open?.destination ?? "your movement";
      update((current) => recordMovementIn(current, teacher.id, date, time, via));
      setNote({ ok: true, text: `Return from ${from} saved at ${time}${how}.` });
    } else if (action === "leave") {
      update((current) => recordLeaving(current, teacher.id, date, time, via));
      setNote({ ok: true, text: `Leaving time saved at ${time}${how}.` });
    }
    if (via === "password") setPassword("");
    setBusy(null);
  }

  const badgeTone = enrollment ? "green" : support && !support.supported ? "red" : "amber";
  const badgeText = enrollment
    ? "Fingerprint set"
    : support === null
    ? "Checking…"
    : support.supported
    ? "Not set"
    : "Not available";

  return (
    <>
      <PageHead
        title="My Attendance (Fingerprint)"
        subtitle="Touch the sensor to record reporting, movement and leaving times."
        actions={
          <div className="actions">
            {hasAdminAccess(user?.role) || user?.role === "head" ? (
              <Link className="btn btn-sm" to="/teacher-attendance">Teacher Attendance</Link>
            ) : null}
            {hasAdminAccess(user?.role) || user?.role === "head" ? (
              <Link className="btn btn-sm" to="/hr">HR Management</Link>
            ) : null}
            <Link className="btn btn-sm" to="/leave">Staff Leave</Link>
            <Link className="btn btn-sm" to="/my-timetable">My Timetable</Link>
            <Link className="btn btn-sm" to="/my-record">My Personal Record</Link>
          </div>
        }
      />

      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <Card>
          <CardHead title="Fingerprint on this device" action={<Badge tone={badgeTone}>{badgeText}</Badge>} />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              The app does not keep your fingerprint. Your device checks your finger, then the app saves only the time
              and the event. If your device asks for a PIN or screen lock instead, enter it to finish the check.
            </p>
            {support === null ? <p className="muted">Checking for a fingerprint sensor or screen lock on this device…</p> : null}
            {support && !support.supported ? (
              <>
                <div className="alert alert-error">{support.reason}</div>
                <div className="actions">
                  <button className="btn btn-sm" onClick={() => void refreshSupport()} disabled={Boolean(busy)}>
                    Check sensor again
                  </button>
                </div>
              </>
            ) : null}
            {support?.supported ? (
              <>
                <p className="muted">
                  {enrollment
                    ? `Set on this device on ${new Date(enrollment.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. Touch the sensor when your device asks.`
                    : "Set up your fingerprint on this device first, then touch the sensor to record your time."}
                </p>
                <div className="actions">
                  <button
                    className="btn btn-primary"
                    onClick={() => void setupFingerprint()}
                    disabled={Boolean(busy) || Boolean(enrollment)}
                  >
                    {busy === "setup" ? "Opening sensor…" : enrollment ? "Fingerprint set" : "Set up fingerprint"}
                  </button>
                  {enrollment ? (
                    <button className="btn" onClick={removeFingerprint} disabled={Boolean(busy)}>
                      Remove from this device
                    </button>
                  ) : null}
                </div>
              </>
            ) : null}
            <p className="muted" style={{ marginBottom: 0 }}>
              Set up again on any new device or browser you use. Your attendance record follows your teacher account.
            </p>
          </div>
        </Card>

        <Card>
          <CardHead
            title={`Today · ${longDate}`}
            action={
              <Badge tone={row?.leavingTime ? "navy" : row?.reportingTime ? "green" : "amber"}>
                {row?.leavingTime ? "Left school" : row?.reportingTime ? "Reported" : "Not reported"}
              </Badge>
            }
          />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              Teacher: <b>{teacher.name}</b>
            </p>
            {weekend ? (
              <div className="alert alert-info">Today is not a normal school day. You can still record a movement if you came to school.</div>
            ) : null}
            {note ? <div className={`alert ${note.ok ? "alert-info" : "alert-error"}`}>{note.text}</div> : null}

            <dl className="kv">
              <dt>Reporting time</dt>
              <dd>{row?.reportingTime ?? "Not recorded"}</dd>
              <dt>Movement</dt>
              <dd>{open ? `Out to ${open.destination} since ${open.outTime}` : "In school"}</dd>
              <dt>Leaving time</dt>
              <dd>{row?.leavingTime ?? "Not recorded"}</dd>
            </dl>

            {sensorReady && !enrollment ? (
              <div className="alert alert-info">
                Set up your fingerprint in the box on the left first. The touch buttons turn on after setup.
              </div>
            ) : null}
            {support !== null && !sensorReady && !hasPassword ? (
              <div className="alert alert-info">
                This account has no stored password. Open the https web link or the installed desktop app on a device with a
                fingerprint sensor or screen lock to record your time.
              </div>
            ) : null}
            {passwordMode ? (
              <>
                <div className="alert alert-info">
                  No fingerprint sensor is ready on this device. Enter your account password to confirm each time.
                  The school admin can see that the time was not confirmed by fingerprint.
                </div>
                <Field label="Your account password">
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Type your password to confirm a time"
                    autoComplete="current-password"
                  />
                </Field>
              </>
            ) : null}

            {!row?.reportingTime ? (
              <div className="actions">
                <button className="btn btn-primary" onClick={() => void perform("report")} disabled={!canRecord || Boolean(busy)}>
                  {busy === "report" ? busyText : ready ? "Touch to record reporting time" : "Record reporting time with password"}
                </button>
              </div>
            ) : null}

            {row?.reportingTime && !row?.leavingTime ? (
              <>
                {open ? (
                  <div className="actions" style={{ marginTop: 12 }}>
                    <button className="btn btn-primary" onClick={() => void perform("in")} disabled={!canRecord || Boolean(busy)}>
                      {busy === "in"
                        ? busyText
                        : ready
                        ? `Touch to record return from ${open.destination}`
                        : `Record return from ${open.destination} with password`}
                    </button>
                  </div>
                ) : (
                  <>
                    <h4 className="form-section-title">Movement out</h4>
                    <Field label="Where are you going?">
                      <input
                        value={destination}
                        onChange={(e) => setDestination(e.target.value)}
                        placeholder="Example: bank, hospital, workshop, district office"
                      />
                    </Field>
                    <Field label="Reason (optional)">
                      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional note" />
                    </Field>
                    <div className="actions">
                      <button className="btn" onClick={() => void perform("out")} disabled={!canRecord || Boolean(busy)}>
                        {busy === "out" ? busyText : ready ? "Touch to record movement out" : "Record movement out with password"}
                      </button>
                    </div>
                  </>
                )}
                <div className="actions" style={{ marginTop: 8 }}>
                  <button className="btn btn-primary" onClick={() => void perform("leave")} disabled={!canRecord || Boolean(busy)}>
                    {busy === "leave" ? busyText : ready ? "Touch to record leaving time" : "Record leaving time with password"}
                  </button>
                </div>
              </>
            ) : null}

            {row?.leavingTime ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                Your leaving time is saved. Ask the school admin if a time needs correction.
              </p>
            ) : null}

            <h4 className="form-section-title">Today's movements</h4>
            {row?.movements?.length ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {row.movements.map((m) => (
                  <li key={m.id} style={{ marginBottom: 4 }}>
                    {movementLine(m)}
                    {m.reason ? <span className="muted"> · {m.reason}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ margin: 0 }}>No movement recorded today.</p>
            )}
          </div>
        </Card>
      </div>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="My recent attendance" action={<span className="muted">Latest 7 days with fingerprint times</span>} />
        {history.length === 0 ? (
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>No fingerprint attendance has been recorded yet.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Reporting</th><th>Leaving</th><th>Movement</th></tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.date}>
                    <td>{item.date}</td>
                    <td>{item.reportingTime ?? "—"}</td>
                    <td>{item.leavingTime ?? "—"}</td>
                    <td>
                      {item.movements?.length
                        ? item.movements.map((m) => <div key={m.id}>{movementLine(m)}</div>)
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
