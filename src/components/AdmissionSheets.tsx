import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { saveSheetsIn, printSheetsIn } from "../lib/pdf";
import DeveloperFooter from "./DeveloperFooter";
import Watermark from "./Watermark";
import { formatAdmissionDate, levelConfig } from "../lib/admissions";
import type { AdmissionApplication, AdmissionLevel, AdmissionSettings, ApplicantData } from "../lib/admissions";
import type { PrintWatermark } from "../lib/types";

/** The watermark source for an admission sheet: local admin setting first, then the saved one. */
function watermarkSource(settings: AdmissionSettings, watermark?: PrintWatermark) {
  return { name: settings.school.name, logo: settings.school.logo, watermark: watermark ?? settings.watermark };
}

const SHEET_STAGE_ID = "adm-pdf-stage";
const SHEET_SELECTOR = ".adm-sheet";

/* ------------------------------------------------------------------ */
/* Sheet preview modal: download PDF and print buttons                */
/* ------------------------------------------------------------------ */

export function SheetModal({
  title,
  fileName,
  onClose,
  children,
}: {
  title: string;
  fileName: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function download() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await saveSheetsIn(SHEET_STAGE_ID, SHEET_SELECTOR, fileName.endsWith(".pdf") ? fileName : `${fileName}.pdf`);
    } catch {
      setError("Could not make the PDF. Use Print and choose Save as PDF instead.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="overlay adm-overlay" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="adm-modal">
        <div className="adm-modal-head">
          <h3>{title}</h3>
          <div className="adm-modal-actions">
            <button type="button" className="btn btn-sm btn-gold" disabled={busy} onClick={() => void download()}>
              {busy ? "Making PDF…" : "Download PDF"}
            </button>
            <button type="button" className="btn btn-sm" onClick={() => printSheetsIn(SHEET_STAGE_ID, SHEET_SELECTOR)}>
              Print
            </button>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
        {error ? <div className="alert alert-error" style={{ margin: "8px 16px 0" }}>{error}</div> : null}
        <p className="adm-modal-note">A4 paper · print at 100% size. Check the preview before you print.</p>
        <div className="adm-preview-scroll" id={SHEET_STAGE_ID}>
          {children}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small sheet pieces                                                 */
/* ------------------------------------------------------------------ */

function SheetHead({ settings, level }: { settings: AdmissionSettings; level: AdmissionLevel }) {
  const school = settings.school;
  const name = school.name || "School";
  const contact = [school.address, school.phone ? `Tel: ${school.phone}` : "", school.email].filter(Boolean).join("  ·  ");
  return (
    <header className="af-head">
      <div className="af-crest">
        {school.logo ? <img src={school.logo} alt="" /> : <span>{name.slice(0, 1).toUpperCase()}</span>}
      </div>
      <div className="af-head-text">
        <strong>{name}</strong>
        {school.motto ? <em>“{school.motto}”</em> : null}
        {contact ? <span>{contact}</span> : null}
      </div>
      <div className="af-head-side">
        <span>{level === "shs" ? "Senior High School" : "Basic School"}</span>
        <span>{level === "shs" ? "SHS Admission Form" : "Basic School Admission Form"}</span>
      </div>
    </header>
  );
}

function Box({ label, value, placeholder = "", wide = false, tall = false }: { label: string; value?: string; placeholder?: string; wide?: boolean; tall?: boolean }) {
  const text = (value ?? "").trim();
  return (
    <div className={`af-field${wide ? " wide" : ""}`}>
      <span className="af-label">{label}</span>
      <span className={`af-box${tall ? " tall" : ""}`}>{text || (placeholder ? <em>{placeholder}</em> : null)}</span>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="af-section">{children}</h2>;
}

/** A list of tick boxes. Used for classes, programmes, electives and core subjects. */
function TickList({
  label,
  options,
  selected = [],
  wide = false,
  cols = 3,
}: {
  label: string;
  options: string[];
  selected?: string[];
  wide?: boolean;
  cols?: number;
}) {
  return (
    <div className={`af-field af-tick-field${wide ? " wide" : ""}`}>
      <span className="af-label">{label}</span>
      <div className="af-tick-box" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {options.length ? (
          options.map((option) => {
            const on = selected.includes(option);
            return (
              <span key={option} className={`af-tick${on ? " is-on" : ""}`}>
                <i className="af-check">{on ? "✓" : ""}</i>
                <b>{option}</b>
              </span>
            );
          })
        ) : (
          <span className="af-tick-empty">List to be given by the school office</span>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Admission application form: two A4 pages (filled or official blank) */
/* ------------------------------------------------------------------ */

export function AdmissionFormSheets({
  settings,
  level,
  data,
  reference,
  blank = false,
  watermark,
}: {
  settings: AdmissionSettings;
  level: AdmissionLevel;
  data?: Partial<ApplicantData>;
  reference?: string;
  blank?: boolean;
  watermark?: PrintWatermark;
}) {
  const config = levelConfig(settings, level);
  const raw = (data ?? {}) as Record<string, unknown>;
  const val = (key: string) => (blank ? "" : String(raw[key] ?? "").trim());
  const ref = blank ? "" : String(reference || val("reference") || "").trim();
  const photo = blank ? "" : val("photo");
  const classList = config.classes.map((c) => c.name).filter(Boolean);
  const programmes = config.programmes.filter((p) => p.enabled && p.name).map((p) => p.name);
  const schoolName = settings.school.name || "the school";
  const academicYear = blank ? config.academicYear : val("academicYear") || config.academicYear;
  const today = blank ? "" : val("dateSigned");
  const genderText = val("gender") === "M" ? "Male" : val("gender") === "F" ? "Female" : "";
  const pickedClass = val("className");
  const pickedProgramme = val("programme");
  const pickedElectives = [val("elective1"), val("elective2"), val("elective3"), val("additionalElective")].filter(Boolean);
  const sheetClass = `adm-sheet af-sheet${blank ? " af-sheet-blank" : ""}`;
  const pageFoot = (page: number) => (
    <footer className="af-foot">
      <span>{schoolName}</span>
      <span>{ref ? `Ref: ${ref}` : "Ref: ____________________"}</span>
      <span>Page {page} of 2</span>
    </footer>
  );

  return (
    <>
      {/* ---------------- Page 1 ---------------- */}
      <article className={sheetClass}>
        <Watermark source={watermarkSource(settings, watermark)} className="adm-watermark" />
        <SheetHead settings={settings} level={level} />
        <div className="af-title">
          <h1>ADMISSION APPLICATION FORM</h1>
          <p>
            {level === "shs" ? "Senior High School" : "Basic School (Nursery to Basic 9)"} · Academic year {academicYear || "________"}
          </p>
        </div>
        <div className="af-top-row">
          <Box label="Application reference number (office use)" value={ref} placeholder="SKF-____-______" wide />
          <div className="af-photo">
            {photo ? <img src={photo} alt="" /> : <span>Affix recent<br />passport photograph</span>}
          </div>
        </div>

        <SectionTitle>A. Applicant details</SectionTitle>
        <div className="af-grid">
          <Box label="Full name (surname first, as on birth certificate)" value={val("fullName")} wide tall={blank} />
          <TickList label="Gender (tick one)" options={["Male", "Female"]} selected={genderText ? [genderText] : []} cols={2} />
          <Box label="Date of birth" value={val("dob")} placeholder="DD / MM / YYYY" />
          <Box label="Nationality" value={val("nationality")} />
          <Box label="Hometown" value={val("hometown")} />
          <Box label="Birth certificate no." value={val("birthCertNo")} />
          <TickList label="Class applying for (tick one)" options={classList} selected={pickedClass && classList.includes(pickedClass) ? [pickedClass] : []} wide cols={4} />
          <Box label="Previous school" value={val("previousSchool")} />
          <Box label="Last class completed" value={val("previousClass")} />
        </div>

        <SectionTitle>B. Parent / guardian details</SectionTitle>
        <div className="af-grid">
          <Box label="Parent / guardian full name" value={val("guardianName")} wide />
          <Box label="Relationship to applicant" value={val("guardianRelation")} />
          <Box label="Occupation" value={val("guardianOccupation")} />
          <Box label="Phone number" value={val("guardianPhone")} />
          <Box label="Alternative phone" value={val("guardianAltPhone")} />
          <Box label="Email address" value={val("guardianEmail")} />
          <Box label="Residential / postal address" value={val("guardianAddress")} wide tall={blank} />
        </div>
        {pageFoot(1)}
        <DeveloperFooter embedded />
      </article>

      {/* ---------------- Page 2 ---------------- */}
      <article className={sheetClass}>
        <Watermark source={watermarkSource(settings, watermark)} className="adm-watermark" />
        <SheetHead settings={settings} level={level} />
        <div className="af-cont">
          <strong>ADMISSION APPLICATION FORM</strong>
          {blank ? "" : ` · ${val("fullName") || "Applicant"}`} · {ref ? `Ref: ${ref}` : "Ref: ____________________"} · Page 2 of 2
        </div>

        {level === "shs" ? (
          <>
            <SectionTitle>C. SHS programme and elective subjects</SectionTitle>
            <div className="af-grid">
              <TickList label="Programme (tick one)" options={programmes} selected={pickedProgramme && programmes.includes(pickedProgramme) ? [pickedProgramme] : []} wide cols={3} />
              <Box label="Preferred programme option (second choice)" value={val("preferredProgramme")} />
              <Box label="Elective 1" value={val("elective1")} />
              <Box label="Elective 2" value={val("elective2")} />
              <Box label="Elective 3" value={val("elective3")} />
              <Box label="Additional elective (optional)" value={val("additionalElective")} />
              <TickList label="Core subjects (common to every programme)" options={config.coreSubjects} selected={config.coreSubjects} wide cols={3} />
            </div>
            <div className="af-prog-list">
              <span className="af-label">Elective courses offered under each programme (tick your elective subjects above)</span>
              {config.programmes.filter((p) => p.enabled && p.name).map((programme) => (
                <div className="af-prog" key={programme.name}>
                  <b>{programme.name}:</b>
                  {programme.electives.map((subject) => {
                    const on = pickedElectives.includes(subject);
                    return (
                      <span key={subject} className={`af-tick${on ? " is-on" : ""}`}>
                        <i className="af-check">{on ? "✓" : ""}</i>
                        <b>{subject}</b>
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
          </>
        ) : null}

        <SectionTitle>{level === "shs" ? "D" : "C"}. Academic history</SectionTitle>
        <div className="af-grid">
          <Box label="Previous school(s) attended" value={val("previousSchool")} wide />
          <Box label="Last class completed" value={val("previousClass")} />
          <Box label="Results (BECE, term results or placement)" value={val("resultsSummary")} />
          <Box label="Achievements, prizes or special needs" value={val("achievements")} wide />
        </div>

        <SectionTitle>{level === "shs" ? "E" : "D"}. Medical information</SectionTitle>
        <div className="af-grid">
          <Box label="Blood group" value={val("bloodGroup")} />
          <Box label="NHIS number" value={val("nhisNumber")} />
          <Box label="Allergies" value={val("allergies")} />
          <Box label="Known medical conditions" value={val("conditions")} />
          <Box label="Regular medication" value={val("medication")} />
          <Box label="Emergency contact (name and phone)" value={val("emergencyContact")} />
        </div>

        <SectionTitle>{level === "shs" ? "F" : "E"}. Declaration and consent</SectionTitle>
        <p className="af-declare">
          I declare that the information given in this form is true and correct to the best of my knowledge. I agree that {schoolName} may check
          these records and contact the previous school. I give consent for the school to give first aid in an emergency and to keep the
          applicant&apos;s records for school purposes.
        </p>
        <div className="af-sign-row">
          <div className="af-sign">
            <span>Parent / guardian signature</span>
            <i>{blank ? "" : val("parentSignature")}</i>
            <span>Date: {blank ? "________________" : today || "________________"}</span>
          </div>
          <div className="af-sign">
            <span>Applicant signature (where applicable)</span>
            <i>{blank ? "" : val("applicantSignature")}</i>
            <span>Date: {blank ? "________________" : today || "________________"}</span>
          </div>
        </div>

        <SectionTitle>{level === "shs" ? "G" : "F"}. For school use only</SectionTitle>
        <div className="af-office">
          <div className="af-office-main">
            <div className="af-office-row">
              <span>Admission decision:</span>
              <b>☐ Pending</b>
              <b>☐ Under review</b>
              <b>☐ Approved</b>
              <b>☐ Waitlist</b>
              <b>☐ Rejected</b>
            </div>
            <div className="af-line">Remarks: </div>
            <div className="af-line">Administrator&apos;s name &amp; signature: </div>
            <div className="af-line">Date: </div>
          </div>
          <div className="af-stamp">
            <span>Official stamp</span>
          </div>
        </div>
        {pageFoot(2)}
        <DeveloperFooter embedded />
      </article>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Admissions register: A4 list of applications for printing / PDF    */
/* ------------------------------------------------------------------ */

export function AdmissionRegisterSheets({
  settings,
  rows,
  title,
  filterNote,
  watermark,
}: {
  settings: AdmissionSettings;
  rows: AdmissionApplication[];
  title?: string;
  filterNote?: string;
  watermark?: PrintWatermark;
}) {
  const school = settings.school;
  const schoolName = school.name || "School";
  const perPage = 26;
  const pages: AdmissionApplication[][] = [];
  for (let i = 0; i < rows.length; i += perPage) pages.push(rows.slice(i, i + perPage));
  if (!pages.length) pages.push([]);
  const printed = formatAdmissionDate(new Date().toISOString().slice(0, 10));
  const heading = title || "ADMISSION APPLICATIONS REGISTER";

  return (
    <>
      {pages.map((pageRows, pageIndex) => (
        <article className="adm-sheet af-sheet af-reg" key={pageIndex}>
          <Watermark source={watermarkSource(settings, watermark)} className="adm-watermark" />
          <div className="af-reg-head">
            <div className="af-crest">{school.logo ? <img src={school.logo} alt="" /> : <span>{schoolName.slice(0, 1).toUpperCase()}</span>}</div>
            <div>
              <strong>{schoolName}</strong>
              {school.motto ? <em>“{school.motto}”</em> : null}
              <span>{[school.address, school.phone ? `Tel: ${school.phone}` : "", school.email].filter(Boolean).join(" · ")}</span>
            </div>
            <div className="af-reg-tag"><span>Admissions</span><span>A4 register</span></div>
          </div>
          <div className="af-title">
            <h1>{heading}</h1>
            <p>
              {filterNote ? `${filterNote} · ` : ""}Printed {printed} · Total {rows.length} application{rows.length === 1 ? "" : "s"}
            </p>
          </div>
          <table className="af-reg-table">
            <thead>
              <tr>
                <th style={{ width: "4%" }}>#</th>
                <th style={{ width: "15%" }}>Reference</th>
                <th style={{ width: "19%" }}>Applicant</th>
                <th style={{ width: "15%" }}>Class / programme</th>
                <th style={{ width: "9%" }}>Level</th>
                <th style={{ width: "9%" }}>Method</th>
                <th style={{ width: "12%" }}>Status</th>
                <th style={{ width: "12%" }}>Phone</th>
                <th style={{ width: "5%" }}>Docs</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length ? (
                pageRows.map((app, i) => (
                  <tr key={app.reference}>
                    <td>{pageIndex * perPage + i + 1}</td>
                    <td className="af-reg-ref">{app.reference}</td>
                    <td>
                      <strong>{app.name}</strong>
                      {app.data?.gender === "M" || app.data?.gender === "F" ? <span>{app.data.gender === "M" ? "Male" : "Female"}{app.data?.dob ? ` · ${String(app.data.dob)}` : ""}</span> : null}
                    </td>
                    <td>{app.className}{typeof app.data?.programme === "string" && app.data.programme ? ` · ${app.data.programme}` : ""}</td>
                    <td>{app.level === "shs" ? "SHS" : "Basic"}</td>
                    <td>{app.method === "online" ? "Online" : "Manual"}</td>
                    <td>{app.status}</td>
                    <td>{app.phone}</td>
                    <td>{app.docs.length ? (app.docs.every((d) => d.verified) ? "✓" : `${app.docs.filter((d) => d.verified).length}/${app.docs.length}`) : "—"}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="af-reg-empty">No applications match this list.</td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="af-reg-foot">
            <div className="af-reg-sign">
              <div>
                <span className="af-sign-line" />
                <span>Prepared by (name &amp; signature)</span>
              </div>
              <div>
                <span className="af-sign-line" />
                <span>Head Teacher / Administrator</span>
              </div>
            </div>
            <footer className="af-foot">
              <span>{schoolName}</span>
              <span>Admissions register</span>
              <span>Page {pageIndex + 1} of {pages.length}</span>
            </footer>
            <DeveloperFooter embedded />
          </div>
        </article>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Admission letter (after approval)                                  */
/* ------------------------------------------------------------------ */

export function AdmissionLetterSheet({
  settings,
  application,
  watermark,
}: {
  settings: AdmissionSettings;
  application: AdmissionApplication;
  watermark?: PrintWatermark;
}) {
  const school = settings.school;
  const config = levelConfig(settings, application.level);
  const data = application.data || {};
  const name = application.name || String(data.fullName || "Applicant");
  const programme = String(data.programme || "");
  const electives = [data.elective1, data.elective2, data.elective3].filter(Boolean).join(", ");
  const additional = String(data.additionalElective || "");
  const reporting = config.reportingDate ? formatAdmissionDate(config.reportingDate) : "the date shown on the school notice board";
  const year = application.academicYear || config.academicYear;
  const dateText = formatAdmissionDate(application.updatedAt || application.createdAt);
  return (
    <article className="adm-sheet af-sheet">
      <Watermark source={watermarkSource(settings, watermark)} className="adm-watermark" />
      <SheetHead settings={settings} level={application.level} />
      <div className="af-title">
        <h1>LETTER OF ADMISSION</h1>
        <p>{application.level === "shs" ? "Senior High School" : "Basic School"} · Academic year {year}</p>
      </div>
      <div className="af-letter-meta">
        <span>Reference: <strong>{application.reference}</strong></span>
        <span>Date: <strong>{dateText}</strong></span>
      </div>
      <div className="af-letter-body">
        <p>
          <strong>{String(data.guardianName || "Parent / Guardian")}</strong>
          <br />
          {String(data.guardianAddress || "")}
        </p>
        <p>Dear Parent / Guardian,</p>
        <p>
          <strong>OFFER OF ADMISSION: {name.toUpperCase()}</strong>
        </p>
        <p>
          We are pleased to offer <strong>{name}</strong> admission to <strong>{application.className}</strong> at {school.name} for the{" "}
          <strong>{year}</strong> academic year.
        </p>
        {application.level === "shs" ? (
          <p>
            Programme: <strong>{programme || "________________"}</strong>
            <br />
            Elective subjects: <strong>{electives || "________________"}</strong>
            {additional ? (
              <>
                <br />
                Additional elective: <strong>{additional}</strong>
              </>
            ) : null}
          </p>
        ) : null}
        <p>
          <strong>Reporting date:</strong> {reporting}
          {config.reportingTime ? <> at <strong>{config.reportingTime}</strong></> : null}. Please report to the school office with the original
          documents you uploaded for checking.
        </p>
        {config.offerNote ? <p>{config.offerNote}</p> : null}
        <p>
          This offer is valid when the school office has checked your documents. Bring this letter and your reference number on the reporting
          date.
        </p>
        <p>We look forward to welcoming {name} to {school.name}.</p>
      </div>
      <div className="af-letter-sign">
        <div>
          <span className="af-sign-line" />
          <span>Head Teacher / School Administrator</span>
        </div>
        <div className="af-stamp small">
          <span>Official stamp</span>
        </div>
      </div>
      <footer className="af-foot">
        <span>{school.name}</span>
        <span>Ref: {application.reference}</span>
        <span>Page 1 of 1</span>
      </footer>
      <DeveloperFooter embedded />
    </article>
  );
}
