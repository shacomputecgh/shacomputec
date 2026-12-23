import { useState } from "react";
import { useStore } from "../lib/StoreContext";
import { Badge, Card, CardHead, Empty, Field, PageHead } from "../components/ui";
import {
  loadOutbox,
  loadSchoolIntegrations,
  saveOutbox,
  saveSchoolIntegrations,
  sendIntegrationMessage,
} from "../lib/integrations";
import type { MessageChannel, OutboxEntry, SchoolIntegrations } from "../lib/integrations";

interface Recipient {
  id: string;
  name: string;
  phone: string;
  email: string;
}

const CHANNELS: MessageChannel[] = ["SMS", "Email", "WhatsApp", "Call"];

export function SmsCenter() {
  const { db, user } = useStore();
  const [tab, setTab] = useState<"send" | "api">("send");
  const [settings, setSettings] = useState<SchoolIntegrations>(() => loadSchoolIntegrations());
  const [draft, setDraft] = useState<SchoolIntegrations>(() => loadSchoolIntegrations());
  const [apiMsg, setApiMsg] = useState("");
  const [channel, setChannel] = useState<MessageChannel>("SMS");
  const [group, setGroup] = useState<"staff" | "guardians" | "custom">("staff");
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState({ name: "", phone: "", email: "" });
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendNote, setSendNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [outbox, setOutbox] = useState<OutboxEntry[]>(() => loadOutbox());

  const staff: Recipient[] = db.teachers.map((t) => ({ id: `t-${t.id}`, name: t.name, phone: t.phone, email: t.email }));
  // One guardian with the same phone number gets one message, not two for siblings.
  const guardians: Recipient[] = [];
  const guardianPhones = new Set<string>();
  for (const s of db.students.filter((x) => x.active)) {
    const phone = s.guardianPhone.trim();
    if (phone && guardianPhones.has(phone)) continue;
    if (phone) guardianPhones.add(phone);
    guardians.push({ id: `g-${s.id}`, name: `${s.guardian} (${s.name})`, phone: s.guardianPhone, email: "" });
  }
  const customRecipients: Recipient[] = [{ id: "custom", name: custom.name.trim() || "Custom recipient", phone: custom.phone.trim(), email: custom.email.trim() }];
  const recipients = group === "staff" ? staff : group === "guardians" ? guardians : customRecipients;
  const contactOf = (r: Recipient) => (channel === "Email" ? r.email : r.phone).trim();
  const selected = group === "custom"
    ? customRecipients.filter((r) => contactOf(r))
    : recipients.filter((r) => picked.includes(r.id) && contactOf(r));
  const missingContact = group === "custom" ? 0 : recipients.filter((r) => picked.includes(r.id) && !contactOf(r)).length;

  function changeGroup(next: "staff" | "guardians" | "custom") {
    setGroup(next);
    setPicked([]);
    setSendNote(null);
  }

  function toggle(id: string) {
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  }

  async function sendAll() {
    if (sending) return;
    if (!selected.length) {
      setSendNote({ ok: false, text: `Pick at least one recipient with a ${channel === "Email" ? "email address" : "phone number"}.` });
      return;
    }
    if (channel === "Email" && !subject.trim()) {
      setSendNote({ ok: false, text: "Type the email subject." });
      return;
    }
    if (channel !== "Call" && !message.trim()) {
      setSendNote({ ok: false, text: "Type the message." });
      return;
    }
    setSending(true);
    const entries: OutboxEntry[] = [];
    let sent = 0;
    for (const r of selected) {
      const result = await sendIntegrationMessage(settings, {
        channel,
        to: contactOf(r),
        recipientName: r.name,
        subject: subject.trim() || undefined,
        message: message.trim(),
      });
      if (result.ok) sent += 1;
      entries.push({
        id: `ob${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        date: new Date().toISOString(),
        channel,
        to: contactOf(r),
        recipientName: r.name,
        subject: subject.trim() || undefined,
        message: message.trim(),
        status: result.ok ? "Sent" : "Failed",
        detail: result.detail,
        by: user?.name ?? "Staff",
      });
    }
    const next = [...entries, ...outbox];
    setOutbox(next);
    saveOutbox(next);
    setSendNote({
      ok: sent === entries.length,
      text: `${sent} of ${entries.length} message${entries.length === 1 ? "" : "s"} sent. The results are in the message log below.`,
    });
    setSending(false);
  }

  function saveApi() {
    const next: SchoolIntegrations = {
      ...draft,
      updatedAt: new Date().toISOString(),
      updatedBy: user?.name ?? "Admin",
    };
    saveSchoolIntegrations(next);
    setSettings(next);
    setDraft(next);
    setApiMsg("API settings saved for this school on this computer only.");
  }

  function saveTab(next: "send" | "api") {
    if (next === "send") {
      setSettings(loadSchoolIntegrations());
      setDraft(loadSchoolIntegrations());
    }
    setTab(next);
  }

  return (
    <>
      <PageHead
        title="SMS Center & API Settings"
        subtitle="Send SMS, email, WhatsApp messages and call notes. Connect your own school API keys."
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            <button className={`btn ${tab === "send" ? "btn-primary" : ""}`} onClick={() => saveTab("send")}>Send message</button>
            <button className={`btn ${tab === "api" ? "btn-primary" : ""}`} onClick={() => saveTab("api")}>API settings</button>
          </div>
        }
      />

      {tab === "send" ? (
        <div className="grid grid-2">
          <Card>
            <CardHead
              title="Compose a message"
              action={<Badge tone={settings.gatewayUrl.trim() ? "green" : "amber"}>{settings.gatewayUrl.trim() ? "Gateway ready" : "Gateway not set"}</Badge>}
            />
            <div className="card-body">
              {!settings.gatewayUrl.trim() ? (
                <div className="alert alert-info">
                  No message gateway URL is set yet. Open <strong>API settings</strong> and add your own gateway and
                  provider keys first. Until then, sending will fail and the log will show the reason.
                </div>
              ) : null}
              {sendNote ? <div className={`alert ${sendNote.ok ? "alert-info" : "alert-error"}`}>{sendNote.text}</div> : null}

              <div className="form-row">
                <Field label="Channel">
                  <select value={channel} onChange={(e) => { setChannel(e.target.value as MessageChannel); setSendNote(null); }}>
                    {CHANNELS.map((c) => <option key={c} value={c}>{c === "Call" ? "Call / callback note" : c}</option>)}
                  </select>
                </Field>
                <Field label="Recipients">
                  <select value={group} onChange={(e) => changeGroup(e.target.value as "staff" | "guardians" | "custom")}>
                    <option value="staff">Staff members</option>
                    <option value="guardians">Parents / guardians</option>
                    <option value="custom">One custom recipient</option>
                  </select>
                </Field>
              </div>

              {group === "custom" ? (
                <div className="form-row">
                  <Field label="Name"><input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} placeholder="Name or receipt label" /></Field>
                  <Field label="Phone"><input value={custom.phone} onChange={(e) => setCustom({ ...custom, phone: e.target.value })} placeholder="+233..." /></Field>
                </div>
              ) : null}
              {group === "custom" ? (
                <Field label="Email address"><input value={custom.email} onChange={(e) => setCustom({ ...custom, email: e.target.value })} placeholder="name@example.com" /></Field>
              ) : null}

              {group !== "custom" ? (
                <div className="field">
                  <label>Choose people ({recipients.length})</label>
                  <div className="recipient-list">
                    {recipients.length === 0 ? <span className="muted">No people in this list.</span> : null}
                    {recipients.map((r) => (
                      <label key={r.id} className="recipient-row">
                        <input type="checkbox" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} />
                        <span>{r.name}</span>
                        <span className="muted">{contactOf(r) || "no contact for this channel"}</span>
                      </label>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button className="btn btn-sm" onClick={() => setPicked(recipients.filter((r) => contactOf(r)).map((r) => r.id))}>Select all with contact</button>
                    <button className="btn btn-sm" onClick={() => setPicked([])}>Clear</button>
                  </div>
                  {missingContact ? <div className="muted" style={{ marginTop: 6 }}>{missingContact} picked recipient(s) have no {channel === "Email" ? "email address" : "phone number"} and will be skipped.</div> : null}
                </div>
              ) : null}

              {channel === "Email" ? (
                <Field label="Subject"><input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Message subject" /></Field>
              ) : null}
              {channel === "Call" ? (
                <Field label="Call note" hint="Type the phone number in the phone field. The gateway can place the call or save the callback note.">
                  <textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What should the call say?" />
                </Field>
              ) : (
                <Field label="Message" hint="For a payment receipt, write the pupil name, amount paid, date and balance. Example: Thank you. We received GH₵ 300 for Ama Boateng, Term 2. Balance: GH₵ 0.">
                  <textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Type your message…" />
                </Field>
              )}

              <div className="actions">
                <button className="btn btn-primary" onClick={() => void sendAll()} disabled={sending || selected.length === 0}>
                  {sending ? "Sending…" : `Send to ${selected.length} recipient${selected.length === 1 ? "" : "s"}`}
                </button>
              </div>
              <p className="muted" style={{ marginBottom: 0 }}>
                Your school uses its own API keys. The developer keys are never used for school messages.
              </p>
            </div>
          </Card>

          <Card style={{ alignSelf: "start" }}>
            <CardHead title="Message log" action={<button className="btn btn-sm" onClick={() => { saveOutbox([]); setOutbox([]); }} disabled={!outbox.length}>Clear log</button>} />
            {outbox.length === 0 ? (
              <Empty text="No messages sent yet." />
            ) : (
              <div className="table-wrap" style={{ maxHeight: 520, overflowY: "auto" }}>
                <table>
                  <thead>
                    <tr><th>When</th><th>Channel</th><th>To</th><th>Status</th><th>Detail</th></tr>
                  </thead>
                  <tbody>
                    {outbox.map((entry) => (
                      <tr key={entry.id}>
                        <td style={{ whiteSpace: "nowrap" }}>{new Date(entry.date).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                        <td>{entry.channel}</td>
                        <td>{entry.to}<div className="muted">{entry.recipientName}</div></td>
                        <td><Badge tone={entry.status === "Sent" ? "green" : "red"}>{entry.status}</Badge></td>
                        <td style={{ minWidth: 160 }}>{entry.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="grid grid-2">
          <div className="col-span-2">
            <Card>
              <CardHead
                title="This school's API settings"
                action={<button className="btn btn-primary" onClick={saveApi}>Save API settings</button>}
              />
              <div className="card-body">
                <p className="muted" style={{ marginTop: 0 }}>
                  Enter your own accounts and keys for this school. They are saved in this browser on this computer
                  only. They are not the developer's keys, and the developer's vault is never used here. After you
                  deploy the message gateway (the <code>/api/send-message</code> function in this project) on your
                  own hosting, put that address in Gateway URL. The same keys can also be set in the hosting
                  environment.
                </p>
                {apiMsg ? <div className="alert alert-info">{apiMsg}</div> : null}
                {settings.updatedAt ? (
                  <p className="muted">Last saved by {settings.updatedBy || "admin"} on {new Date(settings.updatedAt).toLocaleString("en-GB")}.</p>
                ) : null}

                <h4 className="form-section-title">Message gateway (required for sending)</h4>
                <div className="form-row">
                  <Field label="Gateway URL" hint="Example: https://your-school.vercel.app/api/send-message or /api/send-message after deployment.">
                    <input value={draft.gatewayUrl} onChange={(e) => setDraft({ ...draft, gatewayUrl: e.target.value })} placeholder="/api/send-message" />
                  </Field>
                  <Field label="Gateway key (optional)" hint="If set, the gateway must get the same value in its SEND_GATEWAY_KEY environment variable.">
                    <input type="password" value={draft.gatewayKey} onChange={(e) => setDraft({ ...draft, gatewayKey: e.target.value })} />
                  </Field>
                </div>

                <h4 className="form-section-title">Email (Resend or any email gateway)</h4>
                <div className="form-row">
                  <Field label="From name"><input value={draft.email.fromName} onChange={(e) => setDraft({ ...draft, email: { ...draft.email, fromName: e.target.value } })} placeholder="SHACOMPUTEC BASIC SCHOOL" /></Field>
                  <Field label="From email"><input value={draft.email.fromEmail} onChange={(e) => setDraft({ ...draft, email: { ...draft.email, fromEmail: e.target.value } })} placeholder="office@yourschool.com" /></Field>
                </div>
                <Field label="Email API key"><input type="password" value={draft.email.apiKey} onChange={(e) => setDraft({ ...draft, email: { ...draft.email, apiKey: e.target.value } })} placeholder="re_..." /></Field>

                <h4 className="form-section-title">SMS (BulkSMSGH or your SMS gateway)</h4>
                <div className="form-row">
                  <Field label="SMS endpoint"><input value={draft.sms.endpoint} onChange={(e) => setDraft({ ...draft, sms: { ...draft.sms, endpoint: e.target.value } })} placeholder="https://sms.bulksmsgh.com/api/sms/send" /></Field>
                  <Field label="Sender ID"><input value={draft.sms.senderId} onChange={(e) => setDraft({ ...draft, sms: { ...draft.sms, senderId: e.target.value } })} placeholder="School name" /></Field>
                </div>
                <Field label="SMS API key"><input type="password" value={draft.sms.apiKey} onChange={(e) => setDraft({ ...draft, sms: { ...draft.sms, apiKey: e.target.value } })} /></Field>

                <h4 className="form-section-title">WhatsApp (Twilio)</h4>
                <div className="form-row">
                  <Field label="Account SID"><input value={draft.whatsapp.accountSid} onChange={(e) => setDraft({ ...draft, whatsapp: { ...draft.whatsapp, accountSid: e.target.value } })} placeholder="AC..." /></Field>
                  <Field label="Auth token"><input type="password" value={draft.whatsapp.authToken} onChange={(e) => setDraft({ ...draft, whatsapp: { ...draft.whatsapp, authToken: e.target.value } })} /></Field>
                  <Field label="WhatsApp from"><input value={draft.whatsapp.from} onChange={(e) => setDraft({ ...draft, whatsapp: { ...draft.whatsapp, from: e.target.value } })} placeholder="whatsapp:+14155238886" /></Field>
                </div>

                <h4 className="form-section-title">License server (developer use only)</h4>
                <div className="form-row">
                  <Field label="License server URL" hint="For the developer's license server only. Leave empty for a normal school.">
                    <input value={draft.licenseServerUrl} onChange={(e) => setDraft({ ...draft, licenseServerUrl: e.target.value })} placeholder="https://..." />
                  </Field>
                </div>
                <p className="muted">Paystack for school fees is set by an admin in Admin Settings → School fees payment · Your Paystack. Each school uses its own Paystack keys, never the developer's license-sales keys.</p>
                <div className="actions">
                  <button className="btn btn-primary" onClick={saveApi}>Save API settings</button>
                  <button className="btn" onClick={() => saveTab("send")}>Go to Send message</button>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
