import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";
import { PageHead, Card, CardHead, Field, Badge, Modal } from "../components/ui";
import { useStore } from "../lib/StoreContext";
import { newId } from "../lib/store";
import { extractPdfSource } from "../lib/pdfText";
import { extractDocxSource } from "../lib/docxText";
import { parsePdfText } from "../lib/examPaperParser";
import { generateQuestionsFromFile } from "../lib/aiQuestions";
import type { GeneratedQuestion } from "../lib/aiQuestions";
import { useAIStatus } from "../lib/aiStatus";
import { normaliseQuestionText } from "../lib/pastQuestionUpload";
import type { Question } from "../lib/types";
import { ADMISSION_LEVEL_NAMES, loadDeveloperAdmissions, saveAdmissionsCsv, saveAdmissionsExcel } from "../lib/admissions";
import type { AdmissionApplication } from "../lib/admissions";
import { activateLicense, LICENSE_PLANS, scopeLabel } from "../lib/license";
import type { LicenseScope } from "../lib/license";
import { emptyVault, loadVault, saveVault } from "../lib/integrations";
import type { DeveloperVault } from "../lib/integrations";
import { issueLicenseKey, loadPaystackConfig, loadPaystackSales, saveDeveloperKeys } from "../lib/purchase";
import type { PaystackConfig, PaystackSale } from "../lib/purchase";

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

/** The live website address. The desktop app reads it from the same setting as the license server. */
function liveSiteOrigin(): string {
  const configured = (import.meta.env.VITE_LICENSE_API_URL as string | undefined)?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    try {
      return new URL(configured).origin;
    } catch {
      // Use this page's own address below.
    }
  }
  return window.location.origin;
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
  const { db, rawDb, update } = useStore();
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
  const [admSchools, setAdmSchools] = useState<{ slug: string; schoolName: string; open: boolean; updatedAt: string }[]>([]);
  const [admApps, setAdmApps] = useState<AdmissionApplication[]>([]);
  const [admSlug, setAdmSlug] = useState("");
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfText, setPdfText] = useState("");
  const [pdfMsg, setPdfMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pdfExam, setPdfExam] = useState<"BECE" | "WASSCE" | "Mock">("Mock");
  const [pdfSubject, setPdfSubject] = useState(() => (rawDb.subjects.some((s) => s.id === "ict") ? "ict" : rawDb.subjects[0]?.id ?? ""));
  const [pdfLevel, setPdfLevel] = useState<"KG" | "Primary" | "JHS" | "SHS">("JHS");
  const [pdfYear, setPdfYear] = useState(() => new Date().getFullYear().toString());
  const [pdfTopic, setPdfTopic] = useState("");
  const [pdfWrittenType, setPdfWrittenType] = useState<"Short answer" | "Essay" | "Practical">("Short answer");
  const [pdfMarks, setPdfMarks] = useState("5");
  const [pdfPages, setPdfPages] = useState<{ page: number; text: string; image: string }[]>([]);
  const [pdfDocImages, setPdfDocImages] = useState<string[]>([]);
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfAiBusy, setPdfAiBusy] = useState(false);
  const pdfPreview = useMemo(
    () =>
      parsePdfText(
        pdfText,
        {
          exam: pdfExam,
          subjectId: pdfSubject,
          level: pdfLevel,
          year: pdfYear,
          topic: pdfTopic,
          writtenType: pdfWrittenType,
          writtenMarks: Number(pdfMarks) || 5,
        },
        rawDb.subjects
      ),
    [pdfText, pdfExam, pdfSubject, pdfLevel, pdfYear, pdfTopic, pdfWrittenType, pdfMarks, rawDb.subjects]
  );
  const pdfObjectives = pdfPreview.questions.filter((q) => q.type === "Objective").length;
  const pdfPracticals = pdfPreview.questions.filter((q) => q.type === "Practical").length;
  const pdfEssays = pdfPreview.questions.filter((q) => q.type === "Essay").length;
  const pdfShortAnswers = pdfPreview.questions.filter((q) => q.type === "Short answer").length;
  const pdfMissingAnswers = pdfPreview.questions.filter((q) => q.type === "Objective" && !q.answer).length;
  const { live: pdfAiReady, trial: pdfTrial } = useAIStatus();
  const pdfPictureCount = pdfDocImages.length || pdfPages.filter((page) => page.image).length;
  const hereBuild = currentBuildFile();
  const desktop = runningInDesktop();
  const website = onWebsite();
  const siteOrigin = liveSiteOrigin();
  const checkOrigin = website ? window.location.origin : siteOrigin;
  const plan = LICENSE_PLANS.find((p) => p.id === planId) ?? LICENSE_PLANS[0];

  useEffect(() => {
    void refreshConfig(false);
  }, []);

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

  async function loadAdmissions(slug = "") {
    if (admBusy) return;
    const adminKey = vault.licenseApiKey.trim();
    if (!adminKey) {
      setAdmMsg({ ok: false, text: "Enter the developer admin key in the Developer API vault below, press Save vault, then try again." });
      return;
    }
    setAdmBusy(true);
    setAdmMsg(null);
    const res = await loadDeveloperAdmissions(adminKey, slug);
    setAdmBusy(false);
    if (!res.ok) {
      setAdmMsg({ ok: false, text: res.error || "Could not load admission records." });
      return;
    }
    // A single-school view lists only that school's applications.
    const apps = slug ? (res.applications || []).filter((app) => app.slug === slug) : res.applications || [];
    setAdmSchools(res.schools || []);
    setAdmApps(apps);
    setAdmSlug(slug);
    setAdmLoaded(true);
    setAdmMsg({ ok: true, text: `${(res.applications || []).length} admission application${(res.applications || []).length === 1 ? "" : "s"} loaded${slug ? ` for ${slug}` : " from all schools"}.` });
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
    const res = await activateLicense(row.key, row.scopeId, { name: row.buyerName, contact: row.buyerContact });
    setGenMsg({ ok: res.ok, text: res.message });
    if (res.ok) window.dispatchEvent(new Event("sunrise:license"));
  }

  function saveVaultNow() {
    saveVault(vault);
    setVaultMsg("Developer vault saved in this browser only. It is not saved in any school database.");
  }

  async function loadPdfFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPdfBusy(true);
    setPdfMsg(null);
    setPdfText("");
    setPdfPages([]);
    setPdfDocImages([]);
    setPdfFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      if (/\.doc$/i.test(file.name)) {
        setPdfMsg({ ok: false, text: "Old Word .doc files cannot be read. Open the file in Microsoft Word and use Save As to save it as .docx." });
        return;
      }
      if (/\.docx$/i.test(file.name) || file.type.includes("wordprocessingml")) {
        const source = await extractDocxSource(buffer);
        setPdfText(source.text);
        setPdfDocImages(source.images);
        if (!source.text.trim() && !source.images.length) {
          setPdfMsg({ ok: false, text: `No text or pictures were found in ${file.name}.` });
        } else {
          setPdfMsg({
            ok: true,
            text: `Read Word file ${file.name}: ${source.text.trim().length} characters and ${source.images.length} picture${source.images.length === 1 ? "" : "s"}. Press "Add questions from text" or "Generate with AI & add".`,
          });
        }
        return;
      }
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        const source = await extractPdfSource(buffer, { renderPages: true });
        setPdfText(source.text);
        setPdfPages(source.pageTexts.map((text, index) => ({ page: index + 1, text, image: source.pageImages[index] ?? "" })));
        const drawn = source.pageImages.filter(Boolean).length;
        if (!source.text.trim() && !drawn) {
          setPdfMsg({
            ok: false,
            text: `Read ${source.pages} page${source.pages === 1 ? "" : "s"} from ${file.name}, but no text was found and no page picture could be made. Keep this tab open on screen and upload again so the AI can read the scanned pages, or paste the question text below.`,
          });
        } else if (!source.text.trim()) {
          setPdfMsg({
            ok: false,
            text: `Read ${source.pages} page${source.pages === 1 ? "" : "s"} from ${file.name} and made ${drawn} page picture${drawn === 1 ? "" : "s"}, but this PDF has no selectable text. It may be a scanned picture. Use "Generate with AI & add" so the AI can read the pages, or paste the question text below.`,
          });
        } else {
          setPdfMsg({
            ok: true,
            text: `Read ${source.pages} page${source.pages === 1 ? "" : "s"} from ${file.name}${drawn ? ` and made ${drawn} page picture${drawn === 1 ? "" : "s"} for AI` : ". No page picture was made, so AI will use the text only; keep this tab open and upload again if the PDF has diagrams"}. Press "Add questions from text" or "Generate with AI & add".`,
          });
        }
        return;
      }
      setPdfMsg({ ok: false, text: "Choose a PDF file or a Word .docx file." });
    } catch (err) {
      setPdfMsg({ ok: false, text: err instanceof Error ? `Could not read the file: ${err.message}` : "Could not read the file." });
    } finally {
      setPdfBusy(false);
    }
  }

  function addToBank(list: GeneratedQuestion[], errors: string[], notes: string[]): void {
    if (!list.length) {
      setPdfMsg({ ok: false, text: errors[0] ?? "No questions were found in the file." });
      return;
    }
    const existing = new Set(db.questions.map((q) => `${q.subjectId}|${normaliseQuestionText(q.text)}`));
    const added: Question[] = [];
    let skipped = 0;
    let diagrams = 0;
    for (const q of list) {
      const key = `${q.subjectId}|${normaliseQuestionText(q.text)}`;
      if (existing.has(key)) {
        skipped += 1;
        continue;
      }
      existing.add(key);
      const pictures = q.diagrams?.filter(Boolean) ?? [];
      diagrams += pictures.length;
      added.push({
        id: newId("pq"),
        subjectId: q.subjectId,
        level: q.level,
        type: q.type,
        text: q.text,
        marks: q.marks,
        exam: q.exam,
        ...(q.year ? { year: q.year } : {}),
        topic: q.topic,
        ...(q.answer ? { answer: q.answer } : {}),
        ...(pictures.length ? { diagrams: pictures } : {}),
      });
    }
    if (added.length) update((current) => ({ ...current, questions: [...added, ...current.questions] }));
    const parts: string[] = [];
    if (added.length) parts.push(`${added.length} question${added.length === 1 ? "" : "s"} added to the Question Bank.`);
    if (diagrams) parts.push(`${diagrams} diagram${diagrams === 1 ? "" : "s"} saved with the questions.`);
    if (skipped) parts.push(`${skipped} duplicate${skipped === 1 ? "" : "s"} skipped.`);
    const errCount = errors.length;
    if (errCount) parts.push(`${errCount} row${errCount === 1 ? "" : "s"} not added.`);
    if (!parts.length) parts.push("No questions were added.");
    const more = errCount > 4 ? ` And ${errCount - 4} more.` : "";
    const shownNotes = notes.length ? ` ${notes.join(" ")}` : "";
    setPdfMsg({
      ok: added.length > 0 || (skipped > 0 && errCount === 0),
      text: `${parts.join(" ")} ${errors.slice(0, 4).join(" ")}${more}${shownNotes}`.trim(),
    });
  }

  function addPdfQuestions() {
    if (!pdfText.trim()) {
      setPdfMsg({ ok: false, text: "Choose a PDF or Word file, or paste the question text first." });
      return;
    }
    if (!pdfPreview.questions.length) {
      setPdfMsg({ ok: false, text: pdfPreview.errors[0] ?? "No questions were found in the text." });
      return;
    }
    addToBank(pdfPreview.questions, pdfPreview.errors, []);
  }

  async function generateWithAI() {
    if (pdfBusy || pdfAiBusy) return;
    if (!pdfAiReady) {
      setPdfMsg({
        ok: false,
        text: pdfTrial.ended
          ? "Your free AI time for today has ended. It starts again tomorrow. Open Shacomputec AI and save your own AI key to continue, or ask the developer to set the server AI key. The live AI reads the pages and diagrams and writes the questions."
          : "Live AI is not connected yet. Free AI starts as soon as the server is ready. You can also open Shacomputec AI and save your own key. The live AI reads the pages and diagrams and writes the questions.",
      });
      return;
    }
    const subject = rawDb.subjects.find((s) => s.id === pdfSubject);
    if (!subject) {
      setPdfMsg({ ok: false, text: "Choose the subject first." });
      return;
    }
    if (!pdfText.trim() && !pdfPages.length && !pdfDocImages.length) {
      setPdfMsg({ ok: false, text: "Choose a PDF or Word file, or paste the text first." });
      return;
    }
    setPdfAiBusy(true);
    setPdfMsg(null);
    try {
      const result = await generateQuestionsFromFile(
        {
          text: pdfText,
          pages: pdfPages.length ? pdfPages : undefined,
          images: pdfDocImages.length ? pdfDocImages : undefined,
        },
        {
          exam: pdfExam,
          subjectId: pdfSubject,
          subjectName: subject.name,
          level: pdfLevel,
          year: pdfYear,
          topic: pdfTopic,
          writtenMarks: Number(pdfMarks) || 5,
        }
      );
      setPdfAiBusy(false);
      addToBank(result.questions, result.errors, result.notes);
    } catch (err) {
      setPdfAiBusy(false);
      setPdfMsg({ ok: false, text: err instanceof Error ? err.message : "The AI could not read the file." });
    }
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
          <button className="btn" onClick={() => { setPdfMsg(null); setPdfOpen(true); }}>Upload PDF or Word</button>
          <button className="btn btn-primary" onClick={() => navigate("/question-bank")}>Upload past questions</button>
        </>}
      />

      <div className="alert alert-info">
        <strong>This computer:</strong> {statusText}. Device ID: {localStorage.getItem("sunrise.device.v1") ?? "not made yet"}.
      </div>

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
              <Field label="Endpoint"><input value={vault.smsEndpoint} onChange={(e) => setVault({ ...vault, smsEndpoint: e.target.value })} placeholder="https://sms.bulksmsgh.com/api/sms/send" /></Field>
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
                the vault below. Export to Excel or CSV, or open a school to see its portal.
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
                        <th>Portal</th>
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
                          <td><Badge tone={school.open ? "green" : "navy"}>{school.open ? "Open" : "Closed"}</Badge></td>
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
              Its password is stored only as a one-way hash. Only this developer account can see this console.
            </div>
          </Card>
        </div>
      </div>

      {pdfOpen ? (
        <Modal
          title="Upload questions from a PDF or Word file"
          error={pdfMsg && !pdfMsg.ok ? pdfMsg.text : ""}
          onClose={() => { setPdfOpen(false); setPdfMsg(null); }}
          footer={<>
            <button className="btn" onClick={() => { setPdfOpen(false); setPdfMsg(null); }}>Close</button>
            <button className="btn" disabled={pdfBusy || pdfAiBusy || !pdfPreview.questions.length} onClick={addPdfQuestions}>Add questions from text</button>
            <button className="btn btn-primary" disabled={pdfBusy || pdfAiBusy || !pdfAiReady} onClick={() => void generateWithAI()}>
              {pdfAiBusy ? "AI is writing…" : "Generate with AI & add"}
            </button>
          </>}
        >
          <p className="muted" style={{ marginTop: 0 }}>
            Upload a PDF or a Word .docx file, or paste the questions below. Each question should start with a number, and each option with A, B, C or D. Lines such as "Topic 1: Fractions" set the topic.
          </p>
          <p className="muted">
            "Add questions from text" adds the questions that are already written in the file. "Generate with AI & add" asks the connected live AI to read the pages and diagrams, write examinable questions with answers and marking guides, and keep each diagram with its question. CSV or JSON text in the Question Bank upload columns also works.
          </p>
          {pdfBusy ? <div className="alert alert-info">Reading the file…</div> : null}
          {pdfAiBusy ? <div className="alert alert-info">The AI is reading {pdfFileName || "the text"} and writing the questions. This can take a moment…</div> : null}
          {pdfMsg && pdfMsg.ok ? <div className="alert alert-info">{pdfMsg.text}</div> : null}
          {pdfPictureCount ? (
            <div className="alert alert-info">
              {pdfPages.length
                ? `${pdfPictureCount} page picture${pdfPictureCount === 1 ? "" : "s"}`
                : `${pdfPictureCount} picture${pdfPictureCount === 1 ? "" : "s"}`}{" "}
              ready to send to the AI. A question that needs a diagram keeps its picture.
            </div>
          ) : null}
          <Field label="PDF or Word file" hint="Word files must be saved as .docx. A scanned picture PDF has no text to copy; live AI with a vision model reads the page pictures.">
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              disabled={pdfBusy || pdfAiBusy}
              onChange={(e) => void loadPdfFile(e)}
            />
          </Field>
          <Field label="Or paste question text" hint="Paste questions copied from a PDF or typed from a paper.">
            <textarea
              rows={6}
              value={pdfText}
              onChange={(e) => setPdfText(e.target.value)}
              placeholder={"Topic 1: Fractions\n1. Simplify: 1/2 + 1/4\nA. 3/4\nB. 2/6\nC. 1/6\nD. 2/4"}
            />
          </Field>
          <div className="form-row">
            <Field label="Exam">
              <select
                value={pdfExam}
                onChange={(e) => {
                  const value = e.target.value as "BECE" | "WASSCE" | "Mock";
                  setPdfExam(value);
                  setPdfLevel(value === "WASSCE" ? "SHS" : "JHS");
                }}
              >
                <option value="BECE">BECE</option>
                <option value="WASSCE">WASSCE</option>
                <option value="Mock">Mock</option>
              </select>
            </Field>
            <Field label="Subject">
              <select value={pdfSubject} onChange={(e) => setPdfSubject(e.target.value)}>
                {rawDb.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Level">
              <select value={pdfLevel} onChange={(e) => setPdfLevel(e.target.value as "KG" | "Primary" | "JHS" | "SHS")}>
                <option>KG</option>
                <option>Primary</option>
                <option>JHS</option>
                <option>SHS</option>
              </select>
            </Field>
          </div>
          <div className="form-row">
            <Field label="Year"><input value={pdfYear} onChange={(e) => setPdfYear(e.target.value)} placeholder="2026" /></Field>
            <Field label="Topic if none in the text"><input value={pdfTopic} onChange={(e) => setPdfTopic(e.target.value)} placeholder="General" /></Field>
          </div>
          <div className="form-row">
            <Field label="Questions without options are">
              <select value={pdfWrittenType} onChange={(e) => setPdfWrittenType(e.target.value as "Short answer" | "Essay" | "Practical")}>
                <option>Short answer</option>
                <option>Essay</option>
                <option>Practical</option>
              </select>
            </Field>
            <Field label="Marks for those questions"><input type="number" min={1} value={pdfMarks} onChange={(e) => setPdfMarks(e.target.value)} /></Field>
          </div>
          {!pdfAiReady ? (
            <p className="muted" style={{ marginBottom: 0 }}>
              {pdfTrial.ended
                ? "Your free AI time for today has ended. It starts again tomorrow. Open Shacomputec AI and save your own key, or ask the developer to set the server AI key, to use \"Generate with AI & add\"."
                : "Live AI is not connected yet. Free AI gives every user 2 hours every day on each device with no key as soon as the server is ready. You can also open Shacomputec AI and save your own key."}
            </p>
          ) : null}
          {pdfText.trim() ? (
            pdfPreview.questions.length ? (
              <div className="alert alert-info">
                Found {pdfPreview.questions.length} question{pdfPreview.questions.length === 1 ? "" : "s"}: {pdfObjectives} objective, {pdfPracticals} practical, {pdfEssays} essay and {pdfShortAnswers} short answer.
                {pdfMissingAnswers ? ` ${pdfMissingAnswers} objective question${pdfMissingAnswers === 1 ? " has" : "s have"} no answer yet; you can add the answer in the Question Bank.` : ""}
              </div>
            ) : (
              <div className="alert alert-error">{pdfPreview.errors[0] ?? "No questions were found in the text."}</div>
            )
          ) : null}
        </Modal>
      ) : null}
    </>
  );
}
