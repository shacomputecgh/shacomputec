import { useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { Field, Modal } from "./ui";
import { useStore } from "../lib/StoreContext";
import { newId } from "../lib/store";
import { extractPdfSource } from "../lib/pdfText";
import { extractDocxSource } from "../lib/docxText";
import { parsePdfText } from "../lib/examPaperParser";
import { generateQuestionsFromFile } from "../lib/aiQuestions";
import type { GeneratedQuestion } from "../lib/aiQuestions";
import { useAIStatus } from "../lib/aiStatus";
import { normaliseQuestionText } from "../lib/pastQuestionUpload";
import type { Question } from "../lib/types";
import type { DiagramPiece } from "../lib/pageDiagrams";

/**
 * Upload past questions from a PDF or Word (.docx) file into the Question Bank.
 * CSV and JSON files are not accepted. Only the developer account opens this modal.
 */
export function QuestionUploadModal({ onClose }: { onClose: () => void }) {
  const { db, rawDb, update } = useStore();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfText, setPdfText] = useState("");
  const [pdfMsg, setPdfMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pdfExam, setPdfExam] = useState<"BECE" | "WASSCE" | "Mock">("Mock");
  const [pdfSubject, setPdfSubject] = useState(() => (rawDb.subjects.some((s) => s.id === "ict") ? "ict" : rawDb.subjects[0]?.id ?? ""));
  const [pdfLevel, setPdfLevel] = useState<"KG" | "Primary" | "Basic" | "SHS">("Basic");
  const [pdfYear, setPdfYear] = useState(() => new Date().getFullYear().toString());
  const [pdfTopic, setPdfTopic] = useState("");
  const [pdfWrittenType, setPdfWrittenType] = useState<"Short answer" | "Essay" | "Practical">("Short answer");
  const [pdfMarks, setPdfMarks] = useState("5");
  const [pdfPages, setPdfPages] = useState<{ page: number; text: string; image: string; diagrams: DiagramPiece[] }[]>([]);
  const [pdfDocImages, setPdfDocImages] = useState<string[]>([]);
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfAiBusy, setPdfAiBusy] = useState(false);
  const pdfPreview = useMemo(
    () =>
      parsePdfText(
        pdfText,
        {
          exam: pdfExam,
          subjectId: pdfSubject,
          level: pdfLevel,
          year: pdfYear,
          topic: pdfTopic,
          writtenType: pdfWrittenType,
          writtenMarks: Number(pdfMarks) || 5,
        },
        rawDb.subjects
      ),
    [pdfText, pdfExam, pdfSubject, pdfLevel, pdfYear, pdfTopic, pdfWrittenType, pdfMarks, rawDb.subjects]
  );
  const pdfObjectives = pdfPreview.questions.filter((q) => q.type === "Objective").length;
  const pdfPracticals = pdfPreview.questions.filter((q) => q.type === "Practical").length;
  const pdfEssays = pdfPreview.questions.filter((q) => q.type === "Essay").length;
  const pdfShortAnswers = pdfPreview.questions.filter((q) => q.type === "Short answer").length;
  const pdfMissingAnswers = pdfPreview.questions.filter((q) => q.type === "Objective" && !q.answer).length;
  const { live: pdfAiReady, trial: pdfTrial } = useAIStatus();
  const pdfPictureCount = pdfDocImages.length || pdfPages.filter((page) => page.image).length;
  const pdfDrawingCount = pdfPages.reduce((count, page) => count + (page.diagrams?.length ?? 0), 0);

  async function loadPdfFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPdfBusy(true);
    setPdfMsg(null);
    setPdfText("");
    setPdfPages([]);
    setPdfDocImages([]);
    setPdfFileName(file.name);
    try {
      const buffer = await file.arrayBuffer();
      if (/\.(csv|json)$/i.test(file.name) || file.type === "text/csv" || file.type === "application/json") {
        setPdfMsg({ ok: false, text: "CSV and JSON files are not accepted. Upload a PDF or a Word .docx file only." });
        return;
      }
      if (/\.doc$/i.test(file.name)) {
        setPdfMsg({ ok: false, text: "Old Word .doc files cannot be read. Open the file in Microsoft Word and use Save As to save it as .docx." });
        return;
      }
      if (/\.docx$/i.test(file.name) || file.type.includes("wordprocessingml")) {
        const source = await extractDocxSource(buffer);
        setPdfText(source.text);
        setPdfDocImages(source.images);
        if (!source.text.trim() && !source.images.length) {
          setPdfMsg({ ok: false, text: `No text or pictures were found in ${file.name}.` });
        } else {
          setPdfMsg({
            ok: true,
            text: `Read Word file ${file.name}: ${source.text.trim().length} characters and ${source.images.length} picture${source.images.length === 1 ? "" : "s"}. Press "Add questions from text" or "Generate with AI & add".`,
          });
        }
        return;
      }
      if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        const source = await extractPdfSource(buffer, { renderPages: true });
        setPdfText(source.text);
        setPdfPages(
          source.pageTexts.map((text, index) => ({
            page: index + 1,
            text,
            image: source.pageImages[index] ?? "",
            diagrams: source.pageDiagrams[index] ?? [],
          }))
        );
        const drawn = source.pageImages.filter(Boolean).length;
        const drawings = source.pageDiagrams.reduce((count, list) => count + list.length, 0);
        if (!source.text.trim() && !drawn) {
          setPdfMsg({
            ok: false,
            text: `Read ${source.pages} page${source.pages === 1 ? "" : "s"} from ${file.name}, but no text was found and no page picture could be made. Keep this tab open on screen and upload again so the AI can read the scanned pages, or paste the question text below.`,
          });
        } else if (!source.text.trim()) {
          setPdfMsg({
            ok: false,
            text: `Read ${source.pages} page${source.pages === 1 ? "" : "s"} from ${file.name} and made ${drawn} page picture${drawn === 1 ? "" : "s"}, but this PDF has no selectable text. It may be a scanned picture. Use "Generate with AI & add" so the AI can read the pages, or paste the question text below.`,
          });
        } else {
          setPdfMsg({
            ok: true,
            text: `Read ${source.pages} page${source.pages === 1 ? "" : "s"} from ${file.name}${drawn ? ` and made ${drawn} page picture${drawn === 1 ? "" : "s"} for AI` : ". No page picture was made, so AI will use the text only; keep this tab open and upload again if the PDF has diagrams"}${drawings ? ` and found ${drawings} drawing${drawings === 1 ? "" : "s"}` : ""}. Press "Add questions from text" or "Generate with AI & add".`,
          });
        }
        return;
      }
      setPdfMsg({ ok: false, text: "Choose a PDF file or a Word .docx file. CSV and JSON files are not accepted." });
    } catch (err) {
      setPdfMsg({ ok: false, text: err instanceof Error ? `Could not read the file: ${err.message}` : "Could not read the file." });
    } finally {
      setPdfBusy(false);
    }
  }

  function addToBank(list: GeneratedQuestion[], errors: string[], notes: string[]): void {
    if (!list.length) {
      setPdfMsg({ ok: false, text: errors[0] ?? "No questions were found in the file." });
      return;
    }
    const existing = new Set(db.questions.map((q) => `${q.subjectId}|${normaliseQuestionText(q.text)}`));
    const added: Question[] = [];
    let skipped = 0;
    let diagrams = 0;
    for (const q of list) {
      const key = `${q.subjectId}|${normaliseQuestionText(q.text)}`;
      if (existing.has(key)) {
        skipped += 1;
        continue;
      }
      existing.add(key);
      const pictures = q.diagrams?.filter(Boolean) ?? [];
      diagrams += pictures.length;
      added.push({
        id: newId("pq"),
        subjectId: q.subjectId,
        level: q.level,
        type: q.type,
        text: q.text,
        marks: q.marks,
        exam: q.exam,
        ...(q.year ? { year: q.year } : {}),
        topic: q.topic,
        ...(q.answer ? { answer: q.answer } : {}),
        ...(pictures.length ? { diagrams: pictures } : {}),
      });
    }
    if (added.length) update((current) => ({ ...current, questions: [...added, ...current.questions] }));
    const parts: string[] = [];
    if (added.length) parts.push(`${added.length} question${added.length === 1 ? "" : "s"} added to the Question Bank.`);
    if (diagrams) parts.push(`${diagrams} diagram${diagrams === 1 ? "" : "s"} saved with the questions.`);
    if (skipped) parts.push(`${skipped} duplicate${skipped === 1 ? "" : "s"} skipped.`);
    const errCount = errors.length;
    if (errCount) parts.push(`${errCount} row${errCount === 1 ? "" : "s"} not added.`);
    if (!parts.length) parts.push("No questions were added.");
    const more = errCount > 4 ? ` And ${errCount - 4} more.` : "";
    const shownNotes = notes.length ? ` ${notes.join(" ")}` : "";
    setPdfMsg({
      ok: added.length > 0 || (skipped > 0 && errCount === 0),
      text: `${parts.join(" ")} ${errors.slice(0, 4).join(" ")}${more}${shownNotes}`.trim(),
    });
  }

  function addPdfQuestions() {
    if (!pdfText.trim()) {
      setPdfMsg({ ok: false, text: "Choose a PDF or Word file, or paste the question text first." });
      return;
    }
    if (!pdfPreview.questions.length) {
      setPdfMsg({ ok: false, text: pdfPreview.errors[0] ?? "No questions were found in the text." });
      return;
    }
    addToBank(pdfPreview.questions, pdfPreview.errors, []);
  }

  async function generateWithAI() {
    if (pdfBusy || pdfAiBusy) return;
    if (!pdfAiReady) {
      setPdfMsg({
        ok: false,
        text: pdfTrial.ended
          ? "Your free AI time for today has ended. It starts again tomorrow. Open Shacomputec AI and save your own AI key to continue, or ask the developer to set the server AI key. The live AI reads the pages and diagrams and writes the questions."
          : "Live AI is not connected yet. Free AI starts as soon as the server is ready. You can also open Shacomputec AI and save your own key. The live AI reads the pages and diagrams and writes the questions.",
      });
      return;
    }
    const subject = rawDb.subjects.find((s) => s.id === pdfSubject);
    if (!subject) {
      setPdfMsg({ ok: false, text: "Choose the subject first." });
      return;
    }
    if (!pdfText.trim() && !pdfPages.length && !pdfDocImages.length) {
      setPdfMsg({ ok: false, text: "Choose a PDF or Word file, or paste the text first." });
      return;
    }
    setPdfAiBusy(true);
    setPdfMsg(null);
    try {
      const result = await generateQuestionsFromFile(
        {
          text: pdfText,
          pages: pdfPages.length ? pdfPages : undefined,
          images: pdfDocImages.length ? pdfDocImages : undefined,
        },
        {
          exam: pdfExam,
          subjectId: pdfSubject,
          subjectName: subject.name,
          level: pdfLevel,
          year: pdfYear,
          topic: pdfTopic,
          writtenMarks: Number(pdfMarks) || 5,
        }
      );
      setPdfAiBusy(false);
      addToBank(result.questions, result.errors, result.notes);
    } catch (err) {
      setPdfAiBusy(false);
      setPdfMsg({ ok: false, text: err instanceof Error ? err.message : "The AI could not read the file." });
    }
  }

  return (
    <Modal
      title="Upload past questions"
      error={pdfMsg && !pdfMsg.ok ? pdfMsg.text : ""}
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn" disabled={pdfBusy || pdfAiBusy || !pdfPreview.questions.length} onClick={addPdfQuestions}>Add questions from text</button>
        <button className="btn btn-primary" disabled={pdfBusy || pdfAiBusy || !pdfAiReady} onClick={() => void generateWithAI()}>
          {pdfAiBusy ? "AI is writing…" : "Extract all questions with AI & add"}
        </button>
      </>}
    >
      <p className="muted" style={{ marginTop: 0 }}>
        Upload a PDF or a Word .docx file of past questions. PDF and Word files only: CSV and JSON files are not accepted.
        The AI reads the pages and any diagram and saves each question with its diagram.
      </p>
      <p className="muted">
        Each question should start with a number, and each option with A, B, C or D. Lines such as "Topic 1: Fractions" set the topic.
        "Add questions from text" adds the questions that are already written in the file. "Extract all questions with AI & add" asks the connected live AI to read the pages and diagrams, write examinable questions with answers and marking guides, and keep each diagram with its question.
      </p>
      {pdfBusy ? <div className="alert alert-info">Reading the file…</div> : null}
      {pdfAiBusy ? <div className="alert alert-info">The AI is reading {pdfFileName || "the text"} and writing the questions. This can take a moment…</div> : null}
      {pdfMsg && pdfMsg.ok ? <div className="alert alert-info">{pdfMsg.text}</div> : null}
      {pdfPictureCount ? (
        <div className="alert alert-info">
          {pdfPages.length
            ? `${pdfPictureCount} page picture${pdfPictureCount === 1 ? "" : "s"}`
            : `${pdfPictureCount} picture${pdfPictureCount === 1 ? "" : "s"}`}{" "}
          ready to send to the AI. A question that needs a diagram keeps its picture.
          {pdfDrawingCount
            ? ` ${pdfDrawingCount} drawing${pdfDrawingCount === 1 ? "" : "s"} found on the ${pdfDrawingCount === 1 ? "page" : "pages"} and ready to save with the questions.`
            : ""}
        </div>
      ) : null}
      <Field label="PDF or Word file (PDF and .docx only)" hint="Word files must be saved as .docx. A scanned picture PDF has no text to copy; live AI with a vision model reads the page pictures.">
        <input
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          disabled={pdfBusy || pdfAiBusy}
          onChange={(e) => void loadPdfFile(e)}
        />
      </Field>
      <Field label="Or paste question text" hint="Paste questions copied from a PDF or typed from a paper. Do not paste CSV or JSON.">
        <textarea
          rows={6}
          value={pdfText}
          onChange={(e) => setPdfText(e.target.value)}
          placeholder={"Topic 1: Fractions\n1. Simplify: 1/2 + 1/4\nA. 3/4\nB. 2/6\nC. 1/6\nD. 2/4"}
        />
      </Field>
      <div className="form-row">
        <Field label="Exam">
          <select
            value={pdfExam}
            onChange={(e) => {
              const value = e.target.value as "BECE" | "WASSCE" | "Mock";
              setPdfExam(value);
              setPdfLevel(value === "WASSCE" ? "SHS" : "Basic");
            }}
          >
            <option value="BECE">BECE</option>
            <option value="WASSCE">WASSCE</option>
            <option value="Mock">Mock</option>
          </select>
        </Field>
        <Field label="Subject">
          <select value={pdfSubject} onChange={(e) => setPdfSubject(e.target.value)}>
            {rawDb.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Level">
          <select value={pdfLevel} onChange={(e) => setPdfLevel(e.target.value as "KG" | "Primary" | "Basic" | "SHS")}>
            <option>KG</option>
            <option>Primary</option>
            <option value="Basic">Basic 7-9</option>
            <option>SHS</option>
          </select>
        </Field>
      </div>
      <div className="form-row">
        <Field label="Year"><input value={pdfYear} onChange={(e) => setPdfYear(e.target.value)} placeholder="2026" /></Field>
        <Field label="Topic if none in the text"><input value={pdfTopic} onChange={(e) => setPdfTopic(e.target.value)} placeholder="General" /></Field>
      </div>
      <div className="form-row">
        <Field label="Questions without options are">
          <select value={pdfWrittenType} onChange={(e) => setPdfWrittenType(e.target.value as "Short answer" | "Essay" | "Practical")}>
            <option>Short answer</option>
            <option>Essay</option>
            <option>Practical</option>
          </select>
        </Field>
        <Field label="Marks for those questions"><input type="number" min={1} value={pdfMarks} onChange={(e) => setPdfMarks(e.target.value)} /></Field>
      </div>
      {!pdfAiReady ? (
        <p className="muted" style={{ marginBottom: 0 }}>
          {pdfTrial.ended
            ? "Your free AI time for today has ended. It starts again tomorrow. Open Shacomputec AI and save your own key, or ask the developer to set the server AI key, to use \"Generate with AI & add\"."
            : "Live AI is not connected yet. Free AI gives every user 2 hours every day on each device with no key as soon as the server is ready. You can also open Shacomputec AI and save your own key."}
        </p>
      ) : null}
      {pdfText.trim() ? (
        pdfPreview.questions.length ? (
          <div className="alert alert-info">
            Found {pdfPreview.questions.length} question{pdfPreview.questions.length === 1 ? "" : "s"}: {pdfObjectives} objective, {pdfPracticals} practical, {pdfEssays} essay and {pdfShortAnswers} short answer.
            {pdfMissingAnswers ? ` ${pdfMissingAnswers} objective question${pdfMissingAnswers === 1 ? " has" : "s have"} no answer yet; you can add the answer in the Question Bank.` : ""}
          </div>
        ) : (
          <div className="alert alert-error">{pdfPreview.errors[0] ?? "No questions were found in the text."}</div>
        )
      ) : null}
    </Modal>
  );
}
