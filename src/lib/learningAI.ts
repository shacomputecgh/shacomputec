import type { DB, User } from "./types";
import { askLiveAIJson, hasLiveAI, loadAIConfig } from "./shacomputec";
import type { AIDraft } from "./workAI";
import type { AptitudeCategory, AptitudeQuestion } from "./aptitudeQuestions";

/** Short AI helpers for the learning pages. They run only when the user clicks. */

function parseJson(reply: string): Record<string, unknown> | null {
  try {
    const raw = reply.replace(/```(?:json)?/gi, "");
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function cleanList(value: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim().slice(0, maxChars) : ""))
    .filter(Boolean)
    .slice(0, maxItems);
}

async function withLive<T>(
  _db: DB,
  user: User | undefined,
  prompt: string,
  parse: (reply: string) => T | null,
  fallback: T
): Promise<AIDraft<T>> {
  const config = loadAIConfig();
  if (!user || !hasLiveAI(config)) return { value: fallback, source: "offline" };
  try {
    const reply = await askLiveAIJson(config, prompt);
    const value = parse(reply);
    if (!value) return { value: fallback, source: "offline", liveError: "The live AI reply could not be read." };
    return { value, source: "live" };
  } catch (error) {
    return {
      value: fallback,
      source: "offline",
      liveError: error instanceof Error ? error.message : "The live AI did not answer.",
    };
  }
}

/* ---------------- GES Learning Hub guide ---------------- */

export interface LearningGuideDraft {
  title: string;
  summary: string;
  steps: string[];
  assessment: string;
  watchOuts: string[];
}

export async function draftLearningGuide(
  db: DB,
  user: User | undefined,
  input: { className: string; subject: string; topic: string }
): Promise<AIDraft<LearningGuideDraft>> {
  const topic = input.topic.trim() || input.subject.trim() || "a classroom topic";
  const fallback: LearningGuideDraft = {
    title: `${topic}: a short classroom guide`,
    summary: `A practical plan for teaching ${topic.toLowerCase()} in ${input.subject || "the subject"} with ${input.className || "your class"}. Use local examples and let pupils do most of the talking and doing.`,
    steps: [
      "Start with a question or a local object that connects the topic to the pupils' daily life.",
      "Explain the key idea in two or three short steps. Give one worked example.",
      "Let pupils practise in pairs or small groups while you walk round and help.",
      "Close with a short oral check and one written question. Correct wrong answers at once.",
    ],
    assessment: "Ask three questions from easy to hard. Check the pupils' exercise books for one clear next step.",
    watchOuts: [
      "Do not move on until most pupils can do the first example alone.",
      "Use simple words and short sentences for the class level.",
      "Plan for pupils who finish early: give them one harder task.",
    ],
  };

  const prompt = [
    "Write one short teaching guide for a teacher in Ghana. Use simple English. Under 180 words in the steps together.",
    'Reply with one JSON object only: {"title":"...","summary":"...","steps":["..."],"assessment":"...","watchOuts":["..."]}.',
    `School: ${db.school.name}. Class: ${input.className || "any"}. Subject: ${input.subject || "general"}. Topic: ${topic}.`,
    "Give 4 clear steps, one short assessment idea and 2 or 3 things to watch out for. Use activities that need few materials. Do not invent facts or names.",
  ].join("\n");

  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const title = typeof data.title === "string" ? data.title.trim().slice(0, 110) : "";
      const summary = typeof data.summary === "string" ? data.summary.trim().slice(0, 400) : "";
      const steps = cleanList(data.steps, 8, 300);
      const assessment = typeof data.assessment === "string" ? data.assessment.trim().slice(0, 300) : "";
      const watchOuts = cleanList(data.watchOuts, 5, 220);
      if (!title || !summary || steps.length < 2) return null;
      return {
        title,
        summary,
        steps,
        assessment: assessment || fallback.assessment,
        watchOuts: watchOuts.length ? watchOuts : fallback.watchOuts,
      };
    },
    fallback
  );
}

/* ---------------- CPD personal plan ---------------- */

export interface CPDPlanDraft {
  summary: string;
  goals: string[];
  activities: string[];
  evidence: string[];
}

export async function draftCPDPlan(
  db: DB,
  user: User | undefined,
  input: { teacherName: string; attended: number; events: number; focus: string }
): Promise<AIDraft<CPDPlanDraft>> {
  const focus = input.focus.trim() || "classroom assessment and reading";
  const fallback: CPDPlanDraft = {
    summary: `${input.teacherName} attended ${input.attended} of ${input.events} CPD events. This short plan focuses on ${focus.toLowerCase()} for the next term.`,
    goals: [
      `Use one new ${focus.toLowerCase()} strategy in at least one lesson each week.`,
      "Ask a trusted colleague to watch one lesson and give feedback.",
      "Keep a short note after each lesson on what worked and what to change.",
    ],
    activities: [
      "Attend the next CPD event on the school calendar and take part fully.",
      "Join the next PLC session and bring one pupil work sample.",
      "Read one short guide or article on the focus area and try one idea.",
    ],
    evidence: [
      "Lesson notes that show the new strategy.",
      "A short reflection note in your teacher record.",
      "Improved pupil work or class test scores.",
    ],
  };
  const prompt = [
    "Write a short professional development plan for a teacher in Ghana. Use simple English.",
    'Reply with one JSON object only: {"summary":"...","goals":["..."],"activities":["..."],"evidence":["..."]}.',
    `School: ${db.school.name}. Teacher: ${input.teacherName}. CPD events attended: ${input.attended} of ${input.events}. Focus area: ${focus}.`,
    "Give 3 goals, 3 activities and 3 pieces of evidence. Keep each line under 20 words. Do not invent dates, names or certificates.",
  ].join("\n");
  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const summary = typeof data.summary === "string" ? data.summary.trim().slice(0, 400) : "";
      const goals = cleanList(data.goals, 5, 220);
      const activities = cleanList(data.activities, 5, 220);
      const evidence = cleanList(data.evidence, 5, 220);
      if (!summary || goals.length < 1) return null;
      return {
        summary,
        goals,
        activities: activities.length ? activities : fallback.activities,
        evidence: evidence.length ? evidence : fallback.evidence,
      };
    },
    fallback
  );
}

/* ---------------- PLC session guide ---------------- */

export interface PLCGuideDraft {
  summary: string;
  questions: string[];
  agenda: string[];
  action: string;
}

export async function draftPLCGuide(
  db: DB,
  user: User | undefined,
  input: { title: string; facilitator: string; notes: string; focus: string }
): Promise<AIDraft<PLCGuideDraft>> {
  const title = input.title.trim() || "PLC session";
  const focus = input.focus.trim() || input.notes.trim() || title;
  const fallback: PLCGuideDraft = {
    summary: `A 45-minute PLC session on ${title.toLowerCase()}. Teachers share one real classroom problem and leave with one action to try.`,
    questions: [
      `What do we see our pupils doing in ${focus.toLowerCase()}?`,
      "Which pupils find this hardest, and what do they need?",
      "What one small change can each teacher try before the next session?",
    ],
    agenda: [
      "5 min: Welcome and the goal of the session.",
      "10 min: Each teacher shares one example from class.",
      "15 min: Try the focus activity in pairs.",
      "10 min: Agree on one action to try in class.",
      "5 min: Choose who will report back next time.",
    ],
    action: "Each teacher tries the agreed action for two weeks and brings one piece of pupil work to the next session.",
  };
  const prompt = [
    "Write a short professional learning community (PLC) session guide for teachers in Ghana. Use simple English.",
    'Reply with one JSON object only: {"summary":"...","questions":["..."],"agenda":["..."],"action":"..."}.',
    `School: ${db.school.name}. Session: ${title}. Led by: ${input.facilitator || "a teacher"}. Notes: ${input.notes || "none"}. Focus: ${focus}.`,
    "Give a one-sentence summary, 3 discussion questions, a 5-step agenda for 45 minutes and one action for teachers to try in class. Do not invent names or dates.",
  ].join("\n");
  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const summary = typeof data.summary === "string" ? data.summary.trim().slice(0, 360) : "";
      const questions = cleanList(data.questions, 5, 240);
      const agenda = cleanList(data.agenda, 7, 200);
      const action = typeof data.action === "string" ? data.action.trim().slice(0, 280) : "";
      if (!summary || questions.length < 1) return null;
      return { summary, questions, agenda: agenda.length ? agenda : fallback.agenda, action: action || fallback.action };
    },
    fallback
  );
}

/* ---------------- Aptitude coach and extra questions ---------------- */

export interface AptitudeCoachDraft {
  advice: string;
  tips: string[];
}

export async function draftAptitudeCoach(
  db: DB,
  user: User | undefined,
  input: { score: number; total: number; weakTopics: string[] }
): Promise<AIDraft<AptitudeCoachDraft>> {
  const percent = input.total ? Math.round((input.score / input.total) * 100) : 0;
  const weak = input.weakTopics.slice(0, 4);
  const fallback: AptitudeCoachDraft = {
    advice:
      percent >= 80
        ? `You scored ${percent}%. Strong work. Keep practising so the ideas stay fresh.`
        : percent >= 60
          ? `You scored ${percent}%. You are on track. Spend more time on the topics you missed.`
          : percent >= 40
            ? `You scored ${percent}%. Read the explanations, then try the same topics again.`
            : `You scored ${percent}%. Start with one topic at a time, read the explanation and practise ten questions.`,
    tips: [
      weak.length ? `Revise these areas first: ${weak.join(", ")}.` : "Try a mixed paper with all topics to find your weak areas.",
      "Read each question twice and cross out the options that are clearly wrong.",
      "For numeracy, write the working and check the unit before you choose.",
      "After marking, write down why the wrong answer was wrong.",
    ],
  };
  const prompt = [
    "Give short feedback to a teacher who is preparing for the Teachers Aptitude Test in Ghana. Use simple English. Under 70 words.",
    'Reply with one JSON object only: {"advice":"...","tips":["..."]}.',
    `Score: ${input.score} of ${input.total}. Weak topics: ${weak.length ? weak.join(", ") : "none listed"}.`,
    "Give one short paragraph of advice and 3 practical study tips. Do not invent names or promise a pass.",
  ].join("\n");
  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data) return null;
      const advice = typeof data.advice === "string" ? data.advice.trim().slice(0, 420) : "";
      const tips = cleanList(data.tips, 5, 200);
      if (!advice) return null;
      return { advice, tips: tips.length ? tips : fallback.tips };
    },
    fallback
  );
}

export async function draftAptitudeQuestions(
  db: DB,
  user: User | undefined,
  input: { category: AptitudeCategory | "All"; count: number; existing: string[] }
): Promise<AIDraft<{ questions: AptitudeQuestion[] }>> {
  const category = input.category === "All" ? "Professional Practice" : input.category;
  const count = Math.max(3, Math.min(15, Math.floor(input.count)));
  const prompt = [
    "Write new multiple-choice practice questions for the Ghana Teachers Aptitude Test Preparation.",
    'Reply with one JSON object only: {"questions":[{"category":"...","q":"...","options":["...","...","...","..."],"answer":0,"explanation":"..."}]}.',
    `Category: ${category}. Number of questions: ${count}.`,
    "Each question must have exactly 4 options. answer is the index of the correct option: 0 for A, 1 for B, 2 for C, 3 for D. Add a one-sentence explanation.",
    "Use correct facts about Ghana education, teaching practice, numeracy, literacy or ICT. Do not repeat these questions:",
    input.existing.slice(-25).join(" | ").slice(0, 2000) || "(none)",
  ].join("\n");
  return withLive(
    db,
    user,
    prompt,
    (reply) => {
      const data = parseJson(reply);
      if (!data || !Array.isArray(data.questions)) return null;
      const questions: AptitudeQuestion[] = [];
      data.questions.forEach((raw, i) => {
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
        const item = raw as Record<string, unknown>;
        const q = typeof item.q === "string" ? item.q.trim().slice(0, 400) : typeof item.question === "string" ? item.question.trim().slice(0, 400) : "";
        const options = Array.isArray(item.options)
          ? item.options.map((o) => String(o ?? "").trim().slice(0, 180)).filter(Boolean).slice(0, 4)
          : [];
        const answer = Number(item.answer);
        if (!q || options.length !== 4 || !Number.isInteger(answer) || answer < 0 || answer > 3) return;
        const rawCat = typeof item.category === "string" ? item.category : category;
        const cat = (["Professional Practice", "Numeracy", "Literacy", "ICT", "Ghana Education"].includes(rawCat) ? rawCat : category) as AptitudeCategory;
        questions.push({
          id: `apt-ai-${Date.now()}-${i}`,
          category: cat,
          q,
          options,
          answer,
          ...(typeof item.explanation === "string" && item.explanation.trim() ? { explanation: item.explanation.trim().slice(0, 300) } : {}),
        });
      });
      return questions.length ? { questions } : null;
    },
    { questions: [] }
  );
}
