import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AdmissionFormSheets, AdmissionLetterSheet, SheetModal } from "../components/AdmissionSheets";
import { prepareImage } from "../lib/image";
import { useStore } from "../lib/StoreContext";
import {
  ADMISSION_ALLOWED_MIME,
  ADMISSION_FILE_ACCEPT,
  ADMISSION_LEVEL_NAMES,
  ADMISSION_UPLOAD_KINDS,
  admissionOpen,
  checkAdmissionStatus,
  clearDraft,
  downloadAdmissionTemplate,
  emptyApplicant,
  enabledProgrammes,
  fileProblem,
  findProgramme,
  forgetApplication,
  formatAdmissionDate,
  formatAdmissionDateTime,
  formatBytes,
  levelConfig,
  loadAdmissionSettings,
  loadDraft,
  loadMine,
  maxFileBytes,
  newDraftReference,
  readAdmissionLevel,
  readFileAsDataUrl,
  rememberApplication,
  saveBlob,
  saveDraft,
  submitManualApplication,
  submitOnlineApplication,
  todayISO,
  updateMineStatus,
  validateApplicant,
  writeAdmissionLevel,
} from "../lib/admissions";
import type {
  AdmissionApplication,
  AdmissionLevel,
  AdmissionSettings,
  AdmissionStatus,
  ApplicantData,
  MyApplication,
  OnlineDraft,
  UploadFileInput,
  UploadKind,
} from "../lib/admissions";

type SettingsState = { loaded: boolean; settings: AdmissionSettings | null; counts: Record<AdmissionLevel, Record<string, number>>; error: string };
const EMPTY_COUNTS: Record<AdmissionLevel, Record<string, number>> = { basic: {}, shs: {} };

function statusTone(status: AdmissionStatus): "amber" | "navy" | "gold" | "green" | "red" | "neutral" {
  if (status === "Approved") return "green";
  if (status === "Rejected") return "red";
  if (status === "Under Review") return "navy";
  if (status === "Corrections Requested") return "gold";
  if (status === "Waitlist") return "neutral";
  return "amber";
}

function StatusPill({ status }: { status: AdmissionStatus }) {
  return <span className={`adm-pill adm-pill-${statusTone(status)}`}>{status}</span>;
}

/* ------------------------------------------------------------------ */
/* Shared public page chrome                                          */
/* ------------------------------------------------------------------ */

function AdmHeader({ settings, slug }: { settings: AdmissionSettings; slug: string }) {
  const name = settings.school.name || "School";
  return (
    <header className="admp-nav">
      <div className="admp-wrap admp-nav-row">
        <Link className="site-brand" to={`/admissions/${slug}`}>
          <span className="brand-mark">{settings.school.logo ? <img src={settings.school.logo} alt="" /> : name.slice(0, 1).toUpperCase()}</span>
          <span>
            <strong>{name}</strong>
            <em>Admissions</em>
          </span>
        </Link>
        <nav className="admp-links" aria-label="Admission pages">
          <Link to={`/admissions/${slug}`}>Admissions home</Link>
          <Link to={`/admissions/${slug}/status`}>Check status</Link>
          <Link to={`/site/${slug}`}>School website</Link>
        </nav>
      </div>
    </header>
  );
}

function AdmFooter({ settings }: { settings: AdmissionSettings }) {
  return (
    <footer className="admp-footer">
      <div className="admp-wrap">
        <span>
          © {new Date().getFullYear()} {settings.school.name}. Admissions.
        </span>
        <span className="site-foot-credit no-translate">SkulFlow by shacomputec · Hard Works Never Fail</span>
      </div>
    </footer>
  );
}

function AdmMessage({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="admp-page">
      <div className="admp-message">
        <span className="brand-mark">S</span>
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="admp-message-links">{children}</div>
        <div className="site-foot-credit no-translate">SkulFlow by shacomputec · Hard Works Never Fail</div>
      </div>
    </div>
  );
}

function levelHref(slug: string, level: AdmissionLevel, step = ""): string {
  return `/admissions/${slug}/${level}${step ? `/${step}` : ""}`;
}

function LevelTabs({ slug, level }: { slug: string; level: AdmissionLevel }) {
  return (
    <div className="admp-level-tabs" role="group" aria-label="Choose admission level">
      {(["basic", "shs"] as AdmissionLevel[]).map((tab) => (
        <Link
          key={tab}
          to={levelHref(slug, tab)}
          className={`admp-level-tab${tab === level ? " is-active" : ""}`}
          onClick={() => writeAdmissionLevel(tab)}
        >
          <strong>{ADMISSION_LEVEL_NAMES[tab]}</strong>
          <span>{tab === "basic" ? "Nursery · KG 1 to Basic 9" : "SHS 1 placement · SHS 2 and 3 transfers"}</span>
        </Link>
      ))}
    </div>
  );
}

/** Point visitors to a school website when no website address is in the link. */
export function AdmissionNoSchool() {
  return (
    <AdmMessage title="Admissions" text="Open your school's website, then choose Admissions to apply online or upload a completed form.">
      <Link className="btn btn-gold" to="/site">Find a school website</Link>
      <Link className="btn admp-btn-light" to="/login">Staff sign in</Link>
    </AdmMessage>
  );
}

/* ------------------------------------------------------------------ */
/* Public route entry: /admissions/:slug/...                          */
/* ------------------------------------------------------------------ */

export function PublicAdmissions() {
  const { pathname } = useLocation();
  const { user } = useStore();
  const canManageAdmissions = Boolean(user && (user.role === "admin" || user.role === "head" || user.role === "developer"));
  const parts = pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p).toLowerCase());
  const slug = parts[1] && /^[a-z0-9][a-z0-9-]{1,47}$/.test(parts[1]) ? parts[1] : "";
  const rawLevel = parts[2] === "basic" || parts[2] === "shs" ? (parts[2] as AdmissionLevel) : "";
  const rawStep = rawLevel && ["apply", "manual", "upload"].includes(parts[3] || "") ? parts[3] : parts[2] === "status" ? "status" : "";
  const [state, setState] = useState<SettingsState>({ loaded: false, settings: null, counts: EMPTY_COUNTS, error: "" });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setState({ loaded: false, settings: null, counts: EMPTY_COUNTS, error: "" });
    void loadAdmissionSettings(slug).then((res) => {
      if (cancelled) return;
      if (res.ok && res.settings) {
        setState({ loaded: true, settings: res.settings, counts: res.counts ?? EMPTY_COUNTS, error: "" });
      } else {
        setState({ loaded: true, settings: null, counts: EMPTY_COUNTS, error: res.error || "This school has not opened its admission portal yet." });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (!slug) return <AdmissionNoSchool />;
  if (!state.loaded) return <AdmMessage title="Loading admissions…" text="Please wait a moment." />;
  if (!state.settings) {
    return (
      <AdmMessage title="Admissions are not open yet" text={state.error || "This school has not opened its admission portal yet."}>
        <Link className="btn btn-gold" to={`/site/${slug}`}>Back to school website</Link>
        {canManageAdmissions ? (
          <Link className="btn admp-btn-light" to="/admission">Open Admission Management</Link>
        ) : (
          <Link className="btn admp-btn-light" to="/login">School staff sign in</Link>
        )}
      </AdmMessage>
    );
  }

  const settings = state.settings;
  const level: AdmissionLevel = rawLevel || readAdmissionLevel();
  const header = <AdmHeader settings={settings} slug={slug} />;
  const footer = <AdmFooter settings={settings} />;

  let body: React.ReactNode;
  if (!rawLevel && rawStep === "status") {
    body = <StatusPage slug={slug} settings={settings} />;
  } else if (!rawLevel) {
    body = <LandingPage slug={slug} settings={settings} counts={state.counts} level={level} />;
  } else if (rawStep === "apply") {
    body = <ApplyPage slug={slug} settings={settings} level={level} />;
  } else if (rawStep === "manual") {
    body = <ManualPage slug={slug} settings={settings} level={level} />;
  } else if (rawStep === "upload") {
    body = <UploadPage slug={slug} settings={settings} level={level} />;
  } else {
    body = <LandingPage slug={slug} settings={settings} counts={state.counts} level={level} />;
  }

  return (
    <div className="admp-page">
      {header}
      {body}
      {footer}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Admission landing page                                          */
/* ------------------------------------------------------------------ */

function classVacancy(capacity: number, approved: number): { text: string; full: boolean } {
  if (!capacity) return { text: "Open", full: false };
  const left = Math.max(0, capacity - approved);
  if (left === 0) return { text: `Full (${approved} of ${capacity}) — waiting list`, full: true };
  return { text: `${left} of ${capacity} places left`, full: false };
}

function LandingPage({
  slug,
  settings,
  counts,
  level,
}: {
  slug: string;
  settings: AdmissionSettings;
  counts: Record<AdmissionLevel, Record<string, number>>;
  level: AdmissionLevel;
}) {
  const config = levelConfig(settings, level);
  const open = admissionOpen(settings, level);
  const programmes = level === "shs" ? enabledProgrammes(settings) : [];
  return (
    <main className="admp-wrap admp-landing">
      <section className="admp-hero">
        <div className="admp-hero-text">
          <div className="admp-kicker">Admissions · {config.academicYear}</div>
          <h1>Join {settings.school.name}</h1>
          <p>
            Apply online, download and fill the official form by hand, or upload a completed form. Use the same page to track your application.
          </p>
          <div className="admp-hero-meta">
            <span className={`adm-pill adm-pill-${open.open ? "green" : "red"}`}>{open.open ? "Applications open" : "Applications closed"}</span>
            {config.deadline ? <span className="admp-meta-chip">Deadline: {formatAdmissionDate(config.deadline)}</span> : null}
            <span className="admp-meta-chip">Academic year {config.academicYear}</span>
            {settings.school.phone ? <span className="admp-meta-chip">☎ {settings.school.phone}</span> : null}
          </div>
          {!open.open ? <div className="admp-alert adm-alert-amber">{open.reason} You can still check the status of an application you sent earlier.</div> : null}
        </div>
        <LevelTabs slug={slug} level={level} />
      </section>

      <section className="admp-options" aria-label="Three ways to apply">
        <article className="admp-option">
          <span className="admp-option-num">01</span>
          <em className="admp-tag">Digital Application</em>
          <h2>Online Admission Application</h2>
          <p>Fill in the application form online, save your progress, and download a completed A4 PDF copy.</p>
          <div className="admp-option-actions">
            <Link className={`btn btn-gold${open.open ? "" : " is-disabled"}`} to={levelHref(slug, level, "apply")} aria-disabled={!open.open}>
              Start online application
            </Link>
            <span className="admp-small">Save and return any time on this device.</span>
          </div>
        </article>
        <article className="admp-option">
          <span className="admp-option-num">02</span>
          <em className="admp-tag">Manual Application</em>
          <h2>Download &amp; Fill by Hand</h2>
          <p>Download the official blank school admission form, print it on A4 paper, and fill it with a pen.</p>
          <div className="admp-option-actions">
            <Link className="btn" to={levelHref(slug, level, "manual")}>Download blank form &amp; steps</Link>
            <span className="admp-small">{settings.templates?.[level] ? "Official school PDF available." : "Computer-made A4 form available."}</span>
          </div>
        </article>
        <article className="admp-option">
          <span className="admp-option-num">03</span>
          <em className="admp-tag">Document Submission</em>
          <h2>Upload Completed Form</h2>
          <p>Upload a scanned PDF or clear photographs of the completed form, together with the supporting documents.</p>
          <div className="admp-option-actions">
            <Link className={`btn${open.open ? "" : " is-disabled"}`} to={levelHref(slug, level, "upload")} aria-disabled={!open.open}>
              Upload completed form
            </Link>
            <span className="admp-small">PDF, JPG, JPEG or PNG. Up to {settings.maxFileMb} MB per file.</span>
          </div>
        </article>
      </section>

      <section className="admp-status-strip">
        <div>
          <strong>Already sent an application?</strong>
          <span>Track the status, answer a correction request, and download your admission letter.</span>
        </div>
        <Link className="btn btn-gold" to={`/admissions/${slug}/status`}>Check application status</Link>
      </section>

      <section className="admp-grid-2">
        <div className="admp-card">
          <h2>Admission requirements</h2>
          <ul className="admp-list">
            {config.requirements
              .split(/\n|;/)
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line) => (
                <li key={line}>{line}</li>
              ))}
          </ul>
        </div>
        <div className="admp-card">
          <h2>How to apply</h2>
          <ol className="admp-list admp-list-num">
            {config.instructions
              .split(/\n|;/)
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line) => (
                <li key={line}>{line}</li>
              ))}
          </ol>
        </div>
      </section>

      <section className="admp-card">
        <h2>Classes and vacancies · {ADMISSION_LEVEL_NAMES[level]}</h2>
        {config.classes.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Capacity</th>
                  <th>Vacancies</th>
                </tr>
              </thead>
              <tbody>
                {config.classes.map((cls) => {
                  const approved = counts[level]?.[cls.name] || 0;
                  const vac = classVacancy(cls.capacity, approved);
                  return (
                    <tr key={cls.name}>
                      <td><strong>{cls.name}</strong></td>
                      <td>{cls.capacity || "Open"}</td>
                      <td><span className={vac.full ? "adm-text-red" : "adm-text-green"}>{vac.text}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="admp-small">The school has not listed classes for this level yet. Call the school office for help.</p>
        )}
        <div className="admp-note">
          {level === "shs"
            ? "SHS 1 applicants use their placement or apply for a place. SHS 2 and SHS 3 applicants need an approved transfer."
            : "Nursery, KG 1 and KG 2 welcome new pupils. Basic 1 to Basic 9 places depend on the class capacity above."}
        </div>
      </section>

      {level === "shs" ? (
        <section className="admp-card">
          <h2>SHS programmes and elective courses</h2>
          <p className="admp-small">Choose one programme on the form, then choose three elective subjects from that programme. Ask the school office if you are not sure.</p>
          <div className="admp-core">
            <strong>Core subjects (every student):</strong>{" "}
            {config.coreSubjects.length ? config.coreSubjects.join(" · ") : "Listed by the school office"}
          </div>
          {programmes.length ? (
            <div className="admp-programmes">
              {programmes.map((programme) => (
                <div className="admp-programme" key={programme.name}>
                  <h3>{programme.name}</h3>
                  <div className="admp-chips">
                    {programme.electives.map((subject) => (
                      <span key={subject}>{subject}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="admp-small">The school has not switched on any SHS programmes yet. Call the school office for the courses offered.</p>
          )}
        </section>
      ) : null}

      {settings.school.address || settings.school.email ? (
        <section className="admp-card admp-contact">
          <h2>Talk to the school office</h2>
          <p className="admp-small">
            {settings.school.address ? <span>{settings.school.address}</span> : null}
            {settings.school.phone ? <span> · ☎ {settings.school.phone}</span> : null}
            {settings.school.email ? <span> · ✉ {settings.school.email}</span> : null}
          </p>
        </section>
      ) : null}
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* Form inputs shared by the public pages                             */
/* ------------------------------------------------------------------ */

function TextField({
  label,
  value,
  onChange,
  type = "text",
  placeholder = "",
  required = false,
  wide = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  wide?: boolean;
}) {
  return (
    <label className={`adm-field${wide ? " wide" : ""}`}>
      <span>{label}{required ? <b> *</b> : null}</span>
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder = "Choose",
  required = false,
  disabled = false,
  wide = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  wide?: boolean;
}) {
  return (
    <label className={`adm-field${wide ? " wide" : ""}`}>
      <span>{label}{required ? <b> *</b> : null}</span>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function ClosedNotice({ slug, reason }: { slug: string; reason: string }) {
  return (
    <div className="admp-wrap admp-landing">
      <div className="admp-card admp-closed">
        <h1>Applications are closed</h1>
        <p>{reason}</p>
        <p className="admp-small">You can still check an application you already sent.</p>
        <div className="admp-actions">
          <Link className="btn btn-gold" to={`/admissions/${slug}/status`}>Check application status</Link>
          <Link className="btn" to={`/admissions/${slug}`}>Back to admissions</Link>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Online application form                                         */
/* ------------------------------------------------------------------ */

function draftStart(slug: string, level: AdmissionLevel, academicYear: string): OnlineDraft {
  const existing = loadDraft(slug, level);
  const base = emptyApplicant(academicYear);
  if (existing) {
    const merged: ApplicantData = { ...base, ...existing.data, academicYear: existing.data.academicYear || academicYear };
    return { reference: existing.reference || newDraftReference(), data: merged, savedAt: existing.savedAt || "" };
  }
  return { reference: newDraftReference(), data: base, savedAt: "" };
}

function ApplyPage({ slug, settings, level }: { slug: string; settings: AdmissionSettings; level: AdmissionLevel }) {
  const config = levelConfig(settings, level);
  const open = admissionOpen(settings, level);
  const [draft, setDraft] = useState<OnlineDraft>(() => draftStart(slug, level, config.academicYear));
  const [errors, setErrors] = useState<string[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [submitted, setSubmitted] = useState<{ reference: string; status: AdmissionStatus; data: ApplicantData } | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);
  const programmes = level === "shs" ? enabledProgrammes(settings) : [];

  const data = draft.data;

  function update(patch: Partial<ApplicantData>) {
    setDraft((current) => {
      const next: OnlineDraft = { ...current, data: { ...current.data, ...patch }, savedAt: new Date().toISOString() };
      saveDraft(slug, level, next);
      return next;
    });
    if (submitError) setSubmitError("");
    if (errors.length) setErrors([]);
    setSavedNote("");
  }

  function chooseProgramme(name: string) {
    const programme = findProgramme(settings, name);
    const allowed = programme?.electives ?? [];
    update({
      programme: name,
      elective1: allowed.includes(data.elective1) ? data.elective1 : "",
      elective2: allowed.includes(data.elective2) ? data.elective2 : "",
      elective3: allowed.includes(data.elective3) ? data.elective3 : "",
      additionalElective: allowed.includes(data.additionalElective) ? data.additionalElective : "",
      preferredProgramme: data.preferredProgramme === name ? "" : data.preferredProgramme,
    });
  }

  function saveNow() {
    const next: OnlineDraft = { ...draft, savedAt: new Date().toISOString() };
    setDraft(next);
    saveDraft(slug, level, next);
    setSavedNote(`Saved on this device at ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. Return to this page to continue.`);
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError("");
    if (!file.type.startsWith("image/")) {
      setPhotoError("Choose a picture file for the passport photograph (JPG or PNG).");
      return;
    }
    setPhotoBusy(true);
    try {
      const image = await prepareImage(file, 400, 0.82);
      update({ photo: image });
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : "Could not read that picture. Choose another file.");
    } finally {
      setPhotoBusy(false);
    }
  }

  function checkForm(): string[] {
    const problems = validateApplicant(level, settings, data);
    if (level === "shs" && !programmes.length) problems.unshift("The school has not listed its SHS programmes yet. Call the school office.");
    setErrors(problems);
    return problems;
  }

  function openPreview() {
    if (checkForm().length) return;
    setPreviewOpen(true);
  }

  async function submit() {
    if (submitting) return;
    setSubmitError("");
    if (checkForm().length) return;
    if (level === "shs" && !programmes.length) return;
    setSubmitting(true);
    const payload: ApplicantData = { ...data, reference: draft.reference, academicYear: config.academicYear, dateSigned: data.dateSigned || todayISO() };
    const res = await submitOnlineApplication(slug, level, payload);
    setSubmitting(false);
    if (!res.ok || !res.reference) {
      setErrors(res.problems && res.problems.length ? res.problems : []);
      setSubmitError(res.error || "Could not submit the application. Try again.");
      return;
    }
    const reference = res.reference;
    const status = res.status || "Pending";
    clearDraft(slug, level);
    setSubmitted({ reference, status, data: payload });
    const mine: MyApplication = {
      slug,
      reference,
      level,
      method: "online",
      name: payload.fullName,
      className: payload.className,
      phone: payload.guardianPhone,
      status,
      savedAt: new Date().toISOString(),
    };
    rememberApplication(mine);
  }

  function startAnother() {
    const fresh: OnlineDraft = { reference: newDraftReference(), data: emptyApplicant(config.academicYear), savedAt: "" };
    setDraft(fresh);
    setSubmitted(null);
    setErrors([]);
    setSubmitError("");
    setSavedNote("");
  }

  if (!open.open && !submitted) return <ClosedNotice slug={slug} reason={open.reason} />;

  if (submitted) {
    return (
      <main className="admp-wrap admp-form-page">
        <div className="admp-success">
          <span className="admp-success-mark">✓</span>
          <div>
            <h1>Application submitted</h1>
            <p>Keep your reference number and guardian phone number. Use them to check your status.</p>
            <div className="admp-ref-box">
              <span>Application reference number</span>
              <strong>{submitted.reference}</strong>
              <em>Status: {submitted.status}</em>
            </div>
            <div className="admp-actions">
              <button type="button" className="btn btn-gold" onClick={() => setPdfOpen(true)}>Preview &amp; download completed A4 PDF</button>
              <Link className="btn" to={`/admissions/${slug}/status`}>Check application status</Link>
              <button type="button" className="btn" onClick={startAnother}>Start another application</button>
            </div>
          </div>
        </div>
        {pdfOpen ? (
          <SheetModal title="Admission application — A4 form" fileName={`admission-${submitted.reference}.pdf`} onClose={() => setPdfOpen(false)}>
            <AdmissionFormSheets settings={settings} level={level} data={submitted.data} reference={submitted.reference} />
          </SheetModal>
        ) : null}
      </main>
    );
  }

  const electives = data.programme ? findProgramme(settings, data.programme)?.electives ?? [] : [];
  const otherProgrammes = programmes.map((p) => p.name).filter((name) => name !== data.programme);
  const additionalOptions = electives.filter((e) => e !== data.elective1 && e !== data.elective2 && e !== data.elective3);

  return (
    <main className="admp-wrap admp-form-page">
      <div className="admp-form-head">
        <div>
          <Link className="admp-back" to={levelHref(slug, level)}>← Back to admissions</Link>
          <h1>Online Admission Application</h1>
          <p>{ADMISSION_LEVEL_NAMES[level]} · Academic year {config.academicYear} · Reference <strong>{draft.reference}</strong></p>
        </div>
        <LevelTabs slug={slug} level={level} />
      </div>

      {draft.savedAt || savedNote ? (
        <div className="admp-saved-note">Draft saved on this device{draft.savedAt ? ` · ${formatAdmissionDateTime(draft.savedAt)}` : ""}. {savedNote}</div>
      ) : (
        <div className="admp-saved-note">Your progress is saved on this device as you type. You can close the page and continue later.</div>
      )}

      {errors.length ? (
        <div className="admp-alert adm-alert-red" role="alert">
          <strong>Check these before you continue:</strong>
          <ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      ) : null}
      {submitError ? <div className="admp-alert adm-alert-red" role="alert">{submitError}</div> : null}

      <section className="admp-card">
        <h2>Applicant details</h2>
        <div className="adm-form-grid">
          <TextField label="Full name (surname first, as on birth certificate)" value={data.fullName} onChange={(v) => update({ fullName: v })} required wide />
          <label className="adm-field">
            <span>Gender<b> *</b></span>
            <select value={data.gender} onChange={(e) => update({ gender: e.target.value === "F" ? "F" : e.target.value === "M" ? "M" : "" })}>
              <option value="">Choose</option>
              <option value="M">Male</option>
              <option value="F">Female</option>
            </select>
          </label>
          <TextField label="Date of birth" value={data.dob} onChange={(v) => update({ dob: v })} type="date" required />
          <TextField label="Nationality" value={data.nationality} onChange={(v) => update({ nationality: v })} />
          <TextField label="Hometown" value={data.hometown} onChange={(v) => update({ hometown: v })} />
          <TextField label="Birth certificate number" value={data.birthCertNo} onChange={(v) => update({ birthCertNo: v })} />
          <SelectField
            label="Class applying for"
            value={data.className}
            onChange={(v) => update({ className: v })}
            options={config.classes.map((c) => c.name)}
            placeholder="Choose a class"
            required
          />
          <TextField label="Academic year" value={config.academicYear} onChange={() => undefined} />
          <TextField label="Previous school" value={data.previousSchool} onChange={(v) => update({ previousSchool: v })} />
          <TextField label="Last class completed" value={data.previousClass} onChange={(v) => update({ previousClass: v })} />
        </div>
      </section>

      {level === "shs" ? (
        <section className="admp-card">
          <h2>SHS programme and electives</h2>
          {!programmes.length ? (
            <div className="admp-alert adm-alert-amber">The school has not listed its SHS programmes yet. Call the school office for the courses offered.</div>
          ) : (
            <>
              <div className="admp-core">
                <strong>Core subjects:</strong> {config.coreSubjects.length ? config.coreSubjects.join(" · ") : "Given by the school"}
              </div>
              <div className="adm-form-grid">
                <SelectField label="Programme" value={data.programme} onChange={chooseProgramme} options={programmes.map((p) => p.name)} placeholder="Choose your programme" required />
                <SelectField
                  label="Preferred programme option (second choice)"
                  value={data.preferredProgramme}
                  onChange={(v) => update({ preferredProgramme: v })}
                  options={otherProgrammes}
                  placeholder="Optional"
                  disabled={!data.programme}
                />
                <SelectField label="Elective 1" value={data.elective1} onChange={(v) => update({ elective1: v })} options={electives} placeholder={data.programme ? "Choose an elective" : "Choose a programme first"} required disabled={!data.programme} />
                <SelectField label="Elective 2" value={data.elective2} onChange={(v) => update({ elective2: v })} options={electives.filter((e) => e !== data.elective1)} placeholder={data.programme ? "Choose an elective" : "Choose a programme first"} required disabled={!data.programme} />
                <SelectField label="Elective 3" value={data.elective3} onChange={(v) => update({ elective3: v })} options={electives.filter((e) => e !== data.elective1 && e !== data.elective2)} placeholder={data.programme ? "Choose an elective" : "Choose a programme first"} required disabled={!data.programme} />
                <SelectField label="Additional elective (optional)" value={data.additionalElective} onChange={(v) => update({ additionalElective: v })} options={additionalOptions} placeholder={data.programme ? "Optional" : "Choose a programme first"} disabled={!data.programme} />
              </div>
              {data.programme ? (
                <div className="admp-selected-summary">
                  <strong>{data.programme}</strong> — elective courses: {electives.join(", ")}
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}

      <section className="admp-card">
        <h2>Parent / guardian details</h2>
        <div className="adm-form-grid">
          <TextField label="Parent / guardian full name" value={data.guardianName} onChange={(v) => update({ guardianName: v })} required />
          <TextField label="Relationship to applicant" value={data.guardianRelation} onChange={(v) => update({ guardianRelation: v })} placeholder="Mother, father, guardian" />
          <TextField label="Phone number" value={data.guardianPhone} onChange={(v) => update({ guardianPhone: v })} type="tel" required />
          <TextField label="Alternative phone" value={data.guardianAltPhone} onChange={(v) => update({ guardianAltPhone: v })} type="tel" />
          <TextField label="Email address" value={data.guardianEmail} onChange={(v) => update({ guardianEmail: v })} type="email" />
          <TextField label="Occupation" value={data.guardianOccupation} onChange={(v) => update({ guardianOccupation: v })} />
          <TextField label="Residential / postal address" value={data.guardianAddress} onChange={(v) => update({ guardianAddress: v })} wide />
        </div>
      </section>

      <section className="admp-card">
        <h2>Academic history</h2>
        <div className="adm-form-grid">
          <TextField label="Previous school(s) attended" value={data.previousSchool} onChange={(v) => update({ previousSchool: v })} wide />
          <TextField label="Last class completed" value={data.previousClass} onChange={(v) => update({ previousClass: v })} />
          <TextField label="Results (BECE, term results or placement)" value={data.resultsSummary} onChange={(v) => update({ resultsSummary: v })} />
          <TextField label="Achievements, prizes or special needs" value={data.achievements} onChange={(v) => update({ achievements: v })} wide />
        </div>
      </section>

      <section className="admp-card">
        <h2>Medical information</h2>
        <div className="adm-form-grid">
          <TextField label="Blood group" value={data.bloodGroup} onChange={(v) => update({ bloodGroup: v })} />
          <TextField label="NHIS number" value={data.nhisNumber} onChange={(v) => update({ nhisNumber: v })} />
          <TextField label="Allergies" value={data.allergies} onChange={(v) => update({ allergies: v })} />
          <TextField label="Known medical conditions" value={data.conditions} onChange={(v) => update({ conditions: v })} />
          <TextField label="Regular medication" value={data.medication} onChange={(v) => update({ medication: v })} />
          <TextField label="Emergency contact (name and phone)" value={data.emergencyContact} onChange={(v) => update({ emergencyContact: v })} />
        </div>
      </section>

      <section className="admp-card">
        <h2>Passport photograph and declaration</h2>
        <div className="admp-photo-row">
          <div className="admp-photo-box">
            {data.photo ? <img src={data.photo} alt="Passport photograph" /> : <span>No photo yet</span>}
          </div>
          <div>
            <label className="btn btn-sm admp-upload-btn">
              {photoBusy ? "Reading photo…" : data.photo ? "Change passport photograph" : "Choose passport photograph"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void choosePhoto(e.target.files?.[0])} />
            </label>
            {data.photo ? (
              <button type="button" className="btn btn-sm" onClick={() => update({ photo: "" })}>
                Remove photo
              </button>
            ) : null}
            <p className="admp-small">A recent picture of the applicant. It is printed on the A4 form.</p>
            {photoError ? <div className="admp-alert adm-alert-red">{photoError}</div> : null}
          </div>
        </div>
        <p className="admp-declare">
          I declare that the information given in this form is true and correct to the best of my knowledge. I agree that {settings.school.name} may check
          these records and contact the previous school. I give consent for the school to give first aid in an emergency and to keep the applicant&apos;s
          records for school purposes.
        </p>
        <label className="admp-check">
          <input type="checkbox" checked={data.declaration} onChange={(e) => update({ declaration: e.target.checked })} />
          <span>I have read and accept the declaration and consent.</span>
        </label>
        <div className="adm-form-grid">
          <TextField label="Parent / guardian signature (type full name)" value={data.parentSignature} onChange={(v) => update({ parentSignature: v })} />
          <TextField label="Applicant signature (type full name, where applicable)" value={data.applicantSignature} onChange={(v) => update({ applicantSignature: v })} />
          <TextField label="Date signed" value={data.dateSigned} onChange={(v) => update({ dateSigned: v })} type="date" />
        </div>
      </section>

      <div className="admp-submit-bar">
        <button type="button" className="btn" onClick={saveNow}>Save progress</button>
        <button type="button" className="btn" onClick={openPreview}>Preview / download A4 PDF</button>
        <button type="button" className="btn btn-gold" disabled={submitting} onClick={() => void submit()}>
          {submitting ? "Submitting…" : "Submit application"}
        </button>
      </div>

      {previewOpen ? (
        <SheetModal title="Admission application — A4 form preview" fileName={`admission-draft-${draft.reference}.pdf`} onClose={() => setPreviewOpen(false)}>
          <AdmissionFormSheets settings={settings} level={level} data={data} reference={draft.reference} />
        </SheetModal>
      ) : null}
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Manual: download blank form and fill by hand                    */
/* ------------------------------------------------------------------ */

function ManualPage({ slug, settings, level }: { slug: string; settings: AdmissionSettings; level: AdmissionLevel }) {
  const config = levelConfig(settings, level);
  const open = admissionOpen(settings, level);
  const template = settings.templates?.[level];
  const [blankOpen, setBlankOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [downloaded, setDownloaded] = useState("");

  async function downloadOfficial() {
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await downloadAdmissionTemplate(slug, level);
    setBusy(false);
    if (!res.ok || !res.blob) {
      setError(res.error || "Could not download the template. Try again.");
      return;
    }
    saveBlob(res.blob, template?.name || `admission-form-${level}.pdf`);
    setDownloaded("Downloaded. Print it on A4 paper.");
  }

  const steps = [
    "Visit the school's Admissions page and select Basic School or SHS admission.",
    "Download the blank school admission form in PDF format.",
    "Print the form on A4 paper.",
    "Fill the form using a pen and get the required signatures.",
    "Scan or take clear pictures of all completed pages.",
    "Upload the completed form to this website.",
    "Upload the supporting documents, where required.",
    "Submit the application and receive an application reference number.",
    "Keep the reference number and guardian phone number safe.",
    "Track your admission status online on this website.",
  ];

  return (
    <main className="admp-wrap admp-form-page">
      <div className="admp-form-head">
        <div>
          <Link className="admp-back" to={levelHref(slug, level)}>← Back to admissions</Link>
          <h1>Download &amp; Fill by Hand</h1>
          <p>Manual Application · {ADMISSION_LEVEL_NAMES[level]} · Academic year {config.academicYear}</p>
        </div>
        <LevelTabs slug={slug} level={level} />
      </div>

      {!open.open ? (
        <div className="admp-alert adm-alert-amber">{open.reason} You can still download the blank form, but uploads are closed until admissions reopen.</div>
      ) : null}

      <section className="admp-grid-2">
        <div className="admp-card">
          <h2>Official admission form (A4 PDF)</h2>
          {template ? (
            <>
              <p>
                The school uses its own printed form: <strong>{template.name}</strong> ({formatBytes(template.size)}). Uploaded {formatAdmissionDate(template.updatedAt.slice(0, 10))}.
              </p>
              <button type="button" className="btn btn-gold" disabled={busy} onClick={() => void downloadOfficial()}>
                {busy ? "Preparing download…" : "Download official admission form (PDF)"}
              </button>
              <p className="admp-small">Print the downloaded PDF on A4 paper at 100% size, fill it with a pen, then upload the completed pages.</p>
            </>
          ) : (
            <>
              <p>
                This is the school&apos;s official admission form. It carries every admission field: applicant details, parent or guardian details, SHS
                programme and elective subjects, academic history, medical information, declaration, signatures and the school-use section.
              </p>
              <button type="button" className="btn btn-gold" onClick={() => setBlankOpen(true)}>
                Download / print official admission form
              </button>
              <p className="admp-small">Download the PDF or print it on A4 paper at 100% size. Fill it with a pen, sign it, then upload the completed pages.</p>
            </>
          )}
          {error ? <div className="admp-alert adm-alert-red">{error}</div> : null}
          {downloaded ? <div className="admp-alert adm-alert-green">{downloaded}</div> : null}
          <div className="admp-actions" style={{ marginTop: 12 }}>
            <Link className="btn" to={`${levelHref(slug, level, "upload")}${open.open ? "" : ""}`}>Upload completed form</Link>
            <Link className="btn" to={`/admissions/${slug}/status`}>Check status</Link>
          </div>
        </div>
        <div className="admp-card">
          <h2>Before you send the form</h2>
          <ul className="admp-list">
            {config.requirements
              .split(/\n|;/)
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line) => (
                <li key={line}>{line}</li>
              ))}
          </ul>
          <p className="admp-small">
            Use the form for <strong>{ADMISSION_LEVEL_NAMES[level]}</strong>. Fill every section: applicant details, parent or guardian details,
            academic history, medical information, and the declaration. Sign where shown.
          </p>
        </div>
      </section>

      <section className="admp-card">
        <h2>Step by step</h2>
        <ol className="admp-steps">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>

      {blankOpen ? (
        <SheetModal title="Official admission form — A4" fileName={`admission-form-${level}.pdf`} onClose={() => setBlankOpen(false)}>
          <AdmissionFormSheets settings={settings} level={level} blank />
        </SheetModal>
      ) : null}
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Upload completed handwritten form + documents                   */
/* ------------------------------------------------------------------ */

type PickedFiles = Record<UploadKind, File[]>;

function emptyPicked(): PickedFiles {
  return { form: [], birth: [], photo: [], report: [], other: [] };
}

function fileMimeFor(file: File): string {
  const type = (file.type || "").toLowerCase();
  if (ADMISSION_ALLOWED_MIME.includes(type)) return type;
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  return "image/jpeg";
}

function UploadPage({ slug, settings, level }: { slug: string; settings: AdmissionSettings; level: AdmissionLevel }) {
  const { search } = useLocation();
  const config = levelConfig(settings, level);
  const open = admissionOpen(settings, level);
  const limit = maxFileBytes(settings);
  const [fullName, setFullName] = useState("");
  const [reference, setReference] = useState(() => (new URLSearchParams(search).get("ref") || "").toUpperCase());
  const [className, setClassName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [picked, setPicked] = useState<PickedFiles>(emptyPicked);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState<{ reference: string; status: AdmissionStatus } | null>(null);

  const totalFiles = ADMISSION_UPLOAD_KINDS.reduce((sum, k) => sum + picked[k.kind].length, 0);

  function addFiles(kind: UploadKind, fileList: FileList | null, single: boolean) {
    if (!fileList || !fileList.length) return;
    const incoming = Array.from(fileList);
    const problems: string[] = [];
    const good: File[] = [];
    for (const file of incoming) {
      const problem = fileProblem(file, limit);
      if (problem) problems.push(problem);
      else good.push(file);
    }
    if (problems.length) setError(problems[0]);
    else setError("");
    if (!good.length) return;
    setPicked((current) => {
      if (single) return { ...current, [kind]: good.slice(-1) };
      return { ...current, [kind]: [...current[kind], ...good].slice(0, 14) };
    });
    if (result) setResult(null);
  }

  function removeFile(kind: UploadKind, index: number) {
    setPicked((current) => ({ ...current, [kind]: current[kind].filter((_, i) => i !== index) }));
  }

  async function submit() {
    if (busy) return;
    setError("");
    if (fullName.trim().length < 2) {
      setError("Enter the applicant's full name.");
      return;
    }
    if (guardianPhone.replace(/\D/g, "").length < 7) {
      setError("Enter a valid parent or guardian phone number.");
      return;
    }
    if (!className) {
      setError("Choose the class you are applying for.");
      return;
    }
    if (!picked.form.length && !reference.trim()) {
      setError("Upload at least one page of the completed admission form. If you are adding corrected documents, enter your reference number first.");
      return;
    }
    if (totalFiles > 14) {
      setError("Upload 14 files or fewer.");
      return;
    }
    setBusy(true);
    try {
      const files: UploadFileInput[] = [];
      let count = 0;
      for (const kind of ADMISSION_UPLOAD_KINDS) {
        for (const file of picked[kind.kind]) {
          count += 1;
          setProgress(`Reading file ${count} of ${totalFiles}…`);
          const data = await readFileAsDataUrl(file);
          files.push({ kind: kind.kind, name: file.name, mime: fileMimeFor(file), data });
        }
      }
      setProgress("Uploading files to the school…");
      const res = await submitManualApplication(
        slug,
        level,
        {
          fullName: fullName.trim(),
          reference: reference.trim() || undefined,
          className,
          academicYear: config.academicYear,
          guardianPhone: guardianPhone.trim(),
        },
        files
      );
      if (!res.ok || !res.reference) {
        setError(res.error || "Could not send the upload. Try again.");
        return;
      }
      const status = res.status || "Pending";
      const ref = res.reference;
      const mine: MyApplication = {
        slug,
        reference: ref,
        level,
        method: "manual",
        name: fullName.trim(),
        className,
        phone: guardianPhone.trim(),
        status,
        savedAt: new Date().toISOString(),
      };
      rememberApplication(mine);
      setResult({ reference: ref, status });
      setPicked(emptyPicked());
      setFullName("");
      setReference("");
      setClassName("");
      setGuardianPhone("");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the chosen files. Try again.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  if (!open.open && !result) return <ClosedNotice slug={slug} reason={open.reason} />;

  if (result) {
    return (
      <main className="admp-wrap admp-form-page">
        <div className="admp-success">
          <span className="admp-success-mark">✓</span>
          <div>
            <h1>Form uploaded</h1>
            <p>Your handwritten form and documents are with the school office. Keep your reference number and guardian phone number.</p>
            <div className="admp-ref-box">
              <span>Submission reference number</span>
              <strong>{result.reference}</strong>
              <em>Status: {result.status}</em>
            </div>
            <div className="admp-actions">
              <Link className="btn btn-gold" to={`/admissions/${slug}/status?ref=${encodeURIComponent(result.reference)}`}>Check application status</Link>
              <button type="button" className="btn" onClick={() => setResult(null)}>Upload another form</button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="admp-wrap admp-form-page">
      <div className="admp-form-head">
        <div>
          <Link className="admp-back" to={levelHref(slug, level)}>← Back to admissions</Link>
          <h1>Upload Completed Form</h1>
          <p>Document Submission · {ADMISSION_LEVEL_NAMES[level]} · Academic year {config.academicYear}</p>
        </div>
        <LevelTabs slug={slug} level={level} />
      </div>

      <div className="admp-alert adm-alert-navy">
        Fill the blank form by hand first, then upload clear photos or a PDF scan of every page. Allowed files: PDF, JPG, JPEG, PNG. Maximum{" "}
        {settings.maxFileMb} MB per file. Adding corrected documents for an application you already sent? Enter your reference number and upload only
        the corrected files.
      </div>
      {error ? <div className="admp-alert adm-alert-red" role="alert">{error}</div> : null}

      <section className="admp-card">
        <h2>Applicant details</h2>
        <div className="adm-form-grid">
          <TextField label="Applicant's full name" value={fullName} onChange={setFullName} required />
          <TextField label="Application reference number (if already generated)" value={reference} onChange={(v) => setReference(v.toUpperCase())} placeholder="SKF-____-______" />
          <SelectField label="Class applying for" value={className} onChange={setClassName} options={config.classes.map((c) => c.name)} placeholder="Choose a class" required />
          <TextField label="Academic year" value={config.academicYear} onChange={() => undefined} />
          <TextField label="Parent / guardian phone number" value={guardianPhone} onChange={setGuardianPhone} type="tel" required />
        </div>
      </section>

      <section className="admp-card">
        <h2>Upload documents</h2>
        <div className="admp-upload-grid">
          {ADMISSION_UPLOAD_KINDS.map((kind) => {
            const files = picked[kind.kind];
            const single = kind.kind === "photo";
            return (
              <div className={`admp-upload-item${kind.required ? " is-required" : ""}`} key={kind.kind}>
                <div className="admp-upload-head">
                  <div>
                    <strong>{kind.label}{kind.required ? " *" : ""}</strong>
                    <span>{kind.hint}</span>
                  </div>
                  <label className="btn btn-sm admp-upload-btn">
                    {files.length ? "Add more" : "Choose file"}
                    <input
                      type="file"
                      accept={ADMISSION_FILE_ACCEPT}
                      multiple={!single}
                      onChange={(e) => {
                        addFiles(kind.kind, e.target.files, single);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                {files.length ? (
                  <ul className="admp-file-list">
                    {files.map((file, i) => (
                      <li key={`${file.name}-${i}`}>
                        <span className="admp-file-name">{file.name}</span>
                        <span className="admp-file-size">{formatBytes(file.size)}</span>
                        <button type="button" className="admp-file-remove" onClick={() => removeFile(kind.kind, i)} aria-label={`Remove ${file.name}`}>✕</button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="admp-no-files">{kind.required ? "Required: upload at least one page." : "No file chosen yet."}</div>
                )}
              </div>
            );
          })}
        </div>
        <p className="admp-small">You can upload several pages for the form, birth certificate, report and other documents. Use one clear file for the passport photograph.</p>
      </section>

      <div className="admp-submit-bar">
        <Link className="btn" to={`${levelHref(slug, level, "manual")}`}>Need the blank form?</Link>
        <button type="button" className="btn btn-gold" disabled={busy} onClick={() => void submit()}>
          {busy ? progress || "Uploading…" : "Submit application"}
        </button>
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Applicant dashboard: check status, corrections, letter          */
/* ------------------------------------------------------------------ */

function StatusPage({ slug, settings }: { slug: string; settings: AdmissionSettings }) {
  const { search } = useLocation();
  const [refInput, setRefInput] = useState(() => (new URLSearchParams(search).get("ref") || "").toUpperCase());
  const [phoneInput, setPhoneInput] = useState("");
  const [mine, setMine] = useState<MyApplication[]>(() => loadMine().filter((m) => m.slug === slug));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ application: AdmissionApplication; settings: AdmissionSettings } | null>(null);
  const [letterOpen, setLetterOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  async function lookup(reference: string, phone: string) {
    if (busy) return;
    setError("");
    const ref = reference.trim().toUpperCase();
    if (!ref) {
      setError("Enter the application reference number.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 7) {
      setError("Enter the parent or guardian phone number used on the application.");
      return;
    }
    setBusy(true);
    const res = await checkAdmissionStatus(slug, ref, phone);
    setBusy(false);
    if (!res.ok || !res.application) {
      setError(res.error || "No application matches that reference number and phone number.");
      return;
    }
    const app = res.application;
    const appSettings = res.settings || settings;
    setResult({ application: app, settings: appSettings });
    setRefInput(app.reference);
    const existing = loadMine().some((m) => m.slug === slug && m.reference === app.reference);
    if (existing) updateMineStatus(slug, app.reference, app.status);
    else {
      rememberApplication({
        slug,
        reference: app.reference,
        level: app.level,
        method: app.method,
        name: app.name,
        className: app.className,
        phone: app.phone,
        status: app.status,
        savedAt: new Date().toISOString(),
      });
    }
    setMine(loadMine().filter((m) => m.slug === slug));
  }

  function refreshMine(entry: MyApplication) {
    setPhoneInput(entry.phone);
    setRefInput(entry.reference);
    void lookup(entry.reference, entry.phone);
  }

  function removeMine(entry: MyApplication) {
    setMine(forgetApplication(slug, entry.reference));
    if (result?.application.reference === entry.reference) setResult(null);
  }

  const app = result?.application;
  const appSettings = result?.settings || settings;
  const level = app?.level === "shs" ? "shs" : "basic";
  const data = (app?.data ?? {}) as Partial<ApplicantData>;
  const canShowForm = app && app.method === "online";

  return (
    <main className="admp-wrap admp-form-page">
      <div className="admp-form-head">
        <div>
          <Link className="admp-back" to={`/admissions/${slug}`}>← Back to admissions</Link>
          <h1>Application Status</h1>
          <p>Track your application, answer a correction request, and download your admission letter.</p>
        </div>
      </div>

      <section className="admp-card">
        <h2>Check an application</h2>
        <div className="adm-form-grid">
          <TextField label="Application reference number" value={refInput} onChange={(v) => setRefInput(v.toUpperCase())} placeholder="SKF-____-______" required />
          <TextField label="Parent / guardian phone number" value={phoneInput} onChange={setPhoneInput} type="tel" placeholder="The phone used on the application" required />
        </div>
        <div className="admp-actions">
          <button type="button" className="btn btn-gold" disabled={busy} onClick={() => void lookup(refInput, phoneInput)}>
            {busy ? "Checking…" : "Check status"}
          </button>
        </div>
        {error ? <div className="admp-alert adm-alert-red" role="alert">{error}</div> : null}
      </section>

      {app ? (
        <section className="admp-card admp-result">
          <div className="admp-result-head">
            <div>
              <div className="admp-kicker">Application {app.reference}</div>
              <h2>{app.name}</h2>
              <p className="admp-small">
                {ADMISSION_LEVEL_NAMES[level]} · {app.className} · Academic year {app.academicYear} · {app.method === "online" ? "Online application" : "Handwritten form upload"}
              </p>
            </div>
            <StatusPill status={app.status} />
          </div>

          {app.status === "Corrections Requested" ? (
            <div className="admp-alert adm-alert-amber">
              <strong>The school asks for a correction.</strong>
              <p>{app.correction || "Please contact the school office for details."}</p>
              <Link className="btn btn-sm btn-gold" to={`/admissions/${slug}/${level}/upload?ref=${encodeURIComponent(app.reference)}`}>
                Upload corrected documents
              </Link>
            </div>
          ) : null}
          {app.status === "Approved" ? (
            <div className="admp-alert adm-alert-green">
              <strong>Congratulations. Your application is approved.</strong>
              <p>Download your admission letter below and bring it to the school office.</p>
              <button type="button" className="btn btn-sm btn-gold" onClick={() => setLetterOpen(true)}>Download admission letter (PDF)</button>
            </div>
          ) : null}
          {app.status === "Waitlist" ? (
            <div className="admp-alert adm-alert-navy">
              <strong>You are on the waiting list.</strong>
              <p>The class is full for now. The school office will contact you when a place opens.</p>
            </div>
          ) : null}
          {app.status === "Rejected" ? (
            <div className="admp-alert adm-alert-red">
              <strong>This application was not successful.</strong>
              <p>Contact the school office to ask about other classes or the next intake.</p>
            </div>
          ) : null}

          <div className="admp-detail-grid">
            <div>
              <h3>Applicant</h3>
              <dl className="admp-dl">
                <dt>Full name</dt><dd>{app.name}</dd>
                <dt>Level</dt><dd>{ADMISSION_LEVEL_NAMES[level]}</dd>
                <dt>Class applied for</dt><dd>{app.className}</dd>
                {level === "shs" && data.programme ? (<><dt>Programme</dt><dd>{String(data.programme)}</dd></>) : null}
                {level === "shs" && (data.elective1 || data.elective2 || data.elective3) ? (
                  <>
                    <dt>Electives</dt>
                    <dd>{[data.elective1, data.elective2, data.elective3].filter(Boolean).join(", ")}{data.additionalElective ? ` (+ ${String(data.additionalElective)})` : ""}</dd>
                  </>
                ) : null}
                <dt>Parent / guardian</dt><dd>{String(data.guardianName || app.name)}</dd>
                <dt>Guardian phone</dt><dd>{app.phone}</dd>
                <dt>Submitted</dt><dd>{formatAdmissionDateTime(app.createdAt)}</dd>
                <dt>Last update</dt><dd>{formatAdmissionDateTime(app.updatedAt)}</dd>
              </dl>
            </div>
            <div>
              <h3>Documents</h3>
              {app.docs.length ? (
                <ul className="admp-doc-list">
                  {app.docs.map((doc) => (
                    <li key={doc.id}>
                      <span>{doc.name} <em>({formatBytes(doc.size)})</em></span>
                      <span className={doc.verified ? "adm-text-green" : "adm-text-muted"}>{doc.verified ? "Verified" : "Awaiting verification"}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="admp-small">{app.method === "online" ? "The application form was sent online. No separate files were uploaded." : "No files are listed."}</p>
              )}
              {canShowForm ? (
                <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setFormOpen(true)}>Preview / download application PDF</button>
              ) : null}
            </div>
          </div>

          <h3>Application history</h3>
          <ol className="admp-timeline">
            {app.history.map((item, i) => (
              <li key={`${item.at}-${i}`}>
                <strong>{item.action}</strong>
                <span>{formatAdmissionDateTime(item.at)} · {item.by}</span>
                {item.note ? <p>{item.note}</p> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="admp-card">
        <h2>My applications on this device</h2>
        {mine.length ? (
          <div className="admp-mine">
            {mine.map((entry) => (
              <div className="admp-mine-row" key={`${entry.slug}-${entry.reference}`}>
                <div>
                  <strong>{entry.name}</strong>
                  <span>
                    {entry.reference} · {ADMISSION_LEVEL_NAMES[entry.level]} · {entry.className} · {entry.method === "online" ? "Online" : "Handwritten upload"}
                  </span>
                </div>
                <div className="admp-mine-actions">
                  <StatusPill status={entry.status} />
                  <button type="button" className="btn btn-sm" onClick={() => refreshMine(entry)}>Refresh status</button>
                  <button type="button" className="btn btn-sm" onClick={() => removeMine(entry)}>Remove</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="admp-small">
            Applications you send from this device are listed here, so you can check them again quickly. On another device, use the reference number and guardian phone number.
          </p>
        )}
        <div className="admp-actions" style={{ marginTop: 12 }}>
          <Link className="btn" to={`/admissions/${slug}`}>Apply for admission</Link>
        </div>
      </section>

      {letterOpen && app ? (
        <SheetModal title="Letter of admission — A4" fileName={`admission-letter-${app.reference}.pdf`} onClose={() => setLetterOpen(false)}>
          <AdmissionLetterSheet settings={appSettings} application={app} />
        </SheetModal>
      ) : null}
      {formOpen && app ? (
        <SheetModal title="Admission application — A4 form" fileName={`admission-${app.reference}.pdf`} onClose={() => setFormOpen(false)}>
          <AdmissionFormSheets settings={appSettings} level={level} data={data} reference={app.reference} />
        </SheetModal>
      ) : null}
    </main>
  );
}
