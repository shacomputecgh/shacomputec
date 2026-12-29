/** Words that do not help to find a picture. */
const STOP_WORDS = new Set([
  "and", "of", "the", "in", "on", "to", "a", "an", "for", "with", "by", "from", "into", "at", "or",
  "its", "their", "our", "your", "his", "her", "is", "are", "be", "as", "that", "this", "these",
  "those", "using", "use", "about", "how", "what", "why", "when", "which", "one", "two", "some",
  "all", "more", "most", "can", "will", "they", "them", "we", "you", "it", "but", "not", "than",
  "then", "also", "each", "other", "such", "very", "like", "over", "under", "between", "through",
]);

/** Key words of a text, in lower case, without accents or file numbers. */
export function keyWords(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((word) => word.replace(/\d+$/, ""))
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

/** A simple word stem, so "fractions" and "fraction" or "adding" and "add" compare equal. */
function stem(word: string): string {
  let w = word.toLowerCase();
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("es")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return w;
}

/** True when two words name the same thing after stemming. */
function sameWord(a: string, b: string): boolean {
  const x = stem(a);
  const y = stem(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const short = x.length <= y.length ? x : y;
  const long = x.length <= y.length ? y : x;
  return short.length >= 3 && long.startsWith(short);
}

/** How many of the words the text names. */
function matchCount(text: string, wordsToFind: string[]): number {
  const words = keyWords(text);
  let count = 0;
  for (const focus of wordsToFind) {
    if (words.some((word) => sameWord(word, focus))) count += 1;
  }
  return count;
}

/**
 * Make the picture search phrase match the strand and sub-strand of the lesson.
 * A phrase with no word from the strand or sub-strand is replaced by the sub-strand.
 */
export function matchImagePrompt(prompt: string, strand: string, subStrand: string): string {
  const clean = prompt.trim().replace(/\s+/g, " ");
  const focus = keyWords(`${subStrand} ${strand}`);
  if (!focus.length) return clean;
  const words = keyWords(clean);
  if (words.some((word) => focus.some((item) => sameWord(word, item)))) return clean;
  const base = (subStrand.trim() || strand.trim()).split(/\s+/).slice(0, 6).join(" ");
  return base;
}

/** One picture found on the web, with the words that show how it fits the lesson. */
export interface PictureCandidate {
  url: string;
  title: string;
  tags: string;
  width: number;
  height: number;
  /** How many sub-strand words the title names. */
  subMatches: number;
  /** How many strand words the title names. */
  strandMatches: number;
  /** How many strand or sub-strand words the tags name. */
  tagMatches: number;
  score: number;
}

interface RawItem {
  url?: string;
  width?: number;
  height?: number;
  title?: string;
  tags?: string;
}

interface Focus {
  subWords: string[];
  strandWords: string[];
}

/** Make candidates from raw search items. Only pictures that fit the column and name the lesson are kept. */
function toCandidates(items: RawItem[], focus: Focus): PictureCandidate[] {
  const out: PictureCandidate[] = [];
  const seen = new Set<string>();
  const anyFocus = focus.subWords.length + focus.strandWords.length > 0;
  for (const item of items) {
    const url = item.url ?? "";
    if (!url || seen.has(url)) continue;
    if (!/\.(jpe?g|png|webp)(\?|$)/i.test(url)) continue;
    const w = item.width ?? 0;
    const h = item.height ?? 0;
    if (w && h) {
      const ratio = w / h;
      if (w < 320 || ratio < 0.6 || ratio > 2.5) continue;
    }
    const title = item.title ?? url.split("/").pop() ?? "";
    const tags = item.tags ?? "";
    const subMatches = anyFocus ? matchCount(title, focus.subWords) : 1;
    const strandMatches = anyFocus ? matchCount(title, focus.strandWords) : 0;
    const tagMatches = anyFocus ? matchCount(tags, [...focus.subWords, ...focus.strandWords]) : 0;
    // The title must name a word of the strand or sub-strand. Tags alone are too loose.
    if (anyFocus && subMatches + strandMatches === 0) continue;
    const ratio = w && h ? w / h : 1.4;
    const ratioScore = ratio >= 1 && ratio <= 2 ? 2 : ratio >= 0.9 && ratio <= 2.3 ? 1 : 0;
    const score =
      subMatches * 1000000000 + strandMatches * 100000000 + tagMatches * 10000000 + ratioScore * 100000 + w;
    seen.add(url);
    out.push({ url, title, tags, width: w, height: h, subMatches, strandMatches, tagMatches, score });
  }
  return out;
}

/** Remove HTML from a text and keep one line. */
function cleanText(text: string): string {
  return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

async function fromOpenverse(query: string, focus: Focus): Promise<PictureCandidate[]> {
  try {
    const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=12`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        results?: {
          url?: string;
          width?: number;
          height?: number;
          title?: string;
          tags?: { name?: string }[];
        }[];
      };
      const items: RawItem[] = (data.results ?? []).map((item) => ({
        url: item.url,
        width: item.width,
        height: item.height,
        title: cleanText(item.title ?? "").slice(0, 120),
        tags: (item.tags ?? []).map((tag) => tag.name ?? "").filter(Boolean).slice(0, 12).join(", "),
      }));
      return toCandidates(items, focus);
    }
  } catch {
    // Fall through.
  }
  return [];
}

async function fromWikimedia(query: string, focus: Focus): Promise<PictureCandidate[]> {
  try {
    const res = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `${query} filetype:bitmap`
      )}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size&format=json&origin=*`
    );
    if (res.ok) {
      const data = await res.json() as {
        query?: {
          pages?: Record<string, { title?: string; imageinfo?: { url?: string; width?: number; height?: number }[] }>;
        };
      };
      const pages = data.query?.pages ?? {};
      const items: RawItem[] = Object.values(pages).flatMap((page) =>
        (page.imageinfo ?? []).map((info) => ({
          ...info,
          title: cleanText((page.title ?? "").replace(/^File:/i, "").replace(/\.[a-z0-9]{3,4}$/i, "")).slice(0, 120),
        }))
      );
      return toCandidates(items, focus);
    }
  } catch {
    // Ignore. No picture found.
  }
  return [];
}

/**
 * Find pictures on the web for the lesson strand and sub-strand.
 * prompt is the AI picture phrase. extraQueries are clean searches for the strand and sub-strand.
 * The list is sorted: pictures that name the sub-strand come first.
 */
export async function collectPictures(
  prompt: string,
  subStrand: string,
  strand: string,
  extraQueries: string[] = []
): Promise<PictureCandidate[]> {
  const clean = prompt.trim().replace(/\s+/g, " ");
  const focus: Focus = {
    subWords: Array.from(new Set(keyWords(subStrand))),
    strandWords: Array.from(new Set(keyWords(strand))),
  };
  const words = clean.split(" ");
  const queries: string[] = [];
  for (const query of extraQueries) queries.push(query);
  if (clean) queries.push(clean);
  if (words.length > 2) queries.push(words.slice(0, 2).join(" "));
  if (words.length > 3) queries.push(words.slice(0, 3).join(" "));
  if (focus.subWords.length) queries.push(focus.subWords.join(" "));
  const list = Array.from(new Set(queries.map((q) => q.trim().replace(/\s+/g, " ")).filter(Boolean))).slice(0, 4);
  const found = new Map<string, PictureCandidate>();
  for (const query of list) {
    const [open, wiki] = await Promise.all([
      fromOpenverse(query, focus),
      fromWikimedia(query, focus),
    ]);
    for (const item of [...open, ...wiki]) {
      const old = found.get(item.url);
      if (!old || item.score > old.score) found.set(item.url, item);
    }
    // Stop early when pictures that name every sub-strand word are found.
    const all = Array.from(found.values()).sort((a, b) => b.score - a.score);
    if (all.length && focus.subWords.length > 0 && all[0].subMatches >= focus.subWords.length) break;
  }
  return Array.from(found.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);
}

/** True when the picture title names enough of the sub-strand to use without the AI check. */
export function fitsSubStrand(candidate: PictureCandidate, subStrand: string): boolean {
  const subWords = Array.from(new Set(keyWords(subStrand)));
  if (!subWords.length) return candidate.subMatches + candidate.strandMatches > 0;
  if (candidate.subMatches >= subWords.length) return true;
  return subWords.length > 2 && candidate.subMatches >= Math.ceil(subWords.length * 0.6);
}

/**
 * A stricter check for the lesson Resources picture: the title must name every
 * sub-strand word, and those words must be a large part of the title. This
 * rejects pictures whose title only shares words with the lesson (for example a
 * picture about voting that happens to be called "proportional representation").
 */
export function fitsSubStrandStrict(candidate: PictureCandidate, subStrand: string): boolean {
  const subWords = Array.from(new Set(keyWords(subStrand)));
  if (!subWords.length) return candidate.subMatches + candidate.strandMatches > 0;
  if (candidate.subMatches < subWords.length) return false;
  const titleWords = keyWords(candidate.title);
  if (!titleWords.length) return false;
  // Focus words must make up at least 40% of the title words. This rejects
  // pictures whose title only shares a few words with the lesson.
  return candidate.subMatches / titleWords.length >= 0.4;
}

/**
 * Search the web for a picture that matches the lesson strand and sub-strand.
 * Returns the best fit by title words, or empty. Use collectPictures to let the AI choose.
 */
export async function searchImage(
  prompt: string,
  subStrand: string,
  strand: string,
  extraQueries: string[] = []
): Promise<string> {
  const candidates = await collectPictures(prompt, subStrand, strand, extraQueries);
  const fit = candidates.find((item) => fitsSubStrand(item, subStrand));
  return fit?.url ?? "";
}
