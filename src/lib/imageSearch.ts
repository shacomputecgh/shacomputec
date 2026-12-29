/** Pick the best landscape picture from a list. Returns its URL or empty. */
function pickPicture(items: { url?: string; width?: number; height?: number }[]): string {
  const good = items.filter((item) => {
    if (!item.url || !/\.(jpe?g|png|webp)(\?|$)/i.test(item.url)) return false;
    const w = item.width ?? 0;
    const h = item.height ?? 0;
    if (w && h) {
      const ratio = w / h;
      return w >= 320 && ratio >= 0.6 && ratio <= 2.5;
    }
    return true;
  });
  if (!good.length) return items.find((item) => item.url)?.url ?? "";
  // Prefer a wide picture with enough size, so it crops well to the column.
  const score = (item: { width?: number; height?: number }) => {
    const w = item.width ?? 0;
    const h = item.height ?? 0;
    const ratio = w && h ? w / h : 1.4;
    const ratioScore = ratio >= 1 && ratio <= 2 ? 2 : ratio >= 0.9 && ratio <= 2.3 ? 1 : 0;
    return ratioScore * 100000 + w;
  };
  good.sort((a, b) => score(b) - score(a));
  return good[0].url ?? "";
}

async function fromOpenverse(query: string): Promise<string> {
  try {
    const res = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=8`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        results?: { url?: string; width?: number; height?: number }[];
      };
      return pickPicture(data.results ?? []);
    }
  } catch {
    // Fall through.
  }
  return "";
}

async function fromWikimedia(query: string): Promise<string> {
  try {
    const res = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        `${query} filetype:bitmap`
      )}&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|size&format=json&origin=*`
    );
    if (res.ok) {
      const data = (await res.json()) as {
        query?: { pages?: Record<string, { imageinfo?: { url?: string; width?: number; height?: number }[] }> };
      };
      const pages = data.query?.pages ?? {};
      const items = Object.values(pages).flatMap((page) => page.imageinfo ?? []);
      return pickPicture(items);
    }
  } catch {
    // Ignore. No picture found.
  }
  return "";
}

/** Search the web for a picture that matches a short phrase. Returns an image URL or empty. */
export async function searchImage(prompt: string): Promise<string> {
  const clean = prompt.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const words = clean.split(" ");
  const queries = [clean];
  if (words.length > 2) queries.push(words.slice(0, 2).join(" "));
  if (words.length > 3) queries.push(words.slice(0, 3).join(" "));
  for (const query of queries) {
    const open = await fromOpenverse(query);
    if (open) return open;
    const wiki = await fromWikimedia(query);
    if (wiki) return wiki;
  }
  return "";
}
