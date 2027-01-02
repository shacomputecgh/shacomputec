import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { CLOUD_SAVE_LIMIT, measureCloudFile, mergeDBs, pullCloud, pushCloud, restoreBuiltInFigures, stripBuiltInFigures, withTrackedChanges } from "../src/lib/cloudSync";
import { PAST_QUESTIONS } from "../src/lib/pastQuestions";
import type { DB } from "../src/lib/types";

const FIG_QUESTION = PAST_QUESTIONS.find((q) => Array.isArray(q.diagrams) && q.diagrams.length >= 1)!;

type Store = { blob: string; version: number; updatedAt: string };

function makePhoto(_seed: number, kb: number): string {
  const bytes = new Uint8Array(kb * 1024);
  crypto.getRandomValues(bytes);
  return `data:image/webp;base64,${Buffer.from(bytes).toString("base64")}`;
}

function makeSchool(pupils: number, photoKb: number): DB {
  const students = Array.from({ length: pupils }, (_, i) => ({
    id: `s${i}`,
    name: `Pupil ${i}`,
    admissionNo: `A${i}`,
    classId: "c1",
    gender: "M" as const,
    dob: "2015-01-01",
    guardian: "Guardian",
    guardianPhone: "0200000000",
    active: true,
    photo: makePhoto(i, photoKb),
  }));
  return {
    school: { name: "Test School", motto: "", address: "", phone: "", academicYear: "2026/2027", term: 1 },
    students,
    users: [],
    teachers: [],
    scores: [],
    classes: [],
    questions: [
      structuredClone(FIG_QUESTION),
      { id: "own1", subjectId: "eng", level: "Basic", type: "Short answer", text: "Look at the picture", marks: 2, diagrams: ["data:image/png;base64,AAAA"] },
    ],
    website: { heroImage: "", gallery: [] },
    ...({} as Record<string, unknown>),
  } as unknown as DB;
}

describe("built-in question pictures stay out of the online file", () => {
  test("strip removes standard figures only, and restore puts them back", () => {
    const db = makeSchool(2, 1);
    const stripped = stripBuiltInFigures(db);
    const standard = stripped.questions.find((q) => q.id === FIG_QUESTION.id)!;
    expect(standard.diagrams).toBeUndefined();
    // The school's own question picture stays.
    expect(stripped.questions.find((q) => q.id === "own1")!.diagrams).toEqual(["data:image/png;base64,AAAA"]);
    // The original records are not changed.
    expect(db.questions.find((q) => q.id === FIG_QUESTION.id)!.diagrams?.length).toBeGreaterThan(0);

    const restored = restoreBuiltInFigures(stripped);
    expect(restored.questions.find((q) => q.id === FIG_QUESTION.id)!.diagrams).toEqual(FIG_QUESTION.diagrams);
    expect(restored.questions.find((q) => q.id === "own1")!.diagrams).toEqual(["data:image/png;base64,AAAA"]);
  });
});

describe("online file size with many pupil photos", () => {
  test("pupil photos do not fill the online file, and the new school file fits", async () => {
    const db = makeSchool(252, 3);
    const info = await measureCloudFile(db);
    expect(info.pupilPhotos.count).toBe(252);
    expect(info.blobSize).toBeLessThan(500_000);
    expect(info.fits).toBe(true);
    expect(info.pictures.some((p) => /pupil/i.test(p.label))).toBe(false);
    expect(info.pictures.some((p) => /own questions/i.test(p.label))).toBe(true);
    expect(info.free).toBeGreaterThan(2_000_000);
  });

  test("a huge picture inside the online file is reported as too large", async () => {
    const db = makeSchool(2, 1);
    db.website = { heroImage: makePhoto(99, 2_200), gallery: [] } as unknown as DB["website"];
    const info = await measureCloudFile(db);
    expect(info.fits).toBe(false);
    expect(info.pictures[0].label).toMatch(/website/i);
    expect(info.limit).toBe(CLOUD_SAVE_LIMIT);
  });
});

describe("cloud round trip", () => {
  const store = new Map<string, Store>();
  let calls: { url: string; method: string }[] = [];
  const realFetch = globalThis.fetch;
  const realStorage = (globalThis as { localStorage?: Storage }).localStorage;

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }

  beforeEach(() => {
    store.clear();
    calls = [];
    const memory = new Map<string, string>();
    (globalThis as { localStorage?: Storage }).localStorage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, String(value)),
      removeItem: (key: string) => void memory.delete(key),
      clear: () => memory.clear(),
      key: (index: number) => Array.from(memory.keys())[index] ?? null,
      get length() {
        return memory.size;
      },
    } as Storage;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ url, method });
      if (url.includes("cloud-load")) {
        const space = new URL(url, "https://example.test").searchParams.get("space") ?? "";
        const row = store.get(space);
        if (!row) return jsonResponse({ ok: false, error: "There is no online save for this sync code yet. Upload from the first computer first." }, 404);
        return jsonResponse({ ok: true, blob: row.blob, version: row.version, updatedAt: row.updatedAt });
      }
      if (url.includes("cloud-save")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { space: string; blob: string; baseVersion: number; force?: boolean };
        const existing = store.get(body.space);
        const current = existing ? existing.version : 0;
        if (!body.force && body.baseVersion !== current) {
          return jsonResponse({ ok: false, conflict: true, version: current, error: "The online save is newer." }, 409);
        }
        if (body.blob.length > CLOUD_SAVE_LIMIT) return jsonResponse({ ok: false, error: "The records are too large to upload." }, 413);
        const next = current + 1;
        store.set(body.space, { blob: body.blob, version: next, updatedAt: "2027-01-02T10:00:00.000Z" });
        return jsonResponse({ ok: true, version: next, updatedAt: "2027-01-02T10:00:00.000Z" });
      }
      return jsonResponse({ ok: false, error: "Unknown endpoint." }, 404);
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    (globalThis as { localStorage?: Storage }).localStorage = realStorage;
  });

  test("pupil photos upload as separate locked files and come back in full on a new computer", async () => {
    const code = "head-room-test";
    const pass = "HeadRoomPass#2027";
    const db = makeSchool(8, 2);
    const pushed = await pushCloud(db, code, pass, 0);
    expect(pushed.ok).toBe(true);
    // Main save + one file for each of the 8 photos, all under the size limit.
    expect(store.size).toBe(9);
    for (const row of store.values()) expect(row.blob.length).toBeLessThan(CLOUD_SAVE_LIMIT);
    // The main online file does not contain the pupil photos or the standard figures.
    const mainRow = store.values().next().value as Store;
    expect(mainRow.blob.includes("data:image/webp")).toBe(false);

    // A fresh computer downloads the school file and all pupil photos.
    const pulled = await pullCloud(code, pass);
    expect(pulled.ok).toBe(true);
    expect(pulled.db!.students.map((s) => s.photo)).toEqual(db.students.map((s) => s.photo));
    expect(pulled.db!.questions.find((q) => q.id === FIG_QUESTION.id)!.diagrams).toEqual(FIG_QUESTION.diagrams);

    // The same computer downloads again: it uses the photos it already has and fetches only the main file.
    calls = [];
    const again = await pullCloud(code, pass, pulled.db!);
    expect(again.ok).toBe(true);
    expect(calls.filter((c) => c.method === "GET").length).toBe(1);
    expect(again.db!.students.map((s) => s.photo)).toEqual(db.students.map((s) => s.photo));
  });

  test("an unchanged photo is not uploaded again, and a changed photo travels to the other computer", async () => {
    const code = "head-room-test";
    const pass = "HeadRoomPass#2027";
    const db = makeSchool(4, 2);
    expect((await pushCloud(db, code, pass, 0)).ok).toBe(true);

    // Small record edit: only the main file is saved.
    const edited = withTrackedChanges(db, {
      ...db,
      scores: [{ studentId: "s0", subjectId: "eng", term: 1, score: 80 } as DB["scores"][number]],
    });
    calls = [];
    expect((await pushCloud(edited, code, pass, 1)).ok).toBe(true);
    expect(calls.filter((c) => c.method === "POST").length).toBe(1);

    // One photo changes: one photo file plus the main file are saved.
    const changed: DB = {
      ...edited,
      students: edited.students.map((s, i) => (i === 0 ? { ...s, photo: makePhoto(50, 2) } : s)),
    };
    calls = [];
    expect((await pushCloud(changed, code, pass, 2)).ok).toBe(true);
    expect(calls.filter((c) => c.method === "POST").length).toBe(2);

    const pulled = await pullCloud(code, pass);
    expect(pulled.ok).toBe(true);
    expect(pulled.db!.students[0].photo).toBe(changed.students[0].photo);
    expect(pulled.db!.students[1].photo).toBe(changed.students[1].photo);
  });

  test("photos still merge with offline edits as before", async () => {
    const base = makeSchool(2, 1);
    const localDb: DB = { ...base, students: base.students.map((s, i) => (i === 0 ? { ...s, name: "Local Name" } : s)) };
    const remoteDb: DB = { ...base, students: base.students.map((s, i) => (i === 0 ? { ...s, name: "Remote Name" } : s)) };
    const merged = mergeDBs(localDb, remoteDb, { lastSyncAt: "2027-01-01T00:00:00.000Z" });
    expect(merged.students[0].name).toBe("Local Name");
    expect(merged.students[0].photo).toBe(base.students[0].photo);
  });

  test("a wrong passphrase gives a passphrase error, not a network error", async () => {
    const code = "head-room-test";
    const db = makeSchool(2, 1);
    expect((await pushCloud(db, code, "HeadRoomPass#2027", 0)).ok).toBe(true);
    const pulled = await pullCloud(code, "WrongPassphrase#1");
    expect(pulled.ok).toBe(false);
    expect(pulled.offline).toBeFalsy();
    expect(pulled.error).toMatch(/passphrase/i);
  });

  test("an online file over the limit is refused with the big pictures named", async () => {
    const db = makeSchool(2, 1);
    db.website = { heroImage: makePhoto(7, 2_300), gallery: [] } as unknown as DB["website"];
    calls = [];
    const res = await pushCloud(db, "head-room-test", "HeadRoomPass#2027", 0);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/too large/i);
    expect(res.error).toMatch(/website gallery photos/i);
    expect(calls.length).toBe(0);
  });
});
