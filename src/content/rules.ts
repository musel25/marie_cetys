import cognitive from "./rules/cognitive.json";
import spanish from "./rules/espanol.json";
import english from "./rules/ingles.json";
import math from "./rules/math.json";

interface LessonRules {
  /** One section id per exercise of the lesson, in order. */
  bank: string[];
  /** One section id per original question of each mini-exam form, in order. */
  mini: string[][];
}

const rules: Record<string, LessonRules | undefined> = { ...cognitive, ...spanish, ...english, ...math };

export function bankRule(skill: string, index: number): string | undefined {
  return rules[skill]?.bank[index];
}

export function miniRule(skill: string, form: number, index: number): string | undefined {
  return rules[skill]?.mini[form]?.[index];
}
