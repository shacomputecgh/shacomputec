import { useEffect, useMemo, useRef, useState } from "react";
import ReportCard from "../components/ReportCard";
import { Badge, Card, CardHead, Empty, Field, PageHead, Stat } from "../components/ui";
import { useStore } from "../lib/StoreContext";
import type {
  CommChannel,
  CommContact,
  CommQueueItem,
  CommSettings,
  CommTemplate,
  DB,
  Student,
} from "../lib/types";
import {
  COMM_CHANNELS,
  TEMPLATE_VARS,
  allParentContacts,
  allStaffContacts,
  approvalOf,
  campaignId,
  canUseCommunication,
  channelLabel,
  contactsForStudent,
  defaultCommSettings,
  isDue,
  isApproved,
  logEntry,
  makeQueueItem,
  phoneForGateway,
  pushLogs,
  queueSummary,
  renderTemplate,
  resultSummary,
  smsEstimate,
  varsForStaff,
  varsForStudent,
} from "../lib/communication";
import type { CommLog } from "../lib/types";
import { classNameById, displayClass, newId, sortClasses, studentsInClass } from "../lib/store";
import {
  loadSchoolIntegrations,
  readGatewayReadiness,
  saveSchoolIntegrations,
  sendSchoolMessage,
} from "../lib/integrations";
import type { GatewayReadiness, SchoolIntegrations, SendAttachment } from "../lib/integrations";
import { makeSheetPdfBase64 } from "../lib/pdf";
import type { CommItemStatus } from "../lib/types";

type Tab = "dashboard" | "send" | "reports" | "templates" | "schedule" | "history" | "contacts" | "settings";

const TABS: { id: Tab; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "send", label: "Send Message" },
  { id: "reports", label: "Report Distribution" },
  { id: "templates", label: "Templates" },
  { id: "schedule", label: "Schedule" },
  { id: "history", label: "History & Failed" },
  { id: "contacts", label: "Contacts" },
  { id: "settings", label: "Settings" },
];

interface SheetRenderApi {
  renderPdf: (studentId: string, term: number) => Promise<string | null>;
}

function safePart(text: string): string {
  return String(text || "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "School";
}

function stamp(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function statusTone(status: CommItemStatus): "green" | "red" | "amber" | "navy" | "neutral" {
  if (status === "Sent") return "green";
  if (status === "Failed") return "red";
  if (status === "Scheduled") return "navy";
  if (status === "Pending") return "amber";
  return "neutral";
}

/** Hidden renderer that turns one student's report sheet into a base64 PDF. */
function SheetRenderer({ apiRef, db }: { apiRef: { current: SheetRenderApi | null }; db: DB }) {
  const [job, setJob] = useState<{ studentId: string; term: number; n: number } | null>(null);
  const resolver = useRef<((value: string | null) => void) | null>(null);
  const counter = useRef(0);

  useEffect(() => {
    apiRef.current = {
      renderPdf: (studentId, term) =>
        new Promise<string | null>((resolve) => {
          resolver.current = resolve;
          counter.current += 1;
          setJob({ studentId, term, n: counter.current });
        }),
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef]);

  useEffect(() => {
    if (!job) return;
    let cancelled = false;
    const run = async () => {
      // A timer works even when the tab is in the background; animation frames do not.
      await new Promise((r) => setTimeout(r, 300));
      let out: string | null = null;
      try {
        const res = await makeSheetPdfBase64("comm-render-sheet");
        out = res?.base64 ?? null;
      } catch {
        out = null;
      }
      if (!cancelled) {
        const done = resolver.current;
        resolver.current = null;
        done?.(out);
        // Remove the hidden report sheet from the page after the PDF is made.
        setJob(null);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [job]);

  const student = job ? db.students.find((s) => s.id === job.studentId) : undefined;
  if (!job || !student) return null;
  return (
    <div
      aria-hidden="true"
      style={{ position: "fixed", left: -12000, top: 0, width: "210mm", background: "#fff", zIndex: -10 }}
    >
      <ReportCard key={job.n} db={db} student={student} term={job.term} id="comm-render-sheet" />
    </div>
  );
}

interface ComposerTarget {
  key: string;
  name: string;
  kind: "parent" | "staff";
  studentId?: string;
  classId?: string;
  phone: string;
  email: string;
  channels: CommChannel[];
  consent: boolean;
  detail: string;
}

export function CommunicationCenter() {
  const { db, update, user } = useStore();
  const role = user?.role;
  const allowed = canUseCommunication(role);
  const canApprove = role === "admin" || role === "head" || role === "developer" || role === "regional" || role === "district" || role === "circuit" || role === "it";
  const userName = user?.name || "Staff";
  const commSettings: CommSettings = db.communicationSettings ?? defaultCommSettings();
  const queue: CommQueueItem[] = db.communicationQueue ?? [];
  const logs: CommLog[] = db.communicationLogs ?? [];
  const templates: CommTemplate[] = db.communicationTemplates ?? [];
  const classes = useMemo(() => sortClasses(db.classes), [db.classes]);

  const [tab, setTab] = useState<Tab>("dashboard");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);

  const [settings, setSettings] = useState<SchoolIntegrations>(() => loadSchoolIntegrations());
  const [draftSettings, setDraftSettings] = useState<SchoolIntegrations>(() => loadSchoolIntegrations());
  const [readiness, setReadiness] = useState<GatewayReadiness | null>(null);
  const [checking, setChecking] = useState(false);
  const [commDraft, setCommDraft] = useState<CommSettings>(commSettings);

  const rendererRef = useRef<SheetRenderApi | null>(null);
  const processing = useRef(false);
  const dbRef = useRef(db);
  const settingsRef = useRef(settings);
  dbRef.current = db;
  settingsRef.current = settings;

  useEffect(() => {
    setCommDraft(db.communicationSettings ?? defaultCommSettings());
  }, [db.communicationSettings]);

  /* ---------------- Composer state ---------------- */
  const [audience, setAudience] = useState<"parents" | "staff">("parents");
  const [classFilter, setClassFilter] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [channels, setChannels] = useState<CommChannel[]>(["SMS", "WhatsApp"]);
  const [templateId, setTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [extraDate, setExtraDate] = useState("");
  const [extraVenue, setExtraVenue] = useState("");
  const [extraDeadline, setExtraDeadline] = useState("");
  const [sendAt, setSendAt] = useState("");

  /* ---------------- Report distribution state ---------------- */
  const [reportClass, setReportClass] = useState(classes[0]?.id ?? "");
  const [reportTerm, setReportTerm] = useState(db.school.term || 1);
  const [reportStudents, setReportStudents] = useState<string[]>([]);
  const [reportChannels, setReportChannels] = useState({ whatsapp: true, email: true, sms: true, inApp: true });
  const [reportTemplate, setReportTemplate] = useState("ct-report-whatsapp");
  const [resultTemplate, setResultTemplate] = useState("ct-result-sms");
  const [approvalNote, setApprovalNote] = useState("");
  const [reportSendAt, setReportSendAt] = useState("");

  /* ---------------- Template editor state ---------------- */
  const [templateDraft, setTemplateDraft] = useState<CommTemplate | null>(null);

  /* ---------------- Contact editor state ---------------- */
  const [contactDraft, setContactDraft] = useState<{
    id?: string;
    studentId: string;
    name: string;
    relationship: string;
    phone: string;
    email: string;
    channels: CommChannel[];
    consent: boolean;
    primary: boolean;
    /** True when the form was opened from a contact taken from the student record. */
    fromRecord?: boolean;
  } | null>(null);

  /* ---------------- History filters ---------------- */
  const [histStatus, setHistStatus] = useState<"All" | CommItemStatus>("All");
  const [histChannel, setHistChannel] = useState<"All" | CommChannel>("All");

  useEffect(() => {
    if (!reportClass && classes.length) setReportClass(classes[0].id);
  }, [classes, reportClass]);

  // Keep the student list for report distribution in step with class/term changes only,
  // so a selection is kept when something else (for example an approval) changes.
  const classStudents = useMemo(
    () => (reportClass ? studentsInClass(db, reportClass) : []),
    [db, reportClass]
  );
  useEffect(() => {
    setReportStudents(studentsInClass(dbRef.current, reportClass).map((s) => s.id));
  }, [reportClass, reportTerm]);

  /* ---------------- Recipients for the composer ---------------- */
  const parentTargets: ComposerTarget[] = useMemo(() => {
    return allParentContacts(db)
      .filter((row) => !classFilter || row.student.classId === classFilter)
      .map((row) => ({
        key: row.id,
        name: row.name,
        kind: "parent" as const,
        studentId: row.student.id,
        classId: row.student.classId,
        phone: row.phone,
        email: row.email,
        channels: row.channels,
        consent: row.consent,
        detail: `${row.relationship} of ${row.student.name} (${displayClass(db, db.classes.find((c) => c.id === row.student.classId) ?? { name: "—" })})`,
      }));
  }, [db, classFilter]);

  const staffTargets: ComposerTarget[] = useMemo(() => {
    return allStaffContacts(db).map((row) => ({
      key: row.id,
      name: row.name,
      kind: "staff" as const,
      phone: row.phone,
      email: row.email,
      channels: ["SMS", "WhatsApp", "Email", "InApp"] as CommChannel[],
      consent: true,
      detail: "Staff member",
    }));
  }, [db]);

  const targets = audience === "parents" ? parentTargets : staffTargets;
  const selectedTargets = targets.filter((t) => picked.includes(t.key));

  function hasChannelContact(t: ComposerTarget, channel: CommChannel): boolean {
    if (channel === "InApp") return true;
    if (channel === "Email") return Boolean(t.email.trim());
    return Boolean(t.phone.trim());
  }

  function contactFor(t: ComposerTarget, channel: CommChannel): string {
    return channel === "Email" ? t.email.trim() : t.phone.trim();
  }

  const allowedChannelsFor = (t: ComposerTarget): CommChannel[] => {
    // Staff contacts accept every channel. Parent contacts follow their saved channel preference.
    if (t.kind === "staff") return COMM_CHANNELS;
    return t.channels;
  };

  const planned = useMemo(() => {
    const rows: { target: ComposerTarget; channel: CommChannel }[] = [];
    let skippedConsent = 0;
    let skippedNoContact = 0;
    for (const t of selectedTargets) {
      if (!t.consent) {
        skippedConsent += 1;
        continue;
      }
      for (const ch of channels) {
        if (!allowedChannelsFor(t).includes(ch)) continue;
        if (!hasChannelContact(t, ch)) {
          skippedNoContact += 1;
          continue;
        }
        rows.push({ target: t, channel: ch });
      }
    }
    return { rows, skippedConsent, skippedNoContact };
  }, [selectedTargets, channels]);

  function extraVars(): Record<string, string> {
    return { date: extraDate.trim(), venue: extraVenue.trim(), deadline: extraDeadline.trim(), message: message.trim() };
  }

  function renderFor(t: ComposerTarget, text: string): string {
    const targetStudent = t.studentId ? db.students.find((s) => s.id === t.studentId) : undefined;
    const vars = targetStudent
      ? varsForStudent(db, targetStudent, db.school.term, { ...extraVars(), guardian_name: t.name })
      : varsForStaff(db, t.name, extraVars());
    return renderTemplate(text, vars);
  }

  const previewTarget = planned.rows[0]?.target ?? selectedTargets[0];
  const previewText = previewTarget ? renderFor(previewTarget, message || "(No message typed yet)") : "";
  const previewSubject = previewTarget ? renderFor(previewTarget, subject) : "";
  const smsCount = planned.rows.filter((r) => r.channel === "SMS").length;
  const smsInfo = smsEstimate(previewText, commSettings);
  // Each parent gets their own child's name, so the length and cost can differ per recipient.
  const smsTotalCost =
    Math.round(
      planned.rows
        .filter((r) => r.channel === "SMS")
        .reduce((sum, r) => sum + smsEstimate(renderFor(r.target, message), commSettings).cost, 0) * 100
    ) / 100;

  function chooseTemplate(id: string) {
    setTemplateId(id);
    const tpl = templates.find((t) => t.id === id);
    if (tpl) {
      setMessage(tpl.body);
      setSubject(tpl.subject);
    }
  }

  /* ---------------- Queue processing ---------------- */
  function patchItem(id: string, patch: Partial<CommQueueItem>, log?: Omit<CommLog, "id" | "at" | "by">) {
    update((current) => ({
      ...current,
      communicationQueue: (current.communicationQueue ?? []).map((q) => (q.id === id ? { ...q, ...patch } : q)),
      communicationLogs: log ? pushLogs(current, [logEntry({ ...log, by: userName })]) : current.communicationLogs ?? [],
    }));
  }

  async function processItems(ids: string[]) {
    if (processing.current) return;
    processing.current = true;
    setBusy(true);
    let sentCount = 0;
    let failedCount = 0;
    let lastError = "";
    try {
      for (let i = 0; i < ids.length; i += 1) {
        const id = ids[i];
        const item = (dbRef.current.communicationQueue ?? []).find((q) => q.id === id);
        if (!item || (item.status !== "Pending" && item.status !== "Scheduled")) continue;
        setProgress({ done: i, total: ids.length, label: item.recipientName });
        if (item.channel === "InApp") {
          sentCount += 1;
          patchItem(
            item.id,
            { status: "Sent", sentAt: new Date().toISOString(), attempts: item.attempts + 1, detail: "Saved as an in-system notification." },
            { action: "Sent", campaignId: item.campaignId, channel: "In-system", to: "In-system", recipientName: item.recipientName, studentId: item.studentId, detail: "In-system notification saved." }
          );
          continue;
        }
        let attachments: SendAttachment[] | undefined;
        if (item.kind === "Report" && item.reportStudentId) {
          const b64 = rendererRef.current
            ? await rendererRef.current.renderPdf(item.reportStudentId, item.reportTerm ?? dbRef.current.school.term)
            : null;
          if (!b64) {
            failedCount += 1;
            lastError = "Could not make the report PDF.";
            patchItem(
              item.id,
              { status: "Failed", attempts: item.attempts + 1, detail: "Could not make the report PDF." },
              { action: "Failed", campaignId: item.campaignId, channel: item.channel, to: item.to, recipientName: item.recipientName, studentId: item.studentId, detail: "Could not make the report PDF." }
            );
            continue;
          }
          const student = dbRef.current.students.find((s) => s.id === item.reportStudentId);
          const cls = classNameById(dbRef.current, item.classId, "");
          const filename = item.attachmentName || `Academic_Report_${safePart(cls)}_${safePart(student?.name || item.recipientName)}.pdf`;
          attachments = [{ filename, contentType: "application/pdf", content: b64 }];
        }
        const result = await sendSchoolMessage(settingsRef.current, {
          channel: item.channel,
          to: item.channel === "Email" ? item.to : phoneForGateway(item.to),
          recipientName: item.recipientName,
          subject: item.subject || undefined,
          message: item.message,
          attachments,
        });
        const ok = result.ok;
        if (ok) sentCount += 1;
        else {
          failedCount += 1;
          lastError = result.detail;
        }
        patchItem(
          item.id,
          {
            status: ok ? "Sent" : "Failed",
            sentAt: ok ? new Date().toISOString() : item.sentAt,
            attempts: item.attempts + 1,
            detail: result.detail,
            attachmentName: attachments?.[0]?.filename ?? item.attachmentName,
          },
          { action: ok ? "Sent" : "Failed", campaignId: item.campaignId, channel: item.channel, to: item.to, recipientName: item.recipientName, studentId: item.studentId, detail: result.detail }
        );
      }
    } finally {
      processing.current = false;
      setBusy(false);
      setProgress(null);
      const total = sentCount + failedCount;
      if (total > 0) {
        setNote({
          ok: failedCount === 0,
          text:
            failedCount === 0
              ? `${sentCount} message${sentCount === 1 ? "" : "s"} sent. The delivery status is in History & Failed.`
              : `${sentCount} sent, ${failedCount} failed. ${lastError} Open History & Failed to retry.`,
        });
      }
    }
  }

  // Send scheduled and waiting messages as soon as they are due while this page is open.
  useEffect(() => {
    const run = () => {
      if (processing.current) return;
      const due = (dbRef.current.communicationQueue ?? []).filter((q) => isDue(q));
      if (due.length) void processItems(due.map((q) => q.id));
    };
    run();
    const timer = window.setInterval(run, 30000);
    return () => window.clearInterval(timer);
    // The function reads the live data through refs, so one timer is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- Compose and enqueue ---------------- */
  function enqueue(items: CommQueueItem[], label: string, list: { target: ComposerTarget; channel: CommChannel }[], scheduledAt?: string) {
    if (!items.length) {
      setNote({ ok: false, text: "No recipient can get this message. Check the contacts, consent and channels." });
      return;
    }
    const cp = campaignId();
    const batch = items.map((item) => ({ ...item, campaignId: cp, campaignName: label }));
    update((current) => ({
      ...current,
      communicationQueue: [...batch, ...(current.communicationQueue ?? [])],
      communicationLogs: pushLogs(current, [
        logEntry({
          by: userName,
          action: "Queued",
          campaignId: cp,
          channel: [...new Set(list.map((r) => r.channel))].join(", "),
          detail: `${label}: ${batch.length} message${batch.length === 1 ? "" : "s"}${scheduledAt ? ` scheduled for ${stamp(scheduledAt)}` : " queued to send now"}.`,
        }),
      ]),
    }));
    dbRef.current = { ...dbRef.current, communicationQueue: [...batch, ...(dbRef.current.communicationQueue ?? [])] };
    if (!scheduledAt) void processItems(batch.map((b) => b.id));
    else setNote({ ok: true, text: `${batch.length} message${batch.length === 1 ? "" : "s"} scheduled for ${stamp(scheduledAt)}. They send while this page is open or the next time an admin opens it.` });
  }

  function sendComposer() {
    if (busy) return;
    if (!message.trim()) {
      setNote({ ok: false, text: "Type the message or choose a template first." });
      return;
    }
    if (channels.includes("Email") && !subject.trim()) {
      setNote({ ok: false, text: "Type the email subject." });
      return;
    }
    if (audience === "parents" && !commSettings.allowParentBulk) {
      setNote({ ok: false, text: "General messages to parents are turned off in Communication Settings." });
      return;
    }
    if (!planned.rows.length) {
      setNote({ ok: false, text: "Choose at least one recipient with the needed phone number or email." });
      return;
    }
    if (sendAt && new Date(sendAt).getTime() < Date.now() - 60000) {
      setNote({ ok: false, text: "The schedule time is in the past. Pick a later time or send now." });
      return;
    }
    const audienceLabel = audience === "parents" ? "Parents & Guardians" : "Staff";
    const items = planned.rows.map(({ target, channel }) => {
      const rendered = renderFor(target, message);
      return makeQueueItem({
        campaignId: "",
        campaignName: `${audienceLabel} message`,
        channel,
        to: contactFor(target, channel),
        recipientName: target.name,
        studentId: target.studentId,
        classId: target.classId,
        kind: "Message",
        subject: channel === "Email" ? renderFor(target, subject) : "",
        message: rendered,
        status: sendAt ? "Scheduled" : "Pending",
        scheduledAt: sendAt ? new Date(sendAt).toISOString() : undefined,
        by: userName,
      });
    });
    const scheduledAt = sendAt ? new Date(sendAt).toISOString() : undefined;
    if (scheduledAt) {
      setNote({ ok: true, text: `${items.length} message${items.length === 1 ? "" : "s"} scheduled for ${stamp(scheduledAt)}.` });
    }
    enqueue(items, `${audienceLabel} message`, planned.rows, scheduledAt);
    setPicked([]);
  }

  /* ---------------- Report distribution ---------------- */
  const approval = approvalOf(db, reportClass, reportTerm);
  const allApproved = isApproved(db, reportClass, reportTerm);
  const classTitle = reportClass ? classNameById(db, reportClass) : "—";
  const reportTemplateRow = templates.find((t) => t.id === reportTemplate) ?? templates.find((t) => t.category === "Report");
  const resultTemplateRow = templates.find((t) => t.id === resultTemplate) ?? templates.find((t) => t.category === "Result");

  function approveResults() {
    if (!canApprove || !reportClass) return;
    update((current) => ({
      ...current,
      resultApprovals: [
        ...(current.resultApprovals ?? []).filter(
          (a) => !(a.classId === reportClass && a.term === reportTerm && a.academicYear === current.school.academicYear)
        ),
        {
          id: newId("ap"),
          classId: reportClass,
          term: reportTerm,
          academicYear: current.school.academicYear,
          status: "Approved" as const,
          approvedBy: userName,
          approvedById: user?.id ?? "",
          approvedAt: new Date().toISOString(),
          note: approvalNote.trim(),
        },
      ],
      communicationLogs: pushLogs(current, [
        logEntry({
          by: userName,
          action: "Approved",
          detail: `Results approved for ${classNameById(current, reportClass)} Term ${reportTerm} ${current.school.academicYear}.${approvalNote.trim() ? ` Note: ${approvalNote.trim()}` : ""}`,
        }),
      ]),
    }));
    setNote({ ok: true, text: `Results for ${classTitle} Term ${reportTerm} are approved. You can now send reports.` });
  }

  function revokeApproval() {
    if (!canApprove) return;
    update((current) => ({
      ...current,
      resultApprovals: (current.resultApprovals ?? []).filter(
        (a) => !(a.classId === reportClass && a.term === reportTerm && a.academicYear === current.school.academicYear)
      ),
      communicationLogs: pushLogs(current, [
        logEntry({ by: userName, action: "Revoked", detail: `Result approval removed for ${classNameById(current, reportClass)} Term ${reportTerm}.` }),
      ]),
    }));
    setNote({ ok: true, text: "Approval removed. Reports cannot be sent until the results are approved again." });
  }

  const reportPlan = useMemo(() => {
    const chosen = classStudents.filter((s) => reportStudents.includes(s.id));
    const rows: { student: Student; contact: CommContact; channel: CommChannel; kind: "Report" | "Result" }[] = [];
    let noScores = 0;
    let unconsented = 0;
    for (const student of chosen) {
      const summary = resultSummary(db, student, reportTerm);
      if (!summary.hasScores) {
        noScores += 1;
        continue;
      }
      for (const contact of contactsForStudent(db, student)) {
        if (!contact.consent) {
          unconsented += 1;
          continue;
        }
        const pref = contact.channels;
        if (reportChannels.whatsapp && pref.includes("WhatsApp") && contact.phone.trim()) {
          rows.push({ student, contact, channel: "WhatsApp", kind: "Report" });
        }
        if (reportChannels.email && pref.includes("Email") && contact.email.trim()) {
          rows.push({ student, contact, channel: "Email", kind: "Report" });
        }
        if (reportChannels.sms && pref.includes("SMS") && contact.phone.trim()) {
          rows.push({ student, contact, channel: "SMS", kind: "Result" });
        }
        if (reportChannels.inApp) {
          rows.push({ student, contact, channel: "InApp", kind: "Report" });
        }
      }
    }
    return { rows, chosen, noScores, unconsented };
  }, [classStudents, reportStudents, reportTerm, reportChannels, db]);

  function reportMessageFor(student: Student, contact: CommContact): { message: string; subject: string } {
    const vars = varsForStudent(db, student, reportTerm, {
      guardian_name: contact.name,
      ...(commSettings.reportSmsIncludeGrade ? {} : { overall_grade: "—" }),
      ...(commSettings.reportSmsIncludePosition ? {} : { class_position: "—" }),
    });
    const tpl = reportTemplateRow;
    return {
      message: renderTemplate(tpl?.body || "Dear Parent/Guardian,\n\nThe academic report for your ward {{student_name}} of {{class_name}} for {{term}} {{academic_year}} is now available. Please find the report sheet attached.", vars),
      subject: renderTemplate(tpl?.subject || "Academic Report Sheet – {{student_name}}", vars),
    };
  }

  function resultSmsFor(student: Student, contact: CommContact): string {
    const vars = varsForStudent(db, student, reportTerm, { guardian_name: contact.name });
    let body =
      resultTemplateRow?.body ||
      "{{school_name}}\nDear Parent, your ward {{student_name}} ({{class_name}}) has Grade {{overall_grade}} and Position {{class_position}} for {{term}} {{academic_year}}.\nThank you.\nSkuflow by Shacomputec";
    // When a rule removes the grade or the position, remove the words around it too,
    // so the SMS never shows a dash in place of the value.
    if (!commSettings.reportSmsIncludeGrade) body = body.replace(/\bGrade\s*\{\{overall_grade\}\}\s*(and\s*)?/gi, "");
    if (!commSettings.reportSmsIncludePosition) body = body.replace(/(and\s*)?\bPosition\s*\{\{class_position\}\}/gi, "");
    return renderTemplate(body, vars)
      .replace(/\bhas\s+for\b/gi, "has a result for")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/[ \t]+([.,;])/g, "$1");
  }

  const reportPreview = reportPlan.rows[0]
    ? (() => {
        const row = reportPlan.rows[0];
        return {
          student: row.student.name,
          contact: row.contact.name,
          channel: row.channel,
          text: row.kind === "Result" ? resultSmsFor(row.student, row.contact) : reportMessageFor(row.student, row.contact).message,
        };
      })()
    : null;
  const reportSmsRows = reportPlan.rows.filter((r) => r.kind === "Result");
  // Cost is added up from each SMS that will really go out, not from the preview text.
  const reportSmsCost =
    Math.round(reportSmsRows.reduce((sum, r) => sum + smsEstimate(resultSmsFor(r.student, r.contact), commSettings).cost, 0) * 100) / 100;

  function sendReports() {
    if (busy) return;
    if (!reportClass) return;
    if (!allApproved) {
      setNote({ ok: false, text: `Approve the results for ${classTitle} Term ${reportTerm} before sending any report.` });
      return;
    }
    if (!reportPlan.rows.length) {
      setNote({ ok: false, text: "No reports to send. Choose students with scores and contacts with consent." });
      return;
    }
    if (reportSendAt && new Date(reportSendAt).getTime() < Date.now() - 60000) {
      setNote({ ok: false, text: "The schedule time is in the past. Pick a later time or send now." });
      return;
    }
    const scheduledAt = reportSendAt ? new Date(reportSendAt).toISOString() : undefined;
    const label = `Report sheet – ${classTitle} ${reportTerm ? `Term ${reportTerm}` : ""}`.trim();
    const items = reportPlan.rows.map(({ student, contact, channel, kind }) => {
      const isResult = kind === "Result";
      const tpl = reportMessageFor(student, contact);
      const attachmentName = channel === "Email" || channel === "WhatsApp"
        ? `Academic_Report_${safePart(classTitle)}_${safePart(student.name)}.pdf`
        : undefined;
      return makeQueueItem({
        campaignId: "",
        campaignName: label,
        channel,
        to: channel === "Email" ? contact.email.trim() : contact.phone.trim(),
        recipientName: contact.name,
        studentId: student.id,
        classId: reportClass,
        kind,
        subject: tpl.subject || `Academic Report Sheet – ${student.name}`,
        message: isResult ? resultSmsFor(student, contact) : tpl.message,
        attachmentName,
        reportStudentId: student.id,
        reportTerm,
        status: scheduledAt ? "Scheduled" : "Pending",
        scheduledAt,
        by: userName,
      });
    });
    setNote({ ok: true, text: `${items.length} message${items.length === 1 ? "" : "s"} ${scheduledAt ? `scheduled for ${stamp(scheduledAt)}` : "queued. Each report is made and sent one by one."}` });
    enqueue(items, label, reportPlan.rows.map((r) => ({ target: { key: r.contact.id } as ComposerTarget, channel: r.channel })), scheduledAt);
  }

  /* ---------------- Queue actions ---------------- */
  function retryFailed() {
    const failed = queue.filter((q) => q.status === "Failed");
    if (!failed.length) {
      setNote({ ok: false, text: "There are no failed messages to retry." });
      return;
    }
    update((current) => ({
      ...current,
      communicationQueue: (current.communicationQueue ?? []).map((q) =>
        q.status === "Failed" ? { ...q, status: "Pending" as CommItemStatus, detail: "Waiting to retry" } : q
      ),
      communicationLogs: pushLogs(current, [
        logEntry({ by: userName, action: "Retried", detail: `${failed.length} failed message${failed.length === 1 ? "" : "s"} queued for retry.` }),
      ]),
    }));
    dbRef.current = {
      ...dbRef.current,
      communicationQueue: (dbRef.current.communicationQueue ?? []).map((q) =>
        q.status === "Failed" ? { ...q, status: "Pending" as CommItemStatus, detail: "Waiting to retry" } : q
      ),
    };
    void processItems(failed.map((q) => q.id));
  }

  function retryOne(id: string) {
    const item = queue.find((q) => q.id === id);
    if (!item) return;
    update((current) => ({
      ...current,
      communicationQueue: (current.communicationQueue ?? []).map((q) =>
        q.id === id ? { ...q, status: "Pending" as CommItemStatus, detail: "Waiting to retry" } : q
      ),
    }));
    dbRef.current = {
      ...dbRef.current,
      communicationQueue: (dbRef.current.communicationQueue ?? []).map((q) =>
        q.id === id ? { ...q, status: "Pending" as CommItemStatus, detail: "Waiting to retry" } : q
      ),
    };
    void processItems([id]);
  }

  function sendNowFromSchedule(id: string) {
    update((current) => ({
      ...current,
      communicationQueue: (current.communicationQueue ?? []).map((q) =>
        q.id === id ? { ...q, status: "Pending" as CommItemStatus, scheduledAt: undefined, detail: "Sending now" } : q
      ),
    }));
    dbRef.current = {
      ...dbRef.current,
      communicationQueue: (dbRef.current.communicationQueue ?? []).map((q) =>
        q.id === id ? { ...q, status: "Pending" as CommItemStatus, scheduledAt: undefined, detail: "Sending now" } : q
      ),
    };
    void processItems([id]);
  }

  function cancelItem(id: string) {
    const item = queue.find((q) => q.id === id);
    update((current) => ({
      ...current,
      communicationQueue: (current.communicationQueue ?? []).map((q) =>
        q.id === id ? { ...q, status: "Cancelled" as CommItemStatus, detail: "Cancelled" } : q
      ),
      communicationLogs: pushLogs(current, [
        logEntry({ by: userName, action: "Cancelled", campaignId: item?.campaignId, channel: item?.channel, to: item?.to, recipientName: item?.recipientName, detail: "Scheduled message cancelled." }),
      ]),
    }));
    // Mark it as cancelled in the live copy at once, so a send in progress skips it.
    dbRef.current = {
      ...dbRef.current,
      communicationQueue: (dbRef.current.communicationQueue ?? []).map((q) =>
        q.id === id ? { ...q, status: "Cancelled" as CommItemStatus, detail: "Cancelled" } : q
      ),
    };
  }

  /* ---------------- Templates ---------------- */
  function newTemplate() {
    setTemplateDraft({
      id: "",
      name: "",
      category: "General",
      subject: "",
      body: "",
      updatedAt: "",
      updatedBy: userName,
    });
  }

  function saveTemplate() {
    if (!templateDraft) return;
    if (!templateDraft.name.trim() || !templateDraft.body.trim()) {
      setNote({ ok: false, text: "Give the template a name and a message." });
      return;
    }
    const now = new Date().toISOString();
    const record: CommTemplate = {
      ...templateDraft,
      id: templateDraft.id || newId("ct"),
      name: templateDraft.name.trim(),
      subject: templateDraft.subject.trim(),
      body: templateDraft.body,
      updatedAt: now,
      updatedBy: userName,
    };
    update((current) => {
      const list = current.communicationTemplates ?? [];
      const exists = list.some((t) => t.id === record.id);
      return {
        ...current,
        communicationTemplates: exists ? list.map((t) => (t.id === record.id ? record : t)) : [...list, record],
        communicationLogs: pushLogs(current, [
          logEntry({ by: userName, action: "Template", detail: `${exists ? "Updated" : "Created"} template "${record.name}".` }),
        ]),
      };
    });
    setTemplateDraft(null);
    setNote({ ok: true, text: `Template "${record.name}" saved.` });
  }

  function deleteTemplate(id: string) {
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    update((current) => ({
      ...current,
      communicationTemplates: (current.communicationTemplates ?? []).filter((t) => t.id !== id),
      communicationLogs: pushLogs(current, [logEntry({ by: userName, action: "Template", detail: `Deleted template "${tpl.name}".` })]),
    }));
    setNote({ ok: true, text: `Template "${tpl.name}" deleted.` });
  }

  /* ---------------- Contacts ---------------- */
  function editContact(row: { id?: string; studentId: string; name: string; relationship: string; phone: string; email: string; channels: CommChannel[]; consent: boolean; primary: boolean; fromRecord?: boolean }) {
    setContactDraft({ ...row });
  }

  function saveContact() {
    if (!contactDraft) return;
    if (!contactDraft.studentId) {
      setNote({ ok: false, text: "Choose the student first." });
      return;
    }
    if (!contactDraft.name.trim()) {
      setNote({ ok: false, text: "Type the name of the parent or guardian." });
      return;
    }
    if (!contactDraft.phone.trim() && !contactDraft.email.trim()) {
      setNote({ ok: false, text: "Type at least a phone number or an email address." });
      return;
    }
    const now = new Date().toISOString();
    const record: CommContact = {
      id: contactDraft.id && !contactDraft.id.startsWith("g-") ? contactDraft.id : newId("cc"),
      studentId: contactDraft.studentId,
      kind: "parent",
      name: contactDraft.name.trim(),
      relationship: contactDraft.relationship.trim() || "Guardian",
      phone: contactDraft.phone.trim(),
      email: contactDraft.email.trim(),
      channels: contactDraft.channels.length ? contactDraft.channels : ["SMS"],
      consent: contactDraft.consent,
      primary: contactDraft.primary,
      updatedAt: now,
      updatedBy: userName,
    };
    update((current) => {
      const list = current.communicationContacts ?? [];
      let next: CommContact[];
      if (list.some((c) => c.id === record.id)) {
        next = list.map((c) => (c.id === record.id ? record : c));
      } else {
        // A new father, mother or guardian for this student.
        const siblings = list.filter((c) => c.kind === "parent" && c.studentId === record.studentId);
        const hadSiblings = siblings.length > 0;
        next = [...list];
        let keptFromRecord = false;
        if (!hadSiblings && !contactDraft.fromRecord) {
          // Save the guardian on the student record as a normal contact first, so adding a
          // second guardian does not hide the one already on the student record.
          const student = current.students.find((s) => s.id === record.studentId);
          if (student && (student.guardian || student.guardianPhone)) {
            next.push({
              id: newId("cc"),
              studentId: student.id,
              kind: "parent",
              name: student.guardian || "Parent/Guardian",
              relationship: "Guardian",
              phone: student.guardianPhone || "",
              email: "",
              channels: ["SMS", "WhatsApp", "InApp"],
              consent: true,
              primary: true,
              note: "Taken from the student record",
              updatedAt: now,
              updatedBy: userName,
            });
            keptFromRecord = true;
          }
        }
        // Make the first saved contact primary, unless a guardian from the record already is.
        next.push({ ...record, primary: !hadSiblings && !keptFromRecord ? true : record.primary });
      }
      if (record.primary) {
        next = next.map((c) =>
          c.kind === "parent" && c.studentId === record.studentId && c.id !== record.id ? { ...c, primary: false } : c
        );
      }
      return {
        ...current,
        communicationContacts: next,
        communicationLogs: pushLogs(current, [
          logEntry({ by: userName, action: "Contact", detail: `Saved contact ${record.name} (${record.relationship}) for ${current.students.find((s) => s.id === record.studentId)?.name ?? "student"}.` }),
        ]),
      };
    });
    setContactDraft(null);
    setNote({ ok: true, text: `Contact ${record.name} saved.` });
  }

  function deleteContact(id: string) {
    const row = allParentContacts(db).find((r) => r.id === id);
    if (!row) return;
    if (row.fromStudentRecord) {
      setNote({ ok: false, text: "This contact comes from the student record. Edit it to save your own contact details instead." });
      return;
    }
    update((current) => ({
      ...current,
      communicationContacts: (current.communicationContacts ?? []).filter((c) => c.id !== id),
      communicationLogs: pushLogs(current, [logEntry({ by: userName, action: "Contact", detail: `Deleted contact ${row.name} for ${row.student.name}.` })]),
    }));
    setNote({ ok: true, text: `Contact ${row.name} deleted.` });
  }

  /* ---------------- Settings ---------------- */
  function saveSettings() {
    const next: SchoolIntegrations = {
      ...draftSettings,
      gatewayUrl: draftSettings.gatewayUrl.trim(),
      whatsapp: {
        ...draftSettings.whatsapp,
        templateName: draftSettings.whatsapp.templateName.trim(),
        templateLang: draftSettings.whatsapp.templateLang.trim() || "en",
      },
      updatedAt: new Date().toISOString(),
      updatedBy: userName,
    };
    saveSchoolIntegrations(next);
    setSettings(next);
    setDraftSettings(next);
    setNote({ ok: true, text: "Communication settings saved on this computer." });
  }

  function saveCommSettings() {
    const clean: CommSettings = {
      smsMaxChars: Math.max(70, Math.min(480, Number(commDraft.smsMaxChars) || 160)),
      smsMultiSplit: Math.max(60, Math.min(480, Number(commDraft.smsMultiSplit) || 153)),
      smsCost: Math.max(0, Number(commDraft.smsCost) || 0),
      reportSmsIncludeGrade: Boolean(commDraft.reportSmsIncludeGrade),
      reportSmsIncludePosition: Boolean(commDraft.reportSmsIncludePosition),
      allowParentBulk: Boolean(commDraft.allowParentBulk),
      updatedAt: new Date().toISOString(),
      updatedBy: userName,
    };
    update((current) => ({
      ...current,
      communicationSettings: clean,
      communicationLogs: pushLogs(current, [
        logEntry({ by: userName, action: "Settings", detail: `Communication settings saved. SMS cost GHS ${clean.smsCost}, ${clean.smsMaxChars} characters per SMS.` }),
      ]),
    }));
    setCommDraft(clean);
    setNote({ ok: true, text: "School communication settings saved." });
  }

  async function testGateway() {
    setChecking(true);
    setReadiness(null);
    const result = await readGatewayReadiness(draftSettings);
    setReadiness(result);
    setChecking(false);
  }

  const summary = queueSummary(queue);
  const failedList = queue.filter((q) => q.status === "Failed");
  const scheduledList = queue
    .filter((q) => q.status === "Scheduled" || q.status === "Pending")
    .sort((a, b) => (a.scheduledAt || "").localeCompare(b.scheduledAt || ""));
  const historyList = queue
    .filter((q) => (histStatus === "All" || q.status === histStatus) && (histChannel === "All" || q.channel === histChannel))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200);

  function channelStatus(channel: CommChannel): { label: string; ok: boolean; hint: string } {
    if (channel === "InApp") return { label: "Built in", ok: true, hint: "Always available. Saved in the history." };
    const s = settings;
    if (channel === "Email") {
      const own = Boolean(s.email.apiKey && s.email.fromEmail);
      const server = Boolean(readiness?.server?.email);
      return own || server
        ? { label: "Ready", ok: true, hint: own ? "Uses the email key saved on this computer." : "Uses the server key." }
        : { label: "Not set", ok: false, hint: "Add a Resend key and from address in Settings." };
    }
    if (channel === "SMS") {
      const own = Boolean(s.sms.apiKey);
      const server = Boolean(readiness?.server?.sms);
      return own || server
        ? { label: "Ready", ok: true, hint: own ? "Uses the SMS gateway saved on this computer." : "Uses the server SMS key." }
        : { label: "Not set", ok: false, hint: "Add a BulkSMSGH (or other Ghana SMS) key in Settings." };
    }
    const wa = s.whatsapp;
    const ownTwilio = wa.mode === "twilio" && wa.accountSid && wa.authToken && wa.from;
    const ownCloud = wa.mode === "cloud" && wa.phoneNumberId && wa.accessToken;
    const serverTwilio = Boolean(readiness?.server?.whatsappTwilio);
    const serverCloud = Boolean(readiness?.server?.whatsappCloud);
    // The chosen provider must have keys. A server key for the other provider does not count.
    const server = wa.mode === "cloud" ? serverCloud : serverTwilio || serverCloud;
    const cloudInUse = wa.mode === "cloud" || (!ownTwilio && serverCloud);
    return ownTwilio || ownCloud || server
      ? {
          label: "Ready",
          ok: true,
          hint: cloudInUse
            ? "WhatsApp Cloud API: text and PDF documents."
            : "Twilio WhatsApp: text only. Use Cloud API for report PDFs.",
        }
      : { label: "Not set", ok: false, hint: wa.mode === "cloud" ? "Add the WhatsApp Cloud API phone number ID and access token in Settings." : "Add Twilio or WhatsApp Cloud API details in Settings." };
  }

  if (!allowed) {
    return (
      <>
        <PageHead title="Communication Center" subtitle="Automated messages, report sheets and notices for parents, guardians and staff." />
        <Card>
          <div className="card-body">
            <div className="alert alert-error">Only a developer, school administrator, head teacher or super admin can open the Communication Center.</div>
          </div>
        </Card>
      </>
    );
  }

  const tabsBar = (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
      {TABS.map((t) => (
        <button key={t.id} className={`btn ${tab === t.id ? "btn-primary" : ""}`} onClick={() => { setTab(t.id); setNote(null); }}>
          {t.label}
          {t.id === "history" && failedList.length ? ` (${failedList.length})` : ""}
          {t.id === "schedule" && scheduledList.length ? ` (${scheduledList.length})` : ""}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <SheetRenderer apiRef={rendererRef} db={db} />
      <PageHead
        title="Communication Center"
        subtitle="Send report sheets, results, announcements and staff notices by WhatsApp, email, SMS and in-system notification."
        actions={<Badge tone={busy ? "amber" : failedList.length ? "red" : "green"}>{busy && progress ? `Sending ${progress.done + 1} of ${progress.total}` : failedList.length ? `${failedList.length} failed` : "Ready"}</Badge>}
      />
      {tabsBar}
      {note ? <div className={`alert ${note.ok ? "alert-info" : "alert-error"}`}>{note.text}</div> : null}
      {busy && progress ? <div className="alert alert-info">Sending to {progress.label}… {progress.done + 1} of {progress.total}.</div> : null}

      {/* ---------------- Dashboard ---------------- */}
      {tab === "dashboard" ? (
        <>
          <div className="stats-grid">
            <Stat label="Messages sent" value={summary.sent} tone="green" />
            <Stat label="Scheduled" value={summary.scheduled} tone="navy" />
            <Stat label="Waiting" value={summary.pending} tone="gold" />
            <Stat label="Failed" value={summary.failed} tone="gold" />
          </div>
          <div className="grid grid-2" style={{ marginTop: 16 }}>
            <Card>
              <CardHead title="Channel status" action={<button className="btn btn-sm" onClick={() => void testGateway()}>{checking ? "Checking…" : "Check gateway"}</button>} />
              <div className="card-body">
                {readiness ? (
                  readiness.reachable ? (
                    <div className="alert alert-info">Gateway is reachable. Server keys: {readiness.server?.email ? "Email " : ""}{readiness.server?.sms ? "SMS " : ""}{readiness.server?.whatsappTwilio || readiness.server?.whatsappCloud ? "WhatsApp " : ""}{!readiness.server?.email && !readiness.server?.sms && !readiness.server?.whatsappTwilio && !readiness.server?.whatsappCloud ? "none set on the server" : ""}.</div>
                  ) : (
                    <div className="alert alert-error">Gateway check failed: {readiness.error}</div>
                  )
                ) : null}
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Channel</th><th>Status</th><th>How it sends</th></tr></thead>
                    <tbody>
                      {COMM_CHANNELS.map((ch) => {
                        const st = channelStatus(ch);
                        return (
                          <tr key={ch}>
                            <td><b>{channelLabel(ch)}</b></td>
                            <td><Badge tone={st.ok ? "green" : "amber"}>{st.label}</Badge></td>
                            <td>{st.hint}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="muted" style={{ marginBottom: 0 }}>
                  Provider keys are saved on this computer only, or set once on the server. A developer, admin, head teacher or super admin can configure them in Settings.
                </p>
              </div>
            </Card>
            <Card>
              <CardHead title="Recent activity" action={<button className="btn btn-sm" onClick={() => setTab("history")}>Open history</button>} />
              {logs.length === 0 ? (
                <Empty text="No communication activity yet." />
              ) : (
                <div className="card-body">
                  {logs.slice(0, 8).map((log) => (
                    <div key={log.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--line, #eee)" }}>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <Badge tone={log.action === "Failed" ? "red" : log.action === "Sent" ? "green" : "neutral"}>{log.action}</Badge>
                        <span className="muted">{stamp(log.at)} · {log.by}</span>
                      </div>
                      <div>{log.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      ) : null}

      {/* ---------------- Send message ---------------- */}
      {tab === "send" ? (
        <div className="grid grid-2">
          <Card>
            <CardHead title="Compose a message" action={<Badge tone={settings.gatewayUrl.trim() ? "green" : "neutral"}>{settings.gatewayUrl.trim() ? "Own gateway" : "Built-in gateway"}</Badge>} />
            <div className="card-body">
              <div className="form-row">
                <Field label="Audience">
                  <select value={audience} onChange={(e) => { setAudience(e.target.value as "parents" | "staff"); setPicked([]); }}>
                    <option value="parents">Parents & guardians</option>
                    <option value="staff">Teachers & staff</option>
                  </select>
                </Field>
                {audience === "parents" ? (
                  <Field label="Class">
                    <select value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setPicked([]); }}>
                      <option value="">Every class</option>
                      {classes.map((c) => <option key={c.id} value={c.id}>{displayClass(db, c)}</option>)}
                    </select>
                  </Field>
                ) : (
                  <Field label="Template">
                    <select value={templateId} onChange={(e) => chooseTemplate(e.target.value)}>
                      <option value="">Start from blank</option>
                      {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </Field>
                )}
              </div>
              {audience === "parents" ? (
                <Field label="Template">
                  <select value={templateId} onChange={(e) => chooseTemplate(e.target.value)}>
                    <option value="">Start from blank</option>
                    {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </Field>
              ) : null}

              <div className="field">
                <label>Channels</label>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                  {COMM_CHANNELS.map((ch) => (
                    <label key={ch} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <input
                        type="checkbox"
                        checked={channels.includes(ch)}
                        onChange={() => setChannels((list) => (list.includes(ch) ? list.filter((x) => x !== ch) : [...list, ch]))}
                      />
                      {channelLabel(ch)}
                    </label>
                  ))}
                </div>
              </div>

              <div className="field">
                <label>Choose people ({targets.length})</label>
                <div className="recipient-list" style={{ maxHeight: 240, overflowY: "auto" }}>
                  {targets.length === 0 ? <span className="muted">No contacts in this list.</span> : null}
                  {targets.map((t) => (
                    <label key={t.key} className="recipient-row">
                      <input
                        type="checkbox"
                        checked={picked.includes(t.key)}
                        onChange={() => setPicked((list) => (list.includes(t.key) ? list.filter((x) => x !== t.key) : [...list, t.key]))}
                      />
                      <span>
                        {t.name} {!t.consent ? <Badge tone="red">No consent</Badge> : null}
                        <div className="muted">{t.detail}</div>
                      </span>
                      <span className="muted">{[t.phone, t.email].filter(Boolean).join(" · ") || "no contact"}</span>
                    </label>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <button className="btn btn-sm" onClick={() => setPicked(targets.map((t) => t.key))}>Select all</button>
                  <button className="btn btn-sm" onClick={() => setPicked(targets.filter((t) => t.consent && (t.phone || t.email)).map((t) => t.key))}>Select all with contact</button>
                  <button className="btn btn-sm" onClick={() => setPicked([])}>Clear</button>
                </div>
              </div>

              {channels.includes("Email") ? (
                <Field label="Email subject"><input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Message subject" /></Field>
              ) : null}
              <Field label="Message" hint="Use the placeholders below. Each parent gets their own child's name, class and result.">
                <textarea rows={7} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Type your message…" />
              </Field>
              <p className="muted" style={{ marginTop: 0, fontSize: 12.5 }}>{TEMPLATE_VARS.join("  ")}</p>

              <h4 className="form-section-title">Fill in the blanks (optional)</h4>
              <div className="form-row">
                <Field label="Date"><input value={extraDate} onChange={(e) => setExtraDate(e.target.value)} placeholder="12 Jan 2027" /></Field>
                <Field label="Venue"><input value={extraVenue} onChange={(e) => setExtraVenue(e.target.value)} placeholder="School assembly hall" /></Field>
                <Field label="Deadline"><input value={extraDeadline} onChange={(e) => setExtraDeadline(e.target.value)} placeholder="16 Jan 2027" /></Field>
              </div>
              <Field label="Send time" hint="Leave empty to send now. A scheduled message sends while this page is open or the next time an admin opens it.">
                <input type="datetime-local" value={sendAt} onChange={(e) => setSendAt(e.target.value)} />
              </Field>

              <div className="actions">
                <button className="btn btn-primary" onClick={sendComposer} disabled={busy || planned.rows.length === 0}>
                  {busy ? "Sending…" : sendAt ? `Schedule ${planned.rows.length} message${planned.rows.length === 1 ? "" : "s"}` : `Send ${planned.rows.length} message${planned.rows.length === 1 ? "" : "s"}`}
                </button>
              </div>
              {planned.skippedConsent || planned.skippedNoContact ? (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Skipped: {planned.skippedConsent} without consent, {planned.skippedNoContact} without a contact for the chosen channel.
                </p>
              ) : null}
            </div>
          </Card>

          <Card style={{ alignSelf: "start" }}>
            <CardHead title="Preview & SMS estimate" />
            <div className="card-body">
              {!previewTarget ? (
                <Empty text="Pick a recipient to see the message." />
              ) : (
                <>
                  <p className="muted" style={{ marginTop: 0 }}>Message for {previewTarget.name} ({previewTarget.detail})</p>
                  {previewSubject ? <p><b>Subject:</b> {previewSubject}</p> : null}
                  <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", background: "#f7f8fa", padding: 12, borderRadius: 8 }}>{previewText}</pre>
                  <div className="table-wrap">
                    <table>
                      <tbody>
                        <tr><td>SMS length</td><td>{smsInfo.length} characters</td></tr>
                        <tr><td>SMS parts for one message</td><td>{smsInfo.parts}</td></tr>
                        <tr><td>SMS recipients</td><td>{smsCount}</td></tr>
                        <tr><td>Estimated SMS cost</td><td>GH₵ {smsTotalCost.toFixed(2)}</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <p className="muted" style={{ marginBottom: 0 }}>
                    Estimate uses GH₵ {Number(commSettings.smsCost).toFixed(2)} per SMS part and {commSettings.smsMaxChars} characters per SMS. Change these in Settings.
                  </p>
                </>
              )}
            </div>
          </Card>
        </div>
      ) : null}

      {/* ---------------- Report distribution ---------------- */}
      {tab === "reports" ? (
        <>
          <Card style={{ marginBottom: 16 }}>
            <CardHead
              title="1. Results approval"
              action={<Badge tone={allApproved ? "green" : "red"}>{allApproved ? "Results approved" : "Not approved"}</Badge>}
            />
            <div className="card-body">
              <div className="form-row">
                <Field label="Class">
                  <select value={reportClass} onChange={(e) => setReportClass(e.target.value)}>
                    {classes.map((c) => <option key={c.id} value={c.id}>{displayClass(db, c)}</option>)}
                  </select>
                </Field>
                <Field label="Term">
                  <select value={reportTerm} onChange={(e) => setReportTerm(Number(e.target.value))}>
                    {[1, 2, 3].map((t) => <option key={t} value={t}>Term {t}</option>)}
                  </select>
                </Field>
              </div>
              {allApproved ? (
                <div className="alert alert-info">
                  Approved by <b>{approval?.approvedBy}</b> on {stamp(approval?.approvedAt)}. Reports and result SMS can now go out for {classTitle} Term {reportTerm}.
                  {canApprove ? <button className="btn btn-sm" style={{ marginLeft: 10 }} onClick={revokeApproval}>Remove approval</button> : null}
                </div>
              ) : (
                <>
                  <div className="alert alert-error">Reports cannot be sent before the results are approved.</div>
                  {canApprove ? (
                    <>
                      <Field label="Approval note (optional)">
                        <input value={approvalNote} onChange={(e) => setApprovalNote(e.target.value)} placeholder="For example: scores checked by the class teacher" />
                      </Field>
                      <button className="btn btn-primary" onClick={approveResults}>Approve results for {classTitle} Term {reportTerm}</button>
                    </>
                  ) : (
                    <p className="muted">Ask an administrator or head teacher to approve the results.</p>
                  )}
                </>
              )}
            </div>
          </Card>

          <Card style={{ marginBottom: 16 }}>
            <CardHead title="2. Choose students and channels" />
            <div className="card-body">
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 10 }}>
                <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={reportChannels.whatsapp} onChange={(e) => setReportChannels({ ...reportChannels, whatsapp: e.target.checked })} /> WhatsApp report PDF</label>
                <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={reportChannels.email} onChange={(e) => setReportChannels({ ...reportChannels, email: e.target.checked })} /> Email report PDF</label>
                <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={reportChannels.sms} onChange={(e) => setReportChannels({ ...reportChannels, sms: e.target.checked })} /> SMS grade & position</label>
                <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={reportChannels.inApp} onChange={(e) => setReportChannels({ ...reportChannels, inApp: e.target.checked })} /> In-system notification</label>
              </div>

              <div className="field">
                <label>Students ({classStudents.length})</label>
                <div className="recipient-list" style={{ maxHeight: 220, overflowY: "auto" }}>
                  {classStudents.map((s) => {
                    const summary = resultSummary(db, s, reportTerm);
                    const cs = contactsForStudent(db, s);
                    return (
                      <label key={s.id} className="recipient-row">
                        <input
                          type="checkbox"
                          checked={reportStudents.includes(s.id)}
                          onChange={() => setReportStudents((list) => (list.includes(s.id) ? list.filter((x) => x !== s.id) : [...list, s.id]))}
                        />
                        <span>{s.name} <span className="muted">· {cs.length} contact{cs.length === 1 ? "" : "s"}</span></span>
                        <span className="muted">{summary.hasScores ? `Average ${summary.average.toFixed(1)}% · Grade ${summary.grade}${summary.position ? ` · Pos ${summary.position}` : ""}` : "No scores"}</span>
                      </label>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button className="btn btn-sm" onClick={() => setReportStudents(classStudents.map((s) => s.id))}>Select all</button>
                  <button className="btn btn-sm" onClick={() => setReportStudents(classStudents.filter((s) => resultSummary(db, s, reportTerm).hasScores).map((s) => s.id))}>Select all with scores</button>
                  <button className="btn btn-sm" onClick={() => setReportStudents([])}>Clear</button>
                </div>
              </div>

              <div className="form-row">
                <Field label="Report sheet message template (WhatsApp / Email)">
                  <select value={reportTemplate} onChange={(e) => setReportTemplate(e.target.value)}>
                    {templates.filter((t) => t.category === "Report" || t.category === "Parent" || t.category === "General").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </Field>
                <Field label="Result SMS template">
                  <select value={resultTemplate} onChange={(e) => setResultTemplate(e.target.value)}>
                    {templates.filter((t) => t.category === "Result" || t.category === "Parent" || t.category === "General").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </Field>
              </div>

              <Field label="Send time" hint="Leave empty to send now. Each PDF is made and sent one by one, so a whole class takes a few minutes.">
                <input type="datetime-local" value={reportSendAt} onChange={(e) => setReportSendAt(e.target.value)} />
              </Field>
            </div>
          </Card>

          <div className="grid grid-2">
            <Card>
              <CardHead title="3. Review and send" action={<Badge tone={allApproved ? "green" : "amber"}>{reportPlan.rows.length} messages planned</Badge>} />
              <div className="card-body">
                <div className="table-wrap">
                  <table>
                    <tbody>
                      <tr><td>Students chosen</td><td>{reportPlan.chosen.length}</td></tr>
                      <tr><td>Messages planned</td><td>{reportPlan.rows.length}</td></tr>
                      <tr><td>Students without scores (skipped)</td><td>{reportPlan.noScores}</td></tr>
                      <tr><td>Contacts without consent (skipped)</td><td>{reportPlan.unconsented}</td></tr>
                      <tr><td>Estimated SMS cost</td><td>GH₵ {reportSmsCost.toFixed(2)}</td></tr>
                    </tbody>
                  </table>
                </div>
                {!reportChannels.email ? <p className="muted">To send a report by email, a parent contact must have an email address saved in Contacts.</p> : null}
                <p className="muted">WhatsApp report PDFs need the WhatsApp Cloud API (Meta). Twilio WhatsApp is text only. Set it in Settings.</p>
                <div className="actions">
                  <button className="btn btn-primary" onClick={sendReports} disabled={busy || !allApproved || reportPlan.rows.length === 0}>
                    {busy ? "Sending…" : reportSendAt ? `Schedule ${reportPlan.rows.length} message${reportPlan.rows.length === 1 ? "" : "s"}` : `Send reports to ${reportPlan.chosen.length} student${reportPlan.chosen.length === 1 ? "" : "s"}`}
                  </button>
                </div>
              </div>
            </Card>
            <Card style={{ alignSelf: "start" }}>
              <CardHead title="Message preview" />
              <div className="card-body">
                {!reportPreview ? (
                  <Empty text="Choose at least one student with scores and a contact with consent." />
                ) : (
                  <>
                    <p className="muted" style={{ marginTop: 0 }}>
                      {reportPreview.channel === "SMS" ? "SMS" : "Message"} for {reportPreview.contact} (parent/guardian of {reportPreview.student})
                    </p>
                    <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", background: "#f7f8fa", padding: 12, borderRadius: 8 }}>{reportPreview.text}</pre>
                    {reportPreview.channel !== "SMS" ? <p className="muted">Attachment: Academic_Report_{safePart(classTitle)}_{safePart(reportPreview.student)}.pdf</p> : null}
                  </>
                )}
              </div>
            </Card>
          </div>
        </>
      ) : null}

      {/* ---------------- Templates ---------------- */}
      {tab === "templates" ? (
        <div className="grid grid-2">
          <Card>
            <CardHead title="Message templates" action={<button className="btn btn-sm btn-primary" onClick={newTemplate}>New template</button>} />
            {templates.length === 0 ? (
              <Empty text="No templates yet." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Name</th><th>Category</th><th /></tr></thead>
                  <tbody>
                    {templates.map((t) => (
                      <tr key={t.id}>
                        <td><b>{t.name}</b><div className="muted">{t.body.slice(0, 70)}{t.body.length > 70 ? "…" : ""}</div></td>
                        <td><Badge tone="neutral">{t.category}</Badge></td>
                        <td className="num" style={{ whiteSpace: "nowrap" }}>
                          <button className="btn btn-sm" onClick={() => setTemplateDraft({ ...t })}>Edit</button>{" "}
                          <button className="btn btn-sm" onClick={() => deleteTemplate(t.id)}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card style={{ alignSelf: "start" }}>
            <CardHead title={templateDraft?.id ? "Edit template" : "New template"} />
            <div className="card-body">
              {!templateDraft ? (
                <p className="muted" style={{ margin: 0 }}>Pick a template to edit, or click New template. Placeholders: {TEMPLATE_VARS.join(" ")}</p>
              ) : (
                <>
                  <div className="form-row">
                    <Field label="Template name"><input value={templateDraft.name} onChange={(e) => setTemplateDraft({ ...templateDraft, name: e.target.value })} /></Field>
                    <Field label="Category">
                      <select value={templateDraft.category} onChange={(e) => setTemplateDraft({ ...templateDraft, category: e.target.value as CommTemplate["category"] })}>
                        {["Parent", "Staff", "Report", "Result", "General"].map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label="Email subject"><input value={templateDraft.subject} onChange={(e) => setTemplateDraft({ ...templateDraft, subject: e.target.value })} /></Field>
                  <Field label="Message body" hint="Placeholders: {{student_name}}, {{class_name}}, {{term}}, {{academic_year}}, {{school_name}}, {{overall_grade}}, {{class_position}}, {{date}}, {{venue}}, {{deadline}}, {{message}}">
                    <textarea rows={10} value={templateDraft.body} onChange={(e) => setTemplateDraft({ ...templateDraft, body: e.target.value })} />
                  </Field>
                  <div className="actions">
                    <button className="btn btn-primary" onClick={saveTemplate}>Save template</button>
                    <button className="btn" onClick={() => setTemplateDraft(null)}>Cancel</button>
                  </div>
                </>
              )}
            </div>
          </Card>
        </div>
      ) : null}

      {/* ---------------- Schedule ---------------- */}
      {tab === "schedule" ? (
        <Card>
          <CardHead title="Scheduled and waiting messages" action={<button className="btn btn-sm" onClick={() => { const due = queue.filter((q) => isDue(q)); if (due.length) void processItems(due.map((q) => q.id)); else setNote({ ok: false, text: "No message is due now." }); }} disabled={busy}>Send due now</button>} />
          {scheduledList.length === 0 ? (
            <Empty text="No scheduled or waiting messages." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>When</th><th>Channel</th><th>To</th><th>Message</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {scheduledList.map((q) => (
                    <tr key={q.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{q.scheduledAt ? stamp(q.scheduledAt) : "Now"}</td>
                      <td>{channelLabel(q.channel)}</td>
                      <td>{q.recipientName}<div className="muted">{q.to}</div></td>
                      <td>{q.subject || q.message.slice(0, 80)}{q.message.length > 80 ? "…" : ""}{q.attachmentName ? <div className="muted">PDF: {q.attachmentName}</div> : null}</td>
                      <td><Badge tone={statusTone(q.status)}>{q.status}</Badge></td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        <button className="btn btn-sm" onClick={() => sendNowFromSchedule(q.id)} disabled={busy}>Send now</button>{" "}
                        <button className="btn btn-sm" onClick={() => cancelItem(q.id)}>Cancel</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card-body">
            <p className="muted" style={{ margin: 0 }}>Scheduled messages send automatically while the Communication Center is open, and when it is opened again after the time. Keep the page open at the send time for a large batch.</p>
          </div>
        </Card>
      ) : null}

      {/* ---------------- History & failed ---------------- */}
      {tab === "history" ? (
        <Card>
          <CardHead
            title="Delivery tracking & communication history"
            action={<button className="btn btn-sm btn-primary" onClick={retryFailed} disabled={busy || !failedList.length}>Retry all failed ({failedList.length})</button>}
          />
          <div className="card-body">
            <div className="filter-row">
              <div className="field">
                <label>Status</label>
                <select value={histStatus} onChange={(e) => setHistStatus(e.target.value as "All" | CommItemStatus)}>
                  {["All", "Sent", "Failed", "Scheduled", "Pending", "Cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Channel</label>
                <select value={histChannel} onChange={(e) => setHistChannel(e.target.value as "All" | CommChannel)}>
                  <option value="All">All channels</option>
                  {COMM_CHANNELS.map((c) => <option key={c} value={c}>{channelLabel(c)}</option>)}
                </select>
              </div>
              <div className="muted" style={{ marginLeft: "auto", paddingBottom: 9 }}>{historyList.length} message{historyList.length === 1 ? "" : "s"} shown</div>
            </div>
          </div>
          {historyList.length === 0 ? (
            <Empty text="No messages match this filter." />
          ) : (
            <div className="table-wrap" style={{ maxHeight: 560, overflowY: "auto" }}>
              <table>
                <thead><tr><th>When</th><th>Channel</th><th>Recipient</th><th>Subject / message</th><th>Status</th><th>Detail</th><th /></tr></thead>
                <tbody>
                  {historyList.map((q) => (
                    <tr key={q.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{stamp(q.sentAt || q.scheduledAt || q.createdAt)}</td>
                      <td>{channelLabel(q.channel)}</td>
                      <td>{q.recipientName}<div className="muted">{q.to}</div></td>
                      <td style={{ maxWidth: 280 }}>{q.subject ? <b>{q.subject}</b> : null}<div className="muted">{q.message.slice(0, 90)}{q.message.length > 90 ? "…" : ""}</div>{q.attachmentName ? <div className="muted">PDF: {q.attachmentName}</div> : null}</td>
                      <td><Badge tone={statusTone(q.status)}>{q.status}</Badge></td>
                      <td style={{ minWidth: 140 }}>{q.detail}{q.attempts > 1 ? <div className="muted">{q.attempts} attempts</div> : null}</td>
                      <td className="num" style={{ whiteSpace: "nowrap" }}>
                        {q.status === "Failed" ? <button className="btn btn-sm" onClick={() => retryOne(q.id)} disabled={busy}>Retry</button> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card-body">
            <h4 className="form-section-title">Audit trail</h4>
            {logs.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No audit entries yet.</p>
            ) : (
              <div className="table-wrap" style={{ maxHeight: 240, overflowY: "auto" }}>
                <table>
                  <thead><tr><th>When</th><th>By</th><th>Action</th><th>Detail</th></tr></thead>
                  <tbody>
                    {logs.slice(0, 100).map((log) => (
                      <tr key={log.id}>
                        <td style={{ whiteSpace: "nowrap" }}>{stamp(log.at)}</td>
                        <td>{log.by}</td>
                        <td><Badge tone={log.action === "Failed" ? "red" : log.action === "Sent" ? "green" : "neutral"}>{log.action}</Badge></td>
                        <td>{log.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      ) : null}

      {/* ---------------- Contacts ---------------- */}
      {tab === "contacts" ? (
        <>
          <Card style={{ marginBottom: 16 }}>
            <CardHead title="Parent & guardian contacts" action={<button className="btn btn-sm btn-primary" onClick={() => editContact({ studentId: reportClass || classes[0]?.id || "", name: "", relationship: "Guardian", phone: "", email: "", channels: ["SMS", "WhatsApp"], consent: true, primary: false })}>Add contact</button>} />
            {allParentContacts(db).length === 0 ? (
              <Empty text="No students yet." />
            ) : (
              <div className="table-wrap" style={{ maxHeight: 420, overflowY: "auto" }}>
                <table>
                  <thead><tr><th>Student</th><th>Parent / guardian</th><th>Phone</th><th>Email</th><th>Channels</th><th>Consent</th><th /></tr></thead>
                  <tbody>
                    {allParentContacts(db).map((row) => (
                      <tr key={row.id}>
                        <td>{row.student.name}<div className="muted">{displayClass(db, db.classes.find((c) => c.id === row.student.classId) ?? { name: "—" })}</div></td>
                        <td>{row.name} {row.primary ? <Badge tone="navy">Primary</Badge> : null}<div className="muted">{row.relationship}{row.fromStudentRecord ? " · from student record" : ""}</div></td>
                        <td>{row.phone || <span className="muted">—</span>}</td>
                        <td>{row.email || <span className="muted">—</span>}</td>
                        <td>{row.channels.join(", ") || <span className="muted">—</span>}</td>
                        <td><Badge tone={row.consent ? "green" : "red"}>{row.consent ? "Yes" : "No"}</Badge></td>
                        <td className="num" style={{ whiteSpace: "nowrap" }}>
                          <button className="btn btn-sm" onClick={() => editContact({ id: row.fromStudentRecord ? undefined : row.id, fromRecord: row.fromStudentRecord, studentId: row.student.id, name: row.name, relationship: row.relationship, phone: row.phone, email: row.email, channels: row.channels, consent: row.consent, primary: row.primary })}>Edit</button>{" "}
                          {!row.fromStudentRecord ? <button className="btn btn-sm" onClick={() => deleteContact(row.id)}>Delete</button> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="card-body">
              <p className="muted" style={{ margin: 0 }}>One student can have several guardians: father, mother and guardian. Each contact has their own phone, email, channels and consent. Saving an edit to a contact from the student record creates a saved contact for that student.</p>
            </div>
          </Card>

          {contactDraft ? (
            <Card style={{ marginBottom: 16 }}>
              <CardHead title={contactDraft.id ? "Edit contact" : contactDraft.fromRecord ? "Edit contact from student record" : "Add parent / guardian"} />
              <div className="card-body">
                <div className="form-row">
                  <Field label="Student">
                    <select value={contactDraft.studentId} onChange={(e) => setContactDraft({ ...contactDraft, studentId: e.target.value })}>
                      {classes.map((c) => (
                        <optgroup key={c.id} label={displayClass(db, c)}>
                          {studentsInClass(db, c.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </optgroup>
                      ))}
                    </select>
                  </Field>
                  <Field label="Relationship">
                    <select value={contactDraft.relationship} onChange={(e) => setContactDraft({ ...contactDraft, relationship: e.target.value })}>
                      {["Father", "Mother", "Guardian", "Grandparent", "Uncle", "Aunt", "Other"].map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="form-row">
                  <Field label="Name"><input value={contactDraft.name} onChange={(e) => setContactDraft({ ...contactDraft, name: e.target.value })} placeholder="Full name" /></Field>
                  <Field label="Phone"><input value={contactDraft.phone} onChange={(e) => setContactDraft({ ...contactDraft, phone: e.target.value })} placeholder="024 000 0000" /></Field>
                  <Field label="Email"><input value={contactDraft.email} onChange={(e) => setContactDraft({ ...contactDraft, email: e.target.value })} placeholder="name@example.com" /></Field>
                </div>
                <div className="field">
                  <label>Channels this contact accepts</label>
                  <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                    {COMM_CHANNELS.map((ch) => (
                      <label key={ch} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <input
                          type="checkbox"
                          checked={contactDraft.channels.includes(ch)}
                          onChange={() => setContactDraft({ ...contactDraft, channels: contactDraft.channels.includes(ch) ? contactDraft.channels.filter((x) => x !== ch) : [...contactDraft.channels, ch] })}
                        />
                        {channelLabel(ch)}
                      </label>
                    ))}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
                  <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={contactDraft.consent} onChange={(e) => setContactDraft({ ...contactDraft, consent: e.target.checked })} /> Has given consent to get school messages</label>
                  <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={contactDraft.primary} onChange={(e) => setContactDraft({ ...contactDraft, primary: e.target.checked })} /> Primary contact</label>
                </div>
                <div className="actions">
                  <button className="btn btn-primary" onClick={saveContact}>Save contact</button>
                  <button className="btn" onClick={() => setContactDraft(null)}>Cancel</button>
                </div>
              </div>
            </Card>
          ) : null}

          <Card>
            <CardHead title="Teachers & staff contacts" action={<span className="muted">Saved on the teacher records</span>} />
            <div className="table-wrap">
              <table>
                <thead><tr><th>Name</th><th>Phone</th><th>Email</th></tr></thead>
                <tbody>
                  {allStaffContacts(db).map((s) => (
                    <tr key={s.id}><td>{s.name}</td><td>{s.phone || <span className="muted">—</span>}</td><td>{s.email || <span className="muted">—</span>}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}

      {/* ---------------- Settings ---------------- */}
      {tab === "settings" ? (
        <div className="grid grid-2">
          <Card>
            <CardHead title="Message gateway & provider keys" action={<button className="btn btn-primary" onClick={saveSettings}>Save keys</button>} />
            <div className="card-body">
              <p className="muted" style={{ marginTop: 0 }}>
                These keys are saved on this computer only. The same keys can also be set once on the server (Vercel environment variables). The app's own <code>/api/send-message</code> gateway is used when Gateway URL is empty.
              </p>
              {readiness ? (
                readiness.reachable ? (
                  <div className="alert alert-info">Gateway reachable. Server keys: {readiness.server?.email ? "Email " : ""}{readiness.server?.sms ? "SMS " : ""}{readiness.server?.whatsappTwilio || readiness.server?.whatsappCloud ? "WhatsApp " : ""}{!readiness.server?.email && !readiness.server?.sms && !readiness.server?.whatsappTwilio && !readiness.server?.whatsappCloud ? "none set" : ""}.</div>
                ) : (
                  <div className="alert alert-error">Gateway check failed: {readiness.error}</div>
                )
              ) : null}
              <div className="form-row">
                <Field label="Gateway URL" hint="Leave empty to use /api/send-message."><input value={draftSettings.gatewayUrl} onChange={(e) => setDraftSettings({ ...draftSettings, gatewayUrl: e.target.value })} placeholder="/api/send-message" /></Field>
                <Field label="Gateway key (optional)" hint="Match SEND_GATEWAY_KEY on the server if it is set."><input type="password" value={draftSettings.gatewayKey} onChange={(e) => setDraftSettings({ ...draftSettings, gatewayKey: e.target.value })} /></Field>
              </div>
              <div className="actions">
                <button className="btn" onClick={() => void testGateway()} disabled={checking}>{checking ? "Checking…" : "Test gateway"}</button>
                <button className="btn btn-primary" onClick={saveSettings}>Save keys</button>
              </div>

              <h4 className="form-section-title">Email (Resend)</h4>
              <div className="form-row">
                <Field label="From name"><input value={draftSettings.email.fromName} onChange={(e) => setDraftSettings({ ...draftSettings, email: { ...draftSettings.email, fromName: e.target.value } })} placeholder="School name" /></Field>
                <Field label="From email"><input value={draftSettings.email.fromEmail} onChange={(e) => setDraftSettings({ ...draftSettings, email: { ...draftSettings.email, fromEmail: e.target.value } })} placeholder="office@yourschool.com" /></Field>
              </div>
              <Field label="Email API key"><input type="password" value={draftSettings.email.apiKey} onChange={(e) => setDraftSettings({ ...draftSettings, email: { ...draftSettings.email, apiKey: e.target.value } })} placeholder="re_..." /></Field>

              <h4 className="form-section-title">SMS (BulkSMSGH or another Ghana SMS gateway)</h4>
              <div className="form-row">
                <Field label="SMS endpoint"><input value={draftSettings.sms.endpoint} onChange={(e) => setDraftSettings({ ...draftSettings, sms: { ...draftSettings.sms, endpoint: e.target.value } })} placeholder="https://sms.bulksmsgh.com/api/sms/send" /></Field>
                <Field label="Sender ID"><input value={draftSettings.sms.senderId} onChange={(e) => setDraftSettings({ ...draftSettings, sms: { ...draftSettings.sms, senderId: e.target.value } })} placeholder="School name" /></Field>
              </div>
              <Field label="SMS API key"><input type="password" value={draftSettings.sms.apiKey} onChange={(e) => setDraftSettings({ ...draftSettings, sms: { ...draftSettings.sms, apiKey: e.target.value } })} /></Field>

              <h4 className="form-section-title">WhatsApp</h4>
              <Field label="WhatsApp provider" hint="Twilio sends text only. WhatsApp Cloud API (Meta) sends text and PDF report sheets.">
                <select value={draftSettings.whatsapp.mode} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, mode: e.target.value as "twilio" | "cloud" } })}>
                  <option value="cloud">WhatsApp Cloud API (Meta) – text + PDF</option>
                  <option value="twilio">Twilio WhatsApp – text only</option>
                </select>
              </Field>
              {draftSettings.whatsapp.mode === "cloud" ? (
                <>
                  <div className="form-row">
                    <Field label="Phone number ID"><input value={draftSettings.whatsapp.phoneNumberId} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, phoneNumberId: e.target.value } })} placeholder="123456789012345" /></Field>
                    <Field label="Permanent access token"><input type="password" value={draftSettings.whatsapp.accessToken} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, accessToken: e.target.value } })} /></Field>
                  </div>
                  <div className="form-row">
                    <Field label="Approved template name (optional)" hint="Used outside the 24-hour customer service window. The template needs one body text variable."><input value={draftSettings.whatsapp.templateName} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, templateName: e.target.value } })} placeholder="school_report_notice" /></Field>
                    <Field label="Template language"><input value={draftSettings.whatsapp.templateLang} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, templateLang: e.target.value } })} placeholder="en" /></Field>
                  </div>
                </>
              ) : (
                <div className="form-row">
                  <Field label="Account SID"><input value={draftSettings.whatsapp.accountSid} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, accountSid: e.target.value } })} placeholder="AC..." /></Field>
                  <Field label="Auth token"><input type="password" value={draftSettings.whatsapp.authToken} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, authToken: e.target.value } })} /></Field>
                  <Field label="WhatsApp from"><input value={draftSettings.whatsapp.from} onChange={(e) => setDraftSettings({ ...draftSettings, whatsapp: { ...draftSettings.whatsapp, from: e.target.value } })} placeholder="whatsapp:+14155238886" /></Field>
                </div>
              )}
              <div className="actions">
                <button className="btn btn-primary" onClick={saveSettings}>Save keys</button>
              </div>
              <p className="muted" style={{ marginBottom: 0 }}>
                Server environment variables (optional): RESEND_API_KEY, EMAIL_FROM, BULKSMSGH_API_KEY, SMS_SENDER_ID, SMS_ENDPOINT, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_TEMPLATE_NAME, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM, SEND_GATEWAY_KEY.
              </p>
            </div>
          </Card>

          <Card style={{ alignSelf: "start" }}>
            <CardHead title="School communication rules" action={<button className="btn btn-primary" onClick={saveCommSettings}>Save rules</button>} />
            <div className="card-body">
              <div className="form-row">
                <Field label="SMS characters (one part)" hint="Most networks use 160."><input type="number" value={commDraft.smsMaxChars} onChange={(e) => setCommDraft({ ...commDraft, smsMaxChars: Number(e.target.value) })} /></Field>
                <Field label="Characters per part when split" hint="Most networks use 153."><input type="number" value={commDraft.smsMultiSplit} onChange={(e) => setCommDraft({ ...commDraft, smsMultiSplit: Number(e.target.value) })} /></Field>
                <Field label="Cost per SMS part (GH₵)" hint="Used for the estimate only."><input type="number" step="0.01" value={commDraft.smsCost} onChange={(e) => setCommDraft({ ...commDraft, smsCost: Number(e.target.value) })} /></Field>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 12 }}>
                <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={commDraft.reportSmsIncludeGrade} onChange={(e) => setCommDraft({ ...commDraft, reportSmsIncludeGrade: e.target.checked })} /> Include the overall grade in the result SMS</label>
                <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={commDraft.reportSmsIncludePosition} onChange={(e) => setCommDraft({ ...commDraft, reportSmsIncludePosition: e.target.checked })} /> Include the class position in the result SMS</label>
                <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={commDraft.allowParentBulk} onChange={(e) => setCommDraft({ ...commDraft, allowParentBulk: e.target.checked })} /> Allow general messages to parents and guardians</label>
              </div>
              <p className="muted">The result SMS never includes subjects, marks or totals. It sends the grade and position only, as set above.</p>
              <div className="actions">
                <button className="btn btn-primary" onClick={saveCommSettings}>Save rules</button>
              </div>
              {commSettings.updatedAt ? <p className="muted">Last saved by {commSettings.updatedBy || "admin"} on {stamp(commSettings.updatedAt)}.</p> : null}

              <h4 className="form-section-title">Who can use this center</h4>
              <p className="muted" style={{ marginBottom: 0 }}>
                Developer, school administrator, head teacher and super admins (regional, district, circuit, school IT) can open the Communication Center, approve results, send messages and change these settings. Teachers and other staff do not see it. Keys stay in this browser and are sent only to the message gateway for each message.
              </p>
            </div>
          </Card>
        </div>
      ) : null}
    </>
  );
}
