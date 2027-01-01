import hcVariations from "./variations-hc.json";
import esVariations from "./variations-es.json";
import enVariations from "./variations-en.json";
import rulePractice from "./rule-practice.json";
import type { Exercise, Question } from "../types";

export interface VariationDraft extends Exercise {
  rule: string;
}

export interface VariationQuestion extends Question {
  rule: string;
}

const rawVariations: Record<string, VariationDraft[]> = {
  ...(hcVariations as Record<string, VariationDraft[]>),
  ...(esVariations as Record<string, VariationDraft[]>),
  ...(enVariations as Record<string, VariationDraft[]>),
};

function rotateOrder(id: string, length: number) {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const order = Array.from({ length }, (_, index) => index);
  let state = (hash >>> 0) || 1;
  for (let index = order.length - 1; index > 0; index--) {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const swap = Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return order;
}

const builtBySkill = new Map<string, VariationQuestion[]>();

/** More practice for rules with few questions. These go last, so the ids of the other variations stay the same. */
const extraPractice = rulePractice as Record<string, VariationDraft[] | undefined>;

for (const skill of new Set([...Object.keys(rawVariations), ...Object.keys(extraPractice)])) {
  const drafts = [...(rawVariations[skill] ?? []), ...(extraPractice[skill] ?? [])];
  const ruleCounters = new Map<string, number>();
  const built = drafts.map(draft => {
    const count = ruleCounters.get(draft.rule) ?? 0;
    ruleCounters.set(draft.rule, count + 1);
    const id = `${skill}:var:${draft.rule}:${count}`;
    const order = rotateOrder(id, draft.options.length);
    return {
      ...draft,
      id,
      skill,
      options: order.map(index => draft.options[index]),
      answer: order.indexOf(draft.answer),
    };
  });
  builtBySkill.set(skill, built);
}

export function variationSkills(): string[] {
  return Object.keys(rawVariations);
}

export function lessonVariations(skill: string): VariationQuestion[] {
  return builtBySkill.get(skill) ?? [];
}
