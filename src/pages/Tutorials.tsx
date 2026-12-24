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
      <PageHead title="System Tutorials" subtitle="The normal order of work in this system. Follow it from the top each term." />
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
