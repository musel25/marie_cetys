import { useRef, useState } from "react";
import { curriculum, lessonById } from "./content";
import { allLessonQuestions, hashString, resolveQuestion, ruleOfQuestionId, shuffleOptionOrder } from "./content/bank";
import { guidedSections } from "./content/guides";
import { hasGenerator } from "./content/generators";
import {
  paceStatus, retryQuestionFor, reviewLimit, reviewQuestions, studyDay,
  targetSecondsForSkill, type ReviewBacklog,
} from "./study";
import { FirstAnswerQuestion, QuestionVisual, questionText, useQuestionTime } from "./QuestionCard";
import { MathText } from "./MathText";
import { AreaTag, elapsedTime, Icon, lessonHref, miniHref, PageHeading, sectionHref, useFocusMode } from "./ui";
import type { Attempt, Lesson, Question, StudyState } from "./types";

type ReviewRun = {
  id: string;
  index: number;
  questionIds: string[];
  answers: (number | null)[];
  elapsedMs: number[];
  optionOrders: number[][];
  retryFlags: boolean[];
  /** The most questions this round can have, retries included. */
  limit: number;
  classId?: string;
  finished?: boolean;
};

const maxQuestionTime = 300_000;

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: ReviewRun | null) {
  for (const store of [localStorage, sessionStorage]) {
    try {
      if (value) store.setItem(key, JSON.stringify(value));
      else store.removeItem(key);
    } catch { /* continue if browser storage is full or unavailable */ }
  }
}

function validOptionOrder(order: unknown, length: number): order is number[] {
  return Array.isArray(order) && order.length === length &&
    order.every(value => Number.isInteger(value) && value >= 0 && value < length) &&
    new Set(order).size === length;
}

function loadRun(key: string, classId: string | undefined): ReviewRun | null {
  try {
    const run = JSON.parse(readStorage(key) ?? "null") as Partial<ReviewRun> | null;
    if (!run || run.classId !== classId || typeof run.id !== "string" ||
        (run.finished !== undefined && typeof run.finished !== "boolean") ||
        !Array.isArray(run.questionIds) || run.questionIds.length === 0 || run.questionIds.length > reviewLimit * 2 ||
        !Number.isInteger(run.index) || run.index! < 0 || run.index! >= run.questionIds.length ||
        !Array.isArray(run.answers) || run.answers.length !== run.questionIds.length ||
        !Array.isArray(run.elapsedMs) || run.elapsedMs.length !== run.questionIds.length) {
      return null;
    }
    const optionOrders: number[][] = [];
    const retryFlags: boolean[] = [];
    for (let index = 0; index < run.questionIds.length; index++) {
      const id = run.questionIds[index];
      const item = typeof id === "string" ? resolveQuestion(id) : undefined;
      const selection = run.answers[index];
      const time = run.elapsedMs[index];
      if (!item) return null;
      if (selection !== null && (!Number.isInteger(selection) || selection < 0 || selection >= item.options.length)) return null;
      if (!Number.isFinite(time) || time < 0 || time > maxQuestionTime) return null;
      const rawOrder = run.optionOrders?.[index];
      optionOrders.push(validOptionOrder(rawOrder, item.options.length)
        ? rawOrder
        : shuffleOptionOrder(`${run.id}:${item.id}:${index}`, item.options.length));
      retryFlags.push(Boolean(run.retryFlags?.[index]));
    }
    return {
      id: run.id,
      index: run.index!,
      questionIds: run.questionIds,
      answers: run.answers,
      elapsedMs: run.elapsedMs,
      optionOrders,
      retryFlags,
      limit: Number.isInteger(run.limit) && run.limit! > 0 && run.limit! <= reviewLimit ? run.limit! : reviewLimit,
      classId,
      finished: run.finished,
    };
  } catch { /* a new review can start without a saved draft */ }
  return null;
}

function createRun(items: Question[], classId: string | undefined, limit: number): ReviewRun | null {
  if (!items.length) return null;
  const id = crypto.randomUUID();
  return {
    id,
    index: 0,
    limit: Math.max(items.length, Math.min(limit, reviewLimit)),
    classId,
    questionIds: items.map(item => item.id),
    answers: items.map(() => null),
    elapsedMs: items.map(() => 0),
    optionOrders: items.map((item, index) => shuffleOptionOrder(`${id}:${item.id}:${index}`, item.options.length)),
    retryFlags: items.map(() => false),
  };
}

function displayQuestion(item: Question, order: number[]): Question {
  return {
    ...item,
    options: order.map(position => item.options[position]),
    answer: order.indexOf(item.answer),
  };
}

/** Praises the pace only when the answer is correct. A quick wrong answer is not a success. */
function formatPaceNote(seconds: number, targetSeconds: number, correct: boolean) {
  if (seconds <= 0) return undefined;
  const label = `Tiempo: ${elapsedTime(seconds)}`;
  const pace = paceStatus(seconds, targetSeconds);
  if (pace === "on_pace") return correct ? `${label} · A tiempo (meta: ${targetSeconds} s)` : label;
  return `${label} · ${pace === "slow" ? "Lento" : "Muy lento"} (meta: ${targetSeconds} s)`;
}

/** A link to the part of the lesson that explains this question. */
function RuleLink({ question, lesson }: { question: Question; lesson: Lesson }) {
  const section = guidedSections(lesson).find(item => item.id === ruleOfQuestionId(question.id));
  return section ? <p>La regla está en <a href={sectionHref(lesson.id, section.id)}>{section.title}</a>.</p>
    : <p><a href={lessonHref(lesson.id)}>Abrir la lección</a></p>;
}

function Topics({ backlog, results }: { backlog: ReviewBacklog; results: StudyState["miniResults"] }) {
  const minis = new Map([...results].sort((a, b) => a.at - b.at).map(entry => [entry.skill, entry]));
  const todayTopics = [...backlog.todayQuotas].flatMap(([id, quota]) => {
    const topic = lessonById.get(id);
    return topic ? [{ topic, quota }] : [];
  });
  const available = curriculum.filter(item => minis.has(item.id) && !backlog.todayQuotas.has(item.id));
  return <>
    {todayTopics.length > 0 && <section className="panel due-topics">
      <h2>Temas de hoy</h2>
      <ul className="plain-list">{todayTopics.map(({ topic, quota }) => <li key={topic.id}>
        <a href={lessonHref(topic.id)}>{topic.title}</a>
        <span>{quota} {quota === 1 ? "pregunta" : "preguntas"}</span>
      </li>)}</ul>
    </section>}
    {available.length > 0 && <section className="panel due-topics">
      <h2>Miniexámenes para repetir</h2>
      <ul className="plain-list">{available.map(item => <li key={item.id}>
        <a href={miniHref(item.id)}>{item.title}</a><span>{elapsedTime(minis.get(item.id)!.seconds)}</span>
      </li>)}</ul>
    </section>}
  </>;
}

export default function Review({ due, studied, backlog, today, state, classId, classLesson, classRunning, onAttempts, onFlag }: {
  due: Lesson[]; studied: Lesson[]; backlog: ReviewBacklog; today: string; state: StudyState;
  classId?: string; classLesson?: Lesson; classRunning: boolean;
  onAttempts: (items: Attempt[]) => Promise<boolean>; onFlag: (id: string) => void;
}) {
  const key = classId ? "marie-cetys:review:class:v2" : "marie-cetys:review:v2";
  const selectRound = () => createRun(
    reviewQuestions(studied, state.attempts, due, state.miniResults, {
      today, flagged: state.flagged, seed: Date.now() % 900_000 + state.attempts.length * 37,
    }),
    classId,
    backlog.totalPending > 0 ? reviewLimit - backlog.answeredToday : reviewLimit,
  );
  const [run, setRun] = useState(() => loadRun(key, classId) ?? (classId ? selectRound() : null));
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const prompt = useRef<HTMLLegendElement>(null);
  const items = run?.questionIds.map(id => resolveQuestion(id)!) ?? [];
  const question = run && items[run.index];
  const lesson = question && lessonById.get(question.skill);
  const classHref = classLesson && lessonHref(classLesson.id);
  const unanswered = run?.answers.filter(answer => answer === null).length ?? 0;
  useFocusMode(!!run && !run.finished);
  const takeElapsed = useQuestionTime(prompt, question?.id, !!run && !run.finished &&
    run.answers[run.index] === null && !classRunning);

  function update(next: ReviewRun | null) {
    setRun(next);
    writeStorage(key, next);
  }

  function focusHeading() {
    requestAnimationFrame(() => heading.current?.focus());
  }

  function start() {
    const next = selectRound();
    if (next) {
      update(next);
      focusHeading();
    }
  }

  function edit(index: number, displayedSelection?: number) {
    if (!run || (displayedSelection !== undefined && run.answers[run.index] !== null)) return;
    const elapsed = takeElapsed();
    const elapsedMs = run.elapsedMs.map((time, position) =>
      position === run.index ? Math.min(maxQuestionTime, time + elapsed) : time);
    const currentItem = items[run.index];
    const order = run.optionOrders[run.index];
    const canonicalSelection = displayedSelection !== undefined && order ? order[displayedSelection] : undefined;
    const answers = run.answers.map((answer, position) => position === run.index ? canonicalSelection ?? answer : answer);

    let questionIds = run.questionIds;
    let optionOrders = run.optionOrders;
    let retryFlags = run.retryFlags;
    let nextAnswers = answers;
    let nextElapsed = elapsedMs;

    // A wrong answer adds a fresh variation at the end. When the round is full, the variation takes the place of the
    // last planned question, which waits for another day.
    if (canonicalSelection !== undefined && currentItem && canonicalSelection !== currentItem.answer && !run.retryFlags[run.index]) {
      const full = run.questionIds.length >= run.limit;
      const replaced = full ? run.questionIds.findLastIndex((_, position) =>
        position > run.index && !run.retryFlags[position] && run.answers[position] === null && run.elapsedMs[position] === 0) : -1;
      if (!full || replaced >= 0) {
        const keep = (_: unknown, position: number) => position !== replaced;
        const retry = retryQuestionFor(
          currentItem, new Set(run.questionIds), new Set(items.map(item => item.prompt)),
          hashString(run.id) + (run.index + 1) * 101,
        );
        questionIds = [...run.questionIds.filter(keep), retry.id];
        nextAnswers = [...answers.filter(keep), null];
        nextElapsed = [...elapsedMs.filter(keep), 0];
        optionOrders = [...run.optionOrders.filter(keep), shuffleOptionOrder(`${run.id}:retry:${run.index}:${retry.id}`, retry.options.length)];
        retryFlags = [...run.retryFlags.filter(keep), true];
      }
    }

    setConfirm(false);
    update({
      ...run,
      index,
      questionIds,
      answers: nextAnswers,
      elapsedMs: nextElapsed,
      optionOrders,
      retryFlags,
    });
    if (index !== run.index) focusHeading();
  }

  async function finish() {
    if (!run || saving || unanswered === items.length) return;
    if (unanswered > 0 && !confirm) {
      setConfirm(true);
      return;
    }
    const at = Date.now();
    const day = studyDay(new Date(at));
    const attempts = items.flatMap((item, index): Attempt[] => {
      const selection = run.answers[index];
      if (selection === null) return [];
      const elapsed = run.elapsedMs[index];
      return [{
        id: `${run.id}:${index}`,
        skill: item.skill,
        item: item.id,
        mode: "review",
        reviewId: run.id,
        at: at + index,
        day,
        selection,
        correct: selection === item.answer,
        help: false,
        seconds: elapsed > 0 ? Math.max(1, Math.round(elapsed / 1000)) : 0,
      }];
    });
    setSaving(true);
    try {
      const saved = await onAttempts(attempts);
      setConfirm(false);
      if (saved) {
        update({ ...run, finished: true });
        focusHeading();
      }
    } finally { setSaving(false); }
  }

  const title = classHref ? "Repaso de inicio" : "Repaso";
  if (run?.finished) {
    const correct = items.filter((item, index) => item.answer === run.answers[index]).length;
    const onPace = items.filter((item, index) => {
      if (item.answer !== run.answers[index]) return false;
      const secs = run.elapsedMs[index] > 0 ? Math.max(1, Math.round(run.elapsedMs[index] / 1000)) : 0;
      return secs > 0 && secs <= targetSecondsForSkill(item.skill);
    }).length;
    const timedAnswered = items.filter((_, index) => run.answers[index] !== null && run.elapsedMs[index] > 0).length;
    const nextRoundLabel = backlog.totalPending > 0 ? `Continuar repaso (${backlog.totalPending})` : "Ronda extra";

    return <>
      <PageHeading title={title} />
      <section className="panel review-state">
        <h2 ref={heading} tabIndex={-1}>Resultado del repaso</h2>
        <p>
          <strong>{correct} de {items.length} correctas</strong>
          {timedAnswered > 0 && <> · <span>{onPace} a tiempo</span></>}
          {unanswered > 0 && <> · <span>{unanswered} sin responder</span></>}
          {run.retryFlags.some(Boolean) && <> · <span>incluye {run.retryFlags.filter(Boolean).length} de refuerzo</span></>}
        </p>
        <p className="muted">
          {backlog.totalPending > 0
            ? `Te quedan ${backlog.totalPending} ${backlog.totalPending === 1 ? "pregunta" : "preguntas"} del repaso de hoy.`
            : "Terminaste el repaso de hoy."}
          {backlog.totalPending === 0 && backlog.waiting > 0 && " Lo demás queda repartido en los próximos días."}
        </p>
        <div className="row">
          {classHref ? <>
            <a className="button primary" href={classHref}>Continuar a la clase</a>
            {backlog.totalPending > 0 && <button className="button secondary" onClick={start}>{nextRoundLabel}</button>}
          </> : backlog.totalPending > 0 ? <button className="button primary" onClick={start}>{nextRoundLabel}</button> : <>
            <a className="button primary" href="#/">Seguir con el plan de hoy</a>
            <button className="button secondary" onClick={start}>{nextRoundLabel}</button>
          </>}
          <a className="button quiet" href="#/progreso">Ver progreso</a>
          {!classHref && <button className="button quiet" onClick={() => { update(null); focusHeading(); }}>Ver temas</button>}
        </div>
      </section>
      <section className="practice-stack mini-solutions" aria-labelledby="review-solutions">
        <h2 id="review-solutions">Soluciones</h2>
        {items.map((item, index) => {
          const topic = lessonById.get(item.skill)!;
          const answer = run.answers[index];
          const seconds = run.elapsedMs[index] > 0 ? Math.max(1, Math.round(run.elapsedMs[index] / 1000)) : 0;
          const target = targetSecondsForSkill(item.skill);
          const pace = paceStatus(seconds, target);
          const paceTag = seconds > 0
            ? (pace === "slow" ? ` · Lento (${elapsedTime(seconds)})`
              : pace === "very_slow" ? ` · Muy lento (${elapsedTime(seconds)})`
              : ` · ${elapsedTime(seconds)}`)
            : "";
          const status = answer === null ? "Sin responder" : answer === item.answer ? "Correcta" : "Incorrecta";
          const lang = topic.area === "en" ? "en" : undefined;
          return <details className="question-details" key={`${item.id}-${index}`}>
            <summary>Pregunta {index + 1} · {status}{paceTag} · {topic.title}{run.retryFlags[index] ? " · Refuerzo" : ""}</summary>
            <div className="exercise">
              <p className="exercise-prompt" lang={lang}><MathText text={questionText(item.prompt)} math={topic.area === "mat"} /></p>
              <QuestionVisual prompt={item.prompt} />
              {answer !== null && <p>Tu respuesta: <span lang={lang}><MathText text={item.options[answer]} math={topic.area === "mat"} /></span></p>}
              <p><strong>Respuesta correcta</strong> · <span lang={lang}><MathText text={item.options[item.answer]} math={topic.area === "mat"} /></span></p>
              <p><MathText text={item.explanation} math={topic.area === "mat"} /></p>
              <RuleLink question={item} lesson={topic} />
            </div>
          </details>;
        })}
      </section>
    </>;
  }

  if (run && question && lesson) {
    const lang = lesson.area === "en" ? "en" : undefined;
    const flagged = state.flagged.includes(question.id);
    const order = run.optionOrders[run.index];
    const shown = displayQuestion(question, order);
    const canonicalSelection = run.answers[run.index];
    const displayedSelection = canonicalSelection === null ? null : order.indexOf(canonicalSelection);
    const answeredSeconds = run.elapsedMs[run.index] > 0 ? Math.max(1, Math.round(run.elapsedMs[run.index] / 1000)) : 0;
    const targetSeconds = targetSecondsForSkill(question.skill);
    const paceNote = canonicalSelection !== null ? formatPaceNote(answeredSeconds, targetSeconds, canonicalSelection === question.answer) : undefined;
    const isRetry = run.retryFlags[run.index];
    const planned = run.retryFlags.filter(flag => !flag).length;
    const last = run.index === items.length - 1;
    const answeredNow = canonicalSelection !== null;
    // A full round has no place for a variation, so the note depends on the round and not only on the answer.
    const retryNote = !isRetry && items.some((item, position) => position > run.index && run.retryFlags[position] && item.skill === question.skill)
      ? "Al final de la ronda practicarás una variación de este tema."
      : undefined;

    return <>
      <PageHeading title={title} />
      <section className="worksheet review-work">
        <div className="section-title">
          <h2 ref={heading} tabIndex={-1}>{isRetry ? `Refuerzo ${run.index - planned + 1} de ${items.length - planned}` : `Pregunta ${run.index + 1} de ${planned}`}</h2>
          <span>Meta {targetSeconds} s</span>
        </div>
        <progress value={items.length - unanswered} max={items.length} aria-label="Preguntas respondidas" />
        <div className="section-title">
          <span>{lesson.title}{isRetry && " · Variación de una que fallaste"}</span>
          <AreaTag area={lesson.area} />
        </div>
        <FirstAnswerQuestion question={shown} selection={displayedSelection} lang={lang} math={lesson.area === "mat"} disabled={saving}
          promptRef={prompt} explanation={question.explanation} paceNote={paceNote} retryNote={retryNote}
          onSelect={selection => edit(run.index, selection)} />
        {answeredNow && canonicalSelection !== question.answer && <div className="review-rule"><RuleLink question={question} lesson={lesson} /></div>}
        <div className="row question-actions">
          <button className="button secondary" disabled={saving || run.index === 0} onClick={() => edit(run.index - 1)}>Anterior</button>
          {!last && <button className={`button ${answeredNow ? "primary" : "secondary"}`} disabled={saving} onClick={() => edit(run.index + 1)}>{answeredNow ? "Siguiente" : "Saltar"}</button>}
          {last && !confirm && <button className="button primary" disabled={saving || unanswered === items.length} onClick={() => void finish()}>Entregar repaso</button>}
        </div>
        <button type="button" className="flag-button" aria-pressed={flagged} onClick={() => onFlag(question.id)}>
          <Icon name="flag" size={15} />{flagged ? "Duda guardada" : "Guardar duda"}
        </button>
        {confirm && <p role="status">{unanswered} {unanswered === 1 ? "pregunta sin responder." : "preguntas sin responder."}{unanswered > 0 && " Las verás otro día."}</p>}
        <div className="row review-actions">
          {confirm && <button className="button primary" disabled={saving} onClick={() => void finish()}>Entregar de todos modos</button>}
          {!last && !confirm && unanswered < items.length && <button className="button quiet" disabled={saving} onClick={() => void finish()}>Terminar ahora</button>}
          {confirm && <button className="button quiet" disabled={saving} onClick={() => setConfirm(false)}>Seguir respondiendo</button>}
          {classHref && <a className="button quiet" href={classHref}>Pasar a la clase</a>}
        </div>
      </section>
    </>;
  }

  const nextRoundSize = backlog.totalPending > 0
    ? Math.min(reviewLimit, backlog.totalPending)
    : studied.length > 0
      ? Math.min(reviewLimit, studied.reduce((total, topic) =>
        total + (hasGenerator(topic.id) ? reviewLimit : allLessonQuestions(topic).length), 0))
      : 0;
  const topicsToday = backlog.todayQuotas.size;
  return <>
    <PageHeading title={title} />
    <section className="panel review-state">
      <h2 ref={heading} tabIndex={-1}>
        {backlog.totalPending > 0
          ? `${backlog.totalPending} ${backlog.totalPending === 1 ? "pregunta" : "preguntas"} para hoy`
          : backlog.answeredToday > 0 ? "Terminaste el repaso de hoy" : nextRoundSize > 0 ? "Estás al día" : "Aún no tienes temas para repasar"}
      </h2>
      {backlog.totalPending > 0 && <p>
        {topicsToday === 1 ? "Un tema" : `${topicsToday} temas`}. El repaso tiene {reviewLimit} preguntas al día como máximo.
        {backlog.waiting > 0 && " Lo demás queda repartido en los próximos días."}
      </p>}
      {backlog.totalPending === 0 && nextRoundSize > 0 && <p>
        {backlog.waiting > 0 && "Lo demás queda repartido en los próximos días. "}Si quieres, haz una ronda extra de {nextRoundSize} preguntas con variaciones de tus temas ya vistos. Solo cuenta tu primera respuesta y se mide tu ritmo de examen.
      </p>}
      {nextRoundSize === 0 && !classHref && <p>Practica un tema para poder repasarlo aquí.</p>}
      <div className="row">
        {classHref ? <a className="button primary" href={classHref}>Continuar a la clase</a>
          : nextRoundSize > 0 ? <button className="button primary" onClick={start}>{backlog.totalPending > 0 ? "Empezar repaso" : "Hacer ronda extra"}</button>
          : <a className="button secondary" href="#/temario">Ver temario</a>}
      </div>
    </section>
    {!classHref && <Topics backlog={backlog} results={state.miniResults} />}
  </>;
}
