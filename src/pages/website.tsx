import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { readPortalLevel } from "../lib/level";
import { useI18n } from "../lib/language";
import { Badge, Card, CardHead, Field, PageHead } from "../components/ui";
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
        <div className="site-foot-credit no-translate">SkulFlow by shacomputec · Hard Works Never Fail</div>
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
      />
    );
  }
  if (localPreview) {
    return <SchoolLanding site={localSite} preview previewBackHref="/website" portalHref="/login" admissionsHref={`/admissions/${localSlug}`} />;
  }
  if (!remote.loaded) {
    return <SiteMessage title={tr("Loading school website…")} text={tr("Please wait a moment.")} />;
  }
  if (!remote.site) {
    return (
      <SiteMessage title={tr("Website not found")} text={remote.error || tr("This school website is not published yet.")}>
        <Link className="btn btn-gold" to="/login">{tr("Staff sign in")}</Link>
      </SiteMessage>
    );
  }
  return <SchoolLanding site={remote.site} portalHref="/login" admissionsHref={`/admissions/${slugParam}`} />;
}

/* ------------------------------------------------------------------ */
/* Admin editor: School Website                                       */
/* ------------------------------------------------------------------ */

export function SchoolWebsiteAdmin({ embedded = false }: { embedded?: boolean } = {}) {
  // The public website shows the whole school, so the editor always reads the full records.
  const store = useStore();
  const db = store.rawDb;
  const update = store.update;
  const { tr } = useI18n();
  const saved = useMemo<WebsiteSettings>(() => ({ ...defaultWebsiteSettings(db.school), ...(db.website ?? {}) }), [db.school, db.website]);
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

  async function setAdmissionOpen(which: AdmissionLevel, open: boolean) {
    if (admBusy) return;
    if (!storedKey) {
      setAdmMsg({ ok: false, text: "Publish the website in this browser first. Then you can open or close online admission." });
      return;
    }
    setAdmBusy(which);
    setAdmMsg(null);
    const base = normalizeAdmissionSettings(admSettings) ?? admSettings;
    const next: AdmissionSettings = { ...base, [which]: { ...base[which], open } };
    const res = await adminAdmission<{ settings?: unknown }>(cleanSlug, storedKey, { action: "save-settings", settings: next });
    setAdmBusy("");
    if (!res.ok) {
      setAdmMsg({ ok: false, text: res.error || "Could not change the admission status. Check your internet connection and try again." });
      return;
    }
    setAdmSettings(normalizeAdmissionSettings(res.settings) || next);
    setAdmMsg({
      ok: true,
      text: `${ADMISSION_LEVEL_NAMES[which]} online admission is now ${open ? "open" : "closed"}.`,
    });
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

  async function publishNow() {
    if (busy) return;
    setBusy("publish");
    setMsg(null);
    const slug = slugify(form.slug);
    if (slug.length < 2) {
      setBusy("");
      setMsg({ ok: false, text: "Enter a website address with at least 2 letters or numbers." });
      return;
    }
    const local: WebsiteSettings = { ...form, slug, published: saved.published && slug === saved.slug };
    const data = buildPublicSite({ ...db, website: { ...local, published: true } });
    data.website = { ...data.website, published: true };
    const res = await publishWebsite(data);
    setBusy("");
    if (!res.ok) {
      storeLocal(local);
      setMsg({ ok: false, text: res.error || "Could not publish the website. Try again." });
      return;
    }
    const published: WebsiteSettings = { ...local, published: true, updatedAt: res.updatedAt || new Date().toISOString() };
    storeLocal(published);
    setKeyTick((n) => n + 1);
    setMsg({ ok: true, text: `Website published. Anyone with the link can open it now: ${publicSiteUrl(slug)}` });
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

      {msg ? <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`} style={{ marginBottom: 14 }}>{msg.text}</div> : null}

      <div className="website-admin-grid">
        <Card>
          <CardHead title="Website content" action={dirty ? <Badge tone="amber">{tr("Unsaved changes")}</Badge> : undefined} />
          <div className="card-body">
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
                <input type="file" accept="image/*" onChange={(e) => { void addLogo(e.target.files?.[0]); e.target.value = ""; }} />
                {db.school.logo ? <button className="btn btn-sm" type="button" onClick={() => setSchoolField("logo", "")}>{tr("Remove")}</button> : null}
              </div>
            </Field>
            <div className="form-row">
              <Field label={tr("School level")} hint={tr("Basic School uses the KG to Basic 9 layout. Senior High School uses SHS 1 to 3.")}>
                <select value={level} onChange={(e) => set("level", e.target.value as SchoolLevel)}>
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
            <div className="form-row">
              <Field label={tr("Head teacher name")}>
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
                  <input type="file" accept="image/*" onChange={(e) => { void addHero(e.target.files?.[0]); e.target.value = ""; }} />
                  {form.heroImage ? <button className="btn btn-sm" type="button" onClick={() => set("heroImage", undefined)}>{tr("Remove")}</button> : null}
                </div>
              </Field>
            </div>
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
                <span>{tr("Show the teacher list under Leadership & Staff")}</span>
              </label>
            </div>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {tr("School name and motto come from Admin Settings. Classes, subjects and teachers come from your records. Notices come from the Notices page and events from the School Calendar. Only counts and public text are sent to the website server, never pupil records.")}
            </p>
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
                <p className="muted" style={{ marginBottom: 8 }}>
                  {tr("Publish the website in this browser to change admission. The buttons work after the website is published here.")}
                </p>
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
                <li>{tr("Footer with quick links, admission links, privacy policy, terms of use and developer credit")}</li>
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
