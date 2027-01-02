import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { readPortalLevel } from "../lib/level";
import { useI18n } from "../lib/language";
import { Badge, Card, CardHead, Field, PageHead } from "../components/ui";
import { DEVELOPER_INFO } from "../lib/developerInfo";
import SettingsAI from "../components/SettingsAI";
import { SchoolLanding } from "../components/SchoolLanding";
import { prepareImage } from "../lib/image";
import {
  buildPublicSite,
  defaultWebsiteSettings,
  getPublishKey,
  loadPublishedWebsite,
  publicSiteUrl,
  publishWebsite,
  setPublishKey,
  slugify,
  starterCopyForLevel,
  unpublishWebsite,
} from "../lib/website";
import type { PublicSiteData, SchoolLevel } from "../lib/website";
import type { WebsiteLeader, WebsitePhoto, WebsiteSettings } from "../lib/types";
import {
  ADMISSION_LEVEL_NAMES,
  adminAdmission,
  defaultAdmissionSettings,
  levelConfig,
  loadAdmissionSettings,
  normalizeAdmissionSettings,
} from "../lib/admissions";
import type { AdmissionLevel, AdmissionSettings } from "../lib/admissions";

function formatDateTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/* ------------------------------------------------------------------ */
/* Public school website                                              */
/* ------------------------------------------------------------------ */

function SiteMessage({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="site-page">
      <div className="site-message">
        <span className="brand-mark">S</span>
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="site-message-links">{children}</div>
        <div className="site-foot-credit no-translate">
          SkulFlow by shacomputec · Hard Works Never Fail ·{" "}
          <a href={DEVELOPER_INFO.whatsappChannel} target="_blank" rel="noreferrer">
            WhatsApp Channel
          </a>
        </div>
      </div>
    </div>
  );
}

/** Public website page at /site and /site/<slug>. */
export function PublicSchoolWebsite() {
  const { db, setPortalLevel } = useStore();
  const { pathname, search } = useLocation();
  const { tr } = useI18n();
  const parts = pathname.split("/").filter(Boolean);
  const slugParam = parts[0] === "site" && parts[1] ? decodeURIComponent(parts[1]).toLowerCase() : "";
  // Preview mode shows the copy on this computer. Visitors never use it.
  const previewMode = new URLSearchParams(search).get("preview") === "1";
  const localSite = useMemo(() => buildPublicSite(db), [db]);
  const localSlug = slugify(localSite.website.slug);
  const localPreview = previewMode && slugParam !== "" && localSlug === slugParam;
  const [pickedLevel, setPickedLevel] = useState<SchoolLevel | "">(() => readPortalLevel() ?? "");
  const [remote, setRemote] = useState<{ loaded: boolean; site: PublicSiteData | null; error: string }>({
    loaded: false,
    site: null,
    error: "",
  });

  useEffect(() => {
    if (!slugParam || localPreview) {
      setRemote({ loaded: true, site: null, error: "" });
      return;
    }
    let cancelled = false;
    setRemote({ loaded: false, site: null, error: "" });
    void loadPublishedWebsite(slugParam).then((res) => {
      if (cancelled) return;
      if (res.ok && res.site) setRemote({ loaded: true, site: res.site, error: "" });
      else setRemote({ loaded: true, site: null, error: res.error || "This school website is not published yet." });
    });
    return () => {
      cancelled = true;
    };
  }, [slugParam, localPreview]);

  if (!slugParam) {
    // /site shows the SkulFlow chooser and the school landing page on this computer.
    const level = pickedLevel || localSite.level;
    return (
      <SchoolLanding
        site={localSite}
        level={level}
        chooser={{
          value: level,
          onChange: (next) => {
            setPickedLevel(next);
            setPortalLevel(next);
          },
        }}
        preview={previewMode}
        previewBackHref="/website"
        portalHref="/login"
        admissionsHref={`/admissions/${localSlug}`}
        homeHref="#top"
      />
    );
  }
  if (localPreview) {
    return <SchoolLanding site={localSite} preview previewBackHref="/website" portalHref="/login" admissionsHref={`/admissions/${localSlug}`} homeHref="#top" />;
  }
  if (!remote.loaded) {
    return <SiteMessage title={tr("Loading school website…")} text={tr("Please wait a moment.")} />;
  }
  if (!remote.site) {
    return (
      <SiteMessage title={tr("Website not found")} text={remote.error || tr("This school website is not published yet.")}>
        <Link className="btn btn-gold" to="/site">{tr("Open the school website")}</Link>
        <Link className="btn" to="/login">{tr("Staff sign in")}</Link>
      </SiteMessage>
    );
  }
  return <SchoolLanding site={remote.site} portalHref="/login" admissionsHref={`/admissions/${slugParam}`} homeHref="#top" />;
}

/* ------------------------------------------------------------------ */
/* Admin editor: School Website                                       */
/* ------------------------------------------------------------------ */

export function SchoolWebsiteAdmin({ embedded = false }: { embedded?: boolean } = {}) {
  // The public website shows the whole school, so the editor always reads the full records.
  const store = useStore();
  const db = store.rawDb;
  const update = store.update;
  const portalLevel = store.portalLevel;
  const { tr } = useI18n();
  const saved = useMemo<WebsiteSettings>(
    () => ({ ...defaultWebsiteSettings({ ...db.school, level: portalLevel }), ...(db.website ?? {}) }),
    [db.school, db.website, portalLevel]
  );
  const [form, setForm] = useState<WebsiteSettings>(saved);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "publish" | "unpublish">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [keyTick, setKeyTick] = useState(0);
  const [keyCopied, setKeyCopied] = useState(false);
  const [pastedKey, setPastedKey] = useState("");
  const [admSettings, setAdmSettings] = useState<AdmissionSettings>(() => defaultAdmissionSettings(db));
  const [admBusy, setAdmBusy] = useState<"" | AdmissionLevel | "load">("");
  const [admMsg, setAdmMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [admKey, setAdmKey] = useState("");

  const cleanSlug = slugify(form.slug);
  const link = publicSiteUrl(cleanSlug || "school");
  const previewHref = `/site/${cleanSlug || "school"}?preview=1`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const storedKey = useMemo(() => getPublishKey(cleanSlug), [cleanSlug, keyTick]);
  const level: SchoolLevel = form.level === "shs" ? "shs" : "basic";
  const gallery = Array.isArray(form.gallery) ? form.gallery : [];

  // Read the online admission status for this website address.
  useEffect(() => {
    let live = true;
    if (!storedKey) {
      setAdmSettings(defaultAdmissionSettings(db));
      setAdmBusy("");
      return;
    }
    setAdmBusy("load");
    void loadAdmissionSettings(cleanSlug).then((res) => {
      if (!live) return;
      setAdmBusy("");
      if (res.ok && res.settings) {
        setAdmSettings(res.settings);
      } else {
        // The portal is not set up on the server yet. Use the default settings.
        setAdmSettings(defaultAdmissionSettings(db));
      }
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanSlug, storedKey]);

  async function setAdmissionOpen(which: AdmissionLevel, open: boolean): Promise<{ ok: boolean; text: string }> {
    if (admBusy) return { ok: false, text: "Another admission change is still saving. Try again in a moment." };
    if (!storedKey) {
      const text = "This browser does not have the website publish key yet. Paste the key in the box below, or publish the website from this browser, then try again.";
      setAdmMsg({ ok: false, text });
      return { ok: false, text };
    }
    setAdmBusy(which);
    setAdmMsg(null);
    const base = normalizeAdmissionSettings(admSettings) ?? admSettings;
    const next: AdmissionSettings = { ...base, [which]: { ...base[which], open } };
    const res = await adminAdmission<{ settings?: unknown }>(cleanSlug, storedKey, { action: "save-settings", settings: next });
    setAdmBusy("");
    if (!res.ok) {
      const text = res.error || "Could not change the admission status. Check your internet connection and try again.";
      setAdmMsg({ ok: false, text });
      return { ok: false, text };
    }
    setAdmSettings(normalizeAdmissionSettings(res.settings) || next);
    const text = `${ADMISSION_LEVEL_NAMES[which]} online admission is now ${open ? "open" : "closed"}.`;
    setAdmMsg({ ok: true, text });
    return { ok: true, text };
  }

  function connectAdmissionKey() {
    if (!setPublishKey(cleanSlug, admKey)) {
      setAdmMsg({ ok: false, text: "That key is not right. Paste the full publish key copied from the browser that published the website." });
      return;
    }
    setAdmKey("");
    setKeyTick((n) => n + 1);
    setAdmMsg({ ok: true, text: "Publish key saved in this browser. You can now open or close admission." });
  }

  function setSchoolField(key: "name" | "motto" | "logo", value: string) {
    update((current) => ({ ...current, school: { ...current.school, [key]: value } }));
    setDirty(true);
    if (msg) setMsg(null);
  }

  async function addLogo(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    try {
      setSchoolField("logo", await prepareImage(file, 400, 0.85));
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not read that image." });
    }
  }

  function set<K extends keyof WebsiteSettings>(key: K, value: WebsiteSettings[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setDirty(true);
    if (msg) setMsg(null);
    if (copied) setCopied(false);
  }

  function changeWebsiteLevel(next: SchoolLevel) {
    if (next === level) return;
    const previousStarter = starterCopyForLevel(level, db.school.name);
    const nextStarter = starterCopyForLevel(next, db.school.name);
    const copyKeys = ["headline", "welcome", "about", "admissions"] as const;
    setForm((current) => {
      const updated = { ...current, level: next };
      copyKeys.forEach((key) => {
        if (!current[key].trim() || current[key] === previousStarter[key]) updated[key] = nextStarter[key];
      });
      return updated;
    });
    setDirty(true);
    setMsg({
      ok: true,
      text: `School level changed to ${next === "shs" ? "Senior High School" : "Basic School"}. Starter wording was updated only where you had not changed it. Save and publish to show it on the public link.`,
    });
  }

  function storeLocal(next: WebsiteSettings): WebsiteSettings {
    const savedSettings: WebsiteSettings = { ...next, slug: slugify(next.slug), updatedAt: new Date().toISOString() };
    update((current) => ({ ...current, website: savedSettings }));
    setForm(savedSettings);
    setDirty(false);
    return savedSettings;
  }

  function saveLocal() {
    setBusy("save");
    setMsg(null);
    const slug = slugify(form.slug);
    if (slug.length < 2) {
      setBusy("");
      setMsg({ ok: false, text: "Enter a website address with at least 2 letters or numbers." });
      return;
    }
    const slugChanged = slug !== saved.slug;
    const next: WebsiteSettings = { ...form, slug, published: slugChanged ? false : form.published };
    storeLocal(next);
    setBusy("");
    setMsg({
      ok: true,
      text: slugChanged
        ? "Address changed and saved. Publish the website again to use the new link."
        : "Website changes saved. Publish to show them on the public link.",
    });
  }

  async function publishNow(): Promise<string> {
    if (busy) return "Another website action is still running. Try again in a moment.";
    setBusy("publish");
    setMsg(null);
    const slug = slugify(form.slug);
    if (slug.length < 2) {
      setBusy("");
      const text = "Enter a website address with at least 2 letters or numbers.";
      setMsg({ ok: false, text });
      return text;
    }
    const local: WebsiteSettings = { ...form, slug, published: saved.published && slug === saved.slug };
    const data = buildPublicSite({ ...db, website: { ...local, published: true } });
    data.website = { ...data.website, published: true };
    // A public website carries only its own level. SHS never sends KG, Primary or Basic classes.
    data.levels = data.levels.filter((item) => (data.level === "shs" ? item.level === "SHS" : item.level !== "SHS"));
    const res = await publishWebsite(data);
    setBusy("");
    if (!res.ok) {
      storeLocal(local);
      const text = res.error || "Could not publish the website. Try again.";
      setMsg({ ok: false, text });
      return text;
    }
    const published: WebsiteSettings = { ...local, published: true, updatedAt: res.updatedAt || new Date().toISOString() };
    storeLocal(published);
    setKeyTick((n) => n + 1);
    const text = `Website published. Anyone with the link can open it now: ${publicSiteUrl(slug)}`;
    setMsg({ ok: true, text });
    return text;
  }

  async function removeFromServer() {
    if (busy) return;
    setBusy("unpublish");
    setMsg(null);
    const slug = slugify(form.slug);
    const res = await unpublishWebsite(slug);
    setBusy("");
    if (!res.ok) {
      setMsg({ ok: false, text: res.error || "Could not remove the website from the server. Try again." });
      return;
    }
    storeLocal({ ...form, slug, published: false });
    setMsg({ ok: true, text: "Website removed from the public link. It stays on this computer only." });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg({ ok: false, text: "Could not copy the link. Select it and copy it by hand." });
    }
  }

  async function copyKey() {
    if (!storedKey) return;
    try {
      await navigator.clipboard.writeText(storedKey);
      setKeyCopied(true);
      setTimeout(() => setKeyCopied(false), 2000);
    } catch {
      setMsg({ ok: false, text: "Could not copy the key. Copy it by hand from the browser that published the website." });
    }
  }

  function keepKey() {
    if (!setPublishKey(cleanSlug, pastedKey)) {
      setMsg({ ok: false, text: "That key is not right. Paste the full publish key copied from the other browser." });
      return;
    }
    setPastedKey("");
    setKeyTick((n) => n + 1);
    setMsg({ ok: true, text: "Key saved in this browser. You can now update this website from here." });
  }

  async function addHero(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    try {
      const image = await prepareImage(file, 1200, 0.8);
      set("heroImage", image);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not read that image." });
    }
  }

  async function addGallery(files: FileList | null) {
    if (!files || !files.length) return;
    setMsg(null);
    const room = 8 - gallery.length;
    if (room <= 0) {
      setMsg({ ok: false, text: "The gallery is full. Remove a photo before you add another." });
      return;
    }
    const added: WebsitePhoto[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      try {
        added.push({ src: await prepareImage(file, 900, 0.78), caption: "" });
      } catch (err) {
        setMsg({ ok: false, text: err instanceof Error ? err.message : "Could not read that image." });
      }
    }
    if (added.length) set("gallery", [...gallery, ...added]);
  }

  function setCaption(index: number, caption: string) {
    set("gallery", gallery.map((photo, i) => (i === index ? { ...photo, caption } : photo)));
  }

  function removePhoto(index: number) {
    set("gallery", gallery.filter((_, i) => i !== index));
  }

  function setLeaderLines(text: string) {
    const leaders: WebsiteLeader[] = text
      .split("\n")
      .map((line) => {
        const [name = "", role = "", ...rest] = line.split("|").map((part) => part.trim());
        return { name, role, note: rest.join(" | ").trim() || undefined };
      })
      .filter((leader) => leader.name || leader.role);
    set("leaders", leaders);
  }

  /* ---------------- AI settings helper ---------------- */

  const TEXT_WEBSITE_FIELDS = [
    "tagline", "headline", "welcome", "about", "history", "mission", "vision", "values", "admissions",
    "email", "phone", "address", "hours", "headName", "headMessage", "facebook", "instagram", "whatsapp",
  ] as const;
  const BOOL_WEBSITE_FIELDS = ["showNotices", "showEvents", "showGallery", "showStaff"] as const;

  function aiUpdateWebsite(params: Record<string, unknown>): string {
    const patch: Partial<WebsiteSettings> = {};
    const changed: string[] = [];
    for (const key of TEXT_WEBSITE_FIELDS) {
      if (typeof params[key] === "string") {
        (patch as Record<string, unknown>)[key] = String(params[key]).trim();
        changed.push(key);
      }
    }
    for (const key of BOOL_WEBSITE_FIELDS) {
      if (typeof params[key] === "boolean") {
        (patch as Record<string, unknown>)[key] = params[key];
        changed.push(key);
      }
    }
    if (!changed.length) throw new Error("No website field was given to change.");
    storeLocal({ ...form, ...patch });
    const text = `Website saved on this computer: ${changed.join(", ")}. Press Publish website to put the changes on the public link.`;
    setMsg({ ok: true, text });
    return text;
  }

  function aiUpdateIdentity(params: Record<string, unknown>): string {
    const changed: string[] = [];
    if (typeof params.name === "string" && params.name.trim()) {
      setSchoolField("name", params.name.trim());
      changed.push("school name");
    }
    if (typeof params.motto === "string") {
      setSchoolField("motto", params.motto.trim());
      changed.push("motto");
    }
    if (!changed.length) throw new Error("Say the new school name or motto.");
    const text = `Saved the ${changed.join(" and ")}.`;
    setMsg({ ok: true, text });
    return text;
  }

  async function aiSetAdmission(params: Record<string, unknown>): Promise<string> {
    const levelText = String(params.level ?? "").trim().toLowerCase();
    const which: AdmissionLevel | null = levelText === "basic" || levelText === "basic school" ? "basic" : levelText === "shs" || levelText === "senior high" || levelText === "senior high school" ? "shs" : null;
    if (!which) throw new Error("Say basic or shs for the admission level.");
    const outcome = await setAdmissionOpen(which, Boolean(params.open));
    if (!outcome.ok) throw new Error(outcome.text);
    return outcome.text;
  }

  async function aiPublish(): Promise<string> {
    return publishNow();
  }

  function localWebsite(text: string): string | Promise<string> | null {
    const t = text.trim();
    let m: RegExpMatchArray | null;
    const fields: Record<string, string> = {
      "tagline": "tagline",
      "headline": "headline",
      "home headline": "headline",
      "welcome": "welcome",
      "welcome text": "welcome",
      "about": "about",
      "about the school": "about",
      "history": "history",
      "school history": "history",
      "mission": "mission",
      "vision": "vision",
      "core values": "values",
      "values": "values",
      "admissions message": "admissions",
      "email": "email",
      "phone": "phone",
      "address": "address",
      "opening hours": "hours",
      "hours": "hours",
      "head teacher name": "headName",
      "headteacher name": "headName",
      "head teacher message": "headMessage",
      "headteacher message": "headMessage",
      "whatsapp number": "whatsapp",
      "whatsapp": "whatsapp",
      "facebook link": "facebook",
      "facebook": "facebook",
      "instagram link": "instagram",
      "instagram": "instagram",
    };
    const keys = Object.keys(fields)
      .sort((a, b) => b.length - a.length)
      .map((k) => k.replace(/\s+/g, "\\s+"))
      .join("|");
    if ((m = t.match(new RegExp(`^(?:set\\s+|change\\s+|update\\s+)?(?:the\\s+)?(${keys})\\s+(?:to|is)\\s+([\\s\\S]+)$`, "i")))) {
      const key = fields[m[1].toLowerCase().replace(/\s+/g, " ")];
      if (key) return aiUpdateWebsite({ [key]: m[2] });
    }
    if ((m = t.match(/^(show|hide|turn\s+(?:on|off))\s+(?:the\s+)?(notices|events|photo\s+gallery|gallery|teachers?\s+list|staff)(?:\s+on\s+the\s+website)?$/i))) {
      const on = /^(show|turn on)/i.test(m[1]);
      const what = m[3].toLowerCase();
      const key = what.startsWith("notice") ? "showNotices" : what.startsWith("event") ? "showEvents" : what.includes("gallery") ? "showGallery" : "showStaff";
      return aiUpdateWebsite({ [key]: on });
    }
    if ((m = t.match(/^(open|close)\s+(basic|shs|senior\s+high(?:\s+school)?)\s+admission$/i))) {
      return aiSetAdmission({ level: m[2], open: m[1].toLowerCase() === "open" });
    }
    if (/^publish(?:\s+the)?\s+website$/i.test(t)) return aiPublish();
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?school\s+name\s+(?:to|is)\s+(.+)$/i))) return aiUpdateIdentity({ name: m[1] });
    if ((m = t.match(/^(?:set\s+|change\s+)?(?:the\s+)?(?:school\s+)?motto\s+(?:to|is)\s+(.+)$/i))) return aiUpdateIdentity({ motto: m[1] });
    return null;
  }

  function websiteAiContext(): string {
    const { gallery: _gallery, heroImage: _hero, leaders: _leaders, ...plain } = form;
    return JSON.stringify({
      ...plain,
      galleryCount: gallery.length,
      leaderCount: form.leaders.length,
      savedOnThisComputer: !dirty,
      admission: { basicOpen: levelConfig(admSettings, "basic").open, shsOpen: levelConfig(admSettings, "shs").open },
      canChangeAdmission: Boolean(storedKey),
    });
  }

  const websiteAiActions = [
    {
      id: "update_website",
      description: "Change website text or visibility switches and save them on this computer",
      params: '{"tagline"?:string,"headline"?:string,"welcome"?:string,"about"?:string,"history"?:string,"mission"?:string,"vision"?:string,"values"?:string,"admissions"?:string,"email"?:string,"phone"?:string,"address"?:string,"hours"?:string,"headName"?:string,"headMessage"?:string,"facebook"?:string,"instagram"?:string,"whatsapp"?:string,"showNotices"?:boolean,"showEvents"?:boolean,"showGallery"?:boolean,"showStaff"?:boolean}',
      run: aiUpdateWebsite,
    },
    {
      id: "update_school_identity",
      description: "Change the school name or motto shown on the website",
      params: '{"name"?:string,"motto"?:string}',
      run: aiUpdateIdentity,
    },
    {
      id: "set_admission",
      description: "Open or close online admission for Basic or SHS",
      params: '{"level":"basic"|"shs","open":boolean}',
      run: aiSetAdmission,
    },
    { id: "publish_website", description: "Publish the saved website changes to the public link", run: aiPublish },
  ];

  const leaderLines = form.leaders.map((leader) => [leader.name, leader.role, leader.note ?? ""].filter(Boolean).join(" | ")).join("\n");
  const actions = (
    <>
      <Link className="btn" to={previewHref}>{tr("Preview website")}</Link>
      <button className="btn" onClick={saveLocal} disabled={busy !== ""}>{busy === "save" ? tr("Saving…") : tr("Save changes")}</button>
      <button className="btn btn-primary" onClick={() => void publishNow()} disabled={busy !== ""}>
        {busy === "publish" ? tr("Publishing…") : form.published ? tr("Update published website") : tr("Publish website")}
      </button>
    </>
  );

  return (
    <>
      {embedded ? (
        <div className="alert alert-info" style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <span>Every public website word, photo, contact and toggle can be edited here. Changes save in this school record; press <b>Publish website</b> to update the public link.</span>
            <span className="actions" style={{ marginTop: 0 }}>{actions}</span>
          </div>
        </div>
      ) : (
        <PageHead
          title="School Website"
          subtitle="Make a public landing page for your school. Visitors see school facts, classes, news, photos and contact details. Pupil records stay private."
          actions={actions}
        />
      )}

      {msg ? <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`} style={{ marginBottom: 14 }} role="status" aria-live="polite">{msg.text}</div> : null}

      <SettingsAI
        area="School Website settings"
        intro="Ask in plain words to change website words, contact details, visibility switches or admission open and close. Saved changes go live after you publish."
        getContext={websiteAiContext}
        actions={websiteAiActions}
        suggestions={[
          "Set headline to Welcome to our school",
          "Show notices on the website",
          "Close SHS admission",
          "Publish website",
        ]}
        local={localWebsite}
      />

      <div className="website-admin-grid">
        <Card>
          <CardHead title="Website content" action={dirty ? <Badge tone="amber">{tr("Unsaved changes")}</Badge> : undefined} />
          <div className="card-body">
            <div className="website-section-title">{tr("School identity")}</div>
            <div className="form-row">
              <Field label="School name" hint="This name shows on the website header, footer and page titles.">
                <input value={db.school.name} onChange={(e) => setSchoolField("name", e.target.value)} />
              </Field>
              <Field label="School motto" hint="This motto shows in the header, footer and about section.">
                <input value={db.school.motto} onChange={(e) => setSchoolField("motto", e.target.value)} />
              </Field>
            </div>
            <Field label="School logo" hint="It shows in the website header and footer. Use a clear picture on a plain background.">
              <div className="website-image-row">
                {db.school.logo ? <img src={db.school.logo} alt="" /> : null}
                <input type="file" accept="image/*" aria-label="School logo file" onChange={(e) => { void addLogo(e.target.files?.[0]); e.target.value = ""; }} />
                {db.school.logo ? <button className="btn btn-sm" type="button" onClick={() => setSchoolField("logo", "")}>{tr("Remove")}</button> : null}
              </div>
            </Field>
            <div className="form-row">
              <Field label={tr("School level")} hint={tr("Basic School uses the KG to Basic 9 layout. Senior High School uses SHS 1 to 3.")}>
                <select value={level} onChange={(e) => changeWebsiteLevel(e.target.value as SchoolLevel)}>
                  <option value="basic">{tr("Basic School (KG to Basic 9)")}</option>
                  <option value="shs">{tr("Senior High School (SHS 1 to 3)")}</option>
                </select>
              </Field>
              <Field label={tr("Opening hours")}>
                <input value={form.hours} onChange={(e) => set("hours", e.target.value)} placeholder="Monday to Friday, 7:30 am to 3:30 pm" />
              </Field>
            </div>
            <div className="form-row">
              <Field label={tr("Tagline")} hint={tr("A short line under the school name.")}>
                <input value={form.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder={db.school.motto} />
              </Field>
              <Field label={tr("Home headline")} hint={tr("The big heading on the home page.")}>
                <input value={form.headline} onChange={(e) => set("headline", e.target.value)} />
              </Field>
            </div>
            <div className="website-section-title">{tr("Welcome and about")}</div>
            <Field label={tr("Welcome text")}>
              <textarea rows={3} value={form.welcome} onChange={(e) => set("welcome", e.target.value)} />
            </Field>
            <Field label={tr("About the school")}>
              <textarea rows={3} value={form.about} onChange={(e) => set("about", e.target.value)} />
            </Field>
            <Field label={tr("School history")}>
              <textarea rows={3} value={form.history} onChange={(e) => set("history", e.target.value)} />
            </Field>
            <div className="form-row">
              <Field label={tr("Mission")}>
                <textarea rows={2} value={form.mission} onChange={(e) => set("mission", e.target.value)} />
              </Field>
              <Field label={tr("Vision")}>
                <textarea rows={2} value={form.vision} onChange={(e) => set("vision", e.target.value)} />
              </Field>
            </div>
            <Field label={tr("Core values")} hint={tr("Separate the values with commas.")}>
              <input value={form.values} onChange={(e) => set("values", e.target.value)} placeholder="Respect, Responsibility, Integrity, Hard Work" />
            </Field>
            <div className="website-section-title">{tr("Leadership and admissions")}</div>
            <div className="form-row">
              <Field label={tr("Head teacher name")} hint={tr("For a Senior High School, enter the headmaster or headmistress.")}>
                <input value={form.headName} onChange={(e) => set("headName", e.target.value)} />
              </Field>
              <Field label={tr("Head teacher message")}>
                <textarea rows={3} value={form.headMessage} onChange={(e) => set("headMessage", e.target.value)} />
              </Field>
            </div>
            <Field label={tr("Leadership team")} hint={tr("One person on each line: Name | Role | Short note (the note is optional).")}>
              <textarea rows={3} value={leaderLines} onChange={(e) => setLeaderLines(e.target.value)} placeholder={"Nana Adjei | School Administrator | Day to day running of the school"} />
            </Field>
            <Field label={tr("Admissions message")} hint={tr("Tell parents how to join the school.")}>
              <textarea rows={3} value={form.admissions} onChange={(e) => set("admissions", e.target.value)} />
            </Field>
            <div className="website-section-title">{tr("Contact and social links")}</div>
            <div className="form-row">
              <Field label={tr("Email")}>
                <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
              </Field>
              <Field label={tr("Phone")}>
                <input value={form.phone} onChange={(e) => set("phone", e.target.value)} />
              </Field>
            </div>
            <Field label={tr("Address")}>
              <input value={form.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <div className="form-row">
              <Field label={tr("Facebook link")}>
                <input value={form.facebook} onChange={(e) => set("facebook", e.target.value)} placeholder="https://facebook.com/…" />
              </Field>
              <Field label={tr("Instagram link")}>
                <input value={form.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="https://instagram.com/…" />
              </Field>
            </div>
            <div className="form-row">
              <Field label={tr("WhatsApp number")}>
                <input value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="024 000 0000" />
              </Field>
              <Field label={tr("Big home page photo")} hint={tr("It shows at the top of the landing page and in the gallery.")}>
                <div className="website-image-row">
                  {form.heroImage ? <img src={form.heroImage} alt="" /> : null}
                  <input type="file" accept="image/*" aria-label="Big home page photo file" onChange={(e) => { void addHero(e.target.files?.[0]); e.target.value = ""; }} />
                  {form.heroImage ? <button className="btn btn-sm" type="button" onClick={() => set("heroImage", undefined)}>{tr("Remove")}</button> : null}
                </div>
              </Field>
            </div>
            <div className="website-section-title">{tr("Photos and visibility")}</div>
            <Field label={tr("Photo gallery")} hint={tr("Add up to 8 photos. Each photo gets a short caption if you want one.")}>
              <div className="website-gallery-edit">
                {gallery.map((photo, i) => (
                  <div className="website-photo" key={`${photo.src.slice(-20)}-${i}`}>
                    <img src={photo.src} alt="" />
                    <input value={photo.caption} onChange={(e) => setCaption(i, e.target.value)} placeholder={tr("Caption")} aria-label={`${tr("Caption")} ${i + 1}`} />
                    <button className="btn btn-sm" type="button" onClick={() => removePhoto(i)}>{tr("Remove")}</button>
                  </div>
                ))}
                {gallery.length < 8 ? (
                  <label className="website-photo-add">
                    <span>{tr("Add photos")}</span>
                    <input type="file" accept="image/*" multiple onChange={(e) => { void addGallery(e.target.files); e.target.value = ""; }} />
                  </label>
                ) : null}
              </div>
            </Field>
            <div className="website-checks">
              <label className="website-check">
                <input type="checkbox" checked={form.showNotices} onChange={(e) => set("showNotices", e.target.checked)} />
                <span>{tr("Show the latest notices on the website")}</span>
              </label>
              <label className="website-check">
                <input type="checkbox" checked={form.showEvents} onChange={(e) => set("showEvents", e.target.checked)} />
                <span>{tr("Show upcoming events from the school calendar")}</span>
              </label>
              <label className="website-check">
                <input type="checkbox" checked={form.showGallery} onChange={(e) => set("showGallery", e.target.checked)} />
                <span>{tr("Show the photo gallery")}</span>
              </label>
              <label className="website-check">
                <input type="checkbox" checked={form.showStaff} onChange={(e) => set("showStaff", e.target.checked)} />
                <span>{level === "shs" ? tr("Show the staff list under Leadership & Staff") : tr("Show the teacher list under Leadership & Staff")}</span>
              </label>
            </div>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {tr("School name and motto come from Admin Settings. Classes, subjects and teachers come from your records. Notices come from the Notices page and events from the School Calendar. Only counts and public text are sent to the website server, never pupil records.")}
            </p>
            <div className="actions website-save-row">
              <button type="button" className="btn" onClick={saveLocal} disabled={busy !== ""}>
                {busy === "save" ? tr("Saving…") : tr("Save changes")}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void publishNow()} disabled={busy !== ""}>
                {busy === "publish" ? tr("Publishing…") : form.published ? tr("Update published website") : tr("Publish website")}
              </button>
            </div>
          </div>
        </Card>

        <div className="website-side">
          <Card>
            <CardHead
              title={tr("Online admission")}
              action={
                <Badge tone={levelConfig(admSettings, level).open ? "green" : "amber"}>
                  {levelConfig(admSettings, level).open ? tr("Open") : tr("Closed")}
                </Badge>
              }
            />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                {tr("Switch online admission on or off for each level. Parents can send new applications only when it is open. The admission portal uses this at once.")}
              </p>
              {admMsg ? <div className={`alert ${admMsg.ok ? "alert-info" : "alert-error"}`}>{admMsg.text}</div> : null}
              {!storedKey ? (
                <>
                  <p className="muted" style={{ marginBottom: 8 }}>
                    {tr("This browser does not have the website publish key yet. Publish the website from this browser, or paste the key from the browser that published it. Then these buttons work.")}
                  </p>
                  <div className="website-key-row" style={{ marginBottom: 10 }}>
                    <input
                      type="password"
                      value={admKey}
                      onChange={(e) => setAdmKey(e.target.value)}
                      placeholder={tr("Paste the publish key here")}
                      aria-label={tr("Paste the publish key for online admission")}
                      autoComplete="off"
                    />
                    <button type="button" className="btn btn-sm" onClick={connectAdmissionKey} disabled={!admKey.trim()}>
                      {tr("Save key")}
                    </button>
                  </div>
                </>
              ) : admBusy === "load" ? (
                <p className="muted" style={{ marginBottom: 8 }}>{tr("Loading admission status…")}</p>
              ) : null}
              <div className="adm-open-levels">
                {(["basic", "shs"] as AdmissionLevel[]).map((which) => {
                  const isOpen = levelConfig(admSettings, which).open;
                  return (
                    <div className={`adm-open-level ${isOpen ? "is-open" : "is-locked"}`} key={which}>
                      <span>{ADMISSION_LEVEL_NAMES[which]}</span>
                      <Badge tone={isOpen ? "green" : "red"}>{isOpen ? tr("Open") : tr("Closed")}</Badge>
                      <button
                        type="button"
                        className={`btn btn-sm${isOpen ? "" : " btn-gold"}`}
                        disabled={admBusy !== ""}
                        onClick={() => void setAdmissionOpen(which, !isOpen)}
                      >
                        {admBusy === which ? tr("Saving…") : isOpen ? tr("Close admission") : tr("Open admission")}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title="Public link" action={<Badge tone={form.published ? "green" : "amber"}>{form.published ? tr("Published") : tr("Not published")}</Badge>} />
            <div className="card-body">
              <div className="field">
                <label htmlFor="website-slug-input">{tr("Website address")}</label>
                <div className="website-slug">
                  <span>/site/</span>
                  <input
                    id="website-slug-input"
                    value={form.slug}
                    onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
                    onBlur={(e) => set("slug", slugify(e.target.value) || "school")}
                  />
                </div>
                <span className="hint">{tr("Use small letters, numbers and dashes.")}</span>
              </div>
              <div className="website-link-box">
                <code>{link}</code>
                <button className="btn btn-sm" onClick={() => void copyLink()}>{copied ? tr("Copied") : tr("Copy link")}</button>
              </div>
              {form.published && form.updatedAt ? (
                <p className="muted" style={{ margin: "10px 0 0" }}>{tr("Last published")}: {formatDateTime(form.updatedAt)}</p>
              ) : null}
              <div className="actions" style={{ marginTop: 12 }}>
                <a className="btn" href={link} target="_blank" rel="noreferrer">{tr("Open public link")}</a>
                <Link className="btn" to={previewHref}>{tr("Preview website")}</Link>
              </div>
              {form.published ? (
                <button className="btn btn-sm btn-danger" style={{ marginTop: 10 }} onClick={() => void removeFromServer()} disabled={busy !== ""}>
                  {busy === "unpublish" ? tr("Removing…") : tr("Remove from the public link")}
                </button>
              ) : null}
              <p className="muted" style={{ margin: "12px 0 0" }}>
                {tr("Publishing sends the public school information to the server so anyone with the link can open the website. The website works on this computer before you publish, as a preview. Only a browser with the publish key can publish this address again.")}
              </p>
              <details className="website-key">
                <summary>{tr("Update this website from another browser")}</summary>
                <p className="muted" style={{ margin: "8px 0 0" }}>
                  {tr("This browser keeps a private key for this website address. Copy the key, then paste it in School Website on the other browser to publish updates or remove the website there.")}
                </p>
                {storedKey ? (
                  <div className="website-link-box">
                    <code>{tr("Publish key is kept in this browser")}</code>
                    <button className="btn btn-sm" onClick={() => void copyKey()}>{keyCopied ? tr("Copied") : tr("Copy key")}</button>
                  </div>
                ) : (
                  <p className="muted" style={{ margin: "8px 0 0" }}>
                    {tr("No key in this browser yet. Publish the website here first, or paste the key from the browser that published it.")}
                  </p>
                )}
                <div className="website-key-row">
                  <input
                    type="password"
                    value={pastedKey}
                    onChange={(e) => setPastedKey(e.target.value)}
                    placeholder={tr("Paste the publish key here")}
                    aria-label={tr("Paste the publish key here")}
                    autoComplete="off"
                  />
                  <button className="btn btn-sm" onClick={keepKey} disabled={!pastedKey.trim()}>{tr("Keep key in this browser")}</button>
                </div>
              </details>
            </div>
          </Card>

          <Card>
            <CardHead title="What the website shows" />
            <div className="card-body">
              <ul className="website-list">
                <li>{tr("Header with the school logo, name, motto and section links")}</li>
                <li>{tr("Hero with a school photo, welcome text, mission and action buttons")}</li>
                <li>{tr("Quick access cards for students, parents, teachers, administration, admissions and results")}</li>
                <li>{tr("About, history, mission, vision, core values and head teacher message")}</li>
                <li>{tr("Leadership team and staff")}</li>
                <li>{tr("Academics, curriculum, classes and subjects for the chosen level")}</li>
                <li>{tr("Admissions steps, school life, news and events")}</li>
                <li>{tr("Photo gallery, contact details, map, opening hours and social links")}</li>
                <li>{tr("Footer with quick links, admission links, privacy policy, terms of use and school motto")}</li>
              </ul>
              <p className="muted" style={{ margin: "8px 0 0" }}>
                {tr("The website has its own public address. It does not show scores, fees, attendance or any pupil record.")}
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
