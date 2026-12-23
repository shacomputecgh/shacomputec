/** Turns a chosen image into a small data URL for the school logo or a pupil photo. */

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read that image. Try another file."));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read that image. Choose a PNG, JPG or WebP picture."));
    image.src = src;
  });
}

export async function prepareImage(file: File, maxSide: number, quality = 0.82): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file, such as a PNG or JPG.");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("That image is too large. Choose one under 8 MB.");
  }
  const original = await readFile(file);
  const image = await loadImage(original);
  if (!image.naturalWidth || !image.naturalHeight) {
    throw new Error("Could not read that image. Choose a PNG, JPG or WebP picture.");
  }
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return original;
  // Keep a white base for formats that do not keep transparency.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  const webp = canvas.toDataURL("image/webp", quality);
  const out = webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", quality);
  // A tiny file may get bigger after resize. Keep the smaller copy.
  return out.length < original.length ? out : original;
}
