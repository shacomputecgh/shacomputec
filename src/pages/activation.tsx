import { useState } from "react";
import type { FormEvent } from "react";
import { useStore } from "../lib/StoreContext";
import { activateLicense, TRIAL_DAYS } from "../lib/license";
import type { LicenseState } from "../lib/license";
import { loadVault } from "../lib/integrations";
import { BuyLicenseCard } from "../components/BuyLicense";

/** Shown when the trial has ended and no valid license is active. */
export function ActivationScreen({ state, onActivated }: { state: LicenseState; onActivated: () => void }) {
  const { user, logout } = useStore();
  const [key, setKey] = useState(state.expiredLicense?.key ?? "");
  const [scope, setScope] = useState(state.expiredLicense?.scopeId ?? "");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const support = loadVault();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await activateLicense(key, scope, { name: user?.name, contact: user?.email });
    setResult({ ok: res.ok, text: res.message });
    setBusy(false);
    if (res.ok) {
      window.dispatchEvent(new Event("sunrise:license"));
      onActivated();
    }
  }

  return (
    <div className="activation-page">
      <div className="activation-card">
        <div className="dev-stamp no-translate" style={{ marginBottom: 14 }}>
          <img src="/developer-icon.png" alt="Shacomputec" />
          <div>
            <strong>Powered by Shacomputec</strong>
            <span>Hard Works Never Fail</span>
          </div>
        </div>
        <h1>Activate your license</h1>
        <p className="muted">
          The {TRIAL_DAYS}-day trial has ended on this computer. Enter the license key you bought to continue, or
          buy a new key below.
        </p>
        {state.expiredLicense ? (
          <div className="alert alert-info">
            The saved {state.expiredLicense.planId} license for {state.expiredLicense.scopeId} expired on {state.expiredLicense.expiresAt}.
          </div>
        ) : null}
        {result ? <div className={`alert ${result.ok ? "alert-info" : "alert-error"}`}>{result.text}</div> : null}
        <form onSubmit={(e) => void submit(e)}>
          <div className="field">
            <label htmlFor="lic-key">License / activation key</label>
            <textarea
              id="lic-key"
              rows={2}
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="SCC2-..."
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="lic-scope">Key is for (exact user, school, community, district or region name)</label>
            <input
              id="lic-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              placeholder="Type the exact name used when the key was bought"
            />
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: "100%", padding: "11px" }}>
            {busy ? "Checking key…" : "Activate license"}
          </button>
        </form>

        <div className="divider" />
        <BuyLicenseCard
          defaultName={user?.name ?? ""}
          defaultEmail={user?.email ?? ""}
          onKeyReady={(newKey, newScope) => {
            setKey(newKey);
            setScope(newScope);
          }}
          onActivated={onActivated}
        />

        <p className="muted" style={{ marginTop: 14 }}>
          Questions? Contact {support.supportName || "Shacomputec"} on {support.supportPhone || "the developer phone"} or{" "}
          {support.supportEmail || "the developer email"}.
        </p>
        <div className="actions">
          <button className="btn" onClick={logout}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
