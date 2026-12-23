import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { newId, todayISO } from "../lib/store";
import { draftNotice } from "../lib/workAI";
import { Card, Empty, Field, Modal, PageHead } from "../components/ui";

export default function Notices() {
  const { db, user, update } = useStore();
  const canPost = user!.role !== "teacher";
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", body: "" });
  const [error, setError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const sorted = [...db.notices].sort((a, b) => b.date.localeCompare(a.date));

  async function writeWithAI() {
    setAiBusy(true);
    setAiMsg("");
    const result = await draftNotice(db, user!, form.title);
    setForm((current) => ({ title: current.title.trim() || result.value.title, body: result.value.body }));
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAiMsg(`Draft written with ${engine}. Check it before you post.${warning}`);
    setAiBusy(false);
  }

  function save() {
    if (!canPost) return;
    if (!form.title.trim() || !form.body.trim()) {
      setError("Add a title and a message.");
      return;
    }
    update((current) => ({
      ...current,
      notices: [
        { id: newId("n"), title: form.title.trim(), body: form.body.trim(), date: todayISO(), author: user!.name },
        ...current.notices,
      ],
    }));
    setForm({ title: "", body: "" });
    setError("");
    setOpen(false);
  }

  function remove(id: string) {
    update((current) => ({ ...current, notices: current.notices.filter((n) => n.id !== id) }));
  }

  return (
    <>
      <PageHead
        title="Notices"
        subtitle="Messages for staff and guardians. They also show on the dashboard."
        actions={canPost ? <button className="btn btn-primary" onClick={() => { setError(""); setAiMsg(""); setOpen(true); }}>New notice</button> : undefined}
      />

      {sorted.length === 0 ? (
        <Card>
          <Empty text="No notices yet." />
        </Card>
      ) : (
        <div className="grid" style={{ gap: 14 }}>
          {sorted.map((notice) => (
            <Card key={notice.id}>
              <div className="card-body">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "start" }}>
                  <div>
                    <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>{notice.title}</h3>
                    <div className="muted" style={{ marginBottom: 10 }}>
                      {new Date(notice.date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} ·{" "}
                      {notice.author}
                    </div>
                    <p style={{ margin: 0 }}>{notice.body}</p>
                  </div>
                  {canPost ? (
                    <button className="btn btn-sm btn-danger" onClick={() => remove(notice.id)}>
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {open ? (
        <Modal
          title="New notice"
          onClose={() => { setOpen(false); setError(""); setAiMsg(""); }}
          footer={
            <>
              <button
                className="btn"
                type="button"
                disabled={aiBusy}
                title="Write a notice draft from the school calendar and records. Runs only when you click."
                onClick={() => void writeWithAI()}
              >
                {aiBusy ? "Writing…" : "Write with AI"}
              </button>
              <button className="btn" onClick={() => { setOpen(false); setAiMsg(""); }}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={save}>
                Post notice
              </button>
            </>
          }
        >
          {error ? <div className="alert alert-error">{error}</div> : null}
          {aiMsg ? <div className="alert alert-info">{aiMsg}</div> : null}
          <Field label="Title" hint="Type a short topic, or leave it empty and let AI write the title.">
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus />
          </Field>
          <Field label="Message">
            <textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}
