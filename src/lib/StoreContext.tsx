import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { buildSeed } from "./seed";
import { loadDB, newId, resetDB, saveDB } from "./store";
import { readPortalLevel, scopeDb, writePortalLevel } from "./level";
import { DEVELOPER_ID, DEVELOPER_USER, isDeveloperLogin } from "./developer";
import { probeServerAI, setDeveloperAI } from "./shacomputec";
import { loadAutoSync, mergeDBs, runAutoSync, saveAutoSync, withTrackedChanges } from "./cloudSync";
import type { DB, SchoolLevel, Student, Teacher, User } from "./types";

interface StoreValue {
  /** The school records for the page. Inside the management shell this holds one level only. */
  db: DB;
  /** The full saved school records, with both Basic and SHS data. */
  rawDb: DB;
  /** The management system in use: Basic School or Senior High School. */
  portalLevel: SchoolLevel;
  setPortalLevel: (level: SchoolLevel) => void;
  user: User | null;
  login: (email: string, password: string) => string | null;
  logout: () => void;
  update: (fn: (db: DB) => DB) => void;
  replace: (db: DB) => void;
  reset: () => void;
  /** Apply records that came from the online copy, so they are not sent back as local edits. */
  applyRemote: (db: DB) => void;
  /** Check the online copy now: upload waiting changes and download newer records. */
  syncNow: () => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);
const seed = buildSeed();
const SESSION = "sunrise.session.v1";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => loadDB(seed));
  const [userId, setUserId] = useState<string | null>(() => {
    // A desktop copy installed in developer mode signs in as the developer after the server check.
    const desktop = (window as unknown as { shacomputecDesktop?: { installRole?: string; developerEmail?: string } }).shacomputecDesktop;
    const injected = (window as unknown as { __skulflowDesktopConfig?: { role?: string; email?: string } }).__skulflowDesktopConfig;
    const role = desktop?.installRole || injected?.role;
    const developerEmail = desktop?.developerEmail || injected?.email;
    if (role === "developer" && developerEmail) return DEVELOPER_ID;
    return localStorage.getItem(SESSION);
  });
  const [portalLevel, setPortalLevelState] = useState<SchoolLevel>(
    () => readPortalLevel() ?? (db.school.level === "shs" ? "shs" : "basic")
  );

  const dbRef = useRef(db);
  dbRef.current = db;
  const lastDbRef = useRef(db);
  const skipDirtyRef = useRef(false);
  const editSeqRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const syncNowRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    saveDB(db);
    if (lastDbRef.current === db) return;
    lastDbRef.current = db;
    if (skipDirtyRef.current) {
      skipDirtyRef.current = false;
      return;
    }
    // A real local change: keep it on this computer at once and mark it for upload.
    editSeqRef.current += 1;
    const cfg = loadAutoSync();
    if (cfg.enabled && cfg.passphrase) {
      const latest = loadAutoSync();
      if (!latest.pending) saveAutoSync({ ...latest, pending: true });
      // Upload a change shortly after it is made when internet is available.
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        void syncNowRef.current();
      }, 1800);
    }
  }, [db]);

  useEffect(() => {
    void probeServerAI();
  }, []);

  useEffect(() => {
    if (userId) localStorage.setItem(SESSION, userId);
    else localStorage.removeItem(SESSION);
  }, [userId]);

  const user = useMemo(() => {
    if (userId === DEVELOPER_ID) return DEVELOPER_USER;
    return db.users.find((u) => u.id === userId) ?? null;
  }, [db.users, userId]);
  const userRef = useRef(user);
  userRef.current = user;

  // The developer account uses live AI without a daily time limit.
  useEffect(() => {
    setDeveloperAI(user?.role === "developer");
  }, [user]);

  const syncNow = useCallback(async () => {
    if (!userRef.current) return;
    const cfg = loadAutoSync();
    if (!cfg.enabled || !cfg.passphrase) return;
    if (syncInFlightRef.current) {
      syncQueuedRef.current = true;
      return;
    }
    syncInFlightRef.current = true;
    try {
      const seq = editSeqRef.current;
      const outcome = await runAutoSync(dbRef.current, cfg);
      const latest = loadAutoSync();
      if (!latest.enabled || latest.code.trim() !== cfg.code.trim() || latest.passphrase !== cfg.passphrase) return;
      const localChanged = editSeqRef.current !== seq;
      let nextPending = outcome.state.pending;
      if (outcome.db) {
        if (localChanged) {
          // The user saved something else while the online copy was loading.
          const merged = mergeDBs(dbRef.current, outcome.db, { lastSyncAt: latest.lastSyncAt || cfg.lastSyncAt });
          skipDirtyRef.current = true;
          dbRef.current = merged;
          setDb(merged);
          nextPending = true;
          editSeqRef.current += 1;
        } else {
          skipDirtyRef.current = true;
          dbRef.current = outcome.db;
          setDb(outcome.db);
        }
      }
      if (outcome.action === "offline" || outcome.action === "error") nextPending = true;
      saveAutoSync({ ...outcome.state, pending: nextPending });
      if (nextPending && outcome.action !== "offline" && outcome.action !== "error") {
        // More local edits arrived during this pass: send them on the next pass.
        syncQueuedRef.current = true;
      }
    } finally {
      syncInFlightRef.current = false;
      window.dispatchEvent(new Event("skulflow-sync-updated"));
      if (syncQueuedRef.current) {
        syncQueuedRef.current = false;
        window.setTimeout(() => void syncNowRef.current(), 900);
      }
    }
  }, []);
  syncNowRef.current = syncNow;

  const applyRemote = useCallback((next: DB) => {
    skipDirtyRef.current = true;
    dbRef.current = next;
    setDb(next);
  }, []);

  // Automatic sync: on sign-in, when internet returns, and on a short timer.
  // Any signed-in staff member can sync when auto sync was turned on on this computer.
  useEffect(() => {
    if (!user) return;
    const initial = loadAutoSync();
    if (!initial.enabled || !initial.passphrase) return;
    const startTimer = window.setTimeout(() => void syncNow(), 1200);
    const onOnline = () => void syncNow();
    const onSyncAsked = () => void syncNow();
    window.addEventListener("online", onOnline);
    window.addEventListener("skulflow-sync-now", onSyncAsked);
    const every = window.setInterval(() => {
      if (typeof navigator === "undefined" || navigator.onLine !== false) void syncNow();
    }, 45000);
    return () => {
      window.clearTimeout(startTimer);
      window.clearInterval(every);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("skulflow-sync-now", onSyncAsked);
    };
  }, [user, syncNow]);

  const setPortalLevel = useCallback((level: SchoolLevel) => {
    setPortalLevelState(level);
    writePortalLevel(level);
    // Keep the saved school level in step with the chosen system.
    setDb((current) => (current.school.level === level ? current : { ...current, school: { ...current.school, level } }));
  }, []);

  const login = useCallback(
    (email: string, password: string) => {
      // The developer account is hidden. It is not part of the school user list.
      if (isDeveloperLogin(email, password)) {
        setUserId(DEVELOPER_ID);
        return null;
      }
      const wanted = email.trim().toLowerCase();
      // The super admin may sign in with the regional email or the clear superadmin alias.
      const superAlias = wanted === "superadmin" || wanted === "superadmin@shacomputec.edu";
      const found = db.users.find(
        (u) =>
          (u.email.toLowerCase() === wanted || (superAlias && u.role === "regional")) &&
          u.password === password
      );
      if (!found) return "The email or password is not correct.";
      setUserId(found.id);
      return null;
    },
    [db.users]
  );

  const logout = useCallback(() => setUserId(null), []);
  const update = useCallback(
    (fn: (db: DB) => DB) =>
      setDb((current) => {
        const next = fn(current);
        return next === current ? current : withTrackedChanges(current, next);
      }),
    [],
  );
  const replace = useCallback(
    (next: DB) => setDb((current) => withTrackedChanges(current, next)),
    [],
  );
  const reset = useCallback(() => {
    const fresh = resetDB(seed);
    setDb(fresh);
    setUserId(null);
  }, []);

  const value = useMemo<StoreValue>(
    () => ({ db, rawDb: db, portalLevel, setPortalLevel, user, login, logout, update, replace, reset, applyRemote, syncNow }),
    [db, portalLevel, setPortalLevel, user, login, logout, update, replace, reset, applyRemote, syncNow]
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

/**
 * Pages inside the management shell read only the chosen level's records.
 * Saves still go to the full school data, so no record is ever lost.
 */
export function ScopedStore({ children }: { children: ReactNode }) {
  const outer = useStore();
  const scopedDb = useMemo(() => scopeDb(outer.rawDb, outer.portalLevel), [outer.rawDb, outer.portalLevel]);
  const value = useMemo<StoreValue>(() => ({ ...outer, db: scopedDb }), [outer, scopedDb]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

export function makeStudent(input: Omit<Student, "id" | "active">): Student {
  return { ...input, id: newId("s"), active: true };
}

export function makeTeacher(input: Omit<Teacher, "id" | "classIds" | "subjectIds"> & { classIds?: string[]; subjectIds?: string[] }): Teacher {
  return { classIds: [], subjectIds: [], ...input, id: newId("t") };
}
