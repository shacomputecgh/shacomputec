import { useRef, useState } from "react";
import { askLiveAIJson, hasLiveAI, loadAIConfig } from "../lib/shacomputec";
import { useAIStatus } from "../lib/aiStatus";
import { Badge } from "./ui";

/**
 * One setting change the AI helper may make. The page owns the change and
 * returns a short line that says what happened. `params` tells the model the
 * shape of the arguments in plain words.
 */
export interface SettingsAIAction {
  id: string;
  description: string;
  params?: string;
  run: (params: Record<string, unknown>) => string | Promise<string>;
}

interface Entry {
  id: number;
  role: "user" | "ai";
  text: string;
}

let nextEntryId = 1;

function parseJsonObject(reply: string): Record<string, unknown> | null {
  try {
    const raw = reply.replace(/```(?:json)?/gi, "");
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Small AI assistant that sits inside a settings page. It reads the current
 * settings, turns a plain-English request into the page's own actions and runs
 * them. Without live AI it falls back to the page's built-in command reader.
 */
export default function SettingsAI({
  area,
  intro,
  getContext,
  actions,
  suggestions,
  local,
}: {
  area: string;
  intro: string;
  /** Current settings as short text or JSON. Must not include secret keys. */
  getContext: () => string;
  actions: SettingsAIAction[];
  suggestions: string[];
  /** Built-in command reader used when live AI is not connected. */
  local?: (text: string) => string | Promise<string> | null;
}) {
  const { live } = useAIStatus();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Entry[]>([]);
  const logRef = useRef<HTMLDivElement | null>(null);

  async function runLocal(text: string): Promise<string> {
    if (!local) return "Live AI is not connected. Open Shacomputec AI and connect a key, then ask again.";
    const result = await local(text);
    if (result) return result;
    return "Live AI is not connected. Open Shacomputec AI to connect, or ask for one of the example changes in simple words.";
  }

  async function send(sample?: string) {
    const text = (sample ?? input).trim();
    if (!text || busy) return;
    setInput("");
    setLog((current) => [...current.slice(-5), { id: nextEntryId++, role: "user", text }]);
    setBusy(true);
    let reply = "";
    try {
      const config = loadAIConfig();
      if (hasLiveAI(config)) {
        const actionLines = actions
          .map((a) => `- ${a.id}: ${a.description}${a.params ? ` Params: ${a.params}` : " Params: none"}`)
          .join("\n");
        const prompt = [
          `You are Shacomputec AI inside the SkulFlow "${area}" page. Help the user change settings. Use very simple English.`,
          `Current settings: ${getContext()}`,
          "You may run only these actions:",
          actionLines,
          `The user says: ${text}`,
          "Reply with one JSON object only, in this shape:",
          '{"reply":"short message for the user","actions":[{"id":"action_id","params":{}}]}',
          "Rules: use only listed action ids. If nothing should change, return actions: []. Never invent values for passwords or keys. When asked to write text (for example a welcome message), write it and pass it in the matching text parameter.",
        ].join("\n");
        try {
          const raw = await askLiveAIJson(config, prompt);
          const parsed = parseJsonObject(raw);
          if (parsed && typeof parsed.reply === "string") {
            reply = parsed.reply.trim();
            const planned = Array.isArray(parsed.actions) ? parsed.actions : [];
            const done: string[] = [];
            for (const item of planned) {
              if (!item || typeof item !== "object") continue;
              const entry = item as Record<string, unknown>;
              const action = actions.find((a) => a.id === entry.id);
              if (!action) continue;
              const params = entry.params && typeof entry.params === "object" ? (entry.params as Record<string, unknown>) : {};
              try {
                done.push(await action.run(params));
              } catch (err) {
                done.push(`Could not apply ${action.id}: ${err instanceof Error ? err.message : "Unknown error"}.`);
              }
            }
            if (done.length) reply = `${reply}\n${done.map((line) => `• ${line}`).join("\n")}`;
          } else {
            reply = raw.trim();
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : "The live AI did not answer.";
          const localReply = await runLocal(text);
          reply = `${localReply}\n\n(Live AI: ${detail})`;
        }
      } else {
        reply = await runLocal(text);
      }
    } catch (error) {
      reply = `Could not apply that change: ${error instanceof Error ? error.message : "Unknown error"}.`;
    }
    setLog((current) => [...current.slice(-7), { id: nextEntryId++, role: "ai", text: reply }]);
    setBusy(false);
    window.setTimeout(() => {
      if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    }, 20);
  }

  return (
    <section className="settings-ai no-print" aria-label={`AI helper for ${area}`}>
      <div className="settings-ai-head">
        <span className="settings-ai-mark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
          </svg>
        </span>
        <div className="settings-ai-title">
          <h3>AI settings helper</h3>
          <p>{intro}</p>
        </div>
        <Badge tone={live ? "green" : "navy"}>{live ? "Live AI ready" : "Built-in helper"}</Badge>
      </div>

      <div className="settings-ai-suggestions">
        {suggestions.map((sample) => (
          <button key={sample} type="button" className="settings-ai-chip" disabled={busy} onClick={() => void send(sample)}>
            {sample}
          </button>
        ))}
      </div>

      {log.length ? (
        <div className="settings-ai-log" ref={logRef} aria-live="polite">
          {log.map((entry) => (
            <div key={entry.id} className={`settings-ai-msg ${entry.role === "user" ? "is-user" : "is-ai"}`}>
              <span>{entry.role === "user" ? "You" : "AI"}</span>
              <p>{entry.text}</p>
            </div>
          ))}
          {busy ? <div className="settings-ai-msg is-ai"><span>AI</span><p>Thinking…</p></div> : null}
        </div>
      ) : null}

      <div className="settings-ai-input">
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
          placeholder={`Tell the AI what to change in ${area}…`}
          aria-label={`Ask AI to change ${area}`}
        />
        <button type="button" className="btn btn-primary" disabled={busy || !input.trim()} onClick={() => void send()}>
          {busy ? "Working…" : "Ask AI"}
        </button>
        {log.length ? (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setLog([])}>
            Clear
          </button>
        ) : null}
      </div>
    </section>
  );
}
