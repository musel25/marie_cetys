import { useRef, useState } from "react";
import { curriculum, lessonById } from "./content";
import { questions, reviewLimit, reviewQuestions, studyDay } from "./study";
import { AnswerOptions, QuestionVisual, questionText, useQuestionTime } from "./QuestionCard";
import { AreaTag, elapsedTime, Icon, lessonHref, miniHref, PageHeading } from "./ui";
import type { Attempt, Lesson, Question, StudyState } from "./types";

type ReviewRun = {
  id: string;
  index: number;
  questionIds: string[];
  answers: (number | null)[];
  elapsedMs: number[];
  classId?: string;
  finished?: boolean;
};

const bank = new Map(curriculum.flatMap(lesson => questions(lesson).map(item => [item.id, item] as const)));
const maxQuestionTime = 300_000;

function loadRun(key: string, classId: string | undefined): ReviewRun | null {
  try {
    const run = JSON.parse(sessionStorage.getItem(key) ?? "null") as ReviewRun | null;
    if (run && run.classId === classId && typeof run.id === "string" &&
        (run.finished === undefined || typeof run.finished === "boolean") &&
        Array.isArray(run.questionIds) && run.questionIds.length <= reviewLimit &&
        new Set(run.questionIds).size === run.questionIds.length &&
        Number.isInteger(run.index) && run.index >= 0 && run.index < run.questionIds.length &&
        Array.isArray(run.answers) && run.answers.length === run.questionIds.length &&
        Array.isArray(run.elapsedMs) && run.elapsedMs.length === run.questionIds.length &&
        run.questionIds.every((id, index) => {
          const item = bank.get(id);
          const selection = run.answers[index];
          const time = run.elapsedMs[index];
          return item && (selection === null || (Number.isInteger(selection) && selection >= 0 && selection < item.options.length)) &&
            Number.isFinite(time) && time >= 0 && time <= maxQuestionTime;
        })) return run;
  } catch { /* a new review can start without a saved draft */ }
  return null;
}

function createRun(items: Question[], classId: string | undefined): ReviewRun | null {
  return items.length ? {
    id: crypto.randomUUID(), index: 0, classId,
    questionIds: items.map(item => item.id), answers: items.map(() => null), elapsedMs: items.map(() => 0),
  } : null;
}

function Topics({ due, results }: { due: Lesson[]; results: StudyState["miniResults"] }) {
  const minis = new Map([...results].sort((a, b) => a.at - b.at).map(entry => [entry.skill, entry]));
  const available = curriculum.filter(item => minis.has(item.id) && !due.includes(item));
  return <>
    {due.length > 0 && <section className="panel due-topics">
      <h2>Temas pendientes</h2>
      <ul className="plain-list">{due.map(item => <li key={item.id}>
        <a href={lessonHref(item.id)}>{item.title}</a>
        <a href={miniHref(item.id)} aria-label={`Miniexamen de ${item.title}`}>Miniexamen</a>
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

export default function Review({ due, studied, state, classId, classLesson, classRunning, onAttempts, onFlag }: {
  due: Lesson[]; studied: Lesson[]; state: StudyState; classId?: string; classLesson?: Lesson; classRunning: boolean;
  onAttempts: (items: Attempt[]) => Promise<boolean>; onFlag: (id: string) => void;
}) {
  const key = classId ? "marie-cetys:review:class:v1" : "marie-cetys:review:v1";
  const selectRound = () => createRun(reviewQuestions(studied, state.attempts, due, state.miniResults), classId);
  const [run, setRun] = useState(() => loadRun(key, classId) ?? (classId ? selectRound() : null));
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const prompt = useRef<HTMLLegendElement>(null);
  const items = run?.questionIds.map(id => bank.get(id)!) ?? [];
  const question = run && items[run.index];
  const lesson = question && lessonById.get(question.skill);
  const classHref = classLesson && lessonHref(classLesson.id);
  const unanswered = run?.answers.filter(answer => answer === null).length ?? 0;
  const takeElapsed = useQuestionTime(prompt, question?.id, !!run && !run.finished &&
    run.answers[run.index] === null && !classRunning);

  function update(next: ReviewRun | null) {
    setRun(next);
    try {
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* continue in memory */ }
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

  function edit(index: number, selection?: number) {
    if (!run) return;
    const elapsed = takeElapsed();
    const elapsedMs = run.elapsedMs.map((time, position) =>
      position === run.index ? Math.min(maxQuestionTime, time + elapsed) : time);
    const answers = run.answers.map((answer, position) => position === run.index ? selection ?? answer : answer);
    setConfirm(false);
    update({ ...run, index, answers, elapsedMs });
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
        id: `${run.id}:${item.id}`, skill: item.skill, item: item.id, mode: "review", reviewId: run.id,
        at, day, selection, correct: selection === item.answer, help: false,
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
    return <>
      <PageHeading title={title} />
      <section className="panel review-state">
        <h2 ref={heading} tabIndex={-1}>Resultado del repaso</h2>
        <p><strong>{correct} de {items.length} correctas</strong>{unanswered > 0 && <> · <span>{unanswered} sin responder</span></>}</p>
        <div className="row">
          {classHref ? <a className="button primary" href={classHref}>Continuar a la clase</a>
            : <button className="button primary" onClick={start}>Otra ronda</button>}
          <a className="button secondary" href="#/progreso">Ver progreso</a>
          {!classHref && <button className="button quiet" onClick={() => { update(null); focusHeading(); }}>Ver temas</button>}
        </div>
      </section>
      <section className="practice-stack mini-solutions" aria-labelledby="review-solutions">
        <h2 id="review-solutions">Soluciones</h2>
        {items.map((item, index) => {
          const topic = lessonById.get(item.skill)!;
          const answer = run.answers[index];
          const status = answer === null ? "Sin responder" : answer === item.answer ? "Correcta" : "Incorrecta";
          const lang = topic.area === "en" ? "en" : undefined;
          return <details className="question-details" key={item.id}>
            <summary>Pregunta {index + 1} · {status} · {topic.title}</summary>
            <div className="exercise">
              <p className="exercise-prompt" lang={lang}>{questionText(item.prompt)}</p>
              <QuestionVisual prompt={item.prompt} />
              {answer !== null && <p>Tu respuesta: <span lang={lang}>{item.options[answer]}</span></p>}
              <p><strong>Respuesta correcta</strong> · <span lang={lang}>{item.options[item.answer]}</span></p>
              <p>{item.explanation}</p>
              <a href={lessonHref(topic.id)}>Abrir lección</a>
            </div>
          </details>;
        })}
      </section>
    </>;
  }

  if (run && question && lesson) {
    const lang = lesson.area === "en" ? "en" : undefined;
    const flagged = state.flagged.includes(question.id);
    return <>
      <PageHeading title={title} />
      <section className="worksheet review-work">
        <div className="section-title">
          <h2 ref={heading} tabIndex={-1}>Pregunta {run.index + 1} de {items.length}</h2>
          <span>{items.length - unanswered} de {items.length} respondidas</span>
        </div>
        <div className="section-title"><span>{lesson.title}</span><AreaTag area={lesson.area} /></div>
        <fieldset disabled={saving}>
          <legend ref={prompt} className="exercise-prompt" lang={lang}>{questionText(question.prompt)}</legend>
          <QuestionVisual prompt={question.prompt} />
          <AnswerOptions options={question.options} selection={run.answers[run.index]} answer={question.answer}
            revealed={false} required={false} lang={lang} onSelect={selection => edit(run.index, selection)} />
        </fieldset>
        <div className="row question-actions">
          <button className="button secondary" disabled={saving || run.index === 0} onClick={() => edit(run.index - 1)}>Anterior</button>
          {run.index < items.length - 1 && <button className="button primary" disabled={saving} onClick={() => edit(run.index + 1)}>Siguiente</button>}
        </div>
        <button type="button" className="flag-button" aria-pressed={flagged} onClick={() => onFlag(question.id)}>
          <Icon name="flag" size={15} />{flagged ? "Duda guardada" : "Guardar duda"}
        </button>
        {confirm && <p role="status">{unanswered} {unanswered === 1 ? "pregunta sin responder." : "preguntas sin responder."}</p>}
        <div className="row review-actions">
          <button className={`button ${run.index === items.length - 1 || confirm ? "primary" : "secondary"}`}
            disabled={saving || unanswered === items.length} onClick={() => void finish()}>
            {confirm ? "Entregar de todos modos" : "Entregar repaso"}
          </button>
          {confirm && <button className="button quiet" disabled={saving} onClick={() => setConfirm(false)}>Seguir respondiendo</button>}
          {classHref && <a className="button quiet" href={classHref}>Pasar a la clase</a>}
        </div>
      </section>
    </>;
  }

  const count = Math.min(reviewLimit, studied.reduce((total, topic) => total + topic.exercises.length, 0));
  return <>
    <PageHeading title={title} />
    <section className="panel review-state">
      <h2 ref={heading} tabIndex={-1}>{due.length ? `${due.length} ${due.length === 1 ? "tema pendiente" : "temas pendientes"}`
        : count ? "Estás al día" : "Aún no tienes temas para repasar"}</h2>
      {count > 0 ? <p>{count} preguntas de temas ya vistos. Practica más los temas en los que te equivocas o tardas más. Verás tus aciertos y las soluciones al entregar.</p>
        : !classHref && <p>Practica un tema para poder repasarlo aquí.</p>}
      <div className="row">
        {classHref ? <a className="button primary" href={classHref}>Continuar a la clase</a>
          : count > 0 ? <button className="button primary" onClick={start}>Empezar repaso</button>
          : <a className="button secondary" href="#/temario">Ver temario</a>}
      </div>
    </section>
    {!classHref && <Topics due={due} results={state.miniResults} />}
  </>;
}
