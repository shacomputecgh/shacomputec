/**
 * School-fees Paystack setup owned by the school admin.
 * It reads only the keys saved in Admin Settings on this computer.
 * The developer's live license-sales keys are never used here.
 */
const PUBLIC_KEY = /^pk_(test|live)_[A-Za-z0-9]+$/;
const SECRET_KEY = /^sk_(test|live)_[A-Za-z0-9]+$/;

export function paystackMode(key: string): "test" | "live" | "" {
  const value = key.trim();
  if (/^(pk|sk)_live_/.test(value)) return "live";
  if (/^(pk|sk)_test_/.test(value)) return "test";
  return "";
}

/** Return a plain problem message, or null when the keys can be saved. */
export function validateSchoolPaystack(publicKeyRaw: string, secretKeyRaw: string): string | null {
  const publicKey = publicKeyRaw.trim();
  const secretKey = secretKeyRaw.trim();
  if (secretKey && !publicKey) return "Enter the Paystack public key first.";
  if (publicKey && !PUBLIC_KEY.test(publicKey)) {
    return "Enter a Paystack public key that starts with pk_test_ or pk_live_. Never put a secret key in the public key field.";
  }
  if (secretKey && !SECRET_KEY.test(secretKey)) {
    return "Enter a Paystack secret key that starts with sk_test_ or sk_live_, or leave it empty.";
  }
  if (publicKey && secretKey && paystackMode(publicKey) !== paystackMode(secretKey)) {
    return "Use keys from the same Paystack mode: both test or both live.";
  }
  return null;
}

export interface SchoolPaystackCheck {
  ok: boolean;
  verified: boolean;
  error?: string;
}

/**
 * Check one school-fee payment with the school's own Paystack secret key.
 * When no secret key is saved, the payment is accepted from the Paystack window callback.
 */
export async function verifySchoolPaystackPayment(
  secretKeyRaw: string,
  referenceRaw: string,
  expectedGhs: number,
): Promise<SchoolPaystackCheck> {
  const secretKey = secretKeyRaw.trim();
  if (!secretKey) return { ok: true, verified: false };
  const reference = referenceRaw.trim();
  if (!reference) return { ok: false, verified: false, error: "The Paystack payment has no reference." };
  try {
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${secretKey}`, Accept: "application/json" },
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as
      | {
          status?: boolean;
          message?: string;
          data?: { status?: string; reference?: string; amount?: number; currency?: string };
        }
      | null;
    if (!response.ok || !body?.status || !body.data) {
      return { ok: false, verified: false, error: body?.message || "Paystack could not check this payment." };
    }
    const tx = body.data;
    if (String(tx.status || "").toLowerCase() !== "success") {
      return { ok: false, verified: false, error: "Paystack has not confirmed this payment." };
    }
    if (tx.reference && String(tx.reference) !== reference) {
      return { ok: false, verified: false, error: "Paystack returned a different payment reference." };
    }
    const expected = Math.round(expectedGhs * 100);
    if (Number(tx.amount) !== expected) {
      return {
        ok: false,
        verified: false,
        error: `Paystack confirmed GH₵ ${(Number(tx.amount) / 100).toFixed(2)}, but the amount to pay is GH₵ ${expectedGhs.toFixed(2)}.`,
      };
    }
    if (String(tx.currency || "GHS").toUpperCase() !== "GHS") {
      return { ok: false, verified: false, error: "Paystack confirmed a different currency." };
    }
    return { ok: true, verified: true };
  } catch {
    return {
      ok: false,
      verified: false,
      error: "Cannot reach Paystack to check this payment. Check your internet connection and try again.",
    };
  }
}
