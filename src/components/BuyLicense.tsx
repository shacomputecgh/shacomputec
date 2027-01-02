import { useEffect, useState } from "react";
import { activateLicense, isDeveloperDevice, LICENSE_PLANS } from "../lib/license";
import { useStore } from "../lib/StoreContext";
import type { LicenseScope } from "../lib/license";
import { loadVault } from "../lib/integrations";
import { loadPaystackConfig, openPaystack, verifyPurchase } from "../lib/purchase";
import type { PaystackConfig, PurchaseResult } from "../lib/purchase";
import { Badge } from "./ui";

/**
 * Buy a license key with Paystack. The server checks the payment and makes the
 * key. Used on the public Buy page, the Activation screen and the Buy page in the app.
 */
export function BuyLicenseCard({
  defaultName = "",
  defaultEmail = "",
  onKeyReady,
  onActivated,
}: {
  defaultName?: string;
  defaultEmail?: string;
  onKeyReady?: (key: string, scopeId: string) => void;
  onActivated?: () => void;
}) {
  const [config, setConfig] = useState<PaystackConfig | null>(null);
  const [buyPlan, setBuyPlan] = useState<LicenseScope>("school");
  const [buyScope, setBuyScope] = useState("");
  const [buyName, setBuyName] = useState(defaultName);
  const [buyEmail, setBuyEmail] = useState(defaultEmail);
  const [buyPhone, setBuyPhone] = useState("");
  const [paying, setPaying] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [purchase, setPurchase] = useState<PurchaseResult | null>(null);
  const [activated, setActivated] = useState(false);
  const [activating, setActivating] = useState(false);
  const { user } = useStore();
  const support = loadVault();
  const plan = LICENSE_PLANS.find((p) => p.id === buyPlan) ?? LICENSE_PLANS[0];
  const canPay = Boolean(config?.ready && config.publicKey);

  useEffect(() => {
    let live = true;
    void loadPaystackConfig().then((next) => {
      if (live) setConfig(next);
    });
    return () => {
      live = false;
    };
  }, []);

  async function recheck() {
    setConfig(null);
    setNote(null);
    const next = await loadPaystackConfig(true);
    setConfig(next);
  }

  async function pay() {
    if (paying) return;
    const name = buyName.trim();
    const scopeName = buyScope.trim();
    const email = buyEmail.trim();
    if (!name || !scopeName) {
      setNote({ ok: false, text: "Enter the buyer name and the exact user, school, community, district or region name." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNote({ ok: false, text: "Enter a valid email address for the receipt and the license key." });
      return;
    }
    if (!config) {
      setNote({ ok: false, text: "Still checking the payment setup. Try again in a moment." });
      return;
    }
    if (!canPay) {
      setNote({
        ok: false,
        text: config.error || `Online payment is not set up. Contact ${support.supportName || "Shacomputec"} on ${support.supportPhone || "the developer phone"} to pay and get your key.`,
      });
      return;
    }

    setNote(null);
    setPurchase(null);
    setActivated(false);
    setActivating(false);
    setPaying(true);
    let settled = false;
    try {
      await openPaystack({
        key: config.publicKey,
        email,
        amountGhs: plan.priceGhs,
        name,
        planName: plan.name,
        planId: plan.id,
        scopeId: scopeName,
        buyerPhone: buyPhone.trim(),
        onSuccess: (reference) => {
          settled = true;
          void (async () => {
            const res = await verifyPurchase({
              reference,
              planId: plan.id,
              scopeId: scopeName,
              buyerName: name,
              buyerEmail: email,
              buyerPhone: buyPhone.trim(),
            });
            if (res.ok && res.key) {
              setPurchase(res);
              onKeyReady?.(res.key, res.scopeId || scopeName);
              setNote({
                ok: true,
                text: `Payment received. Your ${res.plan || plan.name} key is ready below. Press "Activate this computer" to finish.`,
              });
            } else {
              setNote({
                ok: false,
                text: res.error || "The payment was not confirmed. Contact the developer with your payment reference.",
              });
            }
            setPaying(false);
          })();
        },
        onClose: () => {
          if (settled) return;
          setPaying(false);
          setNote({ ok: false, text: "Payment window closed. You can try again when you are ready." });
        },
      });
    } catch (error) {
      setNote({ ok: false, text: error instanceof Error ? error.message : "Payment could not start." });
      setPaying(false);
    }
  }

  async function activatePurchased() {
    if (!purchase?.key || activating) return;
    setActivating(true);
    const scopeName = purchase.scopeId || buyScope.trim();
    const res = await activateLicense(
      purchase.key,
      scopeName,
      { name: buyName.trim(), contact: buyEmail.trim() || buyPhone.trim() },
      { developer: user?.role === "developer" || isDeveloperDevice() },
    );
    setActivating(false);
    if (!res.ok) {
      setNote({ ok: false, text: res.message });
      return;
    }
    window.dispatchEvent(new Event("sunrise:license"));
    setActivated(true);
    setNote({ ok: true, text: res.message });
    onActivated?.();
  }

  function copyKey() {
    if (navigator.clipboard && purchase?.key) void navigator.clipboard.writeText(purchase.key).catch(() => undefined);
  }

  const delivery = purchase?.delivery
    ? (Object.entries(purchase.delivery) as [string, { ok: boolean; detail: string }][]).filter(([, v]) => v.ok).map(([k]) => k)
    : [];

  return (
    <div>
      <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Buy a license online</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        Pay with Paystack on this page. The server checks the payment before it makes your key. When online payment is
        not ready, use the contact below. One key works for one person, school, community, district or region only.
      </p>
      <div style={{ marginBottom: 10 }}>
        <Badge tone={!config ? "neutral" : canPay ? "green" : "amber"}>
          {!config ? "Checking payment setup…" : canPay ? (config.liveMode ? "Paystack live · ready" : "Paystack test mode · ready") : "Online payment not ready"}
        </Badge>
      </div>
      {note ? <div className={`alert ${note.ok ? "alert-info" : "alert-error"}`}>{note.text}</div> : null}
      {purchase?.key ? (
        <div className="field">
          <label>Your new license key {delivery.length ? `(sent by ${delivery.join(", ")})` : ""}</label>
          <div className="key-box">
            <code>{purchase.key}</code>
            <button className="btn btn-sm" type="button" onClick={copyKey}>Copy</button>
          </div>
          <span className="hint">
            Valid until {purchase.expiresAt}. Keep this key safe. It also works on another computer with the same exact name.
          </span>
          <div className="actions">
            <button className="btn btn-primary" type="button" onClick={() => void activatePurchased()} disabled={activated || activating}>
              {activated ? "Activated on this computer" : activating ? "Activating…" : "Activate this computer"}
            </button>
          </div>
        </div>
      ) : null}
      <div className="form-row">
        <div className="field">
          <label htmlFor="buy-plan">Plan</label>
          <select id="buy-plan" value={buyPlan} onChange={(e) => setBuyPlan(e.target.value as LicenseScope)}>
            {LICENSE_PLANS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — GH₵ {p.priceGhs} — {p.days} days
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="buy-scope">{plan.scopeHint} *</label>
          <input id="buy-scope" value={buyScope} onChange={(e) => setBuyScope(e.target.value)} placeholder="Exact name" />
        </div>
      </div>
      <div className="form-row">
        <div className="field">
          <label htmlFor="buy-name">Your name *</label>
          <input id="buy-name" value={buyName} onChange={(e) => setBuyName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="buy-email">Email for the key *</label>
          <input id="buy-email" type="email" value={buyEmail} onChange={(e) => setBuyEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div className="field">
          <label htmlFor="buy-phone">Phone for SMS / WhatsApp</label>
          <input id="buy-phone" value={buyPhone} onChange={(e) => setBuyPhone(e.target.value)} placeholder="+233..." />
        </div>
      </div>
      <button className="btn btn-primary" type="button" onClick={() => void pay()} disabled={paying || !canPay}>
        {paying
          ? "Waiting for payment…"
          : !config
            ? "Checking payment setup…"
            : canPay
              ? `Pay GH₵ ${plan.priceGhs.toLocaleString()} with Paystack`
              : "Online payment is not ready"}
      </button>
      {config && !canPay ? (
        <div style={{ marginTop: 10 }}>
          <div className="alert alert-error" style={{ marginBottom: 8 }}>
            {config.error || "Online payment is not set up. Contact the developer to pay and get your key."} Contact{" "}
            {support.supportName || "Shacomputec"} on {support.supportPhone || "the developer phone"} or{" "}
            {support.supportEmail || "the developer email"}.
          </div>
          <button className="btn btn-sm" type="button" onClick={() => void recheck()}>
            Check payment setup again
          </button>
        </div>
      ) : null}

      <div className="divider" />
      <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>License plans</h3>
      <div className="plan-list">
        {LICENSE_PLANS.map((p) => (
          <div key={p.id} className="plan-row">
            <div>
              <strong>{p.name}</strong>
              <div className="muted" style={{ fontSize: 12 }}>{p.note} One computer. Valid {p.days} days.</div>
            </div>
            <Badge tone="gold">GH₵ {p.priceGhs.toLocaleString()}</Badge>
          </div>
        ))}
      </div>
    </div>
  );
}
