import { Link } from "react-router-dom";
import { useStore } from "../lib/StoreContext";
import { useI18n } from "../lib/language";
import {
  addShsClasses,
  attendanceRate,
  averageLabel,
  balanceFor,
  classAverage,
  classNameById,
  collectedFor,
  displayClass,
  expectedFor,
  formatPercent,
  money,
  rankedClass,
  sbaParts,
  subjectsForClass,
  teacherClasses,
  todayISO,
} from "../lib/store";
import { managementTitle } from "../lib/level";
import type { DB } from "../lib/types";
import { Avatar, Badge, Bar, Card, CardHead, Stat, plural } from "../components/ui";

/** Official websites teachers use often. Each link opens in a new tab. */
const TEACHER_LINKS = [
  { name: "GESMIS (GES)", url: "https://ges-mis.org/dashboard/admin/login.php" },
  { name: "NTC Teacher's Portal", url: "https://tpg.ntc.gov.gh/account/login/teacher" },
  { name: "Emis Census (MoE)", url: "https://census.moegh.com" },
  { name: "Payslip", url: "https://gogepayservices.com" },
  { name: "GoG PV Validation", url: "https://gogepv.com" },
  { name: "GESOPS", url: "https://www.gespensions.com.gh/crm/member/login.php" },
  { name: "SSNIT", url: "https://portal.ssnit.org.gh/login" },
];

/* Small pictures for the four tiles at the top of the page. */
function PeopleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}
function TrendIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 17 6-6 4 4 8-8" />
      <path d="M16 7h5v5" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
function CalendarIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function subjectAverages(db: DB, classIds: string[], term: number) {
  return db.subjects
    .map((subject) => {
      const ids = db.students.filter((s) => classIds.includes(s.classId)).map((s) => s.id);
      const rows = ids.map((sid) => sbaParts(db, sid, subject.id, term).total).filter((t) => t > 0);
      const average = rows.length ? rows.reduce((sum, t) => sum + t, 0) / rows.length : 0;
      return { subject, average, count: rows.length };
    })
    .filter((row) => row.count > 0);
}

function attendanceTrend(db: DB, studentIds: string[]) {
  const dates = Array.from(new Set(db.attendance.map((a) => a.date))).sort().slice(-6);
  return dates.map((date) => {
    const rows = db.attendance.filter((a) => a.date === date && studentIds.includes(a.studentId));
    const present = rows.filter((r) => r.status !== "absent").length;
    return { date, rate: rows.length ? (present / rows.length) * 100 : 0 };
  });
}

export default function Dashboard() {
  const { db, user, update, portalLevel } = useStore();
  const { tr } = useI18n();
  const isShs = portalLevel === "shs";
  const canSetup = user?.role === "admin" || user?.role === "head" || user?.role === "developer";
  const needsShsSetup = isShs && db.classes.length === 0;
  const term = db.school.term;
  const classes = teacherClasses(db, user!);
  const classIds = classes.map((c) => c.id);
  const students = db.students.filter((s) => classIds.includes(s.classId) && s.active);
  const ids = students.map((s) => s.id);
  const attendance = attendanceRate(db, ids);
  const today = db.attendance.filter((a) => a.date === todayISO() && ids.includes(a.studentId));
  const todayRate = today.length ? (today.filter((a) => a.status !== "absent").length / today.length) * 100 : 0;

  const schoolAverage = (() => {
    const rows = ids.flatMap((sid) => {
      // Use the subjects the pupil studies so SBA totals are counted too.
      const student = db.students.find((s) => s.id === sid);
      const subjects = student ? subjectsForClass(db, student.classId) : [];
      return subjects.map((s) => sbaParts(db, sid, s.id, term).total).filter((t) => t > 0);
    });
    return rows.length ? rows.reduce((sum, t) => sum + t, 0) / rows.length : 0;
  })();

  const ranked = classes.flatMap((c) => rankedClass(db, c.id, term)).sort((a, b) => b.average - a.average);
  const top = ranked.filter((r) => r.average > 0).slice(0, 5);
  const support = ranked.filter((r) => r.average > 0).slice(-5).reverse();
  const subjects = subjectAverages(db, classIds, term).sort((a, b) => b.average - a.average);
  const trend = attendanceTrend(db, ids);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const longDate = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const collected = collectedFor(db, term);
  const expected = expectedFor(db, term);
  const collectedShare = expected ? Math.round((collected / expected) * 100) : 0;
  const owing = db.students.filter((s) => s.active).reduce((count, s) => count + (balanceFor(db, s, term) > 0 ? 1 : 0), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            {tr(greeting)}, {user?.name.split(" ")[0]}
          </h1>
          <p>
            {tr(managementTitle(portalLevel))} · Term {term} summary for{" "}
            {classes.length === 1 ? classes[0].name : `${classes.length} classes`} · {longDate}
          </p>
        </div>
        <div className="actions">
          {user?.role === "head" ? (
            <Link className="btn" to="/vet" title="Headteacher: open a lesson plan link to vet it and upload a signature">
              {tr("Headteacher vetting")}
            </Link>
          ) : null}
          <Link className="btn" to="/attendance">
            {tr("Take attendance")}
          </Link>
          <Link className="btn" to="/scores">
            {tr("Scores Management")}
          </Link>
          <Link className="btn btn-primary" to="/sba">
            {tr("Enter SBA scores")}
          </Link>
        </div>
      </div>

      {needsShsSetup ? (
        <Card style={{ marginBottom: 16 }}>
          <CardHead title={tr("Set up your SHS classes")} />
          <div className="card-body">
            <p style={{ marginTop: 0 }}>
              No SHS classes yet. Add SHS 1A to SHS 3C with Science, Business and General Arts streams. Each class
              gets its electives and timetable.
            </p>
            {canSetup ? (
              <button className="btn btn-primary" onClick={() => update((current) => addShsClasses(current))}>
                Add SHS classes
              </button>
            ) : (
              <p className="muted" style={{ marginBottom: 0 }}>
                Ask the school office to add the SHS classes.
              </p>
            )}
          </div>
        </Card>
      ) : null}

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <Stat
          label={tr("Students")}
          value={students.length}
          icon={<PeopleIcon />}
          foot={
            <span>
              {students.filter((s) => s.gender === "F").length} girls · {students.filter((s) => s.gender === "M").length} boys
            </span>
          }
        />
        <Stat
          label={tr("Average score")}
          value={averageLabel(schoolAverage)}
          icon={<TrendIcon />}
          meter={schoolAverage}
          foot={<span>All subjects, term {term}</span>}
        />
        <Stat
          label={tr("Attendance this term")}
          value={formatPercent(attendance)}
          icon={<CheckIcon />}
          tone={attendance >= 85 ? "green" : "gold"}
          meter={attendance}
          foot={<span className={attendance >= 85 ? "trend-up" : "trend-down"}>{attendance >= 85 ? tr("On target") : tr("Below target")}</span>}
        />
        <Stat
          label={tr("Present today")}
          value={today.length ? formatPercent(todayRate) : "—"}
          icon={<CalendarIcon />}
          tone="gold"
          meter={today.length ? todayRate : 0}
          foot={<span>{today.length ? `${today.length} marked` : tr("Register not taken")}</span>}
        />
      </div>

      <div className="grid grid-2" style={{ marginBottom: 16, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <Card>
            <CardHead title={tr("Class average this term")} action={<span className="muted">{plural(classes.length, "class")}</span>} />
            <div className="card-body">
              <div className="dash-bars-2">
                {classes.map((c) => {
                  const average = classAverage(db, c.id, term);
                  return (
                    <Bar
                      key={c.id}
                      label={displayClass(db, c)}
                      value={average}
                      max={100}
                      gold={average >= 50}
                      tone={average > 0 && average < 50 ? "red" : undefined}
                    />
                  );
                })}
              </div>
              <p className="muted" style={{ marginBottom: 0 }}>
                Out of 100 marks. A class needs 50 to pass on average.
              </p>
              <div className="legend">
                <span>
                  <i className="dot" style={{ background: "#d3a52c" }} /> 50 and above
                </span>
                <span>
                  <i className="dot" style={{ background: "#c33a3a" }} /> Below 50
                </span>
              </div>
            </div>
          </Card>

          <Card>
            <CardHead title={tr("Attendance, last 6 school days")} action={<Badge tone={attendance >= 85 ? "green" : "amber"}>{formatPercent(attendance)} this term</Badge>} />
            <div className="card-body">
              {trend.map((day) => {
                const d = new Date(day.date);
                return (
                  <Bar
                    key={day.date}
                    label={d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                    value={day.rate}
                    max={100}
                    gold
                  />
                );
              })}
              <div className="legend">
                <span>
                  <i className="dot" style={{ background: "#b8912a" }} /> Present or late, as a share of marked pupils
                </span>
              </div>
            </div>
          </Card>
        </div>

        <Card>
          <CardHead title={tr("Subject performance")} action={<Badge tone="navy">{plural(subjects.length, "subject")}</Badge>} />
          <div className="card-body">
            {subjects.map((row) => (
              <Bar key={row.subject.id} label={row.subject.name.replace("Religious and Moral Education", "R.M.E.")} value={row.average} max={100} />
            ))}
            <p className="muted" style={{ marginBottom: 0 }}>
              Average mark of every pupil in your classes, term {term}.
            </p>
          </div>
        </Card>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 16, alignItems: "start" }}>
        <Card>
          <CardHead
            title={tr("Top of the class")}
            action={
              <Link className="link" to="/reports" style={{ fontSize: 12 }}>
                {tr("Report cards")}
              </Link>
            }
          />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{tr("Student")}</th>
                  <th>{tr("Class")}</th>
                  <th className="num">{tr("Average")}</th>
                </tr>
              </thead>
              <tbody>
                {top.map((row, i) => (
                  <tr key={row.student.id}>
                    <td>
                      <span className={`rank${i < 3 ? ` rank-${i + 1}` : ""}`}>{i + 1}</span>
                    </td>
                    <td>
                      <div className="cell-person">
                        <Avatar name={row.student.name} small />
                        <Link className="link" to={`/students/${row.student.id}`}>
                          {row.student.name}
                        </Link>
                      </div>
                    </td>
                    <td>{classNameById(db, row.student.classId)}</td>
                    <td className="num">{row.average.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHead title={tr("Latest notices")} action={<Link className="link" to="/notices" style={{ fontSize: 12 }}>{tr("All notices")}</Link>} />
          <div className="card-body" style={{ paddingTop: 10, paddingBottom: 12 }}>
            {[...db.notices]
              .sort((a, b) => b.date.localeCompare(a.date))
              .slice(0, 3)
              .map((notice, i) => (
                <div className="notice-row" key={notice.id}>
                  <span className="notice-dot" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>
                      {notice.title} {i === 0 ? <Badge tone="gold">{tr("New")}</Badge> : null}
                    </div>
                    <div className="when">
                      {new Date(notice.date).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · {notice.author}
                    </div>
                  </div>
                </div>
              ))}
            {db.notices.length === 0 ? <p className="muted">No notices yet.</p> : null}
          </div>
        </Card>
      </div>

      {user?.role !== "teacher" ? (
        <Card style={{ marginBottom: 16 }}>
          <CardHead title="Fee collection this term" action={<Link className="link" to="/fees" style={{ fontSize: 12 }}>{tr("Open fees")}</Link>} />
          <div className="card-body" style={{ display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
            <div>
              <div className="stat-value" style={{ fontSize: 26, margin: 0 }}>
                {money(collected)}
              </div>
              <div className="muted">of {money(expected)} expected</div>
            </div>
            <div style={{ flex: "1 1 260px", minWidth: 180 }}>
              <div className="bar-track" style={{ height: 10 }}>
                <span className="bar-fill gold" style={{ display: "block", width: `${Math.min(100, collectedShare)}%` }} />
              </div>
              <p className="muted" style={{ margin: "8px 0 0" }}>
                {plural(owing, "pupil")} {owing === 1 ? "still owes" : "still owe"} money for this term.
              </p>
            </div>
            <Badge tone={collectedShare >= 75 ? "green" : collectedShare >= 40 ? "amber" : "red"}>{collectedShare}% collected</Badge>
          </div>
        </Card>
      ) : null}

      <Card className="card">
        <CardHead title={tr("Needs extra support")} action={<span className="muted">Lowest averages this term</span>} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{tr("Student")}</th>
                <th>{tr("Class")}</th>
                <th>{tr("Guardian")}</th>
                <th className="num">{tr("Average")}</th>
                <th>Attendance</th>
              </tr>
            </thead>
            <tbody>
              {support.map((row) => (
                <tr key={row.student.id}>
                  <td>
                    <div className="cell-person">
                      <Avatar name={row.student.name} small />
                      <Link className="link" to={`/students/${row.student.id}`}>
                        {row.student.name}
                      </Link>
                    </div>
                  </td>
                  <td>{classNameById(db, row.student.classId)}</td>
                  <td>{row.student.guardian}</td>
                  <td className="num">
                    {row.average.toFixed(1)}{" "}
                    <Badge tone={row.average < 45 ? "red" : "amber"}>{row.average < 45 ? "Urgent" : "Watch"}</Badge>
                  </td>
                  <td>{formatPercent(attendanceRate(db, [row.student.id]))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <CardHead
          title={tr("Useful website links for teachers")}
          action={<span className="muted">Click a link to open it in a new tab</span>}
        />
        <div className="card-body">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
            {TEACHER_LINKS.map((item, index) => (
              <a
                key={item.url}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="card"
                style={{
                  boxShadow: "none",
                  padding: "10px 12px",
                  textDecoration: "none",
                  color: "inherit",
                  display: "block",
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  {index + 1}. {item.name}
                </div>
                <div className="muted" style={{ fontSize: 12, wordBreak: "break-all" }}>
                  {item.url}
                </div>
              </a>
            ))}
          </div>
        </div>
      </Card>
    </>
  );
}
