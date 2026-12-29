import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Card, CardHead, Empty, PageHead } from "../components/ui";
import { LessonNote, TERM_ORDINAL } from "./learning";
import { printLessonPlan, saveLessonPlanPdf } from "../lib/pdf";
import { downloadLessonWord } from "../lib/lessonWord";
import {
  forgetLessonShare,
  getLessonShare,
  lessonVetUrl,
  listLessonCopies,
  listLessonShares,
  readSavedShares,
  rememberLessonShare,
} from "../lib/lessonShare";
import type { LessonShareCopy, LessonShareRecord, SavedLessonShare } from "../lib/lessonShare";
import { useStore } from "../lib/StoreContext";

function safeName(text: string): string {
  return text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "file";
}

function shortDate(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** The day and the time of a vetting, for example "29 Dec 2026, 15:57". */
function dateTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** The file name part for a signed copy. */
function copyStamp(iso?: string): string {
  if (!iso) return "signed";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "signed";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

/** Teacher area: plans sent back by the headteacher for this teacher's classes and subjects. */
export default function LessonVetting() {
  const { user } = useStore();
  const teacherId = user?.role === "teacher" ? user.teacherId ?? "" : "";
  const serverMode = Boolean(teacherId);
  const userId = user?.id ?? "";
  const userName = user?.name ?? "";

  /** True when this teacher is the class teacher or the subject teacher for the plan. */
  function belongsToMe(data: SavedLessonShare["data"]): boolean {
    const hasIds = Array.isArray(data.teacherIds) && data.teacherIds.length > 0;
    if (serverMode && hasIds) return data.teacherIds!.includes(teacherId);
    if (data.sharedBy) return data.sharedBy === userId;
    // Older plans saved before the teacher list was added: match by the teacher name.
    return Boolean(userName && data.teacherName === userName && (serverMode || !teacherId));
  }

  /** True when this user made the plan. Only those plans come back on the AI Teacher page. */
  function madeByMe(data: SavedLessonShare["data"]): boolean {
    if (data.sharedBy) return Boolean(userId && data.sharedBy === userId);
    const hasIds = Array.isArray(data.teacherIds) && data.teacherIds.length > 0;
    if (hasIds) return Boolean(teacherId && data.teacherIds!.includes(teacherId));
    return Boolean(userName && data.teacherName === userName);
  }

  const [items, setItems] = useState<SavedLessonShare[]>(() => (serverMode ? [] : readSavedShares()));
  const [records, setRecords] = useState<Record<string, LessonShareRecord>>({});
  const [copies, setCopies] = useState<LessonShareCopy[]>([]);
  const [selectedId, setSelectedId] = useState(() => (serverMode ? "" : readSavedShares()[0]?.id ?? ""));
  const [selectedCopyId, setSelectedCopyId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "vetted" | "pending">("all");

  async function refreshAll(list: SavedLessonShare[], quiet = false): Promise<void> {
    if (!list.length) {
      if (!quiet) setMessage("Checked for new signatures.");
      return;
    }
    if (!quiet) setBusy(true);
    const next: Record<string, LessonShareRecord> = {};
    let failed = "";
    await Promise.all(
      list.map(async (item) => {
        const result = await getLessonShare(item.id);
        if (result.ok && result.share) next[item.id] = result.share;
        else if (result.error && !failed) failed = result.error;
      })
    );
    setRecords(next);
    if (failed) setError(failed);
    else if (!quiet) setError("");
    if (!quiet) {
      setBusy(false);
      setMessage("Checked for new signatures.");
    }
  }

  /** Load the vetted plans the headteacher sent back for this teacher's classes and subjects. */
  async function loadForTeacher(quiet = false): Promise<void> {
    if (!teacherId) return;
    if (!quiet) {
      setBusy(true);
      setError("");
    }
    const [result, copyResult] = await Promise.all([listLessonShares(teacherId), listLessonCopies(teacherId)]);
    if (copyResult.ok && copyResult.copies) setCopies(copyResult.copies);
    if (!result.ok || !result.shares) {
      if (!quiet) {
        setError(result.error ?? "Could not load your lesson plans.");
        setBusy(false);
      }
      return;
    }
    const nextRecords: Record<string, LessonShareRecord> = {};
    const nextItems: SavedLessonShare[] = [];
    const seen = new Set<string>();
    for (const rec of result.shares) {
      if (!rec.data) continue;
      seen.add(rec.id);
      nextRecords[rec.id] = rec;
      nextItems.push({ id: rec.id, data: rec.data });
      if (madeByMe(rec.data)) rememberLessonShare(rec.id, rec.data);
    }
    // Keep older plans shared from this browser before the server list was added.
    const extra = readSavedShares().filter((item) => !seen.has(item.id) && belongsToMe(item.data));
    for (const item of extra) {
      nextItems.push(item);
      const rec = await getLessonShare(item.id);
      if (rec.ok && rec.share) nextRecords[item.id] = rec.share;
    }
    setRecords(nextRecords);
    setItems(nextItems);
    setSelectedId((current) => (current && nextItems.some((x) => x.id === current) ? current : nextItems[0]?.id ?? ""));
    if (!quiet) {
      setError("");
      setBusy(false);
      setMessage("Checked for new signatures.");
    }
  }

  useEffect(() => {
    if (serverMode) void loadForTeacher();
    else void refreshAll(items);
    // Load the status of each plan once when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Look again for the headteacher signature while this page is open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (serverMode) void loadForTeacher(true);
      else if (items.length) void refreshAll(items, true);
    }, 20000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverMode, items]);

  const filteredItems = items.filter((item) => {
    if (statusFilter === "all") return true;
    const rec = records[item.id];
    const done = rec?.status === "vetted";
    return statusFilter === "vetted" ? done : !done;
  });
  const selected = items.find((item) => item.id === selectedId) ?? items[0];
  const selectedCopy = selectedCopyId ? copies.find((copy) => copy.id === selectedCopyId) : undefined;
  const data = selectedCopy?.data ?? selected?.data;
  const shownPlans = data?.bulk && Array.isArray(data.plans) && data.plans.length ? data.plans : data ? [data] : [];
  const record = selectedCopy ? undefined : selected ? records[selected.id] : undefined;
  const vetted: LessonShareRecord | null = selectedCopy
    ? {
        id: selectedCopy.id,
        status: "vetted",
        data: selectedCopy.data,
        signature: selectedCopy.signature,
        headName: selectedCopy.headName,
        headNote: selectedCopy.headNote,
        vettedAt: selectedCopy.vettedAt,
        createdAt: selectedCopy.vettedAt,
        updatedAt: selectedCopy.vettedAt,
      }
    : record?.status === "vetted"
      ? record
      : null;
  const shareId = selectedCopy ? selectedCopy.shareId : selected?.id ?? "";

  async function check() {
    if (serverMode) await loadForTeacher();
    else await refreshAll(items);
  }

  async function copyLink(id: string) {
    try {
      await navigator.clipboard.writeText(lessonVetUrl(id));
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(""), 2000);
    } catch {
      setError("Could not copy the link. Open the plan and copy the link from the box.");
    }
  }

  function removeItem(id: string) {
    forgetLessonShare(id);
    const next = readSavedShares();
    setItems(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? "");
  }

  async function onWord() {
    if (!data) return;
    const stamp = selectedCopy ? `-${copyStamp(selectedCopy.vettedAt)}` : "";
    for (const p of shownPlans) {
      const pTerm = TERM_ORDINAL[p.termNumber] ? `${TERM_ORDINAL[p.termNumber]} TERM` : `TERM ${p.termNumber}`;
      await downloadLessonWord(
        {
          signature: vetted?.signature,
          headName: vetted?.headName,
          headNote: vetted?.headNote,
          vettedOn: vetted?.vettedAt,
          issuer: p.issuer || p.schoolName,
          term: pTerm,
          title: `WEEKLY LESSON NOTES – ${p.classroom.toUpperCase()}`,
          week: p.week.trim() ? `WEEK ${p.week.trim()}` : "",
          weekEnding: p.weekEnding,
          day: p.day,
          subject: p.subject,
          duration: p.duration,
          strand: p.strand,
          classroom: p.classroom,
          classSize: p.classSize,
          subStrand: p.subStrand,
          difficultyWord: p.difficultyWord || "Learner",
          image: p.image,
          sheet: p.sheet,
        },
        `Lesson-notes-${safeName(p.classroom)}-${safeName(p.subject)}${stamp}.docx`
      );
    }
  }

  async function onPdf() {
    if (!data) return;
    const stamp = selectedCopy ? `-${copyStamp(selectedCopy.vettedAt)}` : "";
    await saveLessonPlanPdf("lesson-plan", `Lesson-plan-${safeName(data.classroom)}-${safeName(data.subject)}${stamp}.pdf`);
  }

  const emptyText = serverMode
    ? `No lesson plan has been sent back to ${userName || "you"} yet. You only see plans for the classes and subjects you teach.`
    : "No lesson plan has been sent for vetting yet.";

  return (
    <>
      <PageHead
        title="Lesson Vetting & Signatures"
        subtitle="Lesson plans sent back by the headteacher for your classes and subjects. Open a signed plan and download it as Word or PDF."
        actions={
          <button className="btn" onClick={() => void check()} disabled={busy}>
            {busy ? "Checking…" : "Check for signatures"}
          </button>
        }
      />
      {message ? <div className="alert alert-info no-print">{message}</div> : null}
      {error ? <div className="alert alert-error no-print">{error}</div> : null}

      <Card>
        <CardHead
          title={serverMode ? `Plans for ${userName || "you"}` : "Shared lesson plans"}
          action={
            <div style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | "vetted" | "pending")}
                aria-label="Filter plans"
              >
                <option value="all">All plans</option>
                <option value="vetted">Vetted</option>
                <option value="pending">Waiting</option>
              </select>
              <span className="muted">{filteredItems.length} of {items.length}</span>
            </div>
          }
        />
        {items.length === 0 ? (
          <div className="card-body">
            <Empty text={emptyText} />
            {serverMode ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                A plan comes here after a teacher sends it to the headteacher and the headteacher vets it and signs it.
              </p>
            ) : (
              <p className="muted" style={{ marginBottom: 0 }}>
                Open <Link to="/ai-teacher">AI Teacher Assistant</Link>, make a lesson plan and press <b>Send for vetting</b>. Then copy the link and send it to the headteacher.
              </p>
            )}
          </div>
        ) : (
          <div className="table-wrap no-print">
            <table>
              <thead>
                <tr>
                  <th>Class and subject</th>
                  <th>Teacher</th>
                  <th>Sent</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const d = item.data;
                  const rec = records[item.id];
                  const done = rec?.status === "vetted";
                  return (
                    <tr key={item.id} style={item.id === selected?.id ? { background: "#f4f8ff" } : undefined}>
                      <td>
                        <b>{d.classroom}</b> · {d.subject}
                        {d.week ? <span className="muted"> · Week {d.week}</span> : null}
                      </td>
                      <td>{d.teacherName || "Teacher"}</td>
                      <td>{shortDate(d.createdAt)}</td>
                      <td>
                        <Badge tone={done ? "green" : "amber"}>{done ? `Vetted by ${rec?.headName || "headteacher"}` : "Waiting for headteacher"}</Badge>
                      </td>
                      <td className="num">
                        <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <button className="btn btn-sm btn-primary" onClick={() => { setSelectedId(item.id); setSelectedCopyId(""); setMessage(""); setError(""); }}>
                            {item.id === selected?.id && !selectedCopy ? "Showing" : "Open"}
                          </button>
                          <button className="btn btn-sm" onClick={() => void copyLink(item.id)}>
                            {copiedId === item.id ? "Copied" : "Copy headteacher link"}
                          </button>
                          {serverMode ? null : (
                            <button className="btn btn-sm" onClick={() => removeItem(item.id)} title="Remove this plan from the list on this browser">
                              Remove
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-body" style={{ paddingTop: 8 }}>
          <p className="muted no-print" style={{ margin: 0, fontSize: 12.5 }}>
            {serverMode
              ? "Only the class teacher and the subject teacher of that class and subject see a plan here. The headteacher opens the link, vets the plan and uploads a signature. Then come back here, press Check for signatures, and download the signed plan as Word or PDF."
              : "Plans are kept in this browser. The headteacher opens the link, vets the plan and uploads a signature. Then come back here, press Check for signatures, and download the signed plan as Word or PDF."}
          </p>
        </div>
      </Card>

      {serverMode ? (
        <Card>
          <CardHead
            title="Saved signed copies"
            action={<span className="muted">{copies.length} {copies.length === 1 ? "copy" : "copies"}</span>}
          />
          {copies.length === 0 ? (
            <div className="card-body">
              <Empty text="No signed copy has been saved yet." />
              <p className="muted" style={{ marginBottom: 0 }}>
                Each time the headteacher vets and signs a plan, a copy is saved with the date and the time. Use it later as proof.
              </p>
            </div>
          ) : (
            <div className="table-wrap no-print">
              <table>
                <thead>
                  <tr>
                    <th>Signed on</th>
                    <th>Class and subject</th>
                    <th>Teacher</th>
                    <th>Headteacher</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {copies.map((copy) => {
                    const d = copy.data;
                    if (!d) return null;
                    return (
                      <tr key={copy.id} style={copy.id === selectedCopy?.id ? { background: "#f4f8ff" } : undefined}>
                        <td>
                          <b>{dateTime(copy.vettedAt)}</b>
                        </td>
                        <td>
                          {d.classroom} · {d.subject}
                          {d.week ? <span className="muted"> · Week {d.week}</span> : null}
                        </td>
                        <td>{d.teacherName || "Teacher"}</td>
                        <td>
                          {copy.headName || "Headteacher"}
                          {copy.headNote ? <div className="muted">{copy.headNote}</div> : null}
                        </td>
                        <td className="num">
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              setSelectedCopyId(copy.id);
                              setMessage("");
                              setError("");
                            }}
                          >
                            {copy.id === selectedCopy?.id ? "Showing" : "Open"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="card-body" style={{ paddingTop: 8 }}>
            <p className="muted no-print" style={{ margin: 0, fontSize: 12.5 }}>
              Every signed copy keeps its own date and time as proof. Open a copy, then use Word, PDF or Print to download it.
            </p>
          </div>
        </Card>
      ) : null}

      {data ? (
        <Card>
          <CardHead
            title={`${data.classroom} · ${data.subject}${selectedCopy ? ` · signed copy ${dateTime(selectedCopy.vettedAt)}` : ""}`}
            action={
              <div className="actions no-print">
                <button className="btn btn-sm btn-primary" onClick={() => void onWord()} disabled={busy}>
                  Word
                </button>
                <button className="btn btn-sm" onClick={() => void onPdf()} disabled={busy}>
                  PDF
                </button>
                <button className="btn btn-sm" onClick={printLessonPlan}>
                  Print
                </button>
              </div>
            }
          />
          <div className="card-body lesson-doc" id="lesson-plan">
            <div className="lesson-share no-print" style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <b>Headteacher link</b>
                <Badge tone={vetted ? "green" : "amber"}>{vetted ? "Vetted" : "Waiting for headteacher"}</Badge>
              </div>
              <div className="lesson-share-row">
                <input readOnly value={lessonVetUrl(shareId)} onFocus={(e) => e.currentTarget.select()} aria-label="Headteacher link" />
                <button className="btn btn-sm btn-primary" onClick={() => void copyLink(shareId)}>
                  {copiedId === shareId ? "Copied" : "Copy link"}
                </button>
                <a className="btn btn-sm" href={lessonVetUrl(shareId)} target="_blank" rel="noreferrer">
                  Open link
                </a>
              </div>
              {vetted ? (
                <div className="lesson-share-sig">
                  {vetted.signature ? <img src={vetted.signature} alt="Headteacher signature" /> : null}
                  <div style={{ fontSize: 12.5 }}>
                    <b>{vetted.headName || "Headteacher"}</b>
                    {vetted.vettedAt ? <span className="muted"> · {selectedCopy ? dateTime(vetted.vettedAt) : shortDate(vetted.vettedAt)}</span> : null}
                    {vetted.headNote ? <div className="muted">{vetted.headNote}</div> : null}
                    <div className="muted">The signature is now on the plan and in Word, PDF and Print.</div>
                  </div>
                </div>
              ) : (
                <p className="muted" style={{ margin: "6px 0 0", fontSize: 12.5 }}>
                  Waiting for the headteacher. Press <b>Check for signatures</b> after the headteacher signs.
                </p>
              )}
            </div>
            {shownPlans.map((p, i) => (
              <LessonNote
                key={i}
                sheet={p.sheet}
                school={{ name: p.schoolName, phone: "", term: p.termNumber, level: p.level }}
                issuer={p.issuer}
                classroom={p.classroom}
                subject={p.subject}
                week={p.week}
                weekEnding={p.weekEnding}
                day={p.day}
                duration={p.duration}
                strand={p.strand}
                classSize={p.classSize}
                subStrand={p.subStrand}
                image={p.image}
                signature={vetted?.signature || undefined}
                signatureName={vetted?.headName}
                signatureNote={vetted?.headNote}
                signatureDate={vetted?.vettedAt}
              />
            ))}
          </div>
        </Card>
      ) : null}
    </>
  );
}
