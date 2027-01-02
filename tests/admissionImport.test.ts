import { describe, expect, test } from "bun:test";
import { classLevelForAdmission, importApprovedOnlineApplication } from "../src/lib/admissionImport";
import type { AdmissionApplication } from "../src/lib/admissions";
import type { DB, SchoolClass } from "../src/lib/types";

function emptyDb(classes: SchoolClass[] = []): DB {
  return { classes, students: [] } as unknown as DB;
}

function application(overrides: Partial<AdmissionApplication> = {}): AdmissionApplication {
  return {
    reference: "SKF-2027-TEST01",
    slug: "school",
    level: "basic",
    method: "online",
    status: "Pending",
    name: "Ama Mensah",
    phone: "0244000111",
    className: "Basic 7",
    academicYear: "2026/2027",
    data: {
      fullName: "Ama Mensah",
      gender: "F",
      dob: "2013-05-01",
      guardianName: "Kofi Mensah",
      guardianPhone: "0244000111",
      photo: "data:image/png;base64,AAAA",
    },
    docs: [],
    history: [],
    correction: "",
    createdAt: "2027-01-02T10:00:00.000Z",
    updatedAt: "2027-01-02T10:00:00.000Z",
    ...overrides,
  };
}

describe("admission auto-import after approval", () => {
  test("pending online form does not enter the management system", () => {
    const db = emptyDb();
    const out = importApprovedOnlineApplication(db, application());
    expect(out.added).toBe(false);
    expect(out.db.students.length).toBe(0);
    expect(out.db.classes.length).toBe(0);
  });

  test("rejected or waitlisted form does not enter the management system", () => {
    for (const status of ["Rejected", "Waitlist", "Under Review", "Corrections Requested"] as const) {
      const out = importApprovedOnlineApplication(emptyDb(), application({ status }));
      expect(out.added).toBe(false);
      expect(out.db.students.length).toBe(0);
    }
  });

  test("manual form does not auto-import", () => {
    const out = importApprovedOnlineApplication(emptyDb(), application({ status: "Approved", method: "manual" }));
    expect(out.added).toBe(false);
    expect(out.db.students.length).toBe(0);
  });

  test("approved online Basic form joins the matching class and keeps the photo", () => {
    const classroom: SchoolClass = { id: "c7a", name: "Basic 7A", stream: "A", level: "Basic", teacherId: "", fee: 380 };
    const out = importApprovedOnlineApplication(emptyDb([classroom]), application({ status: "Approved" }));
    expect(out.added).toBe(true);
    expect(out.classCreated).toBe(false);
    expect(out.db.students.length).toBe(1);
    const student = out.db.students[0];
    expect(student.name).toBe("Ama Mensah");
    expect(student.admissionNo).toBe("SKF-2027-TEST01");
    expect(student.classId).toBe("c7a");
    expect(student.gender).toBe("F");
    expect(student.guardian).toBe("Kofi Mensah");
    expect(student.guardianPhone).toBe("0244000111");
    expect(student.photo).toBe("data:image/png;base64,AAAA");
    expect(out.message).toContain("Basic School");
  });

  test("approved online SHS form imports and creates the class when it is missing", () => {
    const out = importApprovedOnlineApplication(
      emptyDb(),
      application({
        reference: "SKF-2027-SHS01",
        level: "shs",
        status: "Approved",
        className: "SHS 1 (Placement)",
        name: "Kwame Boateng",
        data: { fullName: "Kwame Boateng", gender: "M", dob: "2010-03-12", guardianName: "Yaa Boateng", guardianPhone: "0201234567" },
      })
    );
    expect(out.added).toBe(true);
    expect(out.classCreated).toBe(true);
    expect(out.db.classes.length).toBe(1);
    expect(out.db.classes[0].level).toBe("SHS");
    expect(out.db.students[0].classId).toBe(out.db.classes[0].id);
    expect(out.message).toContain("Senior High School");
  });

  test("the same approved form imports only once", () => {
    const first = importApprovedOnlineApplication(emptyDb(), application({ status: "Approved" }));
    const second = importApprovedOnlineApplication(first.db, application({ status: "Approved" }));
    expect(first.added).toBe(true);
    expect(second.added).toBe(false);
    expect(second.db.students.length).toBe(1);
  });

  test("class level follows the class the applicant applied for", () => {
    expect(classLevelForAdmission("basic", "KG 1")).toBe("KG");
    expect(classLevelForAdmission("basic", "Nursery")).toBe("KG");
    expect(classLevelForAdmission("basic", "Basic 7")).toBe("Basic");
    expect(classLevelForAdmission("basic", "Basic 3")).toBe("Primary");
    expect(classLevelForAdmission("shs", "SHS 2 (Transfer)")).toBe("SHS");
  });
});
