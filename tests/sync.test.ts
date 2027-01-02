import { describe, expect, test } from "bun:test";
import { mergeDBs, withTrackedChanges } from "../src/lib/cloudSync";
import type { DB } from "../src/lib/types";

type Row = { id: string; name: string };

function school(students: Row[] = [], extra: Record<string, unknown> = {}): DB {
  return {
    school: { name: "Test School", motto: "", address: "", phone: "", academicYear: "2026/2027", term: 1 },
    students,
    users: [],
    scores: [],
    classes: [],
    ...extra,
  } as unknown as DB;
}

const T1 = "2027-01-01T10:00:00.000Z";
const T2 = "2027-01-01T10:05:00.000Z";
const T3 = "2027-01-01T10:10:00.000Z";
const T4 = "2027-01-01T10:15:00.000Z";

function names(db: DB): string[] {
  return (db.students as unknown as Row[]).map((s) => s.name).sort();
}

function meta(db: DB) {
  return db.syncMeta ?? { changes: {}, tombstones: {} };
}

describe("withTrackedChanges", () => {
  test("records a change time for an added pupil", () => {
    const before = school([{ id: "a", name: "Ama" }]);
    const after = school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi" }]);
    const tracked = withTrackedChanges(before, after, T1);
    expect(meta(tracked).changes["students::id:b"]).toBe(T1);
  });

  test("records a change time for an edited pupil", () => {
    const before = school([{ id: "a", name: "Ama" }]);
    const after = school([{ id: "a", name: "Ama Mensah" }]);
    const tracked = withTrackedChanges(before, after, T1);
    expect(meta(tracked).changes["students::id:a"]).toBe(T1);
    expect(meta(tracked).tombstones["students::id:a"]).toBeUndefined();
  });

  test("records a delete marker and removes the change time", () => {
    const before = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }]), T1);
    const after = withTrackedChanges(before, school([]), T2);
    expect(meta(after).tombstones["students::id:a"]).toBe(T2);
    expect(meta(after).changes["students::id:a"]).toBeUndefined();
  });

  test("keeps an unchanged file untouched", () => {
    const before = school([{ id: "a", name: "Ama" }]);
    const after = school([{ id: "a", name: "Ama" }]);
    expect(withTrackedChanges(before, after, T1)).toBe(after);
  });
});

describe("mergeDBs offline edits", () => {
  test("keeps an offline edit made before sync even when the online copy is newer", () => {
    const local = withTrackedChanges(school([]), school([{ id: "a", name: "Kofi Offline" }]), T3);
    const remote = withTrackedChanges(school([]), school([{ id: "a", name: "Kofi Online" }]), T4);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual(["Kofi Offline"]);
    expect(meta(merged).changes["students::id:a"]).toBe(T3);
  });

  test("takes the online edit when this computer did not edit the pupil", () => {
    const local = withTrackedChanges(school([]), school([{ id: "a", name: "Kofi Old" }]), T1);
    const remote = withTrackedChanges(school([]), school([{ id: "a", name: "Kofi Online" }]), T3);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual(["Kofi Online"]);
    expect(meta(merged).changes["students::id:a"]).toBe(T3);
  });

  test("keeps a legacy record from an older app copy that has no change time", () => {
    const local = school([{ id: "a", name: "Kofi Old Copy" }]);
    const remote = withTrackedChanges(school([]), school([{ id: "a", name: "Kofi Online" }]), T3);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual(["Kofi Old Copy"]);
  });

  test("keeps a pupil added on the online copy", () => {
    const local = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }]), T1);
    const remote = withTrackedChanges(school([{ id: "a", name: "Ama" }]), school([{ id: "a", name: "Ama" }, { id: "b", name: "Esi" }]), T3);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual(["Ama", "Esi"]);
  });
});

describe("mergeDBs deletes", () => {
  test("a delete on one computer removes the pupil on the other computer", () => {
    const before = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }, { id: "b", name: "Yaw" }]), T1);
    const local = withTrackedChanges(before, school([{ id: "b", name: "Yaw" }]), T3);
    const remote = withTrackedChanges(before, school([{ id: "b", name: "Yaw" }]), T3);
    const merged1 = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged1)).toEqual(["Yaw"]);
    expect(meta(merged1).tombstones["students::id:a"]).toBe(T3);

    // The other computer has the old copy and merges the online copy with the delete marker.
    const merged2 = mergeDBs(before, merged1, { lastSyncAt: T2 });
    expect(names(merged2)).toEqual(["Yaw"]);
    expect(meta(merged2).tombstones["students::id:a"]).toBe(T3);
  });

  test("an offline edit survives a delete on the online copy", () => {
    const base = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }]), T1);
    const local = withTrackedChanges(base, school([{ id: "a", name: "Ama Offline" }]), T3);
    const remote = withTrackedChanges(base, school([]), T4);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual(["Ama Offline"]);
    expect(meta(merged).tombstones["students::id:a"]).toBeUndefined();
    expect(meta(merged).changes["students::id:a"]).toBe(T3);
  });

  test("a delete on this computer removes an unchanged pupil on the online copy", () => {
    const base = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }]), T1);
    const local = withTrackedChanges(base, school([]), T3);
    const remote = base;
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual([]);
    expect(meta(merged).tombstones["students::id:a"]).toBe(T3);
  });

  test("a newer online edit beats a delete on this computer", () => {
    const base = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }]), T1);
    const local = withTrackedChanges(base, school([]), T2);
    const remote = withTrackedChanges(base, school([{ id: "a", name: "Ama Online" }]), T4);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual(["Ama Online"]);
    expect(meta(merged).tombstones["students::id:a"]).toBeUndefined();
    expect(meta(merged).changes["students::id:a"]).toBe(T4);
  });
});

describe("mergeDBs timestamps", () => {
  test("does not stamp kept records with the merge time", () => {
    const base = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi Online" }]), T1);
    const local = withTrackedChanges(base, school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi Offline" }]), T3);
    const remote = withTrackedChanges(base, school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi Other Online" }]), T4);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    // The untouched record keeps its old time.
    expect(meta(merged).changes["students::id:a"]).toBe(T1);
    // The winning offline edit keeps its real time, not the newer online edit time.
    expect(meta(merged).changes["students::id:b"]).toBe(T3);
  });

  test("does not stamp kept delete markers with the merge time", () => {
    const base = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }, { id: "b", name: "Yaw" }]), T1);
    const local = withTrackedChanges(base, school([{ id: "b", name: "Yaw" }]), T3);
    const remote = withTrackedChanges(base, school([{ id: "a", name: "Ama" }]), T4);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual([]);
    expect(meta(merged).tombstones["students::id:a"]).toBe(T3);
    expect(meta(merged).tombstones["students::id:b"]).toBe(T4);
  });

  test("a merge result can be merged again on another computer without false new edits", () => {
    const base = withTrackedChanges(school([]), school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi Online" }]), T1);
    const local = withTrackedChanges(base, school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi Offline" }]), T3);
    const remote = withTrackedChanges(base, school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi Other Online" }]), T4);
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(names(merged)).toEqual(["Ama", "Kofi Offline"]);

    // Another computer edited pupil "a" after the merge. That edit must win.
    const otherBase = school([{ id: "a", name: "Ama" }, { id: "b", name: "Kofi Offline" }]);
    const otherEdit = withTrackedChanges(otherBase, school([{ id: "a", name: "Ama New" }, { id: "b", name: "Kofi Offline" }]), "2027-01-02T09:00:00.000Z");
    const again = mergeDBs(merged, otherEdit, { lastSyncAt: T3 });
    expect(names(again)).toEqual(["Ama New", "Kofi Offline"]);
    expect(meta(again).changes["students::id:a"]).toBe("2027-01-02T09:00:00.000Z");
    expect(meta(again).changes["students::id:b"]).toBe(T3);
  });

  test("records top-level school settings from this computer", () => {
    const local = school([], { school: { name: "Local School", motto: "", address: "", phone: "", academicYear: "2026/2027", term: 1 } });
    const remote = school([], { school: { name: "Online School", motto: "", address: "", phone: "", academicYear: "2026/2027", term: 1 } });
    const merged = mergeDBs(local, remote, { lastSyncAt: T2 });
    expect(merged.school.name).toBe("Local School");
  });
});
