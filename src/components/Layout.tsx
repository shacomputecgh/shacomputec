import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ScopedStore, useStore } from "../lib/StoreContext";
import { staffTitle } from "../lib/store";
import { findTeacherForUser } from "../lib/staffAttendance";
import { printPage, savePagePdf } from "../lib/pdf";
import DeveloperFooter from "./DeveloperFooter";
import { PageWatermark } from "./Watermark";
import { useLicenseState } from "../lib/useLicense";
import { GHANAIAN_LANGUAGES, useI18n } from "../lib/language";
import { hasAdminAccess } from "../lib/types";
import type { Role, SchoolLevel } from "../lib/types";
import { Avatar } from "./ui";

const icon = (path: string) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={path} />
  </svg>
);

const P = {
  home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5",
  book: "M4 4h7v16H4zM13 4h7v16h-7z",
  students: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  classes: "M3 21V8l9-5 9 5v13M9 21v-6h6v6",
  scores: "M4 19V5m0 14h16M8 16v-5m4 5V8m4 8v-3",
  calendar: "M8 2v3m8-3v3M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
  report: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M9 13h6M9 17h4",
  money: "M12 2v20M17 6.5c0-1.9-2.2-3-5-3s-5 1.1-5 3 2.2 3 5 3 5 1.1 5 3-2.2 3-5 3-5-1.1-5-3",
  chart: "M4 20V10m5 10V4m5 16v-7m5 7V8",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18",
  people: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm14 18v-2a4 4 0 0 0-3-3.87",
  bank: "M3 10 12 3l9 7M5 10v10h14V10M9 20v-6h6v6",
  bell: "M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Zm13-4a7 7 0 0 1 0 10",
  cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-3a8 8 0 0 1-.1 1.2l2 1.6-2 3.4-2.4-1a8 8 0 0 1-2 1.2l-.3 2.6h-4l-.3-2.6a8 8 0 0 1-2-1.2l-2.4 1-2-3.4 2-1.6A8 8 0 0 1 4 12c0-.4 0-.8.1-1.2l-2-1.6 2-3.4 2.4 1a8 8 0 0 1 2-1.2L8.8 3h4l.3 2.6a8 8 0 0 1 2 1.2l2.4-1 2 3.4-2 1.6c.1.4.1.8.1 1.2Z",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  key: "M15 7a4 4 0 1 1-3.5 6L5 19.5H2v-3L8.5 10A4 4 0 0 1 15 7Z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18",
  grad: "M2 9l10-5 10 5-10 5L2 9Zm4 3v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5",
  life: "M12 3v3m0 12v3M5 12H2m20 0h-3M7 7 5 5m14 14-2-2M17 7l2-2M5 19l2-2M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z",
  heart: "M20 8.5a4.5 4.5 0 0 0-8-2.8 4.5 4.5 0 0 0-8 2.8c0 5 8 11 8 11s8-6 8-11Z",
  bag: "M6 7V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2M3 7h18l-1.5 13h-15L3 7Z",
  door: "M4 21V4a1 1 0 0 1 1-1h9v18M14 21h6M14 12h.01",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
};

interface NavItem {
  to: string;
  label: string;
  /** Label used in the Senior High School management system. */
  shsLabel?: string;
  icon: string;
  roles?: Role[];
  /** The level systems that show this page. Empty means both. */
  levels?: SchoolLevel[];
  /** Show this page to teachers and to any staff account linked to a teacher record. */
  needsTeacher?: boolean;
  end?: boolean;
}

const GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Main",
    items: [
      { to: "/", label: "Dashboard", icon: P.home, end: true },
      { to: "/shacomputec-ai", label: "Shacomputec AI", icon: P.spark },
    ],
  },
  {
    title: "Teacher Links",
    items: [
      { to: "https://ges-mis.org/dashboard/admin/login.php", label: "GESMIS (GES)", icon: P.globe },
      { to: "https://tpg.ntc.gov.gh/account/login/teacher", label: "NTC Teacher's Portal", icon: P.grad },
      { to: "https://census.moegh.com", label: "Emis Census (MoE)", icon: P.file },
      { to: "https://gogepayservices.com", label: "Payslip", icon: P.money },
      { to: "https://gogepv.com", label: "GoG PV Validation", icon: P.file },
      { to: "https://www.gespensions.com.gh/crm/member/login.php", label: "GESOPS", icon: P.bank },
      { to: "https://portal.ssnit.org.gh/login", label: "SSNIT", icon: P.bank },
      { to: "https://keeppremiumsolutionsras3.com/", label: "Schools Learning Outcome Analysis System", icon: P.chart },
      { to: "https://gedplatform.com/login.html", label: "GEDP", icon: P.book },
    ],
  },
  {
    title: "Student & Academic",
    items: [
      { to: "/students", label: "Student Management", icon: P.students },
      { to: "/id-cards", label: "ID Card Builder", icon: P.report },
      { to: "/classes", label: "Class Management", icon: P.classes },
      { to: "/conduct", label: "Conduct Management", icon: P.life },
      { to: "/scores", label: "Scores Management", icon: P.scores },
      { to: "/sba", label: "SBA Scores Entry", shsLabel: "SHS SBA", icon: P.file },
      { to: "/subject-assignments", label: "Subject Assignments", icon: P.grad },
      { to: "/kg-progress", label: "KG Progress Entry", icon: P.spark, levels: ["basic"] },
      { to: "/attendance", label: "Pupil Attendance", icon: P.calendar },
      { to: "/bece-results", label: "BECE Results", icon: P.report, levels: ["basic"] },
      { to: "/mock-bece", label: "Mock BECE", icon: P.grad, levels: ["basic"] },
      { to: "/wasce-results", label: "WASSCE Results", icon: P.report, levels: ["shs"] },
      { to: "/mock-wasce", label: "Mock WASSCE", icon: P.grad, levels: ["shs"] },
      { to: "/real-bece-grading", label: "Real BECE WAEC Grading", shsLabel: "WASSCE Grading", icon: P.report },
      { to: "/bece-readiness", label: "BECE Readiness (AI)", shsLabel: "WASSCE Readiness (AI)", icon: P.spark },
      { to: "/exams", label: "Examination Timetable", icon: P.file },
      { to: "/homework", label: "Homework Board", icon: P.book },
      { to: "/clubs", label: "Clubs & Societies", icon: P.people },
      { to: "/meetings", label: "Guardian Meetings", icon: P.people },
      { to: "/question-bank", label: "Question Bank", icon: P.book },
      { to: "/exam-builder", label: "Exam Paper Builder", icon: P.file },
      { to: "/dropouts", label: "Dropouts Register", icon: P.door },
      { to: "/promotion", label: "Student Promotion", icon: P.grad, roles: ["admin"] },
    ],
  },
  {
    title: "HR Management",
    items: [
      { to: "/teachers", label: "Teachers", icon: P.people, roles: ["admin", "head"] },
      { to: "/teacher-summary", label: "Teacher Summary", icon: P.people },
      { to: "/find-teacher", label: "Find a Teacher", icon: P.students },
      { to: "/hr", label: "HR Management", icon: P.bank, roles: ["admin", "head"] },
      { to: "/teacher-attendance", label: "Teacher Attendance", icon: P.calendar, roles: ["admin", "head"] },
      { to: "/my-attendance", label: "My Attendance (Fingerprint)", icon: P.clock, needsTeacher: true },
      { to: "/appraisal", label: "Teacher Appraisal", icon: P.grad, roles: ["admin", "head"] },
      { to: "/leave", label: "Staff Leave", icon: P.clock },
      { to: "/duty", label: "Duty Roster", icon: P.calendar },
      { to: "/staff-meetings", label: "Staff Meetings", icon: P.people },
      { to: "/payroll", label: "Staff Payroll", icon: P.money, roles: ["admin"] },
      { to: "/access-codes", label: "Subject Teacher Access Codes", icon: P.key, roles: ["admin"] },
    ],
  },
  {
    title: "Reports",
    items: [
      { to: "/overview", label: "School Overview", icon: P.chart },
      { to: "/performance", label: "School Performance Profile", icon: P.grad },
      { to: "/broadsheet", label: "Class Broadsheet", icon: P.file },
      { to: "/master-sheet", label: "Class Master Sheet", icon: P.file },
      { to: "/grade-master-sheet", label: "Grade Master Sheet", icon: P.file },
      { to: "/reports", label: "Student Reports", icon: P.report },
      { to: "/batch-reports", label: "Batch Report Cards", icon: P.report },
      { to: "/comment-bank", label: "Report Comment Bank", icon: P.file },
      { to: "/pass-rate", label: "Pass Rate Summary", icon: P.chart },
      { to: "/situational-report", label: "Situational Report", icon: P.file },
      { to: "/school-report", label: "Submit School Report", icon: P.file, roles: ["admin", "head"] },
      { to: "/spip", label: "SPIP Management", icon: P.book, roles: ["admin", "head"] },
      { to: "/esp", label: "ESP Indicators", icon: P.globe },
      { to: "/enrollment-summary", label: "Enrollment Summary", icon: P.chart },
      { to: "/parents", label: "Parent / Guardian Info", icon: P.people },
      { to: "/timetable", label: "Timetable", icon: P.calendar },
      { to: "/my-timetable", label: "My Timetable", icon: P.clock },
    ],
  },
  {
    title: "Insights & Analytics",
    items: [
      { to: "/insights", label: "AI Insights", icon: P.spark },
      { to: "/analytics", label: "School Analytics", icon: P.chart },
      { to: "/compare", label: "Student Comparison", icon: P.chart },
      { to: "/yoy", label: "Year-over-Year", icon: P.chart },
      { to: "/terms", label: "Term Comparison", icon: P.chart },
      { to: "/predictive", label: "Predictive Analytics", icon: P.spark },
      { to: "/subject-performance", label: "Subject Performance Overview", icon: P.chart },
    ],
  },
  {
    title: "Teaching & Learning",
    items: [
      { to: "/ai-teacher", label: "AI Teacher Assistant", icon: P.spark },
      { to: "/lesson-vetting", label: "Lesson Vetting & Signatures", icon: P.file },
      { to: "/vet", label: "Headteacher Vetting", icon: P.file, roles: ["head"] },
      { to: "/learning-hub", label: "GES Learning Hub", icon: P.grad },
      { to: "/cpd", label: "CPD Portal", icon: P.life },
      { to: "/pre-training", label: "Pre-Training Survey", icon: P.file },
      { to: "/rate-training", label: "Rate My Training", icon: P.report },
      { to: "/plc", label: "PLC Portal", icon: P.people },
      { to: "/plc-completion", label: "PLC & NTC Completion", icon: P.file },
      { to: "/ntc", label: "NTC Portal", icon: P.grad },
      { to: "/aptitude", label: "Teachers Aptitude Test Preparation", icon: P.book },
      { to: "/schemes", label: "Scheme of Work Library", icon: P.file },
      { to: "/ct-explorer", label: "Ghana CT Explorer", icon: P.globe },
    ],
  },
  {
    title: "School Operations",
    items: [
      { to: "/library", label: "Library", icon: P.book },
      { to: "/inventory", label: "Inventory", icon: P.bag },
      { to: "/expenses", label: "Expenses", icon: P.money, roles: ["admin", "head"] },
      { to: "/health", label: "Health Records", icon: P.heart },
      { to: "/visitors", label: "Visitors Log", icon: P.door },
      { to: "/transport", label: "Transport Routes", icon: P.grid },
      { to: "/scholarships", label: "Scholarships & Bursaries", icon: P.grad, roles: ["admin", "head"] },
      { to: "/requisitions", label: "Store Requisitions", icon: P.bag },
      { to: "/messages", label: "Guardian Messages", icon: P.bell },
      { to: "/fees", label: "Finance", icon: P.money, roles: ["admin", "head"] },
      { to: "/quick-pay", label: "Quick Payment", icon: P.money },
    ],
  },
  {
    title: "Account & Support",
    items: [
      { to: "/my-record", label: "My Personal Record", icon: P.user },
      { to: "/profile", label: "My Profile & Security", icon: P.user },
      { to: "/accessibility", label: "Accessibility", icon: P.life },
      { to: "/refer", label: "Refer & Earn", icon: P.people },
      { to: "/support", label: "My Support", icon: P.bell },
      { to: "/tickets", label: "Support Tickets", icon: P.file },
      { to: "/rate-system", label: "System Usage Satisfaction", icon: P.spark },
    ],
  },
  {
    title: "Administration",
    items: [
      { to: "/super-admin", label: "Super Admin Control", icon: P.key, roles: ["regional", "district", "circuit", "it"] },
      { to: "/user-management", label: "User Management", icon: P.people, roles: ["admin"] },
      { to: "/settings", label: "Admin Settings", icon: P.cog, roles: ["admin"] },
      { to: "/communication", label: "Communication Center", icon: P.bell, roles: ["admin", "head", "regional", "district", "circuit", "it"] },
      { to: "/sms-center", label: "SMS Center & API Settings", icon: P.bell, roles: ["admin", "head"] },
      { to: "/website", label: "School Website", icon: P.globe, roles: ["admin", "head"] },
      { to: "/admission", label: "Admission Management", icon: P.file, roles: ["admin", "head"] },
      { to: "/notices", label: "Notices", icon: P.bell },
      { to: "/calendar", label: "School Calendar", icon: P.calendar },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/": "Dashboard",
  "/shacomputec-ai": "Shacomputec AI",
  "/tutorials": "System Tutorials",
  "/students": "Student Management",
  "/id-cards": "ID Card Builder",
  "/classes": "Class Management",
  "/conduct": "Conduct Management",
  "/scores": "Scores Management",
  "/sba": "SBA Scores Entry",
  "/subject-assignments": "Subject Assignments",
  "/kg-progress": "KG Progress Entry",
  "/attendance": "Pupil Attendance",
  "/bece-results": "BECE Results",
  "/mock-bece": "Mock BECE",
  "/wasce-results": "WASSCE Results",
  "/mock-wasce": "Mock WASSCE",
  "/real-bece-grading": "Real BECE WAEC Grading",
  "/bece-readiness": "BECE Readiness (AI)",
  "/parents": "Parent / Guardian Info",
  "/hr": "HR Management",
  "/teacher-attendance": "Teacher Attendance",
  "/my-attendance": "My Attendance (Fingerprint)",
  "/appraisal": "Teacher Appraisal",
  "/teacher-summary": "Teacher Summary",
  "/enrollment-summary": "Enrollment Summary",
  "/my-record": "My Personal Record",
  "/access-codes": "Subject Teacher Access Codes",
  "/user-management": "System Administration",
  "/super-admin": "Super Admin Control",
  "/overview": "School Overview",
  "/performance": "School Performance Profile",
  "/broadsheet": "Class Broadsheet",
  "/master-sheet": "Class Master Sheet",
  "/grade-master-sheet": "Grade Master Sheet",
  "/reports": "Student Reports",
  "/school-report": "Submit School Report",
  "/spip": "SPIP Management",
  "/esp": "ESP Indicators",
  "/timetable": "Timetable",
  "/my-timetable": "My Timetable",
  "/exams": "Examination Timetable",
  "/homework": "Homework Board",
  "/transport": "Transport Routes",
  "/calendar": "School Calendar",
  "/scholarships": "Scholarships & Bursaries",
  "/clubs": "Clubs & Societies",
  "/duty": "Duty Roster",
  "/meetings": "Guardian Meetings",
  "/question-bank": "Question Bank",
  "/exam-builder": "Exam Paper Builder",
  "/comment-bank": "Report Comment Bank",
  "/requisitions": "Store Requisitions",
  "/payroll": "Staff Payroll",
  "/rate-system": "System Usage Satisfaction",
  "/find-teacher": "Find a Teacher",
  "/pass-rate": "Pass Rate Summary",
  "/subject-performance": "Subject Performance Overview",
  "/situational-report": "Situational Report",
  "/dropouts": "Dropouts Register",
  "/staff-meetings": "Staff Meetings",
  "/promotion": "Student Promotion",
  "/leave": "Staff Leave",
  "/batch-reports": "Batch Report Cards",
  "/library": "Library",
  "/inventory": "Inventory",
  "/expenses": "Expenses",
  "/health": "Health Records",
  "/visitors": "Visitors Log",
  "/messages": "Guardian Messages",
  "/insights": "AI Insights",
  "/compare": "Student Comparison",
  "/yoy": "Year-over-Year",
  "/terms": "Term Comparison",
  "/predictive": "Predictive Analytics",
  "/ai-teacher": "AI Teacher Assistant",
  "/lesson-vetting": "Lesson Vetting & Signatures",
  "/learning-hub": "GES Learning Hub",
  "/cpd": "CPD Portal",
  "/pre-training": "Pre-Training Survey",
  "/rate-training": "Rate My Training",
  "/plc": "PLC Portal",
  "/plc-completion": "PLC & NTC Completion",
  "/ntc": "NTC Portal",
  "/aptitude": "Teachers Aptitude Test Preparation",
  "/schemes": "Scheme of Work Library",
  "/ct-explorer": "Ghana CT Explorer",
  "/fees": "School fees",
  "/teachers": "Teachers",
  "/analytics": "School Analytics",
  "/quick-pay": "Quick Payment",
  "/profile": "My Profile & Security",
  "/accessibility": "Accessibility",
  "/refer": "Refer & Earn",
  "/support": "My Support",
  "/tickets": "Support Tickets",
  "/notices": "Notices",
  "/settings": "Admin Settings",
  "/buy": "Buy License",
  "/sms-center": "SMS Center & API Settings",
  "/communication": "Communication Center",
  "/website": "School Website",
  "/admission": "Admission Management",
  "/developer-console": "Developer Console",
};

export default function Layout() {
  const { db, user, logout, portalLevel } = useStore();
  const { lang, tr, setLang } = useI18n();
  const { pathname } = useLocation();
  const isShs = portalLevel === "shs";
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuQuery, setMenuQuery] = useState("");
  const itemLabel = (item: NavItem) => (isShs && item.shsLabel ? item.shsLabel : item.label);
  const teachingStaff = Boolean(findTeacherForUser(db, user));
  const canSee = (item: NavItem) => {
    if (user?.role === "developer") return true;
    if (item.needsTeacher) return hasAdminAccess(user?.role) || user?.role === "head" || user?.role === "teacher" || teachingStaff;
    if (item.roles && hasAdminAccess(user?.role) && item.roles.includes("admin")) return true;
    return !item.roles || item.roles.includes(user!.role);
  };
  const groups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        canSee(item) &&
        (!item.levels || item.levels.includes(portalLevel))
    ),
  })).filter((group) => group.items.length > 0);

  // Open the group that holds the current page, so the active link is visible.
  useEffect(() => {
    const match = groups.find((group) => group.items.some((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to))));
    if (match) setOpenGroup(match.title);
    setMobileOpen(false);
    setMenuQuery("");
  }, [pathname]);

  // Escape closes the open menu on a small screen.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const menuNeedle = menuQuery.trim().toLowerCase();
  const menuResults = menuNeedle
    ? groups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) =>
            `${itemLabel(item)} ${tr(itemLabel(item))} ${item.label}`.toLowerCase().includes(menuNeedle),
          ),
        }))
        .filter((group) => group.items.length > 0)
    : [];

  const { license } = useLicenseState();
  const baseTitle = pathname.startsWith("/students/") ? "Student Management" : pathname.startsWith("/classes/") ? "Class Management" : TITLES[pathname] ?? "Dashboard";
  const title = isShs && pathname === "/real-bece-grading" ? "WASSCE Grading" : isShs && pathname === "/bece-readiness" ? "WASSCE Readiness (AI)" : isShs && pathname === "/sba" ? "SHS SBA" : baseTitle;
  const linked = (pathname.startsWith("/students/") ? "/students" : pathname.startsWith("/classes/") ? "/classes" : pathname);

  const navLink = (item: NavItem) => {
    if (item.to.startsWith("http")) {
      return (
        <a
          key={item.to + item.label}
          href={item.to}
          target="_blank"
          rel="noopener noreferrer"
          className="nav-link"
          title={`Open ${item.label} in a new tab`}
        >
          {icon(item.icon)}
          <span>{tr(itemLabel(item))}</span>
          <span aria-hidden="true" style={{ marginLeft: "auto", fontSize: 11, opacity: 0.65 }}>
            ↗
          </span>
        </a>
      );
    }
    return (
      <NavLink
        key={item.to + item.label}
        to={item.to}
        end={item.end}
        className={`nav-link${item.to === linked ? " active" : ""}`}
      >
        {icon(item.icon)}
        <span>{tr(itemLabel(item))}</span>
      </NavLink>
    );
  };

  return (
    <div className={`shell${hidden ? " nav-hidden" : ""}${mobileOpen ? " mobile-open" : ""}`}>
      <a className="skip-link" href="#page-content">
        {tr("Skip to main content")}
      </a>
      <aside className="sidebar">
        <div className="brand no-translate">
          <span className="brand-mark">S</span>
          <div>
            <div className="brand-name">SkulFlow</div>
            <div className="brand-sub">by shacomputec</div>
          </div>
          <button className="icon-btn" aria-label={tr("Hide menu")} onClick={() => setHidden(true)} style={{ marginLeft: "auto" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
          </button>
        </div>

        <div className="nav-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.2-3.2" />
          </svg>
          <input
            value={menuQuery}
            onChange={(e) => setMenuQuery(e.target.value)}
            placeholder={tr("Find a page")}
            aria-label={tr("Find a page")}
          />
          {menuQuery ? (
            <button className="nav-search-clear" aria-label="Clear menu search" onClick={() => setMenuQuery("")}>
              ×
            </button>
          ) : null}
        </div>

        <div className={`brand-level${isShs ? " is-shs" : ""}`}>
          {isShs ? tr("SHS Management System") : tr("Basic School Management System")}
        </div>

        <NavLink to="/tutorials" className="nav-top">
          {icon(P.grad)}
          <span>{tr("System Tutorials")}</span>
        </NavLink>

        <nav className="nav-scroll" aria-label={tr("Main menu")}>
          {menuNeedle ? (
            menuResults.length ? (
              menuResults.map((group) => (
                <div className="nav-group" key={group.title}>
                  <div className="nav-result-title">{tr(group.title)}</div>
                  <div className="nav-sub">{group.items.map(navLink)}</div>
                </div>
              ))
            ) : (
              <p className="nav-search-empty">{tr("No page has that name.")}</p>
            )
          ) : (
            groups.map((group) => {
              const open = openGroup === group.title;
              return (
                <div className="nav-group" key={group.title}>
                  <button
                    className={`nav-toggle${open ? " open" : ""}`}
                    aria-expanded={open}
                    onClick={() => setOpenGroup(open ? null : group.title)}
                  >
                    <span className="nav-toggle-label">{tr(group.title)}</span>
                    <span className="nav-count">{group.items.length}</span>
                    <svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </button>
                  {open ? <div className="nav-sub">{group.items.map(navLink)}</div> : null}
                </div>
              );
            })
          )}
        </nav>

        <div className="sidebar-foot">
          <div className="who">{user?.name}</div>
          <div className="role">{staffTitle(user)}</div>
          <button className="btn btn-sm" onClick={logout} style={{ width: "100%" }}>
            {tr("Sign out")}
          </button>
          {user?.role === "developer" ? (
            <div className="dev-stamp sidebar-stamp no-translate">
              <img src="/developer-icon.png" alt="Shacomputec developer" />
              <div>
                <strong>Shacomputec</strong>
                <span>Hard Works Never Fail</span>
              </div>
            </div>
          ) : null}
        </div>
      </aside>

      {mobileOpen ? <div className="nav-backdrop" onClick={() => setMobileOpen(false)} /> : null}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label={tr("Show menu")} onClick={() => { if (window.innerWidth <= 900) setMobileOpen(true); else setHidden(false); }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <h2>{tr(title)}</h2>
          <div className="topbar-right">
            <select
              className="ai-lang no-print no-translate"
              aria-label="System language"
              title="System language"
              value={lang}
              onChange={(e) => setLang(e.target.value)}
            >
              {GHANAIAN_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native}
                </option>
              ))}
            </select>
            <button className="btn btn-sm no-print" onClick={printPage} title={tr("Print")}>
              {tr("Print")}
            </button>
            <button
              className="btn btn-sm no-print"
              onClick={() => void savePagePdf("page-content", `${title}.pdf`)}
              title="PDF"
            >
              PDF
            </button>
            {user?.role === "developer" ? (
              <span className="term-chip">{tr("Developer")}</span>
            ) : license?.status === "active" ? (
              <span className="term-chip">Licensed · {license.plan?.name}</span>
            ) : license?.status === "trial" ? (
              <span className="term-chip">Trial · {license.daysLeft} {license.daysLeft === 1 ? "day" : "days"} left</span>
            ) : license?.status === "expired" ? (
              <span className="term-chip">{tr("Trial ended")}</span>
            ) : null}
            <span className="term-chip">
              {tr("Term")} {db.school.term} · {db.school.academicYear}
            </span>
            <Avatar name={user?.name ?? "User"} />
          </div>
        </header>
        <main className="content" id="page-content" tabIndex={-1}>
          <ScopedStore>
            <Outlet />
          </ScopedStore>
          <PageWatermark source={db.school} />
          <DeveloperFooter />
        </main>
      </div>
    </div>
  );
}
