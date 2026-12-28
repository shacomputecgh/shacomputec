import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { BuyLicenseCard } from "../components/BuyLicense";
import { Card, PageHead } from "../components/ui";

/** Buy License page. Only the developer can open it, from the Developer Console. */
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
                <Link className="btn" to="/developer-console">
                  Back to Developer Console
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
