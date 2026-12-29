import { grade } from "./types";
import { languageName, loadLanguage } from "./language";
import type { DB, SBARecord, Score, SchoolClass, Subject, User } from "./types";
import {
  attendanceRate,
  balanceFor,
  classNameById,
  collectedFor,
  expectedFor,
  sbaParts,
  studentsInClass,
  subjectsForClass,
  teacherClasses,
  teacherSubjectsForClass,
} from "./store";

/* ---------------- Live AI connection (optional) ---------------- */

export interface AIConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
}

const AI_KEY = "shacomputec.ai.config.v1";
const TRIAL_KEY = "shacomputec.ai.trial.v1";
const LIVE_SITE = "https://shacomputec-skulflow.vercel.app";

/** Fired when the saved key or the server AI status changes. */
export const AI_EVENT = "sunrise:ai";

export interface ServerAIInfo {
  checked: boolean;
  ready: boolean;
  provider: string;
  model: string;
  vision: boolean;
  baseUrl: string;
  /** True when the server uses the free keyless AI pool with a time window. */
  free: boolean;
  trialHours: number;
}

/** State of the free daily AI window on this device (2 hours each day). */
export interface TrialInfo {
  free: boolean;
  started: boolean;
  active: boolean;
  ended: boolean;
  endsAt: number;
  minutesLeft: number;
  /** True for the developer account: live AI has no daily time limit. */
  unlimited: boolean;
}

let serverState: ServerAIInfo = {
  checked: false,
  ready: false,
  provider: "",
  model: "",
  vision: false,
  baseUrl: "",
  free: false,
  trialHours: 0,
};
let probePromise: Promise<void> | null = null;
let trialToken = "";
let trialEndsAt = 0;
let trialDay = "";
let trialEnded = false;
let trialLoaded = false;
let developerAI = false;

const EMPTY_AI: AIConfig = { baseUrl: "", model: "", apiKey: "" };

function notifyAI() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AI_EVENT));
}

/** The developer account uses live AI without a daily limit. */
export function setDeveloperAI(active: boolean): void {
  if (developerAI === active) return;
  developerAI = active;
  notifyAI();
}

/** The key the user saved in Shacomputec AI on this browser. */
export function loadOwnAIConfig(): AIConfig {
  try {
    if (typeof localStorage === "undefined") return { ...EMPTY_AI };
    const raw = localStorage.getItem(AI_KEY);
    if (!raw) return { ...EMPTY_AI };
    const parsed = JSON.parse(raw) as Partial<AIConfig>;
    return {
      baseUrl: String(parsed.baseUrl ?? ""),
      model: String(parsed.model ?? ""),
      apiKey: String(parsed.apiKey ?? ""),
    };
  } catch {
    return { ...EMPTY_AI };
  }
}

export function getServerAIInfo(): ServerAIInfo {
  return { ...serverState };
}

export function usingServerAI(config: AIConfig): boolean {
  return config.apiKey === "server" && /\/api\/ai$/i.test(config.baseUrl.trim());
}

/** UTC date key (YYYY-MM-DD). Matches the day in the signed token; resets at midnight Ghana time. */
function utcDay(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/* The free window token is signed by the server. The browser only stores it and
   sends it back. The end time and the day are read from the token so the page
   can show the time left today before the next request. */
function readTrial(token: string): { end: number; day: string } {
  try {
    const payload = token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const data = JSON.parse(atob(padded)) as { e?: unknown; d?: unknown };
    const end = Number(data.e);
    if (!Number.isFinite(end) || end <= 0) return { end: 0, day: "" };
    return { end, day: typeof data.d === "string" ? data.d : "" };
  } catch {
    return { end: 0, day: "" };
  }
}

function ensureTrial(): void {
  if (trialLoaded || typeof localStorage === "undefined") return;
  trialLoaded = true;
  try {
    const raw = localStorage.getItem(TRIAL_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { token?: unknown; ended?: unknown };
    const token = String(parsed.token ?? "");
    const info = readTrial(token);
    if (token && info.end) {
      trialToken = token;
      trialEndsAt = info.end;
      trialDay = info.day;
      trialEnded = Boolean(parsed.ended);
    }
  } catch {
    // Ignore a broken saved value.
  }
}

function loadTrialToken(): string {
  ensureTrial();
  return trialToken;
}

function storeTrial(): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (trialToken) localStorage.setItem(TRIAL_KEY, JSON.stringify({ token: trialToken, ...(trialEnded ? { ended: true } : {}) }));
    else localStorage.removeItem(TRIAL_KEY);
  } catch {
    // Storage may be full or blocked. The token still stays in memory.
  }
}

function saveTrialToken(token: string): void {
  ensureTrial();
  if (!token || token === trialToken) return;
  const info = readTrial(token);
  if (!info.end) return;
  trialToken = token;
  trialEndsAt = info.end;
  trialDay = info.day;
  trialEnded = false;
  storeTrial();
  notifyAI();
}

function markTrialEnded(): void {
  ensureTrial();
  // A late answer from an earlier day must not block today's new window.
  if (!trialToken || trialDay !== utcDay()) return;
  if (trialEnded) return;
  trialEnded = true;
  storeTrial();
  notifyAI();
}

/** True when the app's server AI can be used now (always true for a server key and the developer account). */
function trialUsable(): boolean {
  if (!serverState.free || developerAI) return true;
  ensureTrial();
  // Today's 2 hours start on the first free request of the day.
  if (!trialToken || trialDay !== utcDay()) return true;
  return !trialEnded && trialEndsAt > Date.now();
}

/** Show how much free AI time is left today on this device. */
export function getTrialInfo(now = Date.now()): TrialInfo {
  const free = serverState.checked && serverState.free;
  if (!free) {
    return { free: false, started: false, active: false, ended: false, endsAt: 0, minutesLeft: 0, unlimited: false };
  }
  if (developerAI) {
    return { free: true, started: false, active: true, ended: false, endsAt: 0, minutesLeft: 0, unlimited: true };
  }
  ensureTrial();
  // A token from an earlier day does not count today. Today starts fresh.
  const started = Boolean(trialToken) && trialDay === utcDay(now);
  const ended = started && (trialEnded || trialEndsAt <= now);
  return {
    free: true,
    started,
    active: !ended,
    ended,
    endsAt: started ? trialEndsAt : 0,
    minutesLeft: started && !ended ? Math.max(1, Math.ceil((trialEndsAt - now) / 60000)) : 0,
    unlimited: false,
  };
}

/** The working AI connection: the user's own saved key first, else the app's server AI. */
export function loadAIConfig(): AIConfig {
  const own = loadOwnAIConfig();
  if (hasLiveAI(own)) return own;
  if (serverState.ready && serverState.baseUrl && trialUsable()) {
    return { baseUrl: serverState.baseUrl, model: serverState.model || "server", apiKey: "server" };
  }
  return own;
}

export function saveAIConfig(config: AIConfig) {
  localStorage.setItem(AI_KEY, JSON.stringify(config));
  notifyAI();
}

export function clearAIConfig() {
  localStorage.removeItem(AI_KEY);
  notifyAI();
}

export function hasLiveAI(config: AIConfig): boolean {
  return Boolean(config.baseUrl.trim() && config.model.trim() && config.apiKey.trim());
}

function serverAIBases(): string[] {
  if (typeof window === "undefined") return [];
  const desktop = Boolean((window as unknown as { shacomputecDesktop?: unknown }).shacomputecDesktop);
  const live = `${LIVE_SITE}/api/ai`;
  if (desktop) return [live];
  if (!/^https?:$/i.test(window.location.protocol)) return [live];
  return [`${window.location.origin}/api/ai`, live];
}

/** Check whether the app's own server has live AI. Runs once on load. */
export function probeServerAI(force = false): Promise<void> {
  if (!force && serverState.checked) return Promise.resolve();
  if (probePromise) return probePromise;
  probePromise = (async () => {
    let next: ServerAIInfo = {
      checked: true,
      ready: false,
      provider: "",
      model: "",
      vision: false,
      baseUrl: "",
      free: false,
      trialHours: 0,
    };
    for (const baseUrl of serverAIBases()) {
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), 6000) : null;
      try {
        const response = await fetch(baseUrl, { method: "GET", signal: controller?.signal });
        if (timer !== null) window.clearTimeout(timer);
        if (!response.ok) continue;
        const data = (await response.json()) as {
          ready?: unknown;
          provider?: unknown;
          model?: unknown;
          vision?: unknown;
          free?: unknown;
          trialHours?: unknown;
        };
        if (!data || typeof data.ready !== "boolean") continue;
        next = {
          checked: true,
          ready: data.ready,
          provider: String(data.provider ?? ""),
          model: String(data.model ?? ""),
          vision: Boolean(data.vision),
          baseUrl,
          free: Boolean(data.free),
          trialHours: Number.isFinite(Number(data.trialHours)) ? Number(data.trialHours) : 0,
        };
        break;
      } catch {
        if (timer !== null) window.clearTimeout(timer);
      }
    }
    serverState = next;
    notifyAI();
  })().finally(() => {
    probePromise = null;
  });
  return probePromise;
}

/** The proxy endpoint is the full chat URL; other addresses need /chat/completions. */
function chatEndpoint(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (/\/chat\/completions$/i.test(base) || /\/api\/ai$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

async function aiError(response: Response): Promise<string> {
  const detail = await response.text().catch(() => "");
  let message = detail.slice(0, 320);
  try {
    const parsed = JSON.parse(detail) as { error?: string | { message?: string }; message?: string };
    const error = parsed.error;
    message = typeof error === "string" ? error : error?.message || parsed.message || message;
  } catch {
    // Keep the plain text answer.
  }
  message = message.replace(/\s+/g, " ").trim().slice(0, 320);
  return `The AI service answered with ${response.status}.${message ? ` ${message}` : ""}`;
}

/** Send one chat request. The free window token goes with server AI requests.
    The developer account sends no token, so the daily window never starts or blocks it. */
async function aiRequest(config: AIConfig, payload: string): Promise<Response> {
  const server = usingServerAI(config);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!server) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  } else if (!developerAI) {
    const token = loadTrialToken();
    if (token) headers["X-Trial-Token"] = token;
  }
  const response = await fetch(chatEndpoint(config.baseUrl), {
    method: "POST",
    headers,
    body: payload,
  });
  if (server && !developerAI) {
    const nextToken = response.headers.get("X-Trial-Token");
    if (nextToken) saveTrialToken(nextToken);
    if (response.status === 403) markTrialEnded();
  }
  return response;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** Ask a live OpenAI-compatible chat model. The school facts and command rules go in the system prompt. */
export async function askLiveAI(
  config: AIConfig,
  db: DB,
  user: User,
  turns: ChatTurn[]
): Promise<string> {
  const system = [
    "You are Shacomputec AI, the dictionary, encyclopedia and school assistant inside the SkulFlow by shacomputec app.",
    "Answer clearly and briefly. Use simple words. Give examples when useful.",
    `The user chose ${languageName(loadLanguage())} as the help language. Reply in that language. Keep COMMAND lines and class or subject names in English so the app can run them. If the language is English, use simple English.`,
    `School: ${db.school.name}. Current term: ${db.school.term}. Academic year: ${db.school.academicYear}.`,
    `The user is ${user.name} (${user.role}).`,
    "You can run data commands for staff. If the user asks you to fill SBA scores or report-sheet scores, reply with one line that starts with COMMAND: and then the command. Do not claim that you changed any data yourself.",
    "SBA command format: fill sba for <Class> <Subject> term <n>: Name: test1 15, test2 10, group 30, project 15, exam 80; Name2: ...",
    "Report score command format: fill report sheet for <Class> <Subject> term <n>: Name: 75; Name2: 70",
    "To give the same mark to every pupil in the class, write: all pupils <mark> (use classwork and exam for KG classes).",
    "Use real class names like KG 1A, Primary 4A or Basic 8B. Use subject names like English Language, Mathematics or Science.",
  ].join("\n");
  const response = await aiRequest(
    config,
    JSON.stringify({
      model: config.model.trim(),
      temperature: 0.3,
      messages: [{ role: "system", content: system }, ...turns.slice(-12)],
    })
  );
  if (!response.ok) throw new Error(await aiError(response));
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content || !content.trim()) throw new Error("The AI service returned an empty answer.");
  return content.trim();
}

/** Ask a live OpenAI-compatible model for a JSON answer. It can also read pictures. */
export async function askLiveAIJson(config: AIConfig, prompt: string, images: string[] = []): Promise<string> {
  if (images.length && usingServerAI(config) && serverState.checked && !serverState.vision) {
    throw new Error(
      "The connected AI cannot read pictures. Set a vision AI key on the server (GEMINI_API_KEY or AI_API_KEY) to read scanned PDFs and diagrams."
    );
  }
  const content = images.length
    ? [
        { type: "text", text: prompt },
        ...images.slice(0, 8).map((image) => ({ type: "image_url", image_url: { url: image } })),
      ]
    : prompt;
  const response = await aiRequest(
    config,
    JSON.stringify({
      model: config.model.trim(),
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: "You are Shacomputec AI, an examination assistant for Ghanaian schools. Follow the instructions exactly. Reply with one JSON object only when JSON is asked for.",
        },
        { role: "user", content },
      ],
    })
  );
  if (!response.ok) throw new Error(await aiError(response));
  const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const reply = data.choices?.[0]?.message?.content;
  if (!reply || !reply.trim()) throw new Error("The AI service returned an empty answer.");
  return reply.trim();
}

/* ---------------- Results ---------------- */

export interface CommandOutcome {
  handled: boolean;
  reply: string;
  next?: DB;
}

/* ---------------- Name resolvers ---------------- */

const norm = (text: string) => text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();

const classAliases = (c: SchoolClass): string[] => {
  const name = norm(c.name);
  const compact = name.replace(/\s+/g, "");
  const short = compact.replace(/^primary/, "p");
  const list = [name, compact, short, compact.replace(/^jhs/, "jhs")];
  if (c.stream) list.push(norm(c.stream));
  return [...new Set(list.filter(Boolean))];
};

const containsWord = (haystack: string, needle: string) => {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(haystack);
};

function resolveClass(db: DB, text: string, scope?: SchoolClass[]): SchoolClass | undefined {
  const hay = norm(text);
  const pool = scope ?? db.classes;
  const matches: { c: SchoolClass; len: number }[] = [];
  for (const c of pool) {
    let best = 0;
    for (const alias of classAliases(c)) {
      if (alias.length > best && containsWord(hay, alias)) best = alias.length;
    }
    if (best > 0) matches.push({ c, len: best });
  }
  matches.sort((a, b) => b.len - a.len);
  return matches[0]?.c;
}

const SUBJECT_ALIASES: Record<string, string[]> = {
  eng: ["english", "english language", "eng"],
  mat: ["mathematics", "maths", "math", "mat"],
  sci: ["science", "integrated science", "sci"],
  soc: ["social studies", "social", "soc"],
  ict: ["computing", "ict", "computer", "computers"],
  rme: ["religious and moral education", "religious", "rme"],
  fre: ["french", "french language", "fre"],
  arabic: ["arabic"],
  hist: ["history", "hist"],
  art: ["creative arts", "art"],
  cad: ["creative arts and design", "cad"],
  ct: ["career technology", "ct"],
  phe: ["physical and health education", "phe"],
  pe: ["physical education", "pe"],
  owop: ["our world and our people", "our world", "owop"],
  lit: ["language and literacy", "literacy", "lit"],
  num: ["numeracy", "num"],
};

function resolveSubject(db: DB, classId: string, text: string): Subject | undefined {
  const hay = norm(text);
  const offered = subjectsForClass(db, classId);
  const matches: { s: Subject; len: number }[] = [];
  for (const s of offered) {
    const aliases = [norm(s.name), ...(SUBJECT_ALIASES[s.id] ?? []), s.id];
    let best = 0;
    for (const alias of aliases) {
      if (alias.length > best && containsWord(hay, alias)) best = alias.length;
    }
    if (best > 0) matches.push({ s, len: best });
  }
  matches.sort((a, b) => b.len - a.len);
  return matches[0]?.s;
}

function parseTerm(db: DB, text: string): number | null {
  const m = text.match(/\bterm\s*([1-3])\b/i);
  if (m) return Number(m[1]);
  if (/\bterm\b/i.test(text) && !/\bterm\s*\d/i.test(text)) return db.school.term;
  return db.school.term;
}

function parseNumber(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

interface MarkSpec {
  test1?: number;
  test2?: number;
  group?: number;
  project?: number;
  exam?: number;
  classwork?: number;
  score?: number;
}

function parseMarkSpec(text: string): MarkSpec {
  const grab = (pattern: RegExp) => parseNumber(text.match(pattern)?.[1]);
  return {
    test1: grab(/\b(?:test\s*1|t1)\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i),
    test2: grab(/\b(?:test\s*2|t2)\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i),
    group: grab(/\bgroup(?:\s*work)?\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i),
    project: grab(/\bproject(?:\s*work)?\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i),
    exam: grab(/\bexam(?:ination)?(?:\s*score)?\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i),
    classwork: grab(/\bclass\s*work\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i),
    score: grab(/\b(?:score|mark|total)\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i),
  };
}

/** Numbers in a short row, with keyword numbers removed only when the row has no keywords. */
function plainNumbers(text: string): number[] {
  return (text.match(/(?<![a-z0-9])\d+(?:\.\d+)?/g) ?? [])
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
}

function pupilMentions(db: DB, classId: string, text: string) {
  const pupils = studentsInClass(db, classId);
  const hay = norm(text);
  const hits: { pupil: (typeof pupils)[number]; at: number; length: number }[] = [];
  for (const p of pupils) {
    const keys = [norm(p.name), norm(p.admissionNo)];
    for (const key of keys) {
      if (!key) continue;
      const idx = hay.indexOf(key);
      if (idx >= 0 && containsWord(hay, key)) {
        hits.push({ pupil: p, at: idx, length: key.length });
        break;
      }
    }
  }
  // A first name is enough when only one pupil in the class has it.
  if (!hits.length) {
    const firstCounts = new Map<string, number>();
    for (const p of pupils) {
      const first = norm(p.name.split(" ")[0]);
      firstCounts.set(first, (firstCounts.get(first) ?? 0) + 1);
    }
    for (const p of pupils) {
      const first = norm(p.name.split(" ")[0]);
      if ((firstCounts.get(first) ?? 0) === 1 && containsWord(hay, first) && first.length > 1) {
        const idx = hay.indexOf(first);
        hits.push({ pupil: p, at: idx, length: first.length });
      }
    }
  }
  hits.sort((a, b) => a.at - b.at);
  return hits;
}

function segmentsFor(hits: { pupil: { id: string }; at: number; length: number }[], hay: string) {
  return hits.map((hit, i) => {
    const start = hit.at + hit.length;
    const end = i + 1 < hits.length ? hits[i + 1].at : hay.length;
    const raw = hay.slice(start, Math.max(start, end));
    const without = raw.replace(/^[\s:=\-–—,;.]+/, "");
    return { pupilId: hit.pupil.id, text: without };
  });
}

function canEdit(db: DB, user: User, classId: string, subjectId: string): string | null {
  if (user.role !== "teacher") return null;
  const mine = teacherClasses(db, user).some((c) => c.id === classId);
  if (!mine) return "You can only change classes that are assigned to you.";
  const subjects = teacherSubjectsForClass(db, user, classId).map((s) => s.id);
  if (!subjects.includes(subjectId)) return "You can only change subjects that are assigned to you.";
  return null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

/** The final mark for an SBA record: SBA at 50% plus exam at 50%. */
function finalTotal(record: SBARecord): number {
  const sba50 = Math.round(record.classScore * 0.5 * 10) / 10;
  const exam50 = Math.round(record.examScore * 0.5 * 10) / 10;
  return Math.round((sba50 + exam50) * 10) / 10;
}

/* ---------------- SBA command ---------------- */

function runSbaCommand(db: DB, user: User, text: string): CommandOutcome {
  const scope = user.role === "teacher" ? teacherClasses(db, user) : undefined;
  const classroom = resolveClass(db, text, scope);
  if (!classroom) {
    return { handled: true, reply: "I could not find that class. Write the class name like Primary 4A, KG 1A or Basic 8B." };
  }
  const subject = resolveSubject(db, classroom.id, text);
  if (!subject) {
    return { handled: true, reply: `I could not find a subject for ${classroom.name} in that command. Write the subject name like English Language or Mathematics.` };
  }
  const term = parseTerm(db, text) ?? db.school.term;
  if (term !== db.school.term) {
    return { handled: true, reply: `SBA marks for Term ${term} are locked. Only Term ${db.school.term} can be changed now.` };
  }
  const denied = canEdit(db, user, classroom.id, subject.id);
  if (denied) return { handled: true, reply: denied };

  const pupils = studentsInClass(db, classroom.id);
  if (!pupils.length) return { handled: true, reply: `There are no active pupils in ${classroom.name}.` };

  const hay = norm(text);
  const hits = pupilMentions(db, classroom.id, text);
  const changes: { studentId: string; name: string; record: SBARecord; total: number }[] = [];

  const specToRecord = (studentId: string, spec: MarkSpec, existing?: SBARecord): SBARecord | string => {
    const test1 = spec.test1 ?? existing?.test1 ?? 0;
    const test2 = spec.test2 ?? existing?.test2 ?? 0;
    const group = spec.group ?? existing?.group ?? 0;
    const project = spec.project ?? existing?.project ?? 0;
    const exam = spec.exam ?? existing?.examScore ?? 0;
    if (test1 < 0 || test1 > 20) return "Test 1 must be from 0 to 20.";
    if (test2 < 0 || test2 > 20) return "Test 2 must be from 0 to 20.";
    if (group < 0 || group > 40) return "Group work must be from 0 to 40.";
    if (project < 0 || project > 20) return "Project must be from 0 to 20.";
    if (exam < 0 || exam > 100) return "Exam must be from 0 to 100.";
    return {
      studentId,
      subjectId: subject.id,
      term,
      classScore: round1(test1 + test2 + group + project),
      examScore: exam,
      test1,
      test2,
      group,
      project,
    };
  };

  if (hits.length) {
    const segments = segmentsFor(hits, hay);
    for (const seg of segments) {
      const pupil = pupils.find((p) => p.id === seg.pupilId);
      if (!pupil) continue;
      let spec = parseMarkSpec(seg.text);
      const hasKeyword = spec.test1 !== undefined || spec.test2 !== undefined || spec.group !== undefined || spec.project !== undefined || spec.exam !== undefined;
      if (!hasKeyword) {
        const nums = plainNumbers(seg.text);
        if (nums.length >= 5) {
          spec = { test1: nums[0], test2: nums[1], group: nums[2], project: nums[3], exam: nums[4] };
        } else if (nums.length === 1) {
          spec = { ...spec, exam: nums[0] };
        }
      }
      const existing = db.sba.find((s) => s.studentId === pupil.id && s.subjectId === subject.id && s.term === term);
      const built = specToRecord(pupil.id, spec, existing);
      if (typeof built === "string") return { handled: true, reply: `${pupil.name}: ${built}` };
      changes.push({ studentId: pupil.id, name: pupil.name, record: built, total: finalTotal(built) });
    }
    if (!changes.length) {
      return { handled: true, reply: `I found the names, but no SBA marks after them. Write: Name: test1 15, test2 10, group 30, project 15, exam 80.` };
    }
  } else {
    const spec = parseMarkSpec(text);
    const hasKeyword = spec.test1 !== undefined || spec.test2 !== undefined || spec.group !== undefined || spec.project !== undefined || spec.exam !== undefined;
    if (!hasKeyword) {
      return {
        handled: true,
        reply:
          "Give the marks in the command. For one pupil: 'Name: test1 15, test2 10, group 30, project 15, exam 80'. For the same marks for the whole class: 'test1 15, test2 10, group 30, project 15, exam 80 for all pupils'.",
      };
    }
    for (const pupil of pupils) {
      const existing = db.sba.find((s) => s.studentId === pupil.id && s.subjectId === subject.id && s.term === term);
      const built = specToRecord(pupil.id, spec, existing);
      if (typeof built === "string") return { handled: true, reply: `${pupil.name}: ${built}` };
      changes.push({ studentId: pupil.id, name: pupil.name, record: built, total: finalTotal(built) });
    }
  }

  const ids = new Set(changes.map((c) => c.studentId));
  const fresh = changes.map((c) => c.record);
  const next: DB = {
    ...db,
    sba: [
      ...db.sba.filter((s) => !(s.subjectId === subject.id && s.term === term && ids.has(s.studentId))),
      ...fresh,
    ],
  };
  const lines = changes
    .slice(0, 25)
    .map((c) => `- ${c.name}: SBA ${fmt(c.record.classScore)}, exam ${fmt(c.record.examScore)}, total ${fmt(c.total)}, grade ${grade(c.total).grade}`);
  const extra = changes.length > 25 ? `\n... and ${changes.length - 25} more pupils.` : "";
  return {
    handled: true,
    next,
    reply: `SBA saved for ${changes.length} ${changes.length === 1 ? "pupil" : "pupils"} in ${classroom.name} · ${subject.name} · Term ${term}.\n${lines.join("\n")}${extra}`,
  };
}

/* ---------------- Report sheet score command ---------------- */

function runReportCommand(db: DB, user: User, text: string): CommandOutcome {
  const scope = user.role === "teacher" ? teacherClasses(db, user) : undefined;
  const classroom = resolveClass(db, text, scope);
  if (!classroom) {
    return { handled: true, reply: "I could not find that class. Write the class name like Primary 4A, KG 1A or Basic 8B." };
  }
  const subject = resolveSubject(db, classroom.id, text);
  if (!subject) {
    return { handled: true, reply: `I could not find a subject for ${classroom.name} in that command. Write the subject name like English Language or Mathematics.` };
  }
  const term = parseTerm(db, text) ?? db.school.term;
  if (term !== db.school.term) {
    return { handled: true, reply: `Report scores for Term ${term} are locked. Only Term ${db.school.term} can be changed now.` };
  }
  const denied = canEdit(db, user, classroom.id, subject.id);
  if (denied) return { handled: true, reply: denied };
  const pupils = studentsInClass(db, classroom.id);
  if (!pupils.length) return { handled: true, reply: `There are no active pupils in ${classroom.name}.` };
  const isKg = classroom.level === "KG";
  const hay = norm(text);
  const hits = pupilMentions(db, classroom.id, text);
  const changes: { studentId: string; name: string; record: Score; total: number }[] = [];

  const specToScore = (studentId: string, spec: MarkSpec): Score | string => {
    if (isKg) {
      const classwork = spec.classwork ?? spec.score;
      const exam = spec.exam;
      if (classwork === undefined && exam === undefined) return "Give classwork and exam marks (each 0 to 50).";
      const cw = classwork ?? 0;
      const ex = exam ?? 0;
      if (cw < 0 || cw > 50) return "Classwork must be from 0 to 50.";
      if (ex < 0 || ex > 50) return "Exam must be from 0 to 50.";
      const total = round1(cw + ex);
      return { studentId, subjectId: subject.id, term, classwork: cw, exam: ex, score: total };
    }
    const score = spec.score;
    if (score === undefined) return "Give the mark, for example 'Kofi Mensah: 75' or 'all pupils 70'.";
    if (score < 0 || score > 100) return "The score must be from 0 to 100.";
    return { studentId, subjectId: subject.id, term, score };
  };

  if (hits.length) {
    for (const seg of segmentsFor(hits, hay)) {
      const pupil = pupils.find((p) => p.id === seg.pupilId);
      if (!pupil) continue;
      let spec = parseMarkSpec(seg.text);
      if (spec.score === undefined && spec.classwork === undefined && spec.exam === undefined) {
        const nums = plainNumbers(seg.text);
        if (isKg && nums.length >= 2) spec = { classwork: nums[0], exam: nums[1] };
        else if (!isKg && nums.length >= 1) spec = { score: nums[0] };
        else if (isKg && nums.length === 1) spec = { exam: nums[0], classwork: 0 };
      }
      const built = specToScore(pupil.id, spec);
      if (typeof built === "string") return { handled: true, reply: `${pupil.name}: ${built}` };
      changes.push({ studentId: pupil.id, name: pupil.name, record: built, total: built.score });
    }
  } else {
    const spec = parseMarkSpec(text);
    if (spec.score === undefined && spec.classwork === undefined && spec.exam === undefined) {
      const all = text.match(/\ball pupils?\b[^0-9]*(\d+(?:\.\d+)?)(?:\D+(\d+(?:\.\d+)?))?/i);
      if (all) {
        if (isKg && all[2] !== undefined) {
          spec.classwork = Number(all[1]);
          spec.exam = Number(all[2]);
        } else if (!isKg) {
          spec.score = Number(all[1]);
        }
      }
    }
    if (spec.score === undefined && spec.classwork === undefined && spec.exam === undefined) {
      return { handled: true, reply: "Give the mark for the whole class, for example 'all pupils 70' or 'score 70'." };
    }
    for (const pupil of pupils) {
      const built = specToScore(pupil.id, spec);
      if (typeof built === "string") return { handled: true, reply: `${pupil.name}: ${built}` };
      changes.push({ studentId: pupil.id, name: pupil.name, record: built, total: built.score });
    }
  }
  if (!changes.length) {
    return { handled: true, reply: "No pupil names or class marks were found in that command." };
  }
  const ids = new Set(changes.map((c) => c.studentId));
  const next: DB = {
    ...db,
    scores: [
      ...db.scores.filter((s) => !(s.subjectId === subject.id && s.term === term && ids.has(s.studentId))),
      ...changes.map((c) => c.record),
    ],
  };
  const lines = changes
    .slice(0, 25)
    .map((c) => `- ${c.name}: ${fmt(c.total)} (grade ${grade(c.total).grade})`);
  const extra = changes.length > 25 ? `\n... and ${changes.length - 25} more pupils.` : "";
  return {
    handled: true,
    next,
    reply: `Report sheet scores saved for ${changes.length} ${changes.length === 1 ? "pupil" : "pupils"} in ${classroom.name} · ${subject.name} · Term ${term}.\n${lines.join("\n")}${extra}`,
  };
}

/* ---------------- Command entry point ---------------- */

export function runShacomputecCommand(db: DB, user: User, input: string): CommandOutcome {
  const text = input.trim();
  if (!text) return { handled: false, reply: "" };
  // A question stays a question; it is not a data command.
  if (/^\s*(how|what|why|when|where|who|which|explain|define|describe|tell me)\b/i.test(text)) {
    return { handled: false, reply: "" };
  }
  const action = /\b(fill|save|enter|set|record|update|put|upload|write)\b/i.test(text);
  if (!action) return { handled: false, reply: "" };
  const sbaWords = /\bsba\b|\btest\s*1\b|\btest\s*2\b|\bgroup\s*work\b|\bproject\b/i.test(text);
  const reportWords = /\breport\b|\bscore(s)?\b|\bmarks?\b/i.test(text);
  const commandStart = /\b(fill|save|enter|record|update|upload|set)\b\s+(the\s+)?(sba|report|scores?|marks?)/i.test(text);
  if (sbaWords && (commandStart || /\bsba\b/i.test(text))) return runSbaCommand(db, user, text);
  if (reportWords && (commandStart || /\ball pupils?\b/i.test(text))) return runReportCommand(db, user, text);
  if (/\b(report sheet|report card|scores?)\b/i.test(text) && /\b(for|of)\b/i.test(text) && resolveClass(db, text, user.role === "teacher" ? teacherClasses(db, user) : undefined)) {
    return runReportCommand(db, user, text);
  }
  return { handled: false, reply: "" };
}

/* ---------------- Offline calculator ---------------- */

function evalMathExpression(raw: string): number | null {
  const s = raw
    .replace(/[×]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/[−]/g, "-")
    .replace(/,/g, "")
    .replace(/\s+/g, "");
  if (!s || !/^[0-9+\-*/().%^]+$/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  function parseExpr(): number {
    let value = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = s[i++];
      const right = parseTerm();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }
  function parseTerm(): number {
    let value = parsePower();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = s[i++];
      const right = parsePower();
      value = op === "*" ? value * right : op === "/" ? value / right : value % right;
    }
    return value;
  }
  function parsePower(): number {
    let value = parseFactor();
    if (peek() === "^") {
      i++;
      value = Math.pow(value, parseFactor());
    }
    return value;
  }
  function parseFactor(): number {
    if (peek() === "(") {
      i++;
      const value = parseExpr();
      if (peek() !== ")") throw new Error("bad");
      i++;
      return value;
    }
    if (peek() === "-") {
      i++;
      return -parseFactor();
    }
    const start = i;
    while (i < s.length && /[0-9.]/.test(s[i])) i++;
    if (start === i) throw new Error("bad");
    return Number(s.slice(start, i));
  }
  try {
    const value = parseExpr();
    if (i !== s.length || !Number.isFinite(value)) return null;
    return value;
  } catch {
    return null;
  }
}

/* ---------------- Mini encyclopedia and dictionary ---------------- */

const KNOWLEDGE: { keys: string[]; text: string }[] = [
  { keys: ["bece", "basic education certificate examination"], text: "BECE means Basic Education Certificate Examination. Basic 9 (JHS 3) pupils in Ghana write it. Each paper is graded 1 (best) to 9 (fail). The aggregate is the four core subjects (English, Mathematics, Science, Social Studies) plus the two best elective grades. A lower aggregate is better. A pupil with an aggregate from 6 to 24 passes for placement." },
  { keys: ["waec", "west african examinations council"], text: "WAEC means West African Examinations Council. It sets and marks the BECE and the WASSCE in Ghana and other West African countries." },
  { keys: ["ges", "ghana education service"], text: "GES means Ghana Education Service. It runs public basic and second-cycle schools in Ghana, sets the curriculum and gives posting and promotion rules for teachers." },
  { keys: ["sba", "school based assessment", "school-based assessment"], text: "SBA means School-Based Assessment. It is the class mark a teacher records during the term. In this app the SBA is out of 100: Test 1 (20), Test 2 (20), Group Work (40) and Project (20). The SBA is scaled to 50% and the exam to 50% to give the total mark." },
  { keys: ["aggregate", "best 6", "best six", "4c+2e", "agg 4c+2e"], text: "The BECE aggregate adds the four core grades (English, Mathematics, Science, Social Studies) and the two best elective grades. A lower number is better. Best 6 adds the six best grades. Zero means there are not enough grades yet." },
  { keys: ["fraction", "fractions"], text: "A fraction shows part of a whole, like 1/2 or 3/4. The top number is the numerator and the bottom number is the denominator. To add fractions, first make the denominators the same." },
  { keys: ["percentage", "percent", "percentages"], text: "A percentage is a part out of 100. To find a percentage of a number, divide by 100 and multiply. Example: 15% of 300 = 0.15 × 300 = 45." },
  { keys: ["prime number", "prime numbers"], text: "A prime number has only two factors: 1 and itself. The first prime numbers are 2, 3, 5, 7, 11, 13, 17, 19, 23 and 29. One is not a prime number." },
  { keys: ["photosynthesis"], text: "Photosynthesis is the way green plants make their own food. The leaf uses sunlight, water from the roots and carbon dioxide from the air to make glucose. Oxygen is given out." },
  { keys: ["water cycle"], text: "The water cycle is the way water moves between the earth and the air. The sun warms water and it evaporates. The vapour rises, cools and condenses into clouds. Then it falls as rain and returns to rivers and the sea." },
  { keys: ["solar system"], text: "The solar system is the sun and the objects that move around it. Eight planets go around the sun: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus and Neptune." },
  { keys: ["gravity"], text: "Gravity is a force that pulls objects toward each other. The earth's gravity pulls people and things down to the ground. It keeps the moon in orbit around the earth." },
  { keys: ["force"], text: "A force is a push or a pull. It can start or stop a thing, make it move faster or slower, or change its direction or shape. Force is measured in newtons (N)." },
  { keys: ["noun"], text: "A noun is a name of a person, place, thing or idea. Examples: teacher, Accra, book and honesty. A common noun is general, like 'city'. A proper noun is a special name, like 'Kumasi', and starts with a capital letter." },
  { keys: ["verb"], text: "A verb is a word that shows an action or a state. Examples: run, write, eat and be. The verb of a sentence usually comes after the subject." },
  { keys: ["adjective"], text: "An adjective describes a noun. It tells you more about the person or thing. Examples: a tall boy, a red bag, a happy child." },
  { keys: ["adverb"], text: "An adverb tells you more about a verb, an adjective or another adverb. It often ends in -ly. Examples: She sings sweetly. He ran fast." },
  { keys: ["sentence"], text: "A sentence is a group of words that makes complete sense. It starts with a capital letter and ends with a full stop, a question mark or an exclamation mark. It has a subject and a verb." },
  { keys: ["ghana"], text: "Ghana is a country in West Africa. Its capital is Accra. The official language is English, and many Ghanaian languages are spoken, such as Akan (Twi), Ewe, Ga and Dagbani. Ghana has sixteen regions." },
  { keys: ["africa"], text: "Africa is the second largest continent by land size and has the second largest population. It has 54 countries. Its largest country by land is Algeria, and its capital cities include Accra (Ghana), Abuja (Nigeria) and Nairobi (Kenya)." },
  { keys: ["malaria"], text: "Malaria is a disease caused by a parasite that spreads through the bite of an infected female Anopheles mosquito. It brings fever, chills and headache. Sleep under a treated mosquito net and clear standing water to prevent it." },
  { keys: ["hygiene", "personal hygiene"], text: "Hygiene means keeping the body and surroundings clean to prevent sickness. Wash your hands with soap and water after using the toilet and before eating. Bathe daily, brush your teeth and keep food covered." },
  { keys: ["balanced diet"], text: "A balanced diet has the right amount of food from all food groups: body-building foods (protein), energy-giving foods (carbohydrates and fats), body-protecting foods (vitamins and minerals) and water." },
  { keys: ["lesson plan"], text: "A lesson plan is a short guide a teacher writes before a lesson. It states the topic, objectives, materials, steps (starter, main teaching, activity and assessment) and homework." },
  { keys: ["scheme of work"], text: "A scheme of work is the plan of topics for a term or year. It lists the weeks, topics, objectives and teaching materials in order." },
  { keys: ["kindergarten", "kg"], text: "Kindergarten (KG) is the first stage of basic school for young children. In this app KG has classwork and exam marks, each out of 50, and no written SBA paper." },
  { keys: ["jhs", "junior high school", "basic 7", "basic 8", "basic 9"], text: "JHS means Junior High School. The classes are now called Basic 7, Basic 8 and Basic 9. Basic 9 pupils write the BECE." },
  { keys: ["ict", "computing"], text: "ICT means Information and Communication Technology. In the curriculum it is now called Computing. It covers basic computer use, typing, files, safe internet use and simple problem solving with digital tools." },
  { keys: ["capital of ghana", "accra"], text: "Accra is the capital city of Ghana. It is on the coast of the Gulf of Guinea in the Greater Accra Region." },
  { keys: ["pi", "π"], text: "Pi (π) is the ratio of a circle's circumference to its diameter. It is about 3.14159. Circumference = 2πr, and area of a circle = πr²." },
];

function answerKnowledge(text: string): string | null {
  const hay = ` ${norm(text)} `;
  const sorted = [...KNOWLEDGE].sort((a, b) => Math.max(...b.keys.map((k) => k.length)) - Math.max(...a.keys.map((k) => k.length)));
  for (const entry of sorted) {
    for (const key of entry.keys) {
      if (containsWord(hay, key)) return entry.text;
    }
  }
  return null;
}

/* ---------------- Offline school answers ---------------- */

function scopeClasses(db: DB, user: User): SchoolClass[] {
  return user.role === "teacher" ? teacherClasses(db, user) : db.classes;
}

function findPupil(db: DB, text: string, scope: SchoolClass[]) {
  const hay = norm(text);
  const ids = new Set(scope.map((c) => c.id));
  const pool = db.students.filter((s) => ids.has(s.classId));
  let best: { student: (typeof pool)[number]; len: number } | undefined;
  for (const s of pool) {
    const keys = [norm(s.name), norm(s.admissionNo)];
    for (const key of keys) {
      if (containsWord(hay, key) && (!best || key.length > best.len)) best = { student: s, len: key.length };
    }
  }
  if (best) return best.student;
  const firstCounts = new Map<string, number>();
  for (const s of pool) {
    const first = norm(s.name.split(" ")[0]);
    firstCounts.set(first, (firstCounts.get(first) ?? 0) + 1);
  }
  for (const s of pool) {
    const first = norm(s.name.split(" ")[0]);
    if ((firstCounts.get(first) ?? 0) === 1 && first.length > 2 && containsWord(hay, first)) return s;
  }
  return undefined;
}

function schoolAnswer(db: DB, user: User, text: string): string | null {
  const hay = norm(text);
  if (/\b(date|today)\b/.test(hay) || /\bwhat day\b/.test(hay)) {
    const today = new Date();
    return `Today is ${today.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} (${today.toISOString().slice(0, 10)}).`;
  }
  if (/\btime\b/.test(hay)) {
    return `The time on this device is ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`;
  }
  if (/\bhow many (pupils|students|learners)\b/.test(hay)) {
    const scope = scopeClasses(db, user);
    const ids = new Set(scope.map((c) => c.id));
    const list = db.students.filter((s) => ids.has(s.classId) && s.active);
    const girls = list.filter((s) => s.gender === "F").length;
    const boys = list.filter((s) => s.gender === "M").length;
    return `There are ${list.length} active pupils in ${user.role === "teacher" ? "your classes" : "the school"}: ${girls} girls and ${boys} boys.`;
  }
  if (/\bhow many (classes|classrooms)\b/.test(hay)) {
    const scope = scopeClasses(db, user);
    return `There are ${scope.length} classes in ${user.role === "teacher" ? "your classes" : "the school"}.`;
  }
  if (/\bhow many (teachers|staff)\b/.test(hay)) {
    return `There are ${db.teachers.length} teachers on record.`;
  }
  if (/\bhow many subjects\b/.test(hay)) {
    return `The school offers ${db.subjects.length} subjects in this list. One class takes only the subjects for its level.`;
  }
  if (/\battendance\b/.test(hay)) {
    const classroom = resolveClass(db, text, scopeClasses(db, user));
    if (classroom) {
      const pupils = studentsInClass(db, classroom.id);
      const rate = attendanceRate(db, pupils.map((p) => p.id));
      return `Attendance for ${classroom.name} is ${rate.toFixed(1)}% of marked days for ${pupils.length} pupils.`;
    }
    const scope = scopeClasses(db, user);
    const ids = new Set(scope.map((c) => c.id));
    const pupils = db.students.filter((s) => ids.has(s.classId) && s.active);
    const rate = attendanceRate(db, pupils.map((p) => p.id));
    return `Attendance is ${rate.toFixed(1)}% of marked days for ${pupils.length} active pupils.`;
  }
  if (/\b(fees?|balance|owing|owed|paid)\b/.test(hay)) {
    const pupil = findPupil(db, text, scopeClasses(db, user));
    if (pupil) {
      if (user.role === "teacher") return "Fee records are open to the administrator and the head teacher.";
      const balance = balanceFor(db, pupil, db.school.term);
      const cls = classNameById(db, pupil.classId, "Class");
      return `${pupil.name} (${cls}) has a balance of GHS ${balance.toFixed(2)} for Term ${db.school.term}.`;
    }
    if (/\b(collected|expected|total|school)\b/.test(hay)) {
      if (user.role === "teacher") return "Fee totals are open to the administrator and the head teacher.";
      const collected = collectedFor(db, db.school.term);
      const expected = expectedFor(db, db.school.term);
      return `For Term ${db.school.term}, fees collected are GHS ${collected.toFixed(2)} of GHS ${expected.toFixed(2)} expected.`;
    }
  }

  const pupil = findPupil(db, text, scopeClasses(db, user));
  if (pupil && /\b(score|scores|mark|marks|result|results|average|report|position)\b/.test(hay)) {
    const cls = classNameById(db, pupil.classId, "Class");
    const subject = resolveSubject(db, pupil.classId, text);
    if (subject) {
      const parts = sbaParts(db, pupil.id, subject.id, db.school.term);
      if (!parts.total) return `${pupil.name} (${cls}) has no ${subject.name} mark for Term ${db.school.term} yet.`;
      const g = grade(parts.total);
      return `${pupil.name} (${cls}) has ${parts.total.toFixed(1)} in ${subject.name} for Term ${db.school.term}. SBA ${parts.sba50.toFixed(1)}, exam ${parts.exam50.toFixed(1)}. Grade ${g.grade} (${g.remark}).`;
    }
    const subjects = subjectsForClass(db, pupil.classId);
    const rows = subjects
      .map((s) => ({ s, parts: sbaParts(db, pupil.id, s.id, db.school.term) }))
      .filter((r) => r.parts.total > 0);
    if (!rows.length) return `${pupil.name} (${cls}) has no marks recorded for Term ${db.school.term} yet.`;
    const avg = rows.reduce((sum, r) => sum + r.parts.total, 0) / rows.length;
    return `${pupil.name} (${cls}) has ${rows.length} subject marks in Term ${db.school.term}. Average ${avg.toFixed(1)}. Ask for one subject to see that mark, for example "score of ${pupil.name} in Mathematics".`;
  }
  return null;
}

/* ---------------- General offline answer ---------------- */

export function localAnswer(db: DB, user: User, input: string): string {
  const text = input.trim();
  const hay = norm(text);

  // Percent of a number.
  const pct = hay.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*of\s*(\d+(?:\.\d+)?)/);
  if (pct) {
    const value = (Number(pct[1]) / 100) * Number(pct[2]);
    return `${pct[1]}% of ${pct[2]} is ${fmt(Math.round(value * 100000) / 100000)}.`;
  }

  // Plain arithmetic. Only numbers and operators reach the parser.
  const mathText = hay
    .replace(/^(what is|what's|calculate|solve|compute|find|evaluate)\b/, "")
    .replace(/[?=]/g, "")
    .trim();
  if (/^[0-9+\-*/().%^\s]+$/.test(mathText) && /\d/.test(mathText) && /[+\-*/%^]/.test(mathText)) {
    const value = evalMathExpression(mathText);
    if (value !== null) return `${mathText.replace(/\s+/g, " ")} = ${fmt(Math.round(value * 1000000) / 1000000)}.`;
  }

  const known = answerKnowledge(text);
  if (known) return known;

  const school = schoolAnswer(db, user, text);
  if (school) return school;

  return [
    "I do not have that answer in my offline notes.",
    "I can always do these without the internet:",
    "- School commands: fill SBA scores and report-sheet scores for a class or for named pupils.",
    "- School facts: pupil counts, class counts, attendance, fees and a pupil's scores.",
    "- Maths, percentages, dates and a small dictionary of school and general topics.",
    "For any other question, open \"Your own AI key (optional)\" on the right and save an OpenAI-compatible key, model and address, or ask the developer to connect live AI on the server. Free AI gives every user 2 hours every day on each device. Then I can answer general questions like an encyclopedia.",
  ].join("\n");
}

/** A quick sample command list for the page. */
export function exampleCommands(db: DB): string[] {
  const firstClass = db.classes.find((c) => c.level !== "KG") ?? db.classes[0];
  const className = firstClass?.name ?? "Primary 4A";
  const pupil = firstClass ? studentsInClass(db, firstClass.id)[0]?.name : undefined;
  const name = pupil ?? "Kofi Mensah";
  return [
    `Fill SBA for ${className} English term ${db.school.term}: ${name} 15 10 30 15 80`,
    `Fill report sheet for ${className} English term ${db.school.term}: all pupils 70`,
    "What is 15% of 300?",
    "What is the BECE aggregate?",
    "How many pupils are in the school?",
  ];
}
