import type { DB, Teacher, TeacherAttendance, TeacherMovement, User } from "./types";

/** Local time as \"HH:mm\" for attendance records. */
export function timeNow(now = new Date()): string {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** Local key where an account that is not stored in the school user list (the developer) keeps its staff link. */
export function staffLinkKey(userId: string): string {
  return `sunrise.staff-link.${userId}`;
}

/** Find the teacher record that belongs to a signed-in user. */
export function findTeacherForUser(db: DB, user: (Pick<User, "teacherId" | "email"> & { id?: string }) | null | undefined): Teacher | null {
  if (!user) return null;
  if (user.teacherId) {
    const byId = db.teachers.find((t) => t.id === user.teacherId);
    if (byId) return byId;
  }
  if (user.id && typeof localStorage !== "undefined") {
    try {
      const saved = localStorage.getItem(staffLinkKey(user.id));
      const byLink = saved ? db.teachers.find((t) => t.id === saved) : undefined;
      if (byLink) return byLink;
    } catch {
      // Ignore a blocked storage and use the email below.
    }
  }
  const email = (user.email ?? "").trim().toLowerCase();
  if (!email) return null;
  return db.teachers.find((t) => t.email.trim().toLowerCase() === email) ?? null;
}

export function attendanceFor(db: DB, teacherId: string, date: string): TeacherAttendance | undefined {
  return db.teacherAttendance.find((a) => a.teacherId === teacherId && a.date === date);
}

/** The movement that has no return time yet. */
export function openMovement(row: TeacherAttendance | undefined): TeacherMovement | undefined {
  return [...(row?.movements ?? [])].reverse().find((m) => !m.inTime);
}

export function movementLine(m: TeacherMovement): string {
  return `${m.outTime} out to ${m.destination}${m.inTime ? ` · back ${m.inTime}` : " · not back yet"}`;
}

export interface MovementTimes {
  id: string;
  outTime: string;
  inTime: string;
}

export interface TimeCorrection {
  reportingTime: string;
  leavingTime: string;
  movements: MovementTimes[];
}

/** True for a 24-hour clock time in "HH:mm" form. */
export function isValidTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

/** Minutes after midnight for a valid "HH:mm" time. */
function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Apply an admin correction to the times on one attendance row.
 * An empty reporting or leaving time clears that time. An empty return time
 * keeps the movement open, unless a leaving time is set: then the movement
 * closes at the leaving time, as it does for a fingerprint leaving touch.
 */
export function applyTimeCorrection(row: TeacherAttendance, input: TimeCorrection): { row: TeacherAttendance; error: string | null } {
  const reportingTime = input.reportingTime.trim();
  const leavingTime = input.leavingTime.trim();
  if (reportingTime && !isValidTime(reportingTime)) return { row, error: "Enter the reporting time as HH:mm, or leave it empty." };
  if (leavingTime && !isValidTime(leavingTime)) return { row, error: "Enter the leaving time as HH:mm, or leave it empty." };
  if (reportingTime && leavingTime && minutesOf(leavingTime) < minutesOf(reportingTime)) {
    return { row, error: "The leaving time cannot be earlier than the reporting time." };
  }

  const savedMovements = row.movements ?? [];
  if (input.movements.length !== savedMovements.length) {
    return { row, error: "The movements on this record changed. Close the editor and open it again." };
  }
  const movements: TeacherMovement[] = [];
  let openCount = 0;
  for (const saved of savedMovements) {
    const edit = input.movements.find((m) => m.id === saved.id);
    if (!edit) return { row, error: "A movement on this record is missing. Close the editor and open it again." };
    const outTime = edit.outTime.trim() || saved.outTime;
    let inTime = edit.inTime.trim();
    if (!isValidTime(outTime)) return { row, error: `Enter the time out to ${saved.destination} as HH:mm.` };
    if (inTime && !isValidTime(inTime)) return { row, error: `Enter the return time from ${saved.destination} as HH:mm, or leave it empty.` };
    if (reportingTime && minutesOf(outTime) < minutesOf(reportingTime)) {
      return { row, error: `The time out to ${saved.destination} cannot be earlier than the reporting time.` };
    }
    if (inTime && minutesOf(inTime) < minutesOf(outTime)) {
      return { row, error: `The return time from ${saved.destination} cannot be earlier than the time out.` };
    }
    if (leavingTime && minutesOf(outTime) > minutesOf(leavingTime)) {
      return { row, error: `The time out to ${saved.destination} cannot be later than the leaving time.` };
    }
    if (inTime && leavingTime && minutesOf(inTime) > minutesOf(leavingTime)) {
      return { row, error: `The return time from ${saved.destination} cannot be later than the leaving time.` };
    }
    if (!inTime && leavingTime) inTime = leavingTime;
    if (!inTime) openCount += 1;
    movements.push({ ...saved, outTime, inTime: inTime || undefined });
  }
  if (openCount > 1) return { row, error: "Only one movement can be open at a time. Add a return time for the others." };
  if (openCount === 1 && leavingTime) return { row, error: "Add a return time for the open movement before you set the leaving time." };

  return {
    row: {
      ...row,
      reportingTime: reportingTime || undefined,
      leavingTime: leavingTime || undefined,
      movements,
    },
    error: null,
  };
}

/** How a time was confirmed: a fingerprint touch, or the account password on a device with no sensor. */
export type ConfirmMethod = "fingerprint" | "password";

function withAttendance(
  current: DB,
  teacherId: string,
  date: string,
  via: ConfirmMethod,
  change: (row: TeacherAttendance) => TeacherAttendance,
): DB {
  const existing = attendanceFor(current, teacherId, date);
  const base: TeacherAttendance = existing ?? { teacherId, date, status: "present" };
  const next = change({ ...base, movements: (base.movements ?? []).map((m) => ({ ...m })) });
  const rest = current.teacherAttendance.filter((a) => !(a.teacherId === teacherId && a.date === date));
  const marked: TeacherAttendance = { ...next, method: via, biometric: via === "fingerprint" };
  return { ...current, teacherAttendance: [...rest, marked] };
}

/** Save the morning reporting time. An absent mark becomes present. */
export function recordReporting(
  current: DB,
  teacherId: string,
  date: string,
  time: string,
  via: ConfirmMethod = "fingerprint",
): DB {
  return withAttendance(current, teacherId, date, via, (row) => {
    if (row.reportingTime) return row;
    return {
      ...row,
      reportingTime: time,
      status: row.status === "absent" || row.status === "late" ? "present" : row.status,
    };
  });
}

/** Start a movement out of the school. Only one open movement is kept at a time. */
export function recordMovementOut(
  current: DB,
  teacherId: string,
  date: string,
  time: string,
  destination: string,
  reason = "",
  via: ConfirmMethod = "fingerprint",
): DB {
  return withAttendance(current, teacherId, date, via, (row) => {
    if (openMovement(row) || row.leavingTime) return row;
    const movement: TeacherMovement = {
      id: `mv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      outTime: time,
      destination: destination.trim(),
      reason: reason.trim() || undefined,
    };
    return { ...row, movements: [...(row.movements ?? []), movement] };
  });
}

/** Close the open movement when the teacher returns. */
export function recordMovementIn(
  current: DB,
  teacherId: string,
  date: string,
  time: string,
  via: ConfirmMethod = "fingerprint",
): DB {
  return withAttendance(current, teacherId, date, via, (row) => {
    const open = openMovement(row);
    if (!open) return row;
    return {
      ...row,
      movements: (row.movements ?? []).map((m) => (m.id === open.id ? { ...m, inTime: time } : m)),
    };
  });
}

/** Save the leaving time for the day and close any open movement at that time. */
export function recordLeaving(
  current: DB,
  teacherId: string,
  date: string,
  time: string,
  via: ConfirmMethod = "fingerprint",
): DB {
  return withAttendance(current, teacherId, date, via, (row) => {
    if (row.leavingTime) return row;
    return {
      ...row,
      leavingTime: time,
      movements: (row.movements ?? []).map((m) => (m.inTime ? m : { ...m, inTime: time })),
    };
  });
}
