import { Fragment, useEffect, useId, useRef, useState } from "react";
import { AreaTag, errorCount, Icon, lessonHref, miniHref, reinforceHref, sectionHref } from "./ui";
import { lessonById, miniQuestionCount } from "./content";
import { resolveQuestion, ruleOfQuestionId } from "./content/bank";
import { guidedSections } from "./content/guides";
import { RuleDiagram } from "./Diagrams";
import { miniBand, nextLessonStep, rulesToReinforce, sectionQuestion, sectionStatuses, type SectionStatus } from "./lessonProgress";
import { OrderDiagram, QuestionCard, QuestionVisual, questionText } from "./QuestionCard";
import { MathText } from "./MathText";
import { miniHistory, questions, studyDay } from "./study";
import type { Attempt, ClassRecord, InteractiveExample, Lesson, Question, StudyState } from "./types";

type Section = ReturnType<typeof guidedSections>[number];

const agenda = [
  ["Diagnóstico", 5, "Pídele que explique con sus palabras qué sabe del tema. No corrijas todavía."],
  ["Aprender y practicar", 25, "En cada paso, lean la regla y terminen el ejemplo. Deja que resuelva sin ayuda el segundo ejercicio."],
  ["Miniexamen", 20, "Deja que responda y entregue por su cuenta."],
  ["Corrección", 10, "Revisen los errores. El resultado dice a qué paso volver."],
] as const;

const statusLabels: Record<SectionStatus, string> = {
  new: "Sin empezar", started: "En curso", mastered: "Resuelto sin ayuda", reinforce: "Por reforzar",
};

function WorkedExample({ example, area }: { example: InteractiveExample; area: Lesson["area"] }) {
  const headingId = useId();
  // The first step is already solved, so the student starts from a model and finishes the rest.
  const [responses, setResponses] = useState<number[]>([example.steps[0].answer]);
  const feedback = useRef<HTMLLIElement>(null);
  const language = area === "en" ? "en" : undefined;
  const math = area === "mat";
  const current = responses.length;
  const step = example.steps[current];

  function answer(selection: number) {
    setResponses([...responses, selection]);
    requestAnimationFrame(() => feedback.current?.focus());
  }

  return <section className="worked-example" aria-labelledby={headingId}>
    <h3 id={headingId}>Ejemplo</h3>
    <p lang={example.lang}><MathText text={questionText(example.prompt)} math={math} /></p>
    {example.visual === "order-slots" ? <OrderDiagram step={current} /> : <QuestionVisual prompt={example.prompt} />}
    <ol className="example-steps" role="list">
      {responses.map((selection, index) => {
        const done = example.steps[index];
        return <li key={done.prompt} ref={index === current - 1 ? feedback : undefined} tabIndex={-1}>
          <p><strong><span className="muted">{index === 0 ? "Primer paso, ya resuelto" : "Tu paso"}</span><br/><MathText text={done.prompt} math={math} /></strong></p>
          {selection !== done.answer && <p className="example-miss">Tu respuesta: <span lang={language}><MathText text={done.options[selection]} math={math} /></span></p>}
          <p className="example-answer">{selection === done.answer && <Icon name="check" size={16}/>}<span>
            {selection !== done.answer && "Respuesta correcta: "}
            <span lang={language}><MathText text={done.options[done.answer]} math={math} /></span></span></p>
          <p><MathText text={done.explanation} math={math} /></p>
        </li>;
      })}
      {step && <li>
        <fieldset>
          <legend className="exercise-prompt"><span className="muted">Te toca</span><br/><MathText text={step.prompt} math={math} /></legend>
          <div className="answers">{step.options.map((option, index) =>
            <button className="answer" type="button" key={option} onClick={() => answer(index)}>
              <span className="answer-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
              <span lang={language}><MathText text={option} math={math} /></span>
            </button>)}</div>
        </fieldset>
      </li>}
    </ol>
  </section>;
}

function RulePoints({ section, math }: { section: Section; math: boolean }) {
  return <>
    <ol className="lesson-steps" role="list">
      {section.points.map(point => <li key={point}><span><MathText text={point} math={math} /></span></li>)}
    </ol>
    {section.quickTest && <p className="rule-quick-test"><strong>Truco rápido:</strong> <MathText text={section.quickTest} math={math} /></p>}
  </>;
}

function Explanation({ lesson, section }: { lesson: Lesson; section: Section }) {
  const math = lesson.area === "mat";
  const { intuition, contrast } = section;
  return <>
    {intuition && <p className="rule-intuition"><MathText text={intuition} math={math} /></p>}
    <RuleDiagram lesson={lesson.id} section={section.id} />
    <RulePoints section={section} math={math} />
    {contrast && <div className="rule-contrast" role="note" aria-label="Ojo con esta trampa">
      <h3>Ojo con esta trampa</h3>
      <div className="rule-contrast-grid">
        <div className="contrast-item contrast-wrong"><strong>Así no</strong><p><MathText text={contrast.wrong} math={math} /></p></div>
        <div className="contrast-item contrast-right"><strong>Así sí</strong><p><MathText text={contrast.right} math={math} /></p></div>
      </div>
      <p><strong>Por qué:</strong> <MathText text={contrast.why} math={math} /></p>
    </div>}
  </>;
}

/**
 * Guided exercise, then one exercise without help, then as many variations as the student wants.
 * After a missed mini-exam question (reinforce) it starts with a new exercise.
 */
function Practice({ lesson, section, state, mode, openId, reinforce = false, onAttempt, onFlag }: {
  lesson: Lesson; section: Section; state: StudyState; mode: "live" | "practice"; openId?: string; reinforce?: boolean;
  onAttempt: (attempt: Attempt) => void; onFlag: (id: string) => void;
}) {
  const math = lesson.area === "mat";
  const attempts = state.attempts.filter(attempt => attempt.skill === lesson.id && ["live", "practice"].includes(attempt.mode) &&
    attempt.selection !== undefined && attempt.selection >= 0);
  const latest = new Map([...attempts].sort((a, b) => a.at - b.at).map(attempt => [attempt.item, attempt]));
  const [guidedDone, setGuidedDone] = useState(latest.has(section.question.id) || latest.has(section.followUpQuestion.id));
  const [extra, setExtra] = useState<{ question: Question; round: number } | undefined>(() => {
    const question = reinforce ? sectionQuestion(lesson, section.id, state) : undefined;
    return question && { question, round: 1 };
  });
  const [extraDone, setExtraDone] = useState(false);
  const independent = latest.get(section.followUpQuestion.id);
  const [guidedMissed, setGuidedMissed] = useState(false);
  const showIndependent = guidedDone || openId === section.followUpQuestion.id;
  // The latest answer without help decides, also when it was one more exercise on another day.
  const ready = extra ? extraDone : independent !== undefined;
  const good = sectionStatuses(lesson, state.attempts).get(section.id) === "mastered";

  function more() {
    const question = sectionQuestion(lesson, section.id, state, extra?.question.id ?? section.followUpQuestion.id);
    if (!question) return;
    setExtra({ question, round: (extra?.round ?? 0) + 1 });
    setExtraDone(false);
    requestAnimationFrame(() => document.getElementById("practica-extra")?.scrollIntoView({ block: "start" }));
  }

  function card(question: Question, options: Partial<React.ComponentProps<typeof QuestionCard>>) {
    return <QuestionCard question={question} area={lesson.area} mode={mode} flagged={state.flagged.includes(question.id)}
      onFlag={() => onFlag(question.id)} onAttempt={onAttempt} {...options} />;
  }
  const rule = <RulePoints section={section} math={math} />;

  return <>
    {!reinforce && <><section className="practice-block" aria-labelledby="practica-guiada" id={section.question.id === openId ? "pregunta-marcada" : undefined} tabIndex={-1}>
      <h3 id="practica-guiada">1. Practica con ayuda</h3>
      {card(section.question, { previous: latest.get(section.question.id), secondTry: true, onDone: (_ready, correct) => { setGuidedDone(true); setGuidedMissed(!correct); } })}
    </section>
    {guidedMissed && !independent && <div className="practice-outcome" role="status">
      <p><strong>Vuelve a la regla antes de seguir.</strong> Busca en la explicación el paso que cambió tu respuesta.</p>
      <button type="button" className="button primary" onClick={() => {
        const title = document.getElementById("paso-titulo");
        title?.focus({ preventScroll: true });
        title?.scrollIntoView();
      }}>Leer la regla otra vez</button>
    </div>}
    {showIndependent ? <section className="practice-block" aria-labelledby="practica-sola"
      id={section.followUpQuestion.id === openId ? "pregunta-marcada" : undefined} tabIndex={-1}>
      <h3 id="practica-sola">2. Ahora sin ayuda</h3>
      {card(section.followUpQuestion, { previous: independent, help: rule })}
    </section> : <p className="practice-locked">2. Ahora sin ayuda <span className="muted">Se abre cuando respondas el primer ejercicio.</span></p>}</>}
    {extra && <section className="practice-block" aria-labelledby="practica-extra">
      <h3 id="practica-extra">{reinforce && extra.round === 1 ? "Ejercicio de refuerzo" : extra.question.difficulty === "base" ? "Otra parecida" : extra.question.difficulty === "exam" ? "Nivel examen" : "Reto"}</h3>
      <Fragment key={extra.round}>{card(extra.question, { help: rule, onDone: () => setExtraDone(true) })}</Fragment>
    </section>}
    {ready && <div className={`practice-outcome ${good ? "good" : ""}`} role="status">
      <p>{good ? <><strong>Ya puedes con esta regla.</strong> {reinforce ? "Corregiste el error del miniexamen." : "Sigue al próximo paso o sube la dificultad."}</>
        : <><strong>Todavía no.</strong> {!extra && independent?.correct ? "Fallaste o usaste ayuda en el último ejercicio de esta regla." : "Lee la explicación."} Resuelve otra antes de seguir.</>}</p>
      <button type="button" className={`button ${good ? "secondary" : "primary"}`} onClick={more}>{good ? "Practicar más" : "Resolver otra"}</button>
    </div>}
  </>;
}

export default function Workbook({ lesson, target, state, classRunning, onStartClass, onAttempt, onFlag, onClass, onPin, announce }: {
  lesson: Lesson; target?: string; state: StudyState; onAttempt: (attempt: Attempt) => void; onFlag: (id: string) => void;
  classRunning: boolean; onStartClass?: () => void; onClass: (record: ClassRecord) => Promise<boolean>;
  onPin: (id: string) => void; announce: (message: string) => void;
}) {
  const [minutes, setMinutes] = useState("");
  const [complete, setComplete] = useState(false);
  const [saving, setSaving] = useState(false);
  const manualRecordId = useRef<string | null>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [resume] = useState(() => nextLessonStep(lesson, state.attempts));
  const sections = guidedSections(lesson);
  const statuses = sectionStatuses(lesson, state.attempts);
  const mode = classRunning ? "live" : "practice";

  const decoded = target ? decodeURIComponent(target) : undefined;
  const questionId = decoded && !/^(?:paso-|refuerzo-|examen$|todo$)/.test(decoded) ? `${lesson.id}:${decoded}` : undefined;
  const guidedTarget = questionId && sections.find(item => [item.question.id, item.followUpQuestion.id].includes(questionId));
  const bankQuestion = questionId && !guidedTarget
    ? questions(lesson).find(item => item.id === questionId) ?? resolveQuestion(questionId) : undefined;
  const requestedStep = bankQuestion ? "pregunta" : guidedTarget ? guidedTarget.id
    : decoded?.startsWith("refuerzo-") ? decoded.slice(9) : decoded?.startsWith("paso-") ? decoded.slice(5) : decoded === "examen" || decoded === "todo" ? decoded : resume;
  // An old or mistyped link opens the step where the student left off.
  const stepName = ["pregunta", "examen", "todo"].includes(requestedStep) || sections.some(item => item.id === requestedStep) ? requestedStep : resume;
  const index = sections.findIndex(item => item.id === stepName);
  const section = sections[index];
  const bankSection = bankQuestion && sections.find(item => item.id === ruleOfQuestionId(bankQuestion.id));
  const lastMini = miniHistory(state.miniResults, lesson.id)[0];
  const reinforce = decoded?.startsWith("refuerzo-") ?? false;
  const missed = rulesToReinforce(lesson, state);
  // Errors before the correction on this page, so the number stays while the student practices.
  const [errorsAtStart] = useState(() => missed.find(item => item.rule === stepName)?.errors ?? 0);
  const nextMissed = sections.find(item => item.id === missed.find(entry => entry.rule !== stepName)?.rule);
  const pending = sections.filter(item => statuses.get(item.id) !== "mastered" && !missed.some(entry => entry.rule === item.id));

  useEffect(() => {
    if (!decoded) return;
    const frame = requestAnimationFrame(() => {
      const element = questionId ? document.getElementById("pregunta-marcada") : stepHeading.current;
      element?.focus({ preventScroll: true });
      (questionId ? element : document.getElementById("pasos"))?.scrollIntoView();
    });
    return () => cancelAnimationFrame(frame);
  }, [decoded, questionId]);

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

  const prerequisites = lesson.prerequisiteIds.flatMap(id => lessonById.get(id) ?? []);
  const steps = [
    ...sections.map(item => ({ id: item.id, title: item.title, href: sectionHref(lesson.id, item.id), status: statuses.get(item.id) as SectionStatus })),
    { id: "examen", title: "Miniexamen", href: lessonHref(lesson.id) + "/examen", status: (!lastMini ? "new" : miniBand(lastMini.correct, lastMini.answers.length) === "low" ? "reinforce" : "mastered") as SectionStatus },
  ];
  const nextStep = index >= 0 ? steps[index + 1] : undefined;
  const previousStep = stepName === "examen" ? steps[steps.length - 2] : index > 0 ? steps[index - 1] : undefined;

  return <>
    <header className="lesson-header">
      <a className="back-link" href={`#/temario/${lesson.area}`}>Temario</a>
      <AreaTag area={lesson.area} />
      <h1>{lesson.title}</h1>
      <p>{lesson.objective}</p>
      {onStartClass && <div className="row lesson-start">
        <button className="button primary" onClick={onStartClass}><Icon name="clock" size={17}/> Iniciar clase</button>
        <span className="muted">Mide tu tiempo. También puedes estudiar sin cronómetro.</span>
      </div>}
    </header>
    <div className="workbook-grid">
      <nav className="lesson-nav" id="pasos" aria-label="Pasos de la lección">
        <ol role="list">{steps.map((step, position) => {
          const current = step.id === stepName;
          const label = step.id === "examen" ? (lastMini ? `${lastMini.correct} de ${lastMini.answers.length} la última vez` : `${miniQuestionCount} preguntas`) : statusLabels[step.status];
          return <li key={step.id}><a href={step.href} aria-current={current ? "step" : undefined} data-status={step.status}>
            <span className="step-mark" aria-hidden="true">{step.status === "mastered" ? <Icon name="check" size={16}/>
              : step.status === "reinforce" ? <Icon name="repeat" size={15}/> : position + 1}</span>
            {step.status !== "new" && step.status !== "started" && <span className="step-number" aria-hidden="true">{position + 1}</span>}
            <span className="step-text"><strong>{step.title}</strong><small>{label}</small></span>
          </a></li>;
        })}</ol>
        <a className="text-link" href={lessonHref(lesson.id) + (stepName === "todo" ? "" : "/todo")}>
          {stepName === "todo" ? "Volver a los pasos" : "Leer toda la explicación"}</a>
      </nav>
      <div className="workbook-flow">
        {section && reinforce && <article className="worksheet" aria-labelledby="paso-titulo">
          <p className="step-count">Refuerzo del miniexamen</p>
          <h2 id="paso-titulo" ref={stepHeading} tabIndex={-1}>{section.title}</h2>
          <p className="reinforce-intro">{errorsAtStart > 0 && <>En el último miniexamen tuviste {errorCount(errorsAtStart)} en esta regla. </>}
            Resuelve un ejercicio nuevo sin ayuda. Si lo necesitas, <a href={sectionHref(lesson.id, section.id)}>lee la explicación completa</a>.</p>
          <Practice lesson={lesson} section={section} state={state} mode={mode} reinforce onAttempt={onAttempt} onFlag={onFlag} />
        </article>}
        {section && !reinforce && <article className="worksheet" aria-labelledby="paso-titulo">
          <p className="step-count">Paso {index + 1} de {steps.length}</p>
          <h2 id="paso-titulo" ref={stepHeading} tabIndex={-1}>{section.title}</h2>
          <Explanation lesson={lesson} section={section} />
          <WorkedExample example={section.example} area={lesson.area} />
          <Practice lesson={lesson} section={section} state={state} mode={mode} openId={questionId} onAttempt={onAttempt} onFlag={onFlag} />
        </article>}
        {stepName === "todo" && <article className="worksheet reading-view" aria-labelledby="paso-titulo">
          <h2 id="paso-titulo" ref={stepHeading} tabIndex={-1}>Toda la explicación</h2>
          {sections.map(item => <section key={item.id} aria-labelledby={`regla-${item.id}`}>
            <h3 className="reading-title" id={`regla-${item.id}`}>{item.title}</h3>
            <Explanation lesson={lesson} section={item} />
            <a className="text-link" href={sectionHref(lesson.id, item.id)}>Practicar esta regla</a>
          </section>)}
        </article>}
        {stepName === "examen" && <article className="worksheet mini-sheet" aria-labelledby="paso-titulo">
          <p className="step-count">Paso {steps.length} de {steps.length}</p>
          <h2 id="paso-titulo" ref={stepHeading} tabIndex={-1}>Miniexamen</h2>
          <p>{miniQuestionCount} preguntas que mezclan todas las reglas. Se guardan tu tiempo y tus aciertos.</p>
          {lastMini && <p className="muted">La última vez tuviste {lastMini.correct} de {lastMini.answers.length}.</p>}
          {pending.length + missed.length > 0 && <div className="mini-pending">
            <p><strong>Te conviene practicar antes:</strong></p>
            <ul className="plain-list">{missed.map(({ rule, errors }) => <li key={rule}><a href={reinforceHref(lesson.id, rule)}>{sections.find(item => item.id === rule)?.title}</a>
              <span className="muted">{errorCount(errors)} en el último miniexamen</span></li>)}
              {pending.map(item => <li key={item.id}><a href={sectionHref(lesson.id, item.id)}>{item.title}</a>
              <span className="muted">{statusLabels[statuses.get(item.id)!]}</span></li>)}</ul>
          </div>}
          <a className="button primary" href={miniHref(lesson.id)}>Hacer miniexamen</a>
        </article>}
        {bankQuestion && <section className="worksheet" id="pregunta-marcada" tabIndex={-1} aria-labelledby="bank-question-title">
          <h2 id="bank-question-title">Pregunta del banco</h2>
          <QuestionCard question={bankQuestion} area={lesson.area} mode={mode}
            previous={state.attempts.findLast(attempt => attempt.item === bankQuestion.id && attempt.selection !== undefined && attempt.selection >= 0 && ["live", "practice"].includes(attempt.mode))}
            flagged={state.flagged.includes(bankQuestion.id)} onFlag={() => onFlag(bankQuestion.id)} onAttempt={onAttempt} />
          {bankSection && <p>La regla está en <a href={sectionHref(lesson.id, bankSection.id)}>{bankSection.title}</a>.</p>}
        </section>}
        {reinforce && <div className="step-controls">
          <a className="button quiet" href={miniHref(lesson.id) + (lastMini ? "/resultado" : "")}><Icon name="back" size={17}/> Volver al miniexamen</a>
          {nextMissed && <a className={`button ${missed.some(entry => entry.rule === stepName) ? "secondary" : "primary"}`} href={reinforceHref(lesson.id, nextMissed.id)}>
            <span>Siguiente error: {nextMissed.title}</span> <Icon name="next" size={17}/></a>}
        </div>}
        {!reinforce && (previousStep || nextStep) && <div className="step-controls">
          {previousStep ? <a className="button quiet" href={previousStep.href}><Icon name="back" size={17}/> Anterior</a> : <span/>}
          {nextStep && <a className={`button ${section && statuses.get(section.id) === "mastered" ? "primary" : "secondary"}`} href={nextStep.href}>
            <span>Siguiente: {nextStep.title}</span> <Icon name="next" size={17}/></a>}
        </div>}
      </div>
      <aside className="lesson-extras" aria-label="Más sobre la lección">
        {prerequisites.length > 0 && <p className="muted">Temas previos: {prerequisites.map((entry, position) =>
          <span key={entry.id}>{position > 0 && ", "}<a href={lessonHref(entry.id)}>{entry.title}</a></span>)}</p>}
        <details className="rail-panel">
          <summary>Guía para quien te acompaña</summary>
          <p className="muted">Sesión modelo de 60 minutos.</p>
          <ol className="class-agenda" role="list">{agenda.map(([name, time, note]) =>
            <li key={name}><span className="agenda-time">{time} min</span><div><strong>{name}</strong><p>{note}</p></div></li>)}</ol>
        </details>
        <details className="rail-panel">
          <summary>Más opciones</summary>
          <div className="lesson-options">
            <button className="button secondary" onClick={copyLink}><Icon name="link" size={16}/> Copiar enlace</button>
            <button className="button secondary" onClick={() => onPin(state.pinned === lesson.id ? "" : lesson.id)}>
              {state.pinned === lesson.id ? "Quitar de la clase de hoy" : "Fijar como clase de hoy"}
            </button>
            {onStartClass && <form onSubmit={event => void logClass(event)}>
              <fieldset className="log-class" disabled={saving}>
                <legend>Registrar tiempo manual</legend>
                <label>Minutos <input type="number" min="1" max="180" required value={minutes} onChange={event => setMinutes(event.target.value)} /></label>
                <label className="check-label"><input type="checkbox" checked={complete} onChange={event => setComplete(event.target.checked)} /> Terminé esta clase</label>
                <button className="button secondary">Guardar tiempo</button>
              </fieldset>
            </form>}
          </div>
        </details>
        <p className="source-note">{lesson.source}</p>
      </aside>
    </div>
  </>;
}
