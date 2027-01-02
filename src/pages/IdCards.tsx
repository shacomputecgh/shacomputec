import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { useStore } from "../lib/StoreContext";
import { addShsClasses, defaultClassId, studentsInClass, teacherClasses } from "../lib/store";
import { SHS_PROGRAMMES, defaultIdCardDesign, idCardDesignForLevel } from "../lib/types";
import type { IdCardDesign, Student } from "../lib/types";
import { Card, CardHead, Empty, Field, PageHead } from "../components/ui";
import DeveloperFooter from "../components/DeveloperFooter";

function IdCardRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="id-card-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

/** One printable student ID card, drawn from the admin's design. */
function IdCard({ student, className, programme, schoolName, motto, logo, design, isShs }: {
  student: Student;
  className: string;
  programme?: string;
  schoolName: string;
  motto: string;
  logo?: string;
  design: IdCardDesign;
  isShs: boolean;
}) {
  const style = {
    borderColor: design.primaryColor,
    background: design.backgroundColor,
    color: design.textColor,
    borderRadius: design.radius,
    "--idc-primary": design.primaryColor,
    "--idc-accent": design.accentColor,
    "--idc-text": design.textColor,
    zoom: Math.min(150, Math.max(50, Number(design.scale) || 100)) / 100,
  } as CSSProperties;

  return (
    <div className={`id-card id-card-${design.template} id-card-${design.orientation}`} style={style}>
      {design.showWatermark && logo ? <img className="id-card-watermark" src={logo} alt="" /> : null}
      <div className="id-card-head">
        {design.showLogo ? (
          <span className="id-card-mark">
            {logo ? <img src={logo} alt="" /> : schoolName.slice(0, 1).toUpperCase()}
          </span>
        ) : null}
        <div>
          <strong>{schoolName}</strong>
          {design.cardTitle ? <em>{design.cardTitle}</em> : null}
        </div>
      </div>
      <div className="id-card-body">
        {design.showPhoto ? (
          <div className={`id-card-photo id-card-photo-${design.photoShape}`}>
            {student.photo ? <img src={student.photo} alt={student.name} /> : <span>{student.name.slice(0, 1).toUpperCase()}</span>}
          </div>
        ) : null}
        <div className="id-card-details">
          <div className="id-card-name">{student.name}</div>
          {design.showAdmissionNo ? <IdCardRow label="Admission No." value={student.admissionNo} /> : null}
          {design.showClass ? <IdCardRow label="Class" value={className} /> : null}
          {isShs && design.showProgramme && programme ? <IdCardRow label="Programme" value={programme} /> : null}
          {design.showGender ? <IdCardRow label="Gender" value={student.gender === "M" ? "Male" : "Female"} /> : null}
          {design.showDob && student.dob ? <IdCardRow label="Date of birth" value={student.dob} /> : null}
          {design.showGuardian && student.guardianPhone ? <IdCardRow label="Guardian phone" value={student.guardianPhone} /> : null}
        </div>
      </div>
      {design.showMotto || design.showValidity ? (
        <div className="id-card-foot">
          <span>{design.showMotto ? motto : ""}</span>
          <span>{design.showValidity ? design.footerNote : ""}</span>
        </div>
      ) : null}
    </div>
  );
}

const SWITCHES: { key: keyof IdCardDesign; label: string }[] = [
  { key: "showLogo", label: "Show the school logo" },
  { key: "showPhoto", label: "Show the pupil photo" },
  { key: "showWatermark", label: "Show a logo watermark behind the card" },
  { key: "showMotto", label: "Show the school motto in the footer" },
  { key: "showValidity", label: "Show the footer note" },
  { key: "showAdmissionNo", label: "Show Admission No." },
  { key: "showClass", label: "Show Class" },
  { key: "showProgramme", label: "Show Programme" },
  { key: "showGender", label: "Show Gender" },
  { key: "showDob", label: "Show Date of birth" },
  { key: "showGuardian", label: "Show Guardian phone" },
];

export default function IdCards() {
  const { db, rawDb, user, update, portalLevel } = useStore();
  const isShs = portalLevel === "shs";
  const assignedClasses = teacherClasses(db, user!);
  const pool = assignedClasses.length ? assignedClasses : db.classes;
  // SHS shows SHS classes only. Basic shows KG, Primary and Basic classes only.
  const classes = pool.filter((c) => (portalLevel === "shs" ? c.level === "SHS" : c.level !== "SHS"));

  // In SHS, add the standard SHS classes on first use when the school has none.
  useEffect(() => {
    if (portalLevel === "shs" && db.classes.length === 0) {
      update((current) => addShsClasses(current));
    }
  }, [portalLevel, db.classes.length, update]);
  const [classId, setClassId] = useState(defaultClassId(db, classes));
  const [allClasses, setAllClasses] = useState(false);
  const [levelFilter, setLevelFilter] = useState("all");
  const [programmeFilter, setProgrammeFilter] = useState("all");
  // Each level keeps its own card design, so editing SHS never changes Basic cards.
  const [design, setDesign] = useState<IdCardDesign>(() => idCardDesignForLevel(rawDb, portalLevel));
  const [saved, setSaved] = useState(false);

  const canDesign = user?.role === "admin" || user?.role === "head" || user?.role === "developer";

  const levels = useMemo(() => [...new Set(classes.map((c) => c.level))], [classes]);
  const programmes = useMemo(
    () => [...new Set([...SHS_PROGRAMMES, ...classes.map((c) => c.programme || "").filter(Boolean)])],
    [classes]
  );
  const filteredClasses = useMemo(
    () =>
      classes.filter(
        (c) =>
          (levelFilter === "all" || c.level === levelFilter) &&
          (programmeFilter === "all" || (c.programme || "") === programmeFilter)
      ),
    [classes, levelFilter, programmeFilter]
  );
  const activeClassId = filteredClasses.some((c) => c.id === classId) ? classId : filteredClasses[0]?.id ?? "";

  const rows = useMemo(() => {
    if (allClasses) {
      const ids = new Set(filteredClasses.map((c) => c.id));
      return db.students.filter((s) => s.active && ids.has(s.classId)).sort((a, b) => a.name.localeCompare(b.name));
    }
    return activeClassId ? studentsInClass(db, activeClassId) : [];
  }, [db, activeClassId, allClasses, filteredClasses]);

  const classById = new Map(db.classes.map((c) => [c.id, c]));

  function setDesignValue<K extends keyof IdCardDesign>(key: K, value: IdCardDesign[K]) {
    setDesign((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  function saveLevelDesign(next: IdCardDesign) {
    update((current) => ({
      ...current,
      idCardDesigns: { ...(current.idCardDesigns ?? {}), [portalLevel]: { ...next } },
    }));
    setSaved(true);
  }

  function saveDesign() {
    saveLevelDesign(design);
  }

  function resetDesign() {
    const fresh = defaultIdCardDesign(portalLevel);
    setDesign(fresh);
    saveLevelDesign(fresh);
  }

  // The card shows the level in use. A school name for the other level is changed for display.
  const cardSchoolName = isShs
    ? rawDb.school.name.replace(/basic school/i, "Senior High School")
    : rawDb.school.name.replace(/senior high school/i, "Basic School");
  const designSwitches = SWITCHES.filter((item) => isShs || item.key !== "showProgramme");

  function printCards() {
    window.print();
  }

  return (
    <>
      <PageHead
        title="ID Card Builder"
        subtitle={isShs ? "Design and print SHS student ID cards." : "Design and print Basic School pupil ID cards."}
        actions={
          <>
            <button type="button" className="btn btn-gold" onClick={printCards} disabled={!rows.length}>
              Print ID cards
            </button>
          </>
        }
      />

      <Card className="no-print">
        <CardHead title="Choose pupils" />
        <div className="form-row" style={{ alignItems: "end" }}>
          <Field label="Class level">
            <select
              value={levelFilter}
              onChange={(e) => {
                const next = e.target.value;
                setLevelFilter(next);
                if (next !== "SHS") setProgrammeFilter("all");
                setAllClasses(false);
                setClassId("");
              }}
            >
              <option value="all">All levels</option>
              {levels.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </Field>
          {portalLevel === "shs" || levelFilter === "SHS" ? (
            <Field label="Programme">
              <select
                value={programmeFilter}
                onChange={(e) => {
                  setProgrammeFilter(e.target.value);
                  setAllClasses(false);
                  setClassId("");
                }}
              >
                <option value="all">All programmes</option>
                {programmes.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </Field>
          ) : null}
          <Field label="Class">
            <select
              value={allClasses ? "all" : activeClassId}
              onChange={(e) => {
                if (e.target.value === "all") {
                  setAllClasses(true);
                } else {
                  setAllClasses(false);
                  setClassId(e.target.value);
                }
              }}
            >
              <option value="all">All classes</option>
              {filteredClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.programme ? ` — ${c.programme}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <div className="muted" style={{ paddingBottom: 6 }}>
            {rows.length} card{rows.length === 1 ? "" : "s"} ready to print.
          </div>
        </div>
      </Card>

      {canDesign ? (
        <Card className="no-print">
          <CardHead
            title={isShs ? "SHS card design" : "Basic School card design"}
            action={
              <div className="actions">
                {saved ? <span className="badge badge-green">Design saved</span> : null}
                <button type="button" className="btn btn-sm" onClick={resetDesign}>Reset to default</button>
                <button type="button" className="btn btn-sm btn-gold" onClick={saveDesign}>Save design</button>
              </div>
            }
          />
          <p className="muted" style={{ marginTop: 0 }}>
            You are designing the ID card for {isShs ? "Senior High School (SHS)" : "Basic School"}. The other level keeps its own design.
          </p>
          <div className="form-row" style={{ alignItems: "end" }}>
            <Field label="Template">
              <select value={design.template} onChange={(e) => setDesignValue("template", e.target.value as IdCardDesign["template"])}>
                <option value="classic">Classic</option>
                <option value="modern">Modern (colour band)</option>
                <option value="bold">Bold (side stripe)</option>
              </select>
            </Field>
            <Field label="Orientation">
              <select value={design.orientation} onChange={(e) => setDesignValue("orientation", e.target.value as IdCardDesign["orientation"])}>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape (wide)</option>
              </select>
            </Field>
            <Field label="Photo shape">
              <select value={design.photoShape} onChange={(e) => setDesignValue("photoShape", e.target.value as IdCardDesign["photoShape"])}>
                <option value="rounded">Rounded</option>
                <option value="circle">Circle</option>
                <option value="square">Square</option>
              </select>
            </Field>
            <Field label="Card title">
              <input value={design.cardTitle} onChange={(e) => setDesignValue("cardTitle", e.target.value)} />
            </Field>
            <Field label="Footer note">
              <input value={design.footerNote} onChange={(e) => setDesignValue("footerNote", e.target.value)} />
            </Field>
          </div>
          <div className="form-row" style={{ alignItems: "end" }}>
            <Field label="Main colour">
              <input type="color" value={design.primaryColor} onChange={(e) => setDesignValue("primaryColor", e.target.value)} />
            </Field>
            <Field label="Accent colour">
              <input type="color" value={design.accentColor} onChange={(e) => setDesignValue("accentColor", e.target.value)} />
            </Field>
            <Field label="Card background">
              <input type="color" value={design.backgroundColor} onChange={(e) => setDesignValue("backgroundColor", e.target.value)} />
            </Field>
            <Field label="Text colour">
              <input type="color" value={design.textColor} onChange={(e) => setDesignValue("textColor", e.target.value)} />
            </Field>
            <Field label={`Corner radius: ${design.radius}px`}>
              <input type="range" min={0} max={24} step={1} value={design.radius} onChange={(e) => setDesignValue("radius", Number(e.target.value))} />
            </Field>
            <Field label={`Resize card: ${Math.min(150, Math.max(50, Number(design.scale) || 100))}%`} hint="Move the slider to make the printed card smaller or larger. 100% is the normal size.">
              <input type="range" min={50} max={150} step={5} value={Math.min(150, Math.max(50, Number(design.scale) || 100))} onChange={(e) => setDesignValue("scale", Number(e.target.value))} />
            </Field>
          </div>
          <div className="website-checks">
            {designSwitches.map((item) => (
              <label key={item.key} className="website-check">
                <input
                  type="checkbox"
                  checked={Boolean(design[item.key])}
                  onChange={(e) => setDesignValue(item.key, e.target.checked as never)}
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </Card>
      ) : null}

      {rows.length ? (
        <div className={`id-card-grid${design.orientation === "landscape" ? " id-card-grid-landscape" : ""}`}>
          {rows.map((student) => (
            <IdCard
              key={student.id}
              student={student}
              className={classById.get(student.classId)?.name || "—"}
              programme={classById.get(student.classId)?.programme}
              schoolName={cardSchoolName}
              motto={rawDb.school.motto}
              logo={rawDb.school.logo}
              design={design}
              isShs={isShs}
            />
          ))}
        </div>
      ) : (
        <>
          <Empty text="Choose a class with pupils to build ID cards." />
          {portalLevel === "shs" && db.classes.length === 0 && (user?.role === "admin" || user?.role === "head" || user?.role === "developer") ? (
            <div style={{ marginTop: 12 }}>
              <button className="btn btn-primary" type="button" onClick={() => update((current) => addShsClasses(current))}>
                Add SHS classes
              </button>
            </div>
          ) : null}
        </>
      )}

      <DeveloperFooter />
    </>
  );
}
