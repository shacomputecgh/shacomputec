import { useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import { classNameById, defaultClassId, expenseTotal, isOverdue, money, newId, openLoans, studentsInClass, todayISO } from "../lib/store";
import { draftGuardianMessage } from "../lib/workAI";
import type { Expense, HealthRecord, InventoryItem, LibraryBook, Visitor } from "../lib/types";
import { Badge, Bar, Card, CardHead, Empty, Field, Modal, PageHead, Stat, ClassOptions, plural } from "../components/ui";

/* ---------------- Library ---------------- */

export function Library() {
  const { db, update } = useStore();
  const [issueOpen, setIssueOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [loan, setLoan] = useState({ bookId: db.library[0]?.id ?? "", classId: defaultClassId(db, db.classes), studentId: "" });
  const [book, setBook] = useState({ title: "", author: "", copies: "10" });
  const [error, setError] = useState("");

  const pupils = loan.classId ? studentsInClass(db, loan.classId) : [];
  const out = openLoans(db);
  const overdue = db.loans.filter((l) => !l.returnedOn && isOverdue(l.dueDate)).length;

  function issue() {
    const studentId = loan.studentId || pupils[0]?.id;
    if (!loan.bookId || !studentId) {
      setError("Choose a book and a pupil.");
      return;
    }
    const copies = db.library.find((b) => b.id === loan.bookId)?.copies ?? 0;
    const borrowed = db.loans.filter((l) => l.bookId === loan.bookId && !l.returnedOn).length;
    if (borrowed >= copies) {
      setError("No copy of this book is free. Take one back first.");
      return;
    }
    const due = new Date();
    due.setDate(due.getDate() + 14);
    update((current) => ({
      ...current,
      loans: [
        ...current.loans,
        { id: newId("ln"), bookId: loan.bookId, studentId, dateOut: todayISO(), dueDate: due.toISOString().slice(0, 10) },
      ],
    }));
    setIssueOpen(false);
    setError("");
  }

  function giveBack(loanId: string) {
    update((current) => ({
      ...current,
      loans: current.loans.map((l) => (l.id === loanId ? { ...l, returnedOn: todayISO() } : l)),
    }));
  }

  function addBook() {
    if (!book.title.trim()) {
      setError("Give the book a title.");
      return;
    }
    const copies = Number(book.copies);
    if (!Number.isInteger(copies) || copies < 1) {
      setError("Enter the copies as a whole number of one or more.");
      return;
    }
    const entry: LibraryBook = { id: newId("b"), title: book.title.trim(), author: book.author.trim() || "Unknown", copies };
    update((current) => ({ ...current, library: [...current.library, entry] }));
    setBook({ title: "", author: "", copies: "10" });
    setBookOpen(false);
    setError("");
  }

  return (
    <>
      <PageHead
        title="Library"
        subtitle="Books, loans and overdue returns."
        actions={<><button className="btn" onClick={() => { setError(""); setBookOpen(true); }}>Add book</button><button className="btn btn-primary" onClick={() => { setError(""); setLoan({ ...loan, studentId: pupils[0]?.id ?? "" }); setIssueOpen(true); }}>Issue book</button></>}
      />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Titles" value={db.library.length} />
        <Stat label="Copies" value={db.library.reduce((sum, b) => sum + b.copies, 0)} />
        <Stat label="On loan" value={out} />
        <Stat label="Overdue" value={overdue} foot={<span className={overdue ? "trend-down" : ""}>{overdue ? "Send a reminder" : "All clear"}</span>} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Books" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Title</th><th>Author</th><th className="num">Copies</th><th className="num">Out</th><th className="num">Available</th></tr></thead>
            <tbody>
              {db.library.map((b) => {
                const borrowed = db.loans.filter((l) => l.bookId === b.id && !l.returnedOn).length;
                return (
                  <tr key={b.id}>
                    <td>{b.title}</td><td>{b.author}</td><td className="num">{b.copies}</td>
                    <td className="num">{borrowed}</td>
                    <td className="num">{b.copies - borrowed}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHead title="Loans" action={<span className="muted">Two weeks per book</span>} />
        {db.loans.length === 0 ? <Empty text="No loans yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pupil</th><th>Book</th><th>Out</th><th>Due</th><th>Status</th><th /></tr></thead>
              <tbody>
                {[...db.loans].sort((a, b) => b.dateOut.localeCompare(a.dateOut)).map((l) => {
                  const pupil = db.students.find((s) => s.id === l.studentId);
                  const b = db.library.find((x) => x.id === l.bookId);
                  const late = !l.returnedOn && isOverdue(l.dueDate);
                  return (
                    <tr key={l.id}>
                      <td>{pupil?.name}</td>
                      <td>{b?.title}</td>
                      <td>{new Date(l.dateOut).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                      <td>{new Date(l.dueDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                      <td><Badge tone={l.returnedOn ? "green" : late ? "red" : "amber"}>{l.returnedOn ? "Returned" : late ? "Overdue" : "Out"}</Badge></td>
                      <td className="num">{l.returnedOn ? null : <button className="btn btn-sm" onClick={() => giveBack(l.id)}>Return</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {issueOpen ? (
        <Modal title="Issue book" onClose={() => { setIssueOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setIssueOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={issue}>Issue</button></>}>
          {error ? <div className="alert alert-error">{error}</div> : null}
          <Field label="Book">
            <select value={loan.bookId} onChange={(e) => setLoan({ ...loan, bookId: e.target.value })}>{db.library.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select>
          </Field>
          <div className="form-row">
            <Field label="Class">
              <select value={loan.classId} onChange={(e) => { const list = studentsInClass(db, e.target.value); setLoan({ ...loan, classId: e.target.value, studentId: list[0]?.id ?? "" }); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Pupil">
              <select value={loan.studentId} onChange={(e) => setLoan({ ...loan, studentId: e.target.value })}>
                {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>The due date is two weeks from today.</p>
        </Modal>
      ) : null}

      {bookOpen ? (
        <Modal title="Add book" error={error} onClose={() => { setBookOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setBookOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={addBook}>Add</button></>}>
          <Field label="Title"><input value={book.title} onChange={(e) => setBook({ ...book, title: e.target.value })} autoFocus /></Field>
          <Field label="Author"><input value={book.author} onChange={(e) => setBook({ ...book, author: e.target.value })} /></Field>
          <Field label="Copies"><input type="number" min={1} value={book.copies} onChange={(e) => setBook({ ...book, copies: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Inventory ---------------- */

const CONDITIONS: InventoryItem["condition"][] = ["Good", "Fair", "Poor"];

export function Inventory() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", category: "Furniture", quantity: "1", condition: "Good" as InventoryItem["condition"], location: "" });
  const [error, setError] = useState("");

  function setQty(id: string, quantity: number) {
    if (!Number.isFinite(quantity)) return;
    const clean = Math.max(0, Math.floor(quantity));
    update((current) => ({ ...current, inventory: current.inventory.map((i) => (i.id === id ? { ...i, quantity: clean } : i)) }));
  }

  function setCondition(id: string, condition: InventoryItem["condition"]) {
    update((current) => ({ ...current, inventory: current.inventory.map((i) => (i.id === id ? { ...i, condition } : i)) }));
  }

  function add() {
    if (!form.name.trim()) {
      setError("Give the item a name.");
      return;
    }
    const quantity = Number(form.quantity);
    if (!Number.isInteger(quantity) || quantity < 0) {
      setError("Enter the quantity as a whole number of zero or more.");
      return;
    }
    const item: InventoryItem = {
      id: newId("iv"),
      name: form.name.trim(),
      category: form.category,
      quantity,
      condition: form.condition,
      location: form.location.trim() || "Store",
    };
    update((current) => ({ ...current, inventory: [...current.inventory, item] }));
    setForm({ name: "", category: "Furniture", quantity: "1", condition: "Good", location: "" });
    setOpen(false);
    setError("");
  }

  const poor = db.inventory.filter((i) => i.condition === "Poor").length;

  return (
    <>
      <PageHead title="Inventory" subtitle="School property: furniture, ICT, stationery and sports items." actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add item</button>} />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Item types" value={db.inventory.length} />
        <Stat label="Total units" value={db.inventory.reduce((sum, i) => sum + i.quantity, 0)} />
        <Stat label="In poor condition" value={poor} foot={<span className="trend-down">Replace or repair</span>} />
        <Stat label="Categories" value={new Set(db.inventory.map((i) => i.category)).size} />
      </div>
      <Card>
        <CardHead title="Property register" action={<span className="muted">Change a number and press Tab to save</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Item</th><th>Category</th><th className="num">Quantity</th><th>Condition</th><th>Location</th></tr></thead>
            <tbody>
              {db.inventory.map((i) => (
                <tr key={i.id}>
                  <td>{i.name}</td><td>{i.category}</td>
                  <td className="num"><input type="number" min={0} defaultValue={i.quantity} style={{ width: 80 }} onBlur={(e) => { const qty = Number.isFinite(Number(e.target.value)) ? Math.max(0, Math.floor(Number(e.target.value))) : i.quantity; e.target.value = String(qty); setQty(i.id, qty); }} /></td>
                  <td>
                    <select value={i.condition} onChange={(e) => setCondition(i.id, e.target.value as InventoryItem["condition"])} style={{ width: 110 }}>
                      {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </td>
                  <td>{i.location}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {open ? (
        <Modal title="Add item" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Add</button></>}>
          <Field label="Item name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <div className="form-row">
            <Field label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {["Furniture", "ICT", "Stationery", "Sports", "Health", "Other"].map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Quantity"><input type="number" min={0} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
          </div>
          <div className="form-row">
            <Field label="Condition">
              <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value as InventoryItem["condition"] })}>
                {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Location"><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Expenses ---------------- */

const EXPENSE_CATEGORIES = ["Utilities", "Repairs", "Stationery", "Transport", "Feeding", "Sports", "Salaries", "Other"];

export function Expenses() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("All");
  const [form, setForm] = useState({ item: "", category: "Stationery", amount: "", paidTo: "" });
  const [error, setError] = useState("");

  const rows = useMemo(
    () => db.expenses.filter((e) => category === "All" || e.category === category).sort((a, b) => b.date.localeCompare(a.date)),
    [db.expenses, category]
  );
  const byCategory = EXPENSE_CATEGORIES.map((c) => ({ c, total: expenseTotal(db, c) })).filter((x) => x.total > 0);
  const total = expenseTotal(db);
  const top = [...byCategory].sort((a, b) => b.total - a.total)[0];

  function add() {
    const amount = Number(form.amount);
    if (!form.item.trim()) {
      setError("Say what was bought or paid for.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter an amount above zero.");
      return;
    }
    const entry: Expense = {
      id: newId("ex"),
      date: todayISO(),
      item: form.item.trim(),
      category: form.category,
      amount,
      paidTo: form.paidTo.trim() || "—",
    };
    update((current) => ({ ...current, expenses: [entry, ...current.expenses] }));
    setForm({ item: "", category: "Stationery", amount: "", paidTo: "" });
    setOpen(false);
    setError("");
  }

  return (
    <>
      <PageHead title="Expenses" subtitle="What the school spends, by category." actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Add expense</button>} />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Total spent" value={money(total)} foot={<span>{plural(db.expenses.length, "payment")}</span>} />
        <Stat label="Largest category" value={top?.c ?? "—"} foot={<span>{top ? money(top.total) : ""}</span>} />
        <Stat label="This month" value={money(db.expenses.filter((e) => e.date.slice(0, 7) === todayISO().slice(0, 7)).reduce((s, e) => s + e.amount, 0))} />
        <Stat label="Average payment" value={db.expenses.length ? money(total / db.expenses.length) : "—"} />
      </div>
      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="By category" />
          <div className="card-body">
            {byCategory.map((row) => <Bar key={row.c} label={row.c} value={row.total} max={Math.max(...byCategory.map((x) => x.total), 1)} gold />)}
            {byCategory.length === 0 ? <p className="muted">No expenses yet.</p> : null}
          </div>
        </Card>
        <Card>
          <CardHead title="Spending note" />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>Money collected from fees this term is compared with spending on the Finance page.</p>
            <p className="muted" style={{ marginBottom: 0 }}>Keep a receipt number on the paper record for every line here.</p>
          </div>
        </Card>
      </div>
      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option>All</option>
                {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">{rows.length} lines</div>
          </div>
        </div>
        {rows.length === 0 ? <Empty text="No expenses in this category." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Item</th><th>Category</th><th>Paid to</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td>{new Date(e.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td>{e.item}</td><td>{e.category}</td><td>{e.paidTo}</td>
                    <td className="num">{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Add expense" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save</button></>}>
          <Field label="What was bought or paid for"><input value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })} autoFocus /></Field>
          <div className="form-row">
            <Field label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Amount (GH₵)"><input type="number" min={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          </div>
          <Field label="Paid to"><input value={form.paidTo} onChange={(e) => setForm({ ...form, paidTo: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Health ---------------- */

export function Health() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [form, setForm] = useState({ studentId: "", complaint: "", treatment: "", referred: false });
  const [error, setError] = useState("");
  const pupils = classId ? studentsInClass(db, classId) : [];
  const referrals = db.health.filter((h) => h.referred).length;

  function add() {
    const studentId = form.studentId || pupils[0]?.id;
    if (!studentId || !form.complaint.trim()) {
      setError("Choose a pupil and say what is wrong.");
      return;
    }
    const entry: HealthRecord = {
      id: newId("h"),
      studentId,
      date: todayISO(),
      complaint: form.complaint.trim(),
      treatment: form.treatment.trim() || "Rest and water",
      attendedBy: "Sick bay",
      referred: form.referred,
    };
    update((current) => ({ ...current, health: [entry, ...current.health] }));
    setForm({ studentId: "", complaint: "", treatment: "", referred: false });
    setOpen(false);
    setError("");
  }

  return (
    <>
      <PageHead title="Health Records" subtitle="Sick bay visits and referrals." actions={<button className="btn btn-primary" onClick={() => { setError(""); setForm({ ...form, studentId: pupils[0]?.id ?? "" }); setOpen(true); }}>Record visit</button>} />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Visits logged" value={db.health.length} />
        <Stat label="Referred to clinic" value={referrals} foot={<span className="trend-down">Follow up with guardians</span>} />
        <Stat label="Pupils involved" value={new Set(db.health.map((h) => h.studentId)).size} />
        <Stat label="This month" value={db.health.filter((h) => h.date.slice(0, 7) === todayISO().slice(0, 7)).length} />
      </div>
      <Card>
        <CardHead title="Sick bay register" />
        {db.health.length === 0 ? <Empty text="No health records yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Pupil</th><th>Class</th><th>Complaint</th><th>Treatment</th><th>Status</th></tr></thead>
              <tbody>
                {[...db.health].sort((a, b) => b.date.localeCompare(a.date)).map((h) => {
                  const pupil = db.students.find((s) => s.id === h.studentId);
                  return (
                    <tr key={h.id}>
                      <td>{new Date(h.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                      <td>{pupil?.name}</td>
                      <td>{classNameById(db, pupil?.classId)}</td>
                      <td>{h.complaint}</td><td>{h.treatment}</td>
                      <td><Badge tone={h.referred ? "red" : "green"}>{h.referred ? "Referred" : "Treated"}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open ? (
        <Modal title="Record visit" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Save visit</button></>}>
          <div className="form-row">
            <Field label="Class">
              <select value={classId} onChange={(e) => { const list = studentsInClass(db, e.target.value); setClassId(e.target.value); setForm({ ...form, studentId: list[0]?.id ?? "" }); }}>
                <ClassOptions classes={db.classes} />
              </select>
            </Field>
            <Field label="Pupil">
              <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Complaint"><input value={form.complaint} onChange={(e) => setForm({ ...form, complaint: e.target.value })} placeholder="Headache" /></Field>
          <Field label="Treatment given"><input value={form.treatment} onChange={(e) => setForm({ ...form, treatment: e.target.value })} placeholder="Rest, water, dressing" /></Field>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5 }}>
            <input type="checkbox" checked={form.referred} onChange={(e) => setForm({ ...form, referred: e.target.checked })} style={{ width: "auto" }} />
            Referred to a clinic or hospital
          </label>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Visitors ---------------- */

export function Visitors() {
  const { db, update } = useStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", purpose: "", personToSee: "" });
  const [error, setError] = useState("");
  const inside = db.visitors.filter((v) => !v.timeOut).length;

  function add() {
    if (!form.name.trim() || !form.purpose.trim()) {
      setError("Enter the visitor's name and the purpose of the visit.");
      return;
    }
    const now = new Date();
    const entry: Visitor = {
      id: newId("v"),
      name: form.name.trim(),
      phone: form.phone.trim(),
      purpose: form.purpose.trim(),
      personToSee: form.personToSee.trim() || "Office",
      timeIn: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
    };
    update((current) => ({ ...current, visitors: [entry, ...current.visitors] }));
    setForm({ name: "", phone: "", purpose: "", personToSee: "" });
    setOpen(false);
    setError("");
  }

  function signOut(id: string) {
    const now = new Date();
    update((current) => ({
      ...current,
      visitors: current.visitors.map((v) => (v.id === id ? { ...v, timeOut: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` } : v)),
    }));
  }

  return (
    <>
      <PageHead title="Visitors Log" subtitle="Who came to the school, and why." actions={<button className="btn btn-primary" onClick={() => { setError(""); setOpen(true); }}>Sign in visitor</button>} />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Visitors logged" value={db.visitors.length} />
        <Stat label="Still inside" value={inside} foot={<span className={inside ? "trend-down" : "trend-up"}>{inside ? "Remember to sign out" : "All signed out"}</span>} />
        <Stat label="Signed out" value={db.visitors.filter((v) => v.timeOut).length} />
        <Stat label="Office visits" value={db.visitors.filter((v) => v.personToSee.toLowerCase().includes("administrator") || v.personToSee.toLowerCase().includes("head")).length} />
      </div>
      <Card>
        <CardHead title="Visitor register" />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Time in</th><th>Name</th><th>Phone</th><th>Purpose</th><th>To see</th><th>Time out</th></tr></thead>
            <tbody>
              {db.visitors.map((v) => (
                <tr key={v.id}>
                  <td>{v.timeIn}</td><td>{v.name}</td><td>{v.phone || "—"}</td>
                  <td>{v.purpose}</td><td>{v.personToSee}</td>
                  <td>
                    {v.timeOut ? <span>{v.timeOut}</span> : <button className="btn btn-sm" onClick={() => signOut(v.id)}>Sign out</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {open ? (
        <Modal title="Sign in visitor" error={error} onClose={() => { setOpen(false); setError(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button className="btn btn-primary" onClick={add}>Sign in</button></>}>
          <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
          <div className="form-row">
            <Field label="Phone"><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Person to see"><input value={form.personToSee} onChange={(e) => setForm({ ...form, personToSee: e.target.value })} /></Field>
          </div>
          <Field label="Purpose"><input value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} /></Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Messages ---------------- */

export function Messages() {
  const { db, user, update } = useStore();
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const [channel, setChannel] = useState<"SMS" | "Call" | "WhatsApp">("SMS");
  const [body, setBody] = useState("");
  const [sent, setSent] = useState("");
  const [error, setError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");

  const pupils = classId ? studentsInClass(db, classId) : [];

  async function writeWithAI() {
    setAiBusy(true);
    setAiMsg("");
    setSent("");
    const result = await draftGuardianMessage(db, user!, { classId, channel });
    setBody(result.value.body);
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAiMsg(`Draft written with ${engine}. Check it before you log it.${warning}`);
    setAiBusy(false);
  }
  // Two pupils in one family share a phone number. Send one message to that guardian.
  const guardianList = (() => {
    const seen = new Set<string>();
    return pupils.filter((p) => {
      const phone = p.guardianPhone.trim();
      if (!phone || seen.has(phone)) return false;
      seen.add(phone);
      return true;
    });
  })();

  function send() {
    const text = body.trim();
    if (!text) {
      setSent("");
      setError("Type a message first.");
      return;
    }
    if (!guardianList.length) {
      setSent("");
      setError("No pupil in this class has a guardian phone number.");
      return;
    }
    update((current) => ({
      ...current,
      messages: [
        ...current.messages,
        ...guardianList.map((p) => ({
          id: newId("ms"),
          date: todayISO(),
          channel,
          to: p.guardianPhone.trim(),
          studentId: p.id,
          body: text,
        })),
      ],
    }));
    setSent(`Message queued for ${guardianList.length} ${guardianList.length === 1 ? "guardian" : "guardians"}.`);
    setError("");
    setBody("");
  }

  return (
    <>
      <PageHead title="Guardian Messages" subtitle="A message log for calls and SMS. Nothing leaves this computer." />
      {sent ? <div className="alert alert-info">{sent}</div> : null}
      {error ? <div className="alert alert-error">{error}</div> : null}
      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Send to a class" />
          <div className="card-body">
            <div className="form-row">
              <Field label="Class">
                <select value={classId} onChange={(e) => { setClassId(e.target.value); setSent(""); setError(""); setAiMsg(""); }}><ClassOptions classes={db.classes} /></select>
              </Field>
              <Field label="Channel">
                <select value={channel} onChange={(e) => setChannel(e.target.value as "SMS" | "Call" | "WhatsApp")}>
                  <option>SMS</option><option>Call</option><option>WhatsApp</option>
                </select>
              </Field>
            </div>
            <Field label="Message" hint={`${guardianList.length} ${guardianList.length === 1 ? "guardian" : "guardians"} with a phone number will get this message.`}>
              <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Please clear the term fee before Friday." />
            </Field>
            {aiMsg ? <div className="alert alert-info">{aiMsg}</div> : null}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                className="btn"
                type="button"
                disabled={aiBusy || !pupils.length}
                title="Write a short message from this class's fees and attendance records. Runs only when you click."
                onClick={() => void writeWithAI()}
              >
                {aiBusy ? "Writing…" : "AI Draft"}
              </button>
              <button className="btn btn-primary" onClick={send} disabled={!body.trim()}>
                Log message
              </button>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>The log shows what the school told each guardian. Send the real SMS with your phone.</p>
          </div>
        </Card>
        <Card>
          <CardHead title="Guardian contacts" action={<span className="muted">{user?.name}</span>} />
          <div className="card-body" style={{ maxHeight: 320, overflowY: "auto" }}>
            <table>
              <thead><tr><th>Pupil</th><th>Guardian</th><th>Phone</th></tr></thead>
              <tbody>
                {pupils.map((p) => (
                  <tr key={p.id}><td>{p.name}</td><td>{p.guardian}</td><td>{p.guardianPhone}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Card>
        <CardHead title="Message history" action={<span className="muted">{db.messages.length} entries</span>} />
        {db.messages.length === 0 ? <Empty text="No messages yet." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Channel</th><th>Pupil</th><th>To</th><th>Message</th></tr></thead>
              <tbody>
                {[...db.messages].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40).map((m) => (
                  <tr key={m.id}>
                    <td>{new Date(m.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td><Badge tone={m.channel === "Call" ? "navy" : "gold"}>{m.channel}</Badge></td>
                    <td>{db.students.find((s) => s.id === m.studentId)?.name ?? "—"}</td>
                    <td>{m.to}</td>
                    <td>{m.body}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
