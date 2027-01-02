import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHead, Card, CardHead, Field, Badge } from "../components/ui";
import SettingsAI from "../components/SettingsAI";
import { QuestionUploadModal } from "../components/QuestionUploadModal";
import { ADMISSION_LEVEL_NAMES, loadDeveloperAdmissions, saveAdmissionsCsv, saveAdmissionsExcel, setDeveloperAdmissionOpen } from "../lib/admissions";
import type { AdmissionApplication } from "../lib/admissions";
import type { DeveloperAdmissionSchool } from "../lib/admissions";
import { SchoolWebsiteAdmin } from "./website";
import { extractFileText, loadCustomAptitude, loadSamples, parseAptitudeText, parseSchemeText, saveCustomAptitude, saveSamples } from "../lib/learningBank";
import { APTITUDE_CATEGORIES } from "../lib/aptitudeQuestions";
import type { AptitudeCategory } from "../lib/aptitudeQuestions";
import { activateLicense, getDeviceId, LICENSE_PLANS, scopeLabel } from "../lib/license";
import type { LicenseScope } from "../lib/license";
import { emptyVault, loadVault, saveVault } from "../lib/integrations";
import type { DeveloperVault } from "../lib/integrations";
import { developerAuthStatus, developerLogin, developerRegister, issueLicenseKey, liveSiteOrigin, loadPaystackConfig, loadPaystackSales, saveDeveloperKeys, testDelivery } from "../lib/purchase";
import type { PaystackConfig, PaystackSale } from "../lib/purchase";
import { DEVELOPER_INFO } from "../lib/developerInfo";

interface IssuedKey {
  id: string;
  key: string;
  planId: LicenseScope;
  scopeId: string;
  buyerName: string;
  buyerContact: string;
  issuedAt: string;
  expiresAt: string;
  revoked: boolean;
}

const ISSUED_KEY = "shacomputec.licenses.v1";

function loadIssued(): IssuedKey[] {
  try {
    const raw = localStorage.getItem(ISSUED_KEY);
    const parsed = raw ? (JSON.parse(raw) as IssuedKey[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveIssued(list: IssuedKey[]): void {
  localStorage.setItem(ISSUED_KEY, JSON.stringify(list));
}

function when(value: string): string {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** The app script this copy loaded. It changes on every new build. */
function currentBuildFile(): string {
  const script = Array.from(document.scripts).find((item) => /\/assets\/index-[A-Za-z0-9_-]+\.js$/i.test(item.src));
  return script ? script.src.replace(/^https?:\/\/[^/]+/i, "") : "";
}

function runningInDesktop(): boolean {
  return Boolean((window as unknown as { shacomputecDesktop?: unknown }).shacomputecDesktop);
}

/** True when this page is a website (Freebuff, Vercel or another host), not the desktop app. */
function onWebsite(): boolean {
  return !runningInDesktop() && /^https?:$/i.test(window.location.protocol);
}

export function DeveloperConsole() {
  const navigate = useNavigate();
  const [issued, setIssued] = useState<IssuedKey[]>(() => loadIssued());
  const [planId, setPlanId] = useState<LicenseScope>("school");
  const [scopeId, setScopeId] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerContact, setBuyerContact] = useState("");
  const [genMsg, setGenMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastKey, setLastKey] = useState("");
  const [vault, setVault] = useState<DeveloperVault>(() => loadVault());
  const [vaultMsg, setVaultMsg] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const [payConfig, setPayConfig] = useState<PaystackConfig | null>(null);
  const [payMsg, setPayMsg] = useState("");
  const [pubInput, setPubInput] = useState("");
  const [secInput, setSecInput] = useState("");
  const [keysBusy, setKeysBusy] = useState(false);
  const [keysMsg, setKeysMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sales, setSales] = useState<PaystackSale[]>([]);
  const [salesPage, setSalesPage] = useState(1);
  const [salesTotal, setSalesTotal] = useState<number | null>(null);
  const [salesHasMore, setSalesHasMore] = useState(false);
  const [salesLoaded, setSalesLoaded] = useState(false);
  const [salesBusy, setSalesBusy] = useState(false);
  const [salesMsg, setSalesMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newBuild, setNewBuild] = useState("");
  const [admBusy, setAdmBusy] = useState(false);
  const [admMsg, setAdmMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [admLoaded, setAdmLoaded] = useState(false);
  const [admSchools, setAdmSchools] = useState<DeveloperAdmissionSchool[]>([]);
  const [admApps, setAdmApps] = useState<AdmissionApplication[]>([]);
  const [admSlug, setAdmSlug] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleMsg, setSampleMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sampleCategory, setSampleCategory] = useState<AptitudeCategory>("Professional Practice");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"checking" | "register" | "login" | "ok">("checking");
  const [devEmail, setDevEmail] = useState("");
  const [devPassword, setDevPassword] = useState("");
  const [devPassword2, setDevPassword2] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [signedEmail, setSignedEmail] = useState("");
  const [adminKeyRequired, setAdminKeyRequired] = useState(false);
  const [adminKeyInput, setAdminKeyInput] = useState(() => loadVault().licenseApiKey);
  const [testEmail, setTestEmail] = useState("");
  const [testPhone, setTestPhone] = useState("");
  const [testBusy, setTestBusy] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const hereBuild = currentBuildFile();
  const desktop = runningInDesktop();
  const website = onWebsite();
  const siteOrigin = liveSiteOrigin();
  const checkOrigin = website ? window.location.origin : siteOrigin;
  const plan = LICENSE_PLANS.find((p) => p.id === planId) ?? LICENSE_PLANS[0];

  useEffect(() => {
    void refreshConfig(false);
  }, []);

  // The Developer Console needs the registered developer account. Register first, then sign in.
  useEffect(() => {
    let live = true;
    void developerAuthStatus().then((res) => {
      if (!live) return;
      if (!res.ok) {
        setAuthMode("login");
        setAuthMsg({ ok: false, text: res.error || "Cannot check the developer account. Check your internet connection and try again." });
        return;
      }
      setAdminKeyRequired(res.adminKeyRequired === true);
      setAuthMode(res.registered ? "login" : "register");
    });
    return () => {
      live = false;
    };
  }, []);

  // Load the admission schools as soon as a developer admin key is in the vault,
  // so the open and close admission buttons show without an extra step.
  useEffect(() => {
    if (admLoaded || admBusy) return;
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) return;
    void loadAdmissions("", false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admLoaded, vault.licenseApiKey]);

  async function saveKeys(reset = false) {
    if (keysBusy) return;
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      setKeysMsg({ ok: false, text: "Enter the developer admin key in the Developer API vault below, press Save vault, then try again." });
      return;
    }
    const publicKey = pubInput.trim();
    const secretKey = secInput.trim();
    if (!reset && !publicKey && !secretKey) {
      setKeysMsg({ ok: false, text: "Enter the Paystack public key or secret key you want to save." });
      return;
    }
    setKeysBusy(true);
    setKeysMsg(null);
    const res = await saveDeveloperKeys(adminKey, reset ? { reset: true } : { publicKey, secretKey });
    setKeysBusy(false);
    if (!res.ok) {
      setKeysMsg({ ok: false, text: res.error || "Could not save the keys." });
      return;
    }
    setPubInput("");
    setSecInput("");
    setKeysMsg({
      ok: true,
      text: reset
        ? "Saved keys removed. The server keys are used again."
        : `Saved on the server (${publicKey && secretKey ? "public and secret key" : publicKey ? "public key" : "secret key"}). These keys are used only for license sales.`,
    });
    await refreshConfig(false);
  }

  async function loadAdmissions(slug = "", force = false): Promise<string> {
    if (admBusy && !force) return "Admission records are already loading. Please wait.";
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      const text = "Enter the developer admin key in the Developer API vault below, press Save vault, then try again.";
      setAdmMsg({ ok: false, text });
      return text;
    }
    setAdmBusy(true);
    setAdmMsg(null);
    const res = await loadDeveloperAdmissions(adminKey, slug);
    setAdmBusy(false);
    if (!res.ok) {
      const text = res.error || "Could not load admission records.";
      setAdmMsg({ ok: false, text });
      return text;
    }
    // A single-school view lists only that school's applications.
    const apps = slug ? (res.applications || []).filter((app) => app.slug === slug) : res.applications || [];
    setAdmSchools(res.schools || []);
    setAdmApps(apps);
    setAdmSlug(slug);
    setAdmLoaded(true);
    const text = `${(res.applications || []).length} admission application${(res.applications || []).length === 1 ? "" : "s"} loaded${slug ? ` for ${slug}` : " from all schools"}.`;
    setAdmMsg({ ok: true, text });
    return text;
  }

  async function toggleAdmission(school: DeveloperAdmissionSchool, level: "basic" | "shs", open: boolean) {
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      setAdmMsg({ ok: false, text: "Enter the developer admin key in the Developer API vault below, press Save vault, then try again." });
      return;
    }
    setAdmBusy(true);
    setAdmMsg(null);
    const res = await setDeveloperAdmissionOpen(adminKey, school.slug, level, open);
    setAdmBusy(false);
    if (!res.ok) {
      setAdmMsg({ ok: false, text: res.error || "Could not change the admission status." });
      return;
    }
    setAdmMsg({ ok: true, text: `${school.schoolName}: ${level === "shs" ? "Senior High School" : "Basic School"} online admission is now ${open ? "open" : "closed"}.` });
    await loadAdmissions(admSlug, true);
  }

  async function setAllAdmissions(open: boolean): Promise<string> {
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      const text = "Enter the developer admin key in the Developer API vault below, press Save vault, then try again.";
      setAdmMsg({ ok: false, text });
      return text;
    }
    if (!admSchools.length) {
      const text = "Press Load admission records first, then use this button.";
      setAdmMsg({ ok: false, text });
      return text;
    }
    setAdmBusy(true);
    setAdmMsg(null);
    let done = 0;
    let failed = "";
    for (const school of admSchools) {
      const res = await setDeveloperAdmissionOpen(adminKey, school.slug, "all", open);
      if (res.ok) done += 1;
      else failed = res.error || "Could not change the admission status.";
    }
    setAdmBusy(false);
    if (!done) {
      const text = failed || "Could not change the admission status.";
      setAdmMsg({ ok: false, text });
      return text;
    }
    const text = `${done} school${done === 1 ? "" : "s"}: online admission is now ${open ? "open" : "closed"} for Basic and SHS.${failed ? ` Some schools failed: ${failed}` : ""}`;
    setAdmMsg({ ok: true, text });
    await loadAdmissions(admSlug, true);
    return text;
  }

  async function uploadSample(kind: "aptitude" | "scheme", file: File | undefined) {
    if (!file || sampleBusy) return;
    setSampleBusy(true);
    setSampleMsg(null);
    try {
      const extracted = await extractFileText(file);
      const text = extracted.text.trim();
      if (!text) throw new Error("No text was found in this file. Use a PDF with selectable text, a .docx file or a .txt file.");
      const words = text.split(/\s+/).filter(Boolean).length;
      const sample = { id: `ls${Date.now()}`, kind, name: file.name, uploadedAt: new Date().toISOString(), text: text.slice(0, 400000), words };
      saveSamples([...loadSamples(), sample]);
      if (kind === "aptitude") {
        const questions = parseAptitudeText(text, sampleCategory);
        if (questions.length) {
          const seen = new Set(loadCustomAptitude().map((q) => q.q.toLowerCase()));
          const fresh = questions.filter((q) => !seen.has(q.q.toLowerCase()));
          saveCustomAptitude([...loadCustomAptitude(), ...fresh]);
          setSampleMsg({ ok: true, text: `${file.name}: ${fresh.length} new question${fresh.length === 1 ? "" : "s"} added to the aptitude bank, and the sample is saved for the learning pages.` });
        } else {
          setSampleMsg({ ok: true, text: `${file.name} saved as an aptitude sample. No numbered multiple-choice questions were found to add to the bank.` });
        }
      } else {
        const rows = parseSchemeText(text);
        setSampleMsg({ ok: true, text: `${file.name} saved as a scheme sample${rows.length ? ` (${rows.length} week row${rows.length === 1 ? "" : "s"} found)` : ""}. Open the Scheme Library to use it.` });
      }
    } catch (err) {
      setSampleMsg({ ok: false, text: err instanceof Error ? err.message : "Could not read that file." });
    } finally {
      setSampleBusy(false);
    }
  }

  function downloadExcel() {
    if (!admApps.length) {
      setAdmMsg({ ok: false, text: "No admission applications to export yet. Press Load admission records first." });
      return;
    }
    const name = admSlug || "all-schools";
    saveAdmissionsExcel(`admissions-${name}-${new Date().toISOString().slice(0, 10)}.xlsx`, name, admApps);
    setAdmMsg({ ok: true, text: `${admApps.length} application${admApps.length === 1 ? "" : "s"} saved in Excel format (.xlsx).` });
  }

  function downloadAdmCsv() {
    if (!admApps.length) {
      setAdmMsg({ ok: false, text: "No admission applications to export yet. Press Load admission records first." });
      return;
    }
    saveAdmissionsCsv(`admissions-${admSlug || "all-schools"}-${new Date().toISOString().slice(0, 10)}.csv`, admApps);
    setAdmMsg({ ok: true, text: `${admApps.length} application${admApps.length === 1 ? "" : "s"} saved as CSV.` });
  }

  async function checkUpdate() {
    if (updateBusy) return;
    setUpdateBusy(true);
    setUpdateMsg(null);
    setNewBuild("");
    if (!hereBuild) {
      setUpdateBusy(false);
      setUpdateMsg({ ok: true, text: "This is the local development preview, so there is no build to compare. The live website and desktop app use the update check." });
      return;
    }
    try {
      let latest = "";
      if (onWebsite()) {
        // A website compares with its own files, so each address (Freebuff or Vercel) checks itself.
        const response = await fetch(`/index.html?check=${Date.now()}`, {
          cache: "no-store",
          headers: { Accept: "text/html" },
        });
        if (!response.ok) {
          setUpdateMsg({ ok: false, text: `The server answered ${response.status}. Try again.` });
          return;
        }
        const html = await response.text();
        const match = html.match(/\/assets\/index-[A-Za-z0-9_-]+\.js/i);
        latest = match ? match[0] : "";
      } else {
        const response = await fetch(`${siteOrigin}/api/app-version?check=${Date.now()}`, {
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        const data = (await response.json().catch(() => null)) as { ok?: boolean; asset?: string; error?: string } | null;
        if (!data) {
          setUpdateMsg({ ok: false, text: "Cannot reach the server. Check your internet connection and try again." });
          return;
        }
        if (!response.ok || !data.ok) {
          setUpdateMsg({ ok: false, text: data.error || `The server answered ${response.status}. Try again.` });
          return;
        }
        latest = typeof data.asset === "string" ? data.asset : "";
      }
      if (!latest || !hereBuild) {
        setUpdateMsg({ ok: false, text: "Could not read the version on the server. Try again." });
        return;
      }
      if (latest === hereBuild) {
        setUpdateMsg({ ok: true, text: "This copy is the newest version." });
        return;
      }
      setNewBuild(latest);
      setUpdateMsg({
        ok: true,
        text: desktop
          ? "A newer version is on the website. This desktop app cannot replace its own files. Open the website for the newest version, or install the newest Setup file from Shacomputec."
          : "A newer version is ready on the server. Press Update now to load it. Your records stay on this computer.",
      });
    } catch {
      setUpdateMsg({ ok: false, text: "Cannot reach the server. Check your internet connection and try again." });
    } finally {
      setUpdateBusy(false);
    }
  }

  async function applyUpdate() {
    try {
      if (typeof caches !== "undefined") {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch {
      // A normal reload still gets the newest files in most cases.
    }
    window.location.reload();
  }

  async function runDeliveryTest() {
    if (testBusy) return;
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      setTestMsg({ ok: false, text: "Enter the developer admin key in the Developer API vault below, press Save vault, then try again." });
      return;
    }
    if (!testEmail.trim() && !testPhone.trim()) {
      setTestMsg({ ok: false, text: "Enter an email address or a phone number for the test." });
      return;
    }
    setTestBusy(true);
    setTestMsg(null);
    const res = await testDelivery(adminKey, { email: testEmail.trim(), phone: testPhone.trim() });
    setTestBusy(false);
    if (!res.ok) {
      setTestMsg({ ok: false, text: res.error || "Could not run the delivery test." });
      return;
    }
    const labels: Record<string, string> = { email: "Email", sms: "SMS", whatsapp: "WhatsApp" };
    const parts: string[] = [];
    let anyOk = false;
    for (const key of ["email", "sms", "whatsapp"]) {
      const item = res.results?.[key];
      if (!item) continue;
      if (item.ok) anyOk = true;
      parts.push(`${labels[key]}: ${item.detail}`);
    }
    setTestMsg({ ok: anyOk, text: parts.join(" · ") || "No channel answered." });
    void refreshConfig(false);
  }

  async function refreshConfig(showMsg: boolean) {
    const next = await loadPaystackConfig(true);
    setPayConfig(next);
    if (showMsg) {
      setPayMsg(
        next.ready
          ? next.liveMode
            ? "The server is ready for live Paystack payments."
            : "The server is ready with test Paystack keys. Use live keys for real sales."
          : next.serverReachable
            ? "The server answered, but the server keys are not complete. Add PAYSTACK_PUBLIC_KEY, PAYSTACK_SECRET_KEY and LICENSE_SIGNING_PRIVATE_KEY in Sites → Secrets."
            : import.meta.env.DEV
              ? "This local development page has no license server. Set VITE_LICENSE_API_URL in .env.local to the live website address and reload. The live website and desktop app already reach it."
              : "Cannot reach the license server. Check your internet connection and the live server address.",
      );
    }
  }

  async function fetchSales(page = 1) {
    if (salesBusy) return;
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      setSalesMsg({
        ok: false,
        text: "Enter the developer admin key in the vault below, save it, then load sales. It must match DEVELOPER_ADMIN_KEY on the server.",
      });
      return;
    }
    setSalesBusy(true);
    setSalesMsg(null);
    const res = await loadPaystackSales(adminKey, page);
    setSalesBusy(false);
    if (!res.ok || !res.sales) {
      setSalesMsg({ ok: false, text: res.error || "Could not load Paystack sales." });
      return;
    }
    setSales(res.sales);
    setSalesPage(res.page ?? page);
    setSalesTotal(typeof res.total === "number" ? res.total : null);
    setSalesHasMore(Boolean(res.hasMore));
    setSalesLoaded(true);
  }

  async function generate() {
    if (genBusy) return;
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      setGenMsg({
        ok: false,
        text: "Enter the developer admin key in the vault below, save it, then make a key. The server signs hardened SCC2 keys.",
      });
      return;
    }
    if (!scopeId.trim()) {
      setGenMsg({ ok: false, text: "Enter the exact name for the key." });
      return;
    }
    setGenBusy(true);
    const res = await issueLicenseKey(adminKey, {
      planId,
      scopeId: scopeId.trim(),
      buyerName: buyerName.trim(),
      buyerContact: buyerContact.trim(),
    });
    setGenBusy(false);
    if (!res.ok || !res.key) {
      setGenMsg({ ok: false, text: res.error || "Could not make the key." });
      return;
    }
    const expiresAt = res.expiresAt || "";
    const row: IssuedKey = {
      id: `lk${Date.now().toString(36)}`,
      key: res.key,
      planId,
      scopeId: res.scopeId || scopeId.trim(),
      buyerName: buyerName.trim(),
      buyerContact: buyerContact.trim(),
      issuedAt: new Date().toISOString().slice(0, 10),
      expiresAt,
      revoked: false,
    };
    const next = [row, ...issued];
    setIssued(next);
    saveIssued(next);
    setLastKey(res.key);
    setGenMsg({
      ok: true,
      text: `New ${res.plan || plan.name} key signed for ${row.scopeId}. It expires on ${expiresAt}. Send it to ${buyerContact || buyerName || "the buyer"}.`,
    });
    setScopeId("");
    setBuyerName("");
    setBuyerContact("");
  }

  function copyKey(key: string) {
    if (navigator.clipboard) void navigator.clipboard.writeText(key).catch(() => undefined);
  }

  function toggleRevoke(id: string) {
    const next = issued.map((row) => (row.id === id ? { ...row, revoked: !row.revoked } : row));
    setIssued(next);
    saveIssued(next);
    setGenMsg({ ok: true, text: "The label in this local list was updated. Offline keys that were already sent cannot be cancelled." });
  }

  async function activateHere(row: IssuedKey) {
    const res = await activateLicense(row.key, row.scopeId, { name: row.buyerName, contact: row.buyerContact }, { developer: true });
    setGenMsg({ ok: res.ok, text: res.message });
    if (res.ok) window.dispatchEvent(new Event("sunrise:license"));
  }

  function saveVaultNow() {
    saveVault(vault);
    setVaultMsg("Developer vault saved in this browser only. It is not saved in any school database.");
    if (vault.licenseApiKey.trim()) void loadAdmissions("", true);
  }

  /* ---------------- AI settings helper ---------------- */

  async function aiDevSetAll(params: Record<string, unknown>): Promise<string> {
    const text = await setAllAdmissions(Boolean(params.open));
    if (/^(Enter the developer|Press Load|Could not)/i.test(text)) throw new Error(text);
    return text;
  }

  async function aiDevLoad(): Promise<string> {
    const text = await loadAdmissions("");
    if (/^(Enter the developer|Could not)/i.test(text)) throw new Error(text);
    return text;
  }

  async function aiDevSetSchool(params: Record<string, unknown>): Promise<string> {
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) throw new Error("Enter the developer admin key in the helper card below, then press Save vault first.");
    const name = String(params.school ?? params.slug ?? "").trim().toLowerCase();
    if (!name) throw new Error("Say which school, by website address or school name.");
    const match = admSchools.find((s) => s.slug.toLowerCase() === name || s.schoolName.toLowerCase().includes(name));
    if (!match) throw new Error(`School "${name}" was not found. Load the admission records first or check the name.`);
    const levelText = String(params.level ?? "all").trim().toLowerCase();
    const level: "basic" | "shs" | "all" = levelText === "basic" || levelText === "basic school" ? "basic" : levelText === "shs" || levelText === "senior high" || levelText === "senior high school" ? "shs" : "all";
    const open = Boolean(params.open);
    setAdmBusy(true);
    setAdmMsg(null);
    const res = await setDeveloperAdmissionOpen(adminKey, match.slug, level, open);
    setAdmBusy(false);
    if (!res.ok) {
      const text = res.error || "Could not change the admission status.";
      setAdmMsg({ ok: false, text });
      throw new Error(text);
    }
    const label = level === "all" ? "Basic and SHS" : level === "shs" ? "Senior High School" : "Basic School";
    const text = `${match.schoolName}: ${label} online admission is now ${open ? "open" : "closed"}.`;
    setAdmMsg({ ok: true, text });
    await loadAdmissions(admSlug || "", true);
    return text;
  }

  const VAULT_AI_KEYS = [
    "supportName", "supportEmail", "supportPhone", "supportWhatsapp", "licenseServerUrl",
    "emailFrom", "smsSenderId", "whatsappFrom", "updateFeedUrl", "notes",
  ] as const;

  function aiDevUpdateVault(params: Record<string, unknown>): string {
    const next = { ...vault };
    const changed: string[] = [];
    for (const key of VAULT_AI_KEYS) {
      if (typeof params[key] === "string") {
        (next as unknown as Record<string, string>)[key] = String(params[key]).trim();
        changed.push(key);
      }
    }
    if (!changed.length) throw new Error("No vault field was given to change.");
    setVault(next);
    saveVault(next);
    const text = `Developer vault saved in this browser: ${changed.join(", ")}.`;
    setVaultMsg(text);
    if (next.licenseApiKey.trim()) void loadAdmissions("", true);
    return text;
  }

  async function aiDevIssueLicense(params: Record<string, unknown>): Promise<string> {
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) throw new Error("Enter the developer admin key in the helper card below, then press Save vault first.");
    const scope = String(params.scopeId ?? params.scope ?? "").trim();
    if (!scope) throw new Error("Say the exact name the key is for.");
    const planText = String(params.planId ?? params.plan ?? "school").trim().toLowerCase();
    const chosen = LICENSE_PLANS.find((p) => p.id === planText || p.name.toLowerCase() === planText) ?? LICENSE_PLANS[0];
    const buyerName = String(params.buyerName ?? "").trim();
    const buyerContact = String(params.buyerContact ?? params.contact ?? "").trim();
    setGenBusy(true);
    const res = await issueLicenseKey(adminKey, { planId: chosen.id, scopeId: scope, buyerName, buyerContact });
    setGenBusy(false);
    if (!res.ok || !res.key) throw new Error(res.error || "Could not make the key.");
    const expiresAt = res.expiresAt || "";
    const row: IssuedKey = {
      id: `lk${Date.now().toString(36)}`,
      key: res.key,
      planId: chosen.id,
      scopeId: res.scopeId || scope,
      buyerName,
      buyerContact,
      issuedAt: new Date().toISOString().slice(0, 10),
      expiresAt,
      revoked: false,
    };
    const nextList = [row, ...issued];
    setIssued(nextList);
    saveIssued(nextList);
    setLastKey(res.key);
    const text = `New ${res.plan || chosen.name} key signed for ${row.scopeId}. It expires on ${expiresAt}.`;
    setGenMsg({ ok: true, text });
    return text;
  }

  function localDeveloper(text: string): string | Promise<string> | null {
    const t = text.trim();
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^(open|close)\s+(?:online\s+)?admission(?:s)?\s+(?:for\s+)?all\s+schools?$/i))) {
      return aiDevSetAll({ open: m[1].toLowerCase() === "open" });
    }
    if (/^(?:load|refresh)\s+admission(?:\s+records|\s+schools)?$/i.test(t)) return aiDevLoad();
    if ((m = t.match(/^(open|close)\s+(basic|shs|senior\s+high(?:\s+school)?)\s+admission\s+(?:for|at)\s+(.+)$/i))) {
      return aiDevSetSchool({ school: m[3], level: m[2], open: m[1].toLowerCase() === "open" });
    }
    if ((m = t.match(/^(open|close)\s+admission\s+(?:for|at)\s+(.+)$/i))) {
      return aiDevSetSchool({ school: m[2], level: "all", open: m[1].toLowerCase() === "open" });
    }
    return null;
  }

  function developerAiContext(): string {
    return JSON.stringify({
      schools: admSchools.map((s) => ({ slug: s.slug, schoolName: s.schoolName, basicOpen: s.basicOpen ?? s.open, shsOpen: s.shsOpen ?? s.open })),
      loadedApplications: admApps.length,
      vault: {
        supportName: vault.supportName,
        supportEmail: vault.supportEmail,
        supportPhone: vault.supportPhone,
        supportWhatsapp: vault.supportWhatsapp,
        licenseServerUrl: vault.licenseServerUrl,
        emailFrom: vault.emailFrom,
        smsSenderId: vault.smsSenderId,
        whatsappFrom: vault.whatsappFrom,
        updateFeedUrl: vault.updateFeedUrl,
        notes: vault.notes,
        hasDeveloperAdminKey: Boolean(vault.licenseApiKey.trim()),
      },
      licensePlans: LICENSE_PLANS.map((p) => ({ id: p.id, name: p.name, days: p.days, priceGhs: p.priceGhs })),
    });
  }

  const developerAiActions = [
    { id: "set_all_admissions", description: "Open or close online admission for every school", params: '{"open":boolean}', run: aiDevSetAll },
    { id: "set_school_admission", description: "Open or close online admission for one school and level", params: '{"school":string,"level"?:"basic"|"shs"|"all","open":boolean}', run: aiDevSetSchool },
    { id: "load_admissions", description: "Load the admission schools and applications from the server", run: aiDevLoad },
    { id: "update_vault", description: "Change non-secret developer vault fields and save the vault in this browser", params: '{"supportName"?:string,"supportEmail"?:string,"supportPhone"?:string,"supportWhatsapp"?:string,"licenseServerUrl"?:string,"emailFrom"?:string,"smsSenderId"?:string,"whatsappFrom"?:string,"updateFeedUrl"?:string,"notes"?:string}', run: aiDevUpdateVault },
    { id: "issue_license", description: "Make a signed offline license key for a buyer", params: '{"planId":"school"|"district"|"region"|string,"scopeId":string,"buyerName"?:string,"buyerContact"?:string}', run: aiDevIssueLicense },
  ];

  async function registerDev() {
    if (authBusy) return;
    const email = devEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthMsg({ ok: false, text: "Enter a valid developer email address." });
      return;
    }
    if (devPassword.length < 8) {
      setAuthMsg({ ok: false, text: "The developer password must have at least 8 characters." });
      return;
    }
    if (devPassword !== devPassword2) {
      setAuthMsg({ ok: false, text: "The two passwords are not the same." });
      return;
    }
    const adminKey = adminKeyInput.trim() || vault.licenseApiKey.trim();
    if (adminKeyRequired && !adminKey) {
      setAuthMsg({ ok: false, text: "Registration is protected. Enter the developer admin key to register." });
      return;
    }
    setAuthBusy(true);
    setAuthMsg(null);
    const res = await developerRegister(email, devPassword, adminKey);
    if (!res.ok) {
      setAuthBusy(false);
      if (/already registered/i.test(res.error || "")) {
        setAuthMode("login");
        setDevPassword("");
        setDevPassword2("");
      }
      setAuthMsg({ ok: false, text: res.error || "Could not register the developer account." });
      return;
    }
    const login = await developerLogin(email, devPassword);
    setAuthBusy(false);
    if (!login.ok) {
      setAuthMode("login");
      setDevPassword("");
      setDevPassword2("");
      setAuthMsg({ ok: false, text: login.error || "Account registered. Sign in to continue." });
      return;
    }
    setSignedEmail(login.email || email);
    setDevPassword("");
    setDevPassword2("");
    setAuthMsg(null);
    setAuthMode("ok");
  }

  async function loginDev() {
    if (authBusy) return;
    const email = devEmail.trim();
    if (!email || !devPassword) {
      setAuthMsg({ ok: false, text: "Enter the developer email and password." });
      return;
    }
    setAuthBusy(true);
    setAuthMsg(null);
    const res = await developerLogin(email, devPassword);
    setAuthBusy(false);
    if (!res.ok) {
      setAuthMsg({ ok: false, text: res.error || "Access denied. The email or password is not correct." });
      return;
    }
    setSignedEmail(res.email || email);
    setDevPassword("");
    setAuthMsg(null);
    setAuthMode("ok");
  }

  function lockConsole() {
    setSignedEmail("");
    setDevPassword("");
    setAuthMsg(null);
    setAuthMode("login");
  }

  if (authMode !== "ok") {
    return (
      <>
        <PageHead
          title="Developer Console"
          subtitle="Developer access only. Register the developer account first, then sign in with the same email and password."
        />
        <div className="grid grid-2">
          <div style={{ maxWidth: 560 }}>
            <Card>
              <CardHead
                title={authMode === "register" ? "Register the developer account" : "Developer sign in"}
                action={<Badge tone="navy">Developer only</Badge>}
              />
              <div className="card-body">
                {authMode === "checking" ? (
                  <div className="empty">Checking the developer account…</div>
                ) : (
                  <>
                    <p className="muted" style={{ marginTop: 0 }}>
                      {authMode === "register"
                        ? "No developer account is registered yet. Enter the developer email and a password. The system keeps the email and a protected password hash. Later sign-ins, this console and the developer desktop install must match exactly."
                        : "Enter the developer email and password saved in the system. Wrong details give access denied."}
                    </p>
                    {authMsg ? <div className={`alert ${authMsg.ok ? "alert-info" : "alert-error"}`}>{authMsg.text}</div> : null}
                    <div className="field">
                      <label htmlFor="dev-auth-email">Developer email</label>
                      <input
                        id="dev-auth-email"
                        type="email"
                        value={devEmail}
                        onChange={(e) => setDevEmail(e.target.value)}
                        autoComplete="username"
                        placeholder="developer@example.com"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="dev-auth-pass">Password</label>
                      <input
                        id="dev-auth-pass"
                        type="password"
                        value={devPassword}
                        onChange={(e) => setDevPassword(e.target.value)}
                        autoComplete={authMode === "register" ? "new-password" : "current-password"}
                        placeholder={authMode === "register" ? "At least 8 characters" : "Enter the developer password"}
                      />
                    </div>
                    {authMode === "register" ? (
                      <div className="field">
                        <label htmlFor="dev-auth-pass2">Repeat password</label>
                        <input
                          id="dev-auth-pass2"
                          type="password"
                          value={devPassword2}
                          onChange={(e) => setDevPassword2(e.target.value)}
                          autoComplete="new-password"
                        />
                      </div>
                    ) : null}
                    {authMode === "register" && adminKeyRequired ? (
                      <div className="field">
                        <label htmlFor="dev-auth-adminkey">Developer admin key</label>
                        <input
                          id="dev-auth-adminkey"
                          type="password"
                          value={adminKeyInput}
                          onChange={(e) => setAdminKeyInput(e.target.value)}
                          autoComplete="off"
                          placeholder="Same value as DEVELOPER_ADMIN_KEY on the server"
                        />
                        <span className="hint">Registration is protected. Only a person who knows the developer admin key can register the account.</span>
                      </div>
                    ) : null}
                    <div className="actions">
                      <button
                        className="btn btn-primary"
                        type="button"
                        disabled={authBusy}
                        onClick={() => void (authMode === "register" ? registerDev() : loginDev())}
                      >
                        {authBusy ? "Checking…" : authMode === "register" ? "Register developer account" : "Sign in to Developer Console"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </Card>
          </div>
        </div>
      </>
    );
  }

  const statusText = "Developer · full access";
  const payBadgeTone = payConfig?.ready ? "green" : payConfig ? "amber" : "neutral";
  const payBadgeText = !payConfig ? "Checking…" : payConfig.ready ? (payConfig.liveMode ? "Live · ready" : payConfig.testMode ? "Test mode · ready" : "Ready") : "Not ready";
  const pageRevenue = sales.filter((sale) => sale.currency === "GHS").reduce((sum, sale) => sum + sale.amount, 0);

  return (
    <>
      <PageHead
        title="Developer Console"
        subtitle="Admin console for SkulFlow by shacomputec only. No school admin, head teacher or teacher can open this page."
        actions={<>
          <button className="btn" onClick={lockConsole}>Lock console</button>
          <button className="btn" onClick={() => setUploadOpen(true)}>Upload PDF or Word</button>
          <button className="btn btn-primary" onClick={() => navigate("/question-bank")}>Upload past questions</button>
        </>}
      />

      <div className="alert alert-info">
        <strong>This computer:</strong> {statusText}. Device ID: {getDeviceId()}. Developer account: {signedEmail}.
      </div>

      <SettingsAI
        area="Developer Console"
        intro="Ask in plain words to open or close admission for schools, load admission records, update developer contact details or make a license key."
        getContext={developerAiContext}
        actions={developerAiActions}
        suggestions={[
          "Load admission records",
          "Open admission for all schools",
          "Close SHS admission for shacomputec-basic-school",
          "Set developer support email to support@shacomputec.com",
        ]}
        local={localDeveloper}
      />

      <div className="grid grid-2">
        <Card>
          <CardHead
            title="System update"
            action={<Badge tone={desktop ? "navy" : hereBuild ? "gold" : "neutral"}>{desktop ? "Desktop app" : hereBuild ? "Website" : "Local dev"}</Badge>}
          />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              Only the developer sees this card. Check whether this copy is the newest version of the system on the
              live website.
            </p>
            <div className="plan-list">
              <div className="plan-row">
                <div>
                  <strong>This copy</strong>
                  <div className="muted" style={{ fontSize: 12 }}>{hereBuild ? hereBuild.split("/").pop() : "Development preview (bun run dev)"}</div>
                </div>
                <Badge tone="green">Running</Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>Live website</strong>
                  <div className="muted" style={{ fontSize: 12 }}>{checkOrigin}</div>
                </div>
                <Badge tone={newBuild ? "amber" : "navy"}>{newBuild ? "New version ready" : "Not checked"}</Badge>
              </div>
            </div>
            {updateMsg ? <div className={`alert ${updateMsg.ok ? "alert-info" : "alert-error"}`}>{updateMsg.text}</div> : null}
            <div className="actions">
              <button className="btn btn-primary" onClick={() => void checkUpdate()} disabled={updateBusy}>
                {updateBusy ? "Checking…" : "Check for updates"}
              </button>
              {newBuild && !desktop ? (
                <button className="btn" onClick={() => void applyUpdate()}>
                  Update now
                </button>
              ) : null}
              {newBuild && desktop ? (
                <button className="btn" onClick={() => window.open(siteOrigin, "_blank", "noopener")}>
                  Open website
                </button>
              ) : null}
            </div>
          </div>
        </Card>

        <Card>
          <CardHead
            title="Paystack · live license sales"
            action={<Badge tone={payBadgeTone}>{payBadgeText}</Badge>}
          />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              Buyers pay on the <strong>Buy a license</strong> page. The server checks the payment with Paystack, locks
              it to one plan and one exact name, then makes one key. Keys come from the hosting environment only. They
              are never stored in this app or in this browser.
            </p>
            {payMsg ? <div className="alert alert-info">{payMsg}</div> : null}
            <div className="actions">
              <button className="btn" onClick={() => void refreshConfig(true)}>Check server status</button>
              <button className="btn" onClick={() => navigate("/buy")}>Open Buy License page</button>
            </div>
            <h4 className="form-section-title">Delivery readiness</h4>
            <div className="plan-list">
              <div className="plan-row">
                <div>
                  <strong>Email (Resend)</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {payConfig?.delivery?.emailFrom || "Sends the license key by email."}{" "}
                    <a href={DEVELOPER_INFO.resendDomainsUrl} target="_blank" rel="noreferrer">
                      Set up a Resend domain
                    </a>
                  </div>
                </div>
                <Badge tone={payConfig?.delivery?.email ? "green" : "amber"}>
                  {payConfig ? (payConfig.delivery?.email ? "Ready" : "Not set") : "…"}
                </Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>WhatsApp (Twilio)</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {!payConfig?.delivery?.whatsapp
                      ? "WhatsApp sender is not set."
                      : payConfig.delivery.whatsappSender === "sandbox"
                        ? "Twilio sandbox sender. Recipients must join the sandbox first."
                        : `Sends from ${DEVELOPER_INFO.phone}.`}{" "}
                    <a href={DEVELOPER_INFO.whatsappChannel} target="_blank" rel="noreferrer">
                      Join the WhatsApp channel
                    </a>
                  </div>
                </div>
                <Badge tone={payConfig?.delivery?.whatsapp ? (payConfig.delivery.whatsappSender === "sandbox" ? "amber" : "green") : "amber"}>
                  {payConfig
                    ? payConfig.delivery?.whatsapp
                      ? payConfig.delivery.whatsappSender === "sandbox"
                        ? "Sandbox"
                        : "Ready"
                      : "Not set"
                    : "…"}
                </Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>SMS (BulkSMSGH)</strong>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {payConfig?.delivery?.sms
                      ? `Sender: ${payConfig.delivery.smsSender || "Shacomputec"}`
                      : "SMS key is not set. The key still goes by email or WhatsApp."}{" "}
                    <a href={DEVELOPER_INFO.bulkSmsUrl} target="_blank" rel="noreferrer">
                      Create a BulkSMSGH account or log in
                    </a>
                  </div>
                </div>
                <Badge tone={payConfig?.delivery?.sms ? "green" : "amber"}>
                  {payConfig ? (payConfig.delivery?.sms ? "Ready" : "Not set") : "…"}
                </Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>MTN MoMo key</strong>
                  <div className="muted" style={{ fontSize: 12 }}>Saved for Mobile Money. Card and Mobile Money payments run through Paystack.</div>
                </div>
                <Badge tone={payConfig?.delivery?.mtnKey ? "green" : "amber"}>
                  {payConfig ? (payConfig.delivery?.mtnKey ? "Saved" : "Not set") : "…"}
                </Badge>
              </div>
            </div>
            <h4 className="form-section-title">Delivery test</h4>
            <div className="form-row">
              <Field label="Test email">
                <input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="you@example.com" />
              </Field>
              <Field label="Test phone (SMS and WhatsApp)">
                <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="+233530941750" />
              </Field>
            </div>
            {testMsg ? <div className={`alert ${testMsg.ok ? "alert-info" : "alert-error"}`}>{testMsg.text}</div> : null}
            <div className="actions">
              <button className="btn btn-primary" type="button" onClick={() => void runDeliveryTest()} disabled={testBusy}>
                {testBusy ? "Sending test…" : "Send delivery test"}
              </button>
            </div>
            <p className="muted">
              To check or change the Paystack keys, use the server status list and text boxes in the Developer API vault card below.
            </p>
            {payConfig && !payConfig.ready ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                Setup: in Sites → Secrets, add <code>PAYSTACK_PUBLIC_KEY</code>, <code>PAYSTACK_SECRET_KEY</code>,{" "}
                <code>DEVELOPER_ADMIN_KEY</code> and <code>LICENSE_SIGNING_PRIVATE_KEY</code>. Rotate any key that was ever
                shared in chat before you take real payments.
              </p>
            ) : payConfig?.ready ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                Paystack is ready. These keys are set on the server and used only for license sales in this Developer Console
                and on the Buy License page. Each school still uses its own Paystack keys for school fees.
              </p>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHead
            title="Paystack sales"
            action={
              <button className="btn btn-sm" onClick={() => void fetchSales(1)} disabled={salesBusy}>
                {salesBusy ? "Loading…" : salesLoaded ? "Refresh sales" : "Load sales"}
              </button>
            }
          />
          <div className="card-body" style={{ paddingBottom: salesLoaded ? 0 : undefined }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Successful Paystack payments, read from your Paystack account by the server. Enter the same value as{" "}
              <code>DEVELOPER_ADMIN_KEY</code> in the "Developer admin key" field below, then press Load sales.
            </p>
            {salesMsg ? <div className={`alert ${salesMsg.ok ? "alert-info" : "alert-error"}`}>{salesMsg.text}</div> : null}
            {salesLoaded ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                Showing {sales.length} payment{sales.length === 1 ? "" : "s"} on page {salesPage}
                {salesTotal !== null ? ` · ${salesTotal} in total` : ""}. Total on this page:{" "}
                <strong>GH₵ {pageRevenue.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>.
              </p>
            ) : null}
          </div>
          {salesLoaded ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Buyer</th>
                    <th>Plan</th>
                    <th>Exact name</th>
                    <th>Amount</th>
                    <th>Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="muted">No successful Paystack payments yet.</td>
                    </tr>
                  ) : (
                    sales.map((sale) => (
                      <tr key={sale.reference}>
                        <td style={{ whiteSpace: "nowrap" }}>{when(sale.paidAt)}</td>
                        <td>
                          {sale.buyerName || "—"}
                          {sale.email ? <div className="muted">{sale.email}</div> : null}
                        </td>
                        <td>{sale.planName || sale.planId || "—"}</td>
                        <td>{sale.scopeId || "—"}</td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {sale.currency === "GHS" ? "GH₵" : sale.currency}{" "}
                          {sale.amount.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td><code className="key-inline">{sale.reference}</code></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : null}
          {salesLoaded && (salesPage > 1 || salesHasMore) ? (
            <div className="card-body" style={{ paddingTop: 10 }}>
              <div className="actions" style={{ marginTop: 0 }}>
                <button className="btn btn-sm" disabled={salesBusy || salesPage <= 1} onClick={() => void fetchSales(salesPage - 1)}>
                  Previous page
                </button>
                <button className="btn btn-sm" disabled={salesBusy || !salesHasMore} onClick={() => void fetchSales(salesPage + 1)}>
                  Next page
                </button>
              </div>
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHead title="License key generator" action={<Badge tone="gold">{plan.name} · GH₵ {plan.priceGhs}</Badge>} />
          <div className="card-body">
            {genMsg ? <div className={`alert ${genMsg.ok ? "alert-info" : "alert-error"}`}>{genMsg.text}</div> : null}
            {lastKey ? (
              <div className="field">
                <label>Last key made</label>
                <div className="key-box">
                  <code>{lastKey}</code>
                  <button className="btn btn-sm" onClick={() => copyKey(lastKey)}>Copy</button>
                </div>
              </div>
            ) : null}
            <Field label="License plan" hint={`${plan.note} Valid ${plan.days} days. Price GH₵ ${plan.priceGhs}.`}>
              <select value={planId} onChange={(e) => setPlanId(e.target.value as LicenseScope)}>
                {LICENSE_PLANS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — GH₵ {p.priceGhs} — {p.days} days
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Key is for (one exact scope)" hint={`${plan.scopeHint}. One key works only for this exact name.`}>
              <input value={scopeId} onChange={(e) => setScopeId(e.target.value)} placeholder={plan.scopeHint} />
            </Field>
            <div className="form-row">
              <Field label="Buyer name">
                <input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} placeholder="Full name or school" />
              </Field>
              <Field label="Buyer phone or email">
                <input value={buyerContact} onChange={(e) => setBuyerContact(e.target.value)} placeholder="+233..." />
              </Field>
            </div>
            <div className="actions">
              <button className="btn btn-primary" onClick={() => void generate()} disabled={genBusy}>
                {genBusy ? "Signing key…" : "Generate license key"}
              </button>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              Use this for a sale you took by cash, Mobile Money or bank transfer. The key is signed on the server and
              works offline in the app. It checks the plan, the expiry date and the exact scope name. Old SCC1 keys no
              longer work. Online Paystack sales are checked by the server: keys are made after payment and listed under
              Paystack sales. This local list keeps only keys you make here.
            </p>
          </div>
        </Card>

        <Card>
          <CardHead title="Developer API vault" action={<Badge tone="navy">Developer only</Badge>} />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              These values are for your own sales, messages and payments only. They stay in this browser on your
              computer. They are never saved in a school database and never included in exports. Schools must enter
              their own keys in SMS Center & API Settings.
            </p>
            {vaultMsg ? <div className="alert alert-info">{vaultMsg}</div> : null}
            <h4 className="form-section-title">Contact for buyers</h4>
            <div className="form-row">
              <Field label="Business name"><input value={vault.supportName} onChange={(e) => setVault({ ...vault, supportName: e.target.value })} /></Field>
              <Field label="Email"><input value={vault.supportEmail} onChange={(e) => setVault({ ...vault, supportEmail: e.target.value })} /></Field>
            </div>
            <div className="form-row">
              <Field label="Phone"><input value={vault.supportPhone} onChange={(e) => setVault({ ...vault, supportPhone: e.target.value })} /></Field>
              <Field label="WhatsApp"><input value={vault.supportWhatsapp} onChange={(e) => setVault({ ...vault, supportWhatsapp: e.target.value })} /></Field>
            </div>

            <h4 className="form-section-title">License server (developer console sales)</h4>
            <div className="form-row">
              <Field label="License server URL"><input value={vault.licenseServerUrl} onChange={(e) => setVault({ ...vault, licenseServerUrl: e.target.value })} placeholder="https://your-site.vercel.app" /></Field>
              <Field label="Developer admin key" hint="Must match DEVELOPER_ADMIN_KEY on the server. It unlocks the Paystack sales list only."><input type="password" value={vault.licenseApiKey} onChange={(e) => setVault({ ...vault, licenseApiKey: e.target.value })} /></Field>
            </div>
            <h4 className="form-section-title">Paystack keys for license sales (developer only)</h4>
            {payConfig && !payConfig.ready && payConfig.error ? (
              <div className="alert alert-error">
                {!payConfig.serverReachable && import.meta.env.DEV
                  ? "This local development page has no license server. Set VITE_LICENSE_API_URL in .env.local to the live website address and reload."
                  : payConfig.error}
              </div>
            ) : null}
            <div className="plan-list">
              <div className="plan-row">
                <div>
                  <strong>Public key</strong>
                  <div className="muted" style={{ fontSize: 12 }}>PAYSTACK_PUBLIC_KEY — opens the Paystack window.{payConfig?.publicKeySource === "console" ? " Saved in this console." : ""}</div>
                </div>
                <Badge tone={payConfig?.publicKeyConfigured ? "green" : "amber"}>{payConfig ? (payConfig.publicKeyConfigured ? "Set" : "Missing") : "…"}</Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>Secret key</strong>
                  <div className="muted" style={{ fontSize: 12 }}>PAYSTACK_SECRET_KEY — checks each payment on the server.{payConfig?.secretKeySource === "console" ? " Saved in this console." : ""}</div>
                </div>
                <Badge tone={payConfig?.secretConfigured ? "green" : "amber"}>{payConfig ? (payConfig.secretConfigured ? "Set" : "Missing") : "…"}</Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>Developer admin key</strong>
                  <div className="muted" style={{ fontSize: 12 }}>DEVELOPER_ADMIN_KEY — unlocks the sales list below.</div>
                </div>
                <Badge tone={payConfig?.adminConfigured ? "green" : "amber"}>{payConfig ? (payConfig.adminConfigured ? "Set" : "Missing") : "…"}</Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>License signing key</strong>
                  <div className="muted" style={{ fontSize: 12 }}>LICENSE_SIGNING_PRIVATE_KEY — signs SCC2 keys. It stays on the server.</div>
                </div>
                <Badge tone={payConfig?.signingConfigured ? "green" : "amber"}>{payConfig ? (payConfig.signingConfigured ? "Set" : "Missing") : "…"}</Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>License server</strong>
                  <div className="muted" style={{ fontSize: 12 }}>api/paystack-config, api/paystack-verify, api/paystack-sales and api/license-issue</div>
                </div>
                <Badge tone={payConfig?.serverReachable ? "green" : "red"}>{payConfig ? (payConfig.serverReachable ? "Reachable" : "Not reachable") : "…"}</Badge>
              </div>
              <div className="plan-row">
                <div>
                  <strong>Mode</strong>
                  <div className="muted" style={{ fontSize: 12 }}>Use test keys for a test payment and live keys for real money.</div>
                </div>
                <Badge tone={payConfig?.liveMode ? "green" : "navy"}>{payConfig ? (payConfig.liveMode ? "Live" : payConfig.testMode ? "Test" : "Not set") : "…"}</Badge>
              </div>
            </div>
            <div className="form-row">
              <Field label="Paystack public key" hint="Starts with pk_live_ or pk_test_. Leave empty to keep the current key.">
                <input
                  value={pubInput}
                  onChange={(e) => { setPubInput(e.target.value); setKeysMsg(null); }}
                  placeholder={payConfig?.publicKey ? `${payConfig.publicKey.slice(0, 14)}… saved` : "pk_live_..."}
                  autoComplete="off"
                />
              </Field>
              <Field label="Paystack secret key" hint="Starts with sk_live_ or sk_test_. It stays on the server and is never shown again. Leave empty to keep the current key.">
                <input
                  type="password"
                  value={secInput}
                  onChange={(e) => { setSecInput(e.target.value); setKeysMsg(null); }}
                  placeholder={payConfig?.secretConfigured ? "Saved — type a new key to replace it" : "sk_live_..."}
                  autoComplete="new-password"
                />
              </Field>
            </div>
            {keysMsg ? <div className={`alert ${keysMsg.ok ? "alert-info" : "alert-error"}`}>{keysMsg.text}</div> : null}
            <div className="actions">
              <button className="btn btn-primary" onClick={() => void saveKeys(false)} disabled={keysBusy}>
                {keysBusy ? "Saving…" : "Save Paystack keys"}
              </button>
              {payConfig && (payConfig.publicKeySource === "console" || payConfig.secretKeySource === "console") ? (
                <button className="btn" onClick={() => void saveKeys(true)} disabled={keysBusy}>
                  Use server keys instead
                </button>
              ) : null}
            </div>
            <p className="muted">
              Enter the Paystack account keys you want to use for license sales. First enter the developer admin key above and
              press Save vault. Then save these keys. They are saved on the server only and used for the Buy License page and
              this console. They are never used for school fees.
            </p>

            <h4 className="form-section-title">Email (Resend)</h4>
            <div className="form-row">
              <Field label="API key"><input type="password" value={vault.emailApiKey} onChange={(e) => setVault({ ...vault, emailApiKey: e.target.value })} placeholder="re_..." /></Field>
              <Field label="From address"><input value={vault.emailFrom} onChange={(e) => setVault({ ...vault, emailFrom: e.target.value })} placeholder="Shacomputec <sales@yourdomain>" /></Field>
            </div>

            <h4 className="form-section-title">SMS (BulkSMSGH)</h4>
            <div className="form-row">
              <Field label="Endpoint"><input value={vault.smsEndpoint} onChange={(e) => setVault({ ...vault, smsEndpoint: e.target.value })} placeholder="https://clientlogin.bulksmsgh.com/smsapi" /></Field>
              <Field label="Sender ID"><input value={vault.smsSenderId} onChange={(e) => setVault({ ...vault, smsSenderId: e.target.value })} placeholder="Shacomputec" /></Field>
            </div>
            <Field label="API key"><input type="password" value={vault.smsApiKey} onChange={(e) => setVault({ ...vault, smsApiKey: e.target.value })} /></Field>

            <h4 className="form-section-title">WhatsApp (Twilio)</h4>
            <div className="form-row">
              <Field label="Account SID"><input value={vault.whatsappAccountSid} onChange={(e) => setVault({ ...vault, whatsappAccountSid: e.target.value })} placeholder="AC..." /></Field>
              <Field label="Auth token"><input type="password" value={vault.whatsappAuthToken} onChange={(e) => setVault({ ...vault, whatsappAuthToken: e.target.value })} /></Field>
            </div>
            <div className="form-row">
              <Field label="WhatsApp from"><input value={vault.whatsappFrom} onChange={(e) => setVault({ ...vault, whatsappFrom: e.target.value })} placeholder="whatsapp:+233..." /></Field>
              <Field label="Update feed URL" hint="Address of the app version or update file for desktop updates."><input value={vault.updateFeedUrl} onChange={(e) => setVault({ ...vault, updateFeedUrl: e.target.value })} placeholder="https://your-site.vercel.app/updates.json" /></Field>
            </div>
            <Field label="Private notes"><textarea rows={2} value={vault.notes} onChange={(e) => setVault({ ...vault, notes: e.target.value })} /></Field>
            <div className="actions">
              <button className="btn btn-primary" onClick={saveVaultNow}>Save vault</button>
              <button className="btn" onClick={() => { setVault(emptyVault()); saveVault(emptyVault()); setVaultMsg("The vault was cleared from this browser."); }}>Clear vault</button>
            </div>
          </div>
        </Card>

        <div className="col-span-2">
          <Card>
            <CardHead
              title="Admission records · all schools"
              action={
                <Badge tone={admLoaded ? "green" : "neutral"}>{admLoaded ? `${admApps.length} applications` : "Not loaded"}</Badge>
              }
            />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Every admission application saved in the management system, from the school websites. Use the developer admin key in
                the vault below. Export to Excel or CSV, or open a school to see its portal. The open and close admission buttons
                appear for each school once the key is saved.
              </p>
              {admMsg ? <div className={`alert ${admMsg.ok ? "alert-info" : "alert-error"}`}>{admMsg.text}</div> : null}
              <div className="actions">
                <button className="btn btn-primary" onClick={() => void loadAdmissions("")} disabled={admBusy}>
                  {admBusy ? "Loading…" : admLoaded ? "Refresh all schools" : "Load admission records"}
                </button>
                <button className="btn" onClick={downloadExcel} disabled={!admApps.length}>
                  Export Excel (.xlsx)
                </button>
                <button className="btn" onClick={downloadAdmCsv} disabled={!admApps.length}>
                  Export CSV
                </button>
                <button className="btn btn-gold" onClick={() => void setAllAdmissions(true)} disabled={admBusy || !admSchools.length}>
                  Open admission for all schools
                </button>
                <button className="btn" onClick={() => void setAllAdmissions(false)} disabled={admBusy || !admSchools.length}>
                  Close admission for all schools
                </button>
                <a className="btn" href={`/admissions/${admSlug || admSchools[0]?.slug || "school"}`} target="_blank" rel="noreferrer">
                  Open admission portal
                </a>
              </div>
              {admSchools.length ? (
                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>School website</th>
                        <th>Applications</th>
                        <th>Online admission</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {admSchools.map((school) => (
                        <tr key={school.slug}>
                          <td>
                            <strong>{school.schoolName}</strong>
                            <div className="muted">/admissions/{school.slug}</div>
                          </td>
                          <td>{admApps.filter((app) => app.slug === school.slug).length}</td>
                          <td>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                              <Badge tone={(school.basicOpen ?? school.open) ? "green" : "navy"}>Basic {(school.basicOpen ?? school.open) ? "Open" : "Closed"}</Badge>
                              <button className="btn btn-sm" disabled={admBusy} onClick={() => void toggleAdmission(school, "basic", !(school.basicOpen ?? school.open))}>
                                {(school.basicOpen ?? school.open) ? "Close basic" : "Open basic"}
                              </button>
                              <Badge tone={(school.shsOpen ?? school.open) ? "green" : "navy"}>SHS {(school.shsOpen ?? school.open) ? "Open" : "Closed"}</Badge>
                              <button className="btn btn-sm" disabled={admBusy} onClick={() => void toggleAdmission(school, "shs", !(school.shsOpen ?? school.open))}>
                                {(school.shsOpen ?? school.open) ? "Close SHS" : "Open SHS"}
                              </button>
                            </div>
                          </td>
                          <td className="num">
                            <button className="btn btn-sm" disabled={admBusy} onClick={() => void loadAdmissions(school.slug)}>
                              Open records
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
            {admLoaded && admApps.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Applicant</th>
                      <th>Level / class</th>
                      <th>School</th>
                      <th>Method</th>
                      <th>Status</th>
                      <th>Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {admApps.slice(0, 200).map((app) => (
                      <tr key={`${app.slug}-${app.reference}`}>
                        <td><code>{app.reference}</code></td>
                        <td>
                          <strong>{app.name}</strong>
                          <div className="muted">{app.phone}</div>
                        </td>
                        <td>
                          {ADMISSION_LEVEL_NAMES[app.level]} · {app.className}
                        </td>
                        <td>{app.slug}</td>
                        <td>{app.method === "online" ? "Online" : "Manual"}</td>
                        <td><Badge tone={app.status === "Approved" ? "green" : app.status === "Rejected" ? "red" : "amber"}>{app.status}</Badge></td>
                        <td>{when(app.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </Card>
        </div>

        <div className="col-span-2">
          <Card>
            <CardHead title="Aptitude and scheme samples · developer upload" action={<Badge tone="navy">Developer only</Badge>} />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Upload a past aptitude paper or a sample scheme of work as PDF, Word .docx or text. Numbered aptitude questions go into the custom aptitude bank. Samples are saved in this browser for the Learning pages.
              </p>
              {sampleMsg ? <div className={`alert ${sampleMsg.ok ? "alert-info" : "alert-error"}`}>{sampleMsg.text}</div> : null}
              <div className="form-row">
                <Field label="Aptitude sample file" hint="PDF, Word .docx or .txt. Questions like 1. ... A. ... B. ... Answer: A are read.">
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf"
                    disabled={sampleBusy}
                    onChange={(e) => { void uploadSample("aptitude", e.target.files?.[0]); e.target.value = ""; }}
                  />
                </Field>
                <Field label="Aptitude category">
                  <select value={sampleCategory} onChange={(e) => setSampleCategory(e.target.value as AptitudeCategory)} disabled={sampleBusy}>
                    {APTITUDE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Scheme of work sample file" hint="PDF, Word .docx or .txt. Week rows are read for the Scheme Library.">
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,application/pdf"
                  disabled={sampleBusy}
                  onChange={(e) => { void uploadSample("scheme", e.target.files?.[0]); e.target.value = ""; }}
                />
              </Field>
              <p className="muted" style={{ marginBottom: 0 }}>The upload reads the file on this device. It does not send the file to another server.</p>
            </div>
          </Card>
        </div>

        <div className="col-span-2">
          <Card>
            <CardHead title="School website editor · all content" action={<Badge tone="gold">Developer edit</Badge>} />
            <div className="card-body">
              <p className="muted" style={{ margin: 0 }}>
                Edit the live school website content here: school name, motto, logo, headlines, about text, history, mission, vision, values, leadership, admissions message, contact details, photos, news and visibility. Press Save changes, then Publish website or Update published website.
              </p>
            </div>
          </Card>
          <SchoolWebsiteAdmin embedded />
        </div>

        <div className="col-span-2">
          <Card>
            <CardHead title="Hand-made license keys" action={<Badge tone="navy">{issued.length} keys</Badge>} />
            {issued.length === 0 ? (
              <div className="card-body muted">No keys made here yet. Use the generator above for a cash or transfer sale.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Plan</th>
                      <th>Scope</th>
                      <th>Buyer</th>
                      <th>Expires</th>
                      <th>Key</th>
                      <th>Status</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {issued.map((row) => (
                      <tr key={row.id}>
                        <td>{scopeLabel(row.planId)}</td>
                        <td>{row.scopeId}</td>
                        <td>
                          {row.buyerName || "—"}
                          {row.buyerContact ? <div className="muted">{row.buyerContact}</div> : null}
                        </td>
                        <td>{row.expiresAt}</td>
                        <td><code className="key-inline">{row.key.slice(0, 18)}…</code></td>
                        <td><Badge tone={row.revoked ? "red" : "green"}>{row.revoked ? "Revoked" : "Valid"}</Badge></td>
                        <td className="num">
                          <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                            <button className="btn btn-sm" onClick={() => copyKey(row.key)}>Copy</button>
                            <button className="btn btn-sm" disabled={row.revoked} onClick={() => void activateHere(row)}>Use here</button>
                            <button className="btn btn-sm" onClick={() => toggleRevoke(row.id)}>{row.revoked ? "Restore" : "Revoke"}</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="card-body muted" style={{ paddingTop: 10 }}>
              The developer account is hidden from User Management and cannot be edited or removed by any school admin.
              Its password is stored only as a one-way hash. Only this developer account can see this console. Developer login, Paystack and license tools work on the website and in the desktop app.
            </div>
          </Card>
        </div>
      </div>

      {uploadOpen ? <QuestionUploadModal onClose={() => setUploadOpen(false)} /> : null}
    </>
  );
}
