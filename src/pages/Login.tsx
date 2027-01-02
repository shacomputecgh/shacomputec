import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { isDeveloperLogin } from "../lib/developer";
import { TRIAL_DAYS } from "../lib/license";
import { GHANAIAN_LANGUAGES, useI18n } from "../lib/language";
import { DEVELOPER_INFO } from "../lib/developerInfo";

const DEMO_LOGINS = [
  { role: "Super Admin", email: "regional@shacomputec.edu", password: "SuperAdmin1@Shool" },
  { role: "Super Admin (alias)", email: "superadmin@shacomputec.edu", password: "SuperAdmin1@Shool" },
  { role: "Admin", email: "admin@shacomputec.edu", password: "Admin1@Shool" },
  { role: "Head Teacher", email: "head@shacomputec.edu", password: "Head1@Shool" },
  { role: "Teacher", email: "teacher@shacomputec.edu", password: "Teacher1@Shool" },
  { role: "District", email: "district@shacomputec.edu", password: "District1@Shool" },
  { role: "Circuit", email: "circuit@shacomputec.edu", password: "Circuit1@Shool" },
  { role: "School IT", email: "it@shacomputec.edu", password: "IT1@Shool" },
];

export default function Login() {
  const { login, portalLevel, setPortalLevel, user } = useStore();
  const [demoChoice, setDemoChoice] = useState("");
  const navigate = useNavigate();
  const { lang, tr, setLang } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(tr("Enter your email or username and your password."));
      return;
    }
    const problem = login(email, password);
    setError(problem);
    // The developer goes straight to the Developer Console after sign-in.
    if (!problem && isDeveloperLogin(email, password)) navigate("/developer-console", { replace: true });
  }

  return (
    <div className="login-page">
      <section className="login-hero">
        <div>
          <div className="brand no-translate" style={{ padding: 0 }}>
            <div className="brand-mark">S</div>
            <div>
              <div className="brand-name">SkulFlow</div>
              <div className="brand-sub">by shacomputec</div>
            </div>
          </div>
          <h1>One place for your school records.</h1>
          <p>
            Keep students, classes, scores and attendance in one system. Give each member of staff the pages they
            need, and print clean report cards at the end of term.
          </p>
          <ul className="hero-list">
            <li>
              <i>✓</i>
              <span>Student and guardian records, with search by class</span>
            </li>
            <li>
              <i>✓</i>
              <span>Score entry with automatic totals, grades and class positions</span>
            </li>
            <li>
              <i>✓</i>
              <span>Daily attendance register and term attendance rates</span>
            </li>
            <li>
              <i>✓</i>
              <span>Printable report cards with a signature block</span>
            </li>
          </ul>
        </div>
        <div className="dev-stamp no-translate">
          <img src="/developer-icon.png" alt="Shacomputec" />
          <div>
            <strong>Powered by Shacomputec</strong>
            <span>Hard Works Never Fail</span>
          </div>
          <a className="dev-stamp-link" href={DEVELOPER_INFO.whatsappChannel} target="_blank" rel="noreferrer">
            WhatsApp Channel
          </a>
        </div>
      </section>

      <section className="login-form-wrap">
        <div className="login-card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <select
              className="ai-lang no-translate"
              aria-label="System language"
              title="System language"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
            >
              {GHANAIAN_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native}
                </option>
              ))}
            </select>
          </div>
          <h2>{tr("Staff sign in")}</h2>
          <p className="muted">Sign in before you use the system. Use your school email and password.</p>
          {!user ? (
            <div className="alert alert-info no-translate" style={{ marginTop: 0 }}>
              <strong>Demo sign-in details</strong>
              <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>For the demo only. Choose an account to fill it and sign in at once.</div>
              <select
                className="ai-lang no-translate"
                aria-label="Demo account"
                value={demoChoice}
                onChange={(e) => {
                  const value = e.target.value;
                  setDemoChoice("");
                  const item = DEMO_LOGINS.find((x) => x.email === value);
                  if (!item) return;
                  setEmail(item.email);
                  setPassword(item.password);
                  const problem = login(item.email, item.password);
                  setError(problem);
                  if (!problem && isDeveloperLogin(item.email, item.password)) navigate("/developer-console", { replace: true });
                }}
              >
                <option value="">Choose a demo account</option>
                {DEMO_LOGINS.map((item) => (
                  <option key={item.email} value={item.email}>
                    {item.role} — {item.email} / {item.password}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="login-level">
            <div className="stat-label">{tr("Choose your system")}</div>
            <div className="login-level-pick" role="group" aria-label={tr("Choose your system")}>
              <button
                type="button"
                className={`login-level-btn${portalLevel === "basic" ? " is-active" : ""}`}
                aria-pressed={portalLevel === "basic"}
                onClick={() => setPortalLevel("basic")}
              >
                <strong>{tr("Basic School")}</strong>
                <span>KG to Basic 9</span>
              </button>
              <button
                type="button"
                className={`login-level-btn${portalLevel === "shs" ? " is-active" : ""}`}
                aria-pressed={portalLevel === "shs"}
                onClick={() => setPortalLevel("shs")}
              >
                <strong>{tr("Senior High School")}</strong>
                <span>SHS 1 to SHS 3</span>
              </button>
            </div>
            <p className="muted" style={{ margin: "6px 0 0", fontSize: 12.5 }}>
              {portalLevel === "shs"
                ? tr("You will enter the SHS management system only (SHS 1 to SHS 3).")
                : tr("You will enter the Basic School management system only (KG to Basic 9).")}
            </p>
          </div>
          {error ? <div className="alert alert-error">{error}</div> : null}
          <form onSubmit={submit}>
            <div className="field">
              <label htmlFor="email">{tr("Email or username")}</label>
              <input
                id="email"
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                placeholder={tr("Enter your email")}
              />
            </div>
            <div className="field">
              <label htmlFor="password">{tr("Password")}</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder={tr("Enter your password")}
              />
            </div>
            <button className="btn btn-primary" type="submit" style={{ width: "100%", padding: "11px" }}>
              {tr("Sign in")}
            </button>
          </form>
          <p style={{ textAlign: "center", margin: "12px 0 0" }}>
            <Link to="/" style={{ color: "var(--accent)", fontWeight: 600, fontSize: 13 }}>
              {tr("Back to the school landing page")}
            </Link>
          </p>
          <p style={{ textAlign: "center", margin: "6px 0 0" }}>
            <Link to="/site" style={{ color: "var(--accent)", fontWeight: 600, fontSize: 13 }}>
              {tr("Open the school website")}
            </Link>
          </p>
          <p className="muted" style={{ marginTop: 14 }}>
            This system has no demo mode. You get a {TRIAL_DAYS}-day trial from the first time you open it. After
            that, enter a license key to continue.
          </p>
          <p className="muted" style={{ marginTop: 8 }}>
            Records save on this computer first, then sync to your online save when Hybrid cloud save is on. Turn it on in Admin Settings.
          </p>
        </div>
      </section>
    </div>
  );
}
