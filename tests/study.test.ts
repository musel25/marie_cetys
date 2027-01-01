import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, answerRating, blankState, classPlan, miniHistory, nextMiniForm, nextQuestion, paceStatus, paceSummary, parseBackup, periodStart, retryQuestionFor, reviewBacklog, reviewCards, reviewQuestions, studyMinutes, summary, targetSecondsForArea, targetSecondsForSkill, weakItemsFromHistory } from "../src/study";
import { lessonById } from "../src/content";
import { miniQuestions } from "../src/content/mini";
import { parseGeneratedQuestionId } from "../src/content/generators";
import { resolveQuestion, shuffleOptionOrder } from "../src/content/bank";
import type { Attempt, Lesson, MiniResult } from "../src/types";
const lesson = (id: string): Lesson => ({
  id, area: "hc", title: id, objective: "goal", source: "source",
  prerequisiteIds: [],
  exercises: [
    { prompt: "open", options: ["a", "b", "c", "d"], answer: 1, explanation: "why", hint: "hint", difficulty: "base" },
    { prompt: "reserved", options: ["a", "b", "c", "d"], answer: 1, explanation: "why", hint: "hint", difficulty: "challenge" },
  ],
});

test("plan skips weekends and exceptions and measures a short deadline", () => {
  const state = blankState("2026-11-23");
  state.settings.exam = "2026-12-02";
  state.settings.exceptions = ["2026-11-27"];
  const curriculum = Array.from({ length: 8 }, (_, index) => lesson("hc-" + index));
  const plan = classPlan(curriculum, state, "2026-11-23");
  assert.equal(plan.available, 360);
  assert.equal(plan.requiredPerDay, 80);
  assert.equal(plan.slots.length, 6);
  assert.equal(plan.slots[4].day, "2026-11-30");
  assert.equal(new Set(plan.slots.flatMap(slot => slot.lessons)).size, 8);
});

test("incomplete short classes carry over, and finished classes stay done", () => {
  const state = blankState("2026-11-23");
  state.settings.minutes = 30;
  state.classes.push({ id: "one", day: "2026-11-23", skill: "hc-0", minutes: 60, complete: true, at: 1 });
  const plan = classPlan([lesson("hc-0"), lesson("hc-1")], state, "2026-11-24");
  assert.deepEqual(plan.slots.map(slot => slot.lessons), [["hc-1"], ["hc-1"]]);
});

test("logged class minutes use today's capacity before scheduling a new class", () => {
  const state = blankState("2026-11-23");
  state.classes.push({ id: "one", day: "2026-11-23", skill: "hc-0", minutes: 60, complete: true, at: 1 });
  const plan = classPlan([lesson("hc-0"), lesson("hc-1")], state, "2026-11-23");
  assert.deepEqual(plan.slots, [{ day: "2026-11-24", lessons: ["hc-1"], minutes: 60 }]);
});

test("one longer date adds its own capacity without changing the normal schedule", () => {
  const state = blankState("2026-11-27");
  state.settings.minutesByDate = { "2026-11-28": 90 };
  assert.equal(studyMinutes("2026-11-27", state.settings), 60);
  assert.equal(studyMinutes("2026-11-28", state.settings), 90);
  assert.equal(studyMinutes("2026-11-29", state.settings), 0);
  assert.equal(studyMinutes("2026-11-30", state.settings), 60);
  assert.deepEqual(classPlan([lesson("hc-0"), lesson("hc-1"), lesson("hc-2")], state, "2026-11-27").slots, [
    { day: "2026-11-27", lessons: ["hc-0"], minutes: 60 },
    { day: "2026-11-28", lessons: ["hc-1", "hc-2"], minutes: 90 },
    { day: "2026-11-30", lessons: ["hc-2"], minutes: 30 },
  ]);
});

test("an adjusted date contributes to a deadline and uses its remaining minutes today", () => {
  const state = blankState("2026-11-28");
  state.settings.exam = "2026-12-01";
  state.settings.minutesByDate = { "2026-11-28": 90 };
  state.classes.push({ id: "one", day: "2026-11-28", skill: "hc-0", minutes: 60, complete: true, at: 1 });
  const plan = classPlan([lesson("hc-0"), lesson("hc-1"), lesson("hc-2")], state, "2026-11-28");
  assert.equal(plan.available, 90);
  assert.equal(plan.shortfall, 30);
  assert.equal(plan.requiredPerDay, 90);
  assert.deepEqual(plan.slots, [
    { day: "2026-11-28", lessons: ["hc-1"], minutes: 30 },
    { day: "2026-11-30", lessons: ["hc-1", "hc-2"], minutes: 90 },
  ]);
});

test("a missed skill returns next day and the review prefers an unseen variant", () => {
  const attempt: Attempt = { id: "a", at: 1, day: "2026-11-27", skill: "hc-order", item: "hc-order:0", correct: false, help: false, seconds: 20, mode: "practice" };
  const cards = reviewCards([attempt]);
  assert.equal(cards.get("hc-order")?.due, "2026-11-28");
  assert.equal(nextQuestion(lesson("hc-order"), [attempt])?.id, "hc-order:1");
});

test("review focuses on due topics first and alternates studied topics when caught up", () => {
  const first = lesson("hc-first");
  const second = lesson("hc-second");
  const seen: Attempt = { id: "seen", at: 1, day: "2026-11-23", skill: first.id, item: "hc-first:0", correct: false, help: false, seconds: 20, mode: "practice" };
  // On 2026-11-23, hc-first is not due yet (due tomorrow), so optional review alternates studied topics with extra weight on errors.
  const sameDay = reviewQuestions([first, second], [seen], [], [], { today: "2026-11-23" });
  assert.deepEqual(sameDay.map(question => question.id), ["hc-first:1", "hc-first:0", "hc-second:0", "hc-second:1"]);
  // On 2026-11-24, hc-first is due and gets focused without diluting with non-due hc-second.
  const nextDay = reviewQuestions([first, second], [seen], [first], [], { today: "2026-11-24" });
  assert.deepEqual(nextDay.map(question => question.id), ["hc-first:1", "hc-first:0"]);
  assert.deepEqual(reviewQuestions([], []), []);
});

test("review packs complete topics into the daily round and leaves the rest for another day", () => {
  const topics = Array.from({ length: 10 }, (_, index) => {
    const base = lesson(`hc-t-${index}`);
    return { ...base, exercises: Array.from({ length: 6 }, (_, i) => ({ ...base.exercises[i % 2], prompt: `q-${index}-${i}` })) };
  });
  const attempts: Attempt[] = topics.map((topic, index) => ({
    id: `a-${index}`, at: index + 1, day: "2026-11-20", skill: topic.id, item: `${topic.id}:0`,
    correct: false, help: false, seconds: 20, mode: "practice",
  }));
  // All 10 topics are overdue and need 2 questions each. Seven topics fit in one day.
  const backlog = reviewBacklog(topics, { attempts, miniResults: [], flagged: [] }, "2026-11-25");
  assert.equal(backlog.totalPending, 14);
  assert.equal(backlog.waiting, 6);

  const round1 = reviewQuestions(topics, attempts, backlog.dueTopics, [], { today: "2026-11-25" });
  assert.equal(round1.length, 14);
  assert.equal(new Set(round1.map(question => question.id)).size, 14);
  const perTopic = new Map<string, number>();
  for (const q of round1) perTopic.set(q.skill, (perTopic.get(q.skill) ?? 0) + 1);
  // Every topic included in round 1 gets at least 2 questions so it can clear cleanly.
  for (const count of perTopic.values()) assert.ok(count >= 2);
});

test("review gives extra questions for topics with errors and topics that exceed exam pace", () => {
  const topics = ["hc-fast", "hc-errors", "hc-slow"].map(id => {
    const topic = lesson(id);
    return { ...topic, exercises: Array.from({ length: 10 }, (_, i) => ({ ...topic.exercises[0], prompt: `${id}-${i}` })) };
  });
  const attempts = topics.slice(0, 2).map((topic, index): Attempt => ({
    id: topic.id, item: topic.id + ":0", skill: topic.id, at: 1, day: "2026-11-23",
    correct: index === 0, help: false, seconds: 25, mode: "practice",
  }));
  const slowMini: MiniResult = { id: "slow", skill: "hc-slow", at: 1, day: "2026-11-23",
    correct: 5, answers: [0, 0, 0, 0, 0], seconds: 450, form: 0 };
  const batch = reviewQuestions(topics, attempts, [], [slowMini], { today: "2026-11-23" });
  const count = (skill: string) => batch.filter(question => question.skill === skill).length;
  assert.ok(count("hc-errors") > count("hc-fast"));
  assert.ok(count("hc-slow") > count("hc-fast"));
});

test("exam-pace fluency grades slow correct answers as Hard based on section target time", () => {
  assert.equal(targetSecondsForArea("hc"), 50);
  assert.equal(targetSecondsForArea("mat"), 60);
  assert.equal(targetSecondsForArea("es"), 49);
  assert.equal(targetSecondsForArea("en"), 45);
  assert.equal(targetSecondsForSkill("mat-ecuaciones"), 60);

  assert.equal(paceStatus(60, 60), "on_pace");
  assert.equal(paceStatus(75, 60), "slow");
  assert.equal(paceStatus(91, 60), "very_slow");
  assert.equal(paceStatus(0, 60), "unknown");

  // Correct on pace -> Good; slow -> Hard; very slow -> Hard; wrong -> Again.
  const fastCard = reviewCards([{ id: "a", at: 1, day: "2026-11-23", skill: "mat-ecuaciones", item: "mat-ecuaciones:0", correct: true, help: false, seconds: 50, mode: "practice" }]);
  const slowCard = reviewCards([{ id: "b", at: 1, day: "2026-11-23", skill: "mat-ecuaciones", item: "mat-ecuaciones:0", correct: true, help: false, seconds: 75, mode: "practice" }]);
  const verySlowCard = reviewCards([{ id: "c", at: 1, day: "2026-11-23", skill: "mat-ecuaciones", item: "mat-ecuaciones:0", correct: true, help: false, seconds: 95, mode: "practice" }]);
  assert.equal(fastCard.get("mat-ecuaciones")?.due, "2026-11-26");
  assert.equal(slowCard.get("mat-ecuaciones")?.due, "2026-11-25");
  assert.equal(verySlowCard.get("mat-ecuaciones")?.due, slowCard.get("mat-ecuaciones")?.due);
  assert.notEqual(answerRating(true, false, 45, 45), answerRating(true, false, 70, 45));
});

test("a single review question does not clear an already-due topic and overdue intervals are capped", () => {
  const miss: Attempt = { id: "m1", at: 1, day: "2026-11-20", skill: "hc-orden", item: "hc-orden:0", correct: false, help: false, seconds: 30, mode: "practice" };
  // Due 2026-11-21; on 2026-11-26 (5 days overdue), one right answer is not enough to clear it.
  const oneRight: Attempt = { id: "r1", at: 100, day: "2026-11-26", skill: "hc-orden", item: "hc-orden:1", correct: true, help: false, seconds: 25, mode: "review", reviewId: "rev-1" };
  const afterOne = reviewCards([miss, oneRight]);
  assert.equal(afterOne.get("hc-orden")?.due, "2026-11-21");

  // A second right answer on the same day clears it, with a capped overdue interval (not jumping to 10+ days).
  const secondRight: Attempt = { id: "r2", at: 200, day: "2026-11-26", skill: "hc-orden", item: "hc-orden:2", correct: true, help: false, seconds: 25, mode: "review", reviewId: "rev-2" };
  const afterTwo = reviewCards([miss, oneRight, secondRight]);
  assert.equal(afterTwo.get("hc-orden")?.due, "2026-11-29");
});

test("missed generator-backed topics receive fresh parametric variations and retry variations", () => {
  const mathLesson = lessonById.get("mat-ecuaciones")!;
  const miss: Attempt = { id: "m1", at: 1, day: "2026-11-23", skill: "mat-ecuaciones", item: "mat-ecuaciones:0", correct: false, help: false, seconds: 40, mode: "practice" };
  const batch = reviewQuestions([mathLesson], [miss], [mathLesson], [], { today: "2026-11-24", seed: 123 });
  assert.equal(batch.length, 2);
  assert.ok(batch.some(question => parseGeneratedQuestionId(question.id) !== null));
  for (const item of batch) {
    assert.deepEqual(resolveQuestion(item.id), item);
  }
  const retry = retryQuestionFor(batch[0], new Set(batch.map(q => q.id)), new Set(batch.map(q => q.prompt)), 999);
  assert.notEqual(retry.id, batch[0].id);
  assert.notEqual(retry.prompt, batch[0].prompt);
  assert.equal(retry.skill, "mat-ecuaciones");
  assert.equal(shuffleOptionOrder("run:q1").length, 4);
});

test("paceSummary computes on-pace accuracy and identifies slow topics", () => {
  const state = blankState("2026-11-23");
  state.attempts = [
    { id: "a1", at: 1, day: "2026-11-23", skill: "mat-ecuaciones", item: "mat-ecuaciones:0", correct: true, help: false, seconds: 45, mode: "review", reviewId: "r1" },
    { id: "a2", at: 2, day: "2026-11-23", skill: "hc-orden", item: "hc-orden:0", correct: true, help: false, seconds: 80, mode: "review", reviewId: "r1" },
  ];
  const stats = paceSummary(state, "2026-11-23", "2026-11-23");
  assert.equal(stats.timedQuestions, 2);
  assert.equal(stats.onPaceCorrect, 1);
  assert.equal(stats.slowTopics.length, 1);
  assert.equal(stats.slowTopics[0].skill, "hc-orden");
});

test("calendar periods use local Monday weeks and calendar months", () => {
  assert.equal(periodStart("2026-12-01", "week"), "2026-11-30");
  assert.equal(periodStart("2026-12-01", "month"), "2026-12-01");
});

test("exam time counts even when a question is skipped, without inventing an answer", () => {
  const day = "2026-11-23";
  const state = blankState(day);
  state.attempts.push({ id: "a", at: 1, day, skill: "hc-order", item: "hc-order:0", correct: false, help: false, seconds: 540, mode: "exam", selection: -1 });
  assert.equal(summary(state, day, day).seconds, 540);
  assert.equal(summary(state, day, day).attempts.length, 0);
  assert.equal(reviewCards(state.attempts).size, 0);
});

test("backup validation preserves valid data and rejects malformed dates and duplicates", () => {
  const state = blankState("2026-11-23");
  assert.deepEqual(parseBackup(JSON.stringify(state)), state);
  state.settings.start = "2026-02-31";
  assert.throws(() => parseBackup(JSON.stringify(state)));
  state.settings.start = "2026-11-23";
  state.classes = Array(2).fill({ id: "one", at: 1, day: "2026-11-23", skill: "hc-0", minutes: 60, complete: true });
  assert.throws(() => parseBackup(JSON.stringify(state)));
});

test("backups restore study minutes for a date and accept older settings", () => {
  const state = blankState("2026-11-23");
  const { minutesByDate, ...legacySettings } = state.settings;
  assert.deepEqual(parseBackup(JSON.stringify({ ...state, settings: legacySettings })), state);
  state.settings.minutesByDate = { "2026-11-28": 90 };
  assert.deepEqual(parseBackup(JSON.stringify(state)), state);
  for (const invalid of [null, [], { "2026-11-31": 90 }, { "2026-11-28": 181 }, { "2026-11-28": 90.5 }]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...state, settings: { ...state.settings, minutesByDate: invalid } })));
  }
});

test("backups keep measured class intervals and still accept older class records", () => {
  const day = "2026-11-23";
  const start = Date.parse("2026-11-23T19:00:00Z");
  const minute = 60_000;
  const state = blankState(day);
  state.classes = [
    { id: "manual", at: start, day, skill: "hc-orden", minutes: 25, complete: false },
    {
      id: "timed", at: start + 215 * minute, day, skill: "hc-orden", minutes: 205, complete: true,
      intervals: [
        { start, end: start + 100 * minute },
        { start: start + 110 * minute, end: start + 215 * minute },
      ],
    },
  ];
  assert.deepEqual(parseBackup(JSON.stringify(state)).classes, state.classes);
});

test("backups reject invalid time intervals in class records", () => {
  const day = "2026-11-23";
  const state = blankState(day);
  const record = { id: "timed", at: 120_000, day, skill: "hc-orden", minutes: 1, complete: true };
  for (const intervals of [
    null,
    [],
    [{}],
    [{ start: -1, end: 1 }],
    [{ start: 10, end: 10 }],
    [{ start: 10, end: 9 }],
    [{ start: 10, end: 11.5 }],
    [{ start: 10, end: record.at + 1 }],
    [{ start: 10, end: Number.MAX_SAFE_INTEGER + 1 }],
    [{ start: 20, end: 30 }, { start: 10, end: 15 }],
    [{ start: 10, end: 30 }, { start: 20, end: 40 }],
  ]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...state, classes: [{ ...record, intervals }] })));
  }
  assert.throws(() => parseBackup(JSON.stringify({ ...state, classes: [{ ...record, minutes: 181 }] })));
  assert.throws(() => parseBackup(JSON.stringify({
    ...state, classes: [{ ...record, minutes: 181, intervals: [{ start: 10, end: 20 }] }],
  })));
});

const miniResult: MiniResult = {
  id: "mini-a", at: 123, day: "2026-11-23", skill: "hc-orden", form: 0,
  seconds: 127, answers: [1, 2, 0, 3, 1], correct: 5,
};

const practiceAttempt: Attempt = {
  id: "attempt-a", at: 1, day: "2026-11-23", skill: "hc-orden", item: "hc-orden:0",
  correct: false, help: false, seconds: 20, mode: "practice", selection: 0,
};

test("version 1 backups made before mini-tests load with empty mini-test history", () => {
  const { miniResults, ...legacy } = blankState("2026-11-23");
  legacy.attempts = [practiceAttempt];
  assert.deepEqual(parseBackup(JSON.stringify(legacy)), { ...legacy, miniResults: [] });
});

test("backups keep the answers, score, and exact time of current and historical mini-tests", () => {
  const result = { ...miniResult, seconds: 10_801 };
  const spanishResult = { ...result, id: "mini-es", skill: "es-ortografia" };
  const longResult = { ...spanishResult, id: "mini-es-10", form: 2, answers: Array(10).fill(0), correct: 8 };
  const currentResult = { ...result, id: "mini-hc-10", form: 1, answers: Array(10).fill(0), correct: 8 };
  const expanded = { ...result, id: "mini-hc-15", form: 1, answers: Array(15).fill(0), correct: 13 };
  const expandedSpanish = { ...expanded, id: "mini-es-15", skill: "es-ortografia" };
  const results = [result, spanishResult, longResult, currentResult, expanded, expandedSpanish];
  const data = { ...blankState("2026-11-23"), miniResults: results };
  assert.deepEqual(parseBackup(JSON.stringify(data)).miniResults, results);
});

test("backups reject malformed mini-test results", () => {
  const state = blankState("2026-11-23");
  for (const invalid of [
    null, {},
    [{ ...miniResult, skill: "es-texto" }],
    [{ ...miniResult, skill: "es-ortografia", form: 5, answers: Array(10).fill(0) }],
    [{ ...miniResult, skill: "es-ortografia", form: 1 }],
    [{ ...miniResult, skill: "es-ortografia", answers: Array(9).fill(0) }],
    [{ ...miniResult, skill: "es-ortografia", answers: Array(10).fill(0), correct: 11 }],
    [{ ...miniResult, answers: Array(14).fill(0) }],
    [{ ...miniResult, answers: Array(15).fill(0), correct: 16 }],
    [{ ...miniResult, form: 3 }],
    [{ ...miniResult, seconds: 0 }],
    [{ ...miniResult, seconds: 12.5 }],
    [{ ...miniResult, correct: 6 }],
    [{ ...miniResult, answers: [1, 2, 0, 3] }],
    [{ ...miniResult, answers: [1, 2, 0, 3, 1, 2] }],
    [{ ...miniResult, answers: [1, 2, 0, 3, 4] }],
    [{ ...miniResult, answers: [1, 2, 0, 3, 1.5] }],
    [{ ...miniResult, day: "2026-11-31" }],
  ]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...state, miniResults: invalid })));
  }
});

test("backups reject duplicate mini-test IDs across event types", () => {
  const state = { ...blankState("2026-11-23"), miniResults: [miniResult] };
  const duplicateAttempt = { ...practiceAttempt, id: miniResult.id };
  const duplicateClass = { ...miniResult, minutes: 60, complete: true };
  for (const data of [
    { ...state, miniResults: [miniResult, miniResult] },
    { ...state, attempts: [duplicateAttempt] },
    { ...state, classes: [duplicateClass] },
  ]) {
    assert.throws(() => parseBackup(JSON.stringify(data)));
  }
});

test("summaries count mini-test seconds once and preserve individual question scores", () => {
  const resultOnlyDay = { ...miniResult, id: "mini-b", day: "2026-11-24", seconds: 113 };
  const outsidePeriod = { ...miniResult, id: "mini-c", day: "2026-11-25", seconds: 53 };
  const state = {
    ...blankState("2026-11-23"), attempts: [practiceAttempt], miniResults: [miniResult, resultOnlyDay, outsidePeriod],
  };
  const result = summary(state, "2026-11-23", "2026-11-24");
  assert.deepEqual(result.miniResults, [miniResult, resultOnlyDay]);
  assert.deepEqual(result.attempts, [practiceAttempt]);
  assert.equal(result.correct, 0);
  assert.equal(result.seconds, 260);
  assert.equal(result.activeDays, 2);
});

test("summaries subtract only the class time that overlaps a mini-test for the same skill and day", () => {
  const day = "2026-11-23";
  const end = Date.parse("2026-11-24T07:00:00Z");
  const minute = 60_000;
  const state = blankState(day);
  state.attempts = [practiceAttempt];
  state.classes = [
    { id: "class-b", at: end + 10 * minute, day, skill: "hc-orden", minutes: 20, complete: false },
    { id: "class-a", at: end, day, skill: "hc-orden", minutes: 20, complete: false },
    { id: "class-c", at: end + 70 * minute, day: "2026-11-24", skill: "hc-orden", minutes: 120, complete: true },
  ];

  const covered = { ...miniResult, at: end + 5 * minute, seconds: 600 };
  const partial = { ...miniResult, at: end + 15 * minute, seconds: 2400 };
  const otherSkill = { ...miniResult, at: end, skill: "hc-secuencias", seconds: 300 };
  for (const [mini, seconds] of [[covered, 20], [partial, 620], [otherSkill, 320]] as const) {
    const result = summary({ ...state, miniResults: [mini] }, day, "2026-11-24");
    assert.equal(result.seconds, seconds);
    assert.equal(result.classMinutes, 160);
    assert.deepEqual(result.miniResults, [mini]);
  }
});

test("summaries count quiz time during a class pause or after the class", () => {
  const day = "2026-11-23";
  const start = Date.parse("2026-11-23T19:00:00Z");
  const minute = 60_000;
  const state = blankState(day);
  state.classes = [{
    id: "timed", at: start + 20 * minute, day, skill: "hc-orden", minutes: 9, complete: true,
    intervals: [
      { start, end: start + 5 * minute },
      { start: start + 8 * minute, end: start + 15 * minute },
    ],
  }];
  const mini = { ...miniResult, at: start + 17 * minute, seconds: 14 * 60 };
  const result = summary({ ...state, miniResults: [mini] }, day, day);
  assert.equal(result.seconds, 5 * 60);
  assert.equal(result.classMinutes, 9);
  assert.deepEqual(result.miniResults, [mini]);
});

test("summaries count a quiz once when the class ends on the next study day", () => {
  const day = "2026-11-23";
  const nextDay = "2026-11-24";
  const start = Date.parse("2026-11-24T07:55:00Z");
  const minute = 60_000;
  const state = blankState(day);
  state.classes = [{
    id: "overnight", at: start + 17 * minute, day: nextDay, skill: "hc-orden", minutes: 17, complete: true,
    intervals: [{ start, end: start + 17 * minute }],
  }];
  const mini = { ...miniResult, at: start + 4 * minute, seconds: 5 * 60 };
  state.miniResults = [mini];
  const beforeMidnight = summary(state, day, day);
  assert.equal(beforeMidnight.seconds, 60);
  assert.equal(beforeMidnight.classMinutes, 0);
  assert.equal(summary(state, day, nextDay).seconds, 60);
  assert.equal(summary(state, day, nextDay).classMinutes, 17);
});

test("measured class intervals cover timed tests on other topics too", () => {
  const day = "2026-11-23";
  const end = Date.parse("2026-11-23T19:00:00Z");
  const state = blankState(day);
  state.classes = [{
    id: "timed", at: end, day, skill: "mat-enteros", minutes: 10, complete: true,
    intervals: [{ start: end - 600_000, end }],
  }];
  state.miniResults = [{ ...miniResult, at: end, seconds: 240 }];
  state.attempts = [{ ...practiceAttempt, at: end + 60_000, seconds: 240, mode: "exam" }];
  const result = summary(state, day, day);
  assert.equal(result.classMinutes, 10);
  assert.equal(result.seconds, 60);
});

test("mini-test history sorts by time and breaks ties by ID within the same skill", () => {
  const sameTime = { ...miniResult, id: "mini-b" };
  const older = { ...miniResult, id: "mini-c", at: 100 };
  const otherSkill = { ...miniResult, id: "mini-d", at: 200, skill: "hc-secuencias" };
  assert.deepEqual(miniHistory([older, sameTime, otherSkill, miniResult], "hc-orden"), [sameTime, miniResult, older]);
});

test("mini-tests rotate forms for each skill and return to the first form after the last one", () => {
  const nextDay = { ...miniResult, id: "mini-b", at: 345, day: "2026-11-24", form: 1 };
  const sameDay = { ...miniResult, id: "mini-c", at: 346, day: "2026-11-24", form: 2 };
  assert.equal(nextMiniForm([], "hc-orden", [0, 1, 2]), 0);
  assert.equal(nextMiniForm([miniResult], "hc-secuencias", [0, 1, 2]), 0);
  assert.equal(nextMiniForm([miniResult], "hc-orden", [0, 1, 2]), 1);
  assert.equal(nextMiniForm([nextDay, miniResult], "hc-orden", [0, 1, 2]), 2);
  assert.equal(nextMiniForm([sameDay, miniResult, nextDay], "hc-orden", [0, 1, 2]), 0);
  // Forms 3 and 4 replace forms 0 and 2. A result of an old form continues with the one after it.
  assert.equal(nextMiniForm([], "hc-orden", [3, 1, 4]), 3);
  assert.equal(nextMiniForm([miniResult], "hc-orden", [3, 1, 4]), 1);
  assert.equal(nextMiniForm([{ ...miniResult, form: 2 }], "hc-orden", [3, 1, 4]), 3);
  assert.equal(nextMiniForm([{ ...miniResult, form: 3 }], "hc-orden", [3, 1, 4]), 1);
});

test("a mini-test rating takes priority over practice on the same day", () => {
  const laterRetry = { ...miniResult, id: "mini-b", at: 234, correct: 1 };
  const cards = reviewCards([practiceAttempt], [laterRetry, miniResult]);
  assert.equal(cards.get("hc-orden")?.due, "2026-11-26");
  assert.equal(cards.get("hc-orden")?.card.reps, 1);
});

test("mini-test review ratings follow the score and use each study day once", () => {
  const laterTest = { ...miniResult, id: "mini-b", at: 234, day: "2026-11-26", correct: 3 };
  const cards = reviewCards([], [laterTest, miniResult]);
  assert.equal(cards.get("hc-orden")?.due, "2026-11-27");
  assert.equal(cards.get("hc-orden")?.card.reps, 2);
  assert.equal(reviewCards([], [{ ...miniResult, correct: 4 }]).get("hc-orden")?.due, "2026-11-25");
});

test("mini-tests with five or ten answers use the same score thresholds for review", () => {
  const skill = "es-ortografia";
  for (const correct of [5, 4, 3]) {
    const short = { ...miniResult, skill, correct };
    const long = { ...short, correct: correct * 2, answers: Array(10).fill(0) };
    assert.deepEqual(reviewCards([], [long]).get(skill), reviewCards([], [short]).get(skill));
  }
});

test("a mixed review schedules each topic from all its answers in the round", () => {
  const answers: Attempt[] = [
    { ...practiceAttempt, id: "round:a", correct: true, mode: "review", reviewId: "round" },
    { ...practiceAttempt, id: "round:b", item: "hc-orden:1", correct: false, mode: "review", reviewId: "round" },
    { ...practiceAttempt, id: "round:c", item: "mat-enteros:0", correct: true, mode: "review", reviewId: "round", skill: "mat-enteros" },
  ];
  const backup = { ...blankState("2026-11-23"), attempts: answers };
  const cards = reviewCards(parseBackup(JSON.stringify(backup)).attempts);
  assert.equal(cards.get("hc-orden")?.due, "2026-11-24");
  assert.equal(cards.get("mat-enteros")?.due, "2026-11-26");
});

function manyTopics(count: number, exercises = 10) {
  return Array.from({ length: count }, (_, index) => {
    const base = lesson(`hc-cap-${index}`);
    return { ...base, exercises: Array.from({ length: exercises }, (_, i) => ({ ...base.exercises[0], prompt: `cap-${index}-${i}` })) };
  });
}
function reviewAnswer(skill: string, item: string, day: string, at: number, correct = true, seconds = 20): Attempt {
  return { id: `r-${at}-${item}`, at, day, skill, item, correct, help: false, seconds, mode: "review", reviewId: `run-${day}`, selection: correct ? 1 : 0 };
}

test("a large backlog asks for at most fifteen review questions per day", () => {
  const topics = manyTopics(20);
  const attempts: Attempt[] = topics.map((topic, index) => ({
    id: `a-${index}`, at: index + 1, day: "2026-11-20", skill: topic.id, item: `${topic.id}:0`,
    correct: false, help: false, seconds: 20, mode: "practice",
  }));
  const today = "2026-11-25";
  const before = reviewBacklog(topics, { attempts, miniResults: [], flagged: [] }, today);
  assert.equal(before.totalPending, 14);
  assert.equal(before.waiting, 26);
  assert.deepEqual([...before.todayQuotas.values()], Array(7).fill(2));

  const first = reviewQuestions(topics, attempts, [], [], { today });
  assert.equal(first.length, 14);
  const partial = first.slice(0, 6).map((question, index) => reviewAnswer(question.skill, question.id, today, 100 + index));
  const afterSix = reviewBacklog(topics, { attempts: [...attempts, ...partial], miniResults: [], flagged: [] }, today);
  assert.equal(afterSix.totalPending, 8);
  assert.equal(afterSix.answeredToday, 6);
  assert.equal(reviewQuestions(topics, [...attempts, ...partial], [], [], { today }).length, 8);

  const all = first.map((question, index) => reviewAnswer(question.skill, question.id, today, 100 + index));
  const finished = reviewBacklog(topics, { attempts: [...attempts, ...all], miniResults: [], flagged: [] }, today);
  assert.equal(finished.totalPending, 0);
  assert.ok(finished.waiting > 0);
  // An extra round stays available and uses the waiting topics.
  assert.equal(reviewQuestions(topics, [...attempts, ...all], [], [], { today }).length, 14);
});

test("a correct variation clears the older mistake it replaced", () => {
  const [topic] = manyTopics(1);
  const missed: Attempt = { id: "m", at: 1, day: "2026-11-20", skill: topic.id, item: `${topic.id}:0`, correct: false, help: false, seconds: 20, mode: "practice" };
  const weak = (attempts: Attempt[], day: string) => weakItemsFromHistory([topic], attempts, [], [], day).map(item => item.id);
  assert.deepEqual(weak([missed], "2026-11-21"), [`${topic.id}:0`]);
  assert.deepEqual(weak([missed, reviewAnswer(topic.id, `${topic.id}:5`, "2026-11-21", 50)], "2026-11-22"), []);
  // One correct variation clears one mistake, not all of them.
  const second = { ...missed, id: "m2", at: 2, item: `${topic.id}:1` };
  assert.deepEqual(weak([missed, second, reviewAnswer(topic.id, `${topic.id}:5`, "2026-11-21", 50)], "2026-11-22"), [`${topic.id}:1`]);
  // A very slow or wrong variation does not clear it. A same-day variation does not either.
  assert.ok(weak([missed, reviewAnswer(topic.id, `${topic.id}:5`, "2026-11-21", 50, true, 200)], "2026-11-22").includes(`${topic.id}:0`));
  assert.ok(weak([missed, reviewAnswer(topic.id, `${topic.id}:5`, "2026-11-21", 50, false)], "2026-11-22").includes(`${topic.id}:0`));
  assert.deepEqual(weak([missed, reviewAnswer(topic.id, `${topic.id}:5`, "2026-11-20", 50)], "2026-11-22"), [`${topic.id}:0`]);
});

test("a slow mini-exam does not turn its correct answers into mistakes", () => {
  const topic = lessonById.get("hc-orden")!;
  const items = miniQuestions("hc-orden", 0);
  const answers = items.map((item, index) => index === 0 ? (item.answer + 1) % 4 : item.answer);
  const slow: MiniResult = { id: "slow", at: 1, day: "2026-11-20", skill: "hc-orden", form: 0, seconds: 900, answers, correct: 9 };
  assert.deepEqual(weakItemsFromHistory([topic], [], [slow], [], "2026-11-22").map(item => item.id), [items[0].id]);
});

test("a saved doubt rests for a week after a correct answer", () => {
  const [topic] = manyTopics(1);
  const id = `${topic.id}:3`;
  const weak = (attempts: Attempt[], day: string) => weakItemsFromHistory([topic], attempts, [], [id], day).map(item => item.id);
  assert.deepEqual(weak([], "2026-11-21"), [id]);
  const answered = [reviewAnswer(topic.id, id, "2026-11-21", 50)];
  assert.deepEqual(weak(answered, "2026-11-22"), []);
  assert.deepEqual(weak(answered, "2026-11-28"), [id]);
});

test("one wrong answer in a short review round does not reset the whole topic", () => {
  const miss: Attempt = { id: "m1", at: 1, day: "2026-11-20", skill: "hc-orden", item: "hc-orden:0", correct: false, help: false, seconds: 30, mode: "practice" };
  const round = (right: number, wrong: number) => [miss,
    ...Array.from({ length: right + wrong }, (_, i) => reviewAnswer("hc-orden", `hc-orden:${i + 1}`, "2026-11-21", 100 + i, i < right))];
  assert.equal(reviewCards(round(1, 2)).get("hc-orden")?.due, "2026-11-22");
  assert.ok(reviewCards(round(2, 1)).get("hc-orden")!.due > "2026-11-22");
});

test("a student who finishes the daily review catches up with the backlog", () => {
  const topics = manyTopics(20, 40);
  const attempts: Attempt[] = topics.flatMap((topic, index) => [0, 1, 2].map(item => ({
    id: `a-${index}-${item}`, at: index * 3 + item + 1, day: "2026-11-20", skill: topic.id, item: `${topic.id}:${item}`,
    correct: false, help: false, seconds: 20, mode: "practice" as const,
  })));
  let day = "2026-11-21";
  let clock = 1000;
  const waiting: number[] = [];
  for (let count = 0; count < 21; count++) {
    const questions = reviewQuestions(topics, attempts, [], [], { today: day });
    const backlog = reviewBacklog(topics, { attempts, miniResults: [], flagged: [] }, day);
    waiting.push(backlog.totalPending + backlog.waiting);
    assert.ok(backlog.totalPending <= 15);
    if (backlog.totalPending) for (const question of questions) attempts.push(reviewAnswer(question.skill, question.id, day, clock++));
    day = addDays(day, 1);
  }
  assert.ok(waiting.slice(-3).every(count => count <= 15), waiting.join(", "));
});
