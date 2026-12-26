import { BECE_PAST_QUESTIONS } from "./pastQuestionsBece";
import { WASSCE_CORE_QUESTIONS } from "./pastQuestionsWassceCore";
import { WASSCE_ELECTIVE_QUESTIONS } from "./pastQuestionsWassceElectives";
import { SAMPLE_PAST_QUESTIONS } from "./pastQuestionsDec2026";
import type { PastQuestion } from "./pastQuestionsBase";

export type { PastQuestion, PastQuestionExam } from "./pastQuestionsBase";
export { BECE_PAST_QUESTIONS };

export const WASSCE_PAST_QUESTIONS: PastQuestion[] = [...WASSCE_CORE_QUESTIONS, ...WASSCE_ELECTIVE_QUESTIONS];

/** The standard BECE (JHS) and WASSCE (SHS) past-question bank. */
export const PAST_QUESTIONS: PastQuestion[] = [...BECE_PAST_QUESTIONS, ...WASSCE_PAST_QUESTIONS, ...SAMPLE_PAST_QUESTIONS];

export const BECE_QUESTION_COUNT = BECE_PAST_QUESTIONS.length;
export const WASSCE_QUESTION_COUNT = WASSCE_PAST_QUESTIONS.length;
