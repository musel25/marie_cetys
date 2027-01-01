import cognitive from "./cognitive-mini.json";
import spanish from "./espanol-mini.json";
import math from "./math-mini.json";
import english from "./ingles-mini.json";
import revisions from "./mini-revisions.json";
import { miniRule } from "./rules";
import { lessonById, miniQuestionCount, previousMiniQuestionCount } from "./index";
import type { Exercise, Question } from "../types";

const forms = new Map<string, Exercise[][]>(Object.entries({
  ...cognitive,
  ...spanish,
  ...math,
  ...english,
} as Record<string, Exercise[][]>));

export function miniFormCount(skill: string) {
  return (forms.get(skill)?.length ?? 0) + revisionsOf(skill).length;
}

/**
 * A revision is a copy of a form with one question replaced, so that the test asks about every rule.
 * It gets the next free form number. The old form stays for the results that used it.
 */
interface MiniRevision extends Exercise { form: number; position: number; rule: string }

function revisionsOf(skill: string): MiniRevision[] {
  return (revisions as Record<string, MiniRevision[] | undefined>)[skill] ?? [];
}

/** The forms for a new test, in order. A revision takes the place of its old form. */
export function currentMiniForms(skill: string): number[] {
  const original = forms.get(skill)?.length ?? 0;
  return Array.from({ length: original }, (_, form) => {
    const revision = revisionsOf(skill).findIndex(item => item.form === form);
    return revision < 0 ? form : original + revision;
  });
}

/** The rule of one of the questions written for a form. The others come from the exercise bank. */
export function miniItemRule(skill: string, form: number, index: number): string | undefined {
  const revision = revisionsOf(skill)[form - (forms.get(skill)?.length ?? 0)];
  if (!revision) return miniRule(skill, form, index);
  return revision.position === index ? revision.rule : miniRule(skill, revision.form, index);
}

export function miniQuestions(skill: string, form: number, count = miniQuestionCount): Question[] {
  const lesson = lessonById.get(skill);
  const variants = forms.get(skill);
  if (!lesson || !variants) return [];
  const revision = revisionsOf(skill)[form - variants.length];
  if (revision) {
    const { form: base, position, rule: _rule, ...replacement } = revision;
    return miniQuestions(skill, base, count).map((question, index) => ({
      ...(index === position ? { ...replacement, skill } : question), id: `${skill}:mini:${form}:${index}`,
    }));
  }
  const original = variants[form];
  if (!original) return [];

  // Keep the 15-question order so saved answers still refer to the same questions.
  const extraCount = previousMiniQuestionCount - original.length;
  // Pin the size of a shared bank prefix so appending questions never shifts an existing form.
  const reserve = lesson.exercises.slice(0, lesson.miniReserveSize ?? extraCount * variants.length);
  const start = (form * extraCount) % reserve.length;
  const extension = [...reserve.slice(start), ...reserve.slice(0, start)].slice(0, extraCount);
  return [...original, ...extension].slice(0, count).map((exercise, index) => ({
    ...exercise, skill, id: skill + ":mini:" + form + ":" + index,
  }));
}
