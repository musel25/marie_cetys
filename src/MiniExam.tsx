import { useEffect, useRef, useState } from "react";
import { acceptsMiniQuestionCount, miniQuestionCount } from "./content";
import { miniFormCount, miniQuestions } from "./content/mini";
import { miniHistory, nextMiniForm, studyDay } from "./study";
import type { Lesson, MiniResult } from "./types";
import { AreaTag, elapsedTime, Icon, lessonHref } from "./ui";
import { QuestionVisual, questionText } from "./QuestionCard";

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

export default function MiniExam({ lesson, results, onFinish }: {
  lesson: Lesson; results: MiniResult[]; onFinish: (result: MiniResult) => Promise<boolean>;
}) {
  const formCount = miniFormCount(lesson.id);
  const questionLanguage = lesson.area === "en" ? "en" : undefined;
  const key = "marie-cetys:mini:" + lesson.id;
  const [run, setRun] = useState(() => loadRun(key, lesson, formCount));
  const [now, setNow] = useState(Date.now);
  const [discard, setDiscard] = useState(false);
  const saving = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const restartButton = useRef<HTMLButtonElement>(null);
  const discardButton = useRef<HTMLButtonElement>(null);
  const history = miniHistory(results, lesson.id);
  const result = history.find(entry => entry.id === run?.id);
  const active = run !== null && !run.saved && !result;
  const items = run ? miniQuestions(lesson.id, run.form, run.answers.length) : [];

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
    update({ id: crypto.randomUUID(), started: at, form: nextMiniForm(results, lesson.id, formCount),
      current: 0, answers: Array(miniQuestionCount).fill(null) });
    focusHeading();
  }

  function changeQuestion(index: number) {
    if (!run) return;
    update({ ...run, current: index });
    focusHeading();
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

  const previous = result && history.slice(history.indexOf(result) + 1)
    .find(entry => entry.answers.length === result.answers.length);
  const question = run && items[run.current];
  const selection = run?.answers[run.current] ?? null;
  const correct = selection === question?.answer;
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
      <p>El cronómetro va desde que empiezas hasta que entregas.</p>
      <p>Al elegir una respuesta, verás si es correcta. Tu primera respuesta es definitiva.</p>
      <p>Al terminar verás tu tiempo, tus aciertos y las soluciones.</p>
      {history[0] && <p className="mini-previous">Último intento · {history[0].correct} de {history[0].answers.length} · {elapsedTime(history[0].seconds)}</p>}
      <button className="button primary" onClick={start}>Empezar miniexamen</button>
    </section>}
    {active && run && question && <section className="worksheet mini-sheet">
      <div className="section-title">
        <h2 ref={heading} tabIndex={-1}>Pregunta {run.current + 1} de {run.answers.length}</h2>
        <span className="timer" role="timer" aria-label="Tiempo transcurrido"><Icon name="clock" size={17}/><time dateTime={`PT${spent}S`}>{elapsedTime(spent)}</time></span>
      </div>
      <fieldset lang={questionLanguage} disabled={selection !== null}>
        <legend className="exercise-prompt">{questionText(question.prompt)}</legend>
        <QuestionVisual prompt={question.prompt} />
        <div className="answers">
          {question.options.map((option, index) => <button type="button" className="answer" key={option}
            data-correct={selection === index && correct} data-wrong={selection === index && !correct}
            onClick={() => update({ ...run, answers: run.answers.map((answer, position) => position === run.current ? index : answer) })}>
            <span className="answer-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
            <span>{option}{selection === index && <span className="sr-only"> (Tu respuesta)</span>}</span>
          </button>)}
        </div>
      </fieldset>
      <div role="status">
        {selection !== null && <p className={`feedback mini-feedback ${correct ? "correct" : "wrong"}`}>
          <strong>{correct ? "Correcto" : "Incorrecto"}</strong>
        </p>}
      </div>
      <div className="row question-actions">
        <button className="button secondary" disabled={run.current === 0} onClick={() => changeQuestion(run.current - 1)}>Anterior</button>
        {run.current < run.answers.length - 1 && <button className="button primary" disabled={run.answers[run.current] === null} onClick={() => changeQuestion(run.current + 1)}>Siguiente</button>}
        <button className={`button ${run.current === run.answers.length - 1 ? "primary" : "secondary"}`} disabled={run.answers.some(answer => answer === null)}
          onClick={() => void finish()}>Entregar miniexamen</button>
      </div>
      {discard ? <div className="row">
        <button className="button secondary" ref={discardButton} onClick={reset}>Descartar intento</button>
        <button className="button quiet" onClick={() => showDiscard(false)}>Seguir con la prueba</button>
      </div> : <button className="button quiet" ref={restartButton} onClick={() => showDiscard(true)}>Reiniciar prueba</button>}
    </section>}
    {result && <>
      <section className="worksheet mini-sheet">
        <h2 ref={heading} tabIndex={-1}>Resultado del miniexamen</h2>
        <div className="row mini-stats">
          <div><span>Tiempo</span><strong>{elapsedTime(result.seconds)}</strong></div>
          <div><span>Aciertos</span><strong>{result.correct} de {result.answers.length}</strong></div>
        </div>
        {previous ? <div className="mini-previous">
          <p><strong>{differenceText(result.seconds - previous.seconds)}</strong></p>
          <p>Anterior · {elapsedTime(previous.seconds)} · {previous.correct} de {previous.answers.length}</p>
        </div> : <p>Este resultado será la referencia para el próximo intento.</p>}
        <div className="row">
          <a className="button primary" href="#/progreso">Ver progreso</a>
          <button className="button secondary" onClick={reset}>Hacer otro miniexamen</button>
        </div>
      </section>
      <section className="practice-stack mini-solutions" aria-labelledby="mini-solutions">
        <h2 id="mini-solutions">Soluciones</h2>
        {miniQuestions(lesson.id, result.form, result.answers.length).map((item, index) => <details className="question-details" key={item.id}>
          <summary>Pregunta {index + 1} · {result.answers[index] === item.answer ? "Correcta" : "Incorrecta"}</summary>
          <div className="exercise">
            <p className="exercise-prompt" lang={questionLanguage}>{questionText(item.prompt)}</p>
            <QuestionVisual prompt={item.prompt} />
            <p>Tu respuesta: <span lang={questionLanguage}>{item.options[result.answers[index]]}</span></p>
            <p><strong>Respuesta correcta</strong> · <span lang={questionLanguage}>{item.options[item.answer]}</span></p>
            <p>{item.explanation}</p>
          </div>
        </details>)}
      </section>
    </>}
  </>;
}
