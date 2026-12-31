import { SAMPLE_DEC2026_QUESTIONS } from "./dec2026Sample";
import { GBAT_COMPUTING_QUESTIONS } from "./gbatComputing2026";
import { CEPME_SCIENCE_QUESTIONS } from "./cepmScience2026";
import { FAST_PRINTING_COMPUTING_QUESTIONS } from "./fastPrintingComputing2026";
import { SUPERB_COMPUTING_QUESTIONS } from "./superbComputing2026";
import { ABLEKUMA_COMPUTING_QUESTIONS } from "./ablekumaWestComputing2026";
import { CEPME_RME_QUESTIONS } from "./cepmRme2024";
import { BEST_BRAIN_COMPUTING_2022_QUESTIONS } from "./bestBrainComputing2022";
import { STARTER_COMPUTING_QUESTIONS } from "./starterMockComputing2026";
import { OCTOBER_COMPUTING_QUESTIONS } from "./octoberMockComputing2026";
import { MARCH_COMPUTING_QUESTIONS } from "./marchMockComputing2026";
import { SCIENCE_MOCK_2026_QUESTIONS } from "./scienceMock2026";
import { BECE_MOCK_NOV_2026_SCIENCE_QUESTIONS } from "./beceMockNov2026Science";
import { BEST_BRAIN_SCIENCE_MOCK_2023_QUESTIONS } from "./bestBrainScienceMock2023";
import { DANFA_COMPUTING_QUESTIONS } from "./danfaMockComputing2026";
import { BLACK_COMPUTING_QUESTIONS } from "./blackMockComputing2026";
import type { PastQuestion } from "../pastQuestionsBase";

// Paper questions (mock and BECE papers), one file per paper.
//
// To add a paper later:
// 1. Make a new file in this folder for the paper (exam, subject and year).
// 2. Give it a new id prefix of three letters, for example "pxy". Do not reuse a
//    prefix that is already in use: the ids are saved in school data.
//    Prefixes in use: pb, pwc, pwe, pwx, pwy (standard bank);
//    pxb, pxm, pxs (old December 2026 sample); pxg, pxc, pxp (December 2026 papers);
//    pxq (Superb Computing Feb 2026); pxr (CEPME RME Feb 2024);
//    pxt (Ablekuma West Computing 2026); pxu (Best Brain Computing Mock 2022);
//    pxv (Starter Mock Computing September 2026); pxw (October 2026 Mock Computing);
//    pxx (Best Brain Computing Mock March 2026);
//    pxy (2026 Science Mock);
//    pxz (BECE Mock November 2026 Science);
//    pya (Best Brain Science Mock 1, October 2023);
//    pyb (Danfa Methodist Basic School Computing Mock, March 2026);
//    pyc (GhLearner Black Mock BECE 2026 Computing).
// 3. End the file with an export of the questions, built with buildPaper (paper
//    order and answer letters as printed) or buildBank (options rotated).
// 4. Import the new list here and add it to PAPER_QUESTIONS.
//    Give every paper the subject that is printed on the paper. For example, an
//    RME paper uses "rme" and a Computing paper uses "ict".
export const PAPER_QUESTIONS: PastQuestion[] = [
  ...SAMPLE_DEC2026_QUESTIONS,
  ...GBAT_COMPUTING_QUESTIONS,
  ...CEPME_SCIENCE_QUESTIONS,
  ...FAST_PRINTING_COMPUTING_QUESTIONS,
  ...SUPERB_COMPUTING_QUESTIONS,
  ...ABLEKUMA_COMPUTING_QUESTIONS,
  ...CEPME_RME_QUESTIONS,
  ...BEST_BRAIN_COMPUTING_2022_QUESTIONS,
  ...STARTER_COMPUTING_QUESTIONS,
  ...OCTOBER_COMPUTING_QUESTIONS,
  ...MARCH_COMPUTING_QUESTIONS,
  ...SCIENCE_MOCK_2026_QUESTIONS,
  ...BECE_MOCK_NOV_2026_SCIENCE_QUESTIONS,
  ...BEST_BRAIN_SCIENCE_MOCK_2023_QUESTIONS,
  ...DANFA_COMPUTING_QUESTIONS,
  ...BLACK_COMPUTING_QUESTIONS,
];
