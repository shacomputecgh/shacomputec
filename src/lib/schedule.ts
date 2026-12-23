import type { DB, TimetableEntry } from "./types";

const CORE_SUBJECTS = ["eng", "mat", "sci", "soc", "ict", "rme"];

interface Pair {
  classId: string;
  subjectId: string;
  slots: string[];
  eligible: string[];
}

interface EntryRow {
  index: number;
  classId: string;
  day: string;
  period: number;
  subjectId: string;
}

const slotOf = (day: string, period: number) => `${day}|${period}`;
const pairOf = (classId: string, subjectId: string) => `${classId}|${subjectId}`;
const busyKey = (teacherId: string, slot: string) => `${teacherId}@${slot}`;

/** Small deterministic random generator, so a repair gives the same result each time. */
function makeRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Remove teacher timetable clashes.
 *
 * A teacher can teach one class in a period. KG class teachers teach their own
 * class in every period, so they have no free periods for other classes.
 * This helper frees periods that cannot be staffed, then picks a qualified
 * teacher for each class subject so that no teacher is in two classes at once.
 * It changes nothing when the timetable already has no clash.
 */
export function fixTimetableClashes(db: DB): { db: DB; changed: boolean } {
  const classIds = new Set(db.classes.map((c) => c.id));
  const teacherIds = new Set(db.teachers.map((t) => t.id));

  const kgTeacher = new Map<string, string>();
  for (const c of db.classes) {
    if (c.level === "KG" && c.teacherId && teacherIds.has(c.teacherId)) kgTeacher.set(c.id, c.teacherId);
  }
  const kgTeachers = new Set(kgTeacher.values());
  const freeTeachers = db.teachers.filter((t) => !kgTeachers.has(t.id));

  const existing = new Map<string, string>();
  for (const a of db.assignments) existing.set(pairOf(a.classId, a.subjectId), a.teacherId);

  const entries: EntryRow[] = [];
  const subjectIds = new Set(db.subjects.map((s) => s.id));
  db.timetable.forEach((e: TimetableEntry, index: number) => {
    if (!classIds.has(e.classId) || !subjectIds.has(e.subjectId)) return;
    entries.push({ index, classId: e.classId, day: e.day, period: e.period, subjectId: e.subjectId });
  });
  const removed = new Set<number>();

  /** The subjects that need a teacher for this class: all KG subjects, the core subjects, and any subject the admin assigned. */
  const needsTeacher = (classId: string, subjectId: string) =>
    kgTeacher.has(classId) || CORE_SUBJECTS.includes(subjectId) || existing.has(pairOf(classId, subjectId));

  const eligibleFor = (classId: string, subjectId: string): string[] => {
    const kg = kgTeacher.get(classId);
    if (kg) return [kg];
    const list = freeTeachers.filter((t) => t.subjectIds.includes(subjectId)).map((t) => t.id);
    const current = existing.get(pairOf(classId, subjectId));
    // Keep a subject choice that an admin made by hand when it is not a core subject.
    if (current && teacherIds.has(current) && !CORE_SUBJECTS.includes(subjectId) && !list.includes(current)) list.push(current);
    return list;
  };

  const live = () => entries.filter((e) => !removed.has(e.index));

  // Step 1: free periods where more lessons need teachers than are available.
  const countSubject = new Map<string, number>();
  const countClass = new Map<string, number>();
  for (const e of live()) {
    if (kgTeacher.has(e.classId) || !needsTeacher(e.classId, e.subjectId)) continue;
    const k = pairOf(e.classId, e.subjectId);
    countSubject.set(k, (countSubject.get(k) ?? 0) + 1);
    countClass.set(e.classId, (countClass.get(e.classId) ?? 0) + 1);
  }

  const removeEntry = (e: EntryRow) => {
    removed.add(e.index);
    if (!kgTeacher.has(e.classId) && needsTeacher(e.classId, e.subjectId)) {
      const k = pairOf(e.classId, e.subjectId);
      countSubject.set(k, Math.max(0, (countSubject.get(k) ?? 0) - 1));
      countClass.set(e.classId, Math.max(0, (countClass.get(e.classId) ?? 0) - 1));
    }
  };

  for (const rows of groupBy(live(), (e) => `${e.day}|${e.period}|${e.subjectId}`).values()) {
    let group = rows.filter((e) => !kgTeacher.has(e.classId) && needsTeacher(e.classId, e.subjectId));
    const limit = group.length ? eligibleFor(group[0].classId, group[0].subjectId).length : 0;
    while (group.length > limit) {
      const pick = pickEntryToFree(group, countSubject, countClass, existing);
      removeEntry(pick);
      group = group.filter((e) => !removed.has(e.index));
    }
  }
  for (const rows of groupBy(live(), (e) => slotOf(e.day, e.period)).values()) {
    let group = rows.filter((e) => !kgTeacher.has(e.classId) && needsTeacher(e.classId, e.subjectId));
    while (group.length > freeTeachers.length) {
      const pick = pickEntryToFree(group, countSubject, countClass, existing);
      removeEntry(pick);
      group = group.filter((e) => !removed.has(e.index));
    }
  }

  // Step 2: list the class-subject pairs that need one teacher each.
  const slotsByPair = new Map<string, Set<string>>();
  for (const e of live()) {
    if (!needsTeacher(e.classId, e.subjectId)) continue;
    const k = pairOf(e.classId, e.subjectId);
    let slots = slotsByPair.get(k);
    if (!slots) {
      slots = new Set<string>();
      slotsByPair.set(k, slots);
    }
    slots.add(slotOf(e.day, e.period));
  }
  const entriesByClass = new Map<string, EntryRow[]>();
  for (const e of live()) {
    const list = entriesByClass.get(e.classId);
    if (list) list.push(e);
    else entriesByClass.set(e.classId, [e]);
  }
  const pairOrder: string[] = [];
  const queued = new Set<string>();
  for (const c of db.classes) {
    for (const e of entriesByClass.get(c.id) ?? []) {
      const k = pairOf(e.classId, e.subjectId);
      if (queued.has(k) || !slotsByPair.has(k)) continue;
      queued.add(k);
      pairOrder.push(k);
    }
  }
  const pairs: Pair[] = [];
  for (const k of pairOrder) {
    const sep = k.indexOf("|");
    const classId = k.slice(0, sep);
    const subjectId = k.slice(sep + 1);
    const eligible = eligibleFor(classId, subjectId);
    if (!eligible.length) continue;
    pairs.push({ classId, subjectId, slots: [...(slotsByPair.get(k) ?? [])], eligible });
  }
  const count = pairs.length;

  // Step 3: choose teachers so that no teacher has two lessons in one period.
  const busy = new Map<string, number>();
  let conflicts = 0;
  const addTo = (assign: string[], idx: number) => {
    for (const s of pairs[idx].slots) {
      const k = busyKey(assign[idx], s);
      const n = busy.get(k) ?? 0;
      if (n >= 1) conflicts += 1;
      busy.set(k, n + 1);
    }
  };
  const removeFrom = (idx: number, teacherId: string) => {
    for (const s of pairs[idx].slots) {
      const k = busyKey(teacherId, s);
      const n = busy.get(k) ?? 0;
      if (n > 1) conflicts -= 1;
      if (n <= 1) busy.delete(k);
      else busy.set(k, n - 1);
    }
  };
  const recount = (assign: string[]) => {
    busy.clear();
    conflicts = 0;
    for (let i = 0; i < count; i++) if (assign[i]) addTo(assign, i);
    return conflicts;
  };
  const hasConflict = (assign: string[], idx: number) => {
    const t = assign[idx];
    if (!t) return false;
    return pairs[idx].slots.some((s) => (busy.get(busyKey(t, s)) ?? 0) > 1);
  };

  // Try the saved teachers first. A clean timetable stops here at once.
  let assign: string[] = new Array(count).fill("");
  for (let i = 0; i < count; i++) {
    const pair = pairs[i];
    const current = existing.get(pairOf(pair.classId, pair.subjectId));
    assign[i] = current && pair.eligible.includes(current) ? current : pair.eligible[0];
  }
  let bestAssign = assign.slice();
  let bestConflicts = recount(assign);

  // Greedy fill with restarts: most constrained subjects first, least busy teacher that is free.
  const order = [...Array(count).keys()].sort((a, b) => {
    const ea = pairs[a].eligible.length - pairs[b].eligible.length;
    if (ea !== 0) return ea;
    const sa = pairs[b].slots.length - pairs[a].slots.length;
    if (sa !== 0) return sa;
    return a - b;
  });
  for (let restart = 0; restart < 120 && bestConflicts > 0; restart++) {
    const rand = makeRandom(20261216 + restart * 7919);
    const used = new Map<string, Set<string>>();
    const trial: string[] = new Array(count).fill("");
    const sequence = restart === 0 ? order : [...order].sort((a, b) => {
      const ea = pairs[a].eligible.length - pairs[b].eligible.length;
      if (ea !== 0) return ea;
      return rand() - 0.5;
    });
    for (const idx of sequence) {
      const pair = pairs[idx];
      let best = "";
      let bestScore = Number.MAX_VALUE;
      for (const t of pair.eligible) {
        const busySlots = used.get(t);
        let clash = false;
        for (const s of pair.slots) {
          if (busySlots?.has(s)) {
            clash = true;
            break;
          }
        }
        if (clash) continue;
        const score = (busySlots?.size ?? 0) + rand() * 2;
        if (score < bestScore) {
          bestScore = score;
          best = t;
        }
      }
      if (!best) best = pair.eligible[Math.floor(rand() * pair.eligible.length)];
      trial[idx] = best;
      let set = used.get(best);
      if (!set) {
        set = new Set<string>();
        used.set(best, set);
      }
      for (const s of pair.slots) set.add(s);
    }
    const total = recount(trial);
    if (total < bestConflicts) {
      bestConflicts = total;
      bestAssign = trial.slice();
    }
  }

  // Limited min-conflicts search from the best greedy result.
  if (bestConflicts > 0) {
    assign = bestAssign.slice();
    recount(assign);
    for (let step = 0; step < 20000 && conflicts > 0; step++) {
      let idx = -1;
      for (let i = 0; i < count; i++) {
        if (hasConflict(assign, i)) {
          idx = (i + step) % count;
          break;
        }
      }
      if (idx < 0) break;
      const pair = pairs[idx];
      const oldTeacher = assign[idx];
      let bestTeacher = oldTeacher;
      let bestDelta = 0;
      const ties: string[] = [];
      for (const t of pair.eligible) {
        if (t === oldTeacher) continue;
        let delta = 0;
        for (const s of pair.slots) {
          if ((busy.get(busyKey(oldTeacher, s)) ?? 0) > 1) delta -= 1;
          if ((busy.get(busyKey(t, s)) ?? 0) >= 1) delta += 1;
        }
        if (delta < bestDelta) {
          bestDelta = delta;
          bestTeacher = t;
          ties.length = 0;
          ties.push(t);
        } else if (delta === bestDelta && delta < 0) {
          ties.push(t);
        }
      }
      const moveTo = bestDelta < 0 ? ties[(step * 7 + idx) % ties.length] : bestTeacher;
      if (moveTo !== oldTeacher) {
        removeFrom(idx, oldTeacher);
        assign[idx] = moveTo;
        addTo(assign, idx);
      }
      if (conflicts < bestConflicts) {
        bestConflicts = conflicts;
        bestAssign = assign.slice();
      }
    }
  }
  assign = bestAssign.slice();

  // Step 4: if a clash remains, free the losing periods so the saved data is clean.
  if (bestConflicts > 0) {
    for (let guard = 0; guard < 500; guard++) {
      const used = new Map<string, number[]>();
      for (let i = 0; i < count; i++) {
        for (const s of pairs[i].slots) {
          const k = busyKey(assign[i], s);
          const list = used.get(k) ?? [];
          list.push(i);
          used.set(k, list);
        }
      }
      const clash = [...used.entries()].find(([, list]) => list.length > 1);
      if (!clash) break;
      const [key, list] = clash;
      const sep = key.indexOf("@");
      const teacherId = key.slice(0, sep);
      const slot = key.slice(sep + 1);
      const keep = list[0];
      for (const drop of list.slice(1)) {
        const pair = pairs[drop];
        if (pairs[keep] && assign[drop] === teacherId) {
          const target = entries.find(
            (e) =>
              !removed.has(e.index) &&
              e.classId === pair.classId &&
              e.subjectId === pair.subjectId &&
              slotOf(e.day, e.period) === slot
          );
          if (target) {
            removed.add(target.index);
            pair.slots = pair.slots.filter((s) => s !== slot);
          }
        }
      }
    }
  }

  // Build the assignment list in the old order, so a clean timetable is not rewritten.
  const solved = new Map<string, string>();
  for (let i = 0; i < count; i++) solved.set(pairOf(pairs[i].classId, pairs[i].subjectId), assign[i]);
  const nextAssignments: DB["assignments"] = [];
  const emitted = new Set<string>();
  for (const a of db.assignments) {
    const k = pairOf(a.classId, a.subjectId);
    const teacherId = solved.get(k);
    if (!teacherId || emitted.has(k)) continue;
    if (!pairs.some((p) => pairOf(p.classId, p.subjectId) === k && p.slots.length > 0)) continue;
    emitted.add(k);
    nextAssignments.push({ ...a, teacherId });
  }
  for (const p of pairs) {
    const k = pairOf(p.classId, p.subjectId);
    if (emitted.has(k) || p.slots.length === 0) continue;
    emitted.add(k);
    nextAssignments.push({ classId: p.classId, subjectId: p.subjectId, teacherId: solved.get(k) ?? p.eligible[0] });
  }

  const nextTimetable = db.timetable.filter((_, index) => !removed.has(index));
  const timetableChanged =
    nextTimetable.length !== db.timetable.length || nextTimetable.some((e, i) => e !== db.timetable[i]);
  const assignmentsChanged =
    nextAssignments.length !== db.assignments.length ||
    nextAssignments.some((a, i) => {
      const old = db.assignments[i];
      return !old || old.classId !== a.classId || old.subjectId !== a.subjectId || old.teacherId !== a.teacherId;
    });

  if (!timetableChanged && !assignmentsChanged) return { db, changed: false };
  return { db: { ...db, timetable: nextTimetable, assignments: nextAssignments }, changed: true };
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const k = keyOf(row);
    const list = out.get(k);
    if (list) list.push(row);
    else out.set(k, [row]);
  }
  return out;
}

/** Pick the lesson to free: take it from the class with the most lessons left, so free periods stay even. */
function pickEntryToFree(
  group: EntryRow[],
  countSubject: Map<string, number>,
  countClass: Map<string, number>,
  existing: Map<string, string>
): EntryRow {
  let best = group[0];
  let bestScore = -1;
  for (const e of group) {
    const k = pairOf(e.classId, e.subjectId);
    const hasManual = existing.has(k) && !CORE_SUBJECTS.includes(e.subjectId) ? 1 : 0;
    const score = (countClass.get(e.classId) ?? 0) * 10 + hasManual * 5 + (countSubject.get(k) ?? 0);
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}
