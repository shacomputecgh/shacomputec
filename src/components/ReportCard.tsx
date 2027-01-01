import { useLayoutEffect, useRef, useState } from "react";
import { WASSCE_BANDS, grade, gesBand, wasceGrade } from "../lib/types";
import { useStore } from "../lib/StoreContext";
import type { DB, Student, Subject } from "../lib/types";
import DeveloperFooter from "./DeveloperFooter";
import Watermark from "./Watermark";
import {
  assessmentFor,
  autoHeadteacherRemark,
  autoTeacherRemark,
  termDatesFor,
  totalSchoolDays,
} from "../lib/conduct";
import { getShsSbaConfig } from "../lib/shsSba";
import {
  attendanceRate,
  SHS_CORE_SUBJECTS,
  classAverage,
  displayClass,
  rankedClass,
  sbaParts,
  subjectDisplayMark,
  studentsInClass,
  subjectsForClass,
  wasceAggregateOf,
} from "../lib/store";

const GES_ROWS = [
  { name: "Advanced", range: "80–100", tone: "adv" },
  { name: "Proficient", range: "60–79", tone: "prof" },
  { name: "Basic", range: "50–59", tone: "basic" },
  { name: "Below Basic", range: "0–49", tone: "below" },
];

const GRADE_ROWS = [
  { g: 1, label: "Excellent", range: "80–100" },
  { g: 2, label: "Very Good", range: "70–79" },
  { g: 3, label: "Good", range: "65–69" },
  { g: 4, label: "Credit", range: "60–64" },
  { g: 5, label: "Credit", range: "55–59" },
  { g: 6, label: "Credit", range: "50–54" },
  { g: 7, label: "Pass", range: "45–49" },
  { g: 8, label: "Pass", range: "40–44" },
  { g: 9, label: "Fail", range: "0–39" },
];

function num(n: number): string {
  return n ? n.toFixed(2) : "—";
}

export default function ReportCard({
  db,
  student,
  term,
  id = "report-sheet",
}: {
  db: DB;
  student: Student;
  term: number;
  /** Page element id. Pass an empty string when several cards share one page. */
  id?: string;
}) {
  const schoolClass = db.classes.find((c) => c.id === student.classId);
  // A KG class has classwork and exam, each out of 50. It sits no SBA paper.
  const isKg = schoolClass?.level === "KG";
  const isShs = schoolClass?.level === "SHS";
  // SHS report sheets always name the programme. Older classes may not have it
  // saved yet, so read it from the class name, stream or elective subjects.
  const programme = (() => {
    if (!isShs || !schoolClass) return "";
    const saved = schoolClass.programme?.trim();
    if (saved) return saved;
    const text = schoolClass.name.toLowerCase();
    const ids = schoolClass.electives ?? [];
    if (/science/.test(text)) return "Science";
    if (/business|commerce|account/.test(text)) return "Business";
    if (/art/.test(text)) return "General Arts";
    if (/technical|vocational|tvet/.test(text)) return "Technical & Vocational";
    if (/home/.test(text)) return "Home Economics";
    if (ids.some((id) => ["phy", "chem", "bio", "emat"].includes(id))) return "Science";
    if (ids.some((id) => ["acc", "bus", "econ"].includes(id))) return "Business";
    if (ids.some((id) => ["hist", "liteng", "gov", "geog", "crs"].includes(id))) return "General Arts";
    if (/^shs\s*\d/i.test(schoolClass.name.trim())) {
      const letter = schoolClass.stream || schoolClass.name.trim().match(/[A-D]$/)?.[0];
      if (letter === "A") return "Science";
      if (letter === "B") return "Business";
      if (letter === "C") return "General Arts";
    }
    return "";
  })();
  // SHS report sheets use the WAEC WASSCE letters (A1 to F9).
  const gradeOf = (total: number): { grade: number; label: string; remark: string } => {
    if (isShs) return wasceGrade(total);
    const g = grade(total);
    return { ...g, label: String(g.grade) };
  };
  const subjectTitle = (subject: Subject) => {
    if (!isShs) return subject.name;
    if (subject.id === "mat") return "Core Mathematics";
    if (subject.id === "sci") return "Integrated Science";
    return subject.name;
  };
  const ranked = rankedClass(db, student.classId, term);
  const position = ranked.find((r) => r.student.id === student.id);
  const classSize = ranked.length;
  const attendance = attendanceRate(db, [student.id]);
  const classTeacher = db.teachers.find((t) => t.id === schoolClass?.teacherId);
  const school = db.school;
  const roll = studentsInClass(db, student.classId).length;
  const shsConfig = isShs ? getShsSbaConfig(db, school.academicYear) : null;
  const shsRounding = shsConfig?.rounding ?? 2;
  const shsScore = (value: number | null | undefined) =>
    value === null || value === undefined ? "—" : value.toFixed(shsRounding);

  // All the class subjects appear. The Ghanaian language and the optional
  // language (French or Arabic) show only when they have marks, so the sheet
  // holds the languages the class studies and not all eleven.
  const curriculum = subjectsForClass(db, student.classId);
  const hasResult = (parts: ReturnType<typeof sbaParts>) =>
    isShs ? parts.shsStatus !== undefined : parts.total > 0;
  const chosen = curriculum.filter((subject) => {
    const parts = sbaParts(db, student.id, subject.id, term);
    if (subject.id.startsWith("gh-") || ["fre", "arabic"].includes(subject.id)) return hasResult(parts);
    // An SHS student shows the core subjects and only the electives with marks.
    if (isShs && !SHS_CORE_SUBJECTS.includes(subject.id)) return hasResult(parts);
    return true;
  });
  const subjects = chosen.map((subject) => {
    const parts = sbaParts(db, student.id, subject.id, term);
    return { subject, parts, g: gradeOf(parts.total) };
  });

  const recorded = subjects.filter((s) => (isShs ? s.parts.shsStatus === "complete" : s.parts.total > 0));
  const totalScore = recorded.reduce((sum, s) => sum + s.parts.total, 0);
  const average = recorded.length ? totalScore / recorded.length : 0;
  // Aggregate: the sum of the six best grades (3 core + 3 electives in SHS). Lower is better.
  const bestSix = [...recorded].sort((a, b) => a.g.grade - b.g.grade).slice(0, 6);
  const shsAggregate = wasceAggregateOf(recorded.map((s) => ({ subjectId: s.subject.id, grade: s.g.grade })));
  const aggregate = isShs ? shsAggregate ?? 0 : bestSix.reduce((sum, s) => sum + s.g.grade, 0);
  const performance = average >= 80 ? "Advanced" : average >= 60 ? "Proficient" : average >= 50 ? "Basic" : average > 0 ? "Below Basic" : "—";

  // Position in each subject, inside this class.
  const subjectPosition = (subjectId: string, total: number) => {
    const peers = studentsInClass(db, student.classId)
      .map((p) => sbaParts(db, p.id, subjectId, term).total)
      .filter((t) => t > 0)
      .sort((a, b) => b - a);
    const at = peers.findIndex((t) => Math.abs(t - total) < 0.05);
    return at >= 0 ? at + 1 : "—";
  };

  const assessment = assessmentFor(db, student.id, term);
  const termDates = termDatesFor(db, term);
  const remark = assessment?.teacherRemarks?.trim() || autoTeacherRemark(average);

  const conductRecords = db.conduct.filter((c) => c.studentId === student.id);
  const conduct =
    assessment?.conduct?.trim() ||
    (conductRecords.some((c) => c.kind === "positive")
      ? "Self-discipline"
      : conductRecords.some((c) => c.kind === "concern")
      ? "Needs guidance"
      : "Not recorded");
  const clubs = db.clubMembers
    .filter((m) => m.studentId === student.id)
    .map((m) => db.clubs.find((c) => c.id === m.clubId)?.name)
    .filter(Boolean);
  const interest = assessment?.interest?.trim() || (clubs.length ? clubs.join(", ") : "Not recorded");
  const promotion = assessment?.promotion?.trim() || (average >= 50 ? "Promoted" : "Pending");

  const markedDays = db.attendance.filter((a) => a.studentId === student.id);
  const registerPresent = markedDays.filter((a) => a.status !== "absent").length;
  const presentDays = typeof assessment?.daysPresent === "number" ? assessment.daysPresent : registerPresent;
  const totalDays = termDates ? totalSchoolDays(db, term) : markedDays.length;
  const rate = totalDays > 0 ? (presentDays / totalDays) * 100 : attendance;
  const headRemark =
    assessment?.headteacherRemarks?.trim() || autoHeadteacherRemark(average, presentDays, totalDays);
  const headTeacherUser = db.users.find((u) => u.role === "head");
  const headTeacher = headTeacherUser?.name;
  const { update, user } = useStore();
  const [signMsg, setSignMsg] = useState("");
  const innerRef = useRef<HTMLDivElement>(null);

  // Fit the sheet to one A4 front page. The type grows or shrinks as one unit,
  // so a full sheet stays readable and a short sheet does not leave a big gap.
  useLayoutEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const BASE = 10; // px: base type size of the sheet
    const MIN = 7.8; // px: smallest base size, so the print stays readable
    const MAX = 12.8; // px: largest base size
    const padTop = parseFloat(getComputedStyle(inner).paddingTop) || 0;
    const padBottom = parseFloat(getComputedStyle(inner).paddingBottom) || 0;
    // A4 height (297 mm) less the 2px sheet border, less the inner padding.
    const avail = (297 * 96) / 25.4 - 2 - padTop - padBottom - 4;
    const fit = () => {
      let size = BASE;
      for (let pass = 0; pass < 4; pass++) {
        inner.style.fontSize = `${size}px`;
        const keep = inner.style.minHeight;
        inner.style.minHeight = "0px";
        const natural = inner.getBoundingClientRect().height - padTop - padBottom;
        inner.style.minHeight = keep;
        if (natural <= 0 || avail <= 0) return;
        const next = Math.min(MAX, Math.max(MIN, (size * avail) / natural));
        if (Math.abs(next - size) < 0.02) break;
        size = next;
      }
      inner.style.fontSize = `${size}px`;
    };
    fit();
    // Run again when a crest, photo or signature image finishes loading.
    inner.querySelectorAll("img").forEach((img) => {
      if (!img.complete) img.addEventListener("load", fit, { once: true });
    });
  }, [db, student, term, user]);
  const canSign = user?.role === "admin" || user?.role === "head" || user?.role === "developer";
  const isClassTeacher = Boolean(user?.teacherId && classTeacher && user.teacherId === classTeacher.id);

  // Read a signature image and save it on the teacher or headteacher record. Click only.
  function loadSignature(file: File | null, who: "class" | "head") {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setSignMsg("Use a PNG, JPG or WebP image for the signature.");
      return;
    }
    if (file.size > 500 * 1024) {
      setSignMsg("The signature image must be smaller than 500 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      update((currentDb) => {
        if (who === "class" && classTeacher) {
          return {
            ...currentDb,
            teachers: currentDb.teachers.map((t) =>
              t.id === classTeacher.id ? { ...t, signature: dataUrl } : t
            ),
          };
        }
        if (who === "head" && headTeacherUser) {
          return {
            ...currentDb,
            users: currentDb.users.map((u) =>
              u.id === headTeacherUser.id ? { ...u, signature: dataUrl } : u
            ),
            teachers: headTeacherUser.teacherId
              ? currentDb.teachers.map((t) =>
                  t.id === headTeacherUser.teacherId ? { ...t, signature: dataUrl } : t
                )
              : currentDb.teachers,
          };
        }
        return currentDb;
      });
      setSignMsg(who === "class" ? "Class teacher signature saved." : "Headteacher signature saved.");
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="report sheet" id={id || undefined}>
      <Watermark source={school} className="sheet-watermark" />

      <div className="sheet-inner" ref={innerRef}>
        <div className="sheet-top">
          <div className="sheet-crest">
            {school.logo ? (
              <img src={school.logo} alt={`${school.name} crest`} />
            ) : (
              <div className="sheet-photo-empty">
                <b>{school.name.split(" ").filter(Boolean).map((p) => p[0]).slice(0, 2).join("")}</b>
                <small>Crest</small>
              </div>
            )}
          </div>
          <div className="sheet-head">
            <h1>Student Performance Report</h1>
            <h2>{school.name}</h2>
            {isShs ? (
              <div className="sheet-place"><span>Programme: <b>{programme || "Not set"}</b></span></div>
            ) : null}
            <div className="sheet-place">
              <span>District: <b>{school.district || "—"}</b></span>
              <span>Region: <b>{school.region || "—"}</b></span>
            </div>
            <div className="sheet-termline">
              <span>Term: <b>Term {term}</b></span>
              <span>Year: <b>{school.academicYear}</b></span>
              <span>Roll: <b>{roll}</b></span>
            </div>
          </div>
          <div className="sheet-photo">
            {student.photo ? (
              <img src={student.photo} alt={student.name} />
            ) : (
              <div className="sheet-photo-empty">
                <b>{student.name.split(" ").filter(Boolean).map((p) => p[0]).slice(0, 2).join("")}</b>
                <small>Passport</small>
              </div>
            )}
          </div>
        </div>

        <div className="sheet-band">
          <span>VACATION DATE <b>{termDates?.vacationDate || school.vacationDate || "—"}</b></span>
          <span>NEXT TERM BEGINS <b>{termDates?.nextTermDate || school.nextTermDate || "—"}</b></span>
        </div>

        <div className={`sheet-band sheet-three${isShs ? " sheet-four" : ""}`}>
          <span>STUDENT NAME <b>{student.name}</b></span>
          <span>CLASS <b>{schoolClass ? displayClass(db, schoolClass) : "—"}</b></span>
          {isShs ? <span>PROGRAMME <b>{programme || "Not set"}</b></span> : null}
          <span>POSITION <b>{position && average > 0 ? `${position.position} of ${classSize}` : "—"}</b></span>
        </div>

        <div className="sheet-band">
          <span>TOTAL SCORE <b>{totalScore ? totalScore.toFixed(2) : "—"}</b></span>
          <span className="right">AVERAGE SCORE <b>{average ? `${average.toFixed(2)}%` : "—"}</b></span>
        </div>

        <h3 className="sheet-section">Subject Performance</h3>
        <table className="sheet-table">
          <thead>
            <tr>
              <th>Subject</th>
              <th className="num">{isKg ? "Classwork (50%)" : isShs ? `IAS (/${shsConfig?.iasMax ?? 30})` : "SBA (50%)"}</th>
              <th className="num">{isKg ? "Exam (50%)" : isShs ? `Exam contrib. (/${shsConfig?.examWeight ?? 70})` : "Exam (50%)"}</th>
              <th className="num">Total (100)</th>
              <th className="num">Grade</th>
              <th className="num">Position</th>
              <th>Remark</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map(({ subject, parts, g }) => {
              const complete = isShs ? parts.shsStatus === "complete" : parts.total > 0;
              const iasCell = isShs
                ? shsScore(parts.shsIas)
                : parts.source === "kg"
                ? num(parts.classwork)
                : parts.source === "sba"
                ? num(parts.sba50)
                : "—";
              const examCell = isShs
                ? shsScore(parts.shsExamContribution)
                : parts.source === "kg"
                ? num(parts.exam50)
                : parts.source === "sba"
                ? num(parts.exam50)
                : "—";
              const totalCell = isShs
                ? shsScore(subjectDisplayMark(parts))
                : num(parts.total);
              const remark = isShs
                ? parts.shsStatus === "absent"
                  ? "Absent"
                  : parts.shsStatus === "missing"
                  ? "Missing"
                  : parts.shsStatus === "incomplete"
                  ? "Marks incomplete"
                  : complete
                  ? `${gesBand(parts.total)} (${g.remark})`
                  : "No score"
                : complete
                ? `${gesBand(parts.total)} (${g.remark})`
                : "No score";
              return (
                <tr key={subject.id}>
                  <td>{subjectTitle(subject)}</td>
                  <td className="num">{iasCell}</td>
                  <td className="num">{examCell}</td>
                  <td className="num">{totalCell}</td>
                  <td className="num">
                    <span className={`grade-cell g${g.grade}`}>{complete ? g.label : "—"}</span>
                  </td>
                  <td className="num">{complete ? subjectPosition(subject.id, parts.total) : "—"}</td>
                  <td>{remark}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="sheet-legends">
          <div className="legend-box">
            <h4>GES Point 4 Descriptive Remarks</h4>
            <div className="ges-grid">
              {GES_ROWS.map((r) => (
                <div key={r.name} className={`ges-cell ${r.tone}`}>
                  <b>{r.name}</b>
                  <span>{r.range}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="legend-box">
            <h4>{isShs ? "WASSCE Grading Scale" : "System Grading Scale"}</h4>
            <div className="scale-grid">
              {isShs
                ? WASSCE_BANDS.map((r) => (
                    <div key={r.grade} className={`scale-cell s${r.grade}`}>
                      <b>{r.label} – {r.remark}</b>
                      <span>{r.range}</span>
                    </div>
                  ))
                : GRADE_ROWS.map((r) => (
                    <div key={r.g} className={`scale-cell s${r.g}`}>
                      <b>{r.g} – {r.label}</b>
                      <span>{r.range}</span>
                    </div>
                  ))}
            </div>
          </div>
        </div>

        <p className="sheet-note">
          {isShs
            ? "* WASSCE aggregate is the best three core grades plus the best three elective grades; a lower aggregate is better. Class average is the mean of all subject totals in this class."
            : "* Aggregate is the sum of the six best grades; a lower aggregate is better. Class average is the mean of all subject totals in this class."}
        </p>
        {isShs ? (
          <p className="sheet-note">
            SHS SBA: IAS = (raw CAT total ÷ configured CAT maximum) × {shsConfig?.iasMax ?? 30}; examination contribution =
            (exam raw score ÷ exam maximum) × {shsConfig?.examWeight ?? 70}. Policy version {shsConfig?.version ?? 1}.
            Termly SBA/IAS is separate from WASSCE grading.
          </p>
        ) : subjects.some((s) => s.parts.source === "single") && !isKg ? (
          <p className="sheet-note">
            Subjects marked “—” in the SBA and Exam columns show one term mark only. Enter the five
            SBA parts in SBA Scores Entry to show the split.
          </p>
        ) : null}

        <div className="sheet-summary">
          <div><span>CLASS AVERAGE</span><b>{classAverage(db, student.classId, term).toFixed(2)}%</b></div>
          <div><span>PERFORMANCE</span><b>{performance}</b></div>
          <div><span>{isShs ? "AGGREGATE (3C+3E)" : "AGGREGATE (6 BEST)"}</span><b>{aggregate || "—"}</b></div>
          <div><span>PROMOTION</span><b>{promotion}</b></div>
        </div>

        <div className="sheet-two">
          <div className="sheet-box">
            <span>CONDUCT</span>
            <b>{conduct}</b>
            {assessment?.conductComment?.trim() ? (
              <small className="sheet-sub">{assessment.conductComment.trim()}</small>
            ) : null}
          </div>
          <div className="sheet-box"><span>INTEREST</span><b>{interest}</b></div>
        </div>

        {assessment?.remark?.trim() ? (
          <div className="sheet-box"><span>REMARK</span><b>{assessment.remark.trim()}</b></div>
        ) : null}

        <div className="sheet-box">
          <span>ATTENDANCE</span>
          <div className="sheet-attendance">
            <span>DAYS PRESENT <b>{presentDays}</b></span>
            <span>TOTAL DAYS <b>{totalDays}</b></span>
            <span>RATE <b>{rate.toFixed(1)}%</b></span>
          </div>
        </div>

        <div className="sheet-box">
          <span>TEACHER'S REMARKS</span>
          <b>{remark}</b>
          {classTeacher ? <small className="sheet-sub">Class teacher: {classTeacher.name}</small> : null}
        </div>

        <div className="sheet-box">
          <span>HEADTEACHER'S REMARKS</span>
          <b>{headRemark}</b>
          {headTeacher ? <small className="sheet-sub">Headteacher: {headTeacher}</small> : null}
        </div>

        {signMsg ? <p className="sign-msg no-print">{signMsg}</p> : null}
        <div className="sheet-signs">
          <div>
            {classTeacher?.signature ? <img src={classTeacher.signature} alt="Class teacher signature" /> : <span className="sign-line" />}
            <div className="sign-foot">
              <small>Class Teacher's Signature</small>
              {classTeacher && (canSign || isClassTeacher) ? (
                <label className="sign-upload no-print" title="Click to upload the class teacher signature image.">
                  {classTeacher.signature ? "Change" : "Upload"} signature
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      loadSignature(e.target.files?.[0] ?? null, "class");
                      e.target.value = "";
                    }}
                  />
                </label>
              ) : null}
            </div>
          </div>
          <div>
            {headTeacherUser?.signature ? <img src={headTeacherUser.signature} alt="Headteacher signature" /> : <span className="sign-line" />}
            <div className="sign-foot">
              <small>Headteacher's Signature / Stamp</small>
              {headTeacherUser && canSign ? (
                <label className="sign-upload no-print" title="Click to upload the headteacher signature image.">
                  {headTeacherUser.signature ? "Change" : "Upload"} signature
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      loadSignature(e.target.files?.[0] ?? null, "head");
                      e.target.value = "";
                    }}
                  />
                </label>
              ) : null}
            </div>
          </div>
        </div>

        <DeveloperFooter embedded always />
      </div>
    </div>
  );
}
