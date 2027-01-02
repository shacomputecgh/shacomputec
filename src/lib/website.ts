import type { ClassLevel, DB, School, SchoolLevel, SubjectBand, WebsiteLeader, WebsitePhoto, WebsiteSettings } from "./types";
import { apiUrl } from "./purchase";

/** School level: basic (KG to Basic 9) or shs (SHS 1 to 3). */
export type { SchoolLevel };

/** Public website data. It holds only public school facts, never school records. */
export interface PublicSiteData {
  school: { name: string; motto: string; logo?: string };
  website: WebsiteSettings;
  level: SchoolLevel;
  stats: { students: number; teachers: number; classes: number };
  /** Counts for each level, so a Basic or SHS preview shows its own numbers. */
  statsByLevel?: Record<SchoolLevel, { students: number; teachers: number; classes: number }>;
  levels: { level: ClassLevel; label: string; classes: string[]; subjects: string[] }[];
  notices: { title: string; body: string; date: string }[];
  events: { title: string; date: string; kind: string; note: string }[];
  clubs: string[];
  staff: { name: string; role: string }[];
  updatedAt?: string;
}

export interface PublishResult {
  ok: boolean;
  error?: string;
  updatedAt?: string;
  status?: number;
}

const SITE_PUBLISH_URL = apiUrl("site-publish");
const SITE_GET_URL = apiUrl("site-get");
const KEY_STORE = "shacomputec.website.key.v1";

/** Starter words for a Basic School or a Senior High School website. */
export function starterCopyForLevel(
  level: SchoolLevel,
  schoolName: string
): Pick<WebsiteSettings, "headline" | "welcome" | "about" | "admissions"> {
  if (level === "shs") {
    return {
      headline: "Preparing every student for the future.",
      welcome: "Welcome to our Senior High School. We teach every student with care and prepare them for the WASSCE and the next step in life.",
      about: `${schoolName} is a Senior High School in Ghana. We follow the national SHS curriculum and help every student grow in knowledge, character and service.`,
      admissions: "Visit the school office to ask about admission into SHS 1.",
    };
  }
  return {
    headline: "A strong start for every child.",
    welcome: "Welcome to our school. We teach every child with care and help them do well.",
    about: `${schoolName} is a school in Ghana. We follow the national curriculum and help every learner grow in knowledge, character and service.`,
    admissions: "Visit the school office to ask about admission.",
  };
}

/** Default website content when a school has no settings. */
export function defaultWebsiteSettings(school: School): WebsiteSettings {
  const level: SchoolLevel = school.level === "shs" ? "shs" : "basic";
  return {
    slug: slugify(school.name) || "school",
    published: false,
    level,
    tagline: school.motto || "Knowledge, Discipline, Service",
    ...starterCopyForLevel(level, school.name),
    history: "",
    mission: "",
    vision: "",
    values: "",
    hours: "",
    facebook: "",
    instagram: "",
    whatsapp: "",
    gallery: [],
    leaders: [],
    headName: "",
    headMessage: "",
    email: "",
    phone: school.phone || "",
    address: school.address || "",
    showNotices: true,
    showEvents: true,
    showGallery: true,
    showStaff: false,
  };
}

/** Turn any text into the address part of a public website link. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** The website origin for the public link. The desktop app uses the live site. */
export function publicSiteOrigin(): string {
  const desktop = Boolean((window as unknown as { shacomputecDesktop?: unknown }).shacomputecDesktop);
  const configured = (import.meta.env.VITE_LICENSE_API_URL as string | undefined)?.trim() || "";
  if (desktop && /^https?:\/\//i.test(configured)) {
    try {
      return new URL(configured).origin;
    } catch {
      // Use the page address below.
    }
  }
  return window.location.origin;
}

/** Full public link for one school website. */
export function publicSiteUrl(slug: string): string {
  const clean = slugify(slug) || "school";
  return `${publicSiteOrigin()}/site/${clean}`;
}

const LEVEL_LABELS: Record<ClassLevel, string> = {
  KG: "Kindergarten",
  Primary: "Primary School",
  Basic: "Basic 7-9",
  SHS: "Senior High School",
};

const LEVEL_BANDS: Record<ClassLevel, SubjectBand[]> = {
  KG: ["KG"],
  Primary: ["Lower Primary", "Upper Primary"],
  Basic: ["Basic"],
  SHS: ["SHS"],
};

/** Old website data can use JHS for Basic 7-9. */
function publicClassLevel(value: unknown): ClassLevel {
  if (value === "KG") return "KG";
  if (value === "Primary") return "Primary";
  if (value === "Basic" || value === "JHS") return "Basic";
  if (value === "SHS") return "SHS";
  return "Primary";
}

/** A photo URL that is safe to show: a data URL or a web link. */
function photoUrl(value: unknown): string {
  const src = typeof value === "string" ? value.trim() : "";
  return src.startsWith("data:image/") || /^https?:\/\//i.test(src) ? src : "";
}

/** Clean the gallery photos that come from the school records or the server. */
function cleanPhotos(raw: unknown): WebsitePhoto[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({ src: photoUrl(item.src), caption: text(item.caption) }))
    .filter((item) => item.src.length > 0)
    .slice(0, 8);
}

/** Clean the leadership list. */
function cleanLeaders(raw: unknown): WebsiteLeader[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({ name: text(item.name).slice(0, 80), role: text(item.role).slice(0, 80), note: text(item.note).slice(0, 240) || undefined }))
    .filter((item) => item.name.length > 0 && item.role.length > 0)
    .slice(0, 12);
}

/** Build the public website data from the school records. Only counts and public text are included. */
export function buildPublicSite(db: DB): PublicSiteData {
  const website: WebsiteSettings = { ...defaultWebsiteSettings(db.school), ...(db.website ?? {}) };
  const level: SchoolLevel = website.level === "shs" ? "shs" : "basic";
  const classesFor = (which: SchoolLevel) => db.classes.filter((c) => (which === "shs" ? c.level === "SHS" : c.level !== "SHS"));
  const subjectsFor = (which: SchoolLevel) =>
    db.subjects.filter((s) => {
      if (!s.bands || s.bands.length === 0) return true;
      return which === "shs" ? s.bands.includes("SHS") : s.bands.some((b) => b !== "SHS");
    });
  const statsFor = (which: SchoolLevel) => {
    const classIds = new Set(classesFor(which).map((c) => c.id));
    const subjectIds = new Set(subjectsFor(which).map((s) => s.id));
    const students = db.students.filter((s) => s.active && classIds.has(s.classId)).length;
    const teachers = db.teachers.filter((t) => {
      const hasClass = t.classIds.some((id) => classIds.has(id));
      const hasSubject = t.subjectIds.some((id) => subjectIds.has(id));
      const unassigned = t.classIds.length === 0 && t.subjectIds.length === 0;
      return hasClass || hasSubject || unassigned;
    }).length;
    return { students, teachers, classes: classIds.size };
  };
  const statsByLevel = { basic: statsFor("basic"), shs: statsFor("shs") };
  const order: ClassLevel[] = ["KG", "Primary", "Basic", "SHS"];
  const levels = order.map((band) => {
    const classes = db.classes.filter((c) => c.level === band);
    const names = Array.from(new Set(classes.map((c) => c.name))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const bands = LEVEL_BANDS[band];
    const subjects = db.subjects
      .filter((s) => !s.bands || s.bands.some((b) => bands.includes(b)))
      .map((s) => s.name);
    return { level: band, label: LEVEL_LABELS[band], classes: names, subjects };
  });
  const today = new Date().toISOString().slice(0, 10);
  const notices = website.showNotices
    ? [...db.notices]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 4)
        .map((n) => ({ title: n.title, body: n.body, date: n.date }))
    : [];
  const events = website.showEvents
    ? [...db.events]
        .filter((e) => e.date >= today)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 4)
        .map((e) => ({ title: e.title, date: e.date, kind: e.kind, note: e.note }))
    : [];
  const clubs = Array.from(new Set((db.clubs ?? []).map((c) => c.name).filter(Boolean))).slice(0, 12);
  const levelClassIds = new Set(classesFor(level).map((c) => c.id));
  const levelSubjects = subjectsFor(level);
  const levelSubjectIds = new Set(levelSubjects.map((s) => s.id));
  const staff = website.showStaff
    ? db.teachers
        .filter((t) => {
          const hasClass = t.classIds.some((id) => levelClassIds.has(id));
          const hasSubject = t.subjectIds.some((id) => levelSubjectIds.has(id));
          const unassigned = t.classIds.length === 0 && t.subjectIds.length === 0;
          return hasClass || hasSubject || unassigned;
        })
        .slice(0, 40)
        .map((t) => {
          const subjects = levelSubjects
            .filter((s) => t.subjectIds.includes(s.id))
            .map((s) => s.name)
            .slice(0, 2)
            .join(", ");
          return { name: t.name, role: subjects ? `Teacher · ${subjects}` : "Teacher" };
        })
    : [];
  const logo = photoUrl(db.school.logo) && (db.school.logo ?? "").length < 150000 ? db.school.logo : undefined;
  const heroImage = photoUrl(website.heroImage) || undefined;
  return {
    school: { name: db.school.name, motto: db.school.motto, logo },
    website: {
      ...website,
      level,
      heroImage,
      gallery: cleanPhotos(website.gallery),
      leaders: cleanLeaders(website.leaders),
    },
    level,
    stats: statsByLevel[level],
    statsByLevel,
    levels,
    notices,
    events,
    clubs,
    staff,
    updatedAt: new Date().toISOString(),
  };
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

/** Check the website data that comes from the server before the page shows it. */
export function parsePublicSite(raw: unknown): PublicSiteData | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const school = r.school as Record<string, unknown> | undefined;
  const site = r.website as Record<string, unknown> | undefined;
  if (!school || typeof school !== "object" || typeof school.name !== "string") return null;
  if (!site || typeof site !== "object") return null;
  const stats = (r.stats as Record<string, unknown> | undefined) ?? {};
  const levelsRaw = Array.isArray(r.levels) ? r.levels : [];
  const levels = levelsRaw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      level: publicClassLevel(item.level),
      label: text(item.label, "Classes"),
      classes: Array.isArray(item.classes) ? item.classes.filter((x): x is string => typeof x === "string") : [],
      subjects: Array.isArray(item.subjects) ? item.subjects.filter((x): x is string => typeof x === "string") : [],
    }));
  const notices = (Array.isArray(r.notices) ? r.notices : [])
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({ title: text(item.title), body: text(item.body), date: text(item.date) }));
  const events = (Array.isArray(r.events) ? r.events : [])
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({ title: text(item.title), date: text(item.date), kind: text(item.kind), note: text(item.note) }));
  const base = defaultWebsiteSettings({
    name: school.name,
    motto: text(school.motto),
    address: "",
    phone: "",
    academicYear: "",
    term: 1,
  });
  const level: SchoolLevel = site.level === "shs" || r.level === "shs" ? "shs" : "basic";
  // One website shows one level: SHS pages never carry KG, Primary or Basic classes.
  const levelCards = levels.filter((item) => (level === "shs" ? item.level === "SHS" : item.level !== "SHS"));
  const readStats = (value: unknown) => {
    const item = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    return { students: Number(item.students) || 0, teachers: Number(item.teachers) || 0, classes: Number(item.classes) || 0 };
  };
  const rawByLevel = (r.statsByLevel && typeof r.statsByLevel === "object" ? r.statsByLevel : null) as Record<string, unknown> | null;
  const statsByLevel = rawByLevel ? { basic: readStats(rawByLevel.basic), shs: readStats(rawByLevel.shs) } : undefined;
  const website: WebsiteSettings = {
    ...base,
    slug: text(site.slug, base.slug),
    published: site.published !== false,
    level,
    tagline: text(site.tagline),
    headline: text(site.headline),
    welcome: text(site.welcome),
    about: text(site.about),
    history: text(site.history),
    mission: text(site.mission),
    vision: text(site.vision),
    values: text(site.values),
    hours: text(site.hours),
    facebook: text(site.facebook),
    instagram: text(site.instagram),
    whatsapp: text(site.whatsapp),
    heroImage: photoUrl(site.heroImage) || undefined,
    gallery: cleanPhotos(site.gallery),
    leaders: cleanLeaders(site.leaders),
    headName: text(site.headName),
    headMessage: text(site.headMessage),
    admissions: text(site.admissions),
    email: text(site.email),
    phone: text(site.phone),
    address: text(site.address),
    showNotices: site.showNotices !== false,
    showEvents: site.showEvents !== false,
    showGallery: site.showGallery !== false,
    showStaff: site.showStaff === true,
    updatedAt: text(site.updatedAt) || undefined,
  };
  const clubs = (Array.isArray(r.clubs) ? r.clubs : []).filter((x): x is string => typeof x === "string").slice(0, 12);
  const staff = (Array.isArray(r.staff) ? r.staff : [])
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({ name: text(item.name), role: text(item.role) }))
    .filter((item) => item.name.length > 0)
    .slice(0, 40);
  return {
    school: { name: school.name, motto: text(school.motto), logo: text(school.logo) || undefined },
    website,
    level,
    stats: readStats(stats),
    statsByLevel,
    levels: levelCards,
    notices,
    events,
    clubs,
    staff,
    updatedAt: text(r.updatedAt) || undefined,
  };
}

function readKeys(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY_STORE) || "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const keys: Record<string, string> = {};
    for (const [slug, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string" && value) keys[slug] = value;
    }
    return keys;
  } catch {
    return {};
  }
}

function publishKeyFor(slug: string): { key: string; fresh: boolean } {
  const keys = readKeys();
  if (keys[slug]) return { key: keys[slug], fresh: false };
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const key = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  keys[slug] = key;
  try {
    localStorage.setItem(KEY_STORE, JSON.stringify(keys));
  } catch {
    // The key stays in memory for this session.
  }
  return { key, fresh: true };
}

/** Remove a publish key that the server no longer accepts for this website address. */
export function clearPublishKey(slug: string): void {
  const clean = slugify(slug);
  const keys = readKeys();
  if (!clean || !keys[clean]) return;
  delete keys[clean];
  try {
    localStorage.setItem(KEY_STORE, JSON.stringify(keys));
  } catch {
    // Nothing else to do in this browser.
  }
}

/** The publish key kept in this browser for one website address, if any. */
export function getPublishKey(slug: string): string {
  const clean = slugify(slug);
  if (!clean) return "";
  return readKeys()[clean] || "";
}

/** Keep a publish key from another browser so this browser can update the website again. */
export function setPublishKey(slug: string, key: string): boolean {
  const clean = slugify(slug);
  const value = key.trim().toLowerCase();
  if (!clean || !/^[a-f0-9]{16,128}$/.test(value)) return false;
  const keys = readKeys();
  keys[clean] = value;
  try {
    localStorage.setItem(KEY_STORE, JSON.stringify(keys));
    return true;
  } catch {
    return false;
  }
}

/**
 * Publish the school website on the server so anyone with the link can open it.
 * The first publish claims the address with a private key kept in this browser.
 */
async function fetchTimed(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function publishWebsite(data: PublicSiteData): Promise<PublishResult> {
  const slug = slugify(data.website.slug);
  if (slug.length < 2) return { ok: false, error: "Enter a website address with at least 2 letters or numbers." };
  const { key, fresh } = publishKeyFor(slug);
  try {
    const response = await fetchTimed(SITE_PUBLISH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, key, site: { ...data, website: { ...data.website, slug, published: true } } }),
    }, 15000);
    const json = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; updatedAt?: string } | null;
    if (!json) return { ok: false, error: "The website server did not answer. Check your internet connection and try again." };
    if (!response.ok || !json.ok) {
      // Another browser already owns this website address. Do not keep the new key
      // here, or this browser would keep sending the wrong key.
      if (fresh && response.status === 403) clearPublishKey(slug);
      return { ok: false, status: response.status, error: json.error || `The server answered ${response.status}.` };
    }
    return { ok: true, updatedAt: json.updatedAt };
  } catch {
    return { ok: false, error: "Cannot reach the website server. Check your internet connection and try again." };
  }
}

/** Take the school website off the server. */
export async function unpublishWebsite(slug: string): Promise<PublishResult> {
  const clean = slugify(slug);
  const key = readKeys()[clean];
  if (!key) return { ok: false, error: "This browser has not published this website. Nothing to remove." };
  try {
    const response = await fetchTimed(SITE_PUBLISH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: clean, key, unpublish: true }),
    }, 15000);
    const json = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!json) return { ok: false, error: "The website server did not answer. Check your internet connection and try again." };
    if (!response.ok || !json.ok) return { ok: false, error: json.error || `The server answered ${response.status}.` };
    return { ok: true };
  } catch {
    return { ok: false, error: "Cannot reach the website server. Check your internet connection and try again." };
  }
}

/** Load a published school website from the server. */
export async function loadPublishedWebsite(slug: string): Promise<{ ok: boolean; site?: PublicSiteData; updatedAt?: string; error?: string }> {
  try {
    const response = await fetchTimed(`${SITE_GET_URL}?slug=${encodeURIComponent(slug)}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    }, 8000);
    const json = (await response.json().catch(() => null)) as { ok?: boolean; site?: unknown; updatedAt?: string; error?: string } | null;
    if (!json) return { ok: false, error: "The website server did not answer. Check your internet connection and try again." };
    if (!response.ok || !json.ok) return { ok: false, error: json.error || `The server answered ${response.status}.` };
    const site = parsePublicSite(json.site);
    if (!site) return { ok: false, error: "The website data on the server is not complete." };
    return { ok: true, site, updatedAt: json.updatedAt };
  } catch {
    return { ok: false, error: "Cannot reach the website server. Check your internet connection and try again." };
  }
}
