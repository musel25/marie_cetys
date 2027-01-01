import { allLessonQuestions, ruleOfQuestionId } from "./content/bank";
import { guidedSections } from "./content/guides";
import { currentMiniForms, miniQuestions } from "./content/mini";
import { miniHistory, nextMiniForm } from "./study";
import type { Attempt, ClassRecord, Lesson, MiniResult, Question, StudyState } from "./types";

/**
 * new: not answered yet. started: the guided exercise is done and the one without help is pending.
 * mastered / reinforce: result of the latest answer to this rule without the guided exercise.
 */
export type SectionStatus = "new" | "started" | "mastered" | "reinforce";

const answered = (attempt: Attempt) => attempt.selection !== undefined && attempt.selection >= 0;

function isGuided(id: string) { return /:guiado-[a-z-]+$/.test(id) && !id.endsWith("-practica"); }

export function sectionStatuses(lesson: Lesson, attempts: Attempt[]): Map<string, SectionStatus> {
  const statuses = new Map<string, SectionStatus>(guidedSections(lesson).map(section => [section.id, "new"]));
  const ordered = attempts.filter(attempt => attempt.skill === lesson.id && answered(attempt)).sort((a, b) => a.at - b.at);
  for (const attempt of ordered) {
    const rule = ruleOfQuestionId(attempt.item);
    if (!rule || !statuses.has(rule)) continue;
    if (isGuided(attempt.item)) {
      if (statuses.get(rule) === "new") statuses.set(rule, "started");
    } else statuses.set(rule, attempt.correct && !attempt.help ? "mastered" : "reinforce");
  }
  return statuses;
}

/** The step to open: the first section that still needs practice, or the mini-exam. */
export function nextLessonStep(lesson: Lesson, attempts: Attempt[]): string {
  const statuses = [...sectionStatuses(lesson, attempts)];
  return statuses.find(([, status]) => status === "new" || status === "started")?.[0] ?? "examen";
}

const difficultyOrder = { base: 0, exam: 1, challenge: 2 };

/** More practice for one rule: new questions first, easier ones first, then the ones answered longest ago. */
export function sectionQuestion(lesson: Lesson, section: string, { attempts, miniResults }: Pick<StudyState, "attempts" | "miniResults">, exclude?: string): Question | undefined {
  const lastAnswer = new Map<string, number>();
  for (const attempt of attempts) if (attempt.skill === lesson.id && answered(attempt)) {
    lastAnswer.set(attempt.item, Math.max(attempt.at, lastAnswer.get(attempt.item) ?? 0));
  }
  // The questions of the next mini-exam stay out: answering them here would spoil the test.
  // Some of them come from the exercise bank, so the text decides and not the id.
  const seenInExam = new Map<string, number>();
  for (const result of miniHistory(miniResults, lesson.id).reverse()) {
    for (const question of miniQuestions(lesson.id, result.form, result.answers.length)) seenInExam.set(question.prompt, result.at);
  }
  const lastSeen = (question: Question) => Math.max(lastAnswer.get(question.id) ?? 0, seenInExam.get(question.prompt) ?? 0);
  const reserved = new Set(miniQuestions(lesson.id, nextMiniForm(miniResults, lesson.id, currentMiniForms(lesson.id))).map(question => question.prompt));
  return allLessonQuestions(lesson)
    .filter(question => question.id !== exclude && !question.id.includes(":mini:") && !reserved.has(question.prompt) && !isGuided(question.id) &&
      ruleOfQuestionId(question.id) === section)
    .sort((a, b) => lastSeen(a) - lastSeen(b) ||
      difficultyOrder[a.difficulty] - difficultyOrder[b.difficulty])[0];
}

/** Errors per rule in one mini-exam. */
export function miniMisses(lesson: Lesson, result: MiniResult): Map<string, number> {
  const misses = new Map<string, number>();
  miniQuestions(lesson.id, result.form, result.answers.length).forEach((question, index) => {
    const rule = ruleOfQuestionId(question.id);
    if (rule && result.answers[index] !== question.answer) misses.set(rule, (misses.get(rule) ?? 0) + 1);
  });
  return misses;
}

/** Rules missed in a mini-exam (the latest one) that have no correct answer without help since then. Most errors first. */
export function rulesToReinforce(lesson: Lesson, { attempts, miniResults }: Pick<StudyState, "attempts" | "miniResults">,
  result = miniHistory(miniResults, lesson.id)[0]): { rule: string; errors: number }[] {
  if (!result) return [];
  const since = sectionStatuses(lesson, attempts.filter(attempt => attempt.at > result.at));
  return [...miniMisses(lesson, result)].filter(([rule]) => since.get(rule) !== "mastered")
    .map(([rule, errors]) => ({ rule, errors })).sort((a, b) => b.errors - a.errors);
}

export type LessonStatus = "new" | "started" | "reinforce" | "practiced" | "complete";

export function lessonStatus(lesson: Lesson, state: StudyState): LessonStatus {
  const statuses = [...sectionStatuses(lesson, state.attempts).values()];
  const minis = state.miniResults.filter(result => result.skill === lesson.id).sort((a, b) => b.at - a.at);
  const complete = state.classes.some(record => record.skill === lesson.id && record.complete);
  if (statuses.includes("reinforce") || (minis[0] && miniBand(minis[0].correct, minis[0].answers.length) === "low")) return "reinforce";
  if (complete) return "complete";
  if (minis.length > 0) return "practiced";
  return statuses.every(status => status === "new") ? "new" : "started";
}

export type MiniBand = "high" | "middle" | "low";

export function miniBand(correct: number, total: number): MiniBand {
  const share = total > 0 ? correct / total : 0;
  return share >= .8 ? "high" : share >= .6 ? "middle" : "low";
}

/** Marks a lesson as finished without a class timer. The mini-exam is the measured time, so no minute counts twice. */
export function completionRecord(result: MiniResult): ClassRecord {
  const end = result.at;
  return {
    id: `mini:${result.id}`, at: end, day: result.day, skill: result.skill, complete: true,
    minutes: Math.min(180, Math.max(1, Math.round(result.seconds / 60))), intervals: [{ start: end - result.seconds * 1000, end }],
  };
}
