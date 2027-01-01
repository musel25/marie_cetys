import assert from "node:assert/strict";
import { test } from "node:test";
import { curriculum, lessonById } from "../src/content";
import { ruleOfQuestionId } from "../src/content/bank";
import { guidedSections } from "../src/content/guides";
import { diagramKeys } from "../src/Diagrams";
import { completionRecord, lessonStatus, miniBand, nextLessonStep, sectionQuestion, sectionStatuses } from "../src/lessonProgress";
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
  const variation = sectionQuestion(lesson, first.id, [guided, miss])!;
  assert.equal(sectionStatuses(lesson, [guided, miss, answer(variation.id, true)]).get(first.id), "mastered");
});

test("the lesson opens at the first unfinished section and then at the mini-exam", () => {
  assert.equal(nextLessonStep(lesson, []), first.id);
  const done = [first, second, third].map(section => answer(section.followUpQuestion.id, section !== second));
  assert.equal(nextLessonStep(lesson, done.slice(0, 1)), second.id);
  // A section to reinforce does not trap the student.
  assert.equal(nextLessonStep(lesson, done), "examen");
});

test("extra practice stays on the rule, avoids mini-exam questions and repeats the oldest one last", () => {
  for (const item of curriculum) for (const section of guidedSections(item)) {
    const question = sectionQuestion(item, section.id, [], section.followUpQuestion.id);
    assert.ok(question, `${item.id}:${section.id}`);
    assert.equal(ruleOfQuestionId(question.id), section.id);
    assert.doesNotMatch(question.id, /:mini:/);
    assert.notEqual(question.id, section.question.id);
  }
  const attempts: Attempt[] = [];
  const seen: string[] = [];
  for (let index = 0; index < 4; index++) {
    const question = sectionQuestion(lesson, first.id, attempts, seen.at(-1))!;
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
