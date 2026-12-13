import { useEffect, useId, useRef, useState } from "react";
import { AreaTag, Icon, lessonHref, miniHref } from "./ui";
import { lessonById, miniQuestionCount } from "./content";
import { resolveQuestion } from "./content/bank";
import { guidedSections } from "./content/guides";
import { AnswerOptions, OrderDiagram, QuestionCard, QuestionVisual, questionText } from "./QuestionCard";
import { MathText } from "./MathText";
import { questions, studyDay } from "./study";
import type { Attempt, ClassRecord, InteractiveExample, Lesson, Question, StudyState } from "./types";

const interleavedAgenda = [
  ["Diagnóstico", 5, "Elige un ejercicio guiado. Pídele que diga qué diferencia tendría que identificar."],
  ["Explicación y práctica guiada", 25, "Lean la regla y resuelvan el ejemplo. Usa los dos ejercicios para practicar el mismo método."],
  ["Miniexamen", 20, "Deja que responda las preguntas y entregue por su cuenta."],
  ["Corrección", 10, "Revisen las respuestas. Vuelvan al bloque que explica cada error."],
] as const;

function Agenda() {
  return <ol className="class-agenda">{interleavedAgenda.map(([name, time, note]) =>
    <li key={name}><span className="agenda-time">{time} min</span><div><strong>{name}</strong><p>{note}</p></div></li>,
  )}</ol>;
}

function WorkedExampleSteps({ example, area }: { example: InteractiveExample; area: Lesson["area"] }) {
  const headingId = useId();
  const [index, setIndex] = useState(0);
  const [responses, setResponses] = useState<Record<number, { selection: number; revealed: boolean }>>({});
  const prompt = useRef<HTMLLegendElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const step = example.steps[index];
  const language = area === "en" ? "en" : undefined;
  const response = responses[index];
  const revealed = response?.revealed ?? false;
  const correct = response?.selection === step.answer;

  function move(next: number) {
    setIndex(next);
    requestAnimationFrame(() => prompt.current?.focus());
  }

  function check(event: React.FormEvent) {
    event.preventDefault();
    if (!response || revealed) return;
    setResponses({ ...responses, [index]: { ...response, revealed: true } });
    requestAnimationFrame(() => feedback.current?.focus());
  }

  function restart() {
    setResponses({});
    move(0);
  }

  return <div className="worked-example">
    <h4 id={headingId}>Ejemplo resuelto</h4>
    <p lang={example.lang}><MathText text={questionText(example.prompt)} math={area === "mat"} /></p>
    {example.visual === "order-slots" ? <OrderDiagram step={index + Number(revealed)} /> : <QuestionVisual prompt={example.prompt} />}
    <form className="exercise example-steps" aria-labelledby={headingId} onSubmit={check}>
      <p className="muted">Paso {index + 1} de {example.steps.length}</p>
      <fieldset disabled={revealed}>
        <legend className="exercise-prompt" ref={prompt} tabIndex={-1} lang={language}><MathText text={step.prompt} math={area === "mat"} /></legend>
        <AnswerOptions options={step.options} answer={step.answer} selection={response?.selection ?? null}
          revealed={revealed} lang={language} math={area === "mat"} onSelect={selection => setResponses({ ...responses, [index]: { selection, revealed: false } })} />
      </fieldset>
      {revealed && <div className={`feedback ${correct ? "correct" : "wrong"}`} ref={feedback} tabIndex={-1}>
        <strong>{correct ? "Correcto" : `Respuesta correcta: ${String.fromCharCode(65 + step.answer)}`}</strong>
        <p><MathText text={step.explanation} math={area === "mat"} /></p>
      </div>}
      <div className="row">
        {index > 0 && <button className="button secondary" type="button" onClick={() => move(index - 1)}>Paso anterior</button>}
        {!revealed && <button className="button primary" type="submit">Comprobar paso</button>}
        {revealed && index < example.steps.length - 1 &&
          <button className="button primary" type="button" onClick={() => move(index + 1)}>Siguiente paso</button>}
        {(revealed || index > 0) && <button className="button quiet" type="button" onClick={restart}>Reiniciar ejemplo</button>}
      </div>
    </form>
  </div>;
}

export default function Workbook({ lesson, target, state, classRunning, onStartClass, onAttempt, onFlag, onClass, onPin, announce }: {
  lesson: Lesson; target?: string; state: StudyState; onAttempt: (attempt: Attempt) => void; onFlag: (id: string) => void;
  classRunning: boolean; onStartClass?: () => void; onClass: (record: ClassRecord) => Promise<boolean>;
  onPin: (id: string) => void; announce: (message: string) => void;
}) {
  const [minutes, setMinutes] = useState("");
  const [complete, setComplete] = useState(true);
  const [saving, setSaving] = useState(false);
  const manualRecordId = useRef<string | null>(null);
  const guided = guidedSections(lesson);
  const decodedTarget = target ? decodeURIComponent(target) : undefined;
  const targetId = decodedTarget && lesson.id + ":" + decodedTarget;
  const guidedIds = new Set(guided.flatMap(section => [section.question.id, section.followUpQuestion.id]));
  const bankQuestion = targetId && !guidedIds.has(targetId)
    ? (questions(lesson).find(item => item.id === targetId) ?? resolveQuestion(targetId))
    : undefined;
  const latestAnswers = new Map(state.attempts
    .filter(attempt => attempt.skill === lesson.id && attempt.selection !== undefined && attempt.selection >= 0 && ["live", "practice"].includes(attempt.mode))
    .map(attempt => [attempt.item, attempt]));
  const done = state.classes.some(c => c.skill === lesson.id && c.complete);
  useEffect(() => {
    if (!targetId) return;
    const frame = requestAnimationFrame(() => jumpTo("pregunta-marcada"));
    return () => cancelAnimationFrame(frame);
  }, [targetId]);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(lessonHref(lesson.id), location.href).href);
      announce("Enlace copiado.");
    } catch { announce("Copia el enlace desde la barra del navegador."); }
  }
  async function logClass(event: React.FormEvent) {
    event.preventDefault();
    const count = Number(minutes);
    if (saving || !Number.isInteger(count) || count < 1 || count > 180) return;
    const at = Date.now();
    const id = manualRecordId.current ??= crypto.randomUUID();
    setSaving(true);
    try {
      if (await onClass({ id, at, day: studyDay(new Date(at)), skill: lesson.id, minutes: count, complete })) {
        manualRecordId.current = null;
        setMinutes("");
      }
    } finally { setSaving(false); }
  }
  function jumpTo(id: string) {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView();
  }
  function exerciseCard(question: Question) {
    return <QuestionCard question={question} area={lesson.area} mode={classRunning ? "live" : "practice"}
      previous={latestAnswers.get(question.id)} flagged={state.flagged.includes(question.id)}
      onFlag={() => onFlag(question.id)} onAttempt={onAttempt} />;
  }
  const isMath = lesson.area === "mat";
  const rules = <>
    {guided.map(({ id, title, intuition, points, quickTest, contrast, example, question, followUpQuestion }) => <section className="lesson-rule" key={id}
        aria-labelledby={`regla-${id}`} id={question.id === targetId ? "pregunta-marcada" : undefined} tabIndex={-1}>
        <h3 id={`regla-${id}`}>{title}</h3>
        {intuition && <p className="rule-intuition"><MathText text={intuition} math={isMath} /></p>}
        <ol className="lesson-steps" role="list">
          {points.map(point => <li key={point}><MathText text={point} math={isMath} /></li>)}
        </ol>
        {quickTest && <p className="rule-quick-test"><strong>Truco rápido:</strong> <MathText text={quickTest} math={isMath} /></p>}
        {contrast && <div className="rule-contrast" role="note" aria-label="Ojo con esta trampa">
          <p className="rule-contrast-title">Ojo con esta trampa</p>
          <div className="rule-contrast-grid">
            <div className="contrast-item contrast-wrong">
              <strong>Así no</strong>
              <p><MathText text={contrast.wrong} math={isMath} /></p>
            </div>
            <div className="contrast-item contrast-right">
              <strong>Así sí</strong>
              <p><MathText text={contrast.right} math={isMath} /></p>
            </div>
          </div>
          <p className="rule-contrast-why"><strong>Por qué:</strong> <MathText text={contrast.why} math={isMath} /></p>
        </div>}
        <WorkedExampleSteps example={example} area={lesson.area} />
        <div className="lesson-guided-practice">
          <h4>Ejercicio guiado</h4>
          {exerciseCard(question)}
        </div>
        <details className="question-details guided-follow-up" id={followUpQuestion.id === targetId ? "pregunta-marcada" : undefined}
          open={followUpQuestion.id === targetId || undefined} tabIndex={-1}>
          <summary>Practicar otra vez</summary>
          {exerciseCard(followUpQuestion)}
        </details>
      </section>)}
    {lesson.prerequisiteIds.some(id => lessonById.has(id)) && <p className="muted">Temas previos: {lesson.prerequisiteIds.map(id => lessonById.get(id)).filter(Boolean).map((entry, index) =>
      <span key={entry!.id}>{index > 0 && ", "}<a href={lessonHref(entry!.id)}>{entry!.title}</a></span>,
    )}</p>}
  </>;
  return <>
    <header className="lesson-header">
      <a className="back-link" href="#/temario">Temario</a>
      <AreaTag area={lesson.area} />
      <h1>{lesson.title}</h1>
      <p>{lesson.objective}</p>
      <div className="row">
        {onStartClass && <button className="button primary" onClick={onStartClass}>Iniciar clase</button>}
        <button className={`button ${onStartClass ? "secondary" : "primary"}`} onClick={() => jumpTo("explicacion")}>Ir a la práctica guiada</button>
        <button className="button secondary" onClick={copyLink}><Icon name="link" size={16}/> Copiar enlace</button>
        <button className="button secondary" onClick={() => onPin(state.pinned === lesson.id ? "" : lesson.id)}>
          {state.pinned === lesson.id ? "Quitar de Clase de hoy" : "Fijar como clase de hoy"}
        </button>
        <button className="button quiet class-guide-shortcut" onClick={() => jumpTo("guia-clase")}>Ir a la guía de clase</button>
      </div>
    </header>
    <div className="workbook-grid">
      <div className="workbook-flow">
        <section className="worksheet" id="explicacion" tabIndex={-1} aria-labelledby="workbook-explanation">
          <h2 id="workbook-explanation">Explicación</h2>
          {rules}
        </section>
        <section className="worksheet mini-sheet" aria-labelledby="mini-title">
          <h2 id="mini-title">Miniexamen</h2>
          <p>Resuelve {miniQuestionCount} preguntas. Al entregar, el sitio guarda tu tiempo y tus aciertos.</p>
          <a className="button primary" href={miniHref(lesson.id)}>Hacer miniexamen</a>
        </section>
        {bankQuestion && <section className="worksheet" id="pregunta-marcada" tabIndex={-1} aria-labelledby="bank-question-title">
          <h2 id="bank-question-title">Pregunta del banco</h2>
          {exerciseCard(bankQuestion)}
        </section>}
        <p className="source-note">{lesson.source}</p>
      </div>
      <aside className="lesson-rail" id="guia-clase" tabIndex={-1} aria-label="Guía de clase">
        <section className="rail-panel">
          <h2>Guía para la clase</h2>
          <p className="muted">Sesión modelo de 60 minutos.</p>
          <Agenda />
          <a className="button quiet" href={miniHref(lesson.id)}>Ir al miniexamen</a>
          {done && <p className="muted"><Icon name="check" size={14}/> Clase completa</p>}
        </section>
        {onStartClass && <details className="rail-panel class-time-details">
          <summary>Registrar tiempo manual</summary>
          <form onSubmit={event => void logClass(event)}>
            <fieldset className="log-class" disabled={saving}>
              <label>Minutos <input type="number" min="1" max="180" required value={minutes} onChange={event => setMinutes(event.target.value)} /></label>
              <label className="check-label"><input type="checkbox" checked={complete} onChange={event => setComplete(event.target.checked)} /> Terminé esta clase</label>
              <button className="button primary">Guardar clase</button>
            </fieldset>
          </form>
        </details>}
      </aside>
    </div>
  </>;
}
