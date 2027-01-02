import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../lib/language";
import { slugify, starterCopyForLevel } from "../lib/website";
import type { PublicSiteData, SchoolLevel } from "../lib/website";
import { DEVELOPER_INFO } from "../lib/developerInfo";

export interface LandingChooser {
  value: SchoolLevel;
  onChange: (level: SchoolLevel) => void;
}

interface SchoolLandingProps {
  site: PublicSiteData;
  /** Level to show: the school level, or the level the visitor picked. */
  level?: SchoolLevel;
  /** Shows the "Preview" bar. */
  preview?: boolean;
  /** Shows step 1 (SkulFlow) and step 2 (Basic or SHS) on the page. */
  chooser?: LandingChooser | null;
  /** Where the portal and login buttons go. */
  portalHref?: string;
  /** Public admission portal link for this school. */
  admissionsHref?: string;
  /** Where the preview bar link goes. */
  previewBackHref?: string;
  /** Where the brand goes. */
  homeHref?: string;
}

interface LevelInfo {
  name: string;
  short: string;
  theme: "basic" | "shs";
  curriculum: string;
  curriculumText: string;
  stages: string[];
  stagesTitle: string;
  admissionsSteps: string[];
  life: string[];
  results: string;
  boarding: string;
  guidance: string;
  staffWord: string;
}

const LEVEL_INFO: Record<SchoolLevel, LevelInfo> = {
  basic: {
    name: "Basic School",
    short: "KG to Basic 9",
    theme: "basic",
    curriculum: "GES Basic Curriculum",
    curriculumText:
      "We follow the Ghana Education Service curriculum from Kindergarten to Basic 9. Pupils build strong reading, numeracy and problem-solving skills. Teachers mark class work and examinations each term and send a report card home.",
    stagesTitle: "Stages",
    stages: ["Kindergarten · KG 1 and KG 2", "Lower Primary · Primary 1 to 3", "Upper Primary · Primary 4 to 6", "Basic 7 to 9"],
    admissionsSteps: [
      "Visit the school office or call to book a visit.",
      "Complete the admission form for KG 1 to Basic 7, or ask about a transfer place.",
      "Bring the child's birth certificate, a passport picture and the last report card.",
      "Meet the class teacher and start school.",
    ],
    life: [
      "PTA meetings and open days with parents",
      "Sports, athletics and inter-house games",
      "Cultural festivals, drumming and dance",
      "Reading, quiz and creative arts clubs",
    ],
    results: "Class reports, SBA and BECE",
    boarding: "Day school (boarding optional)",
    guidance: "Basic career awareness",
    staffWord: "Teachers",
  },
  shs: {
    name: "Senior High School",
    short: "SHS 1 to SHS 3",
    theme: "shs",
    curriculum: "SHS Curriculum",
    curriculumText:
      "We follow the Ghanaian Senior High School curriculum. Students study the core subjects and choose electives leading to Science, Business, General Arts or Technical and Vocational programmes. Teachers give semester reports and prepare students for the WASSCE.",
    stagesTitle: "Programmes",
    stages: ["Science", "Business", "General Arts", "Technical and Vocational"],
    admissionsSteps: [
      "Check your placement or apply for a place at the school office.",
      "Complete the admission form and bring your results slip.",
      "Bring your placement form, birth certificate, passport pictures and school records.",
      "Register for your programme, report to your house and start classes.",
    ],
    life: [
      "Clubs and societies",
      "Student Representative Council (SRC)",
      "Houses and inter-house sports",
      "Debate, cultural festivals and quiz competitions",
    ],
    results: "Semester reports and WASSCE",
    boarding: "Boarding and day options",
    guidance: "Career and tertiary education guidance",
    staffWord: "Staff",
  },
};

function cleanPhone(value: string): string {
  return value.replace(/[^+\d]/g, "");
}

function shortText(value: string, size: number): string {
  const clean = value.trim();
  return clean.length > size ? `${clean.slice(0, size - 1).trim()}…` : clean;
}

function validLink(value: string): string {
  const link = value.trim();
  return /^https?:\/\//i.test(link) ? link : "";
}

function whatsappLink(value: string): string {
  const digits = value.replace(/[^\d]/g, "");
  return digits.length >= 9 ? `https://wa.me/${digits}` : "";
}

const PRIVACY_TEXT =
  "This website shows only public school information: the school name, motto, logo, classes, subjects, notices, events, photos and contact details. Pupil records, scores, fees and attendance are not shown. When you call or email the school, the school uses your details only to answer you.";
const TERMS_TEXT =
  "The information on this website is for general school information. Admission, fees and placement follow the rules of the school and the Ghana Education Service. The school may change the content at any time.";

/** The full public school landing page for a Basic School or a Senior High School. */
export function SchoolLanding({
  site,
  level,
  preview = false,
  chooser = null,
  portalHref = "/login",
  admissionsHref = "",
  previewBackHref = "/website",
  homeHref = "/",
}: SchoolLandingProps) {
  const { tr } = useI18n();
  const shown: SchoolLevel = level ?? site.level ?? "basic";
  const admissionsLevel: "basic" | "shs" = shown === "shs" ? "shs" : "basic";
  const baseAdmissionsHref = (admissionsHref && admissionsHref.trim()) || `/admissions/${slugify(site.website.slug || site.school.name) || "school"}`;
  const applyForAdmissionHref = `${baseAdmissionsHref.replace(/\/+$/, "")}/${admissionsLevel}/apply`;
  const info = LEVEL_INFO[shown];
  const s = site.website;
  // A Basic School name on the SHS page (and the other way round) must not show the wrong level.
  const name = shown === "shs"
    ? site.school.name.replace(/basic school/i, "Senior High School")
    : site.school.name.replace(/senior high school/i, "Basic School");
  const year = new Date().getFullYear();
  const [menuOpen, setMenuOpen] = useState(false);
  const [legal, setLegal] = useState<"" | "privacy" | "terms">("");

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const phone = s.phone.trim();
  const email = s.email.trim();
  const address = s.address.trim();
  const hours = s.hours.trim();
  const motto = s.tagline.trim() || site.school.motto;
  // Use the right starter words for the shown level when the school has not written its own.
  const starter = starterCopyForLevel(shown, name);
  const otherStarter = starterCopyForLevel(shown === "shs" ? "basic" : "shs", name);
  const levelCopy = (key: "headline" | "welcome" | "about" | "admissions"): string => {
    // Saved words belong to the level saved for this website. Show the starter words for the other level.
    if (s.level && s.level !== shown) return starter[key];
    const value = s[key].trim();
    if (!value || value === otherStarter[key]) return starter[key];
    return s[key];
  };
  const headline = levelCopy("headline");
  const welcome = levelCopy("welcome");
  const about = levelCopy("about");
  const admissionsText = levelCopy("admissions");
  const values = s.values
    .split(/[,;\n]/)
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 8);
  const slides = Array.from(new Set([s.heroImage, ...s.gallery.map((g) => g.src)].filter((x): x is string => Boolean(x)))).slice(0, 6);
  const photos = s.gallery.filter((g) => g.src);
  const [slide, setSlide] = useState(0);
  useEffect(() => {
    if (slides.length < 2) return;
    const timer = window.setInterval(() => setSlide((n) => (n + 1) % slides.length), 5000);
    return () => window.clearInterval(timer);
  }, [slides.length]);
  const heroPhoto = slides.length ? slides[slide % slides.length] : "";
  const leaders = [...(s.headName.trim() ? [{ name: s.headName.trim(), role: shown === "shs" ? "Head of School" : "Head Teacher", note: s.headMessage.trim() }] : []), ...s.leaders];
  const staff = site.staff;
  const stats = site.statsByLevel?.[shown] ?? site.stats;
  const studentWord = shown === "shs" ? "students" : "pupils";
  const hasNews = site.notices.length > 0 || site.events.length > 0;
  const hasGallery = s.showGallery && (photos.length > 0 || Boolean(s.heroImage));
  const showLevelCards = site.levels.filter(
    (l) => (shown === "shs" ? l.level === "SHS" : l.level !== "SHS") && (l.classes.length > 0 || l.subjects.length > 0)
  );
  const mapUrl = address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : "";
  const socials = [
    { label: "Facebook", href: validLink(s.facebook) },
    { label: "Instagram", href: validLink(s.instagram) },
    { label: "WhatsApp", href: whatsappLink(s.whatsapp) },
  ].filter((x) => x.href);
  const admissionMail = email
    ? `mailto:${email}?subject=${encodeURIComponent(`Admission enquiry – ${name}`)}&body=${encodeURIComponent("Hello, I would like to ask about admission for my child.\n\nChild's name:\nClass or programme:\nPhone number:\n")}`
    : "";
  const quickCards = [
    { mark: "ST", kicker: "Students", title: "Student Portal", note: "Results, timetable and attendance.", href: portalHref, internal: true },
    { mark: "PA", kicker: "Parents", title: "Parent Portal", note: "Fees, attendance and report cards.", href: portalHref, internal: true },
    { mark: "TE", kicker: "Teachers", title: "Staff Portal", note: "Scores, attendance and lesson plans.", href: portalHref, internal: true },
    { mark: "AD", kicker: "Administration", title: "Admin Portal", note: "Records, fees and school reports.", href: portalHref, internal: true },
    { mark: "AP", kicker: "Admissions", title: "Apply Now", note: "Online form, blank PDF or upload.", href: baseAdmissionsHref, internal: true },
    { mark: "RE", kicker: "Academics", title: "Check Results", note: `Reports and ${shown === "shs" ? "WASSCE" : "BECE"} records.`, href: portalHref, internal: true },
  ];
  const levelTabs: SchoolLevel[] = ["basic", "shs"];
  const closeMenu = () => setMenuOpen(false);
  const brandContent = (
    <>
      <span className="brand-mark">{site.school.logo ? <img src={site.school.logo} alt="" /> : name.slice(0, 1).toUpperCase()}</span>
      <span>
        <strong>{name}</strong>
        <em>{motto}</em>
      </span>
    </>
  );

  return (
    <div className={`site-page site-level-${info.theme}`} id="top">
      <a className="skip-link" href="#site-main">
        {tr("Skip to main content")}
      </a>
      <header className="site-nav">
        <div className="site-wrap site-nav-row">
          {homeHref.startsWith("#") ? (
            <a className="site-brand" href={homeHref} onClick={closeMenu}>{brandContent}</a>
          ) : (
            <Link className="site-brand" to={homeHref} onClick={closeMenu}>{brandContent}</Link>
          )}
          <button
            type="button"
            className="site-menu-btn"
            aria-label={menuOpen ? tr("Close menu") : tr("Open menu")}
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? "✕" : "☰"}
          </button>
          <nav id="site-menu" className={`site-links${menuOpen ? " site-links-open" : ""}`} aria-label="Website sections">
            <a href="#about" onClick={closeMenu}>{tr("About Us")}</a>
            <a href="#academics" onClick={closeMenu}>{tr("Academics")}</a>
            <a href="#admissions" onClick={closeMenu}>{tr("Admissions")}</a>
            <a href="#school-life" onClick={closeMenu}>{tr("School Life")}</a>
            {hasNews ? <a href="#news" onClick={closeMenu}>{tr("News & Events")}</a> : null}
            {hasGallery ? <a href="#gallery" onClick={closeMenu}>{tr("Gallery")}</a> : null}
            <a href="#contact" onClick={closeMenu}>{tr("Contact Us")}</a>
            <details className="site-portals">
              <summary>{tr("Portals")}</summary>
              <div className="site-portals-menu">
                <Link to={portalHref} onClick={closeMenu}>{tr("Student Portal")}</Link>
                <Link to={portalHref} onClick={closeMenu}>{tr("Staff Portal")}</Link>
                <Link to={portalHref} onClick={closeMenu}>{tr("Parent Portal")}</Link>
                <Link to={baseAdmissionsHref} onClick={closeMenu}>{tr("Admission Portal")}</Link>
              </div>
            </details>
            <Link className="btn btn-sm btn-gold" to={portalHref} onClick={closeMenu}>{tr("Login")}</Link>
          </nav>
        </div>
      </header>

      {preview ? (
        <div className="site-preview-bar">
          <span>
            {tr("Preview")}.{" "}
            {s.published
              ? tr("This is what visitors see on the public link.")
              : tr("This website is not published yet. Return to School Website and press Publish website.")}{" "}
            <Link to={previewBackHref}>{tr("Back to website settings")}</Link>
          </span>
        </div>
      ) : null}

      {chooser ? (
        <section className="site-chooser" aria-label="Choose your system and level">
          <div className="site-wrap site-chooser-grid">
            <div className="site-chooser-step">
              <span className="site-chooser-num">1</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="site-chooser-label">{tr("Choose your system")}</div>
                <div className="site-chooser-system">
                  <span className="site-chooser-mark">S</span>
                  <span className="site-chooser-name">
                    <strong className="no-translate">SkulFlow</strong>
                    <em>{tr("School website and management system")}</em>
                  </span>
                  <span className="site-chooser-picked">{tr("Selected")}</span>
                </div>
              </div>
            </div>
            <div className="site-chooser-step">
              <span className="site-chooser-num">2</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="site-chooser-label">{tr("Choose your level")}</div>
                <div className="site-level-pick" role="group" aria-label={tr("Choose your level")}>
                  {levelTabs.map((tab) => {
                    const tabInfo = LEVEL_INFO[tab];
                    const active = chooser.value === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        className={`site-level-btn${active ? " is-active" : ""}`}
                        aria-pressed={active}
                        onClick={() => chooser.onChange(tab)}
                      >
                        <strong>{tr(tabInfo.name)}</strong>
                        <span>{tabInfo.short}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <main id="site-main" tabIndex={-1}>
      <section className="site-hero">
        <div className="site-wrap site-hero-grid">
          <div>
            <div className="site-eyebrow">{tr("Welcome to")} {name}</div>
            <h1>{headline || name}</h1>
            {motto ? <div className="site-hero-motto">“{motto}”</div> : null}
            <p className="site-lead">{welcome}</p>
            {s.mission ? (
              <p className="site-hero-mission">
                <strong>{tr("Our mission")}:</strong> {s.mission}
              </p>
            ) : null}
            <div className="site-hero-actions">
              <Link className="btn btn-gold" to={applyForAdmissionHref}>{tr("Apply for Admission")}</Link>
              <a className="btn site-btn-light" href="#about">{tr("Explore Our School")}</a>
              <Link className="btn site-btn-light" to={portalHref}>{tr("Access Portal")}</Link>
            </div>
            <div className="site-hero-facts">
              <span className="site-hero-tag">{info.name} · {info.short}</span>
              {phone ? <span>☎ {phone}</span> : null}
              {address ? <span>⌖ {address}</span> : null}
            </div>
          </div>
          <div className="site-hero-side">
            {heroPhoto ? (
              <figure className="site-hero-photo">
                <img src={heroPhoto} alt={`${name} school`} />
                {slides.length > 1 ? (
                  <div className="site-slide-dots" aria-hidden="true">
                    {slides.map((_, i) => (
                      <span key={i} className={i === slide % slides.length ? "is-on" : ""} />
                    ))}
                  </div>
                ) : null}
              </figure>
            ) : null}
            <aside className="site-glance">
              <div className="site-glance-title">{tr("At a glance")}</div>
              <div className="site-glance-row">
                <strong>{stats.students}</strong>
                <span>{tr(studentWord)}</span>
              </div>
              <div className="site-glance-row">
                <strong>{stats.teachers}</strong>
                <span>{tr("teachers")}</span>
              </div>
              <div className="site-glance-row">
                <strong>{stats.classes}</strong>
                <span>{tr("classes")}</span>
              </div>
              {site.school.motto ? <div className="site-glance-motto">“{site.school.motto}”</div> : null}
            </aside>
          </div>
        </div>
      </section>

      <section className="site-quick-wrap" aria-label={tr("Quick access")}>
        <div className="site-wrap">
          <div className="site-quick">
            {quickCards.map((card) =>
              card.internal ? (
                <Link key={card.title} className="site-quick-card" to={card.href}>
                  <span className="site-quick-mark">{card.mark}</span>
                  <span>
                    <em>{tr(card.kicker)}</em>
                    <strong>{tr(card.title)}</strong>
                    <small>{tr(card.note)}</small>
                  </span>
                </Link>
              ) : (
                <a key={card.title} className="site-quick-card" href={card.href}>
                  <span className="site-quick-mark">{card.mark}</span>
                  <span>
                    <em>{tr(card.kicker)}</em>
                    <strong>{tr(card.title)}</strong>
                    <small>{tr(card.note)}</small>
                  </span>
                </a>
              )
            )}
          </div>
        </div>
      </section>

      <section className="site-section" id="about">
        <div className="site-wrap">
          <div className="site-kicker">{tr("About us")}</div>
          <h2>{tr("About")} {name}</h2>
          <div className="site-two-col">
            <div>
              <p className="site-text">{about}</p>
              {s.history ? (
                <>
                  <h3 className="site-subhead">{tr("Our history")}</h3>
                  <p className="site-text">{s.history}</p>
                </>
              ) : null}
              {site.school.motto ? <p className="site-motto">{tr("Our motto")}: {site.school.motto}</p> : null}
              {values.length ? (
                <>
                  <h3 className="site-subhead" style={{ marginTop: 18 }}>{tr("Core values")}</h3>
                  <div className="site-chips site-values">
                    {values.map((value, i) => (
                      <span key={`${value}-${i}`}>{value}</span>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
            <div className="site-about-cards">
              {s.mission ? (
                <div className="site-card">
                  <h3>{tr("Our mission")}</h3>
                  <p className="site-text">{s.mission}</p>
                </div>
              ) : null}
              {s.vision ? (
                <div className="site-card">
                  <h3>{tr("Our vision")}</h3>
                  <p className="site-text">{s.vision}</p>
                </div>
              ) : null}
            </div>
          </div>

          {leaders.length || staff.length ? (
            <div className="site-people" id="leadership">
              <div className="site-kicker" style={{ marginTop: 36 }}>{tr("Leadership & Staff")}</div>
              <h2>{tr("Our people")}</h2>
              {leaders.length ? (
                <div className="site-leaders">
                  {leaders.map((leader, i) => (
                    <div className="site-card site-leader" key={`${leader.name}-${i}`}>
                      <div className="site-head-avatar">{leader.name.slice(0, 1).toUpperCase()}</div>
                      <div>
                        <h3>{leader.name}</h3>
                        <div className="site-role">{leader.role}</div>
                        {leader.note ? <p className="site-text">{leader.note}</p> : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {staff.length ? (
                <>
                  <h3 className="site-subhead" style={{ marginTop: 20 }}>{tr(info.staffWord)}</h3>
                  <div className="site-staff">
                    {staff.map((member, i) => (
                      <div className="site-staff-card" key={`${member.name}-${i}`}>
                        <strong>{member.name}</strong>
                        <span>{member.role}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      <section className="site-section site-tinted" id="academics">
        <div className="site-wrap">
          <div className="site-kicker">{tr("Teaching and learning")}</div>
          <h2>{tr("Academics & Curriculum")}</h2>
          <div className="site-two-col">
            <div>
              <div className="site-card">
                <h3>{info.name} · {info.curriculum}</h3>
                <p className="site-text">{info.curriculumText}</p>
              </div>
              <div className="site-academic-facts">
                <div className="site-card">
                  <div className="site-label">{tr("Results")}</div>
                  <p className="site-text" style={{ margin: 0 }}>{info.results}</p>
                </div>
                <div className="site-card">
                  <div className="site-label">{tr("Boarding")}</div>
                  <p className="site-text" style={{ margin: 0 }}>{info.boarding}</p>
                </div>
                <div className="site-card">
                  <div className="site-label">{tr("Career guidance")}</div>
                  <p className="site-text" style={{ margin: 0 }}>{info.guidance}</p>
                </div>
              </div>
            </div>
            <div className="site-card">
              <h3>{tr(info.stagesTitle)}</h3>
              <ul className="site-stage-list">
                {info.stages.map((stage) => (
                  <li key={stage}>{stage}</li>
                ))}
              </ul>
            </div>
          </div>
          {showLevelCards.length ? (
            <div className="site-levels" style={{ marginTop: 24 }}>
              {showLevelCards.map((item, i) => (
                <div className="site-card" key={`${item.level}-${i}`}>
                  <h3>{tr(item.label)}</h3>
                  {item.classes.length ? (
                    <>
                      <div className="site-label">{tr("Classes")}</div>
                      <div className="site-chips">
                        {item.classes.map((c, i) => (
                          <span key={`${c}-${i}`}>{c}</span>
                        ))}
                      </div>
                    </>
                  ) : null}
                  {item.subjects.length ? (
                    <>
                      <div className="site-label">{tr("Subjects")}</div>
                      <div className="site-chips site-chips-plain">
                        {item.subjects.map((sub, i) => (
                          <span key={`${sub}-${i}`}>{sub}</span>
                        ))}
                      </div>
                    </>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="site-section" id="admissions">
        <div className="site-wrap site-two-col">
          <div>
            <div className="site-kicker">{tr("Join our school")}</div>
            <h2>{tr("Admissions")}</h2>
            <p className="site-text">{admissionsText}</p>
            <h3 className="site-subhead" style={{ marginTop: 18 }}>{tr("How to apply")}</h3>
            <ol className="site-steps">
              {info.admissionsSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
          <div className="site-card site-join-card">
            <h3>{tr("Talk to the school office")}</h3>
            <p className="site-text">{tr("Call, email or visit the office to ask about admission for the next term.")}</p>
            <div className="site-hero-actions">
              <Link className="btn btn-gold" to={baseAdmissionsHref}>{tr("Admissions portal")}</Link>
              {phone ? <a className="btn site-btn-light" href={`tel:${cleanPhone(phone)}`}>{tr("Call")} {phone}</a> : null}
              {admissionMail ? <a className="btn site-btn-light" href={admissionMail}>{tr("Admission enquiry")}</a> : null}
            </div>
          </div>
        </div>
      </section>

      <section className="site-section site-tinted" id="school-life">
        <div className="site-wrap">
          <div className="site-kicker">{tr("School life")}</div>
          <h2>{tr("Life at")} {name}</h2>
          <div className="site-life">
            {info.life.map((item, i) => (
              <div className="site-card site-life-card" key={item}>
                <span className="site-life-num">{String(i + 1).padStart(2, "0")}</span>
                <h3>{item}</h3>
              </div>
            ))}
          </div>
          {site.clubs.length ? (
            <>
              <h3 className="site-subhead" style={{ marginTop: 22 }}>{tr("Clubs and societies")}</h3>
              <div className="site-chips site-chips-plain">
                {site.clubs.map((club, clubIndex) => (
                  <span key={`${club}-${clubIndex}`}>{club}</span>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </section>

      {hasNews ? (
        <section className="site-section" id="news">
          <div className="site-wrap">
            <div className="site-kicker">{tr("School life")}</div>
            <h2>{tr("News & Events")}</h2>
            <div className="site-two-col">
              {site.notices.length ? (
                <div>
                  <h3 className="site-subhead">{tr("Notices")}</h3>
                  <div className="site-list">
                    {site.notices.map((n, i) => (
                      <article className="site-card" key={`${n.title}-${i}`}>
                        <div className="site-date">{formatDate(n.date)}</div>
                        <h4>{n.title}</h4>
                        <p className="site-text">{n.body}</p>
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}
              {site.events.length ? (
                <div>
                  <h3 className="site-subhead">{tr("Upcoming events")}</h3>
                  <div className="site-list">
                    {site.events.map((e, i) => (
                      <article className="site-card" key={`${e.title}-${i}`}>
                        <div className="site-date">{formatDate(e.date)} · {e.kind}</div>
                        <h4>{e.title}</h4>
                        {e.note ? <p className="site-text">{e.note}</p> : null}
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {hasGallery ? (
        <section className="site-section site-tinted" id="gallery">
          <div className="site-wrap">
            <div className="site-kicker">{tr("School life")}</div>
            <h2>{tr("Gallery")}</h2>
            <div className="site-gallery">
              {s.heroImage ? (
                <figure className="site-gallery-item site-gallery-wide">
                  <img src={s.heroImage} alt={`${name} school`} loading="lazy" />
                  <figcaption>{tr("Our school")}</figcaption>
                </figure>
              ) : null}
              {photos.map((photo, i) => (
                <figure className="site-gallery-item" key={`${photo.src.slice(-24)}-${i}`}>
                  <img src={photo.src} alt={photo.caption || `${name} photo ${i + 1}`} loading="lazy" />
                  {photo.caption ? <figcaption>{photo.caption}</figcaption> : null}
                </figure>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="site-section" id="contact">
        <div className="site-wrap">
          <div className="site-kicker">{tr("Get in touch")}</div>
          <h2>{tr("Contact Us")}</h2>
          <div className="site-contact">
            {address ? (
              <div className="site-card">
                <div className="site-label">{tr("Address")}</div>
                <p className="site-text">{address}</p>
                {mapUrl ? <a className="site-map-link" href={mapUrl} target="_blank" rel="noreferrer">{tr("Open in Google Maps")}</a> : null}
              </div>
            ) : null}
            {phone ? (
              <div className="site-card">
                <div className="site-label">{tr("Phone")}</div>
                <p className="site-text"><a href={`tel:${cleanPhone(phone)}`}>{phone}</a></p>
                {whatsappLink(s.whatsapp) ? <a className="site-map-link" href={whatsappLink(s.whatsapp)} target="_blank" rel="noreferrer">{tr("Chat on WhatsApp")}</a> : null}
              </div>
            ) : null}
            {email ? (
              <div className="site-card">
                <div className="site-label">{tr("Email")}</div>
                <p className="site-text"><a href={`mailto:${email}`}>{email}</a></p>
              </div>
            ) : null}
          </div>
          {hours || socials.length ? (
            <div className="site-contact-extra">
              {hours ? (
                <div className="site-card">
                  <div className="site-label">{tr("School opening hours")}</div>
                  <p className="site-text" style={{ margin: 0 }}>{hours}</p>
                </div>
              ) : null}
              {socials.length ? (
                <div className="site-card">
                  <div className="site-label">{tr("Follow us")}</div>
                  <div className="site-socials">
                    {socials.map((item) => (
                      <a key={item.label} href={item.href} target="_blank" rel="noreferrer">{item.label}</a>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
      </main>

      <footer className="site-footer">
        <div className="site-wrap">
          <div className="site-footer-grid">
            <div className="site-footer-brand">
              <div className="site-brand">
                <span className="brand-mark">{site.school.logo ? <img src={site.school.logo} alt="" /> : name.slice(0, 1).toUpperCase()}</span>
                <span>
                  <strong>{name}</strong>
                  <em>{site.school.motto}</em>
                </span>
              </div>
              <p>{shortText(about, 180)}</p>
              {socials.length ? (
                <div className="site-socials">
                  {socials.map((item) => (
                    <a key={item.label} href={item.href} target="_blank" rel="noreferrer">{item.label}</a>
                  ))}
                </div>
              ) : null}
            </div>
            <div>
              <h4>{tr("Quick links")}</h4>
              <ul>
                <li><a href="#about">{tr("About Us")}</a></li>
                <li><a href="#academics">{tr("Academics")}</a></li>
                <li><a href="#admissions">{tr("Admissions")}</a></li>
                <li><a href="#school-life">{tr("School Life")}</a></li>
                {hasNews ? <li><a href="#news">{tr("News & Events")}</a></li> : null}
                {hasGallery ? <li><a href="#gallery">{tr("Gallery")}</a></li> : null}
                <li><a href="#contact">{tr("Contact Us")}</a></li>
                <li><a href="#top">{tr("Back to top")}</a></li>
              </ul>
            </div>
            <div>
              <h4>{tr("Admissions & Portals")}</h4>
              <ul>
                <li><Link to={applyForAdmissionHref}>{tr("Apply for Admission")}</Link></li>
                <li><Link to={portalHref}>{tr("Student Portal")}</Link></li>
                <li><Link to={portalHref}>{tr("Parent Portal")}</Link></li>
                <li><Link to={portalHref}>{tr("Staff Portal")}</Link></li>
                <li><Link to={portalHref}>{tr("Admin Portal")}</Link></li>
                <li><Link to={portalHref}>{tr("Login")}</Link></li>
              </ul>
            </div>
            <div>
              <h4>{tr("Contact")}</h4>
              <ul className="site-footer-contact">
                {address ? <li>{address}</li> : null}
                {phone ? <li><a href={`tel:${cleanPhone(phone)}`}>{phone}</a></li> : null}
                {email ? <li><a href={`mailto:${email}`}>{email}</a></li> : null}
                {hours ? <li>{hours}</li> : null}
                {mapUrl ? <li><a href={mapUrl} target="_blank" rel="noreferrer">{tr("Find us on Google Maps")}</a></li> : null}
              </ul>
            </div>
          </div>
          <div className="site-footer-legal">
            <button type="button" className="site-legal-btn" aria-expanded={legal === "privacy"} onClick={() => setLegal(legal === "privacy" ? "" : "privacy")}>{tr("Privacy policy")}</button>
            <span>·</span>
            <button type="button" className="site-legal-btn" aria-expanded={legal === "terms"} onClick={() => setLegal(legal === "terms" ? "" : "terms")}>{tr("Terms of use")}</button>
          </div>
          {legal ? <p className="site-legal-text">{legal === "privacy" ? tr(PRIVACY_TEXT) : tr(TERMS_TEXT)}</p> : null}
          <div className="site-footer-row">
            <div>
              <span>© {year} {name}. {tr("All rights reserved.")}</span>
            </div>
            <div className="site-footer-right">
              {motto ? <span className="site-foot-credit">{motto}</span> : null}
              <a className="site-foot-credit" href={DEVELOPER_INFO.whatsappChannel} target="_blank" rel="noreferrer">
                {tr("WhatsApp Channel")}
              </a>
              <span>{tr("School Website & Management System")}</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

function formatDate(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}
