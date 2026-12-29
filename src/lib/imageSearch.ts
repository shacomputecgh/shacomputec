/** Words that do not help to find a picture. */
const STOP_WORDS = new Set([
  "and", "of", "the", "in", "on", "to", "a", "an", "for", "with", "by", "from", "into", "at", "or",
  "its", "their", "our", "your", "his", "her", "is", "are", "be", "as", "that", "this", "these",
  "those", "using", "use", "about", "how", "what", "why", "when", "which", "one", "two", "some",
  "all", "more", "most", "can", "will", "they", "them", "we", "you", "it", "but", "not", "than",
  "then", "also", "each", "other", "such", "very", "like", "over", "under", "between", "through",
]);

/** Key words of a text, in lower case. */
export function keyWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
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
  if (words.some((word) => focus.includes(word))) return clean;
  const base = (subStrand.trim() || strand.trim()).split(/\s+/).slice(0, 6).join(" ");
  return base;
}

interface PictureItem {
  url?: string;
  width?: number;
  height?: number;
  /** Title and tags of the picture, used to check that it fits the lesson. */
  text?: string;
}

/** Pick the best landscape picture from a list. Returns its URL or empty. */
function pickPicture(items: PictureItem[], focusWords: string[]): string {
  let list = items.filter((item) => {
    if (!item.url || !/\.(jpe?g|png|webp)(\?|$)/i.test(item.url)) return false;
    const w = item.width ?? 0;
    const h = item.height ?? 0;
    if (w && h) {
      const ratio = w / h;
      return w >= 320 && ratio >= 0.6 && ratio <= 2.5;
    }
    return true;
  });
  if (focusWords.length) {
    // Keep only pictures whose title or tags name something from the strand or sub-strand.
    const fits = list.filter((item) => {
      const words = keyWords(item.text ?? "");
      return words.some((word) => focusWords.includes(word));
    });
    if (!fits.length) return "";
    list = fits;
  }
  if (!list.length) return "";
  // Prefer a wide picture with enough size, so it crops well to the column.
  const score = (item: PictureItem) => {
    const w = item.width ?? 0;
    const h = item.height ?? 0;
    const ratio = w && h ? w / h : 1.4;
    const ratioScore = ratio >= 1 && ratio <= 2 ? 2 : ratio >= 0.9 && ratio <= 2.3 ? 1 : 0;
    return ratioScore * 100000 + w;
  };
  list.sort((a, b) => score(b) - score(a));
  return list[0].url ?? "";
}

async function fromOpenverse(query: string, focusWords: string[]): Promise<string> {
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
      const items: PictureItem[] = (data.results ?? []).map((item) => ({
        url: item.url,
        width: item.width,
        height: item.height,
        text: [item.title ?? "", ...(item.tags ?? []).map((tag) => tag.name ?? "")].join(" "),
      }));
      return pickPicture(items, focusWords);
    }
  } catch {
    // Fall through.
  }
  return "";
}

async function fromWikimedia(query: string, focusWords: string[]): Promise<string> {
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
      const items: PictureItem[] = Object.values(pages).flatMap((page) =>
        (page.imageinfo ?? []).map((info) => ({ ...info, text: page.title ?? "" }))
      );
      return pickPicture(items, focusWords);
    }
  } catch {
    // Ignore. No picture found.
  }
  return "";
}

/**
 * Search the web for a picture that matches a short phrase.
 * focus is the strand, sub-strand and topic text. Only pictures that match it are used.
 * Returns an image URL or empty.
 */
export async function searchImage(prompt: string, focus = ""): Promise<string> {
  const clean = prompt.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const focusWords = keyWords(focus || prompt);
  const words = clean.split(" ");
  const queries = [clean];
  if (words.length > 2) queries.push(words.slice(0, 2).join(" "));
  if (words.length > 3) queries.push(words.slice(0, 3).join(" "));
  // Shorter phrases from the strand, sub-strand and topic as a last try.
  if (focusWords.length > 1) queries.push(focusWords.slice(0, 2).join(" "));
  if (focusWords.length > 0) queries.push(focusWords[0]);
  for (const query of Array.from(new Set(queries.map((q) => q.trim()).filter(Boolean)))) {
    const open = await fromOpenverse(query, focusWords);
    if (open) return open;
    const wiki = await fromWikimedia(query, focusWords);
    if (wiki) return wiki;
  }
  return "";
}
