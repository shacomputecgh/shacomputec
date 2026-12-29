import { useEffect, useState } from "react";
import { LessonNote, TERM_ORDINAL } from "./learning";
import {
  getLessonShare,
  listShareCopies,
  readSignatureFile,
  shareIdFromText,
  vetLessonShare,
} from "../lib/lessonShare";
import type { LessonShareCopy, LessonShareRecord } from "../lib/lessonShare";
import { downloadLessonWord } from "../lib/lessonWord";
import { saveLessonPlanElementPdf } from "../lib/pdf";

function shareIdFromUrl(): string {
  return new URLSearchParams(window.location.search).get("id")?.trim().toLowerCase() ?? "";
}

function safeName(text: string): string {
  return text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "file";
}

/** The day and the time of a vetting, for example "29 Dec 2026, 15:57". */
function dateTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function copyStamp(iso?: string): string {
  if (!iso) return "signed";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "signed";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

/** Public page for the headteacher: read the plan, vet it and upload a signature. */
export default function HeadteacherVet() {
  const [id, setId] = useState(shareIdFromUrl);
  const [linkText, setLinkText] = useState("");
  const [record, setRecord] = useState<LessonShareRecord | null>(null);
  const [copies, setCopies] = useState<LessonShareCopy[]>([]);
  const [viewCopyId, setViewCopyId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [headName, setHeadName] = useState("");
  const [headNote, setHeadNote] = useState("");
  const [signature, setSignature] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);

  async function load(shareId: string) {
    const result = await getLessonShare(shareId);
    if (!result.ok || !result.share) {
      setError(result.error ?? "This lesson plan link was not found.");
      setLoading(false);
      return;
    }
    setRecord(result.share);
    const copyResult = await listShareCopies(shareId);
    if (copyResult.ok && copyResult.copies) setCopies(copyResult.copies);
    setViewCopyId((current) => (current && copyResult.copies?.some((c) => c.id === current) ? current : ""));
    setHeadName((current) => current || result.share?.headName || "");
    setHeadNote((current) => current || result.share?.headNote || "");
    setSignature((current) => current || result.share?.signature || "");
    setError("");
    setLoading(false);
  }

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    void load(id);
    // Load when the page opens or a new link is entered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function openLink() {
    const next = shareIdFromText(linkText);
    if (!next && linkText.trim()) {
      setError("This is not a lesson plan link. Ask the teacher for the full link.");
      return;
    }
    if (!next) {
      setError("Paste the lesson plan link from the teacher.");
      return;
    }
    setError("");
    setMessage("");
    setRecord(null);
    setCopies([]);
    setViewCopyId("");
    setHeadName("");
    setHeadNote("");
    setSignature("");
    setLoading(true);
    try {
      window.history.replaceState(null, "", `/vet?id=${next}`);
    } catch {
      // The link box still works.
    }
    setId(next);
  }

  async function onSignatureFile(file: File | null) {
    if (!file) return;
    setMessage("");
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setError("Upload a signature picture in PNG or JPG format.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("The signature picture is too large. Use a picture under 5 MB.");
      return;
    }
    try {
      const data = await readSignatureFile(file);
      if (data.length > 650000) {
        setError("The signature picture is too large. Use a smaller picture.");
        return;
      }
      setSignature(data);
      setError("");
    } catch {
      setError("Could not read that picture. Try another PNG or JPG file.");
    }
  }

  async function submit() {
    if (busy || !record) return;
    if (!headName.trim()) {
      setError("Enter your name as headteacher.");
      return;
    }
    if (!signature) {
      setError("Upload a picture of your signature.");
      return;
    }
    setBusy(true);
    setError("");
    const result = await vetLessonShare(record.id, { headName: headName.trim(), headNote: headNote.trim(), signature });
    if (!result.ok) {
      setError(result.error ?? "Could not send the signature. Try again.");
      setBusy(false);
      return;
    }
    setViewCopyId("");
    await load(record.id);
    setMessage("The lesson plan is vetted. A signed copy is saved with this date and time. It goes back to the class teacher and the subject teacher on their Lesson Vetting page.");
    setShowForm(false);
    setBusy(false);
  }

  const data = record?.data ?? null;
  const vetted = record?.status === "vetted" && Boolean(record.signature);
  const showEditor = !vetted || showForm;
  const viewCopy = copies.find((copy) => copy.id === viewCopyId);
  const shownData = viewCopy?.data ?? data;

  async function onWord() {
    if (!shownData) return;
    const sig = viewCopy ? viewCopy.signature : vetted ? record?.signature : undefined;
    const name = viewCopy ? viewCopy.headName : vetted ? record?.headName : undefined;
    const note = viewCopy ? viewCopy.headNote : vetted ? record?.headNote : undefined;
    const when = viewCopy ? viewCopy.vettedAt : vetted ? record?.vettedAt : undefined;
    const termLabel = TERM_ORDINAL[shownData.termNumber] ? `${TERM_ORDINAL[shownData.termNumber]} TERM` : `TERM ${shownData.termNumber}`;
    const stamp = viewCopy ? `-${copyStamp(viewCopy.vettedAt)}` : "";
    await downloadLessonWord(
      {
        signature: sig,
        headName: name,
        headNote: note,
        vettedOn: when,
        issuer: shownData.issuer || shownData.schoolName,
        term: termLabel,
        title: `WEEKLY LESSON NOTES – ${shownData.classroom.toUpperCase()}`,
        week: shownData.week.trim() ? `WEEK ${shownData.week.trim()}` : "",
        weekEnding: shownData.weekEnding,
        day: shownData.day,
        subject: shownData.subject,
        duration: shownData.duration,
        strand: shownData.strand,
        classroom: shownData.classroom,
        classSize: shownData.classSize,
        subStrand: shownData.subStrand,
        difficultyWord: shownData.difficultyWord || "Learner",
        image: shownData.image,
        sheet: shownData.sheet,
      },
      `Lesson-notes-${safeName(shownData.classroom)}-${safeName(shownData.subject)}${stamp}.docx`
    );
  }

  async function onPdf() {
    if (!shownData) return;
    const stamp = viewCopy ? `-${copyStamp(viewCopy.vettedAt)}` : "";
    await saveLessonPlanElementPdf("vet-plan", `Lesson-plan-${safeName(shownData.classroom)}-${safeName(shownData.subject)}${stamp}.pdf`);
  }

  return (
    <div className="vet-page">
      <div className="vet-head">
        <div>
          <div className="vet-kicker">Headteacher vetting</div>
          <h1>{data?.schoolName || "Lesson plan"}</h1>
        </div>
        {data ? (
          <div className="vet-meta">
            <div><b>Teacher:</b> {data.teacherName || "Teacher"}</div>
            <div><b>Class:</b> {data.classroom} · <b>Subject:</b> {data.subject}</div>
          </div>
        ) : null}
      </div>

      {loading ? <div className="vet-card">Loading the lesson plan…</div> : null}
      {!loading && !data ? (
        <div className="vet-card">
          <h2 className="vet-form-title">Open a lesson plan link</h2>
          {error ? <div className="alert alert-error">{error}</div> : null}
          <div className="vet-field">
            <label htmlFor="vet-link">Lesson plan link or code</label>
            <input
              id="vet-link"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") openLink();
              }}
              placeholder="Paste the link the teacher sent, for example https://…/vet?id=…"
            />
            <span className="vet-hint">The teacher makes this link with the <b>Send for vetting</b> button in AI Teacher Assistant.</span>
          </div>
          <button className="btn btn-primary" onClick={openLink}>
            Open lesson plan
          </button>
        </div>
      ) : null}

      {data ? (
        <>
          <div className="vet-card vet-sheet-card">
            {(vetted || viewCopy) ? (
              <div className="actions no-print" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
                <span className="muted" style={{ fontSize: 12.5, flex: "1 1 auto" }}>
                  {viewCopy
                    ? `Saved signed copy from ${dateTime(viewCopy.vettedAt)}`
                    : `Vetted by ${record?.headName || "headteacher"}${record?.vettedAt ? ` on ${dateTime(record.vettedAt)}` : ""}`}
                </span>
                <button className="btn btn-sm btn-primary" onClick={() => void onWord()}>Word</button>
                <button className="btn btn-sm" onClick={() => void onPdf()}>PDF</button>
                <button className="btn btn-sm" onClick={() => window.print()}>Print</button>
              </div>
            ) : null}
            <div className="lesson-doc" id="vet-plan">
              {shownData ? (
              <LessonNote
                sheet={shownData.sheet}
                school={{ name: shownData.schoolName, phone: "", term: shownData.termNumber, level: shownData.level }}
                issuer={shownData.issuer}
                classroom={shownData.classroom}
                subject={shownData.subject}
                week={shownData.week}
                weekEnding={shownData.weekEnding}
                day={shownData.day}
                duration={shownData.duration}
                strand={shownData.strand}
                classSize={shownData.classSize}
                subStrand={shownData.subStrand}
                image={shownData.image}
                signature={viewCopy ? viewCopy.signature : vetted ? record?.signature : undefined}
                signatureName={viewCopy ? viewCopy.headName : vetted ? record?.headName : undefined}
                signatureNote={viewCopy ? viewCopy.headNote : vetted ? record?.headNote : undefined}
                signatureDate={viewCopy ? viewCopy.vettedAt : vetted ? record?.vettedAt : undefined}
              />
              ) : null}
            </div>
          </div>

          <div className="vet-card">
            {message ? <div className="alert alert-info">{message}</div> : null}
            {vetted && !showForm ? (
              <>
                <div className="alert alert-info">
                  Vetted by <b>{record?.headName}</b>. A signed copy is saved with the date and the time. It is on the Lesson Vetting page of the class teacher and the subject teacher.
                </div>
                <button className="btn" onClick={() => { setShowForm(true); setMessage(""); setError(""); }}>
                  Change signature or note
                </button>
              </>
            ) : null}
            {showEditor ? (
              <>
                <h2 className="vet-form-title">{vetted ? "Change vetting and signature" : "Vet and sign this lesson plan"}</h2>
                {error ? <div className="alert alert-error">{error}</div> : null}
                <div className="vet-field">
                  <label htmlFor="vet-name">Headteacher's name</label>
                  <input id="vet-name" value={headName} onChange={(e) => setHeadName(e.target.value)} placeholder="Full name" />
                </div>
                <div className="vet-field">
                  <label htmlFor="vet-note">Note to the teacher (optional)</label>
                  <textarea id="vet-note" rows={2} value={headNote} onChange={(e) => setHeadNote(e.target.value)} placeholder="For example: Good work. Add one more example." />
                </div>
                <div className="vet-field">
                  <label htmlFor="vet-sign">Signature picture</label>
                  <input
                    id="vet-sign"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      e.target.value = "";
                      void onSignatureFile(file);
                    }}
                  />
                  <span className="vet-hint">Use a clear PNG or JPG picture of your signature on white paper. The picture is cropped small for the plan.</span>
                  {signature ? (
                    <div className="vet-sign-preview">
                      <img src={signature} alt="Signature preview" />
                      <button className="btn btn-sm" onClick={() => setSignature("")}>Remove signature</button>
                    </div>
                  ) : null}
                </div>
                <div className="vet-actions">
                  <button className="btn btn-primary" onClick={() => void submit()} disabled={busy}>
                    {busy ? "Sending…" : "Vet and send back to teacher"}
                  </button>
                  {vetted ? <button className="btn" onClick={() => { setShowForm(false); setError(""); }}>Cancel</button> : null}
                </div>
              </>
            ) : null}
          </div>

          <div className="vet-card">
            <h2 className="vet-form-title">Saved signed copies</h2>
            {copies.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No signed copy is saved yet. Each time you vet and sign, a copy is kept with the date and the time as proof.
              </p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Signed on</th>
                      <th>Headteacher</th>
                      <th>Note</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {copies.map((copy) => (
                      <tr key={copy.id} style={copy.id === viewCopy?.id ? { background: "#f4f8ff" } : undefined}>
                        <td><b>{dateTime(copy.vettedAt)}</b></td>
                        <td>{copy.headName || "Headteacher"}</td>
                        <td>{copy.headNote || <span className="muted">—</span>}</td>
                        <td className="num">
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              setViewCopyId(copy.id === viewCopyId ? "" : copy.id);
                              setMessage("");
                            }}
                          >
                            {copy.id === viewCopy?.id ? "Close copy" : "Open copy"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted" style={{ margin: "8px 0 0", fontSize: 12.5 }}>
              Open a saved copy to see the plan with its signature at that date and time. Then use Word, PDF or Print. The class teacher and the subject teacher get the same copies on their Lesson Vetting page.
            </p>
          </div>
        </>
      ) : null}

      <div className="vet-foot">SkulFlow by shacomputec · Lesson plan vetting link</div>
    </div>
  );
}
