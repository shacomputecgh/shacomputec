import type { Paragraph as DocxParagraph } from "docx";
import { downloadBlob } from "./examPaper";
import type { LessonSheet } from "./workAI";

/** The header and content of a lesson plan for the Word file. */
export interface LessonWordData {
  issuer: string;
  term: string;
  title: string;
  week: string;
  weekEnding: string;
  day: string;
  subject: string;
  duration: string;
  strand: string;
  classroom: string;
  classSize: string;
  subStrand: string;
  /** "Learner" for basic schools, "Student" for SHS. */
  difficultyWord: string;
  sheet: LessonSheet;
}

/** Build a Word .docx file of the GES weekly lesson note, in the same layout as the print. */
export async function downloadLessonWord(data: LessonWordData, filename: string): Promise<void> {
  const docx = await import("docx");
  const { Document, Packer, Paragraph, TextRun, AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType } = docx;
  const FONT = "Gill Sans MT";
  const LINE = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  const BORDERS = { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE };
  const SHADE = "EEF3F9";
  const run = (text: string, opts: { bold?: boolean; italic?: boolean; underline?: boolean; size?: number } = {}) =>
    new TextRun({
      text,
      font: FONT,
      size: opts.size ?? 22,
      bold: opts.bold,
      italics: opts.italic,
      underline: opts.underline ? {} : undefined,
    });
  const para = (children: unknown[], opts: Record<string, unknown> = {}) =>
    new Paragraph({ spacing: { after: 40, line: 276 }, ...opts, children: children as never });
  const cell = (
    children: DocxParagraph[],
    opts: { span?: number; width?: number; shade?: string } = {}
  ) =>
    new TableCell({
      columnSpan: opts.span,
      width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
      shading: opts.shade ? { fill: opts.shade, type: ShadingType.CLEAR, color: "auto" } : undefined,
      margins: { top: 50, bottom: 50, left: 90, right: 90 },
      children,
    });
  const inline = (label: string, value: string) =>
    para([run(`${label} `, { bold: true }), run(value || " ")]);
  const block = (label: string, value: string) => [
    para([run(`${label}:`, { bold: true })]),
    para([run(value || " ")]),
  ];

  const children: unknown[] = [];
  const center = AlignmentType.CENTER;

  children.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 20 }, children: [run(data.issuer, { size: 20 })] }));
  children.push(new Paragraph({ alignment: center, spacing: { after: 0, line: 240 }, children: [run(data.term, { size: 40 })] }));
  children.push(new Paragraph({ alignment: center, spacing: { after: 0, line: 240 }, children: [run(data.title, { size: 36 })] }));
  children.push(new Paragraph({ alignment: center, spacing: { after: 80, line: 240 }, children: [run(data.week || " ", { size: 32 })] }));

  const s = data.sheet;
  const info = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: BORDERS,
    rows: [
      new TableRow({
        children: [
          cell([inline("Week Ending:", data.weekEnding)], { span: 2, shade: SHADE }),
          cell([inline("DAY:", data.day)], { span: 1, shade: SHADE }),
          cell([inline("Subject:", data.subject)], { span: 3, shade: SHADE }),
        ],
      }),
      new TableRow({
        children: [
          cell([inline("Duration:", data.duration)], { span: 3, shade: SHADE }),
          cell([inline("Strand:", data.strand)], { span: 3, shade: SHADE }),
        ],
      }),
      new TableRow({
        children: [
          cell([inline("Class:", data.classroom)], { span: 2, shade: SHADE }),
          cell([inline("Class Size:", data.classSize)], { span: 1, shade: SHADE }),
          cell([inline("Sub Strand:", data.subStrand)], { span: 3, shade: SHADE }),
        ],
      }),
      new TableRow({
        children: [
          cell(block("Content Standard", s.contentStandard), { span: 3, shade: SHADE }),
          cell(block("Indicator", s.indicator), { span: 2, shade: SHADE }),
          cell(block("Lesson", s.lesson), { span: 1, shade: SHADE }),
        ],
      }),
      new TableRow({
        children: [
          cell(block("Performance Indicator", s.performanceIndicator), { span: 4, shade: SHADE }),
          cell(block("Core Competencies", s.coreCompetencies), { span: 2, shade: SHADE }),
        ],
      }),
      new TableRow({
        children: [
          cell([para([run("New words", { bold: true })])], { span: 1, shade: SHADE }),
          cell([para([run(s.newWords || " ")])], { span: 5, shade: SHADE }),
        ],
      }),
      new TableRow({
        children: [cell([inline("Reference:", s.reference)], { span: 6, shade: SHADE })],
      }),
      new TableRow({
        children: [cell([para([run(" ")])], { span: 6 })],
      }),
    ],
  });
  children.push(info);
  children.push(new Paragraph({ spacing: { after: 0 }, children: [run("")] }));

  const groupParas = (label: string, paragraphs: string[]): DocxParagraph[] => [
    para([run(label, { bold: true, italic: true })]),
    ...paragraphs.filter((p) => p.trim()).map((p) => para([run(p)])),
    para([run("")]),
  ];
  const activityChildren: DocxParagraph[] = [
    ...groupParas(s.starter.label, s.starter.paragraphs),
    ...groupParas(s.main.label, s.main.paragraphs),
    para([run("Assessment", { underline: true })]),
    ...s.assessment.filter((q) => q.trim()).map((q, i) =>
      new Paragraph({ spacing: { after: 40, line: 276 }, indent: { left: 360, hanging: 360 }, children: [run(`${i + 1}.\t${q}`)] })
    ),
    para([run("")]),
    ...groupParas(s.reflection.label, s.reflection.paragraphs),
  ];
  const main = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: BORDERS,
    rows: [
      new TableRow({
        children: [
          cell([para([run("Activities For Learning & Assessment", { bold: true })])], { width: 70 }),
          cell([para([run("Resources", { bold: true })])], { width: 15 }),
          cell([para([run("Progression", { bold: true })])], { width: 15 }),
        ],
      }),
      new TableRow({
        children: [
          cell(activityChildren, { width: 70 }),
          cell([para([run(s.resources || " ")])], { width: 15 }),
          cell([para([run(s.progression || " ")])], { width: 15 }),
        ],
      }),
    ],
  });
  children.push(main);

  const end = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: BORDERS,
    rows: [
      new TableRow({ children: [cell([para([run("Homework/Project Work/Community Engagement Suggestions", { bold: true })])])] }),
      new TableRow({
        children: [
          cell(
            s.homework.filter((h) => h.trim()).length
              ? s.homework.filter((h) => h.trim()).map((h) => new Paragraph({ spacing: { after: 40, line: 276 }, bullet: { level: 0 }, children: [run(h)] }))
              : [para([run(" " )])]
          ),
        ],
      }),
      new TableRow({ children: [cell([para([run("Cross-Curriculum Links/Cross-Cutting Issues", { bold: true })])])] }),
      new TableRow({ children: [cell([para([run(s.crossCurriculum || "None")])])] }),
      new TableRow({
        children: [cell([para([run(`Potential Misconceptions/${data.difficultyWord} Learning Difficulties`, { bold: true })])])],
      }),
      new TableRow({ children: [cell([para([run(s.misconceptions || "None")])])] }),
    ],
  });
  children.push(end);

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 340, bottom: 340, left: 340, right: 340 },
          },
        },
        children: children as never,
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, filename);
}
