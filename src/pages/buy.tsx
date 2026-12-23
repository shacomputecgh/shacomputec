import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { BuyLicenseCard } from "../components/BuyLicense";
import { Card, PageHead } from "../components/ui";

/** Buy License page inside the signed-in app. */
export default function BuyLicense() {
  const { user } = useStore();
  const navigate = useNavigate();
  return (
    <>
      <PageHead
        title="Buy a license"
        subtitle="Buy a license key for SkulFlow by shacomputec with Paystack. The server makes the key after the payment is confirmed."
      />
      <div className="grid grid-2">
        <div className="col-span-2" style={{ maxWidth: 820 }}>
          <Card>
            <div className="card-body">
              <BuyLicenseCard
                defaultName={user?.name ?? ""}
                defaultEmail={user?.role === "developer" ? "" : user?.email ?? ""}
                onActivated={() => navigate("/")}
              />
              <div className="actions">
                <Link className="btn" to="/">
                  Back to dashboard
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

/** Public Buy License page. It works before sign-in, so a new buyer can pay first. */
export function PublicBuyLicense() {
  const navigate = useNavigate();
  return (
    <div className="activation-page">
      <div className="activation-card" style={{ maxWidth: 640 }}>
        <div className="dev-stamp no-translate" style={{ marginBottom: 14 }}>
          <img src="/developer-icon.png" alt="Shacomputec" />
          <div>
            <strong>Powered by Shacomputec</strong>
            <span>Hard Works Never Fail</span>
          </div>
        </div>
        <h1>Buy <span className="no-translate">SkulFlow by shacomputec</span></h1>
        <p className="muted">
          Choose a plan, pay with Paystack, and get your license key. After you pay, press "Activate this computer",
          then sign in with your school account.
        </p>
        <BuyLicenseCard />
        <div className="divider" />
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={() => navigate("/")}>
            Go to sign in
          </button>
        </div>
      </div>
    </div>
  );
}
