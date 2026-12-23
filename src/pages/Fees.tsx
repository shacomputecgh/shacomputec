import { useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import {
  balanceFor,
  classNameById,
  collectedFor,
  defaultClassId,
  expectedFor,
  feeFor,
  money,
  newId,
  paidFor,
  scholarshipFor,
  studentsInClass,
  todayISO,
} from "../lib/store";
import type { PaymentMethod } from "../lib/types";
import { loadSchoolIntegrations } from "../lib/integrations";
import { payWithPaystack } from "../lib/purchase";
import { verifySchoolPaystackPayment } from "../lib/schoolPaystack";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead, Stat, ClassOptions, plural } from "../components/ui";

export default function Fees() {
  const { db, update } = useStore();
  const term = db.school.term;
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [payFor, setPayFor] = useState<string | null>(null);
  const [form, setForm] = useState({ amount: "", method: "Mobile Money" as PaymentMethod, reference: "", note: "", email: "" });
  const [error, setError] = useState("");
  const [paying, setPaying] = useState(false);
  const integrations = loadSchoolIntegrations();
  const paystackKey = integrations.paystackPublicKey.trim();
  const paystackSecret = integrations.paystackSecretKey.trim();

  const pupils = useMemo(() => (classId ? studentsInClass(db, classId) : []), [db, classId]);
  const expected = expectedFor(db, term);
  const collected = collectedFor(db, term);
  const rate = expected ? (collected / expected) * 100 : 0;
  const student = db.students.find((s) => s.id === payFor);
  const recent = [...db.payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);

  function openPayment(studentId: string) {
    const s = db.students.find((x) => x.id === studentId);
    if (!s) return;
    const balance = balanceFor(db, s, term);
    setPayFor(studentId);
    setForm({ amount: String(balance), method: "Mobile Money", reference: "", note: "", email: "" });
    setError("");
  }

  async function savePayment() {
    if (!student || paying) return;
    const amount = Number(form.amount);
    if (!amount || amount <= 0) {
      setError("Enter an amount above zero.");
      return;
    }
    if (amount > balanceFor(db, student, term)) {
      setError("The amount is more than the balance for this term.");
      return;
    }
    let reference = form.reference.trim();
    let note = form.note.trim();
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
          planName: `School fees · Term ${term}`,
        });
        const check = await verifySchoolPaystackPayment(paystackSecret, reference, amount);
        if (!check.ok) {
          throw new Error(`${check.error || "Paystack could not check this payment."} Reference ${reference}. The payment was not saved.`);
        }
        note = [note || `Payer email ${email}`, check.verified ? "Paystack verified" : "Paid with the school's own Paystack key"].join(" · ");
      } catch (err) {
        setPaying(false);
        setError(err instanceof Error ? err.message : "The Paystack payment did not finish.");
        return;
      }
      setPaying(false);
    }
    update((current) => ({
      ...current,
      payments: [
        ...current.payments,
        {
          id: newId("pay"),
          studentId: student.id,
          amount,
          term,
          date: todayISO(),
          method: form.method,
          reference: reference || `RCP-${Date.now().toString().slice(-6)}`,
          note: note || undefined,
        },
      ],
    }));
    setPayFor(null);
  }

  return (
    <>
      <PageHead title="School fees" subtitle={`Term ${term} billing and payments. Fees are set for each class in school settings.`} />

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Expected this term" value={money(expected)} foot={<span>{plural(db.students.filter((s) => s.active).length, "pupil")}</span>} />
        <Stat label="Collected" value={money(collected)} foot={<span className="trend-up">{rate.toFixed(0)}% of target</span>} />
        <Stat label="Outstanding" value={money(Math.max(0, expected - collected))} foot={<span>Balance to collect</span>} />
        <Stat label="Payments" value={db.payments.filter((p) => p.term === term).length} foot={<span>Receipts this term</span>} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={db.classes} />
              </select>
            </div>
            <div className="field">
              <label>Term fee</label>
              <div style={{ padding: "9px 0", fontWeight: 600 }}>{money(feeFor(db, classId))}</div>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }}>
              <span className="muted">
                {pupils.filter((p) => balanceFor(db, p, term) === 0).length} of {pupils.length} fully paid
              </span>
            </div>
          </div>
        </div>
        {pupils.length === 0 ? (
          <Empty text="No pupils in this class." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th className="num">Fee</th>
                  <th className="num">Award</th>
                  <th className="num">Paid</th>
                  <th className="num">Balance</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pupils.map((p) => {
                  const paid = paidFor(db, p.id, term);
                  const balance = balanceFor(db, p, term);
                  return (
                    <tr key={p.id}>
                      <td>
                        {p.name}
                        <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11.5 }}>{p.admissionNo}</small>
                      </td>
                      <td className="num">{money(feeFor(db, p.classId))}</td>
                      <td className="num">{money(scholarshipFor(db, p.id, term))}</td>
                      <td className="num">{money(paid)}</td>
                      <td className="num">{money(balance)}</td>
                      <td>
                        <Badge tone={balance === 0 ? "green" : paid > 0 ? "amber" : "red"}>
                          {balance === 0 ? "Paid" : paid > 0 ? "Part paid" : "Unpaid"}
                        </Badge>
                      </td>
                      <td className="num">
                        <button className="btn btn-sm" disabled={balance === 0} onClick={() => openPayment(p.id)}>
                          Record payment
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Recent payments" action={<span className="muted">Latest 8 receipts</span>} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Student</th>
                <th className="num">Amount</th>
                <th>Method</th>
                <th>Receipt</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((p) => {
                const s = db.students.find((x) => x.id === p.studentId);
                return (
                  <tr key={p.id}>
                    <td>{new Date(p.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                    <td>
                      {s?.name}
                      <small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11.5 }}>
                        {classNameById(db, s?.classId)}
                      </small>
                    </td>
                    <td className="num">{money(p.amount)}</td>
                    <td>{p.method}</td>
                    <td>{p.reference}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {payFor ? (
        <Modal
          title={`Record payment · ${student?.name ?? ""}`}
          onClose={() => setPayFor(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPayFor(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={() => void savePayment()} disabled={paying}>
                {paying ? "Waiting for Paystack…" : "Save payment"}
              </button>
            </>
          }
        >
          {error ? <div className="alert alert-error">{error}</div> : null}
          <p className="muted">
            Term {term} fee {money(feeFor(db, student?.classId ?? ""))} · award {money(student ? scholarshipFor(db, student.id, term) : 0)} · paid{" "}
            {money(paidFor(db, student?.id ?? "", term))} · balance {money(student ? balanceFor(db, student, term) : 0)}
          </p>
          <div className="form-row">
            <Field label="Amount (GH₵)">
              <input
                type="number"
                min={1}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="Method">
              <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}>
                <option>Mobile Money</option>
                <option>Cash</option>
                <option>Bank</option>
                {paystackKey ? <option>Paystack</option> : null}
              </select>
            </Field>
          </div>
          {form.method === "Paystack" ? (
            <Field label="Payer email" hint="Paystack sends the receipt to this email address.">
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.com" />
            </Field>
          ) : null}
          <Field label="Receipt number" hint="Leave empty and the system will make one.">
            <input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="RCP-1042" />
          </Field>
          <Field label="Note">
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Optional" />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
