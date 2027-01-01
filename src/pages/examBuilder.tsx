import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ExamPaperSheet } from "../components/ExamPaperSheet";
import { Badge, Card, CardHead, Field, PageHead } from "../components/ui";
import { useStore } from "../lib/StoreContext";
import { buildExamPaper, downloadPaperPdf, downloadPaperWord, selectBankQuestions } from "../lib/examPaper";
import type { ExamPaper, PaperExam, PaperQuestion } from "../lib/examPaper";
import { generateExamQuestionsAI } from "../lib/aiQuestions";
import { useAIStatus } from "../lib/aiStatus";
import { printPage } from "../lib/pdf";
import type { Question } from "../lib/types";

function matchesFilter(q: Question, exam: PaperExam, subjectId: string, topics: string[]): boolean {
  if (subjectId !== "All" && q.subjectId !== subjectId) return false;
  if (exam !== "All" && q.exam !== exam) return false;
  const topic = q.topic?.trim() || "General";
  return !topics.length || topics.includes(topic);
}

export function ExamBuilder() {
  const { db, portalLevel } = useStore();
  const isShs = portalLevel === "shs";
  const [params] = useSearchParams();
  const examParam = params.get("exam");
  // Basic School works with BECE papers and SHS works with WASSCE papers.
  const allowedExam = (value: string | null): value is PaperExam =>
    value === "Mock" || value === "All" || (isShs ? value === "WASSCE" : value === "BECE");
  const initExam: PaperExam = allowedExam(examParam) ? examParam : "Mock";
  const initSubjectParam = params.get("subject") ?? "";
  const initTopic = params.get("topic") ?? "";
  const autoAll = params.get("all") === "1";
  const autoRan = useRef(false);

  const subjectsWithQuestions = useMemo(() => {
    const ids = new Set(db.questions.map((q) => q.subjectId));
    return db.subjects.filter((subject) => ids.has(subject.id));
  }, [db.questions, db.subjects]);

  const [exam, setExam] = useState<PaperExam>(initExam);
  const [subjectId, setSubjectId] = useState(() => {
    if (initSubjectParam === "All") return "All";
    if (initSubjectParam && subjectsWithQuestions.some((s) => s.id === initSubjectParam)) return initSubjectParam;
    const match = db.questions.find(
      (q) => (initExam === "All" || q.exam === initExam) && subjectsWithQuestions.some((s) => s.id === q.subjectId)
    );
    return match?.subjectId ?? subjectsWithQuestions[0]?.id ?? db.subjects[0]?.id ?? "";
  });
  const [topics, setTopics] = useState<string[]>(() => (initTopic && initTopic !== "All" ? [initTopic] : []));
  const [customTopics, setCustomTopics] = useState<string[]>(() => (initTopic && initTopic !== "All" ? [initTopic] : []));
  const [topicInput, setTopicInput] = useState("");
  const initialPool = useMemo(
    () =>
      autoAll
        ? db.questions.filter((q) =>
            matchesFilter(q, initExam, initSubjectParam === "All" ? "All" : initSubjectParam || "", initTopic && initTopic !== "All" ? [initTopic] : [])
          )
        : [],
    []
  );
  const [objectives, setObjectives] = useState(() =>
    autoAll
      ? String(initialPool.filter((q) => q.type === "Objective").length)
      : String(Math.min(20, db.questions.filter((q) => q.type === "Objective").length) || 20)
  );
  const [written, setWritten] = useState(() =>
    autoAll ? String(initialPool.filter((q) => q.type !== "Objective").length) : "3"
  );
  const [mode, setMode] = useState<"bank" | "ai">("bank");
  const [year, setYear] = useState(() => new Date().getFullYear().toString());
  const [duration, setDuration] = useState("2 hours");
  const [includeAnswers, setIncludeAnswers] = useState(false);
  const [paper, setPaper] = useState<ExamPaper | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const topicOptions = useMemo(() => {
    const set = new Set<string>();
    for (const q of db.questions) {
      if (subjectId !== "All" && q.subjectId !== subjectId) continue;
      if (exam !== "All" && q.exam !== exam) continue;
      set.add(q.topic?.trim() || "General");
    }
    for (const topic of customTopics) set.add(topic);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [db.questions, exam, subjectId, customTopics]);

  useEffect(() => {
    setPaper((current) => (current ? { ...current, includeAnswers } : current));
  }, [includeAnswers]);

  useEffect(() => {
    if (!autoAll || autoRan.current) return;
    autoRan.current = true;
    void buildPaper();
    // Run once for the export link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { live: aiReady, server: aiServer, trial: aiTrial } = useAIStatus();
  const subjectName =
    subjectId === "All" ? "All Subjects" : db.subjects.find((s) => s.id === subjectId)?.name ?? "Subject";
  const subject = db.subjects.find((s) => s.id === subjectId);
  const level =
    exam === "WASSCE"
      ? "SHS"
      : exam === "BECE"
        ? "Basic"
        : exam === "Mock"
          ? subject?.bands && !subject.bands.includes("Basic") && subject.bands.includes("SHS")
            ? "SHS"
            : "Basic"
          : "All";

  function changeExam(value: PaperExam) {
    setExam(value);
    setTopics([]);
    setCustomTopics([]);
    setTopicInput("");
    setPaper(null);
  }

  function changeSubject(value: string) {
    setSubjectId(value);
    setTopics([]);
    setCustomTopics([]);
    setTopicInput("");
    setPaper(null);
  }

  function toggleTopic(topic: string) {
    setTopics((current) => (current.includes(topic) ? current.filter((item) => item !== topic) : [...current, topic]));
  }

  function addCustomTopic() {
    const value = topicInput.trim().replace(/\s+/g, " ");
    if (!value) return;
    const existing = topicOptions.find((topic) => topic.toLowerCase() === value.toLowerCase());
    const name = existing ?? value;
    setCustomTopics((current) => (existing || current.some((topic) => topic.toLowerCase() === value.toLowerCase()) ? current : [...current, name]));
    setTopics((current) => (current.includes(name) ? current : [...current, name]));
    setTopicInput("");
  }

  function removeCustomTopic(topic: string) {
    setCustomTopics((current) => current.filter((item) => item !== topic));
    setTopics((current) => current.filter((item) => item !== topic));
  }

  async function buildPaper(overrides?: { objectives?: number; written?: number; mode?: "bank" | "ai" }) {
    if (busy) return;
    const objectiveCount = Math.max(0, Math.floor(overrides?.objectives ?? (Number(objectives) || 0)));
    const writtenCount = Math.max(0, Math.floor(overrides?.written ?? (Number(written) || 0)));
    const useMode = overrides?.mode ?? mode;
    if (objectiveCount + writtenCount <= 0) {
      setMsg({ ok: false, text: "Enter the number of objective questions or written questions." });
      return;
    }
    if (useMode === "ai" && (exam === "All" || subjectId === "All")) {
      setMsg({ ok: false, text: "Choose one exam and one subject before you ask the AI to write new questions." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      let questions: PaperQuestion[] = [];
      let title: string | undefined;
      let paperDuration = duration.trim() || "2 hours";
      let note = "";
      if (useMode === "ai") {
        const result = await generateExamQuestionsAI({
          exam: exam === "All" ? "Mock" : exam,
          subjectName,
          level,
          year,
          topics,
          objectives: objectiveCount,
          written: writtenCount,
        });
        questions = result.questions;
        title = result.title;
        if (result.duration) paperDuration = result.duration;
        note = `The AI wrote ${questions.length} question${questions.length === 1 ? "" : "s"}. Check the paper before you print it.`;
      } else {
        const selection = selectBankQuestions(db, {
          exam,
          subjectId,
          topics,
          objectives: objectiveCount,
          written: writtenCount,
          seed: Date.now(),
        });
        questions = selection.questions;
        if (!questions.length) {
          setPaper(null);
          setMsg({ ok: false, text: "No questions match this exam, subject and topic. Pick other topics or choose AI to write new questions." });
          return;
        }
        const missing: string[] = [];
        if (objectiveCount > selection.availableObjectives) {
          missing.push(`${selection.availableObjectives} objective question${selection.availableObjectives === 1 ? "" : "s"}`);
        }
        if (writtenCount > selection.availableWritten) {
          missing.push(`${selection.availableWritten} written question${selection.availableWritten === 1 ? "" : "s"}`);
        }
        note = `Paper set with ${questions.length} question${questions.length === 1 ? "" : "s"} from the Question Bank.`;
        if (missing.length) {
          note += ` The bank has fewer than you asked for (${missing.join(" and ")}). Choose AI to write the rest.`;
        }
      }
      const next = buildExamPaper({
        questions,
        exam,
        subjectName,
        level,
        year: year.trim(),
        duration: paperDuration,
        schoolName: db.school.name,
        includeAnswers,
        title,
      });
      setPaper(next);
      setMsg({ ok: true, text: note });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "The paper could not be set." });
    } finally {
      setBusy(false);
    }
  }

  async function saveWord() {
    if (!paper) return;
    try {
      await downloadPaperWord(paper);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "The Word file could not be saved." });
    }
  }

  async function savePdf() {
    if (!paper) return;
    try {
      await downloadPaperPdf("exam-paper-sheet", paper);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "The PDF file could not be saved." });
    }
  }

  return (
    <>
      <PageHead
        title="Exam Paper Builder"
        subtitle="Set an exam or mock paper by subject and topic. Print it, or download it as Word or PDF."
        actions={paper ? (
          <span className="no-print" style={{ display: "inline-flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn" onClick={printPage}>Print</button>
            <button className="btn" onClick={() => void savePdf()}>Download PDF</button>
            <button className="btn btn-primary" onClick={() => void saveWord()}>Download Word</button>
          </span>
        ) : null}
      />

      <div className="no-print">
        <Card>
          <CardHead
            title="Set the paper"
            action={<Badge tone={mode === "ai" ? "navy" : "gold"}>{mode === "ai" ? "AI writes new questions" : "Questions from the bank"}</Badge>}
          />
          <div className="card-body">
            <div className="form-row">
              <Field label="Exam">
                <select value={exam} onChange={(e) => changeExam(e.target.value as PaperExam)}>
                  <option value="Mock">Mock</option>
                  {isShs ? <option value="WASSCE">WASSCE</option> : <option value="BECE">BECE</option>}
                  <option value="All">All exams (including school questions)</option>
                </select>
              </Field>
              <Field label="Subject">
                <select value={subjectId} onChange={(e) => changeSubject(e.target.value)}>
                  <option value="All">All subjects</option>
                  {subjectsWithQuestions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Year">
                <input value={year} onChange={(e) => setYear(e.target.value)} placeholder="2026" />
              </Field>
              <Field label="Time allowed">
                <input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="2 hours" />
              </Field>
            </div>

            <div className="form-row">
              <Field label="Objective questions">
                <input type="number" min={0} max={100} value={objectives} onChange={(e) => setObjectives(e.target.value)} />
              </Field>
              <Field label="Written / practical questions">
                <input type="number" min={0} max={30} value={written} onChange={(e) => setWritten(e.target.value)} />
              </Field>
              <Field label="Where the questions come from">
                <select value={mode} onChange={(e) => setMode(e.target.value as "bank" | "ai")}>
                  <option value="bank">Pick from the Question Bank</option>
                  <option value="ai">AI writes new questions on the topics</option>
                </select>
              </Field>
            </div>

            {mode === "ai" ? (
              <p className="muted" style={{ marginTop: 0 }}>
                {aiReady
                  ? aiTrial.unlimited
                    ? "Developer account. Live AI is unlimited on this device. The AI writes new questions for the chosen subject and topics. Check every question before you use the paper."
                    : aiServer.free && !aiTrial.started
                    ? `Free AI is on. No key is needed. You get ${aiServer.trialHours || 2} hours every day on this device, and today's time starts with this paper. The AI writes new questions for the chosen subject and topics. Check every question before you use the paper.`
                    : "The connected AI writes new questions for the chosen subject and topics. Check every question before you use the paper."
                  : aiTrial.ended
                    ? "Your free AI time for today has ended. It starts again tomorrow. Add your own key in Shacomputec AI to write new questions now, or pick questions from the Question Bank."
                    : "Live AI is not connected yet. Add your own key in Shacomputec AI, or ask the developer to set the server AI key. Until then, pick questions from the Question Bank."}
              </p>
            ) : null}

            <Field
              label="Topics"
              hint="Tick one or more topics, or type your own topic below. Leave every box empty to use all topics for the subject."
            >
              <div className="exam-topic-list">
                {topicOptions.map((topic) => (
                  <span key={topic} className="exam-topic-item">
                    <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <input type="checkbox" checked={topics.includes(topic)} onChange={() => toggleTopic(topic)} />
                      <span>{topic}</span>
                    </label>
                    {customTopics.includes(topic) ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ marginLeft: "auto" }}
                        onClick={() => removeCustomTopic(topic)}
                        title={`Remove your topic "${topic}"`}
                        aria-label={`Remove your topic ${topic}`}
                      >
                        ×
                      </button>
                    ) : null}
                  </span>
                ))}
                {!topicOptions.length ? <span className="muted">No topics in the bank yet. Add your own topic below.</span> : null}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                <input
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomTopic();
                    }
                  }}
                  placeholder="Type your own topic, e.g. Fractions"
                  aria-label="Add your own topic"
                  style={{ flex: 1, minWidth: 200 }}
                />
                <button className="btn" type="button" onClick={addCustomTopic} disabled={!topicInput.trim()}>Add topic</button>
              </div>
            </Field>

            <div className="form-row" style={{ alignItems: "center" }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 36 }}>
                <input type="checkbox" checked={includeAnswers} onChange={(e) => setIncludeAnswers(e.target.checked)} />
                <span>Add the answer key and marking guide at the end of the paper</span>
              </label>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <button
                  className="btn btn-primary"
                  disabled={busy || (mode === "ai" && !aiReady)}
                  onClick={() => void buildPaper()}
                >
                  {busy ? "Setting the paper…" : mode === "ai" ? "Set paper with AI" : exam === "Mock" ? "Set mock paper" : "Set exam paper"}
                </button>
                {topics.length ? (
                  <button className="btn" onClick={() => setTopics([])}>Clear topics</button>
                ) : null}
              </div>
            </div>
            {msg ? <div className={`alert ${msg.ok ? "alert-info" : "alert-error"}`}>{msg.text}</div> : null}
          </div>
        </Card>
      </div>

      {paper ? (
        <div style={{ marginTop: 16 }}>
          <div className="no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end", marginBottom: 10 }}>
            <button className="btn" onClick={printPage}>Print</button>
            <button className="btn" onClick={() => void savePdf()}>Download PDF</button>
            <button className="btn btn-primary" onClick={() => void saveWord()}>Download Word</button>
          </div>
          <ExamPaperSheet paper={paper} id="exam-paper-sheet" />
        </div>
      ) : (
        <Card>
          <div className="card-body muted">
            Choose the exam, subject, topics and number of questions, then press the button to set the paper. The paper shows here. You can print it or save it as Word or PDF.
          </div>
        </Card>
      )}
    </>
  );
}
