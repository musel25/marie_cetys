import { createEmptyCard, fsrs, Rating, type Card, type Grade } from "ts-fsrs";
import { acceptsMiniQuestionCount, areas, expectedMiniFormCount, lessonById } from "./content";
import { allLessonQuestions, hashString, resolveQuestion, ruleOfQuestionId } from "./content/bank";
import { generateVariant, hasGenerator } from "./content/generators";
import { miniQuestions } from "./content/mini";
import type { Area, Attempt, ClassRecord, Difficulty, Lesson, MiniResult, Period, Question, Settings, StudyState } from "./types";

const dayMs = 86_400_000;
const storageKey = "marie-cetys:study:v1";
const engine = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: false, maximum_interval: 365 });
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Tijuana", year: "numeric", month: "2-digit", day: "2-digit",
});

export function studyDay(date = new Date()) {
  const parts = Object.fromEntries(calendar.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function noon(day: string) { return new Date(day + "T12:00:00.000Z"); }

export function addDays(day: string, count: number) {
  return new Date(noon(day).getTime() + count * dayMs).toISOString().slice(0, 10);
}

export function dayOfWeek(day: string) { return noon(day).getUTCDay(); }

export function periodStart(day: string, period: Period) {
  if (period === "day") return day;
  if (period === "month") return day.slice(0, 7) + "-01";
  return addDays(day, -((dayOfWeek(day) + 6) % 7));
}

export function dateLabel(day: string, kind: "short" | "long" = "short") {
  return new Intl.DateTimeFormat("es-MX", {
    weekday: kind, day: "numeric", month: kind, timeZone: "UTC",
  }).format(noon(day));
}

export function blankState(day = studyDay()): StudyState {
  return {
    version: 1,
    settings: { start: day, exam: "", weekdays: [1, 2, 3, 4, 5], minutes: 60, exceptions: [], minutesByDate: {} },
    pinned: "",
    attempts: [],
    classes: [],
    miniResults: [],
    flagged: [],
  };
}

function dateIsValid(value: unknown): value is string {
  return typeof value === "string" && /^20\d\d-\d\d-\d\d$/.test(value) &&
    Number.isFinite(noon(value).getTime()) && addDays(value, 0) === value;
}

function boundedInt(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

type RecordValue = Record<string, unknown>;
function object(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validString(value: unknown, length = 100): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= length;
}

function validSettings(settings: unknown): settings is Omit<Settings, "minutesByDate"> & Partial<Pick<Settings, "minutesByDate">> {
  return object(settings) && dateIsValid(settings.start) &&
    (settings.exam === "" || (dateIsValid(settings.exam) && settings.exam > settings.start)) &&
    Array.isArray(settings.weekdays) && settings.weekdays.length > 0 &&
    new Set(settings.weekdays).size === settings.weekdays.length &&
    settings.weekdays.every(day => boundedInt(day, 0, 6)) && boundedInt(settings.minutes, 15, 180) &&
    Array.isArray(settings.exceptions) && settings.exceptions.length <= 365 &&
    settings.exceptions.every(dateIsValid) &&
    (settings.minutesByDate === undefined || (object(settings.minutesByDate) &&
      Object.entries(settings.minutesByDate).every(([day, minutes]) => dateIsValid(day) && boundedInt(minutes, 15, 180))));
}

type StudyEvent = Pick<Attempt, "id" | "at" | "day" | "skill">;

function validEvent(value: unknown): value is RecordValue & StudyEvent {
  return object(value) && validString(value.id) && dateIsValid(value.day) && validString(value.skill) &&
    boundedInt(value.at, 0, Number.MAX_SAFE_INTEGER);
}

function validAttempt(value: unknown): value is Attempt {
  return validEvent(value) && validString(value.item) && typeof value.correct === "boolean" &&
    typeof value.help === "boolean" && boundedInt(value.seconds, 0, 10_800) &&
    ["practice", "review", "live", "exam"].some(mode => mode === value.mode) &&
    (value.selection === undefined || boundedInt(value.selection, -1, 3)) &&
    (value.reviewId === undefined || (value.mode === "review" && validString(value.reviewId)));
}

function validClass(value: unknown): value is ClassRecord {
  if (!validEvent(value) || typeof value.complete !== "boolean") return false;
  if (value.intervals === undefined) return boundedInt(value.minutes, 1, 180);
  if (!Array.isArray(value.intervals) || value.intervals.length === 0) return false;

  let previousEnd = 0;
  let measuredMs = 0;
  for (const interval of value.intervals) {
    if (!object(interval) || !boundedInt(interval.start, previousEnd, value.at) ||
        !boundedInt(interval.end, interval.start + 1, value.at)) return false;
    measuredMs += interval.end - interval.start;
    previousEnd = interval.end;
  }
  return boundedInt(value.minutes, 1, Math.max(180, Math.round(measuredMs / 60_000)));
}

function validMiniResult(value: unknown): value is MiniResult {
  if (!validEvent(value)) return false;
  const lesson = lessonById.get(value.skill);
  return !!lesson && boundedInt(value.form, 0, expectedMiniFormCount(lesson) - 1) &&
    boundedInt(value.seconds, 1, Number.MAX_SAFE_INTEGER) &&
    Array.isArray(value.answers) && acceptsMiniQuestionCount(lesson, value.form, value.answers.length) &&
    boundedInt(value.correct, 0, value.answers.length) &&
    value.answers.every(answer => boundedInt(answer, 0, 3));
}

export function parseBackup(text: string): StudyState {
  if (text.length > 12_000_000) throw Error("El archivo es demasiado grande.");
  const value: unknown = JSON.parse(text);
  const miniResults = object(value) && value.miniResults !== undefined ? value.miniResults : [];
  if (!object(value) || value.version !== 1 || !validSettings(value.settings) ||
      (value.pinned !== "" && !validString(value.pinned)) ||
      !Array.isArray(value.attempts) || !value.attempts.every(validAttempt) ||
      !Array.isArray(value.classes) || !value.classes.every(validClass) ||
      !Array.isArray(miniResults) || !miniResults.every(validMiniResult) ||
      !Array.isArray(value.flagged) || !value.flagged.every(item => validString(item))) {
    throw Error("El archivo no tiene el formato de respaldo esperado.");
  }
  const ids = [...value.attempts, ...value.classes, ...miniResults].map(event => event.id);
  if (new Set(ids).size !== ids.length) throw Error("El archivo contiene registros duplicados.");
  return {
    version: 1, settings: { ...value.settings, minutesByDate: value.settings.minutesByDate ?? {} },
    pinned: value.pinned, attempts: value.attempts,
    classes: value.classes, miniResults, flagged: value.flagged,
  };
}

export function loadState(): { state: StudyState; recovered: boolean; found: boolean } {
  try {
    const existing = localStorage.getItem(storageKey);
    return { state: existing ? parseBackup(existing) : blankState(), recovered: false, found: Boolean(existing) };
  } catch {
    return { state: blankState(), recovered: true, found: false };
  }
}

export function saveState(state: StudyState) {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

export function studyMinutes(day: string, settings: Settings) {
  if (settings.exceptions.includes(day)) return 0;
  return settings.minutesByDate[day] ?? (settings.weekdays.includes(dayOfWeek(day)) ? settings.minutes : 0);
}

export function classPlan(lessons: Lesson[], state: StudyState, today = studyDay()) {
  const settings = state.settings;
  const start = today > settings.start ? today : settings.start;
  const completed = new Set(state.classes.filter(record => record.complete).map(record => record.skill));
  const remaining = lessons.filter(lesson => !completed.has(lesson.id)).map(lesson => {
    const done = classMinutes(state.classes.filter(record => record.skill === lesson.id), state.classes);
    return { id: lesson.id, left: Math.max(10, 60 - done) };
  });
  const required = remaining.reduce((sum, lesson) => sum + lesson.left, 0);
  const dates: { day: string; minutes: number; adjusted: boolean }[] = [];
  const stop = settings.exam || addDays(start, 1000);
  for (let day = start; day < stop; day = addDays(day, 1)) {
    const minutes = studyMinutes(day, settings);
    if (minutes) dates.push({ day, minutes, adjusted: settings.minutesByDate[day] !== undefined });
  }
  const loggedToday = dates[0]?.day === today
    ? classMinutes(state.classes.filter(record => record.day === today), state.classes)
    : 0;
  const regularDays = dates.filter(date => !date.adjusted).length;
  const regularLogged = dates[0]?.adjusted ? 0 : loggedToday;
  const adjustedAvailable = dates.reduce((total, date) =>
    total + (date.adjusted ? Math.max(0, date.minutes - (date.day === today ? loggedToday : 0)) : 0), 0);
  const available = settings.exam
    ? regularDays * settings.minutes - Math.min(settings.minutes, regularLogged) + adjustedAvailable
    : required;
  const requiredOnRegularDays = Math.max(0, required - adjustedAvailable);
  const usingToday = regularDays ? Math.ceil((requiredOnRegularDays + regularLogged) / regularDays) : 0;
  const skippingToday = regularLogged && regularDays > 1 ? Math.ceil(requiredOnRegularDays / (regularDays - 1)) : usingToday;
  const requiredPerDay = requiredOnRegularDays ? Math.min(usingToday, skippingToday) : 0;
  const plannedPerDay = Math.max(settings.minutes, requiredPerDay);
  let lessonIndex = 0;
  const slots: { day: string; lessons: string[]; minutes: number }[] = [];
  for (const { day, minutes: dailyMinutes, adjusted } of dates) {
    if (lessonIndex >= remaining.length) break;
    const capacity = (adjusted ? dailyMinutes : plannedPerDay) - (day === today ? loggedToday : 0);
    if (capacity <= 0) continue;
    const ids: string[] = [];
    let minutes = 0;
    while (lessonIndex < remaining.length && minutes < capacity) {
      const lesson = remaining[lessonIndex];
      const used = Math.min(lesson.left, capacity - minutes);
      ids.push(lesson.id);
      minutes += used;
      lesson.left -= used;
      if (!lesson.left) lessonIndex++;
    }
    slots.push({ day, lessons: ids, minutes });
  }
  return { slots, dates: dates.length, available, required, requiredPerDay, shortfall: Math.max(0, required - available) };
}

export function questions(lesson: Lesson): Question[] {
  return lesson.exercises.map((exercise, index) => ({
    ...exercise, id: lesson.id + ":" + index, skill: lesson.id,
  }));
}

export type PaceGrade = "on_pace" | "slow" | "very_slow" | "unknown";

export function targetSecondsForArea(area: Area): number {
  const info = areas[area];
  return Math.round((info.time * 60) / info.count);
}

export function targetSecondsForSkill(skill: string): number {
  const area = lessonById.get(skill)?.area;
  return area ? targetSecondsForArea(area) : 50;
}

export function paceStatus(seconds: number, targetSeconds: number): PaceGrade {
  if (!Number.isFinite(seconds) || seconds <= 0 || targetSeconds <= 0) return "unknown";
  if (seconds <= targetSeconds) return "on_pace";
  if (seconds <= Math.round(targetSeconds * 1.5)) return "slow";
  return "very_slow";
}

export function answerRating(correct: boolean, help: boolean, seconds: number, targetSeconds: number): Grade {
  if (!correct) return Rating.Again;
  const pace = paceStatus(seconds, targetSeconds);
  // Careful, correct work is never graded as a failure. It only comes back sooner.
  if (help || pace === "slow" || pace === "very_slow") return Rating.Hard;
  return Rating.Good;
}

const difficultyRank = { base: 0, exam: 1, challenge: 2 };

export function nextQuestion(lesson: Lesson, attempts: Attempt[], excluded = new Set<string>(), preferred: Difficulty = "challenge") {
  const lastUsed = new Map<string, number>();
  for (const attempt of attempts) lastUsed.set(attempt.item, Math.max(attempt.at, lastUsed.get(attempt.item) ?? 0));
  return questions(lesson).filter(question => !excluded.has(question.id)).sort((a, b) => {
    const recency = (lastUsed.get(a.id) ?? -1) - (lastUsed.get(b.id) ?? -1);
    const rank = difficultyRank[preferred];
    return recency || Math.abs(difficultyRank[a.difficulty] - rank) - Math.abs(difficultyRank[b.difficulty] - rank);
  })[0];
}

/** Review questions per day. A round never goes over it, and retries count. */
export const reviewLimit = 15;
/** A topic needs two answers on the same day to get a new date. */
const questionsPerTopic = 2;
const doubtRestDays = 7;
const recentWindow = 12;

export interface TopicWeakness {
  skill: string;
  recentAnswers: number;
  recentErrors: number;
  recentErrorRate: number;
  avgSeconds: number;
  targetSeconds: number;
  paceRatio: number;
  slow: boolean;
  priority: number;
  lastReview: number;
}

export interface WeakItem {
  id: string;
  skill: string;
  reason: "missed" | "slow" | "flagged";
  dueDay: string;
  lastAt: number;
  difficulty: Difficulty;
}

export interface ReviewBacklog {
  /** Questions still asked today. Never more than what is left of the daily limit. */
  totalPending: number;
  /** Questions that wait for another day because today is full. */
  waiting: number;
  answeredToday: number;
  overdueTopics: Lesson[];
  dueTopics: Lesson[];
  topicQuotas: Map<string, number>;
  todayQuotas: Map<string, number>;
  weakItems: WeakItem[];
}

export interface ReviewSelectionOptions {
  today?: string;
  flagged?: string[];
  seed?: number;
  limit?: number;
}

type RecentOutcome = { at: number; correct: boolean; seconds: number };

export function topicWeaknesses(topics: Lesson[], attempts: Attempt[], miniResults: MiniResult[] = []) {
  const buckets = new Map(topics.map(topic => [topic.id, {
    outcomes: [] as RecentOutcome[],
    lastReview: -1,
    targetSeconds: targetSecondsForSkill(topic.id),
  }]));
  for (const attempt of attempts) {
    const bucket = buckets.get(attempt.skill);
    if (!bucket || attempt.selection === -1) continue;
    if (attempt.mode === "review") bucket.lastReview = Math.max(bucket.lastReview, attempt.at);
    const seconds = attempt.mode !== "exam" && attempt.seconds > 0 ? attempt.seconds : 0;
    bucket.outcomes.push({ at: attempt.at, correct: attempt.correct && !attempt.help, seconds });
  }
  for (const result of miniResults) {
    const bucket = buckets.get(result.skill);
    if (!bucket || !result.answers.length) continue;
    const perQuestion = Math.min(300, result.seconds / result.answers.length);
    const wrongCount = result.answers.length - result.correct;
    for (let index = 0; index < result.answers.length; index++) {
      bucket.outcomes.push({ at: result.at + index * 0.001, correct: index >= wrongCount, seconds: perQuestion });
    }
  }
  const map = new Map<string, TopicWeakness>();
  for (const [skill, bucket] of buckets) {
    bucket.outcomes.sort((a, b) => a.at - b.at);
    const recent = bucket.outcomes.slice(-recentWindow);
    const recentAnswers = recent.length;
    const recentErrors = recent.filter(item => !item.correct).length;
    const recentErrorRate = recentAnswers ? recentErrors / recentAnswers : 0;
    const timed = recent.filter(item => item.seconds > 0);
    const avgSeconds = timed.length ? timed.reduce((sum, item) => sum + item.seconds, 0) / timed.length : 0;
    const paceRatio = avgSeconds > 0 ? avgSeconds / bucket.targetSeconds : 0;
    const pacePenalty = paceRatio > 1 ? Math.min(1.5, paceRatio - 1) : 0;
    const slow = paceRatio > 1;
    map.set(skill, {
      skill,
      recentAnswers,
      recentErrors,
      recentErrorRate,
      avgSeconds,
      targetSeconds: bucket.targetSeconds,
      paceRatio,
      slow,
      priority: recentErrorRate * 1.4 + pacePenalty,
      lastReview: bucket.lastReview,
    });
  }
  return map;
}

function difficultyOfItem(lesson: Lesson, itemId: string): Difficulty {
  const found = allLessonQuestions(lesson).find(item => item.id === itemId);
  if (found) return found.difficulty;
  const fallback = questions(lesson).find(item => item.id === itemId);
  return fallback?.difficulty ?? "base";
}

function preferredDifficulty(lesson: Lesson, attempts: Attempt[]): Difficulty {
  const relevant = attempts.filter(item => item.skill === lesson.id && item.selection !== -1);
  const last = relevant.at(-1);
  if (!last) return "base";
  const current = difficultyOfItem(lesson, last.item);
  const target = targetSecondsForSkill(lesson.id);
  const pace = paceStatus(last.seconds, target);
  if (!last.correct || last.help || pace === "very_slow" || pace === "slow") return current;
  if (current === "base") return "exam";
  return "challenge";
}

export function weakItemsFromHistory(
  studied: Lesson[],
  attempts: Attempt[],
  miniResults: MiniResult[] = [],
  flagged: string[] = [],
  today = studyDay(),
): WeakItem[] {
  const studiedById = new Map(studied.map(topic => [topic.id, topic]));
  const status = new Map<string, {
    id: string; skill: string; lastAt: number; lastDay: string;
    needsWork: boolean; reason: "missed" | "slow"; difficulty: Difficulty; answeredWell: boolean;
  }>();

  type ItemEvent = {
    id: string; skill: string; at: number; day: string;
    correct: boolean; help: boolean; seconds: number; difficulty: Difficulty; review: boolean;
  };
  const events: ItemEvent[] = [];

  for (const attempt of attempts) {
    if (attempt.selection === -1) continue;
    const lesson = studiedById.get(attempt.skill);
    if (!lesson) continue;
    events.push({
      id: attempt.item,
      skill: attempt.skill,
      at: attempt.at,
      day: attempt.day,
      correct: attempt.correct,
      help: attempt.help,
      seconds: attempt.mode !== "exam" ? attempt.seconds : 0,
      difficulty: difficultyOfItem(lesson, attempt.item),
      review: attempt.mode === "review",
    });
  }

  for (const result of miniResults) {
    const lesson = studiedById.get(result.skill);
    if (!lesson || !result.answers.length) continue;
    const items = miniQuestions(result.skill, result.form, result.answers.length);
    items.forEach((question, index) => {
      const answer = result.answers[index];
      if (answer === undefined) return;
      events.push({
        id: question.id,
        skill: result.skill,
        at: result.at + index,
        day: result.day,
        correct: answer === question.answer,
        help: false,
        // Only the total time is known, so it says nothing about a single question.
        seconds: 0,
        difficulty: question.difficulty,
        review: false,
      });
    });
  }

  events.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  for (const event of events) {
    const target = targetSecondsForSkill(event.skill);
    const pace = paceStatus(event.seconds, target);
    const missed = !event.correct;
    const slow = event.help || pace === "slow" || pace === "very_slow";
    if (event.review && !missed && !event.help && pace !== "very_slow" && !status.get(event.id)?.needsWork) {
      // The review shows a variation in place of the missed question, so a good answer settles one old mistake.
      const rule = ruleOfQuestionId(event.id);
      const settled = [...status.values()]
        .filter(entry => entry.needsWork && entry.skill === event.skill && entry.lastDay < event.day)
        .sort((a, b) =>
          Number(ruleOfQuestionId(b.id) === rule) * Number(!!rule) - Number(ruleOfQuestionId(a.id) === rule) * Number(!!rule) ||
          Number(b.reason === "missed") - Number(a.reason === "missed") || a.lastAt - b.lastAt)[0];
      if (settled) status.set(settled.id, { ...settled, needsWork: false });
    }
    status.set(event.id, {
      id: event.id,
      skill: event.skill,
      lastAt: event.at,
      lastDay: event.day,
      needsWork: missed || slow,
      reason: missed ? "missed" : "slow",
      difficulty: event.difficulty,
      answeredWell: !missed && !event.help,
    });
  }

  const weak: WeakItem[] = [];
  const seen = new Set<string>();
  for (const flaggedId of flagged) {
    const skill = flaggedId.split(":")[0];
    const lesson = studiedById.get(skill);
    if (!lesson) continue;
    seen.add(flaggedId);
    const last = status.get(flaggedId);
    if (last?.answeredWell && addDays(last.lastDay, doubtRestDays) > today) continue;
    weak.push({
      id: flaggedId,
      skill,
      reason: "flagged",
      dueDay: today,
      lastAt: 0,
      difficulty: difficultyOfItem(lesson, flaggedId),
    });
  }
  for (const entry of status.values()) {
    if (!entry.needsWork || seen.has(entry.id)) continue;
    const dueDay = addDays(entry.lastDay, 1);
    if (dueDay > today) continue;
    weak.push({
      id: entry.id,
      skill: entry.skill,
      reason: entry.reason,
      dueDay,
      lastAt: entry.lastAt,
      difficulty: entry.difficulty,
    });
  }
  return weak.sort((a, b) =>
    (a.reason === "flagged" ? 0 : a.reason === "missed" ? 1 : 2) -
    (b.reason === "flagged" ? 0 : b.reason === "missed" ? 1 : 2) ||
    a.dueDay.localeCompare(b.dueDay) ||
    a.lastAt - b.lastAt,
  );
}

export function reviewBacklog(
  studied: Lesson[],
  state: Pick<StudyState, "attempts" | "miniResults" | "flagged">,
  today = studyDay(),
  explicitDue?: Lesson[],
): ReviewBacklog {
  const cards = reviewCards(state.attempts, state.miniResults);
  const weaknesses = topicWeaknesses(studied, state.attempts, state.miniResults);
  const weakItems = weakItemsFromHistory(studied, state.attempts, state.miniResults, state.flagged, today);
  const answeredToday = new Map<string, number>();
  for (const attempt of state.attempts) {
    if (attempt.mode === "review" && attempt.day === today && attempt.selection !== -1) {
      answeredToday.set(attempt.skill, (answeredToday.get(attempt.skill) ?? 0) + 1);
    }
  }

  const dueSet = new Set<string>();
  const dueTopics: Lesson[] = [];
  if (explicitDue) {
    for (const topic of explicitDue) {
      if (!dueSet.has(topic.id)) {
        dueSet.add(topic.id);
        dueTopics.push(topic);
      }
    }
  } else {
    for (const topic of studied) {
      const due = cards.get(topic.id)?.due;
      if (due && due <= today) {
        dueSet.add(topic.id);
        dueTopics.push(topic);
      }
    }
  }
  // Alternate the weakest topics with the ones that have waited longest, so both move every day.
  const priority = (topic: Lesson) => weaknesses.get(topic.id)?.priority ?? 0;
  const dueDay = (topic: Lesson) => cards.get(topic.id)?.due ?? today;
  const oldest = [...dueTopics].sort((a, b) => dueDay(a).localeCompare(dueDay(b)) || priority(b) - priority(a));
  const weakest = [...dueTopics].sort((a, b) => priority(b) - priority(a) || dueDay(a).localeCompare(dueDay(b)));
  const started = dueTopics.filter(topic => answeredToday.has(topic.id));
  const ordered = new Set([...started, ...oldest.flatMap((topic, index) => [weakest[index], topic])]);
  dueTopics.splice(0, dueTopics.length, ...ordered);

  const overdueTopics = dueTopics.filter(topic => {
    const due = cards.get(topic.id)?.due;
    return Boolean(due && due < today);
  });

  const topicQuotas = new Map<string, number>();
  for (const topic of dueTopics) {
    const done = answeredToday.get(topic.id) ?? 0;
    const remaining = questionsPerTopic - done;
    if (remaining > 0) {
      topicQuotas.set(topic.id, remaining);
    }
  }

  const extraWeakBySkill = new Map<string, number>();
  for (const item of weakItems) {
    const count = extraWeakBySkill.get(item.skill) ?? 0;
    if (!topicQuotas.has(item.skill) && count < 2) extraWeakBySkill.set(item.skill, count + 1);
  }
  for (const [skill, count] of extraWeakBySkill) {
    const remaining = count - (answeredToday.get(skill) ?? 0);
    if (remaining > 0) topicQuotas.set(skill, remaining);
  }

  const answered = [...answeredToday.values()].reduce((sum, count) => sum + count, 0);
  const left = reviewLimit - answered;
  // A single leftover place cannot settle a topic, so the day is done.
  const todayQuotas = packRound(topicQuotas, left < questionsPerTopic ? 0 : left);
  const sum = (quotas: Map<string, number>) => [...quotas.values()].reduce((total, count) => total + count, 0);
  const totalPending = sum(todayQuotas);
  return {
    totalPending,
    waiting: sum(topicQuotas) - totalPending,
    answeredToday: answered,
    overdueTopics,
    dueTopics,
    topicQuotas,
    todayQuotas,
    weakItems,
  };
}

/** Takes complete topics in order until the round is full. */
function packRound(quotas: Map<string, number>, limit: number) {
  const round = new Map<string, number>();
  let room = limit;
  for (const [skill, quota] of quotas) {
    // One answer does not settle a topic. Leave that place free for a retry or a single old mistake.
    if (room <= 0 || (room === 1 && quota > 1 && round.size > 0)) continue;
    const take = Math.min(quota, room);
    round.set(skill, take);
    room -= take;
  }
  return round;
}

function pickTopicQuestion(
  topic: Lesson,
  attempts: Attempt[],
  excludedIds: Set<string>,
  excludedPrompts: Set<string>,
  weakQueue: WeakItem[],
  slotIndex: number,
  seed: number,
): Question | undefined {
  const pool = allLessonQuestions(topic);
  const poolById = new Map(pool.map(item => [item.id, item]));
  const lastUsed = new Map<string, number>();
  for (const attempt of attempts) {
    if (attempt.skill === topic.id) {
      lastUsed.set(attempt.item, Math.max(attempt.at, lastUsed.get(attempt.item) ?? 0));
    }
  }

  const pickUnseenFromPool = (preferred: Difficulty, preferredRule?: string) => {
    const rank = difficultyRank[preferred];
    return pool
      .filter(question => !excludedIds.has(question.id) && !lastUsed.has(question.id))
      .sort((a, b) => {
        const ruleMatchA = preferredRule && ruleOfQuestionId(a.id) === preferredRule ? 0 : 1;
        const ruleMatchB = preferredRule && ruleOfQuestionId(b.id) === preferredRule ? 0 : 1;
        return (ruleMatchA - ruleMatchB) ||
          Math.abs(difficultyRank[a.difficulty] - rank) - Math.abs(difficultyRank[b.difficulty] - rank);
      })[0];
  };

  const pickAnyFromPool = (preferred: Difficulty) => {
    const rank = difficultyRank[preferred];
    return pool
      .filter(question => !excludedIds.has(question.id))
      .sort((a, b) => {
        const recency = (lastUsed.get(a.id) ?? -1) - (lastUsed.get(b.id) ?? -1);
        return recency || Math.abs(difficultyRank[a.difficulty] - rank) - Math.abs(difficultyRank[b.difficulty] - rank);
      })[0];
  };

  const nextWeakIndex = weakQueue.findIndex(item => item.skill === topic.id);
  if (nextWeakIndex >= 0) {
    const [weak] = weakQueue.splice(nextWeakIndex, 1);
    if (weak.reason === "flagged") {
      const exact = poolById.get(weak.id) ?? resolveQuestion(weak.id);
      if (exact && !excludedIds.has(exact.id)) return exact;
    }
    if (hasGenerator(topic.id)) {
      const generated = generateVariant(
        topic.id, weak.difficulty,
        seed + hashString(`${topic.id}:${weak.id}:${slotIndex}`),
        excludedIds, excludedPrompts,
      );
      if (generated) return generated;
    }
    const sibling = pickUnseenFromPool(weak.difficulty, ruleOfQuestionId(weak.id));
    if (sibling) return sibling;
    const exact = poolById.get(weak.id);
    if (exact && !excludedIds.has(exact.id)) return exact;
  }

  const preferred = preferredDifficulty(topic, attempts);
  // Mix fresh generated variations on repeated slots or once the static bank has been seen.
  if (hasGenerator(topic.id) && slotIndex > 0) {
    const generated = generateVariant(
      topic.id, preferred,
      seed + hashString(`${topic.id}:slot:${slotIndex}`),
      excludedIds, excludedPrompts,
    );
    if (generated) return generated;
  }

  const unseen = pickUnseenFromPool(preferred);
  if (unseen) return unseen;

  if (hasGenerator(topic.id)) {
    const generated = generateVariant(
      topic.id, preferred,
      seed + hashString(`${topic.id}:extra:${slotIndex}`),
      excludedIds, excludedPrompts,
    );
    if (generated) return generated;
  }

  return pickAnyFromPool(preferred);
}

export function reviewQuestions(
  studied: Lesson[],
  attempts: Attempt[],
  due: Lesson[] = [],
  miniResults: MiniResult[] = [],
  options: ReviewSelectionOptions = {},
): Question[] {
  if (!studied.length) return [];
  const today = options.today ?? studyDay();
  const flagged = options.flagged ?? [];
  const seed = options.seed ?? (attempts.length * 97 + miniResults.length * 31 + hashString(today));
  const weaknesses = topicWeaknesses(studied, attempts, miniResults);
  const byRecency = (a: Lesson, b: Lesson) => (weaknesses.get(a.id)?.lastReview ?? -1) - (weaknesses.get(b.id)?.lastReview ?? -1);
  const weakQueue = weakItemsFromHistory(studied, attempts, miniResults, flagged, today);
  const backlog = reviewBacklog(studied, { attempts, miniResults, flagged }, today, due.length ? due : undefined);
  const limit = options.limit ?? (backlog.totalPending || reviewLimit);

  const batch: Question[] = [];
  const selectedIds = new Set<string>();
  const selectedPrompts = new Set<string>();
  const topicSlotCount = new Map<string, number>();

  const takeForTopic = (topic: Lesson) => {
    const slotIndex = topicSlotCount.get(topic.id) ?? 0;
    const question = pickTopicQuestion(topic, attempts, selectedIds, selectedPrompts, weakQueue, slotIndex, seed);
    if (!question) return false;
    batch.push(question);
    selectedIds.add(question.id);
    selectedPrompts.add(question.prompt);
    topicSlotCount.set(topic.id, slotIndex + 1);
    return true;
  };

  // Backlog mode: pack complete topic quotas into this round, interleaved across those topics.
  if (backlog.topicQuotas.size > 0) {
    const studiedById = new Map(studied.map(topic => [topic.id, topic]));
    const activePlan = [...packRound(backlog.topicQuotas, limit)].flatMap(([id, left]) => {
      const topic = studiedById.get(id);
      return topic ? [{ topic, left }] : [];
    });

    while (batch.length < limit) {
      let added = false;
      for (const entry of activePlan) {
        if (entry.left <= 0 || batch.length >= limit) continue;
        if (takeForTopic(entry.topic)) {
          entry.left--;
          added = true;
        } else {
          entry.left = 0;
        }
      }
      if (!added) break;
    }
    return batch;
  }

  // Extra optional practice when caught up: prioritize weakest/slowest studied topics with extra weight.
  const ordered = [...studied].sort((a, b) =>
    (weaknesses.get(b.id)?.priority ?? 0) - (weaknesses.get(a.id)?.priority ?? 0) || byRecency(a, b));
  while (batch.length < limit) {
    const previousSize = batch.length;
    for (const topic of ordered) {
      if (batch.length >= limit) break;
      const weight = (weaknesses.get(topic.id)?.priority ?? 0) > 0 ? 2 : 1;
      for (let rep = 0; rep < weight && batch.length < limit; rep++) {
        takeForTopic(topic);
      }
    }
    if (batch.length === previousSize) break;
  }
  return batch;
}

export function retryQuestionFor(
  question: Question,
  excludedIds: Set<string>,
  excludedPrompts: Set<string>,
  seed: number,
): Question {
  if (hasGenerator(question.skill)) {
    const generated = generateVariant(
      question.skill, question.difficulty,
      seed + hashString(question.id),
      excludedIds, excludedPrompts,
    );
    if (generated) return generated;
  }
  const lesson = lessonById.get(question.skill);
  if (lesson) {
    const rank = difficultyRank[question.difficulty];
    const targetRule = ruleOfQuestionId(question.id);
    const sibling = allLessonQuestions(lesson)
      .filter(item => !excludedIds.has(item.id) && !excludedPrompts.has(item.prompt))
      .sort((a, b) => {
        const ruleA = targetRule && ruleOfQuestionId(a.id) === targetRule ? 0 : 1;
        const ruleB = targetRule && ruleOfQuestionId(b.id) === targetRule ? 0 : 1;
        return (ruleA - ruleB) ||
          Math.abs(difficultyRank[a.difficulty] - rank) - Math.abs(difficultyRank[b.difficulty] - rank);
      })[0];
    if (sibling) return sibling;
  }
  return question;
}

function compareEventTime(a: StudyEvent, b: StudyEvent) {
  return a.at - b.at || a.id.localeCompare(b.id);
}

export function miniHistory(results: MiniResult[], skill: string) {
  return results.filter(result => result.skill === skill).sort((a, b) => compareEventTime(b, a));
}

export function nextMiniForm(results: MiniResult[], skill: string, forms: number[]) {
  const latest = miniHistory(results, skill)[0];
  if (!latest) return forms[0];
  // A form that has a revision now is not in the list. Its number is its place in the order.
  const place = forms.indexOf(latest.form);
  return forms[((place < 0 ? latest.form : place) + 1) % forms.length];
}

interface ReviewEvent {
  event: StudyEvent;
  priority: number;
  rating: Grade;
  count: number;
  isReview: boolean;
}

function scoreRating(correct: number, total: number, avgSeconds = 0, targetSeconds = 0): Grade {
  // In a short round, one miss is a large percentage. The missed question returns on its own.
  const passing = total < 5 ? 0.6 : 0.8;
  if (correct / total < passing) return Rating.Again;
  const pace = paceStatus(avgSeconds, targetSeconds);
  return correct < total || pace === "slow" || pace === "very_slow" ? Rating.Hard : Rating.Good;
}

export function reviewCards(attempts: Attempt[], miniResults: MiniResult[] = []) {
  const cards = new Map<string, { due: string; card: Card }>();
  const eventRatings: ReviewEvent[] = miniResults.map(result => {
    const avgSeconds = result.answers.length ? result.seconds / result.answers.length : 0;
    return {
      event: result,
      priority: 0,
      rating: scoreRating(result.correct, result.answers.length, avgSeconds, targetSecondsForSkill(result.skill)),
      count: result.answers.length,
      isReview: false,
    };
  });
  const dailyReviews = new Map<string, {
    event: Attempt; correct: number; total: number; timedSeconds: number; timedCount: number;
  }>();
  for (const attempt of attempts) {
    if (attempt.selection === -1) continue;
    if (attempt.reviewId) {
      const key = JSON.stringify([attempt.skill, attempt.day]);
      const round = dailyReviews.get(key) ?? {
        event: attempt, correct: 0, total: 0, timedSeconds: 0, timedCount: 0,
      };
      if (compareEventTime(attempt, round.event) < 0) round.event = attempt;
      round.correct += Number(attempt.correct);
      round.total++;
      if (attempt.seconds > 0) {
        round.timedSeconds += attempt.seconds;
        round.timedCount++;
      }
      dailyReviews.set(key, round);
    } else {
      const timed = attempt.mode !== "exam" ? attempt.seconds : 0;
      eventRatings.push({
        event: attempt,
        priority: 1,
        rating: answerRating(attempt.correct, attempt.help, timed, targetSecondsForSkill(attempt.skill)),
        count: 1,
        isReview: false,
      });
    }
  }
  for (const { event, correct, total, timedSeconds, timedCount } of dailyReviews.values()) {
    const avgSeconds = timedCount ? timedSeconds / timedCount : 0;
    eventRatings.push({
      event,
      priority: 0,
      rating: scoreRating(correct, total, avgSeconds, targetSecondsForSkill(event.skill)),
      count: total,
      isReview: true,
    });
  }
  eventRatings.sort((a, b) => a.event.day.localeCompare(b.event.day) || a.priority - b.priority || compareEventTime(a.event, b.event));
  for (const { event, rating, count, isReview } of eventRatings) {
    const previous = cards.get(event.skill);
    // The day's first graded round or mini-test takes priority over individual practice.
    if (previous?.card.last_review?.toISOString().slice(0, 10) === event.day) continue;
    // A single review question does not clear or defer an already-due topic.
    if (isReview && previous && previous.due <= event.day && count < 2) continue;
    const date = noon(event.day);
    const card = engine.next(previous?.card ?? createEmptyCard(date), date, rating).card;
    let days = rating === Rating.Again ? 1 : Math.max(rating === Rating.Hard ? 1 : 2, card.scheduled_days);
    if (previous && event.day > previous.due && rating !== Rating.Again) {
      days = Math.min(days, Math.max(3, Math.ceil((previous.card.scheduled_days || 1) * 1.5)));
    }
    const due = addDays(event.day, days);
    card.due = noon(due);
    card.scheduled_days = days;
    cards.set(event.skill, { due, card });
  }
  return cards;
}

export function paceSummary(state: StudyState, first: string, last: string) {
  const attempts = state.attempts.filter(event =>
    event.day >= first && event.day <= last && event.selection !== -1 && event.mode !== "exam" && event.seconds > 0);
  const minis = state.miniResults.filter(event => event.day >= first && event.day <= last && event.answers.length > 0);
  let timedQuestions = 0;
  let onPaceCorrect = 0;
  const bySkill = new Map<string, { seconds: number; count: number; target: number }>();

  for (const attempt of attempts) {
    const target = targetSecondsForSkill(attempt.skill);
    timedQuestions++;
    if (attempt.correct && !attempt.help && attempt.seconds <= target) onPaceCorrect++;
    const entry = bySkill.get(attempt.skill) ?? { seconds: 0, count: 0, target };
    entry.seconds += Math.min(attempt.seconds, 300);
    entry.count++;
    bySkill.set(attempt.skill, entry);
  }

  for (const mini of minis) {
    const target = targetSecondsForSkill(mini.skill);
    const avg = mini.seconds / mini.answers.length;
    timedQuestions += mini.answers.length;
    if (avg <= target) onPaceCorrect += mini.correct;
    const entry = bySkill.get(mini.skill) ?? { seconds: 0, count: 0, target };
    entry.seconds += Math.min(mini.seconds, 300 * mini.answers.length);
    entry.count += mini.answers.length;
    bySkill.set(mini.skill, entry);
  }

  const slowTopics = [...bySkill.entries()]
    .map(([skill, entry]) => ({
      skill,
      avgSeconds: Math.round(entry.seconds / entry.count),
      targetSeconds: entry.target,
      count: entry.count,
      ratio: entry.seconds / entry.count / entry.target,
    }))
    .filter(item => item.avgSeconds > item.targetSeconds)
    .sort((a, b) => b.ratio - a.ratio);

  return { timedQuestions, onPaceCorrect, slowTopics };
}

function secondsOutsideClasses(event: Pick<MiniResult, "at" | "day" | "skill" | "seconds">, classes: ClassRecord[], includeManual = false) {
  if (!event.seconds) return 0;
  const intervals = classes.flatMap(record => {
    if (record.intervals) return record.intervals;
    return includeManual && record.skill === event.skill && record.day === event.day
      ? [{ start: record.at - record.minutes * 60_000, end: record.at }] : [];
  })
    .sort((a, b) => a.start - b.start);
  let coveredUntil = event.at - event.seconds * 1000;
  let coveredMs = 0;
  for (const interval of intervals) {
    const start = Math.max(interval.start, coveredUntil);
    const end = Math.min(interval.end, event.at);
    if (end <= start) continue;
    coveredMs += end - start;
    coveredUntil = end;
  }
  return event.seconds - coveredMs / 1000;
}

/**
 * Minutes of class. A lesson closed from its mini-exam (id "mini:…") only adds the time that no other class covers,
 * because a timed class can already include that mini-exam.
 */
export function classMinutes(records: ClassRecord[], all: ClassRecord[] = records): number {
  const timed = all.filter(record => !record.id.startsWith("mini:"));
  return records.reduce((sum, record) => {
    if (!record.id.startsWith("mini:") || !record.intervals) return sum + record.minutes;
    const seconds = record.intervals.reduce((total, interval) => total + interval.end - interval.start, 0) / 1000;
    const outside = secondsOutsideClasses({ ...record, seconds }, timed, true);
    return sum + (outside === seconds ? record.minutes : Math.round(outside / 60));
  }, 0);
}

export function summary(state: StudyState, first: string, last: string) {
  const items = state.attempts.filter(event => event.day >= first && event.day <= last);
  const attempts = items.filter(event => event.selection !== -1);
  const classes = state.classes.filter(event => event.day >= first && event.day <= last);
  const miniResults = state.miniResults.filter(event => event.day >= first && event.day <= last);
  const questionSeconds = items.reduce((sum, event) =>
    sum + (event.mode === "exam" ? secondsOutsideClasses(event, state.classes) : event.seconds), 0);
  const miniSeconds = miniResults.reduce((sum, result) => sum + secondsOutsideClasses(result, state.classes, true), 0);
  return {
    attempts,
    classes,
    miniResults,
    correct: attempts.filter(event => event.correct).length,
    seconds: questionSeconds + miniSeconds,
    classMinutes: classMinutes(classes, state.classes),
    complete: new Set(classes.filter(event => event.complete).map(event => event.skill)).size,
    activeDays: new Set([...items, ...miniResults, ...classes].map(event => event.day)).size,
  };
}
