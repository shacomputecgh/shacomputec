import { useEffect, useState } from "react";
import { LessonNote } from "./learning";
import { getLessonShare, readSignatureFile, shareIdFromText, vetLessonShare } from "../lib/lessonShare";
import type { LessonShareRecord } from "../lib/lessonShare";

function shareIdFromUrl(): string {
  return new URLSearchParams(window.location.search).get("id")?.trim().toLowerCase() ?? "";
}

/** Public page for the headteacher: read the plan, vet it and upload a signature. */
export default function HeadteacherVet() {
  const [id, setId] = useState(shareIdFromUrl);
  const [linkText, setLinkText] = useState("");
  const [record, setRecord] = useState<LessonShareRecord | null>(null);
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
    await load(record.id);
    setMessage("The lesson plan is vetted. Your signature is sent back to the class teacher and the subject teacher on their Lesson Vetting page.");
    setShowForm(false);
    setBusy(false);
  }

  const data = record?.data ?? null;
  const vetted = record?.status === "vetted" && Boolean(record.signature);
  const showEditor = !vetted || showForm;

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
            <LessonNote
              sheet={data.sheet}
              school={{ name: data.schoolName, phone: "", term: data.termNumber, level: data.level }}
              issuer={data.issuer}
              classroom={data.classroom}
              subject={data.subject}
              week={data.week}
              weekEnding={data.weekEnding}
              day={data.day}
              duration={data.duration}
              strand={data.strand}
              classSize={data.classSize}
              subStrand={data.subStrand}
              image={data.image}
              signature={vetted ? record?.signature : undefined}
              signatureName={vetted ? record?.headName : undefined}
              signatureNote={vetted ? record?.headNote : undefined}
              signatureDate={vetted ? record?.vettedAt : undefined}
            />
          </div>

          <div className="vet-card">
            {message ? <div className="alert alert-info">{message}</div> : null}
            {vetted && !showForm ? (
              <>
                <div className="alert alert-info">
                  Vetted by <b>{record?.headName}</b>. The signed plan is now on the Lesson Vetting page of the class teacher and the subject teacher.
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
        </>
      ) : null}

      <div className="vet-foot">SkulFlow by shacomputec · Lesson plan vetting link</div>
    </div>
  );
}
