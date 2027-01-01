import { useEffect, useMemo, useState } from "react";
import { useStore } from "../lib/StoreContext";
import {
  SHS_CORE_SUBJECTS,
  downloadCSV,
  studentsInClass,
  subjectsForClass,
  teacherClasses,
  teacherSubjectsForClass,
} from "../lib/store";
import { Badge, Card, CardHead, Empty, Field, Modal, PageHead } from "../components/ui";
import { printPage, saveFitPdf } from "../lib/pdf";
import DeveloperFooter from "../components/DeveloperFooter";
import { SHS_PROGRAMMES } from "../lib/types";
import type {
  SHSSBAConfig,
  SHSSBAScore,
  SHSSBASheet,
  SHSSBASheetStatus,
  SHSSBAStudentStatus,
} from "../lib/types";
import {
  calcShsSbaRow,
  fmtSba,
  fmtShort,
  getShsSbaConfig,
  newSbaId,
  parseRubricText,
  rubricToText,
  sbaMarkError,
  shsSbaCatMaxTotal,
  shsSbaTermName,
  shsSbaYears,
  statusLabel,
  studentStatusLabel,
  validateShsSbaConfig,
} from "../lib/shsSba";

interface RowDraft {
  status: SHSSBAStudentStatus;
  cats: Record<string, string>;
  exam: string;
  feedback: string;
}

const BANDS = ["SHS 1", "SHS 2", "SHS 3"];

/** Marks from 0 to the maximum, as text for a dropdown. Half marks are used when the maximum is not whole. */
function markChoices(max: number, current?: string): string[] {
  const top = Math.max(0, Number(max) || 0);
  const step = Number.isInteger(top) ? 1 : 0.5;
  const list: string[] = [];
  for (let i = 0; i * step <= top + 1e-9; i += 1) list.push(String(Number((i * step).toFixed(2))));
  if (current && current !== "" && !list.includes(current)) list.push(current);
  return list;
}

function classBand(name: string): string {
  return [...BANDS].reverse().find((band) => name.startsWith(band)) ?? "SHS 1";
}

function safeFile(text: string): string {
  return text.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "");
}

function blankRow(config: SHSSBAConfig): RowDraft {
  return {
    status: "present",
    cats: Object.fromEntries(config.cats.map((c) => [c.id, ""])),
    exam: "",
    feedback: "",
  };
}

function roundDisplay(value: number | null | undefined, rounding: number): number | "" {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  return Number(value.toFixed(rounding));
}

function scoreSummary(config: SHSSBAConfig, score?: SHSSBAScore | null): string {
  if (!score) return "no record";
  const calc = calcShsSbaRow(config, score);
  const cats = config.cats.map((c) => `${c.name}=${score.cats?.[c.id] ?? "blank"}`).join(", ");
  return `status=${score.status}; ${cats}; exam=${score.exam ?? "blank"}; IAS=${fmtSba(calc.ias, config.rounding)}; final=${fmtSba(calc.finalScore, config.rounding)}`;
}

function sameScore(a: SHSSBAScore | undefined, b: SHSSBAScore | undefined): boolean {
  const pick = (s?: SHSSBAScore) =>
    s
      ? JSON.stringify({
          status: s.status,
          cats: s.cats,
          exam: s.exam,
          feedback: s.feedback ?? "",
        })
      : "";
  return pick(a) === pick(b);
}

/** Interactive example calculator. It does not save a student record. */
function SbaCalculator({ config }: { config: SHSSBAConfig }) {
  const [cats, setCats] = useState<Record<string, string>>({});
  const [exam, setExam] = useState("");
  const [error, setError] = useState("");

  function setCat(id: string, value: string, max: number, label: string) {
    if (value === "") {
      setCats((old) => ({ ...old, [id]: "" }));
      setError("");
      return;
    }
    const n = Number(value);
    const err = sbaMarkError(n, max, label);
    if (err) {
      setError(err);
      return;
    }
    setError("");
    setCats((old) => ({ ...old, [id]: String(n) }));
  }

  function setExamValue(value: string) {
    if (value === "") {
      setExam("");
      setError("");
      return;
    }
    const n = Number(value);
    const err = sbaMarkError(n, config.examMax, "Examination score");
    if (err) {
      setError(err);
      return;
    }
    setError("");
    setExam(String(n));
  }

  const pseudo: SHSSBAScore = {
    id: "",
    academicYear: "",
    term: 0,
    classId: "",
    subjectId: "",
    studentId: "",
    status: "present",
    cats: Object.fromEntries(
      config.cats.map((c) => [c.id, cats[c.id] === "" || cats[c.id] === undefined ? null : Number(cats[c.id])])
    ),
    exam: exam === "" ? null : Number(exam),
    updatedAt: "",
    updatedBy: "",
  };
  const calc = calcShsSbaRow(config, pseudo);

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-body">
        <h4 style={{ margin: "0 0 4px" }}>Interactive calculation example</h4>
        <p className="muted" style={{ margin: "0 0 10px", fontSize: 12.5 }}>
          This example is not a saved student record. Enter raw marks to see the calculation.
        </p>
        <div className="filter-row">
          {config.cats.map((cat) => (
            <div className="field" key={cat.id}>
              <label>
                {cat.name} (/{cat.maxScore})
              </label>
              <input
                type="number"
                min={0}
                max={cat.maxScore}
                step="0.01"
                value={cats[cat.id] ?? ""}
                placeholder={`0–${cat.maxScore}`}
                onChange={(e) => setCat(cat.id, e.target.value, cat.maxScore, cat.name)}
              />
            </div>
          ))}
          <div className="field">
            <label>Examination (/{config.examMax})</label>
            <input
              type="number"
              min={0}
              max={config.examMax}
              step="0.01"
              value={exam}
              placeholder={`0–${config.examMax}`}
              onChange={(e) => setExamValue(e.target.value)}
            />
          </div>
        </div>
        {error ? <div className="alert alert-error">{error}</div> : null}
        <div className="sheet-summary" style={{ marginTop: 10 }}>
          <div>
            <span>Raw CAT total</span>
            <b>{fmtSba(calc.rawCatTotal, config.rounding)}/{config.combinedMax}</b>
          </div>
          <div>
            <span>IAS contribution</span>
            <b>{fmtSba(calc.ias, config.rounding)}/{config.iasMax}</b>
          </div>
          <div>
            <span>Exam contribution</span>
            <b>{fmtSba(calc.examContribution, config.rounding)}/{config.examWeight}</b>
          </div>
          <div>
            <span>Final score</span>
            <b>{calc.finalScore === null ? "—" : `${fmtSba(calc.finalScore, config.rounding)}%`}</b>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SHSSBA() {
  const { db, user, update } = useStore();
  const userName = user?.name ?? "User";
  const role = user?.role ?? "teacher";
  const canManage = role === "admin" || role === "head" || role === "developer";

  const allClasses = useMemo(
    () => teacherClasses(db, user!).filter((c) => c.level === "SHS"),
    [db, user]
  );
  const [year, setYear] = useState(db.school.academicYear);
  const [term, setTerm] = useState(db.school.term);
  const years = useMemo(() => shsSbaYears(db), [db]);

  const firstClass = allClasses[0];
  const [level, setLevel] = useState(firstClass ? classBand(firstClass.name) : "SHS 1");
  const [programme, setProgramme] = useState(firstClass ? firstClass.programme || "Not set" : "Not set");
  const [classId, setClassId] = useState(firstClass?.id ?? "");
  const [subjectId, setSubjectId] = useState("");

  const levelClasses = allClasses.filter((c) => classBand(c.name) === level);
  // List every SHS programme in the dropdown, plus any other programme a class uses.
  const programmes = [...new Set([...SHS_PROGRAMMES, ...levelClasses.map((c) => c.programme || "Not set")])];
  const activeProgramme = programmes.includes(programme) ? programme : programmes[0] ?? "Not set";
  const programmeClasses = levelClasses.filter((c) => (c.programme || "Not set") === activeProgramme);
  const activeClassId = programmeClasses.some((c) => c.id === classId) ? classId : programmeClasses[0]?.id ?? "";
  const activeClass = db.classes.find((c) => c.id === activeClassId);
  const subjects = useMemo(
    () => (activeClassId ? teacherSubjectsForClass(db, user!, activeClassId) : []),
    [db, user, activeClassId]
  );
  const activeSubjectId = subjects.some((s) => s.id === subjectId) ? subjectId : subjects[0]?.id ?? "";
  const activeSubject = subjects.find((s) => s.id === activeSubjectId);
  const pupils = useMemo(
    () =>
      activeClassId
        ? studentsInClass(db, activeClassId)
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [db, activeClassId]
  );

  const config = useMemo(() => getShsSbaConfig(db, year), [db, year]);
  const sheet = (db.shsSbaSheets ?? []).find(
    (s) =>
      s.academicYear === year &&
      s.term === term &&
      s.classId === activeClassId &&
      s.subjectId === activeSubjectId
  );
  const sheetStatus: SHSSBASheetStatus = sheet?.status ?? "draft";
  const editable = sheetStatus === "draft" || sheetStatus === "reopened";
  const savedScores = useMemo(
    () =>
      (db.shsSbaScores ?? []).filter(
        (s) =>
          s.academicYear === year &&
          s.term === term &&
          s.classId === activeClassId &&
          s.subjectId === activeSubjectId
      ),
    [db, year, term, activeClassId, activeSubjectId]
  );
  const assignedTeacherId =
    db.assignments.find((a) => a.classId === activeClassId && a.subjectId === activeSubjectId)?.teacherId ??
    activeClass?.teacherId;
  const teacherName = db.teachers.find((t) => t.id === assignedTeacherId)?.name ?? "Not assigned";
  const studentKey = pupils.map((p) => p.id).join(",");

  const [rows, setRows] = useState<Record<string, RowDraft>>({});
  const [message, setMessage] = useState("");
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [configOpen, setConfigOpen] = useState(false);
  const [draftConfig, setDraftConfig] = useState<SHSSBAConfig | null>(null);
  const [rubricText, setRubricText] = useState<Record<string, string>>({});
  const [reportStudentId, setReportStudentId] = useState("");

  useEffect(() => {
    const next: Record<string, RowDraft> = {};
    for (const p of pupils) {
      const record = savedScores.find((s) => s.studentId === p.id);
      if (record) {
        next[p.id] = {
          status: record.status,
          cats: Object.fromEntries(
            config.cats.map((c) => [
              c.id,
              record.cats?.[c.id] === null || record.cats?.[c.id] === undefined ? "" : String(record.cats[c.id]),
            ])
          ),
          exam: record.exam === null || record.exam === undefined ? "" : String(record.exam),
          feedback: record.feedback ?? "",
        };
      } else {
        next[p.id] = blankRow(config);
      }
    }
    setRows(next);
    setMessage("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, term, activeClassId, activeSubjectId, config.version, studentKey]);

  function chooseLevel(value: string) {
    setLevel(value);
    const list = allClasses.filter((c) => classBand(c.name) === value);
    const prog = list[0]?.programme || "Not set";
    setProgramme(prog);
    setClassId(list.find((c) => (c.programme || "Not set") === prog)?.id ?? "");
    setSubjectId("");
  }

  function chooseProgramme(value: string) {
    setProgramme(value);
    const list = levelClasses.filter((c) => (c.programme || "Not set") === value);
    setClassId(list[0]?.id ?? "");
    setSubjectId("");
  }

  function chooseClass(value: string) {
    setClassId(value);
    setSubjectId("");
  }

  function rowFor(studentId: string): RowDraft {
    return rows[studentId] ?? blankRow(config);
  }

  function draftScore(studentId: string, row: RowDraft): SHSSBAScore | null {
    const cats: Record<string, number | null> = {};
    for (const cat of config.cats) {
      const raw = row.cats?.[cat.id];
      cats[cat.id] = raw === "" || raw === undefined ? null : Number(raw);
    }
    const exam = row.exam === "" ? null : Number(row.exam);
    const hasData =
      row.status !== "present" ||
      Object.values(cats).some((v) => v !== null) ||
      exam !== null ||
      row.feedback.trim() !== "";
    if (!hasData) return null;
    return {
      id: savedScores.find((s) => s.studentId === studentId)?.id ?? "",
      academicYear: year,
      term,
      classId: activeClassId,
      subjectId: activeSubjectId,
      studentId,
      status: row.status,
      cats,
      exam,
      feedback: row.feedback.trim() || undefined,
      updatedAt: "",
      updatedBy: userName,
    };
  }

  function setCatMark(studentId: string, catId: string, value: string, max: number, label: string) {
    if (!editable) return;
    let clean = value.trim();
    if (clean !== "") {
      const n = Number(clean);
      const err = sbaMarkError(n, max, label);
      if (err) {
        setMessage(`CHECK_MARK: ${err}`);
        return;
      }
      clean = String(n);
    }
    setMessage("");
    setRows((old) => {
      const row = old[studentId] ?? blankRow(config);
      return { ...old, [studentId]: { ...row, cats: { ...row.cats, [catId]: clean } } };
    });
  }

  function setExamMark(studentId: string, value: string) {
    if (!editable) return;
    let clean = value.trim();
    if (clean !== "") {
      const n = Number(clean);
      const err = sbaMarkError(n, config.examMax, "Examination score");
      if (err) {
        setMessage(`CHECK_MARK: ${err}`);
        return;
      }
      clean = String(n);
    }
    setMessage("");
    setRows((old) => {
      const row = old[studentId] ?? blankRow(config);
      return { ...old, [studentId]: { ...row, exam: clean } };
    });
  }

  function setStudentStatus(studentId: string, status: SHSSBAStudentStatus) {
    if (!editable) return;
    setMessage("");
    setRows((old) => {
      const row = old[studentId] ?? blankRow(config);
      if (status === "present") return { ...old, [studentId]: { ...row, status } };
      // Absent and missing marks stay blank. They are never changed to zero.
      return {
        ...old,
        [studentId]: {
          ...row,
          status,
          cats: Object.fromEntries(config.cats.map((c) => [c.id, ""])),
          exam: "",
        },
      };
    });
  }

  function setFeedback(studentId: string, value: string) {
    if (!editable) return;
    setRows((old) => {
      const row = old[studentId] ?? blankRow(config);
      return { ...old, [studentId]: { ...row, feedback: value } };
    });
  }

  function validateRows(strict: boolean): string | null {
    for (const p of pupils) {
      const row = rowFor(p.id);
      if (row.status !== "present") continue;
      for (const cat of config.cats) {
        const raw = row.cats?.[cat.id] ?? "";
        if (raw === "") {
          if (strict) {
            return `${p.name} is missing a ${cat.name} mark. Enter all CAT and examination marks, or set the status to Absent or Missing.`;
          }
          continue;
        }
        const err = sbaMarkError(Number(raw), cat.maxScore, `${cat.name} for ${p.name}`);
        if (err) return err;
      }
      const examRaw = row.exam ?? "";
      if (examRaw === "") {
        if (strict) {
          return `${p.name} is missing the examination mark. Enter it, or set the status to Absent or Missing.`;
        }
      } else {
        const err = sbaMarkError(Number(examRaw), config.examMax, `Examination score for ${p.name}`);
        if (err) return err;
      }
    }
    return null;
  }

  function buildFreshScores(): SHSSBAScore[] {
    const stamp = new Date().toISOString();
    const fresh: SHSSBAScore[] = [];
    for (const p of pupils) {
      const row = rowFor(p.id);
      const built = draftScore(p.id, row);
      if (!built) continue;
      fresh.push({
        ...built,
        id: built.id || newSbaId("shsscore"),
        updatedAt: stamp,
        updatedBy: userName,
      });
    }
    return fresh;
  }

  function persist(submit: boolean) {
    if (!activeClassId || !activeSubjectId) {
      setMessage("CHECK_MARK: Choose an SHS class and subject first.");
      return;
    }
    const err = validateRows(submit);
    if (err) {
      setMessage(`CHECK_MARK: ${err}`);
      return;
    }
    const fresh = buildFreshScores();
    const stamp = new Date().toISOString();
    const isCorrection = sheetStatus === "reopened";
    const diffLines: string[] = [];
    for (const p of pupils) {
      const before = savedScores.find((s) => s.studentId === p.id);
      const after = fresh.find((s) => s.studentId === p.id);
      if (sameScore(before, after)) continue;
      diffLines.push(`${p.name}: ${scoreSummary(config, before)} -> ${scoreSummary(config, after)}`);
    }
    const action = submit
      ? "Submitted for approval"
      : isCorrection
      ? "Correction saved"
      : "Draft saved";
    const detailBase = submit
      ? `Submitted ${pupils.length} student row(s) with ${fresh.length} recorded mark row(s).`
      : `${diffLines.length} student row(s) changed.`;
    const detail = isCorrection || submit
      ? `${detailBase}${diffLines.length ? ` ${diffLines.join(" | ")}` : ""}`.slice(0, 4000)
      : `${detailBase}${diffLines.length ? ` ${diffLines.map((line) => line.split(":")[0]).join(", ")}.` : ""}`;

    update((current) => {
      const restScores = (current.shsSbaScores ?? []).filter(
        (s) =>
          !(
            s.academicYear === year &&
            s.term === term &&
            s.classId === activeClassId &&
            s.subjectId === activeSubjectId
          )
      );
      const existingSheet = (current.shsSbaSheets ?? []).find(
        (s) =>
          s.academicYear === year &&
          s.term === term &&
          s.classId === activeClassId &&
          s.subjectId === activeSubjectId
      );
      const baseSheet: SHSSBASheet =
        existingSheet ?? {
          id: newSbaId("shssheet"),
          academicYear: year,
          term,
          classId: activeClassId,
          subjectId: activeSubjectId,
          status: "draft",
        };
      const nextSheet: SHSSBASheet = {
        ...baseSheet,
        teacherId: assignedTeacherId,
        updatedAt: stamp,
        ...(submit
          ? { status: "submitted" as const, submittedBy: userName, submittedAt: stamp }
          : {}),
      };
      const sheets = existingSheet
        ? (current.shsSbaSheets ?? []).map((s) => (s.id === existingSheet.id ? nextSheet : s))
        : [...(current.shsSbaSheets ?? []), nextSheet];
      const audit = {
        id: newSbaId("shsaudit"),
        at: stamp,
        actor: userName,
        actorRole: role,
        action,
        academicYear: year,
        term,
        classId: activeClassId,
        subjectId: activeSubjectId,
        detail,
        configVersion: config.version,
      };
      return {
        ...current,
        shsSbaScores: [...restScores, ...fresh],
        shsSbaSheets: sheets,
        shsSbaAudit: [...(current.shsSbaAudit ?? []), audit],
      };
    });

    setMessage(
      submit
        ? "Marks submitted for approval. They are now locked until an administrator reopens them."
        : isCorrection
        ? "Correction saved. The change is recorded in the audit log."
        : "SHS SBA draft saved."
    );
  }

  function approveMarks() {
    if (!canManage) return;
    if (sheetStatus !== "submitted") {
      setMessage("CHECK_MARK: Only submitted marks can be approved.");
      return;
    }
    const stamp = new Date().toISOString();
    update((current) => {
      const target = (current.shsSbaSheets ?? []).find((s) => s.id === sheet?.id);
      if (!target) return current;
      const nextSheet: SHSSBASheet = {
        ...target,
        status: "approved",
        approvedBy: userName,
        approvedAt: stamp,
        updatedAt: stamp,
      };
      const audit = {
        id: newSbaId("shsaudit"),
        at: stamp,
        actor: userName,
        actorRole: role,
        action: "Approved results",
        academicYear: year,
        term,
        classId: activeClassId,
        subjectId: activeSubjectId,
        detail: "Submitted SHS SBA results approved and locked.",
        configVersion: config.version,
      };
      return {
        ...current,
        shsSbaSheets: (current.shsSbaSheets ?? []).map((s) => (s.id === target.id ? nextSheet : s)),
        shsSbaAudit: [...(current.shsSbaAudit ?? []), audit],
      };
    });
    setMessage("Results approved. Marks are locked.");
  }

  function openReopen() {
    setReopenReason("");
    setReopenOpen(true);
  }

  function reopenMarks() {
    if (!canManage) return;
    const reason = reopenReason.trim();
    if (!reason) {
      setReopenOpen(true);
      setMessage("CHECK_MARK: Enter a reason for reopening.");
      return;
    }
    if (!sheet) return;
    const stamp = new Date().toISOString();
    const previous = sheetStatus;
    update((current) => {
      const target = (current.shsSbaSheets ?? []).find((s) => s.id === sheet.id);
      if (!target) return current;
      const nextSheet: SHSSBASheet = {
        ...target,
        status: "reopened",
        reopenedBy: userName,
        reopenedAt: stamp,
        updatedAt: stamp,
      };
      const audit = {
        id: newSbaId("shsaudit"),
        at: stamp,
        actor: userName,
        actorRole: role,
        action: "Reopened for correction",
        academicYear: year,
        term,
        classId: activeClassId,
        subjectId: activeSubjectId,
        detail: `Previous status: ${previous}. Reason: ${reason}`,
        configVersion: config.version,
      };
      return {
        ...current,
        shsSbaSheets: (current.shsSbaSheets ?? []).map((s) => (s.id === target.id ? nextSheet : s)),
        shsSbaAudit: [...(current.shsSbaAudit ?? []), audit],
      };
    });
    setReopenOpen(false);
    setReopenReason("");
    setMessage("Results reopened for correction. The reason is recorded in the audit log.");
  }

  function openConfigEditor() {
    const copy: SHSSBAConfig = JSON.parse(JSON.stringify(config));
    setDraftConfig(copy);
    setRubricText(Object.fromEntries(copy.cats.map((c) => [c.id, rubricToText(c)])));
    setConfigOpen(true);
    setMessage("");
  }

  function updateDraftCat(id: string, patch: Partial<SHSSBAConfig["cats"][number]>) {
    setDraftConfig((old) =>
      old ? { ...old, cats: old.cats.map((c) => (c.id === id ? { ...c, ...patch } : c)) } : old
    );
  }

  function saveConfig() {
    if (!draftConfig) return;
    const existingForYear = (db.shsSbaConfigs ?? []).filter((c) => c.academicYear === year);
    const nextVersion = existingForYear.length ? Math.max(...existingForYear.map((c) => c.version)) + 1 : 1;
    const stamp = new Date().toISOString();
    const built: SHSSBAConfig = {
      ...draftConfig,
      academicYear: year,
      version: nextVersion,
      updatedAt: stamp,
      updatedBy: userName,
      cats: draftConfig.cats.map((c) => ({
        ...c,
        name: c.name.trim(),
        type: c.type.trim(),
        rubric: parseRubricText(rubricText[c.id] ?? ""),
      })),
    };
    const err = validateShsSbaConfig(built);
    if (err) {
      setMessage(`CHECK_CONFIG: ${err}`);
      return;
    }
    update((current) => {
      const audit = {
        id: newSbaId("shsaudit"),
        at: stamp,
        actor: userName,
        actorRole: role,
        action: "SHS SBA policy saved",
        academicYear: year,
        term: 0,
        classId: "",
        subjectId: "",
        detail: `Version ${nextVersion} saved for ${year}. CAT maxima ${built.cats
          .map((c) => c.maxScore)
          .join("/")} with combined ${built.combinedMax}; IAS ${built.iasMax}; exam weight ${built.examWeight}; exam max ${built.examMax}; rounding ${built.rounding}.`,
        configVersion: nextVersion,
      };
      return {
        ...current,
        shsSbaConfigs: [...(current.shsSbaConfigs ?? []), built],
        shsSbaAudit: [...(current.shsSbaAudit ?? []), audit],
      };
    });
    setConfigOpen(false);
    setDraftConfig(null);
    setMessage(`SHS SBA policy saved as version ${nextVersion} for ${year}. Earlier versions are kept.`);
  }

  const reportRows = pupils.map((p, index) => {
    const score = savedScores.find((s) => s.studentId === p.id);
    return { student: p, index: index + 1, score, calc: calcShsSbaRow(config, score) };
  });

  const className = activeClass?.name ?? "Class";
  const subjectName = activeSubject?.name ?? "Subject";
  const sheetLabel = statusLabel(sheetStatus);

  function downloadRegisterCsv() {
    if (!activeClassId || !activeSubjectId) return;
    const headers = [
      "No.",
      "Student ID",
      "Admission No",
      "Student",
      "Status",
      ...config.cats.map((c) => `${c.name} (/${c.maxScore})`),
      `Raw CAT Total (/${config.combinedMax})`,
      `IAS (/${config.iasMax})`,
      `Exam (/${config.examMax})`,
      `Exam Contribution (/${config.examWeight})`,
      `Final Score (100)`,
      "Feedback",
      "Workflow Status",
    ];
    const rowsOut = reportRows.map(({ student, index, score, calc }) => [
      index,
      student.id,
      student.admissionNo,
      student.name,
      score ? studentStatusLabel(score.status) : "Not recorded",
      ...config.cats.map((c) => score?.cats?.[c.id] ?? ""),
      roundDisplay(calc.rawCatTotal, config.rounding),
      roundDisplay(calc.ias, config.rounding),
      score?.exam ?? "",
      roundDisplay(calc.examContribution, config.rounding),
      roundDisplay(calc.finalScore, config.rounding),
      score?.feedback ?? "",
      sheetLabel,
    ]);
    downloadCSV(
      `SHS-SBA-register-${safeFile(className)}-${safeFile(subjectName)}-${safeFile(year)}-Term${term}.csv`,
      headers,
      rowsOut
    );
  }

  async function downloadRegisterPdf() {
    await saveFitPdf(
      "shs-sba-register",
      `SHS-SBA-register-${safeFile(className)}-${safeFile(subjectName)}-${safeFile(year)}-Term${term}.pdf`,
      "landscape"
    );
  }

  const activeReportStudentId = pupils.some((p) => p.id === reportStudentId)
    ? reportStudentId
    : pupils[0]?.id ?? "";
  const reportStudent = pupils.find((p) => p.id === activeReportStudentId);
  const studentCurrentSubjects = useMemo(() => {
    if (!activeClassId || !activeReportStudentId) return [];
    const all = subjectsForClass(db, activeClassId);
    const withScores = new Set(
      (db.shsSbaScores ?? [])
        .filter((s) => s.studentId === activeReportStudentId && s.classId === activeClassId)
        .map((s) => s.subjectId)
    );
    return all.filter((s) => SHS_CORE_SUBJECTS.includes(s.id) || withScores.has(s.id));
  }, [db, activeClassId, activeReportStudentId]);
  const studentCurrentRows = studentCurrentSubjects.map((subject) => {
    const score = (db.shsSbaScores ?? []).find(
      (s) =>
        s.studentId === activeReportStudentId &&
        s.subjectId === subject.id &&
        s.academicYear === year &&
        s.term === term
    );
    return { subject, score, calc: calcShsSbaRow(config, score) };
  });
  const studentHistory = useMemo(() => {
    return (db.shsSbaScores ?? [])
      .filter((s) => s.studentId === activeReportStudentId)
      .map((s) => {
        const cfg = getShsSbaConfig(db, s.academicYear);
        return {
          score: s,
          subjectName: db.subjects.find((x) => x.id === s.subjectId)?.name ?? s.subjectId,
          config: cfg,
          calc: calcShsSbaRow(cfg, s),
        };
      })
      .sort(
        (a, b) =>
          b.score.academicYear.localeCompare(a.score.academicYear) ||
          b.score.term - a.score.term ||
          a.subjectName.localeCompare(b.subjectName)
      );
  }, [db, activeReportStudentId]);

  function downloadStudentCsv() {
    if (!reportStudent) return;
    const headers = [
      "Academic Year",
      "Term",
      "Subject",
      "Status",
      "Raw CAT Total",
      "IAS",
      "Exam Raw",
      "Exam Contribution",
      "Final Score",
      "Policy Version",
      "Feedback",
    ];
    const rowsOut = studentHistory.map(({ score, subjectName: subj, config: cfg, calc }) => [
      score.academicYear,
      shsSbaTermName(score.term),
      subj,
      score.status,
      roundDisplay(calc.rawCatTotal, cfg.rounding),
      roundDisplay(calc.ias, cfg.rounding),
      score.exam ?? "",
      roundDisplay(calc.examContribution, cfg.rounding),
      roundDisplay(calc.finalScore, cfg.rounding),
      cfg.version,
      score.feedback ?? "",
    ]);
    downloadCSV(
      `SHS-SBA-student-report-${safeFile(reportStudent.name)}-${safeFile(reportStudent.admissionNo)}.csv`,
      headers,
      rowsOut
    );
  }

  async function downloadStudentPdf() {
    if (!reportStudent) return;
    await saveFitPdf(
      "shs-sba-student-report",
      `SHS-SBA-student-report-${safeFile(reportStudent.name)}-${safeFile(year)}-Term${term}.pdf`,
      "portrait"
    );
  }

  const classSummaryRows = useMemo(() => {
    if (!activeClassId) return [];
    const all = subjectsForClass(db, activeClassId);
    return all
      .map((subject) => {
        const scoped = (db.shsSbaScores ?? []).filter(
          (s) =>
            s.academicYear === year &&
            s.term === term &&
            s.classId === activeClassId &&
            s.subjectId === subject.id
        );
        const sheetForSubject = (db.shsSbaSheets ?? []).find(
          (s) =>
            s.academicYear === year &&
            s.term === term &&
            s.classId === activeClassId &&
            s.subjectId === subject.id
        );
        const calcs = pupils.map((p) => {
          const score = scoped.find((s) => s.studentId === p.id);
          return { score, calc: calcShsSbaRow(config, score) };
        });
        const complete = calcs.filter((c) => c.calc.status === "complete");
        const avg = (pick: (c: (typeof complete)[number]) => number | null) =>
          complete.length
            ? complete.reduce((sum, c) => sum + (pick(c) ?? 0), 0) / complete.length
            : null;
        return {
          subject,
          hasData: scoped.length > 0 || Boolean(sheetForSubject),
          complete: complete.length,
          absent: calcs.filter((c) => c.calc.status === "absent").length,
          missing: calcs.filter((c) => c.calc.status === "missing").length,
          incomplete: calcs.filter((c) => c.calc.status === "incomplete").length,
          avgIas: avg((c) => c.calc.ias),
          avgExam: avg((c) => c.calc.examContribution),
          avgFinal: avg((c) => c.calc.finalScore),
          sheetStatus: sheetForSubject?.status ?? "draft",
        };
      })
      .filter((row) => row.hasData);
  }, [db, activeClassId, year, term, config, pupils]);

  function downloadClassSummaryCsv() {
    if (!activeClassId) return;
    const headers = [
      "Subject",
      "Students marked complete",
      "Absent",
      "Missing",
      "Incomplete",
      `Average IAS (/${config.iasMax})`,
      `Average Exam Contribution (/${config.examWeight})`,
      "Average Final Score",
      "Workflow Status",
    ];
    const rowsOut = classSummaryRows.map((row) => [
      row.subject.name,
      row.complete,
      row.absent,
      row.missing,
      row.incomplete,
      roundDisplay(row.avgIas, config.rounding),
      roundDisplay(row.avgExam, config.rounding),
      roundDisplay(row.avgFinal, config.rounding),
      statusLabel(row.sheetStatus),
    ]);
    downloadCSV(
      `SHS-SBA-class-summary-${safeFile(className)}-${safeFile(year)}-Term${term}.csv`,
      headers,
      rowsOut
    );
  }

  async function downloadClassSummaryPdf() {
    await saveFitPdf(
      "shs-sba-class-summary",
      `SHS-SBA-class-summary-${safeFile(className)}-${safeFile(year)}-Term${term}.pdf`,
      "landscape"
    );
  }

  const selectionAudit = (db.shsSbaAudit ?? [])
    .filter(
      (a) =>
        (a.academicYear === year &&
          a.classId === activeClassId &&
          a.subjectId === activeSubjectId &&
          (a.term === term || a.term === 0)) ||
        (a.academicYear === year && a.classId === "" && a.subjectId === "")
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 15);

  if (!allClasses.length) {
    return (
      <>
        <PageHead
          title="SHS SBA"
          subtitle="SHS School-Based Assessment for SHS 1 to SHS 3. Four CATs convert to the Internal Assessment Score, then add the examination contribution."
        />
        <div className="alert alert-info" style={{ marginBottom: 16 }}>
          The SHS SBA policy uses a school-configured CAT allocation. It is not a fixed national GES requirement. Termly SBA stays
          separate from WASSCE grading.
        </div>
        <Card>
          <CardHead title="SHS SBA" />
          <div className="card-body">
            <Empty text="No SHS classes are available for this account yet. Add SHS 1 to SHS 3 classes in Class Management, then return here." />
            <p className="muted" style={{ marginBottom: 0 }}>
              Current policy: version {config.version} · combined CAT maximum {config.combinedMax} · IAS /{config.iasMax} · exam
              contribution /{config.examWeight}.
            </p>
          </div>
        </Card>
        {canManage ? (
          <Card style={{ marginTop: 16 }}>
            <CardHead title="SHS SBA Policy Configuration" />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                Policy version {config.version}
                {config.updatedAt ? ` · saved by ${config.updatedBy}` : " · school default"}.
              </p>
              {config.cats.map((cat) => (
                <div key={cat.id} style={{ marginBottom: 8 }}>
                  <b>{cat.name}</b> <span className="muted">({cat.type}) · /{cat.maxScore}</span>
                </div>
              ))}
            </div>
          </Card>
        ) : null}
        <DeveloperFooter />
      </>
    );
  }

  return (
    <>
      <PageHead
        title="SHS SBA"
        subtitle="SHS School-Based Assessment for SHS 1 to SHS 3. Record four CATs, convert the raw CAT total to the IAS, then add the examination contribution."
        actions={
          <div className="actions no-print">
            <button className="btn" onClick={printPage}>
              Print / A4
            </button>
            <button className="btn btn-primary" onClick={downloadRegisterPdf}>
              Download register PDF
            </button>
          </div>
        }
      />

      <div className="alert alert-info no-print" style={{ marginBottom: 16 }}>
        <b>School-configured allocation:</b> the CAT raw maxima are set by the school and are not a fixed national GES requirement.
        The termly 30:70 SBA/IAS policy is separate from WASSCE grading and certification. Current policy version {config.version}
        {" · "}combined CAT maximum {config.combinedMax} · IAS /{config.iasMax} · examination contribution /{config.examWeight}.
      </div>

      <Card className="no-print" style={{ marginBottom: 16 }}>
        <CardHead
          title="SBA dashboard"
          action={
            <Badge tone={sheetStatus === "approved" ? "green" : sheetStatus === "submitted" ? "amber" : "neutral"}>
              {sheetLabel}
            </Badge>
          }
        />
        <div className="card-body">
          <div className="filter-row">
            <Field label="Academic year">
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Term">
              <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
                {[1, 2, 3].map((t) => (
                  <option key={t} value={t}>
                    {shsSbaTermName(t)} (CAT {t === 1 ? "1–4" : t === 2 ? "5–8" : "9–12"})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Class level">
              <select value={level} onChange={(e) => chooseLevel(e.target.value)}>
                {BANDS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Programme">
              <select value={activeProgramme} onChange={(e) => chooseProgramme(e.target.value)}>
                {(programmes.length ? programmes : ["Not set"]).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Class">
              <select value={activeClassId} onChange={(e) => chooseClass(e.target.value)}>
                {programmeClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Subject">
              <select value={activeSubjectId} onChange={(e) => setSubjectId(e.target.value)}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="muted" style={{ margin: "4px 0 0", fontSize: 12.5 }}>
            Teacher: <b>{teacherName}</b> · {pupils.length} registered student(s) · Term: {shsSbaTermName(term)} · Academic year:{" "}
            {year}
          </p>
        </div>
      </Card>

      <div className="card no-print" style={{ marginBottom: 16 }}>
        <CardHead
          title={`Teacher SBA entry — ${className} · ${subjectName}`}
          action={
            <div className="actions">
              {editable ? (
                <>
                  <button className="btn" onClick={() => persist(false)}>
                    Save draft
                  </button>
                  <button className="btn btn-primary" onClick={() => persist(true)}>
                    Submit for approval
                  </button>
                </>
              ) : null}
              {canManage && sheetStatus === "submitted" ? (
                <button className="btn btn-primary" onClick={approveMarks}>
                  Approve results
                </button>
              ) : null}
              {canManage && (sheetStatus === "submitted" || sheetStatus === "approved") ? (
                <button className="btn btn-danger" onClick={openReopen}>
                  Reopen for correction
                </button>
              ) : null}
            </div>
          }
        />
        <div className="card-body">
          {message ? (
            <div
              className={
                message.startsWith("CHECK_") || message.startsWith("TERM_")
                  ? "alert alert-error"
                  : "alert alert-info"
              }
            >
              {message.replace(/^CHECK_MARK: /, "").replace(/^CHECK_CONFIG: /, "")}
            </div>
          ) : null}
          <p className="muted" style={{ margin: "0 0 10px", fontSize: 12.5 }}>
            {sheetStatus === "submitted"
              ? "These marks are submitted and locked. An authorized administrator can reopen them for a recorded correction."
              : sheetStatus === "approved"
              ? "These results are approved and locked. Use Reopen for correction to make an authorized change."
              : "Present students need every CAT mark and the examination mark before submission. Use Absent or Missing for students who were not assessed. Missing marks are never changed to zero."}
            {editable && pupils.length > 0
              ? " The live totals below update as you type. Save draft or submit when finished."
              : ""}
          </p>
          <div className="table-wrap">
            <table className="sba-table">
              <thead>
                <tr>
                  <th>No.</th>
                  <th>Student</th>
                  <th>Status</th>
                  {config.cats.map((cat) => (
                    <th key={cat.id} className="num">
                      {cat.name}
                      <br />/{cat.maxScore}
                    </th>
                  ))}
                  <th className="num">
                    Raw CAT total
                    <br />/{config.combinedMax}
                  </th>
                  <th className="num">
                    IAS
                    <br />/{config.iasMax}
                  </th>
                  <th className="num">
                    Exam
                    <br />/{config.examMax}
                  </th>
                  <th className="num">
                    Exam contribution
                    <br />/{config.examWeight}
                  </th>
                  <th className="num">
                    Final score
                    <br />/100
                  </th>
                  <th>Feedback</th>
                </tr>
              </thead>
              <tbody>
                {pupils.length === 0 ? (
                  <tr>
                    <td colSpan={9 + config.cats.length}>
                      <Empty text="No active students are registered in this SHS class." />
                    </td>
                  </tr>
                ) : (
                  pupils.map((p, index) => {
                    const row = rowFor(p.id);
                    const draft = draftScore(p.id, row);
                    const calc = calcShsSbaRow(config, draft);
                    return (
                      <tr key={p.id}>
                        <td>{index + 1}</td>
                        <td>
                          <b>{p.name}</b>
                          <br />
                          <small className="muted">
                            {p.admissionNo} · {p.id}
                          </small>
                        </td>
                        <td>
                          <select
                            className="sba-status"
                            value={row.status}
                            disabled={!editable}
                            onChange={(e) => setStudentStatus(p.id, e.target.value as SHSSBAStudentStatus)}
                          >
                            <option value="present">Present</option>
                            <option value="absent">Absent</option>
                            <option value="missing">Missing</option>
                          </select>
                        </td>
                        {config.cats.map((cat) => (
                          <td key={cat.id} className="num">
                            <select
                              className="sba-input"
                              aria-label={`${cat.name} for ${p.name}`}
                              value={row.cats?.[cat.id] ?? ""}
                              disabled={!editable || row.status !== "present"}
                              onChange={(e) => setCatMark(p.id, cat.id, e.target.value, cat.maxScore, cat.name)}
                            >
                              <option value="">Select mark</option>
                              {markChoices(cat.maxScore, row.cats?.[cat.id]).map((mark) => (
                                <option key={mark} value={mark}>{mark}</option>
                              ))}
                            </select>
                          </td>
                        ))}
                        <td className="num">{fmtShort(calc.rawCatTotal, config.rounding)}</td>
                        <td className="num">{fmtShort(calc.ias, config.rounding)}</td>
                        <td className="num">
                          <select
                            className="sba-input"
                            aria-label={`Examination score for ${p.name}`}
                            value={row.exam}
                            disabled={!editable || row.status !== "present"}
                            onChange={(e) => setExamMark(p.id, e.target.value)}
                          >
                            <option value="">Select mark</option>
                            {markChoices(config.examMax, row.exam).map((mark) => (
                              <option key={mark} value={mark}>{mark}</option>
                            ))}
                          </select>
                        </td>
                        <td className="num">{fmtShort(calc.examContribution, config.rounding)}</td>
                        <td className="num">
                          <b>{calc.finalScore === null ? "—" : fmtShort(calc.finalScore, config.rounding)}</b>
                        </td>
                        <td>
                          <input
                            value={row.feedback}
                            disabled={!editable}
                            placeholder="Optional feedback"
                            onChange={(e) => setFeedback(p.id, e.target.value)}
                            style={{ minWidth: 130 }}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ margin: "8px 0 0", fontSize: 12 }}>
            Calculation: Raw CAT total = CAT 1 + CAT 2 + CAT 3 + CAT 4. IAS = (Raw CAT total ÷ {config.combinedMax}) ×{" "}
            {config.iasMax}. Examination contribution = (Exam ÷ {config.examMax}) × {config.examWeight}. Final score = IAS +
            examination contribution. Intermediate values keep full precision; display uses {config.rounding} decimal
            {config.rounding === 1 ? "" : "s"}.
          </p>
        </div>
      </div>

      <Card className="no-print" style={{ marginBottom: 16 }}>
        <CardHead
          title="Marking rubrics and assessment dates"
          action={<span className="muted">School-level criteria · editable by an administrator</span>}
        />
        <div className="card-body">
          <div className="sba-cat-grid">
            {config.cats.map((cat) => (
              <div key={cat.id} className="card" style={{ boxShadow: "none" }}>
                <div className="card-body">
                  <h4 style={{ margin: "0 0 2px" }}>
                    {cat.name} <span className="muted">/{cat.maxScore}</span>
                  </h4>
                  <p className="muted" style={{ margin: "0 0 8px", fontSize: 12 }}>
                    {cat.type}
                    {cat.assessmentDate ? ` · Date: ${cat.assessmentDate}` : ""}
                    {cat.dueDate ? ` · Due: ${cat.dueDate}` : ""}
                  </p>
                  <table className="sba-table" style={{ width: "100%" }}>
                    <thead>
                      <tr>
                        <th>Criteria</th>
                        <th className="num">Max</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cat.rubric.map((r, i) => (
                        <tr key={`${cat.id}-${i}`}>
                          <td>{r.criterion}</td>
                          <td className="num">{r.maxScore}</td>
                        </tr>
                      ))}
                      <tr>
                        <td>
                          <b>Total</b>
                        </td>
                        <td className="num">
                          <b>{cat.rubric.reduce((sum, r) => sum + r.maxScore, 0)}</b>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
          <SbaCalculator config={config} />
        </div>
      </Card>

      {canManage ? (
        <Card className="no-print" style={{ marginBottom: 16 }}>
          <CardHead
            title="SHS SBA policy and assessment configuration"
            action={
              <button className="btn btn-sm" onClick={openConfigEditor}>
                Edit configuration
              </button>
            }
          />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>
              Active policy: <b>version {config.version}</b>
              {config.updatedAt ? ` · saved by ${config.updatedBy}` : " · school default"} for {config.academicYear}. Saving
              creates a new version and keeps the earlier versions.
            </p>
            <div className="actions" style={{ marginBottom: 8 }}>
              <Badge tone="navy">CAT maxima {config.cats.map((c) => c.maxScore).join(" / ")}</Badge>
              <Badge tone="navy">Combined CAT max {config.combinedMax}</Badge>
              <Badge tone="navy">IAS /{config.iasMax}</Badge>
              <Badge tone="navy">Exam weight {config.examWeight}</Badge>
              <Badge tone="navy">Exam max {config.examMax}</Badge>
              <Badge tone="navy">Round {config.rounding} dp</Badge>
            </div>
            <p className="muted" style={{ margin: 0 }}>{config.policyNote}</p>
            {configOpen && draftConfig ? (
              <div style={{ marginTop: 14 }}>
                <h4 style={{ margin: "0 0 8px" }}>Edit policy for {year}</h4>
                <div className="filter-row">
                  <Field label="Combined CAT maximum">
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={draftConfig.combinedMax}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, combinedMax: Number(e.target.value) })
                      }
                    />
                  </Field>
                  <Field label="IAS maximum">
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={draftConfig.iasMax}
                      onChange={(e) => setDraftConfig({ ...draftConfig, iasMax: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Examination weighting">
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={draftConfig.examWeight}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, examWeight: Number(e.target.value) })
                      }
                    />
                  </Field>
                  <Field label="Examination maximum">
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={draftConfig.examMax}
                      onChange={(e) => setDraftConfig({ ...draftConfig, examMax: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Display rounding">
                    <select
                      value={draftConfig.rounding}
                      onChange={(e) => setDraftConfig({ ...draftConfig, rounding: Number(e.target.value) })}
                    >
                      <option value={0}>0 decimals</option>
                      <option value={1}>1 decimal</option>
                      <option value={2}>2 decimals</option>
                    </select>
                  </Field>
                </div>
                <Field label="Policy note">
                  <input
                    value={draftConfig.policyNote}
                    onChange={(e) => setDraftConfig({ ...draftConfig, policyNote: e.target.value })}
                  />
                </Field>
                {draftConfig.cats.map((cat) => (
                  <div key={cat.id} className="card" style={{ marginTop: 12, boxShadow: "none" }}>
                    <div className="card-body">
                      <h4 style={{ margin: "0 0 8px" }}>
                        {cat.name} — raw maximum {cat.maxScore}
                      </h4>
                      <div className="filter-row">
                        <Field label="CAT name">
                          <input
                            value={cat.name}
                            onChange={(e) => updateDraftCat(cat.id, { name: e.target.value })}
                          />
                        </Field>
                        <Field label="Assessment type">
                          <input
                            value={cat.type}
                            onChange={(e) => updateDraftCat(cat.id, { type: e.target.value })}
                          />
                        </Field>
                        <Field label="Raw maximum">
                          <input
                            type="number"
                            min={1}
                            step="0.5"
                            value={cat.maxScore}
                            onChange={(e) => updateDraftCat(cat.id, { maxScore: Number(e.target.value) })}
                          />
                        </Field>
                        <Field label="Assessment date">
                          <input
                            type="date"
                            value={cat.assessmentDate ?? ""}
                            onChange={(e) => updateDraftCat(cat.id, { assessmentDate: e.target.value })}
                          />
                        </Field>
                        <Field label="Due date">
                          <input
                            type="date"
                            value={cat.dueDate ?? ""}
                            onChange={(e) => updateDraftCat(cat.id, { dueDate: e.target.value })}
                          />
                        </Field>
                      </div>
                      <Field
                        label="Marking rubric"
                        hint="One criterion per line in the form: Criterion = marks"
                      >
                        <textarea
                          rows={Math.max(3, cat.rubric.length + 1)}
                          value={rubricText[cat.id] ?? ""}
                          onChange={(e) => setRubricText({ ...rubricText, [cat.id]: e.target.value })}
                        />
                      </Field>
                    </div>
                  </div>
                ))}
                <div className="actions" style={{ marginTop: 12 }}>
                  <span className="muted" style={{ alignSelf: "center" }}>
                    CAT maxima total {shsSbaCatMaxTotal(draftConfig)} / combined maximum {draftConfig.combinedMax}.
                  </span>
                  <button
                    className="btn"
                    onClick={() => {
                      setConfigOpen(false);
                      setDraftConfig(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button className="btn btn-primary" onClick={saveConfig}>
                    Save new version
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      <div className="actions no-print" style={{ marginBottom: 8 }}>
        <button className="btn btn-primary" onClick={downloadRegisterPdf}>
          Register PDF
        </button>
        <button className="btn" onClick={downloadRegisterCsv}>
          Register Excel (CSV)
        </button>
        <button className="btn" onClick={printPage}>
          Print / A4
        </button>
      </div>

      <div className="card shs-sba-sheet" id="shs-sba-register" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h2 style={{ margin: 0 }}>{db.school.name}</h2>
              <h3 style={{ margin: "2px 0 0" }}>SHS School-Based Assessment Register</h3>
              <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
                {year} · {shsSbaTermName(term)} · {className} · {activeClass?.programme || activeProgramme} ·{" "}
                {subjectName}
              </p>
            </div>
            <div style={{ textAlign: "right", fontSize: 12 }}>
              <div>
                <b>Workflow:</b> {sheetLabel}
              </div>
              <div>
                <b>Teacher:</b> {teacherName}
              </div>
              <div>
                <b>Policy:</b> version {config.version}
              </div>
              <div>
                <b>Printed:</b> {new Date().toLocaleDateString()}
              </div>
            </div>
          </div>
          <p className="muted" style={{ margin: "8px 0", fontSize: 11.5 }}>
            School-configured CAT allocation, not a fixed national GES allocation. Raw CAT total ÷ {config.combinedMax} ×{" "}
            {config.iasMax} = IAS. Exam ÷ {config.examMax} × {config.examWeight} = examination contribution. Final score = IAS +
            examination contribution. Missing or absent marks stay blank, not zero.
          </p>
          <div className="table-wrap">
            <table className="sba-table">
              <thead>
                <tr>
                  <th>No.</th>
                  <th>Student ID</th>
                  <th>Student</th>
                  <th>Status</th>
                  {config.cats.map((cat) => (
                    <th key={cat.id} className="num">
                      {cat.name}
                      <br />/{cat.maxScore}
                    </th>
                  ))}
                  <th className="num">
                    Raw CAT
                    <br />/{config.combinedMax}
                  </th>
                  <th className="num">
                    IAS
                    <br />/{config.iasMax}
                  </th>
                  <th className="num">
                    Exam
                    <br />/{config.examMax}
                  </th>
                  <th className="num">
                    Exam contrib.
                    <br />/{config.examWeight}
                  </th>
                  <th className="num">
                    Final
                    <br />/100
                  </th>
                  <th>Feedback</th>
                </tr>
              </thead>
              <tbody>
                {reportRows.map(({ student, index, score, calc }) => (
                  <tr key={student.id}>
                    <td>{index}</td>
                    <td>{student.id}</td>
                    <td>
                      {student.name}
                      <br />
                      <small className="muted">{student.admissionNo}</small>
                    </td>
                    <td>{score ? studentStatusLabel(score.status) : "Not recorded"}</td>
                    {config.cats.map((cat) => (
                      <td key={cat.id} className="num">
                        {score?.cats?.[cat.id] ?? "—"}
                      </td>
                    ))}
                    <td className="num">{fmtSba(calc.rawCatTotal, config.rounding)}</td>
                    <td className="num">{fmtSba(calc.ias, config.rounding)}</td>
                    <td className="num">{score?.exam ?? "—"}</td>
                    <td className="num">{fmtSba(calc.examContribution, config.rounding)}</td>
                    <td className="num">
                      <b>{calc.finalScore === null ? "—" : fmtSba(calc.finalScore, config.rounding)}</b>
                    </td>
                    <td>{score?.feedback ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 11 }}>
            <span>Teacher's signature: ______________________</span>
            <span>Headteacher's signature / stamp: ______________________</span>
          </div>
        </div>
      </div>

      <div className="card" id="shs-sba-class-summary" style={{ marginBottom: 16 }}>
        <CardHead
          title="Class performance summary — termly report"
          action={
            <div className="actions no-print">
              <button className="btn btn-sm" onClick={downloadClassSummaryPdf}>
                PDF
              </button>
              <button className="btn btn-sm" onClick={downloadClassSummaryCsv} disabled={!classSummaryRows.length}>
                Excel (CSV)
              </button>
            </div>
          }
        />
        <div className="card-body">
          <p className="muted" style={{ marginTop: 0, fontSize: 12 }}>
            {className} · {shsSbaTermName(term)} · {year}. Only subjects with saved SHS SBA records appear.
          </p>
          {classSummaryRows.length === 0 ? (
            <Empty text="No SHS SBA marks are saved for this class and term yet." />
          ) : (
            <div className="table-wrap">
              <table className="sba-table">
                <thead>
                  <tr>
                    <th>Subject</th>
                    <th className="num">Complete</th>
                    <th className="num">Absent</th>
                    <th className="num">Missing</th>
                    <th className="num">Incomplete</th>
                    <th className="num">Avg IAS /{config.iasMax}</th>
                    <th className="num">Avg exam contrib. /{config.examWeight}</th>
                    <th className="num">Avg final /100</th>
                    <th>Workflow</th>
                  </tr>
                </thead>
                <tbody>
                  {classSummaryRows.map((row) => (
                    <tr key={row.subject.id}>
                      <td>{row.subject.name}</td>
                      <td className="num">{row.complete}</td>
                      <td className="num">{row.absent}</td>
                      <td className="num">{row.missing}</td>
                      <td className="num">{row.incomplete}</td>
                      <td className="num">{fmtSba(row.avgIas, config.rounding)}</td>
                      <td className="num">{fmtSba(row.avgExam, config.rounding)}</td>
                      <td className="num">{fmtSba(row.avgFinal, config.rounding)}</td>
                      <td>{statusLabel(row.sheetStatus)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="card" id="shs-sba-student-report" style={{ marginBottom: 16 }}>
        <CardHead
          title="Individual student SBA report and SHS performance history"
          action={
            <div className="actions no-print">
              <select
                value={activeReportStudentId}
                onChange={(e) => setReportStudentId(e.target.value)}
                style={{ maxWidth: 220 }}
                aria-label="Student for SBA report"
              >
                {pupils.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button className="btn btn-sm" onClick={downloadStudentPdf} disabled={!reportStudent}>
                PDF
              </button>
              <button className="btn btn-sm" onClick={downloadStudentCsv} disabled={!reportStudent || !studentHistory.length}>
                Excel (CSV)
              </button>
            </div>
          }
        />
        <div className="card-body">
          {reportStudent ? (
            <>
              <div style={{ marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>{reportStudent.name}</h3>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  Student ID {reportStudent.id} · Admission No {reportStudent.admissionNo} · {className} ·{" "}
                  {activeClass?.programme || activeProgramme}
                </p>
              </div>
              <h4 style={{ margin: "0 0 6px" }}>
                {shsSbaTermName(term)} {year} — subject breakdown
              </h4>
              <div className="table-wrap">
                <table className="sba-table">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>Status</th>
                      <th className="num">Raw CAT /{config.combinedMax}</th>
                      <th className="num">IAS /{config.iasMax}</th>
                      <th className="num">Exam /{config.examMax}</th>
                      <th className="num">Exam contrib. /{config.examWeight}</th>
                      <th className="num">Final /100</th>
                      <th>Feedback</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentCurrentRows.map(({ subject, score, calc }) => (
                      <tr key={subject.id}>
                        <td>{subject.name}</td>
                        <td>{score ? studentStatusLabel(score.status) : "Not recorded"}</td>
                        <td className="num">{fmtSba(calc.rawCatTotal, config.rounding)}</td>
                        <td className="num">{fmtSba(calc.ias, config.rounding)}</td>
                        <td className="num">{score?.exam ?? "—"}</td>
                        <td className="num">{fmtSba(calc.examContribution, config.rounding)}</td>
                        <td className="num">
                          <b>{fmtSba(calc.finalScore, config.rounding)}</b>
                        </td>
                        <td>{score?.feedback ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h4 style={{ margin: "14px 0 6px" }}>SHS academic performance history (SBA/IAS)</h4>
              {studentHistory.length === 0 ? (
                <Empty text="No SBA records are saved for this student yet." />
              ) : (
                <div className="table-wrap">
                  <table className="sba-table">
                    <thead>
                      <tr>
                        <th>Academic year</th>
                        <th>Term</th>
                        <th>Subject</th>
                        <th>Status</th>
                        <th className="num">Raw CAT</th>
                        <th className="num">IAS</th>
                        <th className="num">Exam contrib.</th>
                        <th className="num">Final /100</th>
                        <th className="num">Policy version</th>
                      </tr>
                    </thead>
                    <tbody>
                      {studentHistory.map(({ score, subjectName: subj, config: cfg, calc }) => (
                        <tr key={score.id}>
                          <td>{score.academicYear}</td>
                          <td>{shsSbaTermName(score.term)}</td>
                          <td>{subj}</td>
                          <td>{studentStatusLabel(score.status)}</td>
                          <td className="num">{fmtSba(calc.rawCatTotal, cfg.rounding)} /{cfg.combinedMax}</td>
                          <td className="num">{fmtSba(calc.ias, cfg.rounding)} /{cfg.iasMax}</td>
                          <td className="num">{fmtSba(calc.examContribution, cfg.rounding)} /{cfg.examWeight}</td>
                          <td className="num">
                            <b>{fmtSba(calc.finalScore, cfg.rounding)}</b>
                          </td>
                          <td className="num">v{cfg.version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <Empty text="No active students are registered in this class." />
          )}
        </div>
      </div>

      <Card className="no-print">
        <CardHead title="SBA workflow audit log" />
        <div className="card-body">
          <p className="muted" style={{ marginTop: 0, fontSize: 12 }}>
            Recent submissions, approvals, reopenings, corrections and policy changes for {year}. Every reopened correction is
            recorded with the actor and the before-and-after marks.
          </p>
          {selectionAudit.length === 0 ? (
            <Empty text="No SBA workflow actions recorded for this year yet." />
          ) : (
            <div className="table-wrap">
              <table className="sba-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {selectionAudit.map((a) => (
                    <tr key={a.id}>
                      <td>{new Date(a.at).toLocaleString()}</td>
                      <td>
                        {a.actor} <small className="muted">({a.actorRole})</small>
                      </td>
                      <td>{a.action}</td>
                      <td style={{ maxWidth: 520, whiteSpace: "normal" }}>{a.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      {reopenOpen ? (
        <Modal
          title="Reopen results for correction"
          onClose={() => setReopenOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setReopenOpen(false)}>
                Cancel
              </button>
              <button className="btn btn-danger" onClick={reopenMarks}>
                Reopen for correction
              </button>
            </>
          }
        >
          <p className="muted" style={{ marginTop: 0 }}>
            {className} · {subjectName} · {shsSbaTermName(term)} {year}. Reopening unlocks the marks for an authorized
            correction. The previous status and your reason are saved in the audit log.
          </p>
          <Field label="Reason for correction">
            <textarea
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="For example: CAT 4 project mark was entered wrongly."
            />
          </Field>
        </Modal>
      ) : null}

      <DeveloperFooter />
    </>
  );
}

