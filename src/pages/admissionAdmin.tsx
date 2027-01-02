import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { draftAdmissionText } from "../lib/workAI";
import { importApprovedOnlineApplication } from "../lib/admissionImport";
import type { DB, User } from "../lib/types";
import { resolveWatermark } from "../lib/watermark";
import { Badge, Card, CardHead, PageHead } from "../components/ui";
import SettingsAI from "../components/SettingsAI";
import { AdmissionFormSheets, AdmissionRegisterSheets, SheetModal } from "../components/AdmissionSheets";
import { clearPublishKey, getPublishKey, setPublishKey, slugify, publishWebsite, buildPublicSite, loadPublishedWebsite } from "../lib/website";
import {
  ADMISSION_LEVEL_NAMES,
  ADMISSION_STATUSES,
  ADMISSION_UPLOAD_KINDS,
  addClassOption,
  adminAdmission,
  adminLoadAdmissions,
  adminLoadFullAdmissions,
  saveAdmissionsCsv,
  saveAdmissionsExcel,
  admissionSchoolInfo,
  admissionSlug,
  defaultAdmissionSettings,
  downloadAdmissionTemplate,
  formatAdmissionDate,
  formatAdmissionDateTime,
  formatBytes,
  levelConfig,
  loadAdmissionBackup,
  normalizeAdmissionSettings,
  readFileAsDataUrl,
  saveAdmissionBackup,
  saveBlob,
  todayISO,
} from "../lib/admissions";
import type {
  AdmissionApplication,
  AdmissionLevel,
  AdmissionLevelSettings,
  AdmissionSettings,
  AdmissionStatus,
  AdmissionSummary,
  UploadKind,
} from "../lib/admissions";

type Tab = "applications" | "documents" | "settings" | "template";
type MethodFilter = "all" | "online" | "manual";
type StatusFilter = "all" | AdmissionStatus;

function kindLabel(kind: UploadKind): string {
  return ADMISSION_UPLOAD_KINDS.find((k) => k.kind === kind)?.label || "Document";
}

function statusTone(status: AdmissionStatus): "amber" | "navy" | "gold" | "green" | "red" | "neutral" {
  if (status === "Approved") return "green";
  if (status === "Rejected") return "red";
  if (status === "Under Review") return "navy";
  if (status === "Corrections Requested") return "gold";
  if (status === "Waitlist") return "neutral";
  return "amber";
}

function base64ToBlob(mime: string, data: string): Blob {
  const clean = data.replace(/^data:[^,]*,/, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || "application/octet-stream" });
}

/* ------------------------------------------------------------------ */
/* Settings editor for one level                                      */
/* ------------------------------------------------------------------ */

function LevelSettingsEditor({
  settings,
  level,
  onChange,
  db,
  user,
}: {
  settings: AdmissionSettings;
  level: AdmissionLevel;
  onChange: (next: AdmissionLevelSettings) => void;
  db: DB;
  user?: User;
}) {
  const config = levelConfig(settings, level);
  const set = <K extends keyof AdmissionLevelSettings>(key: K, value: AdmissionLevelSettings[K]) => onChange({ ...config, [key]: value });
  const [aiBusy, setAiBusy] = useState<"" | "requirements" | "instructions" | "offerNote">("");
  const [aiMsg, setAiMsg] = useState("");

  async function aiWrite(kind: "requirements" | "instructions" | "offerNote") {
    setAiBusy(kind);
    setAiMsg("");
    const result = await draftAdmissionText(db, user ?? undefined, {
      level,
      kind,
      academicYear: config.academicYear,
      current: config[kind],
    });
    set(kind, result.value.text.trim());
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    const label = kind === "requirements" ? "Requirements" : kind === "instructions" ? "Instructions" : "Admission letter note";
    setAiMsg(`${label} written with ${engine}. Check it before you save settings.${warning}`);
    setAiBusy("");
  }

  function setClass(index: number, patch: Partial<{ name: string; capacity: number }>) {
    set(
      "classes",
      config.classes.map((c, i) => (i === index ? { ...c, ...patch } : c))
    );
  }

  function removeClass(index: number) {
    set(
      "classes",
      config.classes.filter((_, i) => i !== index)
    );
  }

  function setProgramme(index: number, patch: Partial<{ name: string; enabled: boolean; electives: string[] }>) {
    set(
      "programmes",
      config.programmes.map((p, i) => (i === index ? { ...p, ...patch } : p))
    );
  }

  return (
    <div className="adm-settings-level">
      <div className="adm-settings-head">
        <div>
          <h3>{ADMISSION_LEVEL_NAMES[level]} admissions</h3>
          <p className="muted">{level === "shs" ? "SHS 1 placement and SHS 2 and SHS 3 transfer applications." : "Nursery, KG 1, KG 2 and Basic 1 to Basic 9."}</p>
          <p className="muted" style={{ margin: "4px 0 0" }}>To lock or open online admissions at once, use the Admission portal bar at the top of this page. Then press Save settings to keep the other changes.</p>
        </div>
        <label className="adm-switch">
          <input type="checkbox" checked={config.open} onChange={(e) => set("open", e.target.checked)} />
          <span>{config.open ? "Open for online applications" : "Locked (closed)"}</span>
        </label>
      </div>
      {aiMsg ? <div className="alert alert-info" style={{ marginBottom: 10 }}>{aiMsg}</div> : null}
      <div className="adm-settings-grid">
        <label className="adm-a-field">
          <span>Academic year</span>
          <input value={config.academicYear} onChange={(e) => set("academicYear", e.target.value)} placeholder="2026/2027" />
        </label>
        <label className="adm-a-field">
          <span>Admission deadline</span>
          <input type="date" value={config.deadline} onChange={(e) => set("deadline", e.target.value)} />
          <em>Leave empty for no deadline. New applications stop after this date.</em>
        </label>
        <label className="adm-a-field">
          <span>Reporting date (admission letter)</span>
          <input type="date" value={config.reportingDate} onChange={(e) => set("reportingDate", e.target.value)} />
        </label>
        <label className="adm-a-field">
          <span>Reporting time</span>
          <input value={config.reportingTime} onChange={(e) => set("reportingTime", e.target.value)} placeholder="8:00 AM" />
        </label>
        <label className="adm-a-field wide">
          <span>Admission requirements (shown on the portal)</span>
          <textarea rows={4} value={config.requirements} onChange={(e) => set("requirements", e.target.value)} />
          <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={aiBusy !== ""} title="Write a requirements list for this level. Runs only when you click." onClick={() => void aiWrite("requirements")}>
            {aiBusy === "requirements" ? "Writing…" : "AI Write"}
          </button>
        </label>
        <label className="adm-a-field wide">
          <span>Application instructions (shown on the portal)</span>
          <textarea rows={4} value={config.instructions} onChange={(e) => set("instructions", e.target.value)} />
          <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={aiBusy !== ""} title="Write short application instructions. Runs only when you click." onClick={() => void aiWrite("instructions")}>
            {aiBusy === "instructions" ? "Writing…" : "AI Write"}
          </button>
        </label>
        <label className="adm-a-field wide">
          <span>Note on the admission letter</span>
          <textarea rows={2} value={config.offerNote} onChange={(e) => set("offerNote", e.target.value)} />
          <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={aiBusy !== ""} title="Write the note at the end of the admission letter. Runs only when you click." onClick={() => void aiWrite("offerNote")}>
            {aiBusy === "offerNote" ? "Writing…" : "AI Write"}
          </button>
        </label>
      </div>

      <div className="adm-subhead">Classes and capacity</div>
      <div className="adm-cap-table">
        <div className="adm-cap-row adm-cap-head">
          <span>Class</span>
          <span>Capacity (vacancies)</span>
          <span />
        </div>
        {config.classes.map((cls, i) => (
          <div className="adm-cap-row" key={i}>
            <input value={cls.name} placeholder="Class name" onChange={(e) => setClass(i, { name: e.target.value })} />
            <input
              type="number"
              min={0}
              value={cls.capacity}
              onChange={(e) => setClass(i, { capacity: Math.max(0, Number(e.target.value) || 0) })}
            />
            <button type="button" className="btn btn-sm" onClick={() => removeClass(i)}>
              Remove
            </button>
          </div>
        ))}
        <button type="button" className="btn btn-sm" onClick={() => onChange(addClassOption({ ...settings, [level]: config }, level)[level])}>
          + Add class
        </button>
        <p className="muted" style={{ margin: "6px 0 0" }}>Vacancies are the capacity minus approved applications for the class. Capacity 0 shows the class as open.</p>
      </div>

      {level === "shs" ? (
        <>
          <div className="adm-subhead">Core subjects (common to every programme)</div>
          <label className="adm-a-field wide">
            <span>One subject on each line</span>
            <textarea
              rows={3}
              value={config.coreSubjects.join("\n")}
              onChange={(e) => set("coreSubjects", e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))}
            />
          </label>
          <div className="adm-subhead">SHS programmes and elective courses</div>
          <p className="muted" style={{ marginTop: 0 }}>Switch off programmes the school does not offer. Edit the elective courses for each programme, one on each line.</p>
          <div className="adm-prog-list">
            {config.programmes.map((programme, i) => (
              <div className={`adm-prog-card${programme.enabled ? "" : " is-off"}`} key={i}>
                <div className="adm-prog-head">
                  <label className="adm-switch">
                    <input type="checkbox" checked={programme.enabled} onChange={(e) => setProgramme(i, { enabled: e.target.checked })} />
                    <span>{programme.enabled ? "Offered" : "Not offered"}</span>
                  </label>
                  <input
                    className="adm-prog-name"
                    value={programme.name}
                    onChange={(e) => setProgramme(i, { name: e.target.value })}
                    placeholder="Programme name"
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      set(
                        "programmes",
                        config.programmes.filter((_, index) => index !== i)
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
                <textarea
                  rows={Math.max(2, Math.min(6, programme.electives.length))}
                  value={programme.electives.join("\n")}
                  onChange={(e) => setProgramme(i, { electives: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })}
                  placeholder="One elective course on each line"
                />
              </div>
            ))}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => set("programmes", [...config.programmes, { name: "", enabled: true, electives: [] }])}
            >
              + Add programme
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Admin admission console                                            */
/* ------------------------------------------------------------------ */

export function AdmissionAdmin() {
  const store = useStore();
  const db = store.rawDb;
  const user = store.user;
  const slug = admissionSlug(db);
  const [keyTick, setKeyTick] = useState(0);
  const key = useMemo(() => getPublishKey(slug), [slug, keyTick]);
  const website = db.website;
  const published = Boolean(website?.published && slugify(website.slug || "") === slug);
  // A browser with the publish key can load the saved admissions, even if this copy
  // of the school website was not published on this computer.
  const ready = /^[a-f0-9]{16,128}$/.test(key);
  // The school website is already live on the server (checked without a key).
  const [remotePublished, setRemotePublished] = useState(false);
  const [checkingRemote, setCheckingRemote] = useState(false);
  const siteOnline = published || remotePublished;

  // Publish the website automatically the first time so admissions can be used.
  // If the address is already live on the server, do not claim it again: ask for
  // the publish key that belongs to it instead.
  useEffect(() => {
    if (ready || published || publishing || publishMsg || remotePublished || checkingRemote) return;
    let live = true;
    setCheckingRemote(true);
    void loadPublishedWebsite(slug).then((res) => {
      if (!live) return;
      setCheckingRemote(false);
      if (res.ok && res.site) {
        setRemotePublished(true);
        return;
      }
      void publishForAdmissions();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, published, slug]);

  async function publishForAdmissions() {
    setPublishing(true);
    setPublishMsg(null);
    try {
      const data = buildPublicSite({ ...db, website: { ...(db.website ?? {}), published: true } } as any);
      const res = await publishWebsite(data);
      if (!res.ok) {
        setPublishMsg({ ok: false, text: res.error || "Could not publish the website." });
        return;
      }
      setPublishMsg({ ok: true, text: "Website published. Admission management is now ready." });
      setKeyTick((n) => n + 1);
    } finally {
      setPublishing(false);
    }
  }

  const [tab, setTab] = useState<Tab>("applications");
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [apps, setApps] = useState<AdmissionSummary[]>([]);
  const [settings, setSettings] = useState<AdmissionSettings | null>(null);
  const settingsRef = useRef<AdmissionSettings | null>(null);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [openBusy, setOpenBusy] = useState<"" | AdmissionLevel>("");
  const [pastedKey, setPastedKey] = useState("");
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishMsg, setPublishMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newNotice, setNewNotice] = useState("");
  const knownRefsRef = useRef<Set<string> | null>(null);

  // Filters
  const [methodFilter, setMethodFilter] = useState<MethodFilter>("all");
  const [levelFilter, setLevelFilter] = useState<"all" | AdmissionLevel>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");

  // Detail
  const [detail, setDetail] = useState<AdmissionApplication | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [reviewStatus, setReviewStatus] = useState<AdmissionStatus>("Pending");
  const [reviewNote, setReviewNote] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewAiBusy, setReviewAiBusy] = useState(false);
  const [reviewAiMsg, setReviewAiMsg] = useState("");
  const [detailMsg, setDetailMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  // Export / print
  const [exportBusy, setExportBusy] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerRows, setRegisterRows] = useState<AdmissionApplication[]>([]);
  const [exportMsg, setExportMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Documents
  const [docBusy, setDocBusy] = useState("");
  const [docPreview, setDocPreview] = useState<{ name: string; mime: string; url: string } | null>(null);
  const docUrlRef = useRef("");

  // Template
  const [templateBusy, setTemplateBusy] = useState<"" | "basic" | "shs">("");
  const [templateMsg, setTemplateMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [templatePreview, setTemplatePreview] = useState<AdmissionLevel | null>(null);

  const loadAll = useCallback(async (includeSettings = true, options: { silent?: boolean } = {}) => {
    if (!ready) return;
    const silent = options.silent === true;
    if (!silent) {
      setLoading(true);
      setLoadError("");
    }
    const res = await adminLoadAdmissions(slug, key);
    if (!silent) setLoading(false);
    if (!res.ok) {
      if (silent) return;
      // The server refused this key for the website address. Drop the wrong key
      // from this browser so it stops sending it, then ask for the correct key.
      if (/(only the school office|wrong key|invalid key|not allowed|403|forbidden)/i.test(res.error || "")) {
        clearPublishKey(slug);
        setKeyTick((n) => n + 1);
      }
      const backup = loadAdmissionBackup(slug);
      if (backup && (backup.settings || backup.applications.length)) {
        setApps(backup.applications);
        knownRefsRef.current = new Set(backup.applications.map((a) => a.reference));
        const backupSettings = backup.settings ? normalizeAdmissionSettings(backup.settings) : null;
        if (includeSettings && backupSettings) {
          setSettings(backupSettings);
          setSettingsSaved(true);
          setSettingsDirty(false);
        }
        setLoaded(true);
        setLoadError(
          `${res.error || "Could not load admissions. Check your internet connection and try again."} Showing the last saved copy from this browser (${formatAdmissionDateTime(backup.savedAt)}). Press Refresh to load the server copy again.`
        );
        return;
      }
      setLoadError(res.error || "Could not load admissions. Check your internet connection and try again.");
      return;
    }
    const list = res.applications || [];
    const known = knownRefsRef.current;
    if (known) {
      const fresh = list.filter((a) => !known.has(a.reference));
      if (fresh.length) {
        const basic = fresh.filter((a) => a.level !== "shs").length;
        const shs = fresh.length - basic;
        const parts: string[] = [];
        if (basic) parts.push(`${basic} Basic School`);
        if (shs) parts.push(`${shs} Senior High School`);
        setNewNotice(
          `${fresh.length} new online application${fresh.length === 1 ? "" : "s"} arrived (${parts.join(", ")}) and ${fresh.length === 1 ? "is" : "are"} waiting for review. An applicant enters Student Management only after you approve the application.`
        );
      }
    }
    knownRefsRef.current = new Set(list.map((a) => a.reference));
    setApps(list);
    if (includeSettings) {
      if (res.settings) {
        setSettings(res.settings);
        setSettingsSaved(true);
        setSettingsDirty(false);
      } else {
        setSettings(defaultAdmissionSettings(db));
        setSettingsSaved(false);
        setSettingsDirty(true);
      }
    }
    saveAdmissionBackup(slug, res.settings ?? null, list);
    setLoaded(true);
    if (!silent) setLoadError("");
  }, [ready, slug, key, db]);

  useEffect(() => {
    if (ready) void loadAll();
  }, [ready, loadAll]);

  // Approved online forms import into Student Management on their own.
  // Pending forms stay in Admission Management until an admin approves them.
  const importBusyRef = useRef(false);
  useEffect(() => {
    if (!ready || !loaded) return;
    const approved = apps.filter((a) => a.status === "Approved" && a.method === "online");
    if (!approved.length) return;
    const existing = new Set(db.students.map((s) => s.admissionNo.trim().toLowerCase()));
    if (!approved.some((a) => !existing.has(a.reference.toLowerCase()))) return;
    if (importBusyRef.current) return;
    importBusyRef.current = true;
    void (async () => {
      try {
        const res = await adminLoadFullAdmissions(slug, key);
        if (res.ok && res.applications) {
          store.update((current) => {
            let next = current;
            for (const app of res.applications || []) {
              next = importApprovedOnlineApplication(next, app).db;
            }
            return next;
          });
        }
      } finally {
        importBusyRef.current = false;
      }
    })();
  }, [ready, loaded, apps, db.students, slug, key, store]);

  // New online forms show up on their own while this page is open.
  // They stay in Admission Management until an admin approves them.
  useEffect(() => {
    if (!ready || !loaded) return;
    const check = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      void loadAll(false, { silent: true });
    };
    const timer = window.setInterval(check, 12000);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ready, loaded, loadAll]);

  useEffect(() => {
    return () => {
      if (docUrlRef.current) URL.revokeObjectURL(docUrlRef.current);
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (formOpen || registerOpen || templatePreview) return;
      if (docPreview) {
        setDocPreview(null);
        return;
      }
      if (detail || detailBusy || detailError) closeDetail();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, detailBusy, detailError, docPreview, formOpen, registerOpen, templatePreview]);

  const stats = useMemo(() => {
    const byStatus: Record<string, number> = {};
    let online = 0;
    let manual = 0;
    let basic = 0;
    let shs = 0;
    for (const app of apps) {
      byStatus[app.status] = (byStatus[app.status] || 0) + 1;
      if (app.method === "online") online += 1;
      else manual += 1;
      if (app.level === "shs") shs += 1;
      else basic += 1;
    }
    return { total: apps.length, byStatus, online, manual, basic, shs };
  }, [apps]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return apps.filter((app) => {
      if (methodFilter !== "all" && app.method !== methodFilter) return false;
      if (levelFilter !== "all" && app.level !== levelFilter) return false;
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (needle) {
        const hay = `${app.reference} ${app.name} ${app.phone} ${app.className} ${app.programme}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [apps, methodFilter, levelFilter, statusFilter, query]);

  const allDocs = useMemo(() => {
    const rows: { app: AdmissionSummary; doc: AdmissionSummary["docs"][number] }[] = [];
    for (const app of apps) for (const doc of app.docs) rows.push({ app, doc });
    return rows;
  }, [apps]);

  const actor = user?.name || "School office";

  function refreshSummaries() {
    return loadAll(false, { silent: true });
  }

  /** Full applications that match the current filters. */
  async function loadForExport(): Promise<{ list: AdmissionApplication[]; settings: AdmissionSettings | null } | null> {
    if (exportBusy) return null;
    setExportBusy(true);
    setExportMsg(null);
    const res = await adminLoadFullAdmissions(slug, key);
    setExportBusy(false);
    if (!res.ok || !res.applications) {
      setExportMsg({ ok: false, text: res.error || "Could not load the applications for export." });
      return null;
    }
    const needle = query.trim().toLowerCase();
    const list = res.applications.filter((app) => {
      if (methodFilter !== "all" && app.method !== methodFilter) return false;
      if (levelFilter !== "all" && app.level !== levelFilter) return false;
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (needle) {
        const hay = `${app.reference} ${app.name} ${app.phone} ${app.className} ${typeof app.data?.programme === "string" ? app.data.programme : ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    return { list, settings: res.settings ?? settings };
  }

  function filterNote(): string {
    const parts: string[] = [];
    if (methodFilter !== "all") parts.push(methodFilter === "online" ? "Online applications" : "Manual uploads");
    if (levelFilter !== "all") parts.push(ADMISSION_LEVEL_NAMES[levelFilter]);
    if (statusFilter !== "all") parts.push(statusFilter);
    if (query.trim()) parts.push(`Search: ${query.trim()}`);
    return parts.join(" · ") || "All applications";
  }

  function exportStamp(): string {
    return new Date().toISOString().slice(0, 10);
  }

  async function exportExcel() {
    const got = await loadForExport();
    if (!got) return;
    if (!got.list.length) {
      setExportMsg({ ok: false, text: "No application matches these filters. Nothing to export." });
      return;
    }
    saveAdmissionsExcel(`admissions-${slug}-${exportStamp()}.xlsx`, settings?.school.name || slug, got.list);
    setExportMsg({ ok: true, text: `${got.list.length} application${got.list.length === 1 ? "" : "s"} saved in Excel format (.xlsx). Open it in Excel, WPS Office or Google Sheets.` });
  }

  async function exportCsv() {
    const got = await loadForExport();
    if (!got) return;
    if (!got.list.length) {
      setExportMsg({ ok: false, text: "No application matches these filters. Nothing to export." });
      return;
    }
    saveAdmissionsCsv(`admissions-${slug}-${exportStamp()}.csv`, got.list);
    setExportMsg({ ok: true, text: `${got.list.length} application${got.list.length === 1 ? "" : "s"} saved as CSV. Excel opens CSV files directly.` });
  }

  async function openRegister() {
    const got = await loadForExport();
    if (!got) return;
    setRegisterRows(got.list);
    setRegisterOpen(true);
  }

  async function openDetail(reference: string) {
    setDetailError("");
    setDetailMsg(null);
    setDetailBusy(true);
    setDetail(null);
    const res = await adminAdmission<{ application?: AdmissionApplication }>(slug, key, { action: "get", reference });
    setDetailBusy(false);
    if (!res.ok || !res.application) {
      setDetailError(res.error || "Could not open the application.");
      return;
    }
    setDetail(res.application);
    setReviewStatus(res.application.status);
    setReviewNote(res.application.correction || "");
    setReviewAiMsg("");
  }

  async function writeReviewNote() {
    if (!detail) return;
    setReviewAiBusy(true);
    setReviewAiMsg("");
    const result = await draftAdmissionText(db, user ?? undefined, {
      level: detail.level,
      kind: "reviewNote",
      status: reviewStatus,
      current: reviewNote,
      applicant: detail.name,
    });
    setReviewNote(result.value.text);
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setReviewAiMsg(`Draft written with ${engine}. Check it before you save the review.${warning}`);
    setReviewAiBusy(false);
  }

  async function saveReview() {
    if (!detail || reviewBusy) return;
    setDetailMsg(null);
    if (reviewStatus === "Corrections Requested" && !reviewNote.trim()) {
      setDetailMsg({ ok: false, text: "Write what the applicant must correct." });
      return;
    }
    setReviewBusy(true);
    const res = await adminAdmission<{ status?: AdmissionStatus }>(slug, key, {
      action: "review",
      reference: detail.reference,
      status: reviewStatus,
      note: reviewNote.trim(),
      actor,
    });
    setReviewBusy(false);
    if (!res.ok) {
      setDetailMsg({ ok: false, text: res.error || "Could not save the review." });
      return;
    }
    let importNote = "";
    if (reviewStatus === "Approved" && detail.method === "online") {
      const result = importApprovedOnlineApplication(db, { ...detail, status: "Approved" });
      if (result.added) {
        store.update((current) => importApprovedOnlineApplication(current, { ...detail, status: "Approved" }).db);
      }
      importNote = ` ${result.message}`;
    }
    setDetailMsg({ ok: true, text: `Application marked ${reviewStatus}.${importNote}` });
    await refreshSummaries();
    const again = await adminAdmission<{ application?: AdmissionApplication }>(slug, key, { action: "get", reference: detail.reference });
    if (again.ok && again.application) {
      setDetail(again.application);
      setReviewStatus(again.application.status);
      setReviewNote(again.application.correction || "");
    }
  }

  async function verifyDoc(reference: string, docId: string, verified: boolean) {
    if (docBusy) return;
    setDocBusy(docId);
    setDetailMsg(null);
    const res = await adminAdmission<{ docs?: AdmissionApplication["docs"] }>(slug, key, {
      action: "verify-doc",
      reference,
      docId,
      verified,
      actor,
    });
    setDocBusy("");
    if (!res.ok) {
      if (detail) setDetailMsg({ ok: false, text: res.error || "Could not save the document check." });
      return;
    }
    if (detail && detail.reference === reference && res.docs) {
      setDetail({ ...detail, docs: res.docs });
    }
    await refreshSummaries();
  }

  async function openDoc(reference: string, docId: string) {
    if (docBusy) return;
    setDocBusy(docId);
    setDetailMsg(null);
    const res = await adminAdmission<{ name?: string; mime?: string; data?: string }>(slug, key, { action: "doc", reference, docId });
    setDocBusy("");
    if (!res.ok || !res.data) {
      if (detail) setDetailMsg({ ok: false, text: res.error || "Could not open the file." });
      else setLoadError(res.error || "Could not open the file.");
      return;
    }
    const mime = res.mime || "application/octet-stream";
    const blob = base64ToBlob(mime, res.data);
    if (docUrlRef.current) URL.revokeObjectURL(docUrlRef.current);
    const url = URL.createObjectURL(blob);
    docUrlRef.current = url;
    setDocPreview({ name: res.name || "document", mime, url });
  }

  async function downloadDoc(reference: string, docId: string, name: string) {
    if (docBusy) return;
    setDocBusy(docId);
    const res = await adminAdmission<{ name?: string; mime?: string; data?: string }>(slug, key, { action: "doc", reference, docId });
    setDocBusy("");
    if (!res.ok || !res.data) {
      setDetailMsg({ ok: false, text: res.error || "Could not download the file." });
      return;
    }
    saveBlob(base64ToBlob(res.mime || "application/octet-stream", res.data), res.name || name);
  }

  /** Settings cleaned and ready to save on the server. */
  function cleanedSettings(source: AdmissionSettings): AdmissionSettings {
    const cleanedBasic = {
      ...source.basic,
      classes: source.basic.classes.map((c) => ({ name: c.name.trim(), capacity: Math.max(0, Number(c.capacity) || 0) })).filter((c) => c.name),
    };
    const cleanedShs = {
      ...source.shs,
      classes: source.shs.classes.map((c) => ({ name: c.name.trim(), capacity: Math.max(0, Number(c.capacity) || 0) })).filter((c) => c.name),
      programmes: source.shs.programmes
        .map((p) => ({ name: p.name.trim(), enabled: p.enabled, electives: p.electives.map((s) => s.trim()).filter(Boolean) }))
        .filter((p) => p.name),
    };
    return {
      ...source,
      school: admissionSchoolInfo(db),
      watermark: resolveWatermark(db.school),
      basic: cleanedBasic,
      shs: cleanedShs,
      maxFileMb: Math.min(8, Math.max(1, Number(source.maxFileMb) || 4)),
    };
  }

  async function setLevelOpen(level: AdmissionLevel, open: boolean) {
    if (!settings || openBusy || saving) return;
    setMsg(null);
    setOpenBusy(level);
    try {
      const nextSettings = cleanedSettings(settings);
      nextSettings[level] = { ...nextSettings[level], open };
      const res = await adminAdmission<{ settings?: unknown }>(slug, key, { action: "save-settings", settings: nextSettings });
      if (!res.ok) {
        setMsg({ ok: false, text: res.error || "Could not change the admission status. Check your internet connection and try again." });
        return;
      }
      const next = normalizeAdmissionSettings(res.settings) || nextSettings;
      setSettings(next);
      setSettingsSaved(true);
      setSettingsDirty(false);
      saveAdmissionBackup(slug, next, apps);
      const config = levelConfig(next, level);
      if (!open) {
        setMsg({
          ok: true,
          text: `${ADMISSION_LEVEL_NAMES[level]} admissions are locked (closed). New online applications are stopped at once. Existing applications are not changed.`,
        });
        return;
      }
      if (config.deadline && todayISO() > config.deadline) {
        setMsg({
          ok: false,
          text: `${ADMISSION_LEVEL_NAMES[level]} admissions are switched on, but the deadline (${formatAdmissionDate(config.deadline)}) has passed. Parents still cannot apply. Change or remove the deadline in Settings.`,
        });
        return;
      }
      setMsg({ ok: true, text: `${ADMISSION_LEVEL_NAMES[level]} admissions are open. Parents can send new applications now.` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not change the admission status. Try again." });
    } finally {
      setOpenBusy("");
    }
  }

  async function saveSettings() {
    if (!settings || saving) return;
    setMsg(null);
    setSaving(true);
    try {
      const payload = cleanedSettings(settings);
      for (const [label, list] of [
        ["Basic School", payload.basic.classes],
        ["Senior High School", payload.shs.classes],
      ] as const) {
        if (!list.length) {
          setMsg({ ok: false, text: `${label} needs at least one class.` });
          return;
        }
        const names = list.map((c) => c.name.toLowerCase());
        if (new Set(names).size !== names.length) {
          setMsg({ ok: false, text: `${label} has two classes with the same name. Use a different name for each class.` });
          return;
        }
      }
      const res = await adminAdmission<{ settings?: unknown }>(slug, key, { action: "save-settings", settings: payload });
      if (!res.ok) {
        setMsg({ ok: false, text: res.error || "Could not save the admission settings." });
        return;
      }
      const next = normalizeAdmissionSettings(res.settings) || payload;
      setSettings(next);
      setSettingsSaved(true);
      setSettingsDirty(false);
      saveAdmissionBackup(slug, next, apps);
      setMsg({ ok: true, text: "Admission settings saved on the school server. The public admission portal uses them now." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not save the admission settings." });
    } finally {
      setSaving(false);
    }
  }

  /** Save a full settings object from the AI helper, then show the result. */
  async function applyAiSettings(nextSettings: AdmissionSettings, successText: string): Promise<string> {
    const payload = cleanedSettings(nextSettings);
    for (const [label, list] of [
      ["Basic School", payload.basic.classes],
      ["Senior High School", payload.shs.classes],
    ] as const) {
      if (!list.length) throw new Error(`${label} needs at least one class.`);
      const names = list.map((c) => c.name.toLowerCase());
      if (new Set(names).size !== names.length) throw new Error(`${label} has two classes with the same name. Use a different name for each class.`);
    }
    const res = await adminAdmission<{ settings?: unknown }>(slug, key, { action: "save-settings", settings: payload });
    if (!res.ok) throw new Error(res.error || "Could not save the admission settings.");
    const savedNext = normalizeAdmissionSettings(res.settings) || payload;
    settingsRef.current = savedNext;
    setSettings(savedNext);
    setSettingsSaved(true);
    setSettingsDirty(false);
    saveAdmissionBackup(slug, savedNext, apps);
    setMsg({ ok: true, text: successText });
    return successText;
  }

  function aiLevelName(value: unknown): AdmissionLevel | "all" {
    const text = String(value ?? "").trim().toLowerCase();
    if (text === "basic" || text === "basic school") return "basic";
    if (text === "shs" || text === "senior high" || text === "senior high school") return "shs";
    if (text === "all" || text === "both") return "all";
    throw new Error("Say basic, shs or all.");
  }

  function aiIsoDate(text: string): string {
    const t = text.trim();
    if (!t) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    const m = t.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    throw new Error("Use a date in the form 2026-12-31.");
  }

  async function aiSetOpen(params: Record<string, unknown>): Promise<string> {
    const base = settingsRef.current;
    if (!base) throw new Error("Admission settings are not loaded yet.");
    const which = aiLevelName(params.level);
    const open = Boolean(params.open);
    const next: AdmissionSettings = { ...base, basic: { ...base.basic }, shs: { ...base.shs } };
    if (which === "basic" || which === "all") next.basic = { ...next.basic, open };
    if (which === "shs" || which === "all") next.shs = { ...next.shs, open };
    const label = which === "all" ? "Basic and SHS" : ADMISSION_LEVEL_NAMES[which];
    const past = open
      ? (which === "basic" || which === "all" ? next.basic.deadline : "") && todayISO() > next.basic.deadline
        ? " The Basic deadline has passed, so parents still cannot apply until it is changed."
        : ""
      : "";
    const pastShs = open && which !== "basic" && next.shs.deadline && todayISO() > next.shs.deadline
      ? " The SHS deadline has passed, so parents still cannot apply until it is changed."
      : "";
    return applyAiSettings(next, `${label} admissions are now ${open ? "open" : "closed"}.${past}${pastShs}`);
  }

  async function aiUpdateLevel(params: Record<string, unknown>): Promise<string> {
    const base = settingsRef.current;
    if (!base) throw new Error("Admission settings are not loaded yet.");
    const level = aiLevelName(params.level);
    if (level === "all") throw new Error("Say basic or shs for this change.");
    const config = { ...base[level] };
    const changed: string[] = [];
    const fields = ["academicYear", "deadline", "reportingDate", "reportingTime", "requirements", "instructions", "offerNote"] as const;
    for (const key of fields) {
      if (typeof params[key] !== "string") continue;
      let value = String(params[key]).trim();
      if (key === "deadline" || key === "reportingDate") value = aiIsoDate(value);
      (config as unknown as Record<string, string>)[key] = value;
      changed.push(key);
    }
    if (!changed.length) throw new Error("No admission setting was given to change.");
    const next: AdmissionSettings = { ...base, [level]: config };
    return applyAiSettings(next, `${ADMISSION_LEVEL_NAMES[level]} settings saved: ${changed.join(", ")}. Changes are live on the admission portal now.`);
  }

  async function aiSetCapacity(params: Record<string, unknown>): Promise<string> {
    const base = settingsRef.current;
    if (!base) throw new Error("Admission settings are not loaded yet.");
    const level = aiLevelName(params.level);
    if (level === "all") throw new Error("Say basic or shs for capacity.");
    const className = String(params.className ?? params.class ?? "").trim();
    const capacity = Math.max(0, Number(params.capacity) || 0);
    if (!className) throw new Error("Say the class name.");
    const match = base[level].classes.find((c) => c.name.toLowerCase() === className.toLowerCase());
    if (!match) throw new Error(`Class "${className}" was not found in ${ADMISSION_LEVEL_NAMES[level]}.`);
    const config = { ...base[level], classes: base[level].classes.map((c) => (c.name === match.name ? { ...c, capacity } : c)) };
    const next: AdmissionSettings = { ...base, [level]: config };
    return applyAiSettings(next, `${match.name} capacity is now ${capacity}. Vacancies are capacity minus approved applications.`);
  }

  async function aiSetProgramme(params: Record<string, unknown>): Promise<string> {
    const base = settingsRef.current;
    if (!base) throw new Error("Admission settings are not loaded yet.");
    const name = String(params.programme ?? "").trim();
    if (!name) throw new Error("Say the programme name.");
    const match = base.shs.programmes.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!match) throw new Error(`Programme "${name}" was not found.`);
    const enabled = typeof params.enabled === "boolean" ? params.enabled : true;
    const next: AdmissionSettings = {
      ...base,
      shs: { ...base.shs, programmes: base.shs.programmes.map((p) => (p.name === match.name ? { ...p, enabled } : p)) },
    };
    return applyAiSettings(next, `${match.name} programme is now ${enabled ? "offered" : "not offered"} on the SHS admission portal.`);
  }

  async function aiSetMaxFile(params: Record<string, unknown>): Promise<string> {
    const base = settingsRef.current;
    if (!base) throw new Error("Admission settings are not loaded yet.");
    const mb = Math.min(8, Math.max(1, Number(params.mb ?? params.maxFileMb ?? params.size) || 0));
    if (!mb) throw new Error("Give a size between 1 and 8 MB.");
    const next: AdmissionSettings = { ...base, maxFileMb: mb };
    return applyAiSettings(next, `Upload file size limit is now ${mb} MB per file.`);
  }

  function localAdmission(text: string): string | Promise<string> | null {
    const t = text.trim();
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^(open|close|lock)\s+(?:the\s+)?(basic|shs|senior high(?: school)?|all)(?:\s+(?:admission|admissions|admission portal))?$/i))) {
      const levelText = m[2].toLowerCase();
      const level = levelText === "basic" ? "basic" : levelText === "all" ? "all" : "shs";
      return aiSetOpen({ level, open: m[1].toLowerCase() === "open" });
    }
    if ((m = t.match(/^(?:set\s+|change\s+)?(basic|shs|senior high(?: school)?)\s+(?:admission\s+)?deadline\s+(?:to|is)\s+(.+)$/i))) {
      return aiUpdateLevel({ level: m[1], deadline: m[2] });
    }
    if ((m = t.match(/^(?:set\s+|change\s+)?(basic|shs|senior high(?: school)?)\s+academic year\s+(?:to|is)\s+(.+)$/i))) {
      return aiUpdateLevel({ level: m[1], academicYear: m[2] });
    }
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?max(?:imum)?\s+(?:upload\s+)?file\s+size\s+(?:limit\s+)?(?:to|is)?\s*(\d+)\s*mb$/i))) {
      return aiSetMaxFile({ mb: Number(m[1]) });
    }
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?capacity\s+(?:for\s+)?(.+?)\s+(?:in|for)\s+(basic|shs|senior high(?: school)?)\s+(?:to|is)\s+(\d+)$/i))) {
      return aiSetCapacity({ level: m[2], className: m[1], capacity: Number(m[3]) });
    }
    if ((m = t.match(/^(offer|enable|add)\s+(?:the\s+)?(.+?)\s+programme$/i))) {
      return aiSetProgramme({ programme: m[2], enabled: true });
    }
    if ((m = t.match(/^(remove|disable|stop)\s+(?:the\s+)?(.+?)\s+programme$/i))) {
      return aiSetProgramme({ programme: m[2], enabled: false });
    }
    return null;
  }

  function admissionAiContext(): string {
    const current = settingsRef.current;
    if (!current) return "{}";
    const summary = (config: AdmissionLevelSettings) => ({
      open: config.open,
      academicYear: config.academicYear,
      deadline: config.deadline,
      reportingDate: config.reportingDate,
      reportingTime: config.reportingTime,
      classes: config.classes,
    });
    return JSON.stringify({
      maxFileMb: current.maxFileMb,
      basic: summary(current.basic),
      shs: { ...summary(current.shs), programmes: current.shs.programmes.map((p) => ({ name: p.name, enabled: p.enabled })) },
      editableTextFields: ["requirements", "instructions", "offerNote"],
    });
  }

  const admissionAiActions = [
    { id: "set_level_open", description: "Open or close online admission for Basic, SHS or both", params: '{"level":"basic"|"shs"|"all","open":boolean}', run: aiSetOpen },
    { id: "update_level", description: "Change an admission setting for Basic or SHS (academicYear YYYY/YYYY, deadline YYYY-MM-DD, reportingDate YYYY-MM-DD, reportingTime, requirements text, instructions text, offerNote text)", params: '{"level":"basic"|"shs","academicYear"?:string,"deadline"?:string,"reportingDate"?:string,"reportingTime"?:string,"requirements"?:string,"instructions"?:string,"offerNote"?:string}', run: aiUpdateLevel },
    { id: "set_capacity", description: "Set the capacity of one admission class", params: '{"level":"basic"|"shs","className":string,"capacity":number}', run: aiSetCapacity },
    { id: "set_programme", description: "Offer or remove one SHS programme on the admission portal", params: '{"programme":string,"enabled":boolean}', run: aiSetProgramme },
    { id: "set_max_file_mb", description: "Set the upload file size limit in MB (1 to 8)", params: '{"mb":number}', run: aiSetMaxFile },
  ];

  async function uploadTemplateFile(level: AdmissionLevel, file: File | undefined) {
    if (!file || templateBusy) return;
    setTemplateMsg(null);
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setTemplateMsg({ ok: false, text: "The official blank form must be a PDF file." });
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setTemplateMsg({ ok: false, text: "The template PDF must be 8 MB or smaller." });
      return;
    }
    setTemplateBusy(level);
    try {
      const data = await readFileAsDataUrl(file);
      const res = await adminAdmission<{ settings?: unknown }>(slug, key, { action: "template", level, name: file.name, data });
      if (!res.ok) {
        setTemplateMsg({ ok: false, text: res.error || "Could not upload the template." });
        return;
      }
      const next = normalizeAdmissionSettings(res.settings);
      if (next) setSettings(next);
      setTemplateMsg({ ok: true, text: `Official blank form uploaded for ${ADMISSION_LEVEL_NAMES[level]}.` });
    } catch {
      setTemplateMsg({ ok: false, text: "Could not read that file. Choose the PDF again." });
    } finally {
      setTemplateBusy("");
    }
  }

  async function downloadTemplateFile(level: AdmissionLevel) {
    setTemplateMsg(null);
    const res = await downloadAdmissionTemplate(slug, level);
    if (!res.ok || !res.blob) {
      setTemplateMsg({ ok: false, text: res.error || "Could not download the template." });
      return;
    }
    saveBlob(res.blob, settings?.templates?.[level]?.name || `admission-form-${level}.pdf`);
  }

  async function removeTemplate(level: AdmissionLevel) {
    if (templateBusy) return;
    if (!window.confirm(`Remove the uploaded ${ADMISSION_LEVEL_NAMES[level]} blank form? Parents will use the computer-made blank form.`)) return;
    setTemplateMsg(null);
    setTemplateBusy(level);
    const res = await adminAdmission<{ settings?: unknown }>(slug, key, { action: "template-remove", level });
    setTemplateBusy("");
    if (!res.ok) {
      setTemplateMsg({ ok: false, text: res.error || "Could not remove the template." });
      return;
    }
    const next = normalizeAdmissionSettings(res.settings);
    if (next) setSettings(next);
    setTemplateMsg({ ok: true, text: "The uploaded blank form was removed." });
  }

  function closeDetail() {
    setDetail(null);
    setDetailError("");
    setDetailMsg(null);
    setFormOpen(false);
  }

  function keepKey() {
    if (!setPublishKey(slug, pastedKey)) {
      setKeyMsg({ ok: false, text: "That key is not right. Paste the full publish key copied from the browser that published the website." });
      return;
    }
    setPastedKey("");
    setKeyMsg({ ok: true, text: "Key saved in this browser. Loading the admission settings…" });
    setLoaded(false);
    setLoadError("");
    setSettings(null);
    setKeyTick((n) => n + 1);
  }

  // Data saved on the server is still readable in this browser when the network fails.
  const keyProblem = Boolean(loadError && /(key|office|website|publish|forbidden|403)/i.test(loadError));

  const keyBox = (
    <div className="adm-key-box">
      {keyMsg ? <div className={`alert ${keyMsg.ok ? "alert-success" : "alert-error"}`} role="status">{keyMsg.text}</div> : null}
      <div className="adm-a-field">
        <span>Paste the website publish key for {slug}</span>
        <div className="adm-key-row">
          <input
            type="password"
            value={pastedKey}
            onChange={(e) => setPastedKey(e.target.value)}
            placeholder="Paste the publish key here"
            autoComplete="off"
            aria-label="Paste the website publish key"
          />
          <button type="button" className="btn btn-sm btn-gold" onClick={keepKey} disabled={!pastedKey.trim()}>
            Save key
          </button>
        </div>
        <em>Copy the key in School Website → “Update this website from another browser”. The key stays in this browser only.</em>
      </div>
    </div>
  );

  /* ----- Not ready: website not published yet, or publish key missing ----- */
  if (!ready) {
    return (
      <>
        <PageHead title="Admission Management" subtitle="Online applications and handwritten form uploads for Basic School and SHS." />
        <Card>
          <CardHead title={siteOnline ? "Add the website publish key to this browser" : "Publish your school website first"} />
          <div className="adm-setup">
            {checkingRemote ? <p className="muted" style={{ margin: 0 }}>Checking the school website…</p> : siteOnline ? (
              <>
                <p>
                  The school website is published, but this browser does not have its publish key. The key protects your admission records. Paste the
                  key from the browser where you published the website. If you published it before from another web address, open that browser or
                  copy the key there under School Website → “Update this website from another browser”.
                </p>
                {keyBox}
                <p className="muted" style={{ margin: 0 }}>
                  No key? Open <strong>School Website</strong> and press <strong>Publish website</strong> again from this browser. The same website
                  address keeps working.
                </p>
                <div className="actions">
                  <Link className="btn" to="/website">Open School Website</Link>
                  <Link className="btn" to="/settings">Admin Settings</Link>
                </div>
              </>
            ) : (
              <>
                <p>
                  The admission portal opens on your published school website address, for example <strong>/admissions/{slug}</strong>. The website
                  address and its private key protect your admission records.
                </p>
                <ol className="adm-setup-steps">
                  <li>Open <strong>School Website</strong> and check the website address.</li>
                  <li>Press <strong>Publish website</strong> once. Keep the publish key safe in this browser.</li>
                  <li>Come back to <strong>Admission Management</strong> to set classes, deadlines and programmes, then open the portal.</li>
                </ol>
                <p className="muted" style={{ margin: 0 }}>
                  Already published the website from another browser? Paste its publish key to load and manage the saved admissions here.
                </p>
                {publishMsg ? <div className={`alert ${publishMsg.ok ? "alert-info" : "alert-error"}`}>{publishMsg.text}</div> : null}
                <div className="actions" style={{ marginBottom: 8 }}>
                  <button type="button" className="btn btn-gold" onClick={() => void publishForAdmissions()} disabled={publishing}>
                    {publishing ? "Publishing…" : "Publish website and enable admissions"}
                  </button>
                </div>
                {keyBox}
                <div className="actions">
                  <Link className="btn btn-gold" to="/website">Open School Website</Link>
                  <Link className="btn" to="/settings">Admin Settings</Link>
                </div>
              </>
            )}
          </div>
        </Card>
      </>
    );
  }

  if (!loaded && !loadError) {
    return (
      <>
        <PageHead title="Admission Management" subtitle={`Portal: /admissions/${slug}`} />
        <Card>
          <div className="empty">Loading admissions…</div>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHead
        title="Admission Management"
        subtitle={`Online applications, handwritten form uploads, document checks and admission letters. Portal: /admissions/${slug}`}
        actions={
          <>
            <a className="btn btn-sm" href={`/admissions/${slug}`} target="_blank" rel="noreferrer">Open admission portal</a>
            <button type="button" className="btn btn-sm" onClick={() => void loadAll()} disabled={loading}>{loading ? "Refreshing…" : "Refresh"}</button>
          </>
        }
      />

      {loadError ? <div className="alert alert-error" role="alert">{loadError}</div> : null}
      {loadError && (!loaded || keyProblem) ? (
        <Card style={{ marginBottom: 14 }}>
          <CardHead title="Publish key for this browser" />
          <div className="adm-setup">
            <p>
              Only the browser that published the school website can manage admissions. Paste the publish key from that browser, or publish the
              website again from this browser.
            </p>
            {keyBox}
            <div className="actions">
              <Link className="btn" to="/website">Open School Website</Link>
            </div>
          </div>
        </Card>
      ) : null}
      {msg ? <div className={`alert ${msg.ok ? "alert-success" : "alert-error"}`} role="status" aria-live="polite">{msg.text}</div> : null}
      {newNotice ? (
        <div className="alert alert-info" role="status" aria-live="polite">
          {newNotice}{" "}
          <button type="button" className="btn btn-sm" onClick={() => setNewNotice("")}>Dismiss</button>
        </div>
      ) : null}
      {!settingsSaved ? (
        <div className="alert alert-info">Admissions settings for this school are not saved on the server yet. Press <strong>Open admissions</strong> in the Admission portal bar below to open the portal now, or open the <strong>Settings</strong> tab to check classes, deadlines and programmes first and press <strong>Save settings</strong>.</div>
      ) : null}

      {settings ? (
        <div className="adm-open-bar no-print" aria-label="Admission portal status">
          <div className="adm-open-title">
            <strong>Admission portal</strong>
            <span>
              Open the portal for new online applications, or lock (close) it to stop new applications at once. Each button saves on the school server right away.
              {settings.updatedAt ? ` Last saved: ${formatAdmissionDateTime(settings.updatedAt)}.` : ""}
              {settingsDirty && settingsSaved ? " Unsaved changes in Settings are saved too." : ""}
            </span>
          </div>
          <div className="adm-open-levels">
            {(["basic", "shs"] as AdmissionLevel[]).map((level) => {
              const config = levelConfig(settings, level);
              const isOpen = config.open;
              const deadlinePassed = Boolean(isOpen && config.deadline && todayISO() > config.deadline);
              const levelState = deadlinePassed ? "is-expired" : isOpen ? "is-open" : "is-locked";
              return (
                <div className={`adm-open-level ${levelState}`} key={level}>
                  <span>{ADMISSION_LEVEL_NAMES[level]}</span>
                  <Badge tone={deadlinePassed ? "amber" : isOpen ? "green" : "red"}>{deadlinePassed ? "Deadline passed" : isOpen ? "Open" : "Locked"}</Badge>
                  <button
                    type="button"
                    className={`btn btn-sm${isOpen ? "" : " btn-gold"}`}
                    disabled={openBusy !== "" || saving}
                    onClick={() => void setLevelOpen(level, !isOpen)}
                  >
                    {openBusy === level ? "Saving…" : isOpen ? "Lock (close) admissions" : "Open admissions online"}
                  </button>
                  {deadlinePassed ? <em>Remove or change the deadline in Settings to open again.</em> : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="adm-tabs no-print" role="tablist">
        {(
          [
            ["applications", `Applications (${stats.total})`],
            ["documents", `Documents (${allDocs.filter((r) => !r.doc.verified).length} to check)`],
            ["settings", "Settings & Capacity"],
            ["template", "Official Admission Form"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`adm-tab${tab === id ? " is-active" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {/* -------------------- Applications tab -------------------- */}
      {tab === "applications" ? (
        <>
          <div className="adm-stats">
            <div className="adm-stat"><span>Total</span><strong>{stats.total}</strong><em>{stats.online} online · {stats.manual} manual</em></div>
            <div className="adm-stat"><span>Pending</span><strong>{stats.byStatus.Pending || 0}</strong><em>New applications</em></div>
            <div className="adm-stat"><span>Under review</span><strong>{(stats.byStatus["Under Review"] || 0) + (stats.byStatus["Corrections Requested"] || 0)}</strong><em>{stats.byStatus["Corrections Requested"] || 0} waiting for correction</em></div>
            <div className="adm-stat"><span>Approved</span><strong>{stats.byStatus.Approved || 0}</strong><em>Letters ready</em></div>
            <div className="adm-stat"><span>Waitlist</span><strong>{stats.byStatus.Waitlist || 0}</strong><em>Class full</em></div>
            <div className="adm-stat"><span>Rejected</span><strong>{stats.byStatus.Rejected || 0}</strong><em>Not successful</em></div>
          </div>

          <div className="adm-export-bar no-print">
            <strong>Save and print</strong>
            <button type="button" className="btn btn-sm btn-gold" disabled={exportBusy} onClick={() => void exportExcel()}>
              {exportBusy ? "Preparing…" : "Export Excel (.xlsx)"}
            </button>
            <button type="button" className="btn btn-sm" disabled={exportBusy} onClick={() => void exportCsv()}>
              Export CSV
            </button>
            <button type="button" className="btn btn-sm" disabled={exportBusy} onClick={() => void openRegister()}>
              Print / PDF register (A4)
            </button>
            <span className="adm-export-note">Uses the filters below · {filtered.length} shown</span>
          </div>
          {exportMsg ? <div className={`alert ${exportMsg.ok ? "alert-success" : "alert-error"}`} role="status" aria-live="polite">{exportMsg.text}</div> : null}

          <Card className="adm-filter-card">
            <div className="adm-filters">
              <div className="adm-filter-group">
                <span>Method</span>
                {(["all", "online", "manual"] as MethodFilter[]).map((m) => (
                  <button key={m} type="button" className={`adm-chip${methodFilter === m ? " is-active" : ""}`} onClick={() => setMethodFilter(m)}>
                    {m === "all" ? "All" : m === "online" ? "Online Applications" : "Manual Applications"}
                  </button>
                ))}
              </div>
              <div className="adm-filter-group">
                <span>Level</span>
                {(["all", "basic", "shs"] as const).map((l) => (
                  <button key={l} type="button" className={`adm-chip${levelFilter === l ? " is-active" : ""}`} onClick={() => setLevelFilter(l)}>
                    {l === "all" ? "All" : l === "basic" ? "Basic School" : "SHS"}
                  </button>
                ))}
              </div>
              <label className="adm-filter-select">
                <span>Status</span>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
                  <option value="all">All statuses</option>
                  {ADMISSION_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="adm-filter-search">
                <span>Search</span>
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Reference, name, phone or class" />
              </label>
            </div>
          </Card>

          <Card>
            <CardHead title={`${filtered.length} application${filtered.length === 1 ? "" : "s"}`} />
            {filtered.length ? (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Applicant</th>
                      <th>Level / class</th>
                      <th>Method</th>
                      <th>Status</th>
                      <th>Docs</th>
                      <th>Submitted</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((app) => {
                      const pending = app.docs.filter((d) => !d.verified).length;
                      return (
                        <tr key={app.reference}>
                          <td><code className="adm-ref">{app.reference}</code></td>
                          <td>
                            <strong>{app.name}</strong>
                            <span className="adm-sub">{app.phone}</span>
                          </td>
                          <td>
                            {ADMISSION_LEVEL_NAMES[app.level]}
                            <span className="adm-sub">{app.className}{app.programme ? ` · ${app.programme}` : ""}</span>
                          </td>
                          <td>{app.method === "online" ? "Online" : "Manual upload"}</td>
                          <td><Badge tone={statusTone(app.status)}>{app.status}</Badge></td>
                          <td>{app.docs.length ? (pending ? `${pending} to check` : "All verified") : "—"}</td>
                          <td>{formatAdmissionDate(app.createdAt.slice(0, 10))}</td>
                          <td>
                            <button type="button" className="btn btn-sm" onClick={() => void openDetail(app.reference)}>View</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty">
                {apps.length
                  ? "No application matches these filters."
                  : "No applications yet. Open the admission portal, send a test application, and it will appear here."}
              </div>
            )}
          </Card>
        </>
      ) : null}

      {/* -------------------- Documents tab -------------------- */}
      {tab === "documents" ? (
        <Card>
          <CardHead title="Document verification" />
          {allDocs.length ? (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Applicant</th>
                    <th>Reference</th>
                    <th>Document</th>
                    <th>Size</th>
                    <th>Verification</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {allDocs.map(({ app, doc }) => (
                    <tr key={`${app.reference}-${doc.id}`}>
                      <td><strong>{app.name}</strong><span className="adm-sub">{ADMISSION_LEVEL_NAMES[app.level]} · {app.className}</span></td>
                      <td><code className="adm-ref">{app.reference}</code></td>
                      <td>{kindLabel(doc.kind)}<span className="adm-sub">{doc.name}</span></td>
                      <td>{formatBytes(doc.size)}</td>
                      <td>
                        <Badge tone={doc.verified ? "green" : "amber"}>{doc.verified ? "Verified" : "Pending"}</Badge>
                      </td>
                      <td>
                        <div className="adm-row-actions">
                          <button type="button" className="btn btn-sm" disabled={docBusy === doc.id} onClick={() => void openDoc(app.reference, doc.id)}>Preview</button>
                          <button type="button" className="btn btn-sm" disabled={docBusy === doc.id} onClick={() => void downloadDoc(app.reference, doc.id, doc.name)}>Download</button>
                          <button type="button" className="btn btn-sm" disabled={docBusy === doc.id} onClick={() => void verifyDoc(app.reference, doc.id, !doc.verified)}>
                            {doc.verified ? "Unmark" : "Mark verified"}
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => { setTab("applications"); void openDetail(app.reference); }}>Open application</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">No uploaded documents yet. Handwritten form uploads and their supporting files appear here for verification.</div>
          )}
        </Card>
      ) : null}

      {/* -------------------- Settings tab -------------------- */}
      {tab === "settings" ? (
        settings ? (
          <>
            {!settingsSaved ? (
              <div className="alert alert-info">This is the first setup. Check the classes, programmes, deadlines and academic year, then press <strong>Save settings</strong>.</div>
            ) : null}
            <SettingsAI
              area="Admission settings"
              intro="Ask in plain words to open or close admission, set deadlines, capacity, programmes or the upload size limit. Changes save on the school server at once."
              getContext={admissionAiContext}
              actions={admissionAiActions}
              suggestions={[
                "Open SHS admission",
                "Close all admissions",
                "Set SHS deadline to 2027-03-31",
                "Set SHS 1 (Placement) capacity to 120",
              ]}
              local={localAdmission}
            />
            <Card>
              <div className="adm-settings-top">
                <div>
                  <h3 style={{ margin: 0 }}>Admission settings</h3>
                  <p className="muted" style={{ margin: "2px 0 0" }}>Changes go live on the admission portal when you press Save settings.</p>
                </div>
                <div className="adm-settings-actions">
                  {settingsDirty ? <span className="adm-dirty">Unsaved changes</span> : null}
                  <button type="button" className="btn btn-gold" disabled={saving} onClick={() => void saveSettings()}>
                    {saving ? "Saving…" : "Save settings"}
                  </button>
                </div>
              </div>
              <div className="adm-settings-block">
                <label className="adm-a-field" style={{ maxWidth: 260 }}>
                  <span>File size limit for uploads (MB)</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={settings.maxFileMb}
                    onChange={(e) => {
                      setSettings({ ...settings, maxFileMb: Math.min(8, Math.max(1, Number(e.target.value) || 4)) });
                      setSettingsDirty(true);
                    }}
                  />
                  <em>Between 1 and 8 MB per file. PDF, JPG, JPEG and PNG are allowed.</em>
                </label>
              </div>
              <div className="adm-settings-block">
                <h4 style={{ margin: "0 0 4px" }}>Open or close admission</h4>
                <p className="muted" style={{ margin: "0 0 8px" }}>
                  Press a button to open or close online admission for a level at once. Each button saves on the school server right away, even before you press Save settings.
                </p>
                <div className="adm-open-levels">
                  {(["basic", "shs"] as AdmissionLevel[]).map((level) => {
                    const config = levelConfig(settings, level);
                    const isOpen = config.open;
                    const deadlinePassed = Boolean(isOpen && config.deadline && todayISO() > config.deadline);
                    const levelState = deadlinePassed ? "is-expired" : isOpen ? "is-open" : "is-locked";
                    return (
                      <div className={`adm-open-level ${levelState}`} key={level}>
                        <span>{ADMISSION_LEVEL_NAMES[level]}</span>
                        <Badge tone={deadlinePassed ? "amber" : isOpen ? "green" : "red"}>{deadlinePassed ? "Deadline passed" : isOpen ? "Open" : "Closed"}</Badge>
                        <button
                          type="button"
                          className={`btn btn-sm${isOpen ? "" : " btn-gold"}`}
                          disabled={openBusy !== "" || saving}
                          onClick={() => void setLevelOpen(level, !isOpen)}
                        >
                          {openBusy === level ? "Saving…" : isOpen ? "Close admission" : "Open admission"}
                        </button>
                        {deadlinePassed ? <em>Remove or change the deadline to open again.</em> : null}
                      </div>
                    );
                  })}
                </div>
              </div>
              <LevelSettingsEditor
                settings={settings}
                level="basic"
                db={db}
                user={user ?? undefined}
                onChange={(next) => {
                  setSettings({ ...settings, basic: next });
                  setSettingsDirty(true);
                }}
              />
              <LevelSettingsEditor
                settings={settings}
                level="shs"
                db={db}
                user={user ?? undefined}
                onChange={(next) => {
                  setSettings({ ...settings, shs: next });
                  setSettingsDirty(true);
                }}
              />
              <div className="adm-settings-foot">
                <p className="muted">
                  Basic files: {formatBytes(settings.maxFileMb * 1024 * 1024)} per file · Basic classes: {settings.basic.classes.length} · SHS classes:{" "}
                  {settings.shs.classes.length} · SHS programmes offered: {settings.shs.programmes.filter((p) => p.enabled && p.name.trim()).length}
                </p>
                <button type="button" className="btn btn-gold" disabled={saving} onClick={() => void saveSettings()}>
                  {saving ? "Saving…" : "Save settings"}
                </button>
              </div>
            </Card>
          </>
        ) : (
          <Card><div className="empty">Loading settings…</div></Card>
        )
      ) : null}

      {/* -------------------- Template tab -------------------- */}
      {tab === "template" ? (
        <>
          {templateMsg ? <div className={`alert ${templateMsg.ok ? "alert-success" : "alert-error"}`} role="status" aria-live="polite">{templateMsg.text}</div> : null}
          <div className="adm-template-grid">
            {(["basic", "shs"] as AdmissionLevel[]).map((level) => {
              const meta = settings?.templates?.[level];
              return (
                <Card key={level}>
                  <CardHead title={`${ADMISSION_LEVEL_NAMES[level]} official admission form`} />
                  <div className="adm-template-body">
                    <div className="adm-template-file">
                      <strong>Standard A4 form (two pages)</strong>
                      <span>
                        Made from your settings: school logo and address, all classes{level === "shs" ? ", core subjects, programmes and elective courses" : ""}, writing
                        boxes, tick boxes, signature lines and the school stamp area.
                      </span>
                    </div>
                    <div className="actions">
                      <button type="button" className="btn btn-sm btn-gold" onClick={() => setTemplatePreview(level)}>
                        Preview / download standard form
                      </button>
                    </div>
                    {meta ? (
                      <>
                        <div className="adm-template-file">
                          <strong>School PDF: {meta.name}</strong>
                          <span>{formatBytes(meta.size)} · uploaded {formatAdmissionDateTime(meta.updatedAt)}</span>
                        </div>
                        <div className="actions">
                          <button type="button" className="btn btn-sm" onClick={() => void downloadTemplateFile(level)}>Download school PDF</button>
                          <button type="button" className="btn btn-sm" onClick={() => void removeTemplate(level)} disabled={templateBusy === level}>Remove school PDF</button>
                        </div>
                        <p className="muted" style={{ margin: 0 }}>Parents download the school PDF instead of the standard form.</p>
                      </>
                    ) : (
                      <div className="adm-template-empty">
                        <strong>No school PDF uploaded</strong>
                        <span>Parents download and print the standard A4 form above when they choose “Download &amp; fill by hand”.</span>
                      </div>
                    )}
                    <label className={`btn btn-sm adm-upload-btn${settingsSaved ? "" : " is-disabled"}`}>
                      {templateBusy === level ? "Uploading…" : meta ? "Replace school PDF" : "Upload school PDF (optional)"}
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        disabled={!settingsSaved || templateBusy !== ""}
                        onChange={(e) => {
                          void uploadTemplateFile(level, e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {!settingsSaved ? <p className="muted" style={{ margin: 0 }}>Save the admission settings first, then upload a school PDF.</p> : null}
                    <p className="muted" style={{ margin: 0 }}>
                      Upload the school&apos;s own printed admission form as a PDF (8 MB maximum) if you prefer it to the standard form. The standard form
                      already carries every admission field, so parents can download it, fill it with a pen and upload it back here.
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
          <Card style={{ marginTop: 14 }}>
            <CardHead title="Admission letters and applicant form" />
            <div className="adm-template-body">
              <p className="muted" style={{ margin: 0 }}>
                Admission letters are made from the school name, logo, class, programme and the reporting date in Settings. Applicants download the
                letter from the status page after you approve the application. Online applicants can also download their completed A4 form again.
              </p>
            </div>
          </Card>
        </>
      ) : null}

      {/* -------------------- Application detail modal -------------------- */}
      {detail || detailBusy || detailError ? (
        <div className="overlay adm-overlay" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && closeDetail()}>
          <div className="adm-modal adm-detail-modal">
            <div className="adm-modal-head">
              <h3>{detail ? `${detail.name} · ${detail.reference}` : "Application"}</h3>
              <div className="adm-modal-actions">
                {detail ? (
                  <button type="button" className="btn btn-sm btn-gold" onClick={() => setFormOpen(true)}>Download form PDF (A4)</button>
                ) : null}
                <button type="button" className="btn btn-sm" onClick={closeDetail}>Close</button>
              </div>
            </div>
            <div className="adm-detail-body">
              {detailBusy ? <div className="empty">Loading application…</div> : null}
              {detailError ? <div className="alert alert-error">{detailError}</div> : null}
              {detail ? (
                <>
                  <div className="adm-detail-top">
                    {typeof detail.data.photo === "string" && detail.data.photo ? <img className="adm-detail-photo" src={detail.data.photo} alt="Passport" /> : null}
                    <div className="adm-detail-pills">
                      <Badge tone={statusTone(detail.status)}>{detail.status}</Badge>
                      <Badge tone="navy">{detail.method === "online" ? "Online application" : "Manual upload"}</Badge>
                      <Badge>{ADMISSION_LEVEL_NAMES[detail.level]}</Badge>
                      <span className="adm-sub">Submitted {formatAdmissionDateTime(detail.createdAt)} · Updated {formatAdmissionDateTime(detail.updatedAt)}</span>
                    </div>
                  </div>
                  {detailMsg ? <div className={`alert ${detailMsg.ok ? "alert-success" : "alert-error"}`} role="status" aria-live="polite">{detailMsg.text}</div> : null}

                  <div className="adm-detail-grid">
                    <section>
                      <h4>Applicant details</h4>
                      <dl className="adm-dl">
                        <dt>Full name</dt><dd>{detail.name}</dd>
                        <dt>Gender</dt><dd>{detail.data.gender === "F" ? "Female" : detail.data.gender === "M" ? "Male" : "—"}</dd>
                        <dt>Date of birth</dt><dd>{String(detail.data.dob || "—")}</dd>
                        <dt>Nationality</dt><dd>{String(detail.data.nationality || "—")}</dd>
                        <dt>Hometown</dt><dd>{String(detail.data.hometown || "—")}</dd>
                        <dt>Birth certificate no.</dt><dd>{String(detail.data.birthCertNo || "—")}</dd>
                        <dt>Class applied for</dt><dd>{detail.className}</dd>
                        <dt>Academic year</dt><dd>{detail.academicYear}</dd>
                        {detail.level === "shs" ? (
                          <>
                            <dt>Programme</dt><dd>{String(detail.data.programme || "—")}</dd>
                            <dt>Preferred option</dt><dd>{String(detail.data.preferredProgramme || "—")}</dd>
                            <dt>Electives</dt>
                            <dd>{[detail.data.elective1, detail.data.elective2, detail.data.elective3].filter(Boolean).join(", ") || "—"}{detail.data.additionalElective ? ` (+ ${String(detail.data.additionalElective)})` : ""}</dd>
                            <dt>Core subjects</dt><dd>{Array.isArray(detail.data.coreSubjects) ? detail.data.coreSubjects.join(", ") || "—" : "—"}</dd>
                          </>
                        ) : null}
                        <dt>Previous school</dt><dd>{String(detail.data.previousSchool || "—")}</dd>
                        <dt>Last class completed</dt><dd>{String(detail.data.previousClass || "—")}</dd>
                        <dt>Results</dt><dd>{String(detail.data.resultsSummary || "—")}</dd>
                        <dt>Achievements / needs</dt><dd>{String(detail.data.achievements || "—")}</dd>
                      </dl>
                    </section>
                    <section>
                      <h4>Parent / guardian</h4>
                      <dl className="adm-dl">
                        <dt>Name</dt><dd>{String(detail.data.guardianName || "—")}</dd>
                        <dt>Relationship</dt><dd>{String(detail.data.guardianRelation || "—")}</dd>
                        <dt>Phone</dt><dd>{detail.phone}</dd>
                        <dt>Alternative phone</dt><dd>{String(detail.data.guardianAltPhone || "—")}</dd>
                        <dt>Email</dt><dd>{String(detail.data.guardianEmail || "—")}</dd>
                        <dt>Occupation</dt><dd>{String(detail.data.guardianOccupation || "—")}</dd>
                        <dt>Address</dt><dd>{String(detail.data.guardianAddress || "—")}</dd>
                      </dl>
                      <h4>Medical information</h4>
                      <dl className="adm-dl">
                        <dt>Blood group</dt><dd>{String(detail.data.bloodGroup || "—")}</dd>
                        <dt>NHIS number</dt><dd>{String(detail.data.nhisNumber || "—")}</dd>
                        <dt>Allergies</dt><dd>{String(detail.data.allergies || "—")}</dd>
                        <dt>Conditions</dt><dd>{String(detail.data.conditions || "—")}</dd>
                        <dt>Medication</dt><dd>{String(detail.data.medication || "—")}</dd>
                        <dt>Emergency contact</dt><dd>{String(detail.data.emergencyContact || "—")}</dd>
                      </dl>
                      <h4>Declaration</h4>
                      <dl className="adm-dl">
                        <dt>Accepted</dt><dd>{detail.data.declaration === true ? "Yes" : detail.method === "online" ? "No" : "Signed on the paper form"}</dd>
                        <dt>Parent signature</dt><dd>{String(detail.data.parentSignature || "—")}</dd>
                        <dt>Applicant signature</dt><dd>{String(detail.data.applicantSignature || "—")}</dd>
                        <dt>Date signed</dt><dd>{String(detail.data.dateSigned || "—")}</dd>
                      </dl>
                    </section>
                  </div>

                  <section className="adm-detail-section">
                    <h4>Uploaded documents ({detail.docs.length})</h4>
                    {detail.docs.length ? (
                      <div className="adm-doc-list">
                        {detail.docs.map((doc) => (
                          <div className="adm-doc-row" key={doc.id}>
                            <div>
                              <strong>{kindLabel(doc.kind)}</strong>
                              <span>{doc.name} · {formatBytes(doc.size)}</span>
                              {doc.verified ? <em>Verified by {doc.verifiedBy || "school office"} · {formatAdmissionDateTime(doc.verifiedAt)}</em> : null}
                            </div>
                            <div className="adm-row-actions">
                              <Badge tone={doc.verified ? "green" : "amber"}>{doc.verified ? "Verified" : "Not verified"}</Badge>
                              <button type="button" className="btn btn-sm" disabled={docBusy === doc.id} onClick={() => void openDoc(detail.reference, doc.id)}>Preview</button>
                              <button type="button" className="btn btn-sm" disabled={docBusy === doc.id} onClick={() => void downloadDoc(detail.reference, doc.id, doc.name)}>Download</button>
                              <button type="button" className="btn btn-sm" disabled={docBusy === doc.id} onClick={() => void verifyDoc(detail.reference, doc.id, !doc.verified)}>
                                {doc.verified ? "Unmark" : "Mark verified"}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="muted" style={{ margin: 0 }}>
                        {detail.method === "online" ? "No separate files. The online form and passport photograph are inside the application." : "No documents uploaded."}
                      </p>
                    )}
                  </section>

                  <section className="adm-detail-section adm-review">
                    <h4>Application review</h4>
                    <div className="adm-review-grid">
                      <label className="adm-a-field">
                        <span>Admission status</span>
                        <select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value as AdmissionStatus)}>
                          {ADMISSION_STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </label>
                      <label className="adm-a-field wide">
                        <span>{reviewStatus === "Corrections Requested" ? "What must the applicant correct? (shown to the applicant)" : "Note (kept in the history)"}</span>
                        <textarea rows={2} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="For example: upload a clear photo of the birth certificate." />
                      </label>
                      <div className="adm-review-actions" style={{ gap: 8 }}>
                        <button type="button" className="btn" disabled={reviewAiBusy} title="Write a note for the applicant from this status. Runs only when you click." onClick={() => void writeReviewNote()}>
                          {reviewAiBusy ? "Writing…" : "AI Draft"}
                        </button>
                        <button type="button" className="btn btn-gold" disabled={reviewBusy} onClick={() => void saveReview()}>
                          {reviewBusy ? "Saving…" : "Save review"}
                        </button>
                      </div>
                    </div>
                    {reviewAiMsg ? <div className="alert alert-info" style={{ margin: "8px 0 0" }}>{reviewAiMsg}</div> : null}
                    <p className="muted" style={{ margin: "8px 0 0" }}>
                      Approved: the applicant can download the admission letter from the status page. Corrections requested: the applicant sees your note and can upload the corrected documents with the same reference number.
                    </p>
                  </section>

                  <section className="adm-detail-section">
                    <h4>Application history</h4>
                    <ol className="adm-history">
                      {detail.history.map((item, i) => (
                        <li key={`${item.at}-${i}`}>
                          <strong>{item.action}</strong>
                          <span>{formatAdmissionDateTime(item.at)} · {item.by}</span>
                          {item.note ? <p>{item.note}</p> : null}
                        </li>
                      ))}
                    </ol>
                  </section>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {formOpen && detail && settings ? (
        <SheetModal
          title={`${detail.method === "manual" ? "Filled admission form (manual upload)" : "Application form"} · ${detail.reference}`}
          fileName={`admission-form-${detail.reference}.pdf`}
          onClose={() => setFormOpen(false)}
        >
          <AdmissionFormSheets settings={settings} level={detail.level} data={{ ...detail.data, fullName: detail.name, className: detail.className, academicYear: detail.academicYear }} reference={detail.reference} watermark={resolveWatermark(db.school)} />
        </SheetModal>
      ) : null}

      {registerOpen && settings ? (
        <SheetModal
          title={`Admissions register (A4) · ${registerRows.length} application${registerRows.length === 1 ? "" : "s"}`}
          fileName={`admissions-register-${slug}-${exportStamp()}.pdf`}
          onClose={() => setRegisterOpen(false)}
        >
          <AdmissionRegisterSheets settings={settings} rows={registerRows} filterNote={filterNote()} watermark={resolveWatermark(db.school)} />
        </SheetModal>
      ) : null}

      {templatePreview && settings ? (
        <SheetModal
          title={`Official admission form — ${ADMISSION_LEVEL_NAMES[templatePreview]}`}
          fileName={`official-admission-form-${templatePreview}.pdf`}
          onClose={() => setTemplatePreview(null)}
        >
          <AdmissionFormSheets settings={settings} level={templatePreview} blank watermark={resolveWatermark(db.school)} />
        </SheetModal>
      ) : null}

      {/* -------------------- Document preview modal -------------------- */}
      {docPreview ? (
        <div className="overlay adm-overlay" role="dialog" aria-modal="true" onMouseDown={(e) => e.target === e.currentTarget && setDocPreview(null)}>
          <div className="adm-modal adm-doc-modal">
            <div className="adm-modal-head">
              <h3>{docPreview.name}</h3>
              <div className="adm-modal-actions">
                <a className="btn btn-sm btn-gold" href={docPreview.url} download={docPreview.name}>Download</a>
                <a className="btn btn-sm" href={docPreview.url} target="_blank" rel="noreferrer">Open in new tab</a>
                <button type="button" className="btn btn-sm" onClick={() => setDocPreview(null)}>Close</button>
              </div>
            </div>
            <div className="adm-doc-preview">
              {docPreview.mime.startsWith("image/") ? (
                <img src={docPreview.url} alt={docPreview.name} />
              ) : docPreview.mime === "application/pdf" ? (
                <iframe src={docPreview.url} title={docPreview.name} />
              ) : (
                <div className="empty">This file cannot be shown here. Use Download.</div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
