// Shared check-and-send helper for license sales.
// Both /api/paystack-verify (browser callback) and /api/paystack-webhook (Paystack server call)
// use it, so the key is made with the same rules and sent with the keys on this server.
import { LICENSE_PLANS, readPaystackMetadata, referenceNonce, signLicenseKey } from "./_license.js";
import { deliverLicense } from "./_notify.js";
import { readPaystackKeys } from "./_devKeys.js";

function fail(status, error) {
  return { ok: false, status, error };
}

export async function verifyAndIssueLicense({ reference, planId, scopeId, buyerName, buyerEmail, buyerPhone }) {
  const { secretKey: secret } = await readPaystackKeys();
  if (!secret) return fail(500, "PAYSTACK_SECRET_KEY is not set on the server.");
  const signingKey = process.env.LICENSE_SIGNING_PRIVATE_KEY;
  if (!signingKey) return fail(500, "LICENSE_SIGNING_PRIVATE_KEY is not set on the server.");

  const cleanReference = String(reference || "").trim();
  const cleanPlanId = String(planId || "").trim();
  const cleanScopeId = String(scopeId || "").trim();
  const cleanBuyerName = String(buyerName || "").trim();
  const cleanBuyerEmail = String(buyerEmail || "").trim();
  const cleanBuyerPhone = String(buyerPhone || "").trim();

  if (!cleanReference || !cleanPlanId || !cleanScopeId) {
    return fail(400, "reference, planId and scopeId are required.");
  }
  if (cleanBuyerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanBuyerEmail)) {
    return fail(400, "Enter a valid email address.");
  }
  const plan = LICENSE_PLANS.find((p) => p.id === cleanPlanId);
  if (!plan) return fail(400, "Unknown license plan.");

  try {
    const verify = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(cleanReference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const data = await verify.json().catch(() => ({}));
    if (!verify.ok || !data.status || data.data?.status !== "success") {
      return fail(402, "This payment was not successful.");
    }
    const tx = data.data;
    if (String(tx.reference || "") !== cleanReference) {
      return fail(402, "The payment reference did not match. Contact the developer with your receipt.");
    }

    const meta = readPaystackMetadata(tx.metadata);
    const paidPlanId = String(meta.planId || "").trim();
    const paidScopeId = String(meta.scopeId || "").trim();
    if (!paidPlanId || !paidScopeId) {
      return fail(400, "This payment has no license details. Start the purchase again from the Buy License page.");
    }
    if (paidPlanId !== cleanPlanId || paidScopeId !== cleanScopeId) {
      return fail(400, "The plan or exact name does not match the payment. Start the purchase again with the same plan and name.");
    }

    const currency = String(tx.currency || "").toUpperCase();
    const paidPesewas = Number(tx.amount || 0);
    if (currency !== "GHS" || paidPesewas !== plan.priceGhs * 100) {
      return fail(
        402,
        `The payment (${currency} ${paidPesewas / 100}) does not match the ${plan.name} plan price (GHS ${plan.priceGhs}).`,
      );
    }

    const info = await signLicenseKey(cleanPlanId, cleanScopeId, await referenceNonce(cleanReference), signingKey);
    const message =
      `Shacomputec ${plan.name} license\n` +
      `Key: ${info.key}\n` +
      `For: ${info.scopeId}\n` +
      `Valid until: ${info.expiresAt}\n` +
      `Activate it in the app on the Activation screen with the same name.`;
    const paidPhone = String(
      meta.buyerPhone || tx.customer?.phone || tx.authorization?.mobile_number || "",
    ).trim();
    const delivery = await deliverLicense({
      toEmail: cleanBuyerEmail || String(tx.customer?.email || "").trim(),
      toPhone: cleanBuyerPhone || paidPhone,
      subject: "Your Shacomputec license key",
      text: message,
    });

    return {
      ok: true,
      key: info.key,
      plan: plan.name,
      planId: plan.id,
      scopeId: info.scopeId,
      expiresAt: info.expiresAt,
      buyerName: cleanBuyerName || String(tx.customer?.first_name || ""),
      delivery,
    };
  } catch (error) {
    return fail(502, `Could not verify the payment: ${error instanceof Error ? error.message : "network error"}`);
  }
}
