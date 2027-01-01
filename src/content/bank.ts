import { curriculum, lessonById, miniQuestionCount, previousMiniQuestionCount } from "./index";
import { guidedSections } from "./guides";
import { miniFormCount, miniItemRule, miniQuestions } from "./mini";
import { parseGeneratedQuestionId, resolveGeneratedQuestion } from "./generators";
import { bankRule, templateRule } from "./rules";
import { lessonVariations } from "./variations";
import type { Lesson, Question } from "../types";

const staticById = new Map<string, Question>();
const staticByLesson = new Map<string, Question[]>();
const labelById = new Map<string, string>();

function buildStaticIndex() {
  if (staticById.size > 0) return;
  for (const lesson of curriculum) {
    const seenPrompts = new Set<string>();
    const list: Question[] = [];
    const register = (question: Question, label: string, includeInPool = true) => {
      if (!staticById.has(question.id)) {
        staticById.set(question.id, question);
        labelById.set(question.id, label);
      }
      if (includeInPool && !seenPrompts.has(question.prompt)) {
        seenPrompts.add(question.prompt);
        list.push(question);
      }
    };

    let exerciseNum = 0;
    lesson.exercises.forEach((exercise, index) => {
      const id = `${lesson.id}:${index}`;
      const label = exercise.difficulty === "challenge"
        ? "Ejercicio de reto"
        : `Ejercicio ${++exerciseNum}`;
      register({ ...exercise, id, skill: lesson.id }, label, true);
      const rule = bankRule(lesson.id, index);
      if (rule) ruleById.set(id, rule);
    });

    const forms = miniFormCount(lesson.id);
    for (let form = 0; form < forms; form++) {
      // Results from before the tests had ten questions also need the rule of each question.
      miniQuestions(lesson.id, form, previousMiniQuestionCount).forEach((item, index) => {
        if (index < miniQuestionCount) register(item, `Miniexamen · Pregunta ${index + 1}`, true);
        // The last questions of a form come from the exercise bank.
        const bankIndex = lesson.exercises.findIndex(exercise => exercise.prompt === item.prompt);
        const rule = miniItemRule(lesson.id, form, index) ?? (bankIndex < 0 ? undefined : bankRule(lesson.id, bankIndex));
        if (rule) ruleById.set(item.id, rule);
      });
    }

    for (const section of guidedSections(lesson)) {
      register(section.question, section.title, true);
      register(section.followUpQuestion, `${section.title} · Práctica adicional`, true);
    }

    for (const variation of lessonVariations(lesson.id)) {
      const ruleTitle = guidedSections(lesson).find(section => section.id === variation.rule)?.title;
      register(variation, ruleTitle ? `${ruleTitle} · Variación` : "Variación de repaso", true);
    }

    staticByLesson.set(lesson.id, list);
  }
}

export function allLessonQuestions(lesson: Lesson): Question[] {
  buildStaticIndex();
  const cached = staticByLesson.get(lesson.id);
  if (cached) return cached;
  return lesson.exercises.map((exercise, index) => ({
    ...exercise, id: `${lesson.id}:${index}`, skill: lesson.id,
  }));
}

export function resolveQuestion(id: string): Question | undefined {
  if (parseGeneratedQuestionId(id)) return resolveGeneratedQuestion(id);
  buildStaticIndex();
  return staticById.get(id);
}

export function questionLabel(id: string): string {
  if (parseGeneratedQuestionId(id)) return "Variación de repaso";
  buildStaticIndex();
  return labelById.get(id) ?? "Ejercicio";
}

const ruleById = new Map<string, string>();

/** The guided section that explains a question. */
export function ruleOfQuestionId(id: string): string | undefined {
  const varMatch = /:var:([a-z-]+):\d+$/.exec(id);
  if (varMatch) return varMatch[1];
  const guidedMatch = /:guiado-([a-z-]+?)(?:-practica)?$/.exec(id);
  if (guidedMatch) return guidedMatch[1];
  const generated = parseGeneratedQuestionId(id);
  if (generated) return templateRule(generated.skill, generated.templateId);
  buildStaticIndex();
  return ruleById.get(id);
}

export function hashString(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function shuffleOptionOrder(seedText: string, length = 4): number[] {
  const order = Array.from({ length }, (_, index) => index);
  let state = hashString(seedText) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(next() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order;
}

export function lessonForQuestionId(id: string) {
  const skill = id.split(":")[0];
  return lessonById.get(skill);
}
