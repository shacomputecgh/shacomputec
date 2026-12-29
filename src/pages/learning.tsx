import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useStore } from "../lib/StoreContext";
import { printPage, printLessonPlan, savePagePdf, saveLessonPlanPdf } from "../lib/pdf";
import DeveloperFooter from "../components/DeveloperFooter";
import { classNameById, newId, studentsInClass, todayISO } from "../lib/store";
import { REGIONS } from "../lib/extra";
import { chooseLessonPicture, draftLessonPlan } from "../lib/workAI";
import { collectPictures, fitsSubStrandStrict, keyWords } from "../lib/imageSearch";
import { curriculumBand, strandsFor, subStrandDetails } from "../lib/curriculum";
import type { LessonPlanDraft, LessonSheet } from "../lib/workAI";
import { downloadLessonWord } from "../lib/lessonWord";
import { getLessonShare, lessonVetUrl, readSavedLessonShare, rememberLessonShare, saveLessonShare } from "../lib/lessonShare";
import type { LessonShareData } from "../lib/lessonShare";
import { extractPdfSource } from "../lib/pdfText";
import { extractDocxSource } from "../lib/docxText";
import { inkOn, lineOn, pickAccentColor, tintOn } from "../lib/lessonStyle";
import { Badge, Card, CardHead, Field, PageHead, SearchIcon, Stat, ClassOptions, plural } from "../components/ui";

/** Turns a name into a safe part of a file name. */
function safeName(text: string): string {
  return text.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "file";
}

/* ---------------- AI Teacher Assistant ---------------- */

const PLAN_STEPS = {
  starter: [
    "Ask three pupils what they remember from the last lesson.",
    "Show a picture or object linked to the topic and ask pupils to guess.",
    "Write the topic on the board and read it together.",
  ],
  main: [
    "Explain the key idea in short steps and give one clear example.",
    "Pupils copy the example, then try one on their own.",
    "Walk round the class and help the pupils who are stuck.",
  ],
  activity: [
    "Group work: each group solves two problems and presents one.",
    "Pair work: one pupil explains, the other checks and swaps.",
    "Individual task: five questions from easy to hard.",
  ],
  assessment: [
    "Ask two questions to the whole class and pick pupils at random.",
    "Give a short written exercise of three questions.",
    "Check exercise books while pupils work.",
  ],
  homework: [
    "Three practice questions on the topic.",
    "Read the next section and write two questions about it.",
    "Ask a guardian to sign the exercise book.",
  ],
};

interface LessonSample {
  name: string;
  text: string;
  images: string[];
  detail: string;
  /** Main colour of the sample page picture, so the plan can copy its look. */
  accent: string;
}

/** Read the main colour of the sample page picture. Empty when the page has no clear colour. */
async function accentFromImage(src: string): Promise<string> {
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const picture = new Image();
    picture.onload = () => resolve(picture);
    picture.onerror = () => resolve(null);
    picture.src = src;
  });
  if (!img || !img.naturalWidth) return "";
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 700 / img.naturalWidth);
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return pickAccentColor(ctx.getImageData(0, 0, canvas.width, canvas.height));
  } catch {
    return "";
  }
}

export const TERM_ORDINAL = ["", "FIRST", "SECOND", "THIRD"];

/** A short date for a vetting record. */
function shortDate(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Draws the teacher's GES weekly lesson note in the exact sample layout. */
export function LessonNote(props: {
  sheet: NonNullable<LessonPlanDraft["sheet"]>;
  school: { name: string; phone: string; term: number; level?: string };
  classroom: string;
  subject: string;
  week: string;
  weekEnding: string;
  day: string;
  duration: string;
  strand: string;
  classSize: string;
  subStrand: string;
  image?: string;
  /** Top line of the sheet when it is opened from a shared link. */
  issuer?: string;
  /** Headteacher signature picture (data URL), when the plan is vetted. */
  signature?: string;
  signatureName?: string;
  signatureNote?: string;
  signatureDate?: string;
}) {
  const { sheet, school, classroom, subject, week, weekEnding, day, duration, strand, classSize, subStrand, image } = props;
  const term = TERM_ORDINAL[school.term] ? `${TERM_ORDINAL[school.term]} TERM` : `TERM ${school.term}`;
  const issuer = props.issuer ?? [school.name, school.phone].filter(Boolean).join(" ");
  const weekLabel = week.trim();
  return (
    <div className="lesson-sheet">
      <div className="ls-issuer">{issuer}</div>
      <div className="ls-term">{term}</div>
      <div className="ls-title">WEEKLY LESSON NOTES – {classroom.toUpperCase()}</div>
      <div className="ls-week">{weekLabel ? `WEEK ${weekLabel}` : "\u00a0"}</div>
      <table className="ls-info">
        <colgroup>
          {Array.from({ length: 20 }, (_, i) => <col key={i} style={{ width: "5%" }} />)}
        </colgroup>
        <tbody>
          <tr>
            <td colSpan={7}><b>Week Ending:</b> {weekEnding}</td>
            <td colSpan={5}><b>DAY:</b> {day}</td>
            <td colSpan={8}><b>Subject:</b> {subject}</td>
          </tr>
          <tr>
            <td colSpan={12}><b>Duration:</b> {duration}</td>
            <td colSpan={8}><b>Strand:</b> {strand}</td>
          </tr>
          <tr>
            <td colSpan={7}><b>Class:</b> {classroom}</td>
            <td colSpan={5}><b>Class Size:</b> {classSize}</td>
            <td colSpan={8}><b>Sub Strand:</b> {subStrand}</td>
          </tr>
          <tr>
            <td colSpan={9} className="ls-block"><b>Content Standard:</b><div>{sheet.contentStandard}</div></td>
            <td colSpan={9} className="ls-block"><b>Indicator:</b><div>{sheet.indicator}</div></td>
            <td colSpan={2} className="ls-block"><b>Lesson:</b><div>{sheet.lesson}</div></td>
          </tr>
          <tr>
            <td colSpan={13} className="ls-block"><b>Performance Indicator:</b><div>{sheet.performanceIndicator}</div></td>
            <td colSpan={7} className="ls-block"><b>Core Competencies:</b><div>{sheet.coreCompetencies}</div></td>
          </tr>
          <tr>
            <td colSpan={4}><b>New words</b></td>
            <td colSpan={16}>{sheet.newWords}</td>
          </tr>
          <tr>
            <td colSpan={20}><b>Reference:</b> {sheet.reference}</td>
          </tr>
          <tr><td colSpan={20} className="ls-blank">&nbsp;</td></tr>
        </tbody>
      </table>
      <table className="ls-main">
        <colgroup>
          <col style={{ width: "70%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "15%" }} />
        </colgroup>
        <thead>
          <tr>
            <th>Activities For Learning &amp; Assessment</th>
            <th>Resources</th>
            <th>Progression</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="ls-activity">
              <div className="ls-group">
                <div className="ls-group-label">{sheet.starter.label}</div>
                {sheet.starter.paragraphs.filter((p) => p.trim()).map((p, i) => <p key={i}>{p}</p>)}
              </div>
              <div className="ls-group">
                <div className="ls-group-label">{sheet.main.label}</div>
                {sheet.main.paragraphs.filter((p) => p.trim()).map((p, i) => <p key={i}>{p}</p>)}
              </div>
              <div className="ls-group">
                <div className="ls-assess-head">Assessment</div>
                <ol className="ls-num">
                  {sheet.assessment.filter((q) => q.trim()).map((q, i) => <li key={i}>{q}</li>)}
                </ol>
              </div>
              <div className="ls-group">
                <div className="ls-group-label">{sheet.reflection.label}</div>
                {sheet.reflection.paragraphs.filter((p) => p.trim()).map((p, i) => <p key={i}>{p}</p>)}
              </div>
            </td>
            <td className="ls-resource">
              {image ? <img className="ls-resource-img" src={image} alt="" crossOrigin="anonymous" /> : null}
              {sheet.resources}
            </td>
            <td>{sheet.progression}</td>
          </tr>
        </tbody>
      </table>
      <table className="ls-end">
        <tbody>
          <tr><th colSpan={2}>Homework/Project Work/Community Engagement Suggestions</th></tr>
          <tr>
            <td colSpan={2}>
              <ul className="ls-bullets">
                {sheet.homework.filter((h) => h.trim()).map((h, i) => <li key={i}>{h}</li>)}
              </ul>
            </td>
          </tr>
          <tr><th colSpan={2}>Cross-Curriculum Links/Cross-Cutting Issues</th></tr>
          <tr><td colSpan={2}>{sheet.crossCurriculum || "None"}</td></tr>
          <tr><th colSpan={2}>Potential Misconceptions/{school.level === "shs" ? "Student" : "Learner"} Learning Difficulties</th></tr>
          <tr><td colSpan={2}>{sheet.misconceptions || "None"}</td></tr>
        </tbody>
      </table>
      {props.signature ? (
        <div className="ls-signoff">
          <div className="ls-signoff-title">Headteacher's Signature</div>
          <img className="ls-signoff-img" src={props.signature} alt="" />
          <div className="ls-signoff-name">
            {props.signatureName}
            {props.signatureNote ? ` — ${props.signatureNote}` : ""}
          </div>
          {props.signatureDate ? <div className="ls-signoff-date">Vetted on {shortDate(props.signatureDate)}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

export function AITeacher() {
  const { db, user } = useStore();
  const [classId, setClassId] = useState(db.classes[0]?.id ?? "");
  const [subjectId, setSubjectId] = useState(db.subjects[0]?.id ?? "");
  const [topic, setTopic] = useState("");
  const [subTopic, setSubTopic] = useState("");
  const [week, setWeek] = useState("");
  const [weekEnding, setWeekEnding] = useState("");
  const [day, setDay] = useState("");
  const [duration, setDuration] = useState("");
  const [strand, setStrand] = useState("");
  const [classSize, setClassSize] = useState("");
  const [subStrand, setSubStrand] = useState("");
  const [strandOther, setStrandOther] = useState(false);
  const [subStrandOther, setSubStrandOther] = useState(false);
  const [plan, setPlan] = useState<null | LessonPlanDraft>(null);
  const [editing, setEditing] = useState(false);
  const [planImages, setPlanImages] = useState<string[]>([]);
  const [webImages, setWebImages] = useState<Record<string, string>>({});
  const [webImageLoading, setWebImageLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState("");
  const [sample, setSample] = useState<LessonSample | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleError, setSampleError] = useState("");
  const sampleInputRef = useRef<HTMLInputElement>(null);
  const [share, setShare] = useState<{
    id: string;
    status: "pending" | "vetted";
    signature: string;
    headName: string;
    headNote: string;
    vettedAt: string;
  } | null>(null);
  const [sharePanel, setSharePanel] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareMsg, setShareMsg] = useState("");
  const [shareError, setShareError] = useState("");
  const [copied, setCopied] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkClassIds, setBulkClassIds] = useState<string[]>([]);
  const [bulkPlans, setBulkPlans] = useState<Array<{ classId: string; plan: LessonPlanDraft; image: string }>>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState("");

  async function refreshShare(shareId: string): Promise<void> {
    const result = await getLessonShare(shareId);
    if (!result.ok || !result.share) {
      if (result.error) setShareError(result.error);
      return;
    }
    const next = result.share;
    setShareError("");
    setShare((current) => {
      if (
        current &&
        current.id === shareId &&
        current.status === next.status &&
        current.signature === next.signature &&
        current.headName === next.headName &&
        current.headNote === next.headNote &&
        current.vettedAt === next.vettedAt
      ) {
        return current;
      }
      return {
        id: shareId,
        status: next.status,
        signature: next.signature,
        headName: next.headName,
        headNote: next.headNote,
        vettedAt: next.vettedAt,
      };
    });
  }

  // Bring back the last shared plan on this browser, so the signed plan can be saved again.
  useEffect(() => {
    const saved = readSavedLessonShare();
    if (!saved) return;
    const d = saved.data;
    // Bring back only a plan this teacher made. Other plans stay on the Lesson Vetting page.
    const myTeacherId = user?.role === "teacher" ? user.teacherId ?? "" : "";
    const hasIds = Array.isArray(d.teacherIds) && d.teacherIds.length > 0;
    const mine = d.sharedBy
      ? Boolean(user?.id && d.sharedBy === user.id)
      : hasIds
        ? Boolean(myTeacherId && d.teacherIds!.includes(myTeacherId))
        : !user?.name || d.teacherName === user.name;
    if (!mine) return;
    if (db.classes.some((c) => c.id === d.classId)) setClassId(d.classId);
    if (db.subjects.some((s) => s.id === d.subjectId)) setSubjectId(d.subjectId);
    setTopic(d.topic ?? "");
    setWeek(d.week);
    setWeekEnding(d.weekEnding);
    setDay(d.day);
    setDuration(d.duration);
    setStrand(d.strand);
    setClassSize(d.classSize);
    setSubStrand(d.subStrand);
    setPlan({ objectives: [], steps: [], sheet: d.sheet, imagePrompt: d.imagePrompt || (d.image ? "saved picture" : undefined) });
    if (d.image) setWebImages({ top: d.image });
    setShare({ id: saved.id, status: "pending", signature: "", headName: "", headNote: "", vettedAt: "" });
    setSharePanel(true);
    void refreshShare(saved.id);
    // Restore only once when the teacher page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Look for the headteacher signature while the plan waits for vetting.
  useEffect(() => {
    if (!share || share.status === "vetted") return;
    const shareId = share.id;
    const timer = window.setInterval(() => {
      void refreshShare(shareId);
    }, 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share?.id, share?.status]);

  const subject = db.subjects.find((s) => s.id === subjectId)?.name ?? "Subject";
  const classroom = classNameById(db, classId, "Class");
  const band = curriculumBand(classroom);
  const strandOptions = strandsFor(band, subject);
  const strandNames = strandOptions.map((s) => s.name);
  // List every sub-strand for the subject so all are available to pick.
  const subStrandNames = Array.from(new Set(strandOptions.flatMap((s) => s.subStrands)));

  // Keep the "Other" flags in sync with the current strand values.
  useEffect(() => {
    if (strand && strandNames.length && !strandNames.includes(strand)) setStrandOther(true);
    if (strand && strandNames.includes(strand)) setStrandOther(false);
  }, [strand, strandNames]);
  useEffect(() => {
    if (subStrand && subStrandNames.length && !subStrandNames.includes(subStrand)) setSubStrandOther(true);
    if (subStrand && subStrandNames.includes(subStrand)) setSubStrandOther(false);
  }, [subStrand, subStrandNames]);
  const chosenClass = db.classes.find((c) => c.id === classId);
  const isShs = chosenClass ? chosenClass.level === "SHS" : db.school.level === "shs";
  const enrolled = studentsInClass(db, classId).length;

  async function onSampleFile(file: File | null) {
    if (!file || sampleBusy) return;
    setSampleError("");
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith(".pdf") || file.type === "application/pdf";
    const isDocx = lower.endsWith(".docx") || file.type.includes("wordprocessingml");
    if (!isPdf && !isDocx) {
      setSampleError("Upload a PDF or Word (.docx) sample lesson plan. Other file types do not work.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setSampleError("The sample file is too large. Use a file under 20 MB.");
      return;
    }
    setSampleBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      if (isPdf) {
        const source = await extractPdfSource(buffer, { renderPages: true, maxRenderPages: 4 });
        const text = source.text.trim();
        const images = source.pageImages.filter(Boolean).slice(0, 4);
        if (!text && !images.length) throw new Error("No text or page picture could be read from this PDF.");
        const accent = images.length ? await accentFromImage(images[0]) : "";
        setSample({
          name: file.name,
          text,
          images,
          accent,
          detail: `Read ${source.pages} ${source.pages === 1 ? "page" : "pages"} from ${file.name}${
            images.length ? ` and made ${images.length} page ${images.length === 1 ? "picture" : "pictures"}` : ""
          }.`,
        });
      } else {
        const source = await extractDocxSource(buffer);
        // Keep paragraphs and tables in document order, so the AI sees the real sample layout.
        const ordered = source.blocks
          .map((block) =>
            block.type === "p" ? block.text : `[TABLE]\n${block.rows.map((row) => row.join(" | ")).join("\n")}\n[/TABLE]`
          )
          .join("\n\n");
        const tableText = source.tables
          .map((rows, i) => `TABLE ${i + 1}:\n${rows.map((row) => row.join(" | ")).join("\n")}`)
          .join("\n\n");
        const text = (ordered || [source.text.trim(), tableText].filter(Boolean).join("\n\n")).trim();
        const images = source.images.slice(0, 4);
        if (!text && !images.length) throw new Error("No text or picture could be read from this Word file.");
        setSample({
          name: file.name,
          text,
          images,
          accent: "",
          detail: `Read ${file.name}${
            source.tables.length ? ` with ${source.tables.length} ${source.tables.length === 1 ? "table" : "tables"}` : ""
          }${images.length ? ` and ${images.length} ${images.length === 1 ? "picture" : "pictures"}` : ""}.`,
        });
      }
    } catch (err) {
      setSample(null);
      setSampleError(err instanceof Error ? err.message : "Could not read that sample file.");
    } finally {
      setSampleBusy(false);
    }
  }

  async function generate(targetClassId?: string): Promise<{ plan: LessonPlanDraft; image: string; classId: string } | null> {
    if (busy) return null;
    const cid = targetClassId ?? classId;
    const classroom = classNameById(db, cid, "Class");
    const chosenClass = db.classes.find((c) => c.id === cid);
    const isShs = chosenClass ? chosenClass.level === "SHS" : db.school.level === "shs";
    const stage = isShs ? "shs" : "basic";
    const learners = isShs ? "students" : "pupils";
    // Use the topic when it is given. An empty box falls back to the subject name, so no step is blank.
    const title = topic.trim() || subTopic.trim() || `${subject} revision`;
    const seed = title.length + title.charCodeAt(0) + subject.length;
    const pick = (list: string[], offset: number) => list[(seed + offset) % list.length];
    const lower = title.toLowerCase();
    const fallback: LessonPlanDraft = {
      objectives: [
        `By the end of the lesson, ${learners} can explain ${lower} in their own words.`,
        `${isShs ? "Students" : "Pupils"} can give one example of ${lower} and use it in a task.`,
        `${isShs ? "Students" : "Pupils"} can answer three questions on ${lower} without help.`,
      ],
      steps: [
        `Starter (5 min): ${pick(PLAN_STEPS.starter, 1)}`,
        `Main teaching (15 min): ${pick(PLAN_STEPS.main, 2)}`,
        `Group activity (10 min): ${pick(PLAN_STEPS.activity, 3)}`,
        `Assessment (5 min): ${pick(PLAN_STEPS.assessment, 4)}`,
        `Homework: ${pick(PLAN_STEPS.homework, 5)}`,
      ],
      sheet: {
        strand: strand.trim(),
        subStrand: subStrand.trim(),
        contentStandard: `Demonstrate understanding of ${lower} at the ${classroom} level.`,
        indicator: `Explain the key ideas of ${lower} and use them in simple tasks.`,
        lesson: "1 of 2",
        performanceIndicator: `${learners[0].toUpperCase()}${learners.slice(1)} can explain ${lower} and give one example from everyday life.`,
        coreCompetencies: "CC8.2: CP6.1",
        newWords: `${title}, examples, practice, revision`,
        reference: `${subject} Curriculum for ${classroom}.`,
        starter: {
          label: "Starter (5mins)",
          paragraphs: [pick(PLAN_STEPS.starter, 1), "Share the performance indicator and introduce the lesson."],
        },
        main: {
          label: "Main (35mins)",
          paragraphs: [pick(PLAN_STEPS.main, 2), pick(PLAN_STEPS.activity, 3)],
        },
        resources: "Pictures and videos",
        progression: `Understand the meaning of ${lower} and use it correctly in class and at home.`,
        assessment: [
          `What is ${lower}?`,
          `Give one example of ${lower}.`,
          `Why is ${lower} useful in everyday life?`,
          `Name one way to practise ${lower} at home.`,
        ],
        reflection: {
          label: "Reflection (10mins)",
          paragraphs: [
            `Use peer discussion and effective questioning to find out from the ${learners} what they have learnt during the lesson.`,
            `Take feedback from the ${learners} and summarise the lesson.`,
          ],
        },
        homework: [
          pick(PLAN_STEPS.homework, 5),
          `Write two examples of ${lower}.`,
          `Ask a guardian to sign your exercise book.`,
          `Read the next section of the textbook.`,
        ],
        crossCurriculum: "None",
        misconceptions: "None",
      },
    };
    setBusy(true);
    setAiMsg("");
    const result = await draftLessonPlan(db, user ?? undefined, {
      className: classroom,
      subject,
      topic: title,
      subTopic: subTopic.trim(),
      weekEnding: weekEnding.trim(),
      day: day.trim(),
      duration: duration.trim(),
      strand: strand.trim(),
      classSize: classSize.trim(),
      subStrand: subStrand.trim(),
      stage,
      fallback,
      sampleText: sample?.text,
      sampleImages: sample?.images,
    });
    setPlan(result.value);
    setEditing(false);
    setPlanImages(sample?.images ?? []);
    // A new plan gets a new vetting link.
    setShare(null);
    setSharePanel(false);
    setShareMsg("");
    setShareError("");
    // A picture for the Resources column. It must match the strand and sub-strand of the plan.
    const sheet = result.value.sheet;
    const strandName = (sheet?.strand || strand).trim();
    const subStrandName = (sheet?.subStrand || subStrand).trim();
    const imagePrompt = result.value.imagePrompt || [subStrandName, strandName].filter(Boolean).join(" ") || title;
    // The strand and the sub-strand drive the search. Only pictures that name them are used.
    const strandQuery = Array.from(new Set([...keyWords(subStrandName), ...keyWords(strandName), ...keyWords(subject)])).join(" ");
    setWebImageLoading(true);
    setWebImages({});
    const candidates = await collectPictures(imagePrompt, subStrandName, strandName, [
      strandQuery,
      subStrandName,
      strandName,
    ]);
    let picture = "";
    if (candidates.length) {
      const choice = await chooseLessonPicture(db, user ?? undefined, {
        className: classroom,
        subject,
        topic: title,
        strand: strandName,
        subStrand: subStrandName,
        options: candidates.map((item) => ({ title: item.title, tags: item.tags })),
      });
      if (choice.source === "live") {
        // The AI checked the pictures. 0 means no picture fits the lesson.
        const picked = choice.value > 0 ? candidates[choice.value - 1] : null;
        // Trust the AI only when the picked picture also passes the strict match check.
        picture = picked && fitsSubStrandStrict(picked, subStrandName) ? picked.url : "";
      } else {
        // No live AI: use only a picture whose title clearly names the sub-strand.
        picture = candidates.find((item) => fitsSubStrandStrict(item, subStrandName))?.url ?? "";
      }
    }
    if (picture) setWebImages({ top: picture });
    setWebImageLoading(false);
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    const formatNote = sample
      ? result.source === "live"
        ? ` It follows your sample lesson plan format${sample.accent ? " and colour" : ""}. `
        : " Live AI is needed to fill your sample format, so the built-in template was used. "
      : " ";
    setAiMsg(`Lesson plan written with ${engine}.${formatNote}Check every line before you teach it.${warning}`);
    setBusy(false);
    return { plan: result.value, image: picture, classId: cid };
  }

  async function generateBulk() {
    if (bulkBusy || !bulkClassIds.length) return;
    setBulkBusy(true);
    setBulkMsg("");
    const results: Array<{ classId: string; plan: LessonPlanDraft; image: string }> = [];
    for (const cid of bulkClassIds) {
      setClassId(cid);
      const result = await generate(cid);
      if (result) results.push(result);
    }
    setBulkPlans(results);
    if (results.length) setBulkMsg(`Made ${results.length} lesson plan${results.length === 1 ? "" : "s"}. Check each one before sending.`);
    else setBulkMsg("No plan was made. Try again.");
    setBulkBusy(false);
  }

  async function sendBulkForVet() {
    if (bulkBusy || !bulkPlans.length) return;
    setBulkBusy(true);
    setShareError("");
    setShareMsg("");
    const teacherIds = new Set<string>();
    if (user?.teacherId) teacherIds.add(user.teacherId);
    const plansData: LessonShareData[] = bulkPlans.map((item) => {
      const cls = db.classes.find((c) => c.id === item.classId);
      if (cls?.teacherId) teacherIds.add(cls.teacherId);
      for (const a of db.assignments) {
        if (a.classId === item.classId && a.subjectId === subjectId && a.teacherId) teacherIds.add(a.teacherId);
      }
      const classroom = classNameById(db, item.classId, "Class");
      const enrolled = studentsInClass(db, item.classId).length;
      return {
        schoolName: db.school.name,
        issuer: [db.school.name, db.school.phone].filter(Boolean).join(" "),
        termNumber: db.school.term,
        level: db.school.level,
        classId: item.classId,
        subjectId,
        topic: topic.trim() || subject,
        classroom,
        subject,
        week: week.trim(),
        weekEnding: weekEnding.trim(),
        day: day.trim(),
        duration: duration.trim(),
        strand: strand.trim() || item.plan.sheet!.strand,
        classSize: classSize.trim() || (enrolled ? String(enrolled) : ""),
        subStrand: subStrand.trim() || item.plan.sheet!.subStrand,
        difficultyWord: (cls?.level === "SHS" ? "Student" : "Learner"),
        image: item.image || undefined,
        imagePrompt: item.plan.imagePrompt,
        sheet: item.plan.sheet!,
        teacherName: user?.name ?? "",
        sharedBy: user?.id,
        teacherIds: [],
        createdAt: new Date().toISOString(),
      };
    });
    // Set teacherIds on each plan (same set) so the plans come back to all teachers.
    for (const p of plansData) p.teacherIds = Array.from(teacherIds);
    const bulkData: LessonShareData = {
      schoolName: db.school.name,
      issuer: [db.school.name, db.school.phone].filter(Boolean).join(" "),
      termNumber: db.school.term,
      level: db.school.level,
      classId: bulkPlans[0].classId,
      subjectId,
      topic: topic.trim() || subject,
      classroom: `Bulk lesson plans (${bulkPlans.length})`,
      subject,
      week: week.trim(),
      weekEnding: weekEnding.trim(),
      day: day.trim(),
      duration: duration.trim(),
      strand: strand.trim(),
      classSize: "",
      subStrand: subStrand.trim(),
      difficultyWord: "Learner",
      sheet: bulkPlans[0].plan.sheet!,
      teacherName: user?.name ?? "",
      sharedBy: user?.id,
      teacherIds: Array.from(teacherIds),
      createdAt: new Date().toISOString(),
      bulk: true,
      plans: plansData,
    };
    const result = await saveLessonShare(null, bulkData);
    if (!result.ok || !result.id) {
      setShareError(result.error ?? "Could not make the link.");
      setBulkBusy(false);
      return;
    }
    const id = result.id;
    rememberLessonShare(id, bulkData);
    setShare({ id, status: "pending", signature: "", headName: "", headNote: "", vettedAt: "" });
    setSharePanel(true);
    setShareMsg("Link made. Copy it and send it to the headteacher.");
    await refreshShare(id);
    setBulkBusy(false);
  }

  function updateSheet(patch: Partial<LessonSheet>) {
    setPlan((current) =>
      current && current.sheet ? { ...current, sheet: { ...current.sheet, ...patch } } : current
    );
  }

  // Keep empty lines while typing, so Enter makes a new paragraph.
  function linesFrom(text: string): string[] {
    return text.split("\n").map((line) => line.replace(/^\s*\d+\s*[.)]\s*/, "").replace(/^\s*[-•*]\s*/, "").trim());
  }

  /** The plan as it is now, for the headteacher link. */
  function currentShareData(): LessonShareData | null {
    if (!plan?.sheet) return null;
    // The plan goes back to the class teacher and the subject teacher of this class and subject.
    const teacherIds = new Set<string>();
    if (user?.teacherId) teacherIds.add(user.teacherId);
    const cls = db.classes.find((c) => c.id === classId);
    if (cls?.teacherId) teacherIds.add(cls.teacherId);
    for (const a of db.assignments) {
      if (a.classId === classId && a.subjectId === subjectId && a.teacherId) teacherIds.add(a.teacherId);
    }
    return {
      schoolName: db.school.name,
      issuer: [db.school.name, db.school.phone].filter(Boolean).join(" "),
      termNumber: db.school.term,
      level: db.school.level,
      classId,
      subjectId,
      topic: topic.trim(),
      classroom,
      subject,
      week: week.trim(),
      weekEnding: weekEnding.trim(),
      day: day.trim(),
      duration: duration.trim(),
      strand: strand.trim() || plan.sheet.strand,
      classSize: classSize.trim() || (enrolled ? String(enrolled) : ""),
      subStrand: subStrand.trim() || plan.sheet.subStrand,
      difficultyWord: isShs ? "Student" : "Learner",
      image: plan.image !== undefined && planImages[plan.image] ? planImages[plan.image] : webImages["top"],
      imagePrompt: plan.imagePrompt,
      sheet: plan.sheet,
      teacherName: user?.name ?? "",
      sharedBy: user?.id,
      teacherIds: Array.from(teacherIds),
      createdAt: new Date().toISOString(),
    };
  }

  /** Make the headteacher link, or update the plan behind the link. */
  async function onSendForVet() {
    if (!plan?.sheet || shareBusy) return;
    const data = currentShareData();
    if (!data) return;
    setShareBusy(true);
    setShareError("");
    setShareMsg("");
    const hadShare = Boolean(share);
    const result = await saveLessonShare(share?.id ?? null, data);
    if (!result.ok || !result.id) {
      setShareError(result.error ?? "Could not make the link.");
      setShareBusy(false);
      return;
    }
    const id = result.id;
    rememberLessonShare(id, data);
    setShare({ id, status: "pending", signature: "", headName: "", headNote: "", vettedAt: "" });
    setSharePanel(true);
    setShareMsg(hadShare ? "Link updated with the current plan. The headteacher must vet it again." : "Link made. Copy it and send it to the headteacher.");
    await refreshShare(id);
    setShareBusy(false);
  }

  async function copyShareLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setShareError("Could not copy the link. Select the link and copy it.");
    }
  }

  async function onWord() {
    if (!plan?.sheet) return;
    const termLabel = TERM_ORDINAL[db.school.term] ? `${TERM_ORDINAL[db.school.term]} TERM` : `TERM ${db.school.term}`;
    const vetted = share?.status === "vetted" ? share : null;
    await downloadLessonWord(
      {
        signature: vetted?.signature,
        headName: vetted?.headName,
        headNote: vetted?.headNote,
        vettedOn: vetted?.vettedAt,
        issuer: [db.school.name, db.school.phone].filter(Boolean).join(" "),
        term: termLabel,
        title: `WEEKLY LESSON NOTES – ${classroom.toUpperCase()}`,
        week: week.trim() ? `WEEK ${week.trim()}` : "",
        weekEnding: weekEnding.trim(),
        day: day.trim(),
        subject,
        duration: duration.trim(),
        strand: strand.trim() || plan.sheet.strand,
        classroom,
        classSize: classSize.trim() || (enrolled ? String(enrolled) : ""),
        subStrand: subStrand.trim() || plan.sheet.subStrand,
        difficultyWord: isShs ? "Student" : "Learner",
        image:
          plan.image !== undefined && planImages[plan.image]
            ? planImages[plan.image]
            : webImages["top"],
        sheet: plan.sheet,
      },
      `Lesson-notes-${safeName(classroom)}-${safeName(subject)}.docx`
    );
  }

  return (
    <>
      <PageHead title="AI Teacher Assistant" subtitle="Uses live AI when connected (same free daily AI as the rest of the app); otherwise uses a built-in template. Check every line before you teach it." />
      <div className="grid" style={{ gridTemplateColumns: "340px 1fr", alignItems: "start" }}>
        <Card className="no-print">
          <CardHead title="Lesson details" />
          <div className="card-body">
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              <button type="button" className={`btn btn-sm${bulkMode ? "" : " btn-primary"}`} onClick={() => setBulkMode(false)} disabled={bulkBusy}>One class</button>
              <button type="button" className={`btn btn-sm${bulkMode ? " btn-primary" : ""}`} onClick={() => { setBulkMode(true); setBulkClassIds((current) => (current.length ? current : [classId])); }} disabled={bulkBusy}>Several classes (bulk)</button>
            </div>
            {bulkMode ? (
              <Field label="Classes for the bulk lesson">
                <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 180, overflow: "auto" }}>
                  {db.classes.map((c) => (
                    <label key={c.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
                      <input
                        type="checkbox"
                        checked={bulkClassIds.includes(c.id)}
                        disabled={bulkBusy}
                        onChange={(e) => {
                          setBulkClassIds((current) =>
                            e.target.checked ? [...new Set([...current, c.id])] : current.filter((x) => x !== c.id)
                          );
                        }}
                      />
                      {c.name}{c.stream ? ` ${c.stream}` : ""}
                    </label>
                  ))}
                </div>
              </Field>
            ) : (
              <Field label="Class">
                <select value={classId} onChange={(e) => { setClassId(e.target.value); setStrand(""); setSubStrand(""); setStrandOther(false); setSubStrandOther(false); }}><ClassOptions classes={db.classes} /></select>
              </Field>
            )}
            <Field label="Subject">
              <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setStrand(""); setSubStrand(""); setStrandOther(false); setSubStrandOther(false); }}>{db.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            </Field>
            <Field label="Topic"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Adding fractions" /></Field>
            <Field label="Sub topic"><input value={subTopic} onChange={(e) => setSubTopic(e.target.value)} placeholder="Fractions with the same denominator" /></Field>
            <Field label="Week"><input value={week} onChange={(e) => setWeek(e.target.value)} placeholder="3" /></Field>
            <Field label="Week Ending"><input value={weekEnding} onChange={(e) => setWeekEnding(e.target.value)} placeholder="24-07-2026" /></Field>
            <Field label="DAY"><input value={day} onChange={(e) => setDay(e.target.value)} placeholder="Wednesday" /></Field>
            <Field label="Duration"><input value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="60mins" /></Field>
            <Field label="Strand">
              {band ? (
                <>
                  <select
                    value={strandOther ? "__other__" : strandNames.includes(strand) ? strand : ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "__other__") { setStrandOther(true); setStrand(""); }
                      else { setStrandOther(false); setStrand(v); setSubStrand(""); setSubStrandOther(false); }
                    }}
                  >
                    <option value="">— choose strand —</option>
                    {strandNames.map((n) => <option key={n} value={n}>{n}</option>)}
                    <option value="__other__">Other (type your own)</option>
                  </select>
                  {(strandOther || strandNames.length === 0) ? (
                    <input value={strand} onChange={(e) => setStrand(e.target.value)} placeholder="Type strand" style={{ marginTop: 4 }} />
                  ) : null}
                </>
              ) : (
                <input value={strand} onChange={(e) => setStrand(e.target.value)} placeholder="Introduction To Computing" />
              )}
            </Field>
            <Field label="Class Size"><input value={classSize} onChange={(e) => setClassSize(e.target.value)} placeholder="40" /></Field>
            <Field label="Sub Strand">
              {band ? (
                <>
                  <select
                    value={subStrandOther ? "__other__" : subStrandNames.includes(subStrand) ? subStrand : ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "__other__") { setSubStrandOther(true); setSubStrand(""); }
                      else { setSubStrandOther(false); setSubStrand(v); }
                    }}
                  >
                    <option value="">— choose sub-strand —</option>
                    {subStrandNames.map((n) => <option key={n} value={n}>{n}</option>)}
                    <option value="__other__">Other (type your own)</option>
                  </select>
                  {(subStrandOther || subStrandNames.length === 0) ? (
                    <input value={subStrand} onChange={(e) => setSubStrand(e.target.value)} placeholder="Type sub-strand" style={{ marginTop: 4 }} />
                  ) : null}
                </>
              ) : (
                <input value={subStrand} onChange={(e) => setSubStrand(e.target.value)} placeholder="generation of computers" />
              )}
            </Field>
            <Field label="Sample lesson plan (optional)" hint="Upload a PDF or Word (.docx) sample. The AI copies its headings, design, tables, structure and colour, and writes the plan for a GES basic or SHS class.">
              <input
                ref={sampleInputRef}
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                style={{ display: "none" }}
                disabled={sampleBusy}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  void onSampleFile(file);
                }}
              />
              <button
                type="button"
                className="btn"
                style={{ width: "100%" }}
                onClick={() => sampleInputRef.current?.click()}
                disabled={sampleBusy}
              >
                {sampleBusy ? "Reading sample…" : sample ? "Change PDF or Word sample" : "Upload PDF or Word sample"}
              </button>
              {sample ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: "100%" }}
                  onClick={() => {
                    setSample(null);
                    setSampleError("");
                  }}
                  disabled={sampleBusy}
                >
                  Remove sample
                </button>
              ) : null}
              {sample ? (
                <p className="muted" style={{ margin: "6px 0 0", fontSize: 12 }}>{sample.detail}</p>
              ) : (
                <p className="muted" style={{ margin: "6px 0 0", fontSize: 12 }}>PDF or Word (.docx), up to 20 MB.</p>
              )}
              {sampleError ? <div className="alert alert-error" style={{ marginTop: 8 }}>{sampleError}</div> : null}
            </Field>
            {bulkMode ? (
              <button className="btn btn-primary" onClick={() => void generateBulk()} disabled={bulkBusy || sampleBusy || !bulkClassIds.length} style={{ width: "100%" }}>{bulkBusy ? "Writing…" : `Make ${bulkClassIds.length || 0} lesson plan${bulkClassIds.length === 1 ? "" : "s"}`}</button>
            ) : (
              <button className="btn btn-primary" onClick={() => void generate()} disabled={busy || sampleBusy} style={{ width: "100%" }}>{busy ? "Writing…" : "Make lesson plan"}</button>
            )}
          </div>
        </Card>
        <Card>
          <CardHead
            title={plan ? `${classroom} · ${subject}` : "Lesson plan"}
            action={
              plan ? (
                <div className="actions no-print">
                  <button className="btn btn-sm" onClick={() => setEditing((v) => !v)}>
                    {editing ? "Done editing" : "Edit"}
                  </button>
                  <button className="btn btn-sm" onClick={() => void onWord()} disabled={webImageLoading}>
                    Word
                  </button>
                  <button className="btn btn-sm" onClick={() => void saveLessonPlanPdf("lesson-plan", `Lesson-plan-${safeName(classroom)}-${safeName(subject)}.pdf`)} disabled={webImageLoading}>
                    PDF
                  </button>
                  <button className="btn btn-sm" onClick={printLessonPlan}>
                    Print
                  </button>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => void onSendForVet()}
                    disabled={webImageLoading || shareBusy || busy}
                    title="Make a link for the headteacher to vet the plan and upload a signature"
                  >
                    {shareBusy ? "Sending…" : share ? "Vet & signature" : "Send for vetting"}
                  </button>
                </div>
              ) : undefined
            }
          />
          <div
            className={`card-body lesson-doc${sample?.accent ? " has-accent" : ""}`}
            id="lesson-plan"
            style={
              sample?.accent
                ? ({
                    "--lesson-accent": sample.accent,
                    "--lesson-accent-ink": inkOn(sample.accent),
                    "--lesson-tint": tintOn(sample.accent),
                    "--lesson-line": lineOn(sample.accent),
                  } as CSSProperties)
                : undefined
            }
          >
            {sharePanel && (share || shareError) ? (
              <div className="lesson-share no-print">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <b>Headteacher vetting</b>
                  <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                    <Badge tone={share?.status === "vetted" ? "green" : "amber"}>
                      {share?.status === "vetted" ? "Vetted" : "Waiting for headteacher"}
                    </Badge>
                    <button className="btn btn-sm" onClick={() => setSharePanel(false)}>Close</button>
                  </span>
                </div>
                {shareMsg ? <div className="alert alert-info" style={{ margin: "8px 0 0" }}>{shareMsg}</div> : null}
                {shareError ? <div className="alert alert-error" style={{ margin: "8px 0 0" }}>{shareError}</div> : null}
                {share ? (
                  <>
                    <p className="muted" style={{ margin: "8px 0 0", fontSize: 12.5 }}>
                      Send this link to the headteacher. The headteacher can vet the plan and upload a signature. The signed plan comes back here and to the Lesson Vetting page of the class teacher and the subject teacher for Word, PDF and Print.
                    </p>
                    <div className="lesson-share-row">
                      <input
                        readOnly
                        value={lessonVetUrl(share.id)}
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label="Headteacher link"
                      />
                      <button className="btn btn-sm btn-primary" onClick={() => void copyShareLink(lessonVetUrl(share.id))}>
                        {copied ? "Copied" : "Copy link"}
                      </button>
                      <a className="btn btn-sm" href={lessonVetUrl(share.id)} target="_blank" rel="noreferrer">
                        Open link
                      </a>
                    </div>
                    <div className="lesson-share-row" style={{ margin: 0 }}>
                      <button className="btn btn-sm" onClick={() => void refreshShare(share.id)}>Check now</button>
                      <button className="btn btn-sm" onClick={() => void onSendForVet()} disabled={shareBusy}>
                        {shareBusy ? "Updating…" : "Update link with current plan"}
                      </button>
                      {webImageLoading ? <span className="muted" style={{ fontSize: 12 }}>Loading picture…</span> : null}
                    </div>
                    {share.status === "vetted" ? (
                      <div className="lesson-share-sig">
                        {share.signature ? <img src={share.signature} alt="Headteacher signature" /> : null}
                        <div style={{ fontSize: 12.5 }}>
                          <b>{share.headName || "Headteacher"}</b>
                          {share.vettedAt ? <span className="muted"> · {shortDate(share.vettedAt)}</span> : null}
                          {share.headNote ? <div className="muted">{share.headNote}</div> : null}
                          <div className="muted">The signature is now on the plan and in Word, PDF and Print.</div>
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
            {aiMsg ? <div className="alert alert-info no-print">{aiMsg}</div> : null}
            {plan?.sheet ? (
              <>
                {editing ? (
                  <div className="lesson-editor no-print">
                    <div className="alert alert-info" style={{ marginBottom: 10 }}>
                      Editing is on. Change any text below. The plan updates as you type. Then use Word, PDF or Print.
                    </div>
                    <div className="grid grid-2" style={{ gap: 10 }}>
                      <Field label="Strand">
                        <input value={strand.trim() || plan.sheet.strand} onChange={(e) => { setStrand(e.target.value); updateSheet({ strand: e.target.value }); }} />
                      </Field>
                      <Field label="Sub Strand">
                        <input value={subStrand.trim() || plan.sheet.subStrand} onChange={(e) => { setSubStrand(e.target.value); updateSheet({ subStrand: e.target.value }); }} />
                      </Field>
                      <Field label="Content Standard">
                        {(() => {
                          const detail = subStrandDetails(band, subject, strand.trim() || plan.sheet.strand, subStrand.trim() || plan.sheet.subStrand);
                          const opts = detail.contentStandards ?? [];
                          if (!opts.length) return null;
                          return (
                            <select
                              value={opts.includes(plan.sheet.contentStandard) ? plan.sheet.contentStandard : ""}
                              onChange={(e) => { if (e.target.value) updateSheet({ contentStandard: e.target.value }); }}
                              style={{ marginBottom: 4 }}
                            >
                              <option value="">— choose content standard —</option>
                              {opts.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          );
                        })()}
                        <textarea rows={2} value={plan.sheet.contentStandard} onChange={(e) => updateSheet({ contentStandard: e.target.value })} />
                      </Field>
                      <Field label="Indicator">
                        {(() => {
                          const detail = subStrandDetails(band, subject, strand.trim() || plan.sheet.strand, subStrand.trim() || plan.sheet.subStrand);
                          const opts = detail.learningIndicators ?? [];
                          if (!opts.length) return null;
                          return (
                            <select
                              value={opts.includes(plan.sheet.indicator) ? plan.sheet.indicator : ""}
                              onChange={(e) => { if (e.target.value) updateSheet({ indicator: e.target.value }); }}
                              style={{ marginBottom: 4 }}
                            >
                              <option value="">— choose indicator —</option>
                              {opts.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          );
                        })()}
                        <textarea rows={2} value={plan.sheet.indicator} onChange={(e) => updateSheet({ indicator: e.target.value })} />
                      </Field>
                      <Field label="Lesson">
                        <input value={plan.sheet.lesson} onChange={(e) => updateSheet({ lesson: e.target.value })} />
                      </Field>
                      <Field label="Performance Indicator">
                        <textarea rows={2} value={plan.sheet.performanceIndicator} onChange={(e) => updateSheet({ performanceIndicator: e.target.value })} />
                      </Field>
                      <Field label="Core Competencies">
                        <input value={plan.sheet.coreCompetencies} onChange={(e) => updateSheet({ coreCompetencies: e.target.value })} />
                      </Field>
                      <Field label="New words">
                        <input value={plan.sheet.newWords} onChange={(e) => updateSheet({ newWords: e.target.value })} />
                      </Field>
                      <Field label="Reference">
                        <input value={plan.sheet.reference} onChange={(e) => updateSheet({ reference: e.target.value })} />
                      </Field>
                      <Field label="Starter label">
                        <input value={plan.sheet.starter.label} onChange={(e) => updateSheet({ starter: { ...plan.sheet!.starter, label: e.target.value } })} />
                      </Field>
                      <Field label="Main label">
                        <input value={plan.sheet.main.label} onChange={(e) => updateSheet({ main: { ...plan.sheet!.main, label: e.target.value } })} />
                      </Field>
                      <Field label="Reflection label">
                        <input value={plan.sheet.reflection.label} onChange={(e) => updateSheet({ reflection: { ...plan.sheet!.reflection, label: e.target.value } })} />
                      </Field>
                    </div>
                    <Field label="Starter paragraphs (one per line)">
                      <textarea rows={3} value={plan.sheet.starter.paragraphs.join("\n")} onChange={(e) => updateSheet({ starter: { ...plan.sheet!.starter, paragraphs: linesFrom(e.target.value) } })} />
                    </Field>
                    <Field label="Main paragraphs (one per line)">
                      <textarea rows={4} value={plan.sheet.main.paragraphs.join("\n")} onChange={(e) => updateSheet({ main: { ...plan.sheet!.main, paragraphs: linesFrom(e.target.value) } })} />
                    </Field>
                    <Field label="Resources">
                      <textarea rows={2} value={plan.sheet.resources} onChange={(e) => updateSheet({ resources: e.target.value })} />
                    </Field>
                    <Field label="Progression">
                      <textarea rows={2} value={plan.sheet.progression} onChange={(e) => updateSheet({ progression: e.target.value })} />
                    </Field>
                    <Field label="Assessment questions (one per line)">
                      <textarea rows={4} value={plan.sheet.assessment.join("\n")} onChange={(e) => updateSheet({ assessment: linesFrom(e.target.value) })} />
                    </Field>
                    <Field label="Reflection paragraphs (one per line)">
                      <textarea rows={3} value={plan.sheet.reflection.paragraphs.join("\n")} onChange={(e) => updateSheet({ reflection: { ...plan.sheet!.reflection, paragraphs: linesFrom(e.target.value) } })} />
                    </Field>
                    <Field label="Homework tasks (one per line)">
                      <textarea rows={4} value={plan.sheet.homework.join("\n")} onChange={(e) => updateSheet({ homework: linesFrom(e.target.value) })} />
                    </Field>
                    <div className="grid grid-2" style={{ gap: 10 }}>
                      <Field label="Cross-Curriculum Links">
                        <input value={plan.sheet.crossCurriculum} onChange={(e) => updateSheet({ crossCurriculum: e.target.value })} />
                      </Field>
                      <Field label="Potential Misconceptions">
                        <input value={plan.sheet.misconceptions} onChange={(e) => updateSheet({ misconceptions: e.target.value })} />
                      </Field>
                    </div>
                    <button className="btn btn-primary" onClick={() => setEditing(false)}>Done editing</button>
                  </div>
                ) : null}
                <LessonNote
                  sheet={plan.sheet}
                  school={db.school}
                  classroom={classroom}
                  subject={subject}
                  week={week}
                  weekEnding={weekEnding}
                  day={day}
                  duration={duration}
                  strand={strand.trim() || plan.sheet.strand}
                  classSize={classSize.trim() || (enrolled ? String(enrolled) : "")}
                  subStrand={subStrand.trim() || plan.sheet.subStrand}
                  image={
                    plan.image !== undefined && planImages[plan.image]
                      ? planImages[plan.image]
                      : plan.imagePrompt && webImages["top"]
                        ? webImages["top"]
                        : undefined
                  }
                  signature={share?.status === "vetted" ? share.signature : undefined}
                  signatureName={share?.status === "vetted" ? share.headName : undefined}
                  signatureNote={share?.status === "vetted" ? share.headNote : undefined}
                  signatureDate={share?.status === "vetted" ? share.vettedAt : undefined}
                />
                {webImageLoading ? (
                  <p className="muted no-print" style={{ fontSize: 12 }}>Loading picture…</p>
                ) : null}
                <p className="muted no-print" style={{ marginBottom: 0 }}>Teacher note: change the examples to fit your class and the scheme of work.</p>
              </>
            ) : plan ? (
              <>
                <h4 className="lesson-heading">Learning objectives</h4>
                <ul>{plan.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
                <h4 className="lesson-heading">Steps</h4>
                <ol>{plan.steps.map((s) => <li key={s} style={{ marginBottom: 6 }}>{s}</li>)}</ol>
              </>
            ) : (
              <p className="muted">Fill the form and choose "Make lesson plan". Upload a sample first to copy its format.</p>
            )}
          </div>
        </Card>
      </div>
      {bulkMode && bulkPlans.length ? (
        <Card className="no-print" style={{ marginTop: 12 }}>
          <CardHead title={`Bulk lesson plans (${bulkPlans.length})`} />
          <div className="card-body">
            {bulkMsg ? <div className="alert alert-info">{bulkMsg}</div> : null}
            <ul style={{ margin: "0 0 10px", paddingLeft: 18 }}>
              {bulkPlans.map((item) => (
                <li key={item.classId}>{classNameById(db, item.classId, "Class")} · {subject}</li>
              ))}
            </ul>
            <button className="btn btn-primary" onClick={() => void sendBulkForVet()} disabled={bulkBusy || shareBusy} style={{ width: "100%" }}>
              {bulkBusy ? "Sending…" : "Send all to headteacher"}
            </button>
          </div>
        </Card>
      ) : null}
    </>
  );
}

/* ---------------- GES Learning Hub ---------------- */

export function GESHub() {
  const topics = [
    { title: "Literacy: paired reading", body: "Pairs read the same short text. One reads, the other follows with a finger and corrects. Swap after a page. Use it for ten minutes, three times a week.", tag: "Primary" },
    { title: "Numeracy: bar model", body: "Draw a bar for the whole and cut it into parts. Pupils see the sum before they write it. Good for word problems in Primary 4 to Basic 8.", tag: "Maths" },
    { title: "Science: predict and test", body: "Ask pupils to write a guess first, then do the simple test with water, air or light. Compare the guess with what happened.", tag: "Science" },
    { title: "ICT: offline practice", body: "Draw a keyboard on card and practise typing patterns. Pupils learn the layout before they touch a computer.", tag: "ICT" },
    { title: "Assessment: two stars and a wish", body: "Mark with two good points and one next step. Pupils act on the next step in the same book.", tag: "All" },
    { title: "Reading at home", body: "Send a short text home each week. Ask the guardian to sign after ten minutes of reading aloud.", tag: "Primary" },
  ];

  return (
    <>
      <PageHead title="GES Learning Hub" subtitle="Short teaching guides for the classroom." />
      <div className="grid grid-3">
        {topics.map((t) => (
          <Card key={t.title}>
            <CardHead title={t.title} action={<Badge tone="gold">{t.tag}</Badge>} />
            <div className="card-body"><p style={{ margin: 0 }}>{t.body}</p></div>
          </Card>
        ))}
      </div>
    </>
  );
}

/* ---------------- CPD Portal ---------------- */

export function CPDPortal() {
  const { db, user, update } = useStore();
  const teacher = user?.teacherId ? db.teachers.find((t) => t.id === user.teacherId) : undefined;
  const [message, setMessage] = useState("");
  const mine = teacher ? db.trainingAttendance.filter((x) => x.teacherId === teacher.id) : [];
  const attended = mine.filter((x) => x.present).length;

  function mark(eventId: string) {
    if (!teacher) return;
    update((current) => {
      if (current.trainingAttendance.some((t) => t.eventId === eventId && t.teacherId === teacher.id)) return current;
      return { ...current, trainingAttendance: [...current.trainingAttendance, { eventId, teacherId: teacher.id, present: true }] };
    });
    setMessage("Attendance recorded.");
  }

  function unmark(eventId: string) {
    if (!teacher) return;
    update((current) => ({
      ...current,
      trainingAttendance: current.trainingAttendance.filter((t) => !(t.eventId === eventId && t.teacherId === teacher.id)),
    }));
    setMessage("Attendance removed.");
  }

  return (
    <>
      <PageHead title="CPD Portal" subtitle="Continuing professional development events for staff." />
      {message ? <div className="alert alert-info">{message}</div> : null}
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Events this term" value={db.trainings.length} />
        <Stat label="My attendance" value={teacher ? `${attended}/${db.trainings.length}` : "—"} foot={<span>Marked events</span>} />
        <Stat label="Total staff marks" value={db.trainingAttendance.filter((t) => t.present).length} />
        <Stat label="Completion" value={`${db.trainings.length && db.teachers.length ? Math.round((db.trainingAttendance.filter((t) => t.present).length / (db.trainings.length * db.teachers.length)) * 100) : 0}%`} foot={<span>All staff</span>} />
      </div>
      <Card>
        <CardHead title="Events" action={<span className="muted">Mark yourself present after the event</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Event</th><th>Date</th><th>Venue</th><th>Facilitator</th><th className="num">Attended</th><th /></tr></thead>
            <tbody>
              {db.trainings.map((t) => {
                const count = db.trainingAttendance.filter((x) => x.eventId === t.id && x.present).length;
                const present = mine.find((x) => x.eventId === t.id)?.present;
                return (
                  <tr key={t.id}>
                    <td>{t.title}<small style={{ display: "block", color: "var(--ink-soft)", fontSize: 11.5 }}>{t.audience}</small></td>
                    <td>{new Date(t.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td>{t.venue}</td><td>{t.facilitator}</td>
                    <td className="num">{count}/{db.teachers.length}</td>
                    <td className="num">
                      {teacher ? (
                        present ? (
                          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                            <Badge tone="green">Attended</Badge>
                            <button className="btn btn-sm" onClick={() => unmark(t.id)}>Undo</button>
                          </span>
                        ) : (
                          <button className="btn btn-sm" onClick={() => mark(t.id)}>Mark me</button>
                        )
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Surveys ---------------- */

const PRE_QUESTIONS = [
  { id: "q1", label: "How many CPD events did you attend last term?", options: ["None", "One", "Two", "Three or more"] },
  { id: "q2", label: "Which area do you need most help with?", options: ["Reading", "Mathematics", "Assessment", "Classroom management"] },
  { id: "q3", label: "How ready are you for the new term?", options: ["Not ready", "Fairly ready", "Ready", "Very ready"] },
  { id: "q4", label: "What do you want from this training?", options: ["Practical ideas", "Materials", "Marking support", "Group work ideas"] },
];

export function PreTraining() {
  const { db, user, update } = useStore();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  function submit() {
    if (PRE_QUESTIONS.some((q) => !answers[q.id])) {
      setDone(false);
      setError("Answer every question before you submit.");
      return;
    }
    setError("");
    update((current) => ({
      ...current,
      surveys: [...current.surveys, { id: newId("sv"), kind: "pre", answers, date: todayISO(), author: user!.name }],
    }));
    setDone(true);
    setAnswers({});
  }

  return (
    <>
      <PageHead title="Pre-Training Survey" subtitle="Answer before the training so the facilitator can plan." />
      <div className="grid-2 grid">
        <Card>
          <CardHead title="Questions" />
          <div className="card-body">
            {done ? <div className="alert alert-info">Thank you. Your answers are saved.</div> : null}
            {error ? <div className="alert alert-error">{error}</div> : null}
            {PRE_QUESTIONS.map((q) => (
              <Field key={q.id} label={q.label}>
                <select value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}>
                  <option value="">Choose an answer</option>
                  {q.options.map((o) => <option key={o}>{o}</option>)}
                </select>
              </Field>
            ))}
            <button className="btn btn-primary" onClick={submit}>Submit answers</button>
          </div>
        </Card>
        <Card>
          <CardHead title="Responses" action={<span className="muted">{db.surveys.filter((s) => s.kind === "pre").length} so far</span>} />
          <div className="card-body">
            {db.surveys.filter((s) => s.kind === "pre").length === 0 ? <p className="muted">No answers yet.</p> : (
              db.surveys.filter((s) => s.kind === "pre").map((s) => (
                <div key={s.id} style={{ marginBottom: 10 }}>
                  <b>{s.author}</b> <span className="muted">· {new Date(s.date).toLocaleDateString("en-GB")}</span>
                  <div className="muted">{Object.entries(s.answers).map(([k, v]) => `${PRE_QUESTIONS.find((q) => q.id === k)?.label ?? k}: ${v}`).join(" · ")}</div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

export function RateTraining() {
  const { db, user, update } = useStore();
  const [eventId, setEventId] = useState(db.trainings[0]?.id ?? "");
  const [form, setForm] = useState({ relevance: "4", facilitator: "4", materials: "4", venue: "4", comment: "" });
  const [done, setDone] = useState(false);

  function submit() {
    const training = db.trainings.find((t) => t.id === eventId);
    update((current) => ({
      ...current,
      surveys: [...current.surveys, { id: newId("sv"), kind: "post", answers: { event: training?.title ?? "", ...form }, date: todayISO(), author: user!.name }],
    }));
    setDone(true);
  }

  return (
    <>
      <PageHead title="Rate My Training" subtitle="Tell the school how useful each event was." />
      <div className="grid-2 grid">
        <Card>
          <CardHead title="Your rating" />
          <div className="card-body">
            {done ? <div className="alert alert-info">Thank you. Your rating is saved.</div> : null}
            <Field label="Training event">
              <select value={eventId} onChange={(e) => setEventId(e.target.value)}>{db.trainings.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
            </Field>
            {([["relevance", "Relevance to my class"], ["facilitator", "Facilitator"], ["materials", "Materials"], ["venue", "Venue"]] as const).map(([key, label]) => (
              <Field key={key} label={label}>
                <select value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} · {["Very weak", "Weak", "Fair", "Good", "Very good"][n - 1]}</option>)}
                </select>
              </Field>
            ))}
            <Field label="Comment"><textarea rows={3} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} /></Field>
            <button className="btn btn-primary" onClick={submit} disabled={!eventId}>Send rating</button>
            {db.trainings.length === 0 ? <p className="muted">No training events yet, so there is nothing to rate.</p> : null}
          </div>
        </Card>
        <Card>
          <CardHead title="Average scores by event" />
          <div className="card-body">
            {db.trainings.map((t) => {
              const rows = db.surveys.filter((s) => s.kind === "post" && s.answers.event === t.title);
              const avg = (key: string) => rows.length ? (rows.reduce((sum, r) => sum + Number(r.answers[key] ?? 0), 0) / rows.length).toFixed(1) : "—";
              return <p key={t.id} style={{ marginBottom: 10 }}><b>{t.title}</b><br /><span className="muted">{rows.length} ratings · relevance {avg("relevance")} · facilitator {avg("facilitator")} · materials {avg("materials")}</span></p>;
            })}
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------------- PLC ---------------- */

export function PLCPortal() {
  const { db } = useStore();
  return (
    <>
      <PageHead title="PLC Portal" subtitle="Professional learning community sessions for the staff." />
      <div className="grid" style={{ gap: 14 }}>
        {db.plc.map((s) => (
          <Card key={s.id}>
            <div className="card-body">
              <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>{s.title}</h3>
              <div className="muted" style={{ marginBottom: 8 }}>
                {new Date(s.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} · led by {s.facilitator}
              </div>
              <p style={{ margin: 0 }}>{s.notes}</p>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

export function PLCCompletion() {
  const { db } = useStore();
  return (
    <>
      <PageHead title="PLC & NTC Completion" subtitle="How much of the expected training each teacher has completed." />
      <Card>
        <CardHead title="Completion by teacher" action={<span className="muted">{db.plc.length} PLC sessions · {db.trainings.length} CPD events</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Teacher</th><th className="num">CPD attended</th><th className="num">PLC attended</th><th className="num">Completion</th><th>Status</th></tr></thead>
            <tbody>
              {db.teachers.map((t) => {
                const cpd = db.trainingAttendance.filter((x) => x.teacherId === t.id && x.present).length;
                const plc = Math.min(db.plc.length, Math.round((cpd / Math.max(1, db.trainings.length)) * db.plc.length));
                const total = db.plc.length + db.trainings.length;
                const percent = total ? Math.round(((cpd + plc) / total) * 100) : 0;
                return (
                  <tr key={t.id}>
                    <td>{t.name}</td>
                    <td className="num">{cpd}/{db.trainings.length}</td>
                    <td className="num">{plc}/{db.plc.length}</td>
                    <td className="num">{percent}%</td>
                    <td><Badge tone={percent >= 80 ? "green" : percent >= 50 ? "amber" : "red"}>{percent >= 80 ? "Complete" : percent >= 50 ? "In progress" : "Behind"}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="card-body" style={{ paddingTop: 4 }}>
          <p className="muted" style={{ margin: 0 }}>
            PLC sessions have no register of their own. The PLC figure is an estimate from each teacher's CPD attendance.
          </p>
        </div>
      </Card>
    </>
  );
}

export function NTCPortal() {
  const { db } = useStore();
  return (
    <>
      <PageHead title="NTC Portal" subtitle="National Teaching Council licence record." />
      <div className="alert alert-info">
        This page shows sample licence details. The licence numbers and dates are examples, not your real NTC record.
      </div>
      <Card>
        <CardHead title="Licences" action={<span className="muted">Check expiry each term</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Teacher</th><th>Licence number</th><th>Issued</th><th>Expires</th><th>Status</th></tr></thead>
            <tbody>
              {db.teachers.map((t, i) => {
                const expiry = `2027-${String(((i % 9) + 1) + "").padStart(2, "0")}-28`;
                const days = Math.round((new Date(expiry).getTime() - Date.now()) / 86400000);
                return (
                  <tr key={t.id}>
                    <td>{t.name}</td>
                    <td>NTC/{String(100000 + i * 137)}</td>
                    <td>2024</td>
                    <td>{new Date(expiry).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}</td>
                    <td><Badge tone={days > 120 ? "green" : days > 0 ? "amber" : "red"}>{days > 0 ? `${plural(days, "day")} left` : "Expired"}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Aptitude test ---------------- */

const QUIZ = [
  { q: "A pupil scores 65 in a test of 100. Which grade is this on the BECE scale?", options: ["Grade 1", "Grade 3", "Grade 4", "Grade 6"], answer: 2 },
  { q: "The school based assessment is what share of the final mark?", options: ["30%", "40%", "50%", "60%"], answer: 2 },
  { q: "Which action best supports a pupil who reads slowly?", options: ["Give more homework", "Paired reading", "Move them to another class", "Ignore it"], answer: 1 },
  { q: "A child misses two days in a row. What should the class teacher do first?", options: ["Wait a week", "Call the guardian", "Remove the name", "Give a test"], answer: 1 },
  { q: "What does a pass rate of 80% mean?", options: ["80 pupils passed", "80% of pupils scored 50 or more", "The average is 80", "80% attended"], answer: 1 },
  { q: "Which record shows how a teacher taught during a term?", options: ["Scheme of work", "Register", "Fee book", "Time book"], answer: 0 },
  { q: "A class averages 45. What is the best first step?", options: ["Change the timetable", "Look at the weak subjects", "Raise the fee", "Buy new desks"], answer: 1 },
  { q: "What is the main use of a broadsheet?", options: ["To show all subject marks and positions", "To record fees", "To pay staff", "To store photos"], answer: 0 },
];

export function Aptitude() {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const score = QUIZ.reduce((sum, q, i) => sum + (answers[i] === q.answer ? 1 : 0), 0);
  const percent = Math.round((score / QUIZ.length) * 100);

  return (
    <>
      <PageHead title="Teachers Aptitude Test Preparation" subtitle="Eight practice questions on school records and practice." />
      <div className="grid-2 grid">
        <Card>
          <CardHead title="Practice paper" action={submitted ? <Badge tone={percent >= 70 ? "green" : percent >= 50 ? "amber" : "red"}>{score}/{QUIZ.length}</Badge> : undefined} />
          <div className="card-body">
            {QUIZ.map((q, i) => (
              <div key={q.q} style={{ marginBottom: 16 }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>{i + 1}. {q.q}</div>
                <div style={{ display: "grid", gap: 4 }}>
                  {q.options.map((o, k) => (
                    <label key={o} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, color: submitted && k === q.answer ? "var(--green)" : submitted && answers[i] === k ? "var(--red)" : undefined }}>
                      <input type="radio" style={{ width: "auto" }} checked={answers[i] === k} onChange={() => setAnswers({ ...answers, [i]: k })} name={`q${i}`} />
                      {o}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <button className="btn btn-primary" onClick={() => setSubmitted(true)} disabled={Object.keys(answers).length < QUIZ.length}>Mark paper</button>
            {submitted ? <button className="btn" style={{ marginLeft: 10 }} onClick={() => { setAnswers({}); setSubmitted(false); }}>Try again</button> : null}
          </div>
        </Card>
        <Card>
          <CardHead title="Result" />
          <div className="card-body">
            {submitted ? (
              <>
                <div className="stat-value">{percent}%</div>
                <p className="muted">You got {score} of {QUIZ.length} right.</p>
                <p className="muted" style={{ marginBottom: 0 }}>
                  {percent >= 70 ? "Good. Keep reading the scheme of work and the assessment guide." : "Read the sections you missed and try again. The correct answers are marked in green."}
                </p>
              </>
            ) : <p className="muted">Answer every question and press "Mark paper".</p>}
          </div>
        </Card>
      </div>
    </>
  );
}

/* ---------------- Scheme of work ---------------- */

const STRANDS: Record<string, string[]> = {
  eng: ["Reading", "Writing", "Speaking", "Listening"],
  mat: ["Number", "Measurement", "Geometry", "Data"],
  sci: ["Diversity", "Cycles", "Systems", "Energy"],
  soc: ["Our community", "Ghana and beyond", "Citizenship", "Work"],
  ict: ["Basic skills", "Word processing", "Internet safety", "Spreadsheets"],
  rme: ["Values", "Family", "Community", "Religious practices"],
};

export function SchemeLibrary() {
  const { db } = useStore();
  const [subjectId, setSubjectId] = useState(db.subjects[0]?.id ?? "");
  const [term, setTerm] = useState(db.school.term);
  const weeks = useMemo(() => {
    const subject = db.subjects.find((s) => s.id === subjectId);
    const list = STRANDS[subjectId] ?? ["Unit"];
    return Array.from({ length: 12 }, (_, i) => ({
      week: i + 1,
      strand: list[i % list.length],
      indicator: `${subject?.name ?? "Subject"}: indicator ${(i + 1) * 2} for term ${term}`,
      activity: ["Class discussion", "Group work", "Practical task", "Reading and questions", "Short exercise"][i % 5],
    }));
  }, [db.subjects, subjectId, term]);

  return (
    <>
      <PageHead title="Scheme of Work Library" subtitle="A starting plan for the term. Change it to fit the curriculum." />
      <Card>
        <div className="card-body">
          <div className="filter-row">
            <div className="field"><label>Subject</label><select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>{db.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div className="field"><label>Term</label><select value={term} onChange={(e) => setTerm(Number(e.target.value))}>{[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}</select></div>
            <div style={{ marginLeft: "auto", paddingBottom: 4 }} className="actions no-print">
              <button className="btn" onClick={() => void savePagePdf("scheme-sheet", `Scheme-of-work-${safeName(db.subjects.find((s) => s.id === subjectId)?.name ?? subjectId)}-term-${term}.pdf`)}>PDF</button>
              <button className="btn" onClick={printPage}>Print scheme</button>
            </div>
          </div>
          <div id="scheme-sheet">
          <table>
            <thead><tr><th>Week</th><th>Strand</th><th>Indicator</th><th>Activity</th></tr></thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.week}><td>{w.week}</td><td>{w.strand}</td><td>{w.indicator}</td><td>{w.activity}</td></tr>
              ))}
            </tbody>
          </table>
          <DeveloperFooter embedded />
          </div>
        </div>
      </Card>
    </>
  );
}

/* ---------------- Ghana CT explorer ---------------- */

export function CTExplorer() {
  const [query, setQuery] = useState("");
  const rows = REGIONS.filter((r) => r.name.toLowerCase().includes(query.toLowerCase()));
  const totalDistricts = REGIONS.reduce((sum, r) => sum + r.districts, 0);
  const totalSchools = REGIONS.reduce((sum, r) => sum + r.schools, 0);

  return (
    <>
      <PageHead title="Ghana CT Explorer" subtitle="Regions, districts and public basic schools. Sample figures for training." />
      <div className="grid-stats grid" style={{ marginBottom: 16 }}>
        <Stat label="Regions" value={REGIONS.length} />
        <Stat label="Districts" value={totalDistricts} />
        <Stat label="Schools" value={totalSchools.toLocaleString()} />
        <Stat label="Average schools per district" value={Math.round(totalSchools / totalDistricts)} />
      </div>
      <Card>
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field search"><label>Search region</label><SearchIcon /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Region name" /></div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Region</th><th className="num">Districts</th><th className="num">Schools</th><th className="num">Schools per district</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}><td>{r.name}</td><td className="num">{r.districts}</td><td className="num">{r.schools.toLocaleString()}</td><td className="num">{Math.round(r.schools / r.districts)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
