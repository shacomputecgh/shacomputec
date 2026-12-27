import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { buildSeed } from "./seed";
import { loadDB, newId, resetDB, saveDB } from "./store";
import { readPortalLevel, scopeDb, writePortalLevel } from "./level";
import { DEVELOPER_ID, DEVELOPER_USER, isDeveloperLogin } from "./developer";
import { probeServerAI, setDeveloperAI } from "./shacomputec";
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

  const setPortalLevel = useCallback((level: SchoolLevel) => {
    setPortalLevelState(level);
    writePortalLevel(level);
  }, []);

  const login = useCallback(
    (email: string, password: string) => {
      // The developer account is hidden. It is not part of the school user list.
      if (isDeveloperLogin(email, password)) {
        setUserId(DEVELOPER_ID);
        return null;
      }
      const found = db.users.find(
        (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.password === password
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
