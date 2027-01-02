import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import { StoreProvider, useStore } from "./lib/StoreContext";
import { hasAdminAccess } from "./lib/types";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Students from "./pages/Students";
import IdCards from "./pages/IdCards";
import StudentProfile from "./pages/StudentProfile";
import Classes from "./pages/Classes";
import ClassDetail from "./pages/ClassDetail";
import EditClass from "./pages/EditClass";
import Scores from "./pages/Scores";
import Attendance from "./pages/Attendance";
import Reports from "./pages/Reports";
import Fees from "./pages/Fees";
import Settings from "./pages/Settings";
import Timetable from "./pages/Timetable";
import Teachers from "./pages/Teachers";
import Analytics from "./pages/Analytics";
import Notices from "./pages/Notices";
import Tutorials from "./pages/Tutorials";
import QuickPay from "./pages/QuickPay";
import Promotion from "./pages/Promotion";
import BatchReports from "./pages/BatchReports";
import StaffAttendance from "./pages/StaffAttendance";
import StaffLeave from "./pages/StaffLeave";
import { Expenses, Health, Inventory, Library, Messages, Visitors } from "./pages/operations";
import MyTimetable from "./pages/MyTimetable";
import { Exams, HomeworkBoard, SchoolCalendar, Transport } from "./pages/extras";
import { Clubs, DutyRoster, GuardianMeetings, Scholarships } from "./pages/extras2";
import { CommentBank, QuestionBank, Requisitions } from "./pages/extras3";
import { ExamBuilder } from "./pages/examBuilder";
import Payroll from "./pages/Payroll";
import { FindTeacher, PassRate, RateSystem, SubjectPerformance } from "./pages/extras4";
import { Dropouts, SituationalReport, StaffMeetings } from "./pages/extras5";
import {
  Aptitude,
  AITeacher,
  CPDPortal,
  CTExplorer,
  GESHub,
  NTCPortal,
  PLCCompletion,
  PLCPortal,
  PreTraining,
  RateTraining,
  SchemeLibrary,
} from "./pages/learning";
import {
  BECEReadiness,
  BECEResults,
  Conduct,
  KGProgress,
  MockBECE,
  RealWAECGrading,
  SBAEntry,
  SubjectAssignments,
} from "./pages/academics";
import {
  AccessCodes,
  Appraisal,
  EnrollmentSummary,
  HR,
  Parents,
  PersonalRecord,
  TeacherAttendance,
  TeacherSummary,
} from "./pages/people";
import {
  Broadsheet,
  ClassMasterSheet,
  ESPIndicators,
  GradeMasterSheet,
  PerformanceProfile,
  SchoolOverview,
  SchoolReport,
  SPIP,
} from "./pages/reporting";
import { AIInsights, Predictive, StudentCompare, TermComparison, YearOverYear } from "./pages/insights";
import { Accessibility, ProfileSecurity, ReferEarn, Support, Tickets } from "./pages/account";
import { UserManagement } from "./pages/Admin";
import { SuperAdmin } from "./pages/superadmin";
import { isSeniorRole } from "./lib/hierarchy";
import { ShacomputecAI } from "./pages/shacomputec";
import { ActivationScreen } from "./pages/activation";
import { DeveloperConsole } from "./pages/developer";
import BuyLicense from "./pages/buy";
import { PublicSchoolWebsite, SchoolWebsiteAdmin } from "./pages/website";
import { MockWASCE, WASSCEGrading, WASSCEReadiness, WASSCEResults } from "./pages/shs";
import Landing from "./pages/landing";
import { PublicAdmissions } from "./pages/admissions";
import HeadteacherVet from "./pages/headteacherVet";
import LessonVetting from "./pages/lessonVetting";
import { AdmissionAdmin } from "./pages/admissionAdmin";
import { SmsCenter } from "./pages/integrations";
import { CommunicationCenter } from "./pages/communication";
import { useLicenseState } from "./lib/useLicense";

function Router() {
  const { user, portalLevel } = useStore();
  const isShs = portalLevel === "shs";
  const location = useLocation();
  const { license, reload } = useLicenseState();
  const path = location.pathname.replace(/\/+$/, "") || "/";
  // The public landing page and school website open without sign in.
  if (path === "/site" || path.startsWith("/site/")) return <PublicSchoolWebsite />;
  // The admission portal opens for parents and applicants without sign in.
  if (path === "/admissions" || path.startsWith("/admissions/")) return <PublicAdmissions />;
  // The headteacher opens a lesson plan vetting link without sign in.
  if (path === "/vet") return <HeadteacherVet />;
  if (!user) {
    if (path === "/login") return <Login />;
    if (path === "/") return <Landing />;
    return <Navigate to="/" replace />;
  }
  // A signed-in staff member goes to the dashboard, not the sign-in page.
  if (path === "/login") return <Navigate to="/" replace />;
  const isTeacher = user.role === "teacher";
  const isDeveloper = user.role === "developer";
  const isAdmin = hasAdminAccess(user.role);
  const isSuperAdmin = isSeniorRole(user.role);
  if (!isDeveloper) {
    if (!license) {
      return (
        <div className="activation-page">
          <div className="activation-card">
            <h1>Checking your license…</h1>
            <p className="muted">Please wait a moment.</p>
          </div>
        </div>
      );
    }
    if (license.status === "expired") {
      return <ActivationScreen state={license} onActivated={reload} />;
    }
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="shacomputec-ai" element={<ShacomputecAI />} />
        <Route path="tutorials" element={<Tutorials />} />
        <Route path="students" element={<Students />} />
        <Route path="id-cards" element={<IdCards />} />
        <Route path="students/:id" element={<StudentProfile />} />
        <Route path="classes" element={<Classes />} />
        <Route path="classes/:id" element={<ClassDetail />} />
        <Route path="classes/:id/edit" element={<EditClass />} />
        <Route path="timetable" element={<Timetable />} />
        <Route path="my-timetable" element={<MyTimetable />} />
        <Route path="exams" element={<Exams />} />
        <Route path="homework" element={<HomeworkBoard />} />
        <Route path="transport" element={<Transport />} />
        <Route path="calendar" element={<SchoolCalendar />} />
        <Route path="scholarships" element={isTeacher ? <Navigate to="/" replace /> : <Scholarships />} />
        <Route path="clubs" element={<Clubs />} />
        <Route path="duty" element={<DutyRoster />} />
        <Route path="meetings" element={<GuardianMeetings />} />
        <Route path="question-bank" element={<QuestionBank />} />
        <Route path="exam-builder" element={<ExamBuilder />} />
        <Route path="comment-bank" element={<CommentBank />} />
        <Route path="requisitions" element={<Requisitions />} />
        <Route path="payroll" element={isAdmin ? <Payroll /> : <Navigate to="/" replace />} />
        <Route path="rate-system" element={<RateSystem />} />
        <Route path="find-teacher" element={<FindTeacher />} />
        <Route path="pass-rate" element={<PassRate />} />
        <Route path="subject-performance" element={<SubjectPerformance />} />
        <Route path="situational-report" element={<SituationalReport />} />
        <Route path="dropouts" element={<Dropouts />} />
        <Route path="staff-meetings" element={<StaffMeetings />} />
        <Route path="scores" element={<Scores />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="reports" element={<Reports />} />
        <Route path="notices" element={<Notices />} />

        <Route path="conduct" element={<Conduct />} />
        <Route path="sba" element={<SBAEntry />} />
        <Route path="subject-assignments" element={<SubjectAssignments />} />
        <Route path="kg-progress" element={isShs ? <Navigate to="/" replace /> : <KGProgress />} />
        <Route path="bece-results" element={isShs ? <Navigate to="/" replace /> : <BECEResults />} />
        <Route path="mock-bece" element={isShs ? <Navigate to="/" replace /> : <MockBECE />} />
        <Route path="wasce-results" element={isShs ? <WASSCEResults /> : <Navigate to="/" replace />} />
        <Route path="mock-wasce" element={isShs ? <MockWASCE /> : <Navigate to="/" replace />} />
        <Route path="real-bece-grading" element={isShs ? <WASSCEGrading /> : <RealWAECGrading />} />
        <Route path="bece-readiness" element={isShs ? <WASSCEReadiness /> : <BECEReadiness />} />
        <Route path="promotion" element={isAdmin ? <Promotion /> : <Navigate to="/" replace />} />

        <Route path="parents" element={<Parents />} />
        <Route path="teacher-summary" element={<TeacherSummary />} />
        <Route path="enrollment-summary" element={<EnrollmentSummary />} />
        <Route path="my-record" element={<PersonalRecord />} />
        <Route path="hr" element={isTeacher ? <Navigate to="/" replace /> : <HR />} />
        <Route path="appraisal" element={isTeacher ? <Navigate to="/" replace /> : <Appraisal />} />
        <Route path="teacher-attendance" element={isTeacher ? <Navigate to="/" replace /> : <TeacherAttendance />} />
        <Route path="my-attendance" element={<StaffAttendance />} />
        <Route path="access-codes" element={isAdmin ? <AccessCodes /> : <Navigate to="/" replace />} />
        <Route path="user-management" element={isAdmin ? <UserManagement /> : <Navigate to="/" replace />} />
        <Route path="super-admin" element={isSuperAdmin || isDeveloper ? <SuperAdmin /> : <Navigate to="/" replace />} />
        <Route path="sms-center" element={isTeacher ? <Navigate to="/" replace /> : <SmsCenter />} />
        <Route
          path="communication"
          element={
            user.role === "admin" || user.role === "head" || user.role === "developer" || isSuperAdmin ? (
              <CommunicationCenter />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route path="website" element={isTeacher ? <Navigate to="/" replace /> : <SchoolWebsiteAdmin />} />
        <Route path="admission" element={isAdmin || user.role === "head" ? <AdmissionAdmin /> : <Navigate to="/" replace />} />
        <Route path="buy" element={isDeveloper ? <BuyLicense /> : <Navigate to="/" replace />} />
        <Route path="developer-console" element={isDeveloper ? <DeveloperConsole /> : <Navigate to="/" replace />} />

        <Route path="overview" element={<SchoolOverview />} />
        <Route path="performance" element={<PerformanceProfile />} />
        <Route path="broadsheet" element={<Broadsheet />} />
        <Route path="master-sheet" element={<ClassMasterSheet />} />
        <Route path="grade-master-sheet" element={<GradeMasterSheet />} />
        <Route path="school-report" element={isTeacher ? <Navigate to="/" replace /> : <SchoolReport />} />
        <Route path="spip" element={isTeacher ? <Navigate to="/" replace /> : <SPIP />} />
        <Route path="esp" element={<ESPIndicators />} />
        <Route path="batch-reports" element={<BatchReports />} />
        <Route path="library" element={<Library />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="messages" element={<Messages />} />
        <Route path="expenses" element={isTeacher ? <Navigate to="/" replace /> : <Expenses />} />
        <Route path="health" element={<Health />} />
        <Route path="visitors" element={<Visitors />} />
        <Route path="leave" element={<StaffLeave />} />

        <Route path="insights" element={<AIInsights />} />
        <Route path="compare" element={<StudentCompare />} />
        <Route path="yoy" element={<YearOverYear />} />
        <Route path="terms" element={<TermComparison />} />
        <Route path="predictive" element={<Predictive />} />

        <Route path="ai-teacher" element={<AITeacher />} />
        <Route path="lesson-vetting" element={<LessonVetting />} />
        <Route path="learning-hub" element={<GESHub />} />
        <Route path="cpd" element={<CPDPortal />} />
        <Route path="pre-training" element={<PreTraining />} />
        <Route path="rate-training" element={<RateTraining />} />
        <Route path="plc" element={<PLCPortal />} />
        <Route path="plc-completion" element={<PLCCompletion />} />
        <Route path="ntc" element={<NTCPortal />} />
        <Route path="aptitude" element={<Aptitude />} />
        <Route path="schemes" element={<SchemeLibrary />} />
        <Route path="ct-explorer" element={<CTExplorer />} />

        <Route path="fees" element={isTeacher ? <Navigate to="/" replace /> : <Fees />} />
        <Route path="quick-pay" element={<QuickPay />} />

        <Route path="profile" element={<ProfileSecurity />} />
        <Route path="accessibility" element={<Accessibility />} />
        <Route path="refer" element={<ReferEarn />} />
        <Route path="support" element={<Support />} />
        <Route path="tickets" element={<Tickets />} />

        <Route path="teachers" element={isTeacher ? <Navigate to="/" replace /> : <Teachers />} />
        <Route path="analytics" element={isTeacher ? <Navigate to="/" replace /> : <Analytics />} />
        <Route path="settings" element={isAdmin ? <Settings /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Router />
    </StoreProvider>
  );
}
