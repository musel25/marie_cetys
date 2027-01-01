import assert from "node:assert/strict";
import { test } from "node:test";
import { curriculum, lessonById } from "../src/content";
import { ruleOfQuestionId } from "../src/content/bank";
import { currentMiniForms, miniQuestions } from "../src/content/mini";
import { guidedSections } from "../src/content/guides";
import { diagramKeys } from "../src/Diagrams";
import { completionRecord, lessonStatus, miniBand, nextLessonStep, rulesToReinforce, sectionQuestion, sectionStatuses } from "../src/lessonProgress";
import { blankState, parseBackup, summary } from "../src/study";
import type { Attempt, MiniResult } from "../src/types";

const lesson = lessonById.get("hc-orden")!;
const [first, second, third] = guidedSections(lesson);
let clock = 1_000_000;
function answer(item: string, correct: boolean, extra: Partial<Attempt> = {}): Attempt {
  clock += 1000;
  return { id: `a${clock}`, at: clock, day: "2026-11-23", item, skill: lesson.id, correct, help: false, seconds: 20, mode: "practice", selection: 0, ...extra };
}

test("a section is mastered only by a correct answer without help", () => {
  const guided = answer(first.question.id, true);
  assert.equal(sectionStatuses(lesson, [guided]).get(first.id), "started");
  assert.equal(sectionStatuses(lesson, [guided, answer(first.followUpQuestion.id, true, { help: true })]).get(first.id), "reinforce");
  const miss = answer(first.followUpQuestion.id, false);
  assert.equal(sectionStatuses(lesson, [guided, miss]).get(first.id), "reinforce");
  const variation = sectionQuestion(lesson, first.id, { attempts: [guided, miss], miniResults: [] })!;
  assert.equal(sectionStatuses(lesson, [guided, miss, answer(variation.id, true)]).get(first.id), "mastered");
});

test("the lesson opens at the first unfinished section and then at the mini-exam", () => {
  assert.equal(nextLessonStep(lesson, []), first.id);
  const done = [first, second, third].map(section => answer(section.followUpQuestion.id, section !== second));
  assert.equal(nextLessonStep(lesson, done.slice(0, 1)), second.id);
  // A section to reinforce does not trap the student.
  assert.equal(nextLessonStep(lesson, done), "examen");
});

test("extra practice stays on the rule and never shows a question of the next mini-exam", () => {
  for (const item of curriculum) {
    const forms = currentMiniForms(item.id);
    for (const last of [undefined, ...forms]) {
      const miniResults: MiniResult[] = last === undefined ? [] : [{ id: "m", at: 1, day: "2026-11-23", skill: item.id, form: last, seconds: 300, answers: Array(10).fill(0), correct: 1 }];
      const next = last === undefined ? forms[0] : forms[(forms.indexOf(last) + 1) % forms.length];
      const exam = new Set(miniQuestions(item.id, next).map(question => question.prompt));
      for (const section of guidedSections(item)) {
        const attempts: Attempt[] = [{ ...answer(section.followUpQuestion.id, false), skill: item.id }];
        for (let round = 0; round < 2; round++) {
          const question = sectionQuestion(item, section.id, { attempts, miniResults }, attempts.at(-1)!.item);
          const place = `${item.id}:${section.id} after form ${last}, round ${round}`;
          assert.ok(question, place);
          assert.equal(ruleOfQuestionId(question.id), section.id, place);
          assert.ok(!exam.has(question.prompt), place);
          assert.ok(![section.question.id, ...attempts.map(attempt => attempt.item)].includes(question.id), `${place} repeats`);
          attempts.push({ ...answer(question.id, true), skill: item.id });
        }
      }
    }
  }
});

test("extra practice shows the oldest question again when all are answered", () => {
  const attempts: Attempt[] = [];
  const seen: string[] = [];
  for (let index = 0; index < 4; index++) {
    const question = sectionQuestion(lesson, first.id, { attempts, miniResults: [] }, seen.at(-1))!;
    seen.push(question.id);
    attempts.push(answer(question.id, true));
  }
  assert.ok(new Set(seen).size >= 3);
});

test("the mini-exam result closes a lesson and its minutes count once", () => {
  const at = Date.parse("2026-11-23T20:00:00Z");
  const result: MiniResult = { id: "m1", at, day: "2026-11-23", skill: lesson.id, form: 0, seconds: 300, answers: Array(10).fill(0), correct: 9 };
  const state = { ...blankState("2026-11-23"), miniResults: [result], classes: [completionRecord(result)] };
  assert.doesNotThrow(() => parseBackup(JSON.stringify(state)));
  const data = summary(state, "2026-11-23", "2026-11-23");
  assert.equal(data.classMinutes + Math.round(data.seconds / 60), 5);
  assert.equal(lessonStatus(lesson, state), "complete");
  assert.equal(lessonStatus(lesson, { ...state, miniResults: [{ ...result, correct: 4 }] }), "reinforce");
  assert.deepEqual([10, 8, 7, 6, 5].map(correct => miniBand(correct, 10)), ["high", "high", "middle", "middle", "low"]);
});

test("every diagram belongs to a section that exists", () => {
  for (const key of diagramKeys) {
    const [id, section] = key.split("/");
    assert.ok(guidedSections(lessonById.get(id)!).some(item => item.id === section), key);
  }
});

test("a rule missed in the mini-exam stays open until a correct answer without help", () => {
  const items = miniQuestions(lesson.id, 0);
  const missedRule = ruleOfQuestionId(items[0].id)!;
  const before = answer(first.followUpQuestion.id, true);
  const result: MiniResult = { id: "m2", at: (clock += 1000), day: "2026-11-23", skill: lesson.id, form: 0, seconds: 300,
    answers: items.map((item, index) => index === 0 ? (item.answer + 1) % 4 : item.answer), correct: 9 };
  assert.deepEqual(rulesToReinforce(lesson, { attempts: [before], miniResults: [result] }), [{ rule: missedRule, errors: 1 }]);
  const section = guidedSections(lesson).find(item => item.id === missedRule)!;
  const helped = answer(section.followUpQuestion.id, true, { help: true });
  assert.equal(rulesToReinforce(lesson, { attempts: [helped], miniResults: [result] }).length, 1);
  assert.deepEqual(rulesToReinforce(lesson, { attempts: [helped, answer(section.followUpQuestion.id, true)], miniResults: [result] }), []);
});

test("a class that already contains the mini-exam does not count its minutes again", () => {
  const end = Date.parse("2026-11-23T20:40:00Z");
  const result: MiniResult = { id: "m3", at: end, day: "2026-11-23", skill: lesson.id, form: 0, seconds: 600, answers: Array(10).fill(0), correct: 9 };
  const timed = { id: "timed", at: end, day: "2026-11-23", skill: lesson.id, minutes: 40, complete: false, intervals: [{ start: end - 40 * 60_000, end }] };
  const minutes = (classes: typeof timed[]) => {
    const state = { ...blankState("2026-11-23"), miniResults: [result], classes: [...classes, completionRecord(result)] };
    assert.doesNotThrow(() => parseBackup(JSON.stringify(state)));
    const data = summary(state, "2026-11-23", "2026-11-23");
    assert.equal(data.complete, 1);
    return data.classMinutes + Math.round(data.seconds / 60);
  };
  assert.equal(minutes([timed]), 40);
  assert.equal(minutes([]), 10);
  // The class covers only the first four minutes of the mini-exam.
  const partEnd = end - 6 * 60_000;
  assert.equal(minutes([{ ...timed, at: partEnd, minutes: 34, intervals: [{ start: end - 40 * 60_000, end: partEnd }] }]), 40);
});

test("the corrections of an older mini-exam result come from practice after that result", () => {
  const items = miniQuestions(lesson.id, 0);
  const wrong = items.map(item => (item.answer + 1) % 4);
  const old: MiniResult = { id: "old", at: (clock += 1000), day: "2026-11-23", skill: lesson.id, form: 0, seconds: 300, answers: wrong, correct: 0 };
  const perfect: MiniResult = { ...old, id: "new", at: (clock += 1000), form: 1, answers: miniQuestions(lesson.id, 1).map(item => item.answer), correct: 10 };
  const state = { attempts: [], miniResults: [old, perfect] };
  assert.equal(rulesToReinforce(lesson, state).length, 0);
  assert.equal(rulesToReinforce(lesson, state, old).length, 3);
});
