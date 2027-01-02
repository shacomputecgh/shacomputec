import { useEffect, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { GRADE_NAMES, SHS_CORE_SUBJECTS, addShsClasses, baseClassName, classError, classLevelFor, displayClass, newId, sortClasses, studentsInClass, subjectsForClass } from "../lib/store";
import { Badge, Card, CardHead, Field, Modal, PageHead, plural } from "../components/ui";
import SettingsAI from "../components/SettingsAI";
import { SHS_PROGRAMMES, hasAdminAccess, idCardDesignForLevel } from "../lib/types";
import type { ClassLevel, PrintWatermark, School } from "../lib/types";

/** Elective subjects offered by each SHS programme. */
const PROGRAMME_ELECTIVES: Record<string, string[]> = {
  Science: ["phy", "chem", "bio", "emat"],
  Business: ["acc", "bus", "econ", "emat"],
  "General Arts": ["hist", "liteng", "gov", "geog", "crs"],
  "Technical & Vocational": ["td", "wood", "metal", "elec", "auto"],
  "Home Economics": ["food", "cloth", "gka", "bio"],
};
import { WATERMARK_MAX_OPACITY, WATERMARK_MIN_OPACITY, resolveWatermark } from "../lib/watermark";
import { activateLicense, isDeveloperDevice, readStoredLicense } from "../lib/license";
import { useLicenseState } from "../lib/useLicense";
import { loadSchoolIntegrations, saveSchoolIntegrations } from "../lib/integrations";
import { paystackMode, validateSchoolPaystack } from "../lib/schoolPaystack";
import { prepareImage } from "../lib/image";
import { checkSyncInputs, formatCloudSize, formatCloudTime, loadAutoSync, loadSyncCode, measureCloudFile, pullCloud, pushCloud, saveAutoSync } from "../lib/cloudSync";
import type { CloudFileSize } from "../lib/cloudSync";

export default function Settings() {
  const { db, rawDb, update, applyRemote, reset, user, portalLevel, syncNow } = useStore();
  const isAdmin = hasAdminAccess(user?.role);
  const isShs = portalLevel === "shs";
  const gradeOptions = GRADE_NAMES.filter((grade) => (isShs ? grade.startsWith("SHS") : !grade.startsWith("SHS")));
  const [autoState, setAutoState] = useState(() => loadAutoSync());
  const [syncCode, setSyncCode] = useState(() => loadSyncCode());
  const [syncPass, setSyncPass] = useState(() => loadAutoSync().passphrase);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncVersion, setSyncVersion] = useState(() => loadAutoSync().version);
  const [syncConflict, setSyncConflict] = useState(false);
  const [syncNote, setSyncNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  const [cloudSize, setCloudSize] = useState<CloudFileSize | null>(null);

  useEffect(() => {
    const refresh = () => {
      const latest = loadAutoSync();
      setAutoState(latest);
      setSyncVersion(latest.version);
    };
    const onNetwork = () => {
      setOnline(typeof navigator === "undefined" || navigator.onLine !== false);
      refresh();
    };
    window.addEventListener("skulflow-sync-updated", refresh);
    window.addEventListener("online", onNetwork);
    window.addEventListener("offline", onNetwork);
    return () => {
      window.removeEventListener("skulflow-sync-updated", refresh);
      window.removeEventListener("online", onNetwork);
      window.removeEventListener("offline", onNetwork);
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void measureCloudFile(rawDb)
        .then((info) => {
          if (live) setCloudSize(info);
        })
        .catch(() => {
          if (live) setCloudSize(null);
        });
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [rawDb, isAdmin]);

  const syncStatus = !online
    ? { tone: "gold" as const, text: autoState.enabled && autoState.pending ? "Offline · waiting to sync" : "Offline · saved here" }
    : autoState.lastError
      ? { tone: "red" as const, text: "Sync problem" }
      : autoState.enabled && autoState.pending
        ? { tone: "gold" as const, text: "Waiting to sync" }
        : autoState.enabled
          ? { tone: "green" as const, text: "Synced" }
          : { tone: "neutral" as const, text: "Auto sync off" };

  async function uploadCloud(force = false) {
    const problem = checkSyncInputs(syncCode, syncPass);
    if (problem) {
      setSyncNote({ ok: false, text: problem });
      return;
    }
    setSyncBusy(true);
    setSyncNote(null);
    const res = await pushCloud(rawDb, syncCode, syncPass, syncVersion, force);
    setSyncBusy(false);
    if (res.ok) {
      const nextVersion = res.version ?? syncVersion + 1;
      setSyncVersion(nextVersion);
      setSyncConflict(false);
      const latestAuto = loadAutoSync();
      if (latestAuto.enabled) {
        const nextAuto = { ...latestAuto, code: syncCode.trim(), passphrase: syncPass, version: nextVersion, updatedAt: res.updatedAt ?? "", lastError: "", pending: false, lastSyncAt: new Date().toISOString() };
        saveAutoSync(nextAuto);
        setAutoState(nextAuto);
      }
      setSyncNote({ ok: true, text: `Uploaded. The online save is version ${res.version ?? "?"} (${formatCloudTime(res.updatedAt)}). Other computers and the website will get it on their next sync.` });
      return;
    }
    if (typeof res.version === "number") setSyncVersion(res.version);
    if (autoState.enabled && !res.conflict) {
      const nextAuto = { ...autoState, lastError: res.error ?? "The online save failed." };
      saveAutoSync(nextAuto);
      setAutoState(nextAuto);
    }
    setSyncConflict(Boolean(res.conflict));
    setSyncNote({ ok: false, text: res.error ?? "The upload failed." });
  }

  async function downloadCloud() {
    const problem = checkSyncInputs(syncCode, syncPass);
    if (problem) {
      setSyncNote({ ok: false, text: problem });
      return;
    }
    if (!window.confirm("Download will replace all school records on this computer with the online save. Continue?")) return;
    setSyncBusy(true);
    setSyncNote(null);
    const res = await pullCloud(syncCode, syncPass, rawDb);
    setSyncBusy(false);
    if (res.ok && res.db) {
      applyRemote(res.db);
      const nextVersion = res.version ?? 0;
      setSyncVersion(nextVersion);
      const latestAuto = loadAutoSync();
      if (latestAuto.enabled) {
        const nextAuto = { ...latestAuto, code: syncCode.trim(), passphrase: syncPass, version: nextVersion, updatedAt: res.updatedAt ?? "", lastError: "", pending: false, lastSyncAt: new Date().toISOString() };
        saveAutoSync(nextAuto);
        setAutoState(nextAuto);
      }
      setSyncConflict(false);
      setSyncNote({ ok: true, text: `Downloaded. This computer now has the online records, version ${res.version ?? "?"} (${formatCloudTime(res.updatedAt)}).` });
      return;
    }
    setSyncNote({ ok: false, text: res.error ?? "The download failed." });
  }
  function turnOnAutoSync() {
    const problem = checkSyncInputs(syncCode, syncPass);
    if (problem) {
      setSyncNote({ ok: false, text: problem });
      return;
    }
    const nextAuto = { enabled: true, code: syncCode.trim(), passphrase: syncPass, version: syncVersion, updatedAt: autoState.updatedAt, lastError: "", pending: true, lastSyncAt: "" };
    saveAutoSync(nextAuto);
    setAutoState(nextAuto);
    setSyncNote({ ok: true, text: "Auto sync is on. Every change saves on this computer at once and uploads to the online copy when internet is available. A newer online copy also comes to this computer." });
    window.setTimeout(() => void syncNow(), 50);
  }

  function turnOffAutoSync() {
    const nextAuto = { ...autoState, enabled: false, lastError: "" };
    saveAutoSync(nextAuto);
    setAutoState(nextAuto);
    setSyncNote({ ok: true, text: "Auto sync is off. Records still save on this computer. You can upload and download by hand." });
  }

  const [paystackKey, setPaystackKey] = useState(() => loadSchoolIntegrations().paystackPublicKey);
  const [paystackSecret, setPaystackSecret] = useState(() => loadSchoolIntegrations().paystackSecretKey);
  const [savedPaystack, setSavedPaystack] = useState(() => {
    const saved = loadSchoolIntegrations();
    return { publicKey: saved.paystackPublicKey, secretKey: saved.paystackSecretKey };
  });
  const [paystackNote, setPaystackNote] = useState<{ ok: boolean; text: string } | null>(null);

  function savePaystack() {
    const publicKey = paystackKey.trim();
    const secretKey = paystackSecret.trim();
    const problem = validateSchoolPaystack(publicKey, secretKey);
    if (problem) {
      setPaystackNote({ ok: false, text: problem });
      return;
    }
    const finalSecret = publicKey ? secretKey : "";
    const mode = paystackMode(publicKey);
    const current = loadSchoolIntegrations();
    saveSchoolIntegrations({
      ...current,
      paystackPublicKey: publicKey,
      paystackSecretKey: finalSecret,
      updatedAt: new Date().toISOString(),
      updatedBy: user?.name ?? "Admin",
    });
    setPaystackKey(publicKey);
    setPaystackSecret(finalSecret);
    setSavedPaystack({ publicKey, secretKey: finalSecret });
    setPaystackNote({
      ok: true,
      text: publicKey
        ? finalSecret
          ? `Saved. This school uses its own Paystack ${mode} keys. Each school-fee payment is checked with Paystack before it is saved.`
          : `Saved. This school uses its own Paystack ${mode} public key. Add the secret key to check each payment with Paystack automatically.`
        : "Paystack is turned off. The saved keys were removed.",
    });
  }
  const [school, setSchool] = useState<School>(db.school);
  const wm = resolveWatermark(school);
  const [saved, setSaved] = useState(false);

  function setWatermark(patch: Partial<PrintWatermark>) {
    setSchool((current) => {
      const base = resolveWatermark(current);
      return {
        ...current,
        watermark: {
          enabled: base.enabled,
          kind: base.kind,
          text: current.watermark?.text ?? base.text,
          image: current.watermark?.image ?? "",
          opacity: base.opacity,
          ...patch,
        },
      };
    });
    setSaved(false);
    setError("");
  }
  const [confirmReset, setConfirmReset] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const defaultLevel: ClassLevel = isShs ? "SHS" : "Primary";
  const [form, setForm] = useState<{ name: string; stream: string; level: ClassLevel; fee: string; teacherId: string; programme: string; electives: string[] }>({
    name: "",
    stream: "",
    level: defaultLevel,
    fee: isShs ? "520" : "300",
    teacherId: db.teachers[0]?.id ?? "",
    programme: "",
    electives: [],
  });
  const shsForm = isShs && /^shs\b/i.test(form.name.trim());
  const electiveOptions = db.subjects.filter(
    (s) => s.bands?.includes("SHS") && !SHS_CORE_SUBJECTS.includes(s.id) && !s.id.startsWith("gh-") && s.id !== "fre" && s.id !== "arabic"
  );
  const [error, setError] = useState("");
  // Picks in the classes table wait here until the user presses Save.
  const [classDraft, setClassDraft] = useState<Record<string, { teacherId?: string; fee?: string }>>({});
  const [classNote, setClassNote] = useState("");
  const { license } = useLicenseState();
  const [licKey, setLicKey] = useState("");
  const [licScope, setLicScope] = useState(() => readStoredLicense()?.scopeId ?? db.school.name);
  const [licNote, setLicNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function activate() {
    const res = await activateLicense(licKey, licScope, undefined, { developer: user?.role === "developer" || isDeveloperDevice() });
    setLicNote({ ok: res.ok, text: res.message });
    if (res.ok) {
      setLicKey("");
      window.dispatchEvent(new Event("sunrise:license"));
    }
  }

  function save() {
    const name = school.name.trim();
    if (!name) {
      setError("Enter the school name.");
      setSaved(false);
      return;
    }
    setError("");
    update((current) => ({ ...current, school: { ...school, name } }));
    setSaved(true);
  }

  const teacherIdOf = (classId: string) =>
    classDraft[classId]?.teacherId ?? db.classes.find((c) => c.id === classId)?.teacherId ?? "";
  const feeOf = (classId: string) =>
    classDraft[classId]?.fee ?? String(db.classes.find((c) => c.id === classId)?.fee ?? 0);

  const classChanges = db.classes.filter((c) => {
    const draft = classDraft[c.id];
    if (!draft) return false;
    const teacherMoved = draft.teacherId !== undefined && draft.teacherId !== c.teacherId;
    const feeMoved = draft.fee !== undefined && Number(draft.fee) !== c.fee;
    return teacherMoved || feeMoved;
  });

  function addSeniorClasses() {
    setError("");
    setSaved(false);
    update((current) => addShsClasses({ ...current, school: { ...current.school, ...school, level: "shs" } }));
    setSchool((current) => ({ ...current, level: "shs" }));
  }

  function saveClasses() {
    if (!classChanges.length) return;
    for (const c of classChanges) {
      const raw = classDraft[c.id]?.fee;
      if (raw !== undefined) {
        const fee = Number(raw);
        if (raw.trim() === "" || !Number.isFinite(fee) || fee < 0) {
          setError(`Enter the term fee for ${displayClass(db, c)} as zero or more.`);
          setClassNote("");
          return;
        }
      }
    }
    setError("");
    update((current) => {
      let teachers = current.teachers;
      const classes = current.classes.map((c) => {
        const draft = classDraft[c.id];
        if (!draft) return c;
        if (draft.teacherId !== undefined && draft.teacherId !== c.teacherId) {
          teachers = teachers.map((t) => {
            const without = t.classIds.filter((id) => id !== c.id);
            return t.id === draft.teacherId ? { ...t, classIds: [...new Set([...without, c.id])] } : { ...t, classIds: without };
          });
        }
        const fee = draft.fee !== undefined ? Number(draft.fee) : c.fee;
        return { ...c, teacherId: draft.teacherId ?? c.teacherId, fee: fee > 0 ? fee : 0 };
      });
      return { ...current, classes, teachers };
    });
    setClassNote(`Saved ${classChanges.length} ${classChanges.length === 1 ? "class" : "classes"}.`);
    setClassDraft({});
  }

  function addClass() {
    const problem = classError(db, form.name, form.stream);
    if (problem) {
      setError(problem);
      return;
    }
    const fee = Number(form.fee);
    if (form.fee.trim() === "" || !Number.isFinite(fee) || fee < 0) {
      setError("Enter the term fee as zero or more.");
      return;
    }
    if (shsForm && !form.programme.trim()) {
      setError("Choose the SHS programme for this class.");
      return;
    }
    const classId = newId("cl");
    // Pick the stream and the name stays in one style: "KG 1" and stream D give "KG 1D".
    const name = form.stream ? `${baseClassName(form.name.trim())}${form.stream}` : form.name.trim();
    const level = classLevelFor(form.name, form.level);
    update((current) => {
      const nextDb = {
        ...current,
        classes: [
          ...current.classes,
          {
            id: classId,
            name,
            stream: form.stream || undefined,
            level,
            teacherId: form.teacherId,
            fee: fee > 0 ? fee : 0,
            programme: shsForm ? form.programme.trim() || undefined : undefined,
            electives: shsForm && form.electives.length ? form.electives : undefined,
          },
        ],
        teachers: current.teachers.map((t) =>
          t.id === form.teacherId ? { ...t, classIds: [...new Set([...t.classIds, classId])] } : t
        ),
      };
      // Give the class teacher an assignment for each class subject, so SHS SBA works at once.
      const assignments = form.teacherId
        ? subjectsForClass(nextDb, classId).map((subject) => ({ classId, subjectId: subject.id, teacherId: form.teacherId }))
        : [];
      return { ...nextDb, assignments: [...(nextDb.assignments ?? []), ...assignments] };
    });
    setAddOpen(false);
    setError("");
    setForm({ name: "", stream: "", level: defaultLevel, fee: isShs ? "520" : "300", teacherId: db.teachers[0]?.id ?? "", programme: "", electives: [] });
  }

  function removeClass(classId: string) {
    const classStudents = studentsInClass(db, classId);
    if (classStudents.length > 0) {
      setError(`Move the ${plural(classStudents.length, "pupil")} in this class before you delete it.`);
      return;
    }
    // Pupils who left still point to this class. Keep it so their record shows the class name.
    const alumni = db.students.filter((s) => s.classId === classId && !s.active).length;
    if (alumni > 0) {
      setError(`This class has ${plural(alumni, "former pupil")} on record. Keep the class so their records still show the class name.`);
      return;
    }
    update((current) => ({
      ...current,
      classes: current.classes.filter((c) => c.id !== classId),
      teachers: current.teachers.map((t) => ({ ...t, classIds: t.classIds.filter((id) => id !== classId) })),
      timetable: current.timetable.filter((e) => e.classId !== classId),
    }));
    setError("");
  }

  const previewName = form.stream ? `${baseClassName(form.name.trim())}${form.stream}` : form.name.trim();

  /* ---------------- AI settings helper ---------------- */

  function aiUpdateSchool(params: Record<string, unknown>): string {
    const next: School = { ...school };
    const changed: string[] = [];
    const textKeys = ["name", "motto", "address", "phone", "district", "region", "vacationDate", "nextTermDate", "academicYear"] as const;
    for (const key of textKeys) {
      const value = params[key];
      if (typeof value === "string") {
        const clean = value.trim();
        if (key === "name" && !clean) throw new Error("The school name cannot be empty.");
        (next as unknown as Record<string, unknown>)[key] = clean;
        changed.push(`${key} = ${clean || "(empty)"}`);
      }
    }
    if (params.term !== undefined) {
      const term = Number(params.term);
      if (![1, 2, 3].includes(term)) throw new Error("Term must be 1, 2 or 3.");
      next.term = term;
      changed.push(`term = ${term}`);
    }
    if (!changed.length) throw new Error("No school detail was given to change.");
    if (!next.name.trim()) throw new Error("The school name cannot be empty.");
    setSchool(next);
    update((current) => ({ ...current, school: { ...current.school, ...next, name: next.name.trim() } }));
    setSaved(true);
    setError("");
    return `School details saved: ${changed.join(", ")}.`;
  }

  function aiSetFee(params: Record<string, unknown>): string {
    const name = String(params.className ?? params.class ?? "").trim();
    const fee = Number(params.fee);
    if (!name) throw new Error("Say which class gets the new fee.");
    if (!Number.isFinite(fee) || fee < 0) throw new Error("The term fee must be zero or more.");
    const match = db.classes.find(
      (c) => c.id === name || displayClass(db, c).toLowerCase() === name.toLowerCase() || c.name.toLowerCase() === name.toLowerCase()
    );
    if (!match) throw new Error(`Class "${name}" was not found.`);
    update((current) => ({ ...current, classes: current.classes.map((c) => (c.id === match.id ? { ...c, fee } : c)) }));
    return `Term fee for ${displayClass(db, match)} is now GH₵ ${fee}.`;
  }

  function aiWatermark(params: Record<string, unknown>): string {
    const base = resolveWatermark(school);
    const kind = params.kind === "logo" || params.kind === "picture" || params.kind === "text" ? params.kind : base.kind;
    const opacity = params.opacity !== undefined ? Math.min(WATERMARK_MAX_OPACITY, Math.max(WATERMARK_MIN_OPACITY, Number(params.opacity) || base.opacity)) : base.opacity;
    const nextWm: PrintWatermark = {
      ...base,
      text: school.watermark?.text ?? base.text,
      image: school.watermark?.image ?? "",
      kind,
      opacity,
      enabled: typeof params.enabled === "boolean" ? params.enabled : base.enabled,
    };
    if (typeof params.text === "string") nextWm.text = params.text;
    const next: School = { ...school, watermark: nextWm };
    setSchool(next);
    update((current) => ({ ...current, school: { ...current.school, watermark: nextWm } }));
    setSaved(true);
    setError("");
    return `Print watermark is now ${nextWm.enabled ? `on (${nextWm.kind}, ${nextWm.opacity}% ink)` : "off"}.`;
  }

  function localSettings(text: string): string | null {
    const t = text.trim();
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?school name\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ name: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?motto\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ motto: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?(?:school\s+)?address\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ address: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?(?:school\s+)?phone\s+(?:number\s+)?(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ phone: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?district\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ district: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?region\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ region: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?academic year\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ academicYear: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?current term\s+(?:to|is)\s+([123])\b/i))) return aiUpdateSchool({ term: Number(m[1]) });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?term\s+(?:to|is)\s+([123])\b/i))) return aiUpdateSchool({ term: Number(m[1]) });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?vacation date\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ vacationDate: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?next term(?: begins| starts| date)?\s+(?:to|is)\s+(.+)$/i))) return aiUpdateSchool({ nextTermDate: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?(?:term\s+)?fee\s+(?:for\s+)?(.+?)\s+(?:to|is|=)\s*(?:gh₵|ghs|₵)?\s*([\d,.]+)$/i))) return aiSetFee({ className: m[1], fee: Number(m[2].replace(/,/g, "")) });
    if ((m = t.match(/^(?:turn\s+)?(on|off)\s+(?:the\s+)?(?:print\s+)?watermark$/i))) return aiWatermark({ enabled: m[1].toLowerCase() === "on" });
    if (/^watermark\s+(on|off)$/i.test(t)) return aiWatermark({ enabled: t.toLowerCase().endsWith("on") });
    if (/^add shs classes$/i.test(t)) {
      if (!isShs) return "This is the Basic system. Sign in to the SHS system to add SHS classes.";
      addSeniorClasses();
      return "SHS 1A to SHS 3C classes were added.";
    }
    return null;
  }

  function aiContext(): string {
    const { logo: _logo, watermark: _watermark, ...plain } = school;
    return JSON.stringify({
      system: isShs ? "Senior High School" : "Basic School",
      school: plain,
      watermark: { enabled: wm.enabled, kind: wm.kind, text: wm.text, opacity: wm.opacity },
      classes: db.classes.map((c) => ({ className: displayClass(db, c), level: c.level, fee: c.fee })),
    });
  }

  const aiActions = [
    {
      id: "update_school",
      description: "Change one or more school details and save them",
      params: '{"name"?:string,"motto"?:string,"address"?:string,"phone"?:string,"district"?:string,"region"?:string,"vacationDate"?:string,"nextTermDate"?:string,"academicYear"?:string,"term"?:1|2|3}',
      run: aiUpdateSchool,
    },
    {
      id: "set_class_fee",
      description: "Set the term fee for one class",
      params: '{"className":string,"fee":number}',
      run: aiSetFee,
    },
    {
      id: "set_watermark",
      description: "Turn the print watermark on or off, or change its style, words or ink strength",
      params: '{"enabled"?:boolean,"kind"?:"logo"|"picture"|"text","text"?:string,"opacity"?:number}',
      run: aiWatermark,
    },
    {
      id: "add_shs_classes",
      description: "Add SHS 1A to SHS 3C classes in the SHS system",
      run: () => {
        if (!isShs) throw new Error("This is the Basic system. SHS classes can be added only in the SHS system.");
        addSeniorClasses();
        return "SHS 1A to SHS 3C classes were added.";
      },
    },
  ];

  const navItems = [
    { id: "settings-school", label: "School details" },
    { id: "settings-classes", label: "Classes and fees" },
    ...(isAdmin ? [{ id: "settings-paystack", label: "Payments" }, { id: "settings-idcards", label: "ID cards" }] : []),
    { id: "settings-license", label: "License" },
    ...(isAdmin ? [{ id: "settings-cloud", label: "Cloud save" }] : []),
    { id: "settings-data", label: "Data" },
  ];
  function jumpTo(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      <PageHead title="Admin Settings" subtitle="School details, classes, fee amounts, license and data." />

      {error ? <div className="alert alert-error">{error}</div> : null}

      <SettingsAI
        area="Admin Settings"
        intro="Ask in plain words to change school details, term fees or the watermark. Changes are saved at once."
        getContext={aiContext}
        actions={aiActions}
        suggestions={[
          "Set current term to 2",
          "Change the school phone to 024 000 0000",
          "Set the fee for Primary 4A to 350",
          "Turn the watermark on",
        ]}
        local={localSettings}
      />

      <nav className="settings-nav no-print" aria-label="Settings sections">
        <span>Jump to</span>
        {navItems.map((item) => (
          <button key={item.id} type="button" onClick={() => jumpTo(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>

      <div className="grid grid-2">
        <Card id="settings-school">
          <CardHead title="School details" />
          <div className="card-body">
            <Field label="School name">
              <input value={school.name} onChange={(e) => setSchool({ ...school, name: e.target.value })} />
            </Field>
            <Field
              label="School level"
              hint="This follows the system you chose at sign-in. Sign out and choose the other system to switch."
            >
              <select value={isShs ? "shs" : "basic"} disabled>
                <option value="basic">Basic School (KG to Basic 9)</option>
                <option value="shs">Senior High School (SHS 1 to 3)</option>
              </select>
            </Field>
            {isShs && isAdmin ? (
              db.classes.some((c) => c.level === "SHS") ? (
                <div className="alert alert-info">SHS classes are ready in Class Management.</div>
              ) : (
                <div className="alert alert-info">
                  <div style={{ marginBottom: 8 }}>No SHS classes yet. Add SHS 1A to SHS 3C, with SHS subjects on the timetable.</div>
                  <button className="btn btn-sm" type="button" onClick={addSeniorClasses}>Add SHS classes</button>
                </div>
              )
            ) : null}
            <Field label="Motto">
              <input value={school.motto} onChange={(e) => setSchool({ ...school, motto: e.target.value })} />
            </Field>
            <Field label="Address">
              <input value={school.address} onChange={(e) => setSchool({ ...school, address: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input value={school.phone} onChange={(e) => setSchool({ ...school, phone: e.target.value })} />
            </Field>
            <div className="form-row">
              <Field label="District">
                <input value={school.district ?? ""} onChange={(e) => setSchool({ ...school, district: e.target.value })} />
              </Field>
              <Field label="Region">
                <input value={school.region ?? ""} onChange={(e) => setSchool({ ...school, region: e.target.value })} />
              </Field>
            </div>
            <div className="form-row">
              <Field label="Vacation date">
                <input value={school.vacationDate ?? ""} onChange={(e) => setSchool({ ...school, vacationDate: e.target.value })} placeholder="17 Dec 2026" />
              </Field>
              <Field label="Next term begins">
                <input value={school.nextTermDate ?? ""} onChange={(e) => setSchool({ ...school, nextTermDate: e.target.value })} placeholder="08 Jan 2027" />
              </Field>
            </div>
            <Field label="School logo" hint="The logo shows on the report sheet and can be used as the print watermark. It is shrunk before saving.">
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                {school.logo ? (
                  <img src={school.logo} alt="School logo" style={{ width: 54, height: 54, objectFit: "contain", border: "1px solid var(--line)", borderRadius: 10, background: "#fff" }} />
                ) : null}
                <input
                  type="file"
                  accept="image/*"
                  aria-label="School logo file"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setError("");
                    try {
                      const logo = await prepareImage(file, 320);
                      setSchool((current) => ({ ...current, logo }));
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Could not read that image.");
                    }
                    e.target.value = "";
                  }}
                />
                {school.logo ? (
                  <button className="btn btn-sm" onClick={() => setSchool({ ...school, logo: "" })}>Remove logo</button>
                ) : null}
              </div>
            </Field>
            <Field label="Print watermark" hint="Shows in light ink on the report sheet, admission forms and letters, staff record and every printed page or PDF. Choose the school logo or upload your own picture.">
              <div className="wm-editor">
                <label className="wm-check">
                  <input type="checkbox" checked={wm.enabled} onChange={(e) => setWatermark({ enabled: e.target.checked })} />
                  <span>Show the watermark on printed pages</span>
                </label>
                <div className="form-row">
                  <label className="wm-line">
                    <span>Watermark picture</span>
                    <select
                      value={wm.kind}
                      onChange={(e) => {
                        const kind = e.target.value as "logo" | "picture" | "text";
                        if (kind === "picture" && !wm.image && school.logo) {
                          // Start with the school logo, then let the admin choose another picture.
                          setWatermark({ kind: "picture", image: school.logo });
                          return;
                        }
                        setWatermark({ kind });
                      }}
                    >
                      <option value="logo" disabled={!school.logo}>
                        {school.logo ? "School logo" : "School logo (add a logo first)"}
                      </option>
                      <option value="picture">
                        {wm.image || school.logo ? "Uploaded picture" : "Uploaded picture (upload a picture below)"}
                      </option>
                      <option value="text">Words</option>
                    </select>
                  </label>
                  <label className="wm-line">
                    <span>Ink strength: {wm.opacity}%</span>
                    <input
                      type="range"
                      min={WATERMARK_MIN_OPACITY}
                      max={WATERMARK_MAX_OPACITY}
                      step={1}
                      value={wm.opacity}
                      onChange={(e) => setWatermark({ opacity: Number(e.target.value) })}
                    />
                  </label>
                </div>
                {wm.kind === "picture" ? (
                  <div className="actions" style={{ alignItems: "center" }}>
                    <label className="btn btn-sm" style={{ margin: 0 }}>
                      {wm.image ? "Change watermark picture" : "Upload watermark picture"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        style={{ display: "none" }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setError("");
                          try {
                            const image = await prepareImage(file, 720, 0.78);
                            setWatermark({ kind: "picture", image });
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Could not read that picture.");
                          }
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {wm.image ? (
                      <button
                        className="btn btn-sm"
                        type="button"
                        onClick={() => setWatermark({ kind: school.logo ? "logo" : "text", image: "" })}
                      >
                        Remove picture
                      </button>
                    ) : null}
                    <span className="muted" style={{ fontSize: 12 }}>PNG, JPG or WebP. The picture is shrunk before saving.</span>
                  </div>
                ) : null}
                {wm.kind === "text" ? (
                  <label className="wm-line">
                    <span>Watermark words</span>
                    <input
                      value={school.watermark?.text ?? ""}
                      placeholder={school.name}
                      onChange={(e) => setWatermark({ text: e.target.value })}
                    />
                  </label>
                ) : null}
                <div className="wm-preview" aria-hidden="true">
                  <div className="wm-preview-ink" style={{ opacity: wm.enabled ? wm.opacity / 100 : 0 }}>
                    {wm.kind !== "text" && wm.image ? <img src={wm.image} alt="" /> : <span>{wm.text}</span>}
                  </div>
                  <small>{wm.enabled ? "Preview on paper" : "Watermark is off"}</small>
                </div>
              </div>
            </Field>
            <div className="form-row">
              <Field label="Academic year">
                <input value={school.academicYear} onChange={(e) => setSchool({ ...school, academicYear: e.target.value })} />
              </Field>
              <Field label="Current term">
                <select value={school.term} onChange={(e) => setSchool({ ...school, term: Number(e.target.value) })}>
                  {[1, 2, 3].map((t) => (
                    <option key={t} value={t}>
                      Term {t}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {saved ? <div className="alert alert-info">School details saved.</div> : null}
            <div className="actions">
              <button className="btn btn-primary" onClick={save}>
                Save details
              </button>
            </div>
          </div>
        </Card>

        {isAdmin ? (
          <Card id="settings-paystack" style={{ alignSelf: "start" }}>
            <CardHead
              title="School fees payment · Your Paystack"
              action={
                <Badge tone={savedPaystack.publicKey ? (savedPaystack.secretKey ? "green" : "gold") : "amber"}>
                  {savedPaystack.publicKey
                    ? `Your key · ${paystackMode(savedPaystack.publicKey) === "live" ? "Live" : "Test"}`
                    : "Not set"}
                </Badge>
              }
            />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Only a school admin can set this. Use your school's own Paystack account. School fees and Staff Payroll
                Mobile Money payments use only the keys you enter here. Keys are saved on this computer only.
              </p>
              <Field label="Paystack public key" hint="Starts with pk_live_ or pk_test_. When saved, Paystack shows as a payment method on School fees and Quick Payment.">
                <input
                  value={paystackKey}
                  onChange={(e) => { setPaystackKey(e.target.value); setPaystackNote(null); }}
                  placeholder="pk_live_..."
                  autoComplete="off"
                />
              </Field>
              <Field label="Paystack secret key (optional)" hint="Starts with sk_live_ or sk_test_. When saved, each school-fee payment is checked with Paystack before the system records it. Staff Payroll also uses it to send salary Mobile Money payments through Paystack Transfers when Transfers is enabled on your Paystack account. Keep it on this computer only and never share it.">
                <input
                  type="password"
                  value={paystackSecret}
                  onChange={(e) => { setPaystackSecret(e.target.value); setPaystackNote(null); }}
                  placeholder="sk_live_..."
                  autoComplete="new-password"
                />
              </Field>
              {savedPaystack.publicKey ? (
                <p className="muted">
                  {savedPaystack.secretKey
                    ? "Payments are checked with Paystack before they are saved."
                    : "Add the secret key to check each payment with Paystack automatically."}
                </p>
              ) : null}
              {paystackNote ? <div className={`alert ${paystackNote.ok ? "alert-info" : "alert-error"}`}>{paystackNote.text}</div> : null}
              <div className="actions">
                <button className="btn btn-primary" onClick={savePaystack}>Save payment method</button>
              </div>
            </div>
          </Card>
        ) : null}

        {isAdmin ? (
          <Card id="settings-idcards" style={{ alignSelf: "start" }}>
            <CardHead title={isShs ? "SHS ID Card Design" : "Basic School ID Card Design"} />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Set the ID card look for {isShs ? "SHS students" : "Basic School pupils"}. Template: {idCardDesignForLevel(rawDb, portalLevel).template}. Size: {idCardDesignForLevel(rawDb, portalLevel).scale}%.
              </p>
              <button className="btn btn-primary" type="button" onClick={() => window.location.assign("/id-cards")}>
                Open ID Card Builder settings
              </button>
            </div>
          </Card>
        ) : null}

        <Card id="settings-data" style={{ alignSelf: "start" }}>
          <CardHead title="Data" />
          <div className="card-body">
            <p className="muted">All records are stored on this computer or browser. Clearing browser data removes them. Use Hybrid cloud save to share records with the website or another computer.</p>
            {confirmReset ? (
              <>
                <div className="alert alert-error">This deletes every change on this computer and restores the starting school records.</div>
                <div className="actions">
                  <button className="btn" onClick={() => setConfirmReset(false)}>
                    Keep data
                  </button>
                  <button className="btn btn-danger" onClick={reset}>
                    Yes, reset everything
                  </button>
                </div>
              </>
            ) : (
              <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>
                Reset all data
              </button>
            )}
          </div>
        </Card>

        {isAdmin ? (
          <Card id="settings-cloud" style={{ alignSelf: "start" }}>
            <CardHead
              title="Online save and auto sync · Desktop and website"
              action={<Badge tone={syncStatus.tone}>{syncStatus.text}</Badge>}
            />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                The online copy is the main school file for the website and the desktop app. Each computer also keeps a full copy so it works without internet. Records are locked with your passphrase on this device before upload. The server stores only locked text and cannot read it. Use the same sync code and passphrase on every computer. Pupil photos sync as separate small locked files and still show on report sheets and ID cards. Works the same for Basic School and SHS.
              </p>
              <Field label="Sync code" hint="At least 6 letters or numbers. It names your school's online save. Keep it the same everywhere.">
                <input
                  value={syncCode}
                  onChange={(e) => { setSyncCode(e.target.value); setSyncNote(null); setSyncConflict(false); }}
                  placeholder="For example your-school-name"
                  autoComplete="off"
                />
              </Field>
              <Field label="Passphrase" hint="At least 8 letters or numbers. Keep it secret. If you lose it, the online save cannot be opened again.">
                <input
                  type="password"
                  value={syncPass}
                  onChange={(e) => { setSyncPass(e.target.value); setSyncNote(null); setSyncConflict(false); }}
                  placeholder="Your secret passphrase"
                  autoComplete="new-password"
                />
              </Field>
              {syncNote ? <div className={`alert ${syncNote.ok ? "alert-info" : "alert-error"}`}>{syncNote.text}</div> : null}
              {autoState.enabled && autoState.lastError ? <div className="alert alert-error">Sync problem: {autoState.lastError} The records stay safe on this computer. The app tries again when internet returns, or press Sync now.</div> : null}
              {autoState.enabled && autoState.pending && !autoState.lastError ? <div className="alert alert-info">{online ? "This computer has changes waiting to upload. Syncing now…" : "You are offline. Changes are saved on this computer and will upload automatically when internet returns."}</div> : null}
              {autoState.enabled && (autoState.lastSyncAt || autoState.updatedAt) ? (
                <p className="muted">Online copy: version {autoState.version}{autoState.updatedAt ? ` (${formatCloudTime(autoState.updatedAt)})` : ""}. {autoState.lastSyncAt ? `Last checked: ${formatCloudTime(autoState.lastSyncAt)}.` : ""}</p>
              ) : null}
              {cloudSize ? (
                <div style={{ margin: "10px 0 14px" }}>
                  <p style={{ margin: "0 0 4px" }}>
                    <strong>Online file size:</strong> {formatCloudSize(cloudSize.blobSize)} of {formatCloudSize(cloudSize.limit)}
                    {cloudSize.fits ? ` · ${formatCloudSize(cloudSize.free)} free` : " · too large"}
                  </p>
                  <div aria-hidden="true" style={{ height: 8, borderRadius: 99, background: "var(--line)", overflow: "hidden" }}>
                    <div
                      style={{
                        height: "100%",
                        width: `${Math.min(100, Math.round((cloudSize.blobSize / cloudSize.limit) * 100))}%`,
                        background: cloudSize.fits ? "var(--green)" : "#c0392b",
                      }}
                    />
                  </div>
                  {cloudSize.pupilPhotos.count ? (
                    <p className="muted" style={{ margin: "6px 0 0", fontSize: 12 }}>
                      {cloudSize.pupilPhotos.count === 1 ? "1 pupil photo stays" : `${cloudSize.pupilPhotos.count} pupil photos stay`} in the records for report sheets and ID cards. They sync online as separate small locked files, so they do not fill the online file.
                    </p>
                  ) : null}
                  {cloudSize.pictures.length ? (
                    <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
                      Largest pictures inside the online file:{" "}
                      {cloudSize.pictures
                        .slice(0, 3)
                        .map((p) => `${p.label.toLowerCase()} (${p.count} ${p.count === 1 ? "picture" : "pictures"}, ${formatCloudSize(p.bytes)})`)
                        .join("; ")}
                      .
                    </p>
                  ) : null}
                  {!cloudSize.fits ? (
                    <div className="alert alert-error" style={{ marginTop: 8 }}>
                      The online file is too large to upload. Remove or shrink the pictures listed above, then try again. Pupil photos do not count here.
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="actions" style={{ marginTop: 0 }}>
                {autoState.enabled ? (
                  <>
                    <button className="btn btn-primary" type="button" disabled={syncBusy} onClick={() => { setSyncBusy(true); setSyncNote(null); void syncNow().finally(() => setSyncBusy(false)); }}>
                      {syncBusy ? "Syncing…" : "Sync now"}
                    </button>
                    <button className="btn" type="button" disabled={syncBusy} onClick={turnOffAutoSync}>Turn off auto sync</button>
                  </>
                ) : (
                  <button className="btn" type="button" disabled={syncBusy} onClick={turnOnAutoSync}>Turn on auto sync</button>
                )}
                <Badge tone={autoState.enabled ? "green" : "neutral"}>{autoState.enabled ? "Auto sync on" : "Auto sync off"}</Badge>
              </div>
              {syncConflict ? (
                <div className="alert alert-error">Uploading anyway will replace the online save with the records on this computer.</div>
              ) : null}
              <details className="sync-manual">
                <summary>Manual upload and download (only when needed)</summary>
                <p className="muted">With auto sync on you do not need these buttons. Upload sends this computer's records to the online copy. Download replaces the records on this computer with the online copy.</p>
                <div className="actions">
                  <button className="btn" disabled={syncBusy} onClick={() => uploadCloud(false)}>
                    Upload to cloud
                  </button>
                  <button className="btn" disabled={syncBusy} onClick={downloadCloud}>
                    Download and replace
                  </button>
                  {syncConflict ? (
                    <button className="btn btn-danger" disabled={syncBusy} onClick={() => uploadCloud(true)}>
                      Replace online copy
                    </button>
                  ) : null}
                </div>
              </details>
              <p className="muted" style={{ marginBottom: 0 }}>
                <strong>Offline and online guide:</strong> keep working when internet is off. The app saves every change on this computer. When internet returns, it uploads waiting changes and downloads newer online records. If another computer also saved while this one was offline, the app keeps both sets of records and this computer's changes win for the same record. Deletes also sync: a deleted record is removed on other computers, unless that computer edited the same record offline; then the offline edit is kept. The same steps apply in Basic School and SHS. See System Tutorials for the full guide.
              </p>
            </div>
          </Card>
        ) : null}

        <Card id="settings-license" style={{ alignSelf: "start" }}>
          <CardHead
            title="License and trial"
            action={
              <Badge tone={!license ? "neutral" : license.status === "active" ? "green" : license.status === "trial" ? "gold" : "red"}>
                {!license ? "Checking…" : license.status === "active" ? "Licensed" : license.status === "trial" ? `Trial · ${license.daysLeft} ${license.daysLeft === 1 ? "day" : "days"} left` : "Trial ended"}
              </Badge>
            }
          />
          <div className="card-body">
            {!license ? (
              <p className="muted">Checking the license on this computer…</p>
            ) : license.status === "active" ? (
              <p className="muted">
                {license.plan?.name} license for <strong>{license.license?.scopeId}</strong>. Valid until {license.license?.expiresAt}.
              </p>
            ) : license.status === "trial" ? (
              <p className="muted">Your trial ends on {license.trialEndsAt}. Enter a license key below at any time.</p>
            ) : (
              <div className="alert alert-error">The trial has ended. Enter a valid license key to unlock the system again.</div>
            )}
            <Field label="License / activation key">
              <textarea rows={2} value={licKey} onChange={(e) => setLicKey(e.target.value)} placeholder="SCC2-..." />
            </Field>
            <Field label="Key is for (exact name)" hint="Type the exact user, school, community, district or region name used when the key was bought.">
              <input value={licScope} onChange={(e) => setLicScope(e.target.value)} />
            </Field>
            {licNote ? <div className={`alert ${licNote.ok ? "alert-info" : "alert-error"}`}>{licNote.text}</div> : null}
            <div className="actions">
              <button className="btn btn-primary" onClick={() => void activate()}>Activate license key</button>
            </div>
          </div>
        </Card>

        <div className="col-span-2">
          <Card id="settings-classes">
            <CardHead
              title="Classes and fees"
              action={
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {classChanges.length ? <span className="muted">{classChanges.length} not saved</span> : null}
                  {classChanges.length ? (
                    <button className="btn btn-sm" onClick={() => { setClassDraft({}); setClassNote("Changes discarded."); }}>
                      Discard
                    </button>
                  ) : null}
                  <button className="btn btn-sm" onClick={() => { setError(""); setAddOpen(true); }}>
                    Add class
                  </button>
                  <button className="btn btn-sm btn-primary" onClick={saveClasses} disabled={!classChanges.length}>
                    Save
                    {classChanges.length ? ` (${classChanges.length})` : ""}
                  </button>
                </div>
              }
            />
            {classNote ? (
              <div className="card-body" style={{ paddingBottom: 0 }}>
                <div className="alert alert-info" onClick={() => setClassNote("")} role="button" style={{ cursor: "pointer", margin: 0 }}>
                  {classNote} <span className="muted">(click to close)</span>
                </div>
              </div>
            ) : null}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Level</th>
                    <th>Term fee (GH₵)</th>
                    <th>Class teacher</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {sortClasses(db.classes).map((c) => (
                    <tr key={c.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{displayClass(db, c)}</td>
                      <td>
                        <Badge tone="gold">{c.level}</Badge>
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          value={feeOf(c.id)}
                          style={{ width: 80 }}
                          aria-label={`Term fee for ${displayClass(db, c)}`}
                          onChange={(e) => setClassDraft({ ...classDraft, [c.id]: { ...classDraft[c.id], fee: e.target.value } })}
                        />
                      </td>
                      <td>
                        <select
                          value={teacherIdOf(c.id)}
                          aria-label={`Class teacher for ${displayClass(db, c)}`}
                          onChange={(e) => setClassDraft({ ...classDraft, [c.id]: { ...classDraft[c.id], teacherId: e.target.value } })}
                          style={{ minWidth: 150 }}
                        >
                          <option value="">Not assigned</option>
                          {db.teachers.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="num">
                        <button className="btn btn-sm btn-danger" onClick={() => removeClass(c.id)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>

      {addOpen ? (
        <Modal
          title="Add class"
          error={error}
          onClose={() => setAddOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setAddOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={addClass}>
                Add class
              </button>
            </>
          }
        >
          <Field label="Class Name *">
            <select value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus>
              <option value="">Choose a class</option>
              {gradeOptions.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
            </select>
          </Field>
          <Field
            label="Stream (optional)"
            hint="Choose a stream when a school runs multiple classes per grade (e.g. KG 1A, KG 1B, KG 1C, KG 1D)."
          >
            <select value={form.stream} onChange={(e) => setForm({ ...form, stream: e.target.value })}>
              <option value="">No stream</option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
              <option value="D">D</option>
            </select>
          </Field>
          {shsForm ? (
            <>
              <Field label="Programme *" hint="The SHS programme this class runs. The report and SBA pages use it.">
                <select
                  value={form.programme}
                  onChange={(e) => {
                    const programme = e.target.value;
                    const defaults = (PROGRAMME_ELECTIVES[programme] ?? []).filter((sid) => db.subjects.some((s) => s.id === sid));
                    setError("");
                    setForm({ ...form, programme, electives: defaults });
                  }}
                >
                  <option value="">Choose a programme</option>
                  {SHS_PROGRAMMES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </Field>
              <Field label="Elective subjects" hint="Core subjects are always added. Choose the electives for this class.">
                <div className="elective-grid">
                  {electiveOptions.map((subject) => (
                    <label key={subject.id} className="elective-pick">
                      <input
                        type="checkbox"
                        checked={form.electives.includes(subject.id)}
                        onChange={() =>
                          setForm({
                            ...form,
                            electives: form.electives.includes(subject.id)
                              ? form.electives.filter((x) => x !== subject.id)
                              : [...form.electives, subject.id],
                          })
                        }
                      />
                      <span>{subject.name}</span>
                    </label>
                  ))}
                </div>
              </Field>
            </>
          ) : null}
          <div className="alert alert-info">
            This class will be named <strong>{previewName || "—"}</strong>.
          </div>
          <Field label="Term fee (GH₵)">
            <input type="number" min={0} value={form.fee} onChange={(e) => setForm({ ...form, fee: e.target.value })} />
          </Field>
          <Field label="Class teacher">
            <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
              <option value="">Not assigned</option>
              {db.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
