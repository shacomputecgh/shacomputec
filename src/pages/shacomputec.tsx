import { useEffect, useRef, useState } from "react";
import { useStore } from "../lib/StoreContext";
import {
  askLiveAI,
  clearAIConfig,
  exampleCommands,
  getServerAIInfo,
  hasLiveAI,
  loadAIConfig,
  loadOwnAIConfig,
  localAnswer,
  runShacomputecCommand,
  saveAIConfig,
} from "../lib/shacomputec";
import type { AIConfig } from "../lib/shacomputec";
import { useAIStatus } from "../lib/aiStatus";
import { GHANAIAN_LANGUAGES, useI18n } from "../lib/language";
import { Badge, Card, CardHead, Field, PageHead } from "../components/ui";

interface Message {
  id: number;
  role: "user" | "bot";
  text: string;
}

let nextId = 1;

function greeting(): Message {
  return {
    id: nextId++,
    role: "bot",
    text:
      "Hello. I am Shacomputec AI, your school dictionary, encyclopedia and assistant.\n" +
      "Ask me a question, or give me a command to fill SBA scores or report-sheet scores.\n" +
      "Example: Fill SBA for Primary 4A English term 3: Kofi Mensah 15 10 30 15 80",
  };
}

export function ShacomputecAI() {
  const { db, user, update } = useStore();
  const [messages, setMessages] = useState<Message[]>(() => [greeting()]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<AIConfig>(() => loadOwnAIConfig());
  const [configMsg, setConfigMsg] = useState("");
  const { lang, tr, setLang } = useI18n();
  const chatRef = useRef<HTMLDivElement | null>(null);
  const { live, server, trial, ownKey } = useAIStatus();

  useEffect(() => {
    const el = chatRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  function addBot(text: string) {
    setMessages((current) => [...current, { id: nextId++, role: "bot", text }]);
  }

  async function send(sample?: string) {
    const text = (sample ?? input).trim();
    if (!text || busy || !user) return;
    const userMessage: Message = { id: nextId++, role: "user", text };
    const withUser = [...messages, userMessage];
    setMessages(withUser);
    setInput("");
    setBusy(true);
    try {
      // 1. A data command runs in the app, with the same access rules as the pages.
      const outcome = runShacomputecCommand(db, user, text);
      if (outcome.handled) {
        if (outcome.next) update(() => outcome.next!);
        addBot(outcome.reply);
        return;
      }

      // 2. With live AI (the app's server AI or the user's own key), ask the model.
      // It may return a COMMAND line to run.
      const activeConfig = loadAIConfig();
      if (hasLiveAI(activeConfig)) {
        try {
          const turns = withUser.slice(-12).map((m) => ({
            role: m.role === "user" ? ("user" as const) : ("assistant" as const),
            content: m.text,
          }));
          const reply = await askLiveAI(activeConfig, db, user, turns);
          const commandLine = reply.match(/^COMMAND:\s*(.+)$/m);
          if (commandLine) {
            const second = runShacomputecCommand(db, user, commandLine[1]);
            if (second.handled) {
              if (second.next) update(() => second.next!);
              addBot(second.reply);
              return;
            }
          }
          addBot(reply.replace(/^COMMAND:.*$/gm, "").trim() || reply);
          return;
        } catch (error) {
          const detail = error instanceof Error ? error.message : "Unknown error";
          addBot(`${localAnswer(db, user, text)}\n\n(Live AI error: ${detail})`);
          return;
        }
      }

      // 3. Offline brain: school facts, maths, dictionary and help.
      addBot(localAnswer(db, user, text));
    } finally {
      setBusy(false);
    }
  }

  function saveConnection() {
    const clean: AIConfig = {
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
    };
    saveAIConfig(clean);
    setDraft(clean);
    if (hasLiveAI(clean)) setConfigMsg("Your own live AI connection is saved in this browser only.");
    else if (getServerAIInfo().ready) setConfigMsg("The app's live AI is connected. Your own key was not saved.");
    else setConfigMsg("Saved. Fill the address, model and key to connect.");
  }

  function removeConnection() {
    clearAIConfig();
    setDraft({ baseUrl: "", model: "", apiKey: "" });
    setConfigMsg(
      getServerAIInfo().ready
        ? trial.free && trial.ended
          ? "Your own key was removed. Your free AI time for today has ended. It starts again tomorrow."
          : "Your own key was removed. The app's live AI is still connected."
        : "The key was removed from this browser."
    );
  }

  return (
    <>
      <PageHead
        title="Shacomputec AI"
        subtitle="Your school dictionary, encyclopedia and assistant. Ask anything, or give a command to fill SBA and report-sheet scores."
      />

      <div className="ai-layout">
        <Card className="ai-chat-card">
          <CardHead
            title={tr("Chat with Shacomputec AI")}
            action={
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <select
                  className="ai-lang no-translate"
                  aria-label="System language"
                  value={lang}
                  onChange={(e) => setLang(e.target.value)}
                  title="System language"
                >
                  {GHANAIAN_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <Badge tone={live ? "green" : trial.ended ? "amber" : "navy"}>
                  {live
                    ? trial.unlimited
                      ? "Free AI · Developer unlimited"
                      : trial.free && !ownKey
                        ? trial.started
                          ? `Free AI · ${trial.minutesLeft} min left today`
                          : `Free AI · ${server.trialHours || 2} hours daily`
                        : tr("Live AI connected")
                    : trial.ended
                      ? tr("Free AI done for today")
                      : tr("Offline brain")}
                </Badge>
              </div>
            }
          />
          <div className="ai-chat-body" ref={chatRef}>
            {messages.map((m) => (
              <div key={m.id} className={`ai-msg ${m.role === "user" ? "ai-msg-user" : "ai-msg-bot"}`}>
                {m.role === "bot" ? <div className="ai-who">Shacomputec AI</div> : null}
                <div className="ai-text">{m.text}</div>
              </div>
            ))}
            {busy ? (
              <div className="ai-msg ai-msg-bot">
                <div className="ai-who">Shacomputec AI</div>
                <div className="ai-text">{tr("Thinking…")}</div>
              </div>
            ) : null}
          </div>
          <div className="ai-chat-input">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Ask a question or give a command… (Enter to send, Shift+Enter for a new line)"
              aria-label={tr("Message Shacomputec AI")}
            />
            <button className="btn btn-primary" onClick={() => void send()} disabled={busy || !input.trim()}>
              {busy ? tr("Thinking…") : tr("Send")}
            </button>
          </div>
        </Card>

        <div className="ai-side">
          <Card>
            <CardHead title={tr("Try these")} />
            <div className="card-body ai-samples">
              {exampleCommands(db).map((sample) => (
                <button key={sample} className="ai-sample" onClick={() => void send(sample)} disabled={busy}>
                  {sample}
                </button>
              ))}
            </div>
          </Card>

          <Card>
            <CardHead title={tr("Your own AI key (optional)")} />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                {server.ready && trial.free
                  ? trial.unlimited
                    ? "Developer account. Live AI is unlimited on this device with no daily time limit. You can also save your own OpenAI-compatible key below to use a different account."
                    : trial.ended
                    ? "Your free AI time for today has ended. It starts again tomorrow. Save your own OpenAI-compatible key below to continue now. School commands, school facts and maths still work without AI."
                    : trial.started
                      ? `Free AI is on. No key is needed. ${trial.minutesLeft} minute${trial.minutesLeft === 1 ? "" : "s"} left today on this device. It starts again tomorrow. You can also save your own OpenAI-compatible key below to use a different account.`
                      : `Free AI is on. No key is needed. You get ${server.trialHours || 2} hours every day on this device. Today's time starts when you send the first message. You can also save your own OpenAI-compatible key below to use a different account.`
                  : server.ready
                    ? `Live AI is already connected by the app${server.model ? ` (${server.model})` : ""}. Ask any question. You can also add your own OpenAI-compatible key below to use a different account.`
                    : "Live AI is not connected on the server yet. Free AI starts as soon as the server is ready. You can also add your own OpenAI-compatible key below to answer any question now. The offline brain still handles school commands, school facts and maths."}
              </p>
              <Field label={tr("API address")}>
                <input
                  value={draft.baseUrl}
                  onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                  placeholder="https://your-ai-provider.example/v1"
                />
              </Field>
              <Field label={tr("Model")}>
                <input
                  value={draft.model}
                  onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                  placeholder="model-name"
                />
              </Field>
              <Field label={tr("API key")}>
                <input
                  type="password"
                  value={draft.apiKey}
                  onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                  placeholder="Paste your key"
                />
              </Field>
              {configMsg ? <div className="alert alert-info">{configMsg}</div> : null}
              <div className="actions">
                <button className="btn btn-primary" onClick={saveConnection}>
                  {tr("Save connection")}
                </button>
                <button className="btn" onClick={removeConnection}>
                  {tr("Remove key")}
                </button>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title={tr("Commands Shacomputec AI can run")} />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                SBA marks for one pupil or more:
              </p>
              <code className="ai-code">
                Fill SBA for Primary 4A English term 3: Kofi Mensah: test1 15, test2 10, group 30, project 15, exam 80
              </code>
              <p className="muted">The same SBA marks for the whole class:</p>
              <code className="ai-code">
                Fill SBA for Primary 4A English term 3: all pupils test1 15, test2 10, group 30, project 15, exam 80
              </code>
              <p className="muted">Report-sheet scores for named pupils:</p>
              <code className="ai-code">
                Fill report sheet for Primary 4A English term 3: Kofi Mensah: 75; Ama Boateng: 82
              </code>
              <p className="muted">The same report-sheet score for the whole class:</p>
              <code className="ai-code">Fill report sheet for Primary 4A English term 3: all pupils 70</code>
              <p className="muted" style={{ marginBottom: 0 }}>
                Teachers can only change classes and subjects assigned to them. Only the current term can be
                changed. The reply lists every mark that was saved.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
