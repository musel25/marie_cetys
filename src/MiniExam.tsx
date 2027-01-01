import { useEffect, useRef, useState } from "react";
import { acceptsMiniQuestionCount, miniQuestionCount } from "./content";
import { currentMiniForms, miniFormCount, miniQuestions } from "./content/mini";
import { miniHistory, nextMiniForm, studyDay, targetSecondsForSkill } from "./study";
import { ruleOfQuestionId } from "./content/bank";
import { guidedSections } from "./content/guides";
import { completionRecord, miniBand, miniMisses, rulesToReinforce } from "./lessonProgress";
import type { Attempt, ClassRecord, Lesson, MiniResult } from "./types";
import { AreaTag, elapsedTime, errorCount, Icon, lessonHref, reinforceHref, sectionHref, useFocusMode } from "./ui";
import { FirstAnswerQuestion, QuestionVisual, questionText } from "./QuestionCard";
import { MathText } from "./MathText";

type MiniRun = {
  id: string;
  started: number;
  form: number;
  current: number;
  answers: (number | null)[];
  saved?: boolean;
};

function loadRun(key: string, lesson: Lesson, formCount: number): MiniRun | null {
  try {
    const run = JSON.parse(sessionStorage.getItem(key) ?? "null") as MiniRun | null;
    if (run && typeof run.id === "string" && (run.saved === undefined || typeof run.saved === "boolean") &&
        Number.isSafeInteger(run.started) && run.started >= 0 &&
        Number.isInteger(run.form) && run.form >= 0 && run.form < formCount &&
        Array.isArray(run.answers) && acceptsMiniQuestionCount(lesson, run.form, run.answers.length) && run.answers.every(answer =>
          answer === null || (Number.isInteger(answer) && answer >= 0 && answer < 4)) &&
        Number.isInteger(run.current) && run.current >= 0 && run.current < run.answers.length) return run;
  } catch { /* a new test can start without a saved draft */ }
  return null;
}

function differenceText(seconds: number) {
  if (seconds === 0) return "El mismo tiempo que la anterior";
  return elapsedTime(Math.abs(seconds)) + (seconds < 0 ? " menos que la anterior" : " más que la anterior");
}

const bandText = {
  high: ["Dominado", "Ya puedes seguir con otra lección. El repaso te lo recordará en unos días."],
  middle: ["En progreso", "Vas bien. Practica las reglas que fallaste y repite el miniexamen otro día."],
  low: ["Por reforzar", "Vuelve a las reglas que fallaste antes de seguir con otra lección."],
} as const;

export default function MiniExam({ lesson, results, attempts, showResult = false, classRunning, completed, onFinish, onComplete }: {
  lesson: Lesson; results: MiniResult[]; attempts: Attempt[]; showResult?: boolean; classRunning: boolean; completed: boolean;
  onFinish: (result: MiniResult) => Promise<boolean>; onComplete: (record: ClassRecord) => Promise<boolean>;
}) {
  const formCount = miniFormCount(lesson.id);
  const questionLanguage = lesson.area === "en" ? "en" : undefined;
  const key = "marie-cetys:mini:" + lesson.id;
  const history = miniHistory(results, lesson.id);
  const [run, setRun] = useState(() => {
    const saved = loadRun(key, lesson, formCount);
    const latest = history[0];
    // The link back from the practice opens the latest result, also in a new tab. A test in progress stays open.
    if (!showResult || !latest || (saved && !history.some(entry => entry.id === saved.id))) return saved;
    return { id: latest.id, started: 0, form: latest.form, current: 0, answers: latest.answers, saved: true };
  });
  const [now, setNow] = useState(Date.now);
  const [discard, setDiscard] = useState(false);
  const saving = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const restartButton = useRef<HTMLButtonElement>(null);
  const discardButton = useRef<HTMLButtonElement>(null);
  const result = history.find(entry => entry.id === run?.id);
  const active = run !== null && !run.saved && !result;
  const items = run ? miniQuestions(lesson.id, run.form, run.answers.length) : [];
  useFocusMode(active);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [active]);

  function update(next: MiniRun | null) {
    setRun(next);
    try {
      if (next) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch { /* continue in memory if browser storage is unavailable */ }
  }

  function focusHeading() {
    requestAnimationFrame(() => heading.current?.focus());
  }

  function reset() {
    setDiscard(false);
    update(null);
    focusHeading();
  }

  function showDiscard(show: boolean) {
    setDiscard(show);
    requestAnimationFrame(() => (show ? discardButton.current : restartButton.current)?.focus());
  }

  function start() {
    const at = Date.now();
    setNow(at);
    update({ id: crypto.randomUUID(), started: at, form: nextMiniForm(results, lesson.id, currentMiniForms(lesson.id)),
      current: 0, answers: Array(miniQuestionCount).fill(null) });
    focusHeading();
  }

  function changeQuestion(index: number) {
    if (!run) return;
    update({ ...run, current: index });
    focusHeading();
  }

  function answerQuestion(index: number) {
    if (!run || run.answers[run.current] !== null) return;
    update({ ...run, answers: run.answers.map((answer, position) => position === run.current ? index : answer) });
  }

  async function finish() {
    if (!run || result || saving.current || run.answers.some(answer => answer === null)) return;
    const at = Date.now();
    const answers = run.answers.map(answer => answer!);
    saving.current = true;
    try {
      const saved = await onFinish({
        id: run.id, skill: lesson.id, at, day: studyDay(new Date(at)), form: run.form,
        seconds: Math.max(1, Math.floor((at - run.started) / 1000)),
        answers, correct: answers.filter((answer, index) => answer === items[index].answer).length,
      });
      if (saved) update({ ...run, saved: true });
      focusHeading();
    } finally { saving.current = false; }
  }

  const sections = guidedSections(lesson);
  const sectionOf = (id: string) => sections.find(section => section.id === ruleOfQuestionId(id));
  const resultItems = result ? miniQuestions(lesson.id, result.form, result.answers.length) : [];
  const misses = result ? miniMisses(lesson, result) : new Map<string, number>();
  const missedSections = sections.filter(section => misses.has(section.id)).sort((a, b) => misses.get(b.id)! - misses.get(a.id)!);
  // A rule leaves this list when the student answers a new exercise without help.
  const open = result ? rulesToReinforce(lesson, { attempts, miniResults: results }, result) : [];
  const band = result && miniBand(result.correct, result.answers.length);
  const best = history.reduce((top, entry) => Math.max(top, entry.correct / entry.answers.length), 0);
  const target = targetSecondsForSkill(lesson.id);
  const previous = result && history.slice(history.indexOf(result) + 1)
    .find(entry => entry.answers.length === result.answers.length);
  const question = run && items[run.current];
  const spent = run ? Math.max(0, Math.floor((now - run.started) / 1000)) : 0;
  return <>
    <header className="lesson-header">
      <a className="back-link" href={lessonHref(lesson.id)}>Volver a la lección</a>
      <AreaTag area={lesson.area} />
      <h1>Miniexamen</h1>
      <p>{lesson.title}</p>
    </header>
    {!active && !result && <section className="worksheet mini-sheet">
      <h2 ref={heading} tabIndex={-1}>{miniQuestionCount} preguntas</h2>
      <p>Solo cuenta tu primera respuesta. El ritmo del examen es de unos {target} segundos por pregunta.</p>
      <p>Al terminar verás qué reglas ya dominas y cuáles te conviene practicar.</p>
      {history[0] && <p className="mini-previous">Último intento: {history[0].correct} de {history[0].answers.length} en {elapsedTime(history[0].seconds)}</p>}
      <button className="button primary" onClick={start}>Empezar miniexamen</button>
    </section>}
    {active && run && question && <section className="worksheet mini-sheet">
      <div className="section-title">
        <h2 ref={heading} tabIndex={-1}>Pregunta {run.current + 1} de {run.answers.length}</h2>
        <span className="timer" role="timer" aria-label="Tiempo transcurrido"><Icon name="clock" size={17}/><time dateTime={`PT${spent}S`}>{elapsedTime(spent)}</time></span>
      </div>
      <progress value={run.answers.filter(answer => answer !== null).length} max={run.answers.length} aria-label="Preguntas respondidas" />
      <FirstAnswerQuestion question={question} selection={run.answers[run.current]} lang={questionLanguage} math={lesson.area === "mat"} onSelect={answerQuestion}
        explanation={question.explanation} retryNote={sectionOf(question.id) && `Regla: ${sectionOf(question.id)!.title}. Podrás practicarla al terminar.`} />
      <div className="row question-actions">
        <button className="button secondary" disabled={run.current === 0} onClick={() => changeQuestion(run.current - 1)}>Anterior</button>
        {run.current < run.answers.length - 1 && <button className="button primary" disabled={run.answers[run.current] === null} onClick={() => changeQuestion(run.current + 1)}>Siguiente</button>}
        {(run.current === run.answers.length - 1 || run.answers.every(answer => answer !== null)) &&
          <button className={`button ${run.current === run.answers.length - 1 ? "primary" : "secondary"}`} disabled={run.answers.some(answer => answer === null)}
            onClick={() => void finish()}>Entregar miniexamen</button>}
      </div>
      {discard ? <div className="row">
        <button className="button secondary" ref={discardButton} onClick={reset}>Descartar intento</button>
        <button className="button quiet" onClick={() => showDiscard(false)}>Seguir con la prueba</button>
      </div> : <button className="button quiet" ref={restartButton} onClick={() => showDiscard(true)}>Reiniciar prueba</button>}
    </section>}
    {result && band && <>
      <section className="worksheet mini-sheet mini-result">
        <h2 ref={heading} tabIndex={-1}>Resultado del miniexamen</h2>
        <div className={`result-band band-${band}`}>
          <strong className="result-score">{result.correct} de {result.answers.length}</strong>
          <div><p><strong>{bandText[band][0]}</strong></p><p>{bandText[band][1]}</p></div>
        </div>
        {misses.size > 0 && <div className="mini-rules">
          <h3>Reglas que te conviene practicar</h3>
          <ul className="plain-list">{missedSections.map(section => <li key={section.id}>
            <a href={reinforceHref(lesson.id, section.id)}>{section.title}</a>
            <span className="muted">{open.some(entry => entry.rule === section.id) ? errorCount(misses.get(section.id)!) : "Corregida"}</span>
          </li>)}</ul>
        </div>}
        <dl className="result-facts">
          <div><dt>Tiempo</dt><dd>{elapsedTime(result.seconds)}</dd></div>
          <div><dt>Por pregunta</dt><dd>{Math.round(result.seconds / result.answers.length)} s <span className="muted">(meta {target} s)</span></dd></div>
          {history.length > 1 && <div><dt>Tu mejor resultado</dt><dd>{Math.round(best * 100)}%</dd></div>}
        </dl>
        {previous && <p className="mini-previous"><strong>{differenceText(result.seconds - previous.seconds)}</strong>. La anterior: {previous.correct} de {previous.answers.length} en {elapsedTime(previous.seconds)}.</p>}
        {classRunning && <p>Para cerrar la clase, pulsa <strong>Guardar clase</strong> arriba.</p>}
        <div className="row">
          {open.length > 0 && <a className={`button ${band === "high" ? "secondary" : "primary"}`} href={reinforceHref(lesson.id, open[0].rule)}>Practicar lo que fallé</a>}
          {!classRunning && !completed && <button className={`button ${band === "high" || open.length === 0 ? "primary" : "secondary"}`} onClick={() => void onComplete(completionRecord(result))}>Marcar la lección como terminada</button>}
          {completed && <a className={`button ${band === "high" || open.length === 0 ? "primary" : "secondary"}`} href="#/">Ir a Hoy</a>}
          <button className="button quiet" onClick={reset}>Hacer otro miniexamen</button>
          <a className="button quiet" href="#/progreso">Ver progreso</a>
        </div>
      </section>
      <section className="practice-stack mini-solutions" aria-labelledby="mini-solutions">
        <h2 id="mini-solutions">Soluciones</h2>
        {resultItems.map((item, index) => <details className="question-details" key={item.id}>
          <summary>Pregunta {index + 1} · {result.answers[index] === item.answer ? "Correcta" : "Incorrecta"}</summary>
          <div className="exercise">
            <p className="exercise-prompt" lang={questionLanguage}><MathText text={questionText(item.prompt)} math={lesson.area === "mat"} /></p>
            <QuestionVisual prompt={item.prompt} />
            <p>Tu respuesta: <span lang={questionLanguage}><MathText text={item.options[result.answers[index]]} math={lesson.area === "mat"} /></span></p>
            <p><strong>Respuesta correcta</strong> · <span lang={questionLanguage}><MathText text={item.options[item.answer]} math={lesson.area === "mat"} /></span></p>
            <p><MathText text={item.explanation} math={lesson.area === "mat"} /></p>
            {sectionOf(item.id) && <p>La regla está en <a href={sectionHref(lesson.id, sectionOf(item.id)!.id)}>{sectionOf(item.id)!.title}</a>.{result.answers[index] !== item.answer && <> <a href={reinforceHref(lesson.id, sectionOf(item.id)!.id)}>Resolver un ejercicio nuevo</a></>}</p>}
          </div>
        </details>)}
      </section>
    </>}
  </>;
}
