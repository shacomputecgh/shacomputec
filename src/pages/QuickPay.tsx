import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { balanceFor, classNameById, feeFor, money, newId, paidFor, scholarshipFor, todayISO } from "../lib/store";
import type { PaymentMethod, Student } from "../lib/types";
import { loadSchoolIntegrations } from "../lib/integrations";
import { payWithPaystack } from "../lib/purchase";
import { verifySchoolPaystackPayment } from "../lib/schoolPaystack";
import { Badge, Card, CardHead, Field, PageHead } from "../components/ui";

export default function QuickPay() {
  const { db, update } = useStore();
  const [admission, setAdmission] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ amount: "", method: "Mobile Money" as PaymentMethod, phone: "", email: "" });
  const [receipt, setReceipt] = useState("");
  const [paying, setPaying] = useState(false);
  const integrations = loadSchoolIntegrations();
  const paystackKey = integrations.paystackPublicKey.trim();
  const paystackSecret = integrations.paystackSecretKey.trim();

  function find() {
    const found = db.students.find((s) => s.admissionNo.toLowerCase() === admission.trim().toLowerCase());
    setReceipt("");
    if (!found) {
      setStudent(null);
      setError("No pupil has that admission number.");
      return;
    }
    if (!found.active) {
      setStudent(null);
      setError(`${found.name} has left the school. Only active pupils can pay here.`);
      return;
    }
    setError("");
    setStudent(found);
    setForm({ ...form, amount: String(balanceFor(db, found, db.school.term)) });
  }

  async function pay() {
    if (!student || paying) return;
    const amount = Number(form.amount);
    if (!amount || amount <= 0) {
      setError("Enter an amount above zero.");
      return;
    }
    if (amount > balanceFor(db, student, db.school.term)) {
      setError("The amount is more than the balance for this term.");
      return;
    }
    let reference = `RCP-${Date.now().toString().slice(-6)}`;
    let note = form.phone ? `Payer phone ${form.phone}` : "";
    if (form.method === "Paystack") {
      if (!paystackKey) {
        setError("Paystack is not set up. Only an admin can set it in Admin Settings.");
        return;
      }
      const email = form.email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setError("Enter the payer's email address for the Paystack receipt.");
        return;
      }
      setPaying(true);
      setError("");
      try {
        reference = await payWithPaystack({
          key: paystackKey,
          email,
          amountGhs: amount,
          name: student.name,
          planName: `School fees · Term ${db.school.term}`,
        });
        const check = await verifySchoolPaystackPayment(paystackSecret, reference, amount);
        if (!check.ok) {
          throw new Error(`${check.error || "Paystack could not check this payment."} Reference ${reference}. The payment was not saved.`);
        }
        note = [note, `Payer email ${email}`, check.verified ? "Paystack verified" : "Paid with the school's own Paystack key"].filter(Boolean).join(" · ");
      } catch (err) {
        setPaying(false);
        setError(err instanceof Error ? err.message : "The Paystack payment did not finish.");
        return;
      }
      setPaying(false);
    }
    update((current) => ({
      ...current,
      payments: [...current.payments, { id: newId("pay"), studentId: student.id, amount, term: current.school.term, date: todayISO(), method: form.method, reference, note: note || undefined }],
    }));
    setReceipt(reference);
    // Clear the amount so a second click cannot take the same payment again.
    setForm({ ...form, amount: "" });
    setError("");
  }

  return (
    <>
      <PageHead title="Quick Payment" subtitle="A guardian can pay with the admission number. No sign in is needed at the counter." />
      <div className="grid-2 grid">
        <Card>
          <CardHead title="Find the pupil" />
          <div className="card-body">
            <Field label="Admission number" hint="Example: SMS/2024/001">
              <input value={admission} onChange={(e) => setAdmission(e.target.value)} placeholder="SMS/2024/001" />
            </Field>
            <button className="btn btn-primary" onClick={find}>Find pupil</button>
            {error ? <div className="alert alert-error" style={{ marginTop: 14 }}>{error}</div> : null}
            {student ? (
              <div style={{ marginTop: 18 }}>
                <dl className="kv">
                  <dt>Pupil</dt><dd>{student.name}</dd>
                  <dt>Class</dt><dd>{classNameById(db, student.classId)}</dd>
                  <dt>Guardian</dt><dd>{student.guardian} · {student.guardianPhone}</dd>
                  <dt>Term fee</dt><dd>{money(feeFor(db, student.classId))}</dd>
                  <dt>Award</dt><dd>{money(scholarshipFor(db, student.id, db.school.term))}</dd>
                  <dt>Paid</dt><dd>{money(paidFor(db, student.id, db.school.term))}</dd>
                  <dt>Balance</dt><dd><b>{money(balanceFor(db, student, db.school.term))}</b></dd>
                </dl>
                {balanceFor(db, student, db.school.term) === 0 ? <Badge tone="green">Fully paid for this term</Badge> : null}
              </div>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHead title="Take payment" />
          <div className="card-body">
            {receipt ? <div className="alert alert-info">Payment saved. Receipt {receipt}.</div> : null}
            {student && balanceFor(db, student, db.school.term) > 0 ? (
              <>
                <Field label="Amount (GH₵)"><input type="number" min={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
                <Field label="Method">
                  <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}>
                    <option>Mobile Money</option><option>Cash</option><option>Bank</option>
                    {paystackKey ? <option>Paystack</option> : null}
                  </select>
                </Field>
                {form.method === "Paystack" ? (
                  <Field label="Payer email" hint="Paystack sends the receipt to this email address.">
                    <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.com" />
                  </Field>
                ) : null}
                <Field label="Payer phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Optional" /></Field>
                <button className="btn btn-primary" onClick={() => void pay()} disabled={paying}>{paying ? "Waiting for Paystack…" : "Save payment"}</button>
              </>
            ) : (
              <p className="muted">Find a pupil with money owing to take a payment.</p>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
