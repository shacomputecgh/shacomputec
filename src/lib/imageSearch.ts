/** Search the web for a picture that matches a short phrase. Returns an image URL or empty. */
export async function searchImage(prompt: string): Promise<string> {
  const query = prompt.trim();
  if (!query) return "";
  // Try Openverse first. It needs no API key for basic use.
  try {
    const res = await fetch(
      `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=1`,
      { headers: { Accept: "application/json" } }
    );
    if (res.ok) {
      const data = (await res.json()) as { results?: { url?: string }[] };
      const url = data.results?.[0]?.url;
      if (url) return url;
    }
  } catch {
    // Fall through to the next source.
  }
  // Fall back to Wikimedia Commons.
  try {
    const res = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
        query
      )}&gsrnamespace=6&gsrlimit=1&prop=imageinfo&iiprop=url&format=json&origin=*`
    );
    if (res.ok) {
      const data = (await res.json()) as {
        query?: { pages?: Record<string, { imageinfo?: { url?: string }[] }> };
      };
      const pages = data.query?.pages ?? {};
      for (const page of Object.values(pages)) {
        const url = page.imageinfo?.[0]?.url;
        if (url) return url;
      }
    }
  } catch {
    // Ignore. No picture found.
  }
  return "";
}