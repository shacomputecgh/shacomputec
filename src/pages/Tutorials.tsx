import { Link } from "react-router-dom";
import { Card, CardHead, PageHead } from "../components/ui";

const STEPS = [
  {
    title: "1. Set up the school",
    body: "Open Admin Settings. Check the school name, motto, address and the current term. These details print on every report card.",
    links: [{ to: "/settings", label: "Admin Settings" }],
  },
  {
    title: "2. Add classes and pupils",
    body: "Add a class with its term fee. Then open Student Management and add each pupil with a guardian phone number.",
    links: [{ to: "/classes", label: "Class Management" }, { to: "/students", label: "Student Management" }],
  },
  {
    title: "3. Give staff their work",
    body: "In Subject Assignments choose the teacher for each subject. In Admin Settings pick the class teacher for each class.",
    links: [{ to: "/subject-assignments", label: "Subject Assignments" }, { to: "/access-codes", label: "Access codes" }],
  },
  {
    title: "4. Keep the register",
    body: "Every school day, open Pupil Attendance and mark the class. Teachers touch the fingerprint sensor in My Attendance (Fingerprint) to record reporting, movement and leaving times. If a device has no fingerprint sensor, the teacher confirms each time with the account password and the record shows that. Teacher Attendance records the staff and shows those times. The admin or head teacher can correct a wrong time with Edit times.",
    links: [{ to: "/attendance", label: "Pupil Attendance" }, { to: "/my-attendance", label: "My Attendance (Fingerprint)" }, { to: "/teacher-attendance", label: "Teacher Attendance" }],
  },
  {
    title: "5. Enter marks",
    body: "Open SBA Scores Entry. In Basic School, give Test 1, Test 2, Group Work, Project and the exam mark. The page makes the 50% class score, the 50% exam, the total and the grade. In SHS, open SHS SBA: the admin sets the CAT weights and examination weight, teachers enter the CAT and exam marks, then submit. For a KG class, open Scores Management instead and give the classwork out of 50 and the exam out of 50. Add the KG skills in KG Progress Entry.",
    links: [{ to: "/sba", label: "SBA Scores Entry" }],
  },
  {
    title: "6. Print results",
    body: "Check the Class Broadsheet, then open Student Reports and print each card. The print view hides the menus.",
    links: [{ to: "/broadsheet", label: "Class Broadsheet" }, { to: "/reports", label: "Student Reports" }],
  },
  {
    title: "7. Collect fees",
    body: "Finance shows the fee for each class. Record every payment, then print the receipt number from the list.",
    links: [{ to: "/fees", label: "Finance" }],
  },
  {
    title: "8. Review and plan",
    body: "Use AI Insights, Term Comparison and Predictive Analytics to find classes that need help. Write the actions in SPIP Management.",
    links: [{ to: "/insights", label: "AI Insights" }, { to: "/spip", label: "SPIP Management" }],
  },
];

export default function Tutorials() {
  return (
    <>
      <PageHead title="System Tutorials" subtitle="The normal order of work in this system. Follow it from the top each term. The same steps work in Basic School and SHS." />
      <Card style={{ marginBottom: 16 }}>
        <CardHead title="Offline and online sync · Guidelines for desktop and website" />
        <div className="card-body">
          <p style={{ marginTop: 0 }}>
            The app works fully without internet. Keep working when the internet is off: every record saves on this computer at once.
            The online copy is the main school file, so your records can move between the desktop app, the website and other school computers.
          </p>
          <ol style={{ margin: "0 0 12px", paddingLeft: 20, lineHeight: 1.7 }}>
            <li><strong>Turn on auto sync on each computer.</strong> Sign in as admin, open Admin Settings → Online save and auto sync. Enter the same sync code and secret passphrase on every computer, then press Turn on auto sync. After that, any staff member who signs in on that computer also uploads changes when online.</li>
            <li><strong>Work normally offline.</strong> Open the installed desktop app with no internet. Take attendance, enter scores, collect fees and print reports. A message shows that changes are saved here and waiting to upload.</li>
            <li><strong>Internet returns.</strong> Keep the app open (or open it again). It uploads waiting changes automatically and checks the online copy every 45 seconds. Press Sync now in Admin Settings to check at once.</li>
            <li><strong>Use another computer or the website.</strong> Sign in there with auto sync on. Newer online records come down automatically. When both computers changed, the app joins the records: this computer's offline changes win for the same record, and records added online are kept.</li>
            <li><strong>Deletes also sync.</strong> When you delete a pupil, class, score, payment or other record, the delete removes that record on other computers after sync. If another computer edited that same record while offline, the app keeps the offline edit and uploads it instead of losing it.</li>
            <li><strong>Keep the passphrase safe.</strong> Records are locked before upload and the server cannot read them. Without the passphrase, an online copy cannot be opened again. Use one sync code for Basic School and SHS together so both levels stay in one school file.</li>
            <li><strong>Check before you reset.</strong> Do not press Reset all data while you have changes that are not yet on the online copy. Use Sync now and confirm the badge shows Synced first.</li>
          </ol>
          <p className="muted" style={{ marginTop: 0 }}>
            Desktop app: run the installer once. It puts the SkulFlow icon on the desktop. The app keeps working offline and needs internet only for live AI, online admission and online sync.
          </p>
          <div className="actions">
            <Link className="btn btn-primary" to="/settings">Open Admin Settings · Online save</Link>
          </div>
        </div>
      </Card>
      <div className="grid grid-2">
        {STEPS.map((step) => (
          <Card key={step.title}>
            <CardHead title={step.title} />
            <div className="card-body">
              <p style={{ marginTop: 0 }}>{step.body}</p>
              <div className="actions">
                {step.links.map((l) => (
                  <Link key={l.to} className="btn btn-sm" to={l.to}>{l.label}</Link>
                ))}
              </div>
            </div>
          </Card>
        ))}
      </div>
      <Card style={{ marginTop: 16 }}>
        <CardHead title="Good practice" />
        <div className="card-body">
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            <li>Enter marks on the same day you mark the books.</li>
            <li>Do not share a login. Give each teacher their own account.</li>
            <li>Export a CSV at the end of each term. Browser data can be lost.</li>
            <li>Check the class teacher name on a report card before you print a full class.</li>
          </ul>
        </div>
      </Card>
    </>
  );
}
