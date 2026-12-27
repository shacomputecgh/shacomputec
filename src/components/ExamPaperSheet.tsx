import type { ExamPaper } from "../lib/examPaper";
import { examLabel } from "../lib/examPaper";

/** The printed look of an exam paper. Print, Word and PDF use the same data. */
export function ExamPaperSheet({ paper, id }: { paper: ExamPaper; id?: string }) {
  const exam = examLabel(paper.exam).toUpperCase();
  return (
    <div className="exam-sheet" id={id}>
      <div className="exam-sheet-head">
        <div className="exam-school">{paper.schoolName}</div>
        <div className="exam-title">{paper.title}</div>
        <div className="exam-meta">
          <span>{exam}</span>
          <span>Subject: {paper.subjectName}</span>
          <span>Level: {paper.level}</span>
          <span>Time: {paper.duration}</span>
          {paper.year ? <span>Year: {paper.year}</span> : null}
          <span>Total marks: {paper.totalMarks}</span>
        </div>
      </div>

      <div className="exam-instructions">
        <h4>Instructions to candidates</h4>
        <ol>
          {paper.instructions.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ol>
      </div>

      {paper.sections.map((section, sectionIndex) => (
        <section className="exam-section" key={section.title}>
          <h3>{section.title}</h3>
          <p className="exam-section-note">{section.instruction}</p>
          <ol className="exam-questions">
            {section.questions.map((q, index) => (
              <li key={`${sectionIndex}-${index}-${q.id}`}>
                <div className="exam-q-head">
                  {q.type === "Objective" ? null : (
                    <span className="exam-q-marks">
                      ({q.marks} mark{q.marks === 1 ? "" : "s"})
                    </span>
                  )}
                  <span className="exam-q-text">{q.prompt}</span>
                </div>
                {q.diagrams.length ? (
                  <div className="exam-diagrams">
                    {q.diagrams.map((src, i) => (
                      <img key={i} src={src} alt={`Diagram ${i + 1} for question ${index + 1}`} />
                    ))}
                  </div>
                ) : null}
                {q.options.length ? (
                  <div className="exam-options">
                    {q.options.map((option) => (
                      <span className="exam-option" key={option.letter}>
                        <b>{option.letter}.</b> {option.text}
                      </span>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ))}

      {paper.includeAnswers ? (
        <div className="exam-answer-key">
          <h3>Answer Key / Marking Guide</h3>
          {paper.sections.map((section) => (
            <div key={section.title}>
              <h4>{section.title}</h4>
              {section.questions.map((q, index) => (
                <p className="exam-answer-item" key={`${section.title}-${index}-${q.id}`}>
                  {index + 1}. {q.answer ?? "—"}
                </p>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
