// Paystack keys saved from the Developer Console (Vercel Blob store).
// The saved keys win over the server environment keys, the same way the
// Freebuff worker stores them in its database.
import { get, put } from "@vercel/blob";

const PATHNAME = "skulflow/dev/keys.json";

async function readStored() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { publicKey: "", secretKey: "" };
  try {
    const result = await get(PATHNAME, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return { publicKey: "", secretKey: "" };
    return (await new Response(result.stream).json()) || { publicKey: "", secretKey: "" };
  } catch {
    // No saved keys yet, or storage is not ready. Use the server keys.
    return { publicKey: "", secretKey: "" };
  }
}

/** The keys to use for license sales, with the console keys first. */
export async function readPaystackKeys() {
  const stored = await readStored();
  const storedPublic = typeof stored.publicKey === "string" ? stored.publicKey.trim() : "";
  const storedSecret = typeof stored.secretKey === "string" ? stored.secretKey.trim() : "";
  return {
    publicKey: storedPublic || String(process.env.PAYSTACK_PUBLIC_KEY || process.env.VITE_PAYSTACK_PUBLIC_KEY || "").trim(),
    secretKey: storedSecret || String(process.env.PAYSTACK_SECRET_KEY || "").trim(),
    publicKeySource: storedPublic ? "console" : "server",
    secretKeySource: storedSecret ? "console" : "server",
  };
}

/** Save or clear the console keys. Returns an error text, or "" on success. */
export async function saveDevKeys({ publicKey = "", secretKey = "", reset = false }) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return "The server key store is not set up. Add BLOB_READ_WRITE_TOKEN in the hosting environment, then redeploy.";
  }
  if (reset) {
    await put(PATHNAME, JSON.stringify({ publicKey: "", secretKey: "" }), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return "";
  }
  const current = await readStored();
  const next = {
    publicKey: publicKey || (typeof current.publicKey === "string" ? current.publicKey : ""),
    secretKey: secretKey || (typeof current.secretKey === "string" ? current.secretKey : ""),
  };
  await put(PATHNAME, JSON.stringify(next), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  return "";
}
