import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import {
  attendanceRate,
  averageLabel,
  beceAggregateOf,
  classNameById,
  conductPoints,
  defaultClassId,
  downloadCSV,
  gradeSpread,
  jhsSubjects,
  mockBECERows,
  mockScoreOf,
  newId,
  sbaParts,
  scoreOf,
  shortSubject,
  studentsInClass,
  studentTotal,
  subjectsForClass,
  teacherClasses,
  teacherSubjectsForClass,
  todayISO,
} from "../lib/store";
import { KG_SKILLS } from "../lib/extra";
import { printPage, saveFitPdf } from "../lib/pdf";
import DeveloperFooter from "../components/DeveloperFooter";
import { grade, WAEC_BANDS, waecGrade, waecRankRanges } from "../lib/types";
import type { ConductAssessment, ConductRecord } from "../lib/types";
import {
  CONDUCT_GROUPS,
  DEFAULT_SCHOOL_DAYS,
  INTEREST_GROUPS,
  MORAL_RATINGS,
  MORAL_VALUES,
  PROMOTION_OPTIONS,
  REMARK_GROUPS,
  REMARK_OPTIONS,
  assessmentFor,
  attendanceDaysPresent,
  autoHeadteacherRemark,
  autoTeacherRemark,
  joinChoices,
  saveTermDates,
  splitChoices,
  studentTermAverage,
  termDatesFor,
  upsertAssessments,
  withOption,
} from "../lib/conduct";
import type { OptionGroup } from "../lib/conduct";
import { generateReportFill, offlineReportFill } from "../lib/reportAI";
import type { ReportAIFill } from "../lib/reportAI";
import { draftConductNote, draftReadinessAdvice } from "../lib/workAI";
import { Badge, Bar, Card, CardHead, Empty, Field, Modal, PageHead, Stat, ClassOptions, plural } from "../components/ui";
import { SHSSBA } from "./shsSba";

/* ---------------- Conduct ---------------- */

/** A good category adds points. Every other category is a concern. */
const POSITIVE_CONDUCT = ["Helping others", "Answering questions", "Neat work"];
const conductKind = (category: string): ConductRecord["kind"] =>
  POSITIVE_CONDUCT.includes(category) ? "positive" : "concern";

interface ConductDraft {
  conduct: string;
  conductComment: string;
  interest: string;
  promotion: string;
  daysPresent: string;
  remark: string;
  teacherRemarks: string;
  teacherAuto: boolean;
  headteacherRemarks: string;
  headAuto: boolean;
}

const BLANK_DRAFT: ConductDraft = {
  conduct: "",
  conductComment: "",
  interest: "",
  promotion: "",
  daysPresent: "0",
  remark: "",
  teacherRemarks: "",
  teacherAuto: true,
  headteacherRemarks: "",
  headAuto: true,
};

/** Dropdown with checkboxes. It picks one or more conduct or interest statements. */
function MultiPick({ groups, value, onChange, placeholder = "Select", extra = [] }: {
  groups: OptionGroup[];
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  extra?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number }>({ left: 0, width: 300 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const picked = splitChoices(value);
  const known = groups.flatMap((group) => group.options);
  const extras = [...new Set([...extra, ...picked])].filter((item) => item && !known.includes(item));

  function show() {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.max(rect.width, 290);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = window.innerHeight - rect.bottom;
    if (below < 300 && rect.top > below) {
      setPos({ left, bottom: window.innerHeight - rect.top + 4, width });
    } else {
      setPos({ left, top: rect.bottom + 4, width });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function toggle(option: string) {
    onChange(joinChoices(picked.includes(option) ? picked.filter((item) => item !== option) : [...picked, option]));
  }

  return (
    <div className="multi-pick" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
      <button
        ref={btnRef}
        type="button"
        className="multi-pick-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <span>{picked.length ? picked.join(", ") : placeholder}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div
          className="multi-pick-panel"
          role="listbox"
          aria-multiselectable="true"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }}
        >
          {groups.map((group) => (
            <div key={group.label} className="multi-pick-group">
              <div className="multi-pick-label">{group.label}</div>
              {group.options.map((option) => (
                <label key={option} className="multi-pick-item">
                  <input type="checkbox" checked={picked.includes(option)} onChange={() => toggle(option)} />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          ))}
          {extras.length ? (
            <div className="multi-pick-group">
              <div className="multi-pick-label">Other Saved Choices</div>
              {extras.map((option) => (
                <label key={option} className="multi-pick-item">
                  <input type="checkbox" checked={picked.includes(option)} onChange={() => toggle(option)} />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          ) : null}
          <div className="multi-pick-foot">
            <button type="button" className="btn btn-sm" onClick={() => onChange("")}>Clear</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen(false)}>Done</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Single remark dropdown with grouped GES-style choices. */
function RemarkSelect({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Select</option>
      {REMARK_GROUPS.map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.options.map((option) => <option key={option}>{option}</option>)}
        </optgroup>
      ))}
      {value && !REMARK_OPTIONS.includes(value) ? <option>{value}</option> : null}
    </select>
  );
}

export function Conduct() {
  const { db, user, update } = useStore();
  const classes = teacherClasses(db, user!);
  const canAdd = user!.role !== "teacher";
  const term = db.school.term;
  const academicYear = db.school.academicYear;
  const [classId, setClassId] = useState(() => defaultClassId(db, classes));
  const pupils = useMemo(() => (classId ? studentsInClass(db, classId) : []), [db, classId]);
  const ids = useMemo(() => new Set(pupils.map((p) => p.id)), [pupils]);
  const logs = useMemo(
    () => db.conduct.filter((c) => ids.has(c.studentId)).sort((a, b) => b.date.localeCompare(a.date)),
    [db.conduct, ids]
  );
  const interestExtras = useMemo(
    () => db.clubs.map((club) => club.name).filter(Boolean),
    [db.clubs]
  );
  const [dates, setDates] = useState(() => {
    const saved = termDatesFor(db, term);
    return {
      vacationDate: saved?.vacationDate ?? db.school.vacationDate ?? "",
      nextTermDate: saved?.nextTermDate ?? db.school.nextTermDate ?? "",
      totalSchoolDays: String(saved?.totalSchoolDays ?? DEFAULT_SCHOOL_DAYS),
    };
  });
  const totalDays = Math.min(365, Math.max(1, parseInt(dates.totalSchoolDays, 10) || DEFAULT_SCHOOL_DAYS));
  const [drafts, setDrafts] = useState<Record<string, ConductDraft>>({});
  const [selectedId, setSelectedId] = useState("");
  const [aiBusy, setAiBusy] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteMsg, setNoteMsg] = useState("");
  const [bulk, setBulk] = useState(false);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [message, setMessage] = useState("");
  const [moralOpen, setMoralOpen] = useState(false);
  const [moralStudentId, setMoralStudentId] = useState("");
  const [moralDraft, setMoralDraft] = useState<Record<string, string>>({});

  // The older behaviour log stays available below the termly conduct sheet.
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ studentId: string; kind: ConductRecord["kind"]; category: string; note: string }>({
    studentId: "",
    kind: "positive",
    category: "Helping others",
    note: "",
  });

  function makeDraft(pupil: (typeof pupils)[number]): ConductDraft {
    const saved = assessmentFor(db, pupil.id, term);
    const average = studentTermAverage(db, pupil, term);
    const present = attendanceDaysPresent(db, pupil.id);
    const teacherText = saved?.teacherRemarks?.trim() ?? "";
    const headText = saved?.headteacherRemarks?.trim() ?? "";
    return {
      conduct: saved?.conduct ?? "",
      conductComment: saved?.conductComment ?? "",
      interest: saved?.interest ?? "",
      promotion: saved?.promotion ?? "",
      daysPresent: String(saved?.daysPresent ?? present),
      remark: saved?.remark ?? "",
      teacherRemarks: teacherText || autoTeacherRemark(average),
      teacherAuto: !teacherText,
      headteacherRemarks: headText || autoHeadteacherRemark(average, present, totalDays),
      headAuto: !headText,
    };
  }

  useEffect(() => {
    const next: Record<string, ConductDraft> = {};
    for (const pupil of pupils) next[pupil.id] = makeDraft(pupil);
    setDrafts(next);
    setSelectedId((prev) => (next[prev] ? prev : pupils[0]?.id ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pupils, term, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(pupils.length / perPage));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * perPage;
  const pageRows = pupils.slice(start, start + perPage);
  const selected = pupils.find((p) => p.id === selectedId);
  const selectedDraft = selected ? drafts[selected.id] ?? BLANK_DRAFT : undefined;

  function patchDraft(studentId: string, patch: Partial<ConductDraft>) {
    setDrafts((current) => ({
      ...current,
      [studentId]: { ...(current[studentId] ?? BLANK_DRAFT), ...patch },
    }));
  }

  function recordFor(studentId: string): ConductAssessment {
    const draft = drafts[studentId] ?? BLANK_DRAFT;
    const days = Math.min(totalDays, Math.max(0, parseInt(draft.daysPresent, 10) || 0));
    return {
      studentId,
      term,
      conduct: draft.conduct,
      conductComment: draft.conductComment.trim(),
      interest: draft.interest,
      promotion: draft.promotion,
      daysPresent: days,
      remark: draft.remark,
      teacherRemarks: draft.teacherAuto ? "" : draft.teacherRemarks.trim(),
      headteacherRemarks: draft.headAuto ? "" : draft.headteacherRemarks.trim(),
      moralValues: assessmentFor(db, studentId, term)?.moralValues,
      updatedAt: new Date().toISOString(),
    };
  }

  function saveStudent(studentId: string) {
    const pupil = pupils.find((p) => p.id === studentId);
    if (!pupil) return;
    update((current) => upsertAssessments(current, [recordFor(studentId)]));
    setMessage(`${pupil.name} saved.`);
  }

  function savePage() {
    const list = pageRows.filter((pupil) => drafts[pupil.id]);
    if (!list.length) return;
    const records = list.map((pupil) => recordFor(pupil.id));
    update((current) => upsertAssessments(current, records));
    setMessage(`${list.length} students saved.`);
  }

  function restoreTeacher(studentId: string) {
    const pupil = pupils.find((p) => p.id === studentId);
    if (!pupil) return;
    patchDraft(studentId, {
      teacherRemarks: autoTeacherRemark(studentTermAverage(db, pupil, term)),
      teacherAuto: true,
    });
  }

  function restoreHead(studentId: string) {
    const pupil = pupils.find((p) => p.id === studentId);
    if (!pupil) return;
    const present = Math.max(0, parseInt(drafts[studentId]?.daysPresent ?? "0", 10) || 0);
    patchDraft(studentId, {
      headteacherRemarks: autoHeadteacherRemark(studentTermAverage(db, pupil, term), present, totalDays),
      headAuto: true,
    });
  }

  /** Days present from the attendance register, capped at the term total. */
  function registerDays(studentId: string): number {
    return Math.min(totalDays, attendanceDaysPresent(db, studentId));
  }

  function applyFill(studentId: string, fill: ReportAIFill, registerPresent?: number) {
    patchDraft(studentId, {
      conduct: fill.conduct,
      conductComment: fill.conductComment,
      interest: fill.interest,
      remark: fill.remark,
      teacherRemarks: fill.teacherRemarks,
      teacherAuto: false,
      headteacherRemarks: fill.headteacherRemarks,
      headAuto: false,
      ...(registerPresent && registerPresent > 0 ? { daysPresent: String(registerPresent) } : {}),
    });
  }

  function fillAttendanceFromRegister(studentId: string) {
    const pupil = pupils.find((item) => item.id === studentId);
    if (!pupil) return;
    const days = registerDays(studentId);
    if (days <= 0) {
      setMessage(`${pupil.name} has no attendance register records yet.`);
      return;
    }
    patchDraft(studentId, { daysPresent: String(days) });
    setMessage(`${pupil.name}: ${days} days present filled from the attendance register. Save to keep it.`);
  }

  async function aiFillSelected() {
    if (!selected) return;
    setAiBusy(selected.id);
    const draft = drafts[selected.id] ?? BLANK_DRAFT;
    const present = Math.min(totalDays, Math.max(0, parseInt(draft.daysPresent, 10) || 0));
    const register = registerDays(selected.id);
    const fill = await generateReportFill({
      db,
      student: selected,
      term,
      user: user!,
      presentDays: register > 0 ? register : present,
      totalDays,
    });
    applyFill(selected.id, fill, register > 0 ? register : undefined);
    setAiBusy("");
    const engine = fill.source === "live" ? "live AI" : "built-in AI";
    const warning = fill.liveError ? ` Live AI failed: ${fill.liveError}` : "";
    setMessage(`${selected.name}: conduct, interest and remarks${register > 0 ? " and attendance" : ""} filled with ${engine}. Check the fields, then save.${warning}`);
  }

  function aiFillPage() {
    if (!pageRows.length) return;
    let next = { ...drafts };
    let count = 0;
    let attendanceCount = 0;
    for (const pupil of pageRows) {
      const draft = next[pupil.id] ?? BLANK_DRAFT;
      const present = Math.min(totalDays, Math.max(0, parseInt(draft.daysPresent, 10) || 0));
      const register = registerDays(pupil.id);
      const fill = offlineReportFill({
        db,
        student: pupil,
        term,
        presentDays: register > 0 ? register : present,
        totalDays,
      });
      if (register > 0) attendanceCount += 1;
      next = {
        ...next,
        [pupil.id]: {
          ...draft,
          conduct: fill.conduct,
          conductComment: fill.conductComment,
          interest: fill.interest,
          remark: fill.remark,
          teacherRemarks: fill.teacherRemarks,
          teacherAuto: false,
          headteacherRemarks: fill.headteacherRemarks,
          headAuto: false,
          ...(register > 0 ? { daysPresent: String(register) } : {}),
        },
      };
      count += 1;
    }
    setDrafts(next);
    setMessage(`Built-in AI filled ${count} students${attendanceCount ? ` and attendance for ${attendanceCount}` : ""}. Check the fields, then click Save All.`);
  }

  async function aiWriteNote() {
    if (!form.studentId) return;
    setNoteBusy(true);
    setNoteMsg("");
    const result = await draftConductNote(db, user!, {
      studentId: form.studentId,
      category: form.category,
      kind: form.kind,
    });
    setForm((current) => ({ ...current, note: result.value.note }));
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setNoteMsg(`Note written with ${engine}. Check it before you save.${warning}`);
    setNoteBusy(false);
  }

  function saveDates() {
    update((current) =>
      saveTermDates(current, {
        term,
        vacationDate: dates.vacationDate.trim(),
        nextTermDate: dates.nextTermDate.trim(),
        totalSchoolDays: totalDays,
      })
    );
    setDates((current) => ({ ...current, totalSchoolDays: String(totalDays) }));
    // Automatic headteacher remarks follow the new total school days. Written remarks stay as typed.
    setDrafts((current) => {
      const next: Record<string, ConductDraft> = {};
      for (const pupil of pupils) {
        const draft = current[pupil.id];
        if (!draft) continue;
        const present = Math.max(0, parseInt(draft.daysPresent, 10) || 0);
        next[pupil.id] = draft.headAuto
          ? { ...draft, headteacherRemarks: autoHeadteacherRemark(studentTermAverage(db, pupil, term), present, totalDays) }
          : draft;
      }
      return Object.keys(next).length ? next : current;
    });
    setMessage(`Term ${term} dates saved.`);
  }

  function openMoral() {
    const id = selectedId || pupils[0]?.id || "";
    setMoralStudentId(id);
    setMoralDraft(assessmentFor(db, id, term)?.moralValues ?? {});
    setMoralOpen(true);
  }

  function changeMoralStudent(id: string) {
    setMoralStudentId(id);
    setMoralDraft(assessmentFor(db, id, term)?.moralValues ?? {});
  }

  function saveMoral() {
    const pupil = pupils.find((p) => p.id === moralStudentId);
    if (!pupil) return;
    const prior = assessmentFor(db, pupil.id, term);
    const base: ConductAssessment = prior ?? {
      studentId: pupil.id,
      term,
      conduct: "",
      interest: "",
      promotion: "",
      daysPresent: attendanceDaysPresent(db, pupil.id),
      remark: "",
      teacherRemarks: "",
      headteacherRemarks: "",
    };
    update((current) =>
      upsertAssessments(current, [{ ...base, moralValues: { ...moralDraft }, updatedAt: new Date().toISOString() }])
    );
    setMoralOpen(false);
    setMessage(`${pupil.name} moral values saved.`);
  }

  function saveLog() {
    if (!form.studentId || !form.note.trim()) {
      setError("Choose a pupil and write a note.");
      return;
    }
    setError("");
    const kind = conductKind(form.category);
    update((current) => ({
      ...current,
      conduct: [
        ...current.conduct,
        {
          id: newId("c"),
          studentId: form.studentId,
          date: todayISO(),
          kind,
          category: form.category,
          note: form.note.trim(),
          points: kind === "positive" ? 2 : -1,
        },
      ],
    }));
    setOpen(false);
    setForm({ ...form, note: "" });
  }

  return (
    <>
      <PageHead
        title="Conduct Management"
        subtitle="Termly conduct, interest, promotion, attendance and remarks for Basic and SHS."
        actions={canAdd ? <button className="btn btn-primary" onClick={() => { setForm({ ...form, studentId: pupils[0]?.id ?? "" }); setError(""); setNoteMsg(""); setOpen(true); }}>Record conduct</button> : undefined}
      />

      {message ? <div className="alert alert-info" style={{ marginBottom: 14 }}>{message}</div> : null}

      <Card style={{ marginBottom: 16 }}>
        <div className="card-body">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20 }}>Class Information</h2>
              <div className="muted">{classNameById(db, classId, "No class")} - Working Term: Term {term}, {academicYear}</div>
            </div>
            <button className="btn" type="button" onClick={openMoral} disabled={!pupils.length}>Moral Values Assessment</button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
            <Field label="Select Class">
              <select
                value={classId}
                onChange={(e) => { setClassId(e.target.value); setPage(1); setBulk(false); setMessage(""); }}
              >
                <ClassOptions classes={classes} />
              </select>
            </Field>
            <Field label="Term (working term)">
              <select value={term} disabled>
                <option value={term}>Term {term}</option>
              </select>
            </Field>
            <Field label="Academic Year (working term)">
              <input value={academicYear} readOnly />
            </Field>
          </div>

          <div className="divider" />

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
            <strong>Optional: Term Dates</strong>
            <button className="btn btn-sm" type="button" onClick={saveDates}>Save Term Dates</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            <Field label="Vacation Date">
              <input type="text" placeholder="dd/mm/yyyy" value={dates.vacationDate} onChange={(e) => setDates({ ...dates, vacationDate: e.target.value })} />
            </Field>
            <Field label="Next Term Begins">
              <input type="text" placeholder="dd/mm/yyyy" value={dates.nextTermDate} onChange={(e) => setDates({ ...dates, nextTermDate: e.target.value })} />
            </Field>
            <Field label="Total School Days">
              <input
                type="number"
                min={1}
                max={365}
                value={dates.totalSchoolDays}
                onChange={(e) => setDates({ ...dates, totalSchoolDays: e.target.value.replace(/[^0-9]/g, "") })}
              />
            </Field>
          </div>
          <p className="muted" style={{ margin: "8px 0 0" }}>These dates will appear on report cards. Saving is optional.</p>
        </div>
      </Card>

      {selected && selectedDraft ? (
        <Card style={{ marginBottom: 16 }}>
          <div className="card-body">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20 }}>{selected.name}</h2>
                <div className="muted">{classNameById(db, classId)} · Term {term} · {academicYear}</div>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  className="btn"
                  type="button"
                  title="Fill conduct, interest, remarks and attendance from this pupil's SBA marks, exam marks, raw scores, attendance register and records. Runs only when you click."
                  onClick={() => void aiFillSelected()}
                  disabled={aiBusy === selected.id}
                >
                  {aiBusy === selected.id ? "Generating…" : "Fill with AI"}
                </button>
                <button className="btn btn-primary" type="button" onClick={() => saveStudent(selected.id)}>Save</button>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
              <Field label="Conduct">
                <select value={selectedDraft.conduct} onChange={(e) => patchDraft(selected.id, { conduct: e.target.value })}>
                  <option value="">Select conduct</option>
                  {CONDUCT_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.options.map((option) => <option key={option}>{option}</option>)}
                    </optgroup>
                  ))}
                  {selectedDraft.conduct && !CONDUCT_GROUPS.some((group) => group.options.includes(selectedDraft.conduct)) ? <option>{selectedDraft.conduct}</option> : null}
                </select>
              </Field>
              <Field label="Interest">
                <MultiPick
                  groups={INTEREST_GROUPS}
                  value={selectedDraft.interest}
                  onChange={(value) => patchDraft(selected.id, { interest: value })}
                  placeholder="Select interest (one or more)"
                  extra={interestExtras}
                />
              </Field>
              <Field label="Promotion">
                <select value={selectedDraft.promotion} onChange={(e) => patchDraft(selected.id, { promotion: e.target.value })}>
                  <option value="">Select</option>
                  {withOption(PROMOTION_OPTIONS, selectedDraft.promotion).map((option) => <option key={option}>{option}</option>)}
                </select>
              </Field>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginTop: 12 }}>
              <Field label={`Days Present / ${totalDays}`}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    type="number"
                    min={0}
                    max={totalDays}
                    style={{ flex: 1, minWidth: 70 }}
                    value={selectedDraft.daysPresent}
                    onChange={(e) => patchDraft(selected.id, { daysPresent: e.target.value.replace(/[^0-9]/g, "") })}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ whiteSpace: "nowrap" }}
                    title="Fill days present from this pupil's attendance register. Runs only when you click."
                    onClick={() => fillAttendanceFromRegister(selected.id)}
                  >
                    AI Fill Attendance
                  </button>
                </div>
              </Field>
              <Field label="Remarks">
                <RemarkSelect value={selectedDraft.remark} onChange={(value) => patchDraft(selected.id, { remark: value })} />
              </Field>
            </div>

            <div style={{ marginTop: 12 }}>
              <Field label="Teacher's Comment on Conduct (optional)">
                <input
                  value={selectedDraft.conductComment}
                  placeholder="Optional short comment shown under Conduct on the report sheet"
                  onChange={(e) => patchDraft(selected.id, { conductComment: e.target.value })}
                />
              </Field>
            </div>

            <div style={{ marginTop: 12 }}>
              <Field label="Teacher Remarks">
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    value={selectedDraft.teacherRemarks}
                    onChange={(e) => patchDraft(selected.id, { teacherRemarks: e.target.value, teacherAuto: false })}
                  />
                  <button type="button" className="icon-btn" aria-label="Clear teacher remarks" title="Use automatic remark" onClick={() => restoreTeacher(selected.id)}>×</button>
                </div>
              </Field>
              <p className="muted" style={{ margin: "6px 0" }}>Empty teacher and headteacher remarks follow complete raw marks automatically. A written remark stays unchanged.</p>
              <button className="btn btn-sm" type="button" onClick={() => restoreTeacher(selected.id)}>Restore automatic teacher remark</button>
            </div>

            <div style={{ marginTop: 12 }}>
              <Field label="Headteacher Remarks">
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    value={selectedDraft.headteacherRemarks}
                    onChange={(e) => patchDraft(selected.id, { headteacherRemarks: e.target.value, headAuto: false })}
                  />
                  <button type="button" className="icon-btn" aria-label="Clear headteacher remarks" title="Use automatic remark" onClick={() => restoreHead(selected.id)}>×</button>
                </div>
              </Field>
              <button className="btn btn-sm" type="button" style={{ marginTop: 6 }} onClick={() => restoreHead(selected.id)}>Restore automatic headteacher remark</button>
            </div>
            <p className="muted" style={{ margin: "10px 0 0" }}>
              AI runs only when you click Fill with AI, Fill Page with AI or AI Fill Attendance. It never fills fields by itself and never saves. Fill with AI reads this pupil's SBA marks, exam marks, raw scores (class tests, group work, project, CATs), attendance register, behaviour records and clubs. It also fills Days Present from the attendance register. It uses live AI when connected in Shacomputec AI; otherwise it uses the built-in generator. Check all text before you save.
            </p>
          </div>
        </Card>
      ) : null}

      <Card style={{ marginBottom: 16 }}>
        <div className="card-head">
          <h3>{bulk ? "Bulk Conduct Entry" : "Class Conduct List"}</h3>
          <div className="actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-sm" type="button" onClick={() => setBulk((value) => !value)} disabled={!pupils.length}>
              {bulk ? "Close Bulk Entry" : "Bulk Conduct Entry"}
            </button>
            <button className="btn btn-sm" type="button" onClick={() => { setReloadKey((value) => value + 1); setMessage("Saved data loaded."); }}>
              Reload Saved Data
            </button>
          </div>
        </div>

        {pupils.length === 0 ? (
          <Empty text="No students in this class." />
        ) : bulk ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Student</th><th>Conduct</th><th>Interest</th><th>Promotion</th><th>Days Present / {totalDays}</th><th>Remarks</th></tr>
              </thead>
              <tbody>
                {pageRows.map((pupil) => {
                  const draft = drafts[pupil.id] ?? BLANK_DRAFT;
                  return (
                    <tr key={pupil.id}>
                      <td>{pupil.name}</td>
                      <td style={{ minWidth: 190 }}>
                        <select value={draft.conduct} onChange={(e) => patchDraft(pupil.id, { conduct: e.target.value })} aria-label={`Conduct for ${pupil.name}`}>
                          <option value="">Select conduct</option>
                          {CONDUCT_GROUPS.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                              {group.options.map((option) => <option key={option}>{option}</option>)}
                            </optgroup>
                          ))}
                          {draft.conduct && !CONDUCT_GROUPS.some((group) => group.options.includes(draft.conduct)) ? <option>{draft.conduct}</option> : null}
                        </select>
                      </td>
                      <td style={{ minWidth: 190 }}>
                        <select value={draft.interest} onChange={(e) => patchDraft(pupil.id, { interest: e.target.value })} aria-label={`Interest for ${pupil.name}`}>
                          <option value="">Select interest</option>
                          {INTEREST_GROUPS.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                              {group.options.map((option) => <option key={option}>{option}</option>)}
                            </optgroup>
                          ))}
                          {[...interestExtras, draft.interest].filter((option) => option && !INTEREST_GROUPS.some((group) => group.options.includes(option))).filter((option, index, list) => list.indexOf(option) === index).map((option) => (
                            <option key={option}>{option}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select value={draft.promotion} onChange={(e) => patchDraft(pupil.id, { promotion: e.target.value })}>
                          <option value="">Select</option>
                          {withOption(PROMOTION_OPTIONS, draft.promotion).map((option) => <option key={option}>{option}</option>)}
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={totalDays}
                          style={{ width: 90 }}
                          value={draft.daysPresent}
                          onChange={(e) => patchDraft(pupil.id, { daysPresent: e.target.value.replace(/[^0-9]/g, "") })}
                        />
                      </td>
                      <td style={{ minWidth: 190 }}>
                        <RemarkSelect value={draft.remark} onChange={(value) => patchDraft(pupil.id, { remark: value })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Student</th><th>Conduct</th><th>Interest</th><th>Promotion</th><th className="num">Days Present</th><th>Remarks</th><th></th></tr>
              </thead>
              <tbody>
                {pageRows.map((pupil) => {
                  const draft = drafts[pupil.id] ?? BLANK_DRAFT;
                  return (
                    <tr key={pupil.id} style={pupil.id === selectedId ? { background: "var(--accent-soft)" } : undefined}>
                      <td>
                        <button
                          type="button"
                          onClick={() => setSelectedId(pupil.id)}
                          style={{ background: "none", border: 0, padding: 0, color: "var(--accent)", fontWeight: 600, cursor: "pointer", font: "inherit" }}
                        >
                          {pupil.name}
                        </button>
                      </td>
                      <td>{draft.conduct || "—"}</td>
                      <td>{draft.interest || "—"}</td>
                      <td>{draft.promotion || "—"}</td>
                      <td className="num">{draft.daysPresent || "0"} / {totalDays}</td>
                      <td>{draft.remark || "—"}</td>
                      <td><button className="btn btn-sm" type="button" onClick={() => setSelectedId(pupil.id)}>Edit</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pupils.length > 0 ? (
          <div className="card-body" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", paddingTop: 10 }}>
            <span className="muted">Showing {start + 1} to {Math.min(start + perPage, pupils.length)} of {pupils.length} students</span>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {bulk ? (
                <>
                  <button className="btn btn-sm" type="button" title="Fill conduct, interest, remarks and attendance for the pupils on this page. Runs only when you click." onClick={aiFillPage} disabled={!pageRows.length}>Fill Page with AI</button>
                  <button className="btn btn-primary btn-sm" type="button" onClick={savePage}>Save All ({pageRows.length})</button>
                </>
              ) : null}
              <label className="muted">Per page:</label>
              <select value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }} style={{ width: "auto" }}>
                {[10, 20, 50].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
              <button className="btn btn-sm" type="button" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Prev</button>
              <span>{safePage} / {totalPages}</span>
              <button className="btn btn-sm" type="button" disabled={safePage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Next</button>
            </div>
          </div>
        ) : null}
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Behaviour log" action={<span className="muted">Good conduct adds 2 points. A concern takes 1 point away.</span>} />
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="muted">
            {plural(logs.length, "record")} · {plural(pupils.filter((p) => conductPoints(db, p.id) > 0).length, "pupil")} with a positive record
          </div>
        </div>
        {logs.length === 0 ? <Empty text="No conduct records for this class." /> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Student</th><th>Type</th><th>Category</th><th>Note</th><th className="num">Points</th></tr>
              </thead>
              <tbody>
                {logs.map((c) => (
                  <tr key={c.id}>
                    <td>{new Date(c.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                    <td>{db.students.find((s) => s.id === c.studentId)?.name}</td>
                    <td><Badge tone={c.kind === "positive" ? "green" : "red"}>{c.kind === "positive" ? "Good" : "Concern"}</Badge></td>
                    <td>{c.category}</td>
                    <td>{c.note}</td>
                    <td className="num">{c.points > 0 ? `+${c.points}` : c.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Pupil conduct score" action={<span className="muted">All records, all dates</span>} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Student</th><th>Positive records</th><th>Concerns</th><th className="num">Score</th></tr></thead>
            <tbody>
              {pupils.map((p) => {
                const list = db.conduct.filter((c) => c.studentId === p.id);
                return (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{list.filter((c) => c.kind === "positive").length}</td>
                    <td>{list.filter((c) => c.kind === "concern").length}</td>
                    <td className="num"><Badge tone={conductPoints(db, p.id) >= 0 ? "green" : "red"}>{conductPoints(db, p.id)}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {moralOpen ? (
        <Modal
          title="Moral Values Assessment"
          onClose={() => setMoralOpen(false)}
          footer={<><button className="btn" type="button" onClick={() => setMoralOpen(false)}>Cancel</button><button className="btn btn-primary" type="button" onClick={saveMoral}>Save moral values</button></>}
        >
          <Field label="Student">
            <select value={moralStudentId} onChange={(e) => changeMoralStudent(e.target.value)}>
              {pupils.map((pupil) => <option key={pupil.id} value={pupil.id}>{pupil.name}</option>)}
            </select>
          </Field>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginTop: 12 }}>
            {MORAL_VALUES.map((value) => (
              <Field key={value} label={value}>
                <select value={moralDraft[value] ?? ""} onChange={(e) => setMoralDraft({ ...moralDraft, [value]: e.target.value })}>
                  <option value="">Select</option>
                  {MORAL_RATINGS.map((rating) => <option key={rating}>{rating}</option>)}
                </select>
              </Field>
            ))}
          </div>
        </Modal>
      ) : null}

      {open ? (
        <Modal title="Record conduct" error={error} onClose={() => { setOpen(false); setError(""); setNoteMsg(""); }} footer={<><button className="btn" onClick={() => { setOpen(false); setNoteMsg(""); }}>Cancel</button><button className="btn btn-primary" onClick={saveLog}>Save record</button></>}>
          <Field label="Student">
            <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
              {pupils.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Category" hint="A good category adds 2 points. Every other category takes 1 point away.">
            <select
              value={form.category}
              onChange={(e) => {
                const category = e.target.value;
                setForm({ ...form, category, kind: conductKind(category) });
              }}
            >
              {["Helping others", "Answering questions", "Neat work", "Late to class", "Homework not done", "Uniform", "Fighting", "Noise making"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Note">
            <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <textarea rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} style={{ flex: 1 }} />
              <button
                type="button"
                className="btn btn-sm"
                style={{ whiteSpace: "nowrap" }}
                disabled={noteBusy || !form.studentId}
                title="Write a short note from the pupil's record, category and type. Runs only when you click."
                onClick={() => void aiWriteNote()}
              >
                {noteBusy ? "Writing…" : "AI Write"}
              </button>
            </div>
          </Field>
          {noteMsg ? <div className="alert alert-info" style={{ marginBottom: 0 }}>{noteMsg}</div> : null}
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- SBA ---------------- */

type SBARow = { t1: string; t2: string; group: string; project: string; exam: string };

const EMPTY_ROW: SBARow = { t1: "", t2: "", group: "", project: "", exam: "" };

/** Marks 0 to the maximum, for the drop-down lists. */
function marks(max: number): number[] {
  return Array.from({ length: max + 1 }, (_, index) => index);
}

function rowTotal(row: SBARow): { sba: number; sba50: number; exam50: number; total: number } {
  const n = (v: string) => (v === "" ? 0 : Number(v));
  const sba = n(row.t1) + n(row.t2) + n(row.group) + n(row.project);
  const sba50 = Math.round(sba * 0.5 * 10) / 10;
  const exam50 = Math.round(n(row.exam) * 0.5 * 10) / 10;
  return { sba, sba50, exam50, total: Math.round((sba50 + exam50) * 10) / 10 };
}

export function SBAEntry() {
  const { portalLevel } = useStore();
  return portalLevel === "shs" ? <SHSSBA /> : <BasicSBAEntry />;
}

/** Basic School SBA entry. SHS uses the configured termly SBA/IAS page. */
function BasicSBAEntry() {
  const { db, user, update } = useStore();
  const classes = teacherClasses(db, user!).filter((c) => c.level !== "KG");
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const subjects = useMemo(() => teacherSubjectsForClass(db, user!, classId), [db, classId, user]);
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? "");
  const [term, setTerm] = useState(db.school.term);
  const pupils = useMemo(() => (classId ? studentsInClass(db, classId) : []), [db, classId]);
  const [rows, setRows] = useState<Record<string, SBARow>>({});
  const [touched, setTouched] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  const [readOnly, setReadOnly] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteWord, setDeleteWord] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const locked = term !== db.school.term;

  function loadSaved() {
    const next: Record<string, SBARow> = {};
    for (const p of pupils) {
      const parts = sbaParts(db, p.id, subjectId, term);
      const savedRecord = db.sba.find((s) => s.studentId === p.id && s.subjectId === subjectId && s.term === term);
      const single = scoreOf(db, p.id, subjectId, term);
      next[p.id] = savedRecord
        ? {
            t1: String(parts.test1),
            t2: String(parts.test2),
            group: String(parts.group),
            project: String(parts.project),
            exam: String(parts.exam),
          }
        : // No SBA record yet. Show the mark that is already on the report sheet.
          { ...EMPTY_ROW, exam: single === undefined ? "" : String(single) };
    }
    setRows(next);
    setTouched([]);
    setSaved(false);
  }

  const singleMarked = pupils.some((p) => scoreOf(db, p.id, subjectId, term) !== undefined);

  useEffect(() => {
    const first = subjects[0]?.id ?? "";
    if (!subjects.some((s) => s.id === subjectId) && first !== subjectId) {
      setSubjectId(first);
      return;
    }
    loadSaved();
    setMessage("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId, subjectId, term, pupils.length]);

  function setCell(studentId: string, key: keyof SBARow, value: string) {
    const max = key === "t1" || key === "t2" ? 20 : key === "group" ? 40 : key === "project" ? 20 : 100;
    const clean = value === "" ? "" : String(Math.max(0, Math.min(max, Number(value))));
    setRows({ ...rows, [studentId]: { ...(rows[studentId] ?? EMPTY_ROW), [key]: clean } });
    if (!touched.includes(studentId)) setTouched([...touched, studentId]);
    setSaved(false);
  }

  function save() {
    if (locked) {
      setMessage("TERM_ENTRY_CLOSED: this term is locked. Ask a Super Admin for a Term Score Exemption.");
      return;
    }
    // Save only the rows the teacher changed. An untouched pupil keeps the mark on the report sheet.
    update((current) => {
      const ids = new Set(pupils.map((p) => p.id));
      const changed = new Set(touched);
      const kept = current.sba.filter((s) => !(s.subjectId === subjectId && s.term === term && ids.has(s.studentId) && changed.has(s.studentId)));
      const fresh = pupils
        .filter((p) => {
          if (!changed.has(p.id)) return false;
          const row = rows[p.id];
          return Boolean(row) && Object.values(row).some((v) => v !== "");
        })
        .map((p) => {
          const row = rows[p.id];
          const n = (v: string) => (v === "" ? 0 : Number(v));
          const classScore = n(row.t1) + n(row.t2) + n(row.group) + n(row.project);
          return {
            studentId: p.id,
            subjectId,
            term,
            classScore,
            examScore: n(row.exam),
            test1: n(row.t1),
            test2: n(row.t2),
            group: n(row.group),
            project: n(row.project),
          };
        });
      return { ...current, sba: [...kept, ...fresh] };
    });
    setSaved(true);
    setMessage("SBA marks saved for this class and subject.");
  }

  function removeRow(studentId: string) {
    if (locked) {
      setMessage("TERM_ENTRY_CLOSED: this term is locked. Ask a Super Admin for a Term Score Exemption.");
      return;
    }
    if (!window.confirm("Remove this student's entry for this subject?")) return;
    update((current) => ({
      ...current,
      sba: current.sba.filter((s) => !(s.studentId === studentId && s.subjectId === subjectId && s.term === term)),
    }));
    setRows({ ...rows, [studentId]: { ...EMPTY_ROW, exam: rows[studentId]?.exam ?? "" } });
    setTouched(touched.filter((id) => id !== studentId));
    setMessage("The entry was removed from this class.");
  }

  function removeSubject() {
    if (locked) {
      setDeleteOpen(false);
      setMessage("TERM_ENTRY_CLOSED: this term is locked. Ask a Super Admin for a Term Score Exemption.");
      return;
    }
    const ids = new Set(pupils.map((p) => p.id));
    update((current) => ({
      ...current,
      sba: current.sba.filter((s) => !(s.subjectId === subjectId && s.term === term && ids.has(s.studentId))),
    }));
    setDeleteOpen(false);
    setDeleteWord("");
    setMessage("The subject was removed from this class for the term.");
    loadSaved();
  }

  function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const next = { ...rows };
      const loaded: string[] = [];
      let count = 0;
      for (const line of text.split(/\r?\n/)) {
        const cells = line.split(",").map((c) => c.trim());
        if (cells.length < 6) continue;
        const pupil = pupils.find(
          (p) => p.admissionNo.toLowerCase() === cells[0].toLowerCase() || p.name.toLowerCase() === cells[0].toLowerCase()
        );
        if (!pupil) continue;
        const cleanCell = (raw: string, max: number) => {
          if (raw === "") return "";
          const n = Number(raw);
          return Number.isFinite(n) ? String(Math.max(0, Math.min(max, Math.floor(n)))) : "";
        };
        next[pupil.id] = {
          t1: cleanCell(cells[1], 20),
          t2: cleanCell(cells[2], 20),
          group: cleanCell(cells[3], 40),
          project: cleanCell(cells[4], 20),
          exam: cleanCell(cells[5], 100),
        };
        loaded.push(pupil.id);
        count += 1;
      }
      setRows(next);
      setTouched([...new Set([...touched, ...loaded])]);
      setMessage(`${count} row${count === 1 ? "" : "s"} loaded from the file. Check the marks, then save.`);
      if (fileRef.current) fileRef.current.value = "";
    };
    reader.readAsText(file);
  }

  const subjectName = db.subjects.find((s) => s.id === subjectId)?.name ?? "";

  function downloadTemplate() {
    const className = classNameById(db, classId, "Class");
    const safe = (text: string) => text.replace(/[^a-z0-9]+/gi, "-");
    downloadCSV(
      `SBA-template-${safe(className)}-${safe(subjectName)}-Term${term}.csv`,
      ["Admission No", "Test 1 (20)", "Test 2 (20)", "Group Work (40)", "Project (20)", "Exam (100)", "Student name"],
      pupils.map((p) => [p.admissionNo, "", "", "", "", "", p.name])
    );
  }

  return (
    <>
      <PageHead
        title="SBA Scores Entry"
        subtitle="This page fills the report sheet. Enter Test 1 (20), Test 2 (20), Group Work (40), Project (20) and Exam (100) for each pupil."
      />

      <Card style={{ marginBottom: 16 }}>
        <CardHead title="How to enter marks" />
        <div className="card-body">
          <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
            <li>Choose the class, the subject and the term.</li>
            <li>Pick four SBA marks for each pupil from the drop-down lists: Test 1 out of 20, Test 2 out of 20, Group Work out of 40, Project out of 20.</li>
            <li>Pick the exam mark out of 100.</li>
            <li>The page works out SBA, SBA 50%, Exam 50%, Total and Grade. You do not type these.</li>
            <li>Click <b>Save SBA</b>.</li>
          </ol>
          <div className="alert alert-info" style={{ marginBottom: 0 }}>
            <b>Example:</b> Test 1 = 15, Test 2 = 10, Group Work = 30, Project = 15. These add up to an SBA of 70 out of 100.
            <br />
            Exam = 80 out of 100. SBA 50% = 35. Exam 50% = 40. Total = 75. Grade = 2.
          </div>
          <p className="muted" style={{ margin: "12px 0 0" }}>
            KG and Nursery classes are not listed here. They sit no SBA paper. Enter their classwork out of 50 and exam out of 50 in <b>Scores Management</b>, and their skills under <b>KG Progress Entry</b>.
          </p>
        </div>
      </Card>

      <Card>
        <div className="card-body" style={{ paddingBottom: 6 }}>
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)} disabled={readOnly}>
                <ClassOptions classes={classes} />
              </select>
            </div>
            <div className="field">
              <label>Subject</label>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} disabled={readOnly}>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Term</label>
              <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
                {[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Read-only view</label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 500, height: 40 }}>
                <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} style={{ width: 16, height: 16, maxWidth: 16 }} />
                Lock the marks
              </label>
            </div>
          </div>

          <div className="actions" style={{ marginBottom: 10 }}>
            <button className="btn" onClick={downloadTemplate}>Download Template</button>
            <button className="btn" onClick={() => fileRef.current?.click()} disabled={readOnly}>Bulk Upload SBA Scores</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={upload} style={{ display: "none" }} />
            <button className="btn" onClick={loadSaved}>Load Saved Scores</button>
            {user?.role !== "teacher" ? (
              <button className="btn btn-danger" onClick={() => setDeleteOpen(true)} disabled={readOnly}>
                Remove this subject from class
              </button>
            ) : null}
            <span className="muted" style={{ alignSelf: "center" }}>
              Saving to: Term {term}, {db.school.academicYear} · {subjectName}
            </span>
            <button className="btn btn-primary" onClick={save} disabled={readOnly || locked} style={{ marginLeft: "auto" }}>
              Save SBA
            </button>
          </div>
          <p className="muted" style={{ margin: "0 0 10px", fontSize: 12.5 }}>
            <b>Delete</b> removes one pupil's entry.
            {user?.role !== "teacher" ? (
              <>
                {" "}
                <b>Remove this subject from class</b> removes the subject for the whole class and asks you to type DELETE.
              </>
            ) : null}
          </p>
          {singleMarked ? (
            <p className="muted" style={{ margin: "0 0 10px", fontSize: 12.5 }}>
              Some pupils already have one mark for this subject and term. The Exam column starts from that mark. Leave it as it is, or
              change it. When you save SBA marks, they replace the single mark on the report sheet.
            </p>
          ) : null}

          {message ? <div className={message.startsWith("TERM_ENTRY_CLOSED") ? "alert alert-error" : "alert alert-info"}>{message}</div> : null}
          {saved && !message ? <div className="alert alert-info">SBA marks saved.</div> : null}

          <div className="table-wrap">
            <table className="sba-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th className="num">Test 1 (20)</th>
                  <th className="num">Test 2 (20)</th>
                  <th className="num">Group Work (40)</th>
                  <th className="num">Project (20)</th>
                  <th className="num">SBA (100)</th>
                  <th className="num">Exam (100)</th>
                  <th className="num">SBA 50%</th>
                  <th className="num">Exam 50%</th>
                  <th className="num">Total</th>
                  <th className="num">Grade</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pupils.map((p) => {
                  const row = rows[p.id] ?? EMPTY_ROW;
                  const hasRecord = db.sba.some((s) => s.studentId === p.id && s.subjectId === subjectId && s.term === term);
                  // A prefilled exam mark alone is not a saved result, so the totals stay blank.
                  const calc = touched.includes(p.id) || hasRecord ? rowTotal(row) : { sba: 0, sba50: 0, exam50: 0, total: 0 };
                  return (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      {(["t1", "t2", "group", "project"] as const).map((key) => (
                        <td key={key} className="num">
                          <select
                            value={row[key]}
                            disabled={readOnly}
                            onChange={(e) => setCell(p.id, key, e.target.value)}
                            style={{ width: 64, padding: "6px 2px" }}
                          >
                            <option value="">—</option>
                            {marks(key === "group" ? 40 : 20).map((mark) => <option key={mark} value={mark}>{mark}</option>)}
                          </select>
                        </td>
                      ))}
                      <td className="num">{calc.sba || "—"}</td>
                      <td className="num">
                        <select
                          value={row.exam}
                          disabled={readOnly}
                          onChange={(e) => setCell(p.id, "exam", e.target.value)}
                          style={{ width: 64, padding: "6px 2px" }}
                        >
                          <option value="">—</option>
                          {marks(100).map((mark) => <option key={mark} value={mark}>{mark}</option>)}
                        </select>
                      </td>
                      <td className="num">{calc.sba50 || "—"}</td>
                      <td className="num">{calc.exam50 || "—"}</td>
                      <td className="num">{calc.total || "—"}</td>
                      <td className="num">{calc.total ? grade(calc.total).grade : "—"}</td>
                      <td className="num">
                        <button className="btn btn-sm btn-danger" onClick={() => removeRow(p.id)} disabled={readOnly} aria-label={`Remove ${p.name}`}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Card>

      {deleteOpen ? (
        <Modal
          title="Remove this subject from class"
          onClose={() => { setDeleteOpen(false); setDeleteWord(""); }}
          footer={
            <>
              <button className="btn" onClick={() => { setDeleteOpen(false); setDeleteWord(""); }}>Cancel</button>
              <button className="btn btn-danger" onClick={removeSubject} disabled={deleteWord !== "DELETE"}>Remove subject</button>
            </>
          }
        >
          <p className="muted" style={{ marginTop: 0 }}>
            This removes {subjectName} for all {plural(pupils.length, "pupil")} in this class for Term {term}. Type DELETE to confirm.
          </p>
          <Field label="Type DELETE to confirm">
            <input value={deleteWord} onChange={(e) => setDeleteWord(e.target.value)} placeholder="DELETE" />
          </Field>
        </Modal>
      ) : null}
    </>
  );
}

/* ---------------- Subject assignments ---------------- */

export function SubjectAssignments() {
  const { db, update } = useStore();
  const [message, setMessage] = useState("");
  const [classId, setClassId] = useState(defaultClassId(db, db.classes));
  const subjects = subjectsForClass(db, classId);
  const className = classNameById(db, classId, "this class");

  // The picks are kept here until the user presses Save.
  const saved = (subjectId: string) =>
    db.assignments.find((a) => a.classId === classId && a.subjectId === subjectId)?.teacherId ?? "";
  const [draft, setDraft] = useState<Record<string, string>>({});

  // Load the saved teachers when the class changes.
  const [loadedFor, setLoadedFor] = useState("");
  if (loadedFor !== classId) {
    const next: Record<string, string> = {};
    for (const s of subjects) next[s.id] = saved(s.id);
    setDraft(next);
    setLoadedFor(classId);
    setMessage("");
  }

  const valueOf = (subjectId: string) => (draft[subjectId] !== undefined ? draft[subjectId] : saved(subjectId));
  const changed = subjects.filter((s) => valueOf(s.id) !== saved(s.id));
  const unassigned = subjects.filter((s) => !valueOf(s.id));

  function discard() {
    const next: Record<string, string> = {};
    for (const s of subjects) next[s.id] = saved(s.id);
    setDraft(next);
    setMessage("Changes discarded.");
  }

  // Give every subject without a teacher to the class teacher. The user still presses Save.
  function fillClassTeacher() {
    const classTeacher = db.classes.find((c) => c.id === classId)?.teacherId;
    if (!classTeacher) return;
    const next = { ...draft };
    for (const s of unassigned) next[s.id] = classTeacher;
    setDraft(next);
    setMessage(`${unassigned.length} ${unassigned.length === 1 ? "subject now has" : "subjects now have"} the class teacher. Press Save assignments to keep it.`);
  }

  function save() {
    if (!changed.length) return;
    update((current) => {
      const keep = current.assignments.filter((a) => a.classId !== classId || !changed.some((s) => s.id === a.subjectId));
      const fresh = changed
        .filter((s) => valueOf(s.id))
        .map((s) => ({ classId, subjectId: s.id, teacherId: valueOf(s.id) }));
      return { ...current, assignments: [...keep, ...fresh] };
    });
    setMessage(
      `Saved ${changed.length} ${changed.length === 1 ? "subject" : "subjects"} for ${className}.`
    );
  }

  return (
    <>
      <PageHead
        title="Subject Assignments"
        subtitle="Choose the teacher for each subject in each class."
        actions={
          <button className="btn btn-primary" onClick={save} disabled={!changed.length}>
            Save assignments{changed.length ? ` (${changed.length})` : ""}
          </button>
        }
      />
      {message ? (
        <div className="alert alert-info" onClick={() => setMessage("")} role="button" style={{ cursor: "pointer" }}>
          {message} <span className="muted">(click to close)</span>
        </div>
      ) : null}
      <Card>
        <CardHead title={className} action={<span className="muted">{plural(subjects.length, "subject")} on the curriculum</span>} />
        <div className="card-body" style={{ paddingBottom: 4 }}>
          <div className="filter-row">
            <div className="field">
              <label>Class</label>
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <ClassOptions classes={db.classes} />
              </select>
            </div>
            <div style={{ marginLeft: "auto", paddingBottom: 4, display: "flex", gap: 8, alignItems: "center" }}>
              {changed.length ? (
                <>
                  <span className="muted">{changed.length} not saved</span>
                  <button className="btn" onClick={discard}>Discard</button>
                  <button className="btn btn-primary" onClick={save}>Save assignments</button>
                </>
              ) : (
                <span className="muted">All changes are saved</span>
              )}
            </div>
          </div>
          {unassigned.length ? (
            <p className="muted" style={{ margin: "0 0 8px" }}>
              No teacher yet for {unassigned.length} {unassigned.length === 1 ? "subject" : "subjects"}:{" "}
              {unassigned.map((s) => s.name).join(", ")}.{" "}
              {db.classes.find((c) => c.id === classId)?.teacherId ? (
                <button className="link" onClick={fillClassTeacher}>Give them to the class teacher</button>
              ) : null}
            </p>
          ) : null}
        </div>
        {subjects.length === 0 ? (
          <Empty text="This class has no subject on the curriculum yet. Add the subjects in Admin Settings." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Subject</th><th style={{ width: 320 }}>Teacher</th><th style={{ width: 90 }}>Saved</th></tr>
              </thead>
              <tbody>
                {subjects.map((s) => {
                  const value = valueOf(s.id);
                  const isChanged = value !== saved(s.id);
                  return (
                    <tr key={s.id}>
                      <td style={{ fontWeight: 600 }}>{s.name}</td>
                      <td>
                        <select
                          value={value}
                          onChange={(e) => setDraft({ ...draft, [s.id]: e.target.value })}
                          style={{ minWidth: 200 }}
                          aria-label={`Teacher for ${s.name}`}
                        >
                          <option value="">Not assigned</option>
                          {db.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                      </td>
                      <td>
                        {isChanged ? (
                          <Badge tone="amber">Not saved</Badge>
                        ) : value ? (
                          <Badge tone="green">Saved</Badge>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

/* ---------------- KG progress ---------------- */

export function KGProgress() {
  const { db, update } = useStore();
  const kgClasses = db.classes.filter((c) => c.level === "KG");
  const [classId, setClassId] = useState(kgClasses[0]?.id ?? "");
  const pupils = classId ? studentsInClass(db, classId) : [];
  const [message, setMessage] = useState("");

  function setRating(studentId: string, skillId: string, rating: 1 | 2 | 3) {
    update((current) => {
      const rest = current.kgAssessments.filter((k) => !(k.studentId === studentId && k.skillId === skillId && k.term === current.school.term));
      return { ...current, kgAssessments: [...rest, { studentId, skillId, term: current.school.term, rating }] };
    });
    setMessage("Saved.");
  }

  return (
    <>
      <PageHead title="KG Progress Entry" subtitle="Rate each skill: 1 is beginning, 2 is developing, 3 is secure." />
      {message ? <div className="alert alert-info">{message}</div> : null}
      <Card>
        <div className="card-body">
          <div className="filter-row">
            <div className="field"><label>Class</label><select value={classId} onChange={(e) => setClassId(e.target.value)}><ClassOptions classes={kgClasses} /></select></div>
            <div style={{ marginLeft: "auto", paddingBottom: 9 }} className="muted">
              {plural(pupils.length, "pupil")} · {plural(KG_SKILLS.length, "skill")}
            </div>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            These are the skills. The classwork and exam marks for each subject go in <Link to="/scores">Scores Management</Link>.
          </p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Student</th>{KG_SKILLS.map((s) => <th key={s.id}>{s.name}</th>)}</tr></thead>
              <tbody>
                {pupils.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    {KG_SKILLS.map((skill) => {
                      const current = db.kgAssessments.find((k) => k.studentId === p.id && k.skillId === skill.id && k.term === db.school.term)?.rating ?? 1;
                      return (
                        <td key={skill.id}>
                          <select value={current} onChange={(e) => setRating(p.id, skill.id, Number(e.target.value) as 1 | 2 | 3)} style={{ width: 110 }}>
                            <option value={1}>1 Beginning</option>
                            <option value={2}>2 Developing</option>
                            <option value={3}>3 Secure</option>
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </>
  );
}

/* ---------------- BECE results ---------------- */

export function BECEResults() {
  const { db, user, update } = useStore();
  const results = db.bece;
  const [busy, setBusy] = useState(false);
  const [year, setYear] = useState(results[0]?.year ?? new Date().getFullYear());
  const canEdit = user!.role !== "teacher";
  // BECE covers Basic 7-9 subjects only. Show the papers that have a grade.
  const graded = new Set(results.flatMap((r) => r.grades.map((g) => g.subjectId)));
  const jhs = jhsSubjects(db);
  const subjects = graded.size ? jhs.filter((s) => graded.has(s.id)) : jhs;
  // The page shows one year at a time.
  const yearResults = results.filter((r) => r.year === year);
  const passed = yearResults.filter((r) => r.status === "completed").length;
  // A result needs both electives and all four core grades before it has an aggregate.
  const aggregates = yearResults.map((r) => r.aggregate).filter((n) => n > 0);
  const [paperId, setPaperId] = useState(subjects[0]?.id ?? "");
  // The Basic 9 pupils who sit the examination, plus any pupil who already has a
  // result for the chosen year (so an old year can still be corrected).
  const candidateIds = new Set<string>();
  for (const r of results) if (r.year === year) candidateIds.add(r.studentId);
      for (const s of db.students) {
    if (s.active && db.classes.find((c) => c.id === s.classId)?.name.startsWith("Basic 9")) candidateIds.add(s.id);
  }
  const candidates = db.students.filter((s) => candidateIds.has(s.id));
  const mockRows = mockBECERows(db, year);

  const gradeOf = (studentId: string) =>
    results.find((r) => r.studentId === studentId && r.year === year)?.grades.find((g) => g.subjectId === paperId)?.grade ?? 0;

  function setGrade(studentId: string, value: number) {
    update((current) => {
      const existing = current.bece.find((r) => r.studentId === studentId && r.year === year);
      const grades = (existing?.grades ?? []).filter((g) => g.subjectId !== paperId);
      if (value > 0) grades.push({ subjectId: paperId, grade: value });
      const rest = current.bece.filter((r) => !(r.studentId === studentId && r.year === year));
      if (!grades.length) return { ...current, bece: rest };
      // The aggregate is the four core grades plus the two best elective grades.
      // 24 or better is a certificate. Zero means there are not enough grades yet.
      const aggregate = beceAggregateOf(grades) ?? 0;
      const next = { studentId, year, grades, aggregate, status: (aggregate > 0 && aggregate <= 24 ? "completed" : "resit") as "completed" | "resit" };
      return { ...current, bece: [...rest, next] };
    });
  }

  return (
    <>
      <PageHead
        title="BECE Results"
        subtitle="The real WAEC result for Basic 9. Enter the grades from the WAEC slip here. It is not a term mark, and SBA Scores Entry does not change it."
        actions={
          <div className="actions no-print">
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await saveFitPdf("bece-sheet", `BECE-results-${year}.pdf`, "landscape");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Making PDF…" : "Download PDF"}
            </button>
            <button className="btn btn-primary" onClick={printPage}>
              Print
            </button>
          </div>
        }
      />

      {canEdit ? (
        <Card className="no-print" style={{ marginBottom: 16 }}>
          <CardHead title="Enter the real BECE grades" action={<span className="muted">Grade 1 is best, 9 is a fail</span>} />
          <div className="card-body" style={{ paddingBottom: 6 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Choose the year and the paper, then pick each pupil's grade from the WAEC slip. The aggregate and
              the status change as you pick.
            </p>
            <div className="filter-row" style={{ marginBottom: 0 }}>
              <div className="field" style={{ maxWidth: 120 }}>
                <label>Year</label>
                <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
              </div>
              <div className="field">
                <label>Paper</label>
                <select value={paperId} onChange={(e) => setPaperId(e.target.value)}>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th style={{ width: 140 }}>Grade</th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>
                      <select value={gradeOf(p.id)} onChange={(e) => setGrade(p.id, Number(e.target.value))}>
                        <option value={0}>—</option>
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      <div id="bece-sheet">
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Candidates" value={yearResults.length} foot={<span>Pupils with a result, {year}</span>} />
        <Stat label="Full certificate" value={passed} foot={<span>Aggregate 24 or better</span>} />
        <Stat label="Resit" value={aggregates.filter((n) => n > 24).length} foot={<span>Aggregate above 24</span>} />
        <Stat label="Best aggregate" value={aggregates.length ? Math.min(...aggregates) : "—"} foot={<span>Lower is better</span>} />
      </div>
      <Card>
        <CardHead
          title={`BECE ${year}`}
          action={<span className="muted">Agg 4C+2E is the four core grades plus the two best electives · lower is better</span>}
        />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                {subjects.map((s) => <th key={s.id} className="num">{shortSubject(s.name)}</th>)}
                <th className="num">Best 6</th>
                <th className="num">Agg 4C+2E</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {yearResults.map((r) => {
                const student = db.students.find((s) => s.id === r.studentId);
                const gs = r.grades.filter((x) => x.grade > 0);
                const six = gs.map((x) => x.grade).sort((a, b) => a - b).slice(0, 6);
                const bestSix = six.length === 6 ? six.reduce((sum, g) => sum + g, 0) : "—";
                const coreAgg = beceAggregateOf(r.grades) ?? "—";
                return (
                  <tr key={r.studentId}>
                    <td>{student?.name}</td>
                    {subjects.map((s) => {
                      const g = r.grades.find((x) => x.subjectId === s.id)?.grade;
                      return <td key={s.id} className="num">{g ?? "—"}</td>;
                    })}
                    <td className="num">{bestSix}</td>
                    <td className="num">{coreAgg}</td>
                    <td><Badge tone={r.status === "completed" ? "green" : "amber"}>{r.status === "completed" ? "Certificate" : "Resit"}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Mock against the real result" action={<span className="muted">Lower aggregate is better</span>} />
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <p className="muted" style={{ marginTop: 0 }}>
            The mock aggregate comes from the mock scores on the Mock BECE page. The real aggregate comes from
            the grades entered above.
          </p>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th className="num">Mock aggregate</th>
                <th className="num">Real aggregate</th>
                <th className="num">Change</th>
                <th>Reading</th>
              </tr>
            </thead>
            <tbody>
              {mockRows.map((row) => {
                const real = results.find((r) => r.studentId === row.studentId && r.year === year);
                const diff = real && real.aggregate > 0 && row.aggregate > 0 ? row.aggregate - real.aggregate : null;
                return (
                  <tr key={row.studentId}>
                    <td>{db.students.find((s) => s.id === row.studentId)?.name}</td>
                    <td className="num">{row.aggregate || "—"}</td>
                    <td className="num">{real ? real.aggregate : "—"}</td>
                    <td className="num">{diff === null ? "—" : diff === 0 ? "Same" : diff > 0 ? `+${diff}` : String(diff)}</td>
                    <td>
                      {diff === null
                        ? "No real result yet"
                        : diff > 0
                        ? "The real result is better"
                        : diff < 0
                        ? "The mock was better"
                        : "Same aggregate"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <CardHead title="WAEC Grade Distribution" action={<span className="muted">WAEC 2026, reported by Graphic Online</span>} />
        <div className="card-body">
          <p className="muted" style={{ marginTop: 0 }}>
            WAEC ranks all candidates from the highest score to the lowest. Each grade takes a fixed share of the candidates.
            The rank ranges below use the {yearResults.length} candidate{yearResults.length === 1 ? "" : "s"} on this page.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th className="num">Grade</th><th className="num">Share</th><th className="num">Rank range</th><th>Description</th></tr>
              </thead>
              <tbody>
                {waecRankRanges(yearResults.length).map((band) => (
                  <tr key={band.grade}>
                    <td className="num"><span className={`grade-cell g${band.grade}`}>{band.grade}</span></td>
                    <td className="num">Top {band.share}%</td>
                    <td className="num">{yearResults.length ? `${band.from}–${band.to}` : "—"}</td>
                    <td>{band.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ marginBottom: 0, fontSize: 12 }}>
            The shares are fixed. Score cut-offs are not fixed: they follow the marks of each year's candidates.
          </p>
        </div>
      </Card>
      <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- Mock BECE ---------------- */

export function MockBECE() {
  const { db, user, update } = useStore();
  const jhs3 = db.students.filter((s) => s.active && db.classes.find((c) => c.id === s.classId)?.name.startsWith("Basic 9"));
  const term = db.school.term;
  // Mock BECE uses the Basic 7-9 subjects only.
  const subjects = jhsSubjects(db);
  const canEdit = user!.role !== "teacher";
  const [year, setYear] = useState(db.bece[0]?.year ?? new Date().getFullYear());
  const [draft, setDraft] = useState<Record<string, Record<string, string>>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // A mock score wins. If it is not entered, the class mark for the term is used.
  const mockScore = (studentId: string, subjectId: string) =>
    mockScoreOf(db, studentId, subjectId, year) ?? scoreOf(db, studentId, subjectId, term) ?? 0;
  const averageOf = (studentId: string) => {
    const marks = subjects.map((s) => mockScore(studentId, s.id)).filter((n) => n > 0);
    return marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : 0;
  };

  useEffect(() => {
    const next: Record<string, Record<string, string>> = {};
    for (const p of jhs3) {
      const row: Record<string, string> = {};
      for (const s of subjects) {
        const value = mockScoreOf(db, p.id, s.id, year);
        row[s.id] = value === undefined ? "" : String(value);
      }
      next[p.id] = row;
    }
    setDraft(next);
    setSaved(false);
    // Load the saved mock scores when the year, the pupils or the papers change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, jhs3.length, subjects.length]);

  function setMock(studentId: string, subjectId: string, value: string) {
    if (value !== "" && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 100)) return;
    setDraft((current) => ({ ...current, [studentId]: { ...(current[studentId] ?? {}), [subjectId]: value } }));
    setSaved(false);
  }

  function saveMock() {
    update((current) => {
      const ids = new Set(jhs3.map((p) => p.id));
      const kept = (current.mockBece ?? []).filter((m) => !(m.year === year && ids.has(m.studentId)));
      const fresh = jhs3.flatMap((p) =>
        subjects
          .filter((s) => (draft[p.id]?.[s.id] ?? "") !== "")
          .map((s) => ({ studentId: p.id, subjectId: s.id, year, score: Number(draft[p.id][s.id]) }))
      );
      return { ...current, mockBece: [...kept, ...fresh] };
    });
    setSaved(true);
  }

  // WAEC ranks the candidates for each paper on its own. We rank the mock
  // scores the same way, then add the four core grades and the two best electives.
  const rankOf = new Map<string, Map<string, number>>();
  for (const subject of subjects) {
    const scored = jhs3
      .map((p) => ({ id: p.id, score: mockScore(p.id, subject.id) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score);
    rankOf.set(subject.id, new Map(scored.map((row, i) => [row.id, i + 1])));
  }
  const mockGrades = jhs3
    .map((p) => {
      const grades = subjects.map((subject) => {
        const ranks = rankOf.get(subject.id) ?? new Map<string, number>();
        const rank = ranks.get(p.id);
        return { subjectId: subject.id, grade: rank ? waecGrade(rank, ranks.size).grade : null };
      });
      const nums = grades.map((g) => g.grade).filter((g): g is number => g !== null);
      // Best six grades added, and the four cores plus the two best electives.
      const six = nums.slice().sort((a, b) => a - b).slice(0, 6);
      const bestSix = six.length === 6 ? six.reduce((sum, g) => sum + g, 0) : null;
      const coreAgg = beceAggregateOf(grades) ?? 0;
      return { pupil: p, grades, aggregate: coreAgg, bestSix };
    })
    .sort((a, b) => (a.aggregate || 999) - (b.aggregate || 999));

  return (
    <>
      <PageHead
        title="Mock BECE"
        subtitle="A practice BECE for Basic 9. Enter the mock scores here. The page grades them on the WAEC scale. It is not a term report."
        actions={
          <div className="actions no-print">
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await saveFitPdf("mock-bece-sheet", `Mock-BECE-${year}.pdf`, "landscape");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Making PDF…" : "Download PDF"}
            </button>
            <button className="btn btn-primary" onClick={printPage}>
              Print
            </button>
          </div>
        }
      />

      {canEdit ? (
        <Card className="no-print" style={{ marginBottom: 16 }}>
          <CardHead
            title="Enter mock BECE scores"
            action={<span className="muted">{jhs3.length} candidates · each paper is out of 100</span>}
          />
          <div className="card-body" style={{ paddingBottom: 6 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Type each pupil's score for every paper, then click Save. Leave a box empty if the pupil did
              not sit that paper. The tables below change as soon as you save.
            </p>
            <div className="filter-row" style={{ marginBottom: 0 }}>
              <div className="field" style={{ maxWidth: 120 }}>
                <label>Year</label>
                <input type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} />
              </div>
              <div style={{ marginLeft: "auto", paddingBottom: 4 }}>
                <button className="btn btn-primary" onClick={saveMock} disabled={!jhs3.length}>
                  Save mock scores
                </button>
              </div>
            </div>
          </div>
          {saved ? <div className="alert alert-info">Saved. Mock scores stored for all papers.</div> : null}
          <div className="table-wrap">
            <table className="sba-table">
              <thead>
                <tr>
                  <th>Student</th>
                  {subjects.map((s) => (
                    <th key={s.id} className="num">
                      {shortSubject(s.name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {jhs3.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    {subjects.map((s) => (
                      <td key={s.id} className="num">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={draft[p.id]?.[s.id] ?? ""}
                          placeholder="—"
                          onChange={(e) => setMock(p.id, s.id, e.target.value)}
                          style={{ width: 62 }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      <div id="mock-bece-sheet">
      <div className="grid-2 grid" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Paper plan" />
          <div className="card-body">
            <table>
              <thead><tr><th>Paper</th><th>Subject</th><th className="num">Marks</th></tr></thead>
              <tbody>
                {subjects.map((s, i) => (
                  <tr key={s.id}><td>Paper {i + 1}</td><td>{s.name}</td><td className="num">100</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHead title="Readiness" />
          <div className="card-body">
            <p className="muted" style={{ marginTop: 0 }}>Mock average: <b>{jhs3.length ? (jhs3.reduce((sum, p) => sum + averageOf(p.id), 0) / jhs3.length).toFixed(1) : "—"}</b></p>
            <p className="muted">Pupils below 45 need extra classes before the real examination.</p>
            <p className="muted">Registered candidates: {jhs3.length}</p>
            <p className="muted" style={{ marginBottom: 0 }}>
              The mock uses the scores entered on this page. If a pupil has no mock score for a paper, the
              class mark for Term {term} is used.
            </p>
          </div>
        </Card>
      </div>
      <Card>
        <CardHead title={`Mock performance · ${year}`} />
        <div className="table-wrap">
          <table>
            <thead><tr><th>Student</th><th className="num">Average</th><th className="num">BECE grade</th><th className="num">Best subject</th><th className="num">Weakest subject</th><th>Attendance</th><th>Position</th></tr></thead>
            <tbody>
              {[...jhs3]
                .map((p) => ({
                  pupil: p,
                  average: averageOf(p.id),
                  subjects: subjects.map((s) => ({ name: s.name, score: mockScore(p.id, s.id) })),
                }))
                .sort((a, b) => b.average - a.average)
                .map((row, i) => {
                  const band = waecGrade(i + 1, jhs3.length);
                  return (
                  <tr key={row.pupil.id}>
                    <td>{row.pupil.name}</td>
                    <td className="num">{row.average.toFixed(1)}</td>
                    <td className="num"><span className={`grade-cell g${band.grade}`}>{band.grade}</span></td>
                    <td className="num">{shortSubject([...row.subjects].sort((a, b) => b.score - a.score)[0]?.name ?? "")}</td>
                    <td className="num">{shortSubject([...row.subjects].sort((a, b) => a.score - b.score)[0]?.name ?? "")}</td>
                    <td>{attendanceRate(db, [row.pupil.id]).toFixed(0)}%</td>
                    <td>{i + 1}</td>
                  </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card style={{ marginTop: 16 }}>
        <CardHead
          title={`Mock BECE grades · ${year}`}
          action={<span className="muted">WAEC distribution · {jhs3.length} candidate{jhs3.length === 1 ? "" : "s"}</span>}
        />
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <p className="muted" style={{ marginTop: 0 }}>
            WAEC ranks candidates for each paper from the highest score to the lowest. Grade 1 is the top 4%, grade 5 is the middle 20%, and grade 9 is the last 4%.
            Best 6 adds the six best grades. Agg 4C+2E adds the four core grades (English, Mathematics,
            Science, Social Studies) and the two best elective grades. A lower number is better. A pupil
            needs all four core grades and at least two electives before the aggregate shows.
          </p>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                {subjects.map((s) => (
                  <th key={s.id} className="num">{shortSubject(s.name)}</th>
                ))}
                <th className="num">Best 6</th>
                <th className="num">Agg 4C+2E</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {mockGrades.map((row) => (
                <tr key={row.pupil.id}>
                  <td>{row.pupil.name}</td>
                  {row.grades.map((g) => (
                    <td key={g.subjectId} className="num">
                      {g.grade === null ? "—" : <span className={`grade-cell g${g.grade}`}>{g.grade}</span>}
                    </td>
                  ))}
                  <td className="num">{row.bestSix ?? "—"}</td>
                  <td className="num">{row.aggregate || "—"}</td>
                  <td>
                    <Badge tone={row.aggregate && row.aggregate <= 24 ? "green" : "amber"}>
                      {row.aggregate && row.aggregate <= 24 ? "Certificate" : "Resit"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <DeveloperFooter embedded />
      </div>
    </>
  );
}

/* ---------------- Real BECE WAEC grading ---------------- */

export function RealWAECGrading() {
  const { db } = useStore();
  const term = db.school.term;
  const jhs3 = db.students.filter((s) => s.active && db.classes.find((c) => c.id === s.classId)?.name.startsWith("Basic 9"));
  const jhs3Class = db.classes.find((c) => c.name.startsWith("Basic 9"));
  // Only the papers the Basic 9 class studies, in curriculum order.
  const papers = jhs3Class ? subjectsForClass(db, jhs3Class.id) : db.subjects;
  const [size, setSize] = useState("1000");
  // Start on the paper with the most marks, so the sheet has rows at once.
  const [subjectId, setSubjectId] = useState(() => {
    const counts = papers
      .map((s) => ({ id: s.id, n: jhs3.filter((p) => (scoreOf(db, p.id, s.id, term) ?? 0) > 0).length }))
      .sort((a, b) => b.n - a.n);
    return counts[0]?.n ? counts[0].id : papers[0]?.id ?? "";
  });

  // The example size is the number of candidates the user wants to see.
  const exampleSize = Math.max(1, Math.min(100000, Math.floor(Number(size) || 1)));
  const ranges = waecRankRanges(exampleSize);

  const paper = papers.find((s) => s.id === subjectId);
  const marked = jhs3
    .map((p) => ({ pupil: p, score: scoreOf(db, p.id, subjectId, term) ?? 0 }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
  const graded = marked.map((row, i) => ({ ...row, rank: i + 1, band: waecGrade(i + 1, marked.length) }));
  const summary = WAEC_BANDS.map((band) => ({
    ...band,
    got: graded.filter((row) => row.band.grade === band.grade).length,
    expected: Math.round((marked.length * band.share) / 100),
  }));

  return (
    <>
      <PageHead
        title="Real BECE WAEC Grading"
        subtitle="Shows how WAEC gives each grade a share of the candidates, so the grade follows the rank and not a fixed score. It reads marks only; you enter nothing here."
      />

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Basic 9 candidates" value={jhs3.length} foot={<span>On the school roll</span>} />
        <Stat label="Marked in this paper" value={marked.length} foot={<span>{paper?.name ?? "No paper"}</span>} />
        <Stat label="Grade 1" value={graded.filter((row) => row.band.grade === 1).length} foot={<span>Top 4% of the marked pupils</span>} />
        <Stat label="Grade 9" value={graded.filter((row) => row.band.grade === 9).length} foot={<span>Last 4% of the marked pupils</span>} />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <CardHead
          title="How WAEC shares the grades"
          action={<span className="muted">WAEC 2026, reported by Graphic Online</span>}
        />
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <p className="muted" style={{ marginTop: 0 }}>
            WAEC ranks all candidates from the highest score to the lowest. The shares are fixed, but the score cut-offs change every year.
          </p>
          <Field label="Candidates in the example" hint="Change this number to see the rank range for each grade.">
            <input className="input" type="number" min={1} max={100000} value={size} onChange={(e) => setSize(e.target.value)} />
          </Field>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th className="num">Grade</th><th className="num">Share</th><th className="num">Pupils</th><th className="num">Rank range</th><th>Description</th></tr>
            </thead>
            <tbody>
              {ranges.map((band) => (
                <tr key={band.grade}>
                  <td className="num"><span className={`grade-cell g${band.grade}`}>{band.grade}</span></td>
                  <td className="num">{band.share}%</td>
                  <td className="num">{band.to - band.from + 1}</td>
                  <td className="num">{band.from}–{band.to}</td>
                  <td>{band.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHead title={`Grading sheet${paper ? ` · ${paper.name}` : ""}`} action={<span className="muted">Ranked from the highest mock score to the lowest</span>} />
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <Field label="Paper">
            <select className="input" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {papers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th className="num">Rank</th><th>Student</th><th className="num">Mock score</th><th className="num">Grade</th><th>Description</th></tr>
            </thead>
            <tbody>
              {graded.map((row) => (
                <tr key={row.pupil.id}>
                  <td className="num">{row.rank}</td>
                  <td>{row.pupil.name}</td>
                  <td className="num">{row.score.toFixed(1)}</td>
                  <td className="num"><span className={`grade-cell g${row.band.grade}`}>{row.band.grade}</span></td>
                  <td>{row.band.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {graded.length === 0 ? (
          <div className="card-body"><p className="muted" style={{ margin: 0 }}>No Basic 9 pupil has a mock score for this paper yet.</p></div>
        ) : null}
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead title="Shares against the marks on record" action={<span className="muted">{marked.length} marked</span>} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th className="num">Grade</th><th className="num">Share</th><th className="num">Expected pupils</th><th className="num">Pupils graded</th><th>Description</th></tr>
            </thead>
            <tbody>
              {summary.map((band) => (
                <tr key={band.grade}>
                  <td className="num"><span className={`grade-cell g${band.grade}`}>{band.grade}</span></td>
                  <td className="num">{band.share}%</td>
                  <td className="num">{band.expected}</td>
                  <td className="num">{band.got}</td>
                  <td>{band.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-body">
          <p className="muted" style={{ margin: 0, fontSize: 12 }}>
            A small class cannot fill every share. With few pupils, some grades get no pupil.
          </p>
        </div>
      </Card>
    </>
  );
}

/* ---------------- BECE readiness ---------------- */

export function BECEReadiness() {
  const { db, user } = useStore();
  const [advice, setAdvice] = useState("");
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [adviceMsg, setAdviceMsg] = useState("");
  const jhs3 = db.students.filter((s) => s.active && db.classes.find((c) => c.id === s.classId)?.name.startsWith("Basic 9"));
  const term = db.school.term;
  const rows = [...jhs3]
    .map((p) => {
      const average = studentTotal(db, p.id, term).average;
      const attendance = attendanceRate(db, [p.id]);
      const points = conductPoints(db, p.id);
      const score = Math.max(0, Math.min(100, average * 0.6 + attendance * 0.25 + Math.max(0, Math.min(100, 50 + points * 5)) * 0.15));
      return { pupil: p, average, attendance, points, score };
    })
    .sort((a, b) => b.score - a.score);

  const ready = rows.filter((r) => r.score >= 65).length;

  async function writeAdvice() {
    if (adviceBusy) return;
    setAdviceBusy(true);
    setAdviceMsg("");
    const result = await draftReadinessAdvice(db, user ?? undefined, {
      exam: "BECE",
      rows: rows.map((r) => ({ name: r.pupil.name, score: r.score, average: r.average, attendance: r.attendance })),
    });
    setAdvice(result.value.text);
    const engine = result.source === "live" ? "live AI" : "built-in AI";
    const warning = result.liveError ? ` Live AI failed: ${result.liveError}` : "";
    setAdviceMsg(`Advice written with ${engine}. Check it before you share it.${warning}`);
    setAdviceBusy(false);
  }

  return (
    <>
      <PageHead title="BECE Readiness (AI)" subtitle="The readiness score is a rule-based estimate from term marks, attendance and conduct. The AI advice uses live AI when connected. It is a guide, not a prediction, and you enter no marks here." />
      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat label="Candidates" value={rows.length} />
        <Stat label="Ready" value={ready} foot={<span className="trend-up">65 and above</span>} />
        <Stat label="At risk" value={rows.length - ready} foot={<span className="trend-down">Need support</span>} />
        <Stat label="Average readiness" value={rows.length ? (rows.reduce((sum, r) => sum + r.score, 0) / rows.length).toFixed(0) : "—"} />
      </div>
      <Card style={{ marginBottom: 16 }}>
        <CardHead
          title="AI advice"
          action={
            <button className="btn btn-sm btn-primary no-print" onClick={() => void writeAdvice()} disabled={adviceBusy}>
              {adviceBusy ? "Writing…" : "Write advice with AI"}
            </button>
          }
        />
        <div className="card-body">
          {adviceMsg ? <div className="alert alert-info no-print">{adviceMsg}</div> : null}
          {advice ? (
            <p style={{ margin: 0 }}>{advice}</p>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Ask AI for short advice on how to support these candidates. It uses live AI when connected, with the same free daily AI as the rest of the app.
            </p>
          )}
        </div>
      </Card>
      <Card>
        <CardHead title="Readiness score" action={<span className="muted">60% marks · 25% attendance · 15% conduct</span>} />
        <div className="card-body">
          {rows.map((r) => (
            <div key={r.pupil.id} style={{ marginBottom: 12 }}>
              <div className="bar-row" style={{ marginBottom: 4 }}>
                <Link className="link" to={`/students/${r.pupil.id}`} style={{ fontSize: 13 }}>{r.pupil.name}</Link>
                <span className="bar-track"><span className={`bar-fill${r.score < 65 ? "" : " gold"}`} style={{ width: `${r.score}%`, display: "block" }} /></span>
                <span className="bar-value">{r.score.toFixed(0)}</span>
              </div>
              <div className="muted" style={{ fontSize: 12 }}>
                Average {averageLabel(r.average)} · attendance {r.attendance.toFixed(0)}% · conduct {r.points}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card style={{ marginTop: 16 }}>
        <CardHead title="Grade spread, Basic 9" />
        <div className="card-body">
          {gradeSpread(
            db,
            db.classes.filter((c) => c.name.startsWith("Basic 9")).map((c) => c.id),
            term
          ).map((g) => (
            <Bar key={g.grade} label={`Grade ${g.grade}`} value={g.count} max={Math.max(...gradeSpread(db, db.classes.filter((c) => c.name.startsWith("Basic 9")).map((c) => c.id), term).map((x) => x.count), 1)} />
          ))}
        </div>
      </Card>
    </>
  );
}

