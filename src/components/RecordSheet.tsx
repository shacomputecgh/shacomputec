import type { PersonalRecord, School } from "../lib/types";
import DeveloperFooter from "./DeveloperFooter";
import Watermark from "./Watermark";

function dateText(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function Row({ label, value }: { label: string; value?: string }) {
  return (
    <div className="record-row">
      <span>{label}</span>
      <b>{value?.trim() ? value : "—"}</b>
    </div>
  );
}

export default function RecordSheet({
  record,
  schoolName,
  schoolAddress,
  school,
}: {
  record: PersonalRecord;
  schoolName: string;
  schoolAddress: string;
  /** School record with the admin watermark, when it is known. */
  school?: School;
}) {
  const name = [record.title, record.otherNames, record.surname].filter(Boolean).join(" ");

  return (
    <div className="record-sheet" id="record-sheet">
      <Watermark source={school ?? { name: schoolName }} className="record-watermark" />
      <div className="record-head">
        <h1>{schoolName}</h1>
        <p>{schoolAddress}</p>
        <h2>Staff Personal Record</h2>
        <p className="record-name">{name || record.surname || "—"}</p>
      </div>

        <section className="record-sec">
          <h3>1. Personal Information</h3>
          <div className="record-grid">
            <Row label="Surname" value={record.surname} />
            <Row label="Other names" value={record.otherNames} />
            <Row label="Staff number" value={record.staffNumber} />
            <Row label="Registration number" value={record.registrationNumber} />
            <Row label="Gender" value={record.gender} />
            <Row label="Title" value={record.title} />
            <Row label="Date of birth" value={dateText(record.dob)} />
            <Row label="Ghana Card number" value={record.ghanaCard} />
            <Row label="SSNIT number" value={record.ssnit} />
            <Row label="TIN" value={record.tin} />
            <Row label="Nationality" value={record.nationality} />
            <Row label="Hometown" value={record.hometown} />
            <Row label="Home district" value={record.homeDistrict} />
            <Row label="Residential address" value={record.residentialAddress} />
            <Row label="Postal address" value={record.postalAddress} />
            <Row label="Telephone number" value={record.phone} />
            <Row label="Email" value={record.email} />
            <Row label="Date of first appointment" value={dateText(record.firstAppointment)} />
            <Row label="Date of confirmation" value={dateText(record.confirmationDate)} />
            <Row label="Current rank" value={record.currentRank} />
            <Row label="Date of last promotion" value={dateText(record.lastPromotion)} />
            <Row label="Staff category" value={record.staffCategory} />
            <Row label="Professional status" value={record.professionalStatus} />
          </div>
        </section>

        <section className="record-sec">
          <h3>2. Family Information</h3>
          <div className="record-grid">
            <Row label="Father's name" value={record.fatherName} />
            <Row label="Father's status" value={record.fatherStatus} />
            <Row label="Mother's name" value={record.motherName} />
            <Row label="Mother's status" value={record.motherStatus} />
            <Row label="Marital status" value={record.maritalStatus} />
            <Row label="Spouse's name" value={record.spouseName} />
            <Row label="Spouse's occupation" value={record.spouseOccupation} />
            <Row label="Spouse's contact" value={record.spouseContact} />
            <Row label="Number of children" value={record.childrenCount} />
            <Row label="Next of kin" value={record.nextOfKin} />
            <Row label="Relationship" value={record.nextOfKinRelation} />
            <Row label="Emergency contact" value={record.emergencyContact} />
          </div>
          {record.children.length ? (
            <table className="record-table">
              <thead><tr><th>Child's name</th><th>Gender</th><th>Date of birth</th></tr></thead>
              <tbody>
                {record.children.map((child, index) => (
                  <tr key={index}><td>{child.name || "—"}</td><td>{child.gender || "—"}</td><td>{dateText(child.dob) || "—"}</td></tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>

        <section className="record-sec">
          <h3>3. Academic Qualifications</h3>
          {record.academics.length ? (
            <table className="record-table">
              <thead><tr><th>Qualification</th><th>Institution</th><th>Subjects</th><th>Year completed</th></tr></thead>
              <tbody>
                {record.academics.map((row, index) => (
                  <tr key={index}><td>{row.qualification || "—"}</td><td>{row.institution || "—"}</td><td>{row.subjects || "—"}</td><td>{row.year || "—"}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="record-empty">Not filled.</p>}
        </section>

        <section className="record-sec">
          <h3>4. Professional Qualifications</h3>
          {record.professionals.length ? (
            <table className="record-table">
              <thead><tr><th>Certificate</th><th>Institution</th><th>From</th><th>To</th><th>Number</th><th>Date awarded</th></tr></thead>
              <tbody>
                {record.professionals.map((row, index) => (
                  <tr key={index}>
                    <td>{row.certificate || "—"}</td><td>{row.institution || "—"}</td>
                    <td>{dateText(row.from) || "—"}</td><td>{dateText(row.to) || "—"}</td>
                    <td>{row.number || "—"}</td><td>{dateText(row.dateAwarded) || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="record-empty">Not filled.</p>}
        </section>

        <section className="record-sec">
          <h3>5. Promotions and Upgrading</h3>
          {record.promotions.length ? (
            <table className="record-table">
              <thead><tr><th>Rank</th><th>Effective date</th><th>Grade</th><th>Salary scale</th><th>Salary level</th><th>Point of entry</th></tr></thead>
              <tbody>
                {record.promotions.map((row, index) => (
                  <tr key={index}>
                    <td>{row.rank || "—"}</td><td>{dateText(row.effective) || "—"}</td><td>{row.grade || "—"}</td>
                    <td>{row.scale || "—"}</td><td>{row.level || "—"}</td><td>{row.point || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="record-empty">Not filled.</p>}
        </section>

        <section className="record-sec">
          <h3>6. Current Employment Details</h3>
          <div className="record-grid">
            <Row label="School or office" value={record.school} />
            <Row label="District" value={record.workDistrict} />
            <Row label="Region" value={record.workRegion} />
            <Row label="Station address" value={record.stationAddress} />
            <Row label="Date posted" value={dateText(record.datePosted)} />
            <Row label="Subject taught or work schedule" value={record.subjectsTaught} />
            <Row label="Current rank" value={record.presentRank} />
            <Row label="Present salary" value={record.salary} />
            <Row label="Salary level" value={record.salaryLevel} />
          </div>
        </section>

        <section className="record-sec">
          <h3>7. Employment and Posting History</h3>
          {record.postings.length ? (
            <table className="record-table">
              <thead><tr><th>Institution</th><th>Town or district</th><th>Date started</th><th>Date ended</th><th>Remarks</th></tr></thead>
              <tbody>
                {record.postings.map((row, index) => (
                  <tr key={index}>
                    <td>{row.institution || "—"}</td><td>{row.town || "—"}</td>
                    <td>{dateText(row.start) || "—"}</td><td>{dateText(row.end) || "—"}</td><td>{row.remark || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="record-empty">Not filled.</p>}
        </section>

        <section className="record-sec">
          <h3>8. Change of Name</h3>
          <div className="record-grid">
            <Row label="Former name" value={record.formerName} />
            <Row label="Date of change" value={dateText(record.nameChangeDate)} />
            <Row label="Legal authority for the change" value={record.nameChangeAuthority} />
          </div>
        </section>

        <section className="record-sec">
          <h3>9. Declaration and Certification</h3>
          <p className="record-declare">
            I declare that the information on this form is true. I will report any change at once.
          </p>
          <div className="record-signs">
            <div>
              {record.teacherSignatureImage ? <img src={record.teacherSignatureImage} alt="Teacher's signature" /> : null}
              <span />
              {record.teacherSignature}
              <small>Signature of teacher or officer{record.signedDate ? ` · ${dateText(record.signedDate)}` : ""}</small>
            </div>
            <div>
              {record.headSignatureImage ? <img src={record.headSignatureImage} alt="Head's signature" /> : null}
              <span />
              {record.headSignature}
              <small>Head of institution</small>
            </div>
            <div>
              {record.directorSignatureImage ? <img src={record.directorSignatureImage} alt="Director's signature" /> : null}
              <span />
              {record.directorSignature}
              <small>Director</small>
            </div>
            <div>
              <span style={{ height: 34 }} />
              {record.stamp}
              <small>Official stamp</small>
            </div>
          </div>
        </section>
        <DeveloperFooter embedded />
    </div>
  );
}
