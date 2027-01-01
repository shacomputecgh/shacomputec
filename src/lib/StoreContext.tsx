import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { buildSeed } from "./seed";
import { loadDB, newId, resetDB, saveDB } from "./store";
import { readPortalLevel, scopeDb, writePortalLevel } from "./level";
import { DEVELOPER_ID, DEVELOPER_USER, isDeveloperLogin } from "./developer";
import { probeServerAI, setDeveloperAI } from "./shacomputec";
import { checkSyncInputs, loadAutoSync, pushCloud, saveAutoSync } from "./cloudSync";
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
}

const StoreContext = createContext<StoreValue | null>(null);
const seed = buildSeed();
const SESSION = "sunrise.session.v1";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => loadDB(seed));
  const [userId, setUserId] = useState<string | null>(() => localStorage.getItem(SESSION));
  const [portalLevel, setPortalLevelState] = useState<SchoolLevel>(
    () => readPortalLevel() ?? (db.school.level === "shs" ? "shs" : "basic")
  );

  useEffect(() => {
    saveDB(db);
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

  // The developer account uses live AI without a daily time limit.
  useEffect(() => {
    setDeveloperAI(user?.role === "developer");
  }, [user]);

  // Auto cloud save: after a change, upload the encrypted records to the online save.
  useEffect(() => {
    if (!user || (user.role !== "admin" && user.role !== "developer")) return;
    const initial = loadAutoSync();
    if (!initial.enabled || !initial.passphrase) return;
    const timer = window.setTimeout(() => {
      const cfg = loadAutoSync();
      if (!cfg.enabled || !cfg.passphrase || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
      if (checkSyncInputs(cfg.code, cfg.passphrase)) return;
      void pushCloud(db, cfg.code, cfg.passphrase, cfg.version, false).then((res) => {
        const latest = loadAutoSync();
        if (!latest.enabled) return;
        if (res.ok) {
          saveAutoSync({ ...latest, version: res.version ?? latest.version + 1, updatedAt: res.updatedAt ?? "", lastError: "" });
        } else {
          saveAutoSync({ ...latest, version: res.version ?? latest.version, lastError: res.error ?? "The online save failed." });
        }
      });
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [db, user]);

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
  const update = useCallback((fn: (db: DB) => DB) => setDb((current) => fn(current)), []);
  const replace = useCallback((next: DB) => setDb(next), []);
  const reset = useCallback(() => {
    const fresh = resetDB(seed);
    setDb(fresh);
    setUserId(null);
  }, []);

  const value = useMemo<StoreValue>(
    () => ({ db, rawDb: db, portalLevel, setPortalLevel, user, login, logout, update, replace, reset }),
    [db, portalLevel, setPortalLevel, user, login, logout, update, replace, reset]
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
