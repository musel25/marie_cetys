import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Icon } from "./ui";
import { MathText } from "./MathText";
import { studyDay } from "./study";
import type { Attempt, Lesson, Mode, Question } from "./types";

export function OrderDiagram({ step = 0 }: { step?: number }) {
  const symbols = step < 2 ? ["", "", "", ""] : ["T", "P", "M", "R"];
  return <figure className="order-diagram" aria-label={symbols.map(s => s || "casilla vacía").join(", ")}>
    <div className="diagram-tiles" aria-hidden="true">{symbols.map((symbol, index) =>
      <span key={index} className={`diagram-tile ${symbol === "P" ? "tile-highlight" : ""}`}>{symbol || "·"}</span>,
    )}</div>
    <figcaption>{step === 0 ? "Dibuja cuatro casillas" : step === 1 ? "Orden provisional: T–M–R" : "P queda entre T y M"}</figcaption>
  </figure>;
}

const vennPrefix = "Sectores del diagrama.";

function readMatrix(prompt: string) {
  const lines = prompt.trimEnd().split("\n");
  const firstRow = lines.findIndex(line => line.includes(" | "));
  if (firstRow < 1) return null;
  const rows = lines.slice(firstRow).map(line => line.split(" | ").map(cell => cell.trim()));
  const columns = rows[0].length;
  if (rows.length < 2 || rows.some(row => row.length !== columns || row.some(cell => !cell))) return null;
  return { text: lines.slice(0, firstRow).join("\n").trimEnd(), rows, columns };
}

export function questionText(prompt: string) {
  if (prompt.startsWith(vennPrefix)) return prompt.slice(prompt.indexOf("\n") + 1);
  return readMatrix(prompt)?.text ?? prompt;
}

export function QuestionVisual({ prompt }: { prompt: string }) {
  const matrix = readMatrix(prompt);
  if (matrix) return <table className="question-matrix">
    <caption className="sr-only">Matriz de {matrix.rows.length} filas y {matrix.columns} columnas</caption>
    <tbody>{matrix.rows.map((row, rowIndex) => <tr key={rowIndex}>
      {row.map((cell, columnIndex) => <td key={columnIndex}
        aria-label={/^_+$/.test(cell) ? "Casilla por completar" : undefined}>{cell}</td>)}
    </tr>)}</tbody>
  </table>;
  if (!prompt.startsWith(vennPrefix)) return null;
  const alt = prompt.slice(0, prompt.indexOf("\n"));
  return <div className="venn-diagram" role="img" aria-label={alt}>
    <div aria-hidden="true" className="venn-circle venn-a" />
    <div aria-hidden="true" className="venn-circle venn-b" />
    <div aria-hidden="true" className="venn-circle venn-c" />
    {["A", "B", "C", "1", "2", "3", "4", "5", "6", "7"].map(label =>
      <span aria-hidden="true" key={label} data-venn-label={label}>{label}</span>,
    )}
  </div>;
}

/** Says in words what the color of an answered option means. */
function AnswerTag({ chosen, correct, first = false }: { chosen: boolean; correct: boolean; first?: boolean }) {
  if (!chosen && !correct) return null;
  return <span className="answer-tag" lang="es"> {chosen && correct ? "Tu respuesta, correcta" : first ? "Primer intento" : chosen ? "Tu respuesta" : "Correcta"}</span>;
}

export function AnswerOptions({ options, selection, answer, revealed, lang, math = false, discarded, onSelect }: {
  options: string[]; selection: number | null; answer: number; revealed: boolean;
  lang?: string; math?: boolean; discarded?: number; onSelect: (index: number) => void;
}) {
  const group = useId();
  return <div className="answers">{options.map((option, index) => {
    const wrong = index === discarded || (revealed && selection === index && index !== answer);
    return <label className="answer" key={option} data-correct={revealed && index === answer} data-wrong={wrong}>
      <input type="radio" name={group} required checked={selection === index} disabled={index === discarded} onChange={() => onSelect(index)} />
      <span className="answer-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
      <span className="answer-text"><span lang={lang}><MathText text={option} math={math} /></span>
        {(revealed || wrong) && <AnswerTag chosen={wrong || selection === index} correct={revealed && index === answer} first={index === discarded} />}</span>
    </label>;
  })}</div>;
}

export function FirstAnswerQuestion({ question, selection, lang, math = false, disabled, promptRef, paceNote, retryNote, explanation, onSelect }: {
  question: Question; selection: number | null; lang?: string; math?: boolean; disabled?: boolean;
  promptRef?: RefObject<HTMLLegendElement | null>; paceNote?: string; retryNote?: string; explanation?: string;
  onSelect: (index: number) => void;
}) {
  const answered = selection !== null;
  const correct = selection === question.answer;
  return <>
    <fieldset lang={lang} disabled={disabled || answered}>
      <legend ref={promptRef} className="exercise-prompt"><MathText text={questionText(question.prompt)} math={math} /></legend>
      <QuestionVisual prompt={question.prompt} />
      <div className="answers">
        {question.options.map((option, index) => <button type="button" className="answer" key={option}
          data-correct={answered && index === question.answer} data-wrong={selection === index && !correct}
          onClick={() => onSelect(index)}>
          <span className="answer-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
          <span className="answer-text"><span><MathText text={option} math={math} /></span>
            {answered && <AnswerTag chosen={selection === index} correct={index === question.answer} />}</span>
        </button>)}
      </div>
    </fieldset>
    <div role="status">
      {answered && <div className={`feedback answer-feedback ${correct ? "correct" : "wrong"}`}>
        <strong>{correct ? "Correcto" : "Incorrecto"}</strong>
        {!correct && <p>Respuesta correcta: <span lang={lang}><MathText text={question.options[question.answer]} math={math} /></span></p>}
        {explanation && !correct && <p><MathText text={explanation} math={math} /></p>}
        {paceNote && <p className="muted">{paceNote}</p>}
        {retryNote && !correct && <p className="muted">{retryNote}</p>}
      </div>}
    </div>
  </>;
}

export function useQuestionTime(prompt: RefObject<HTMLLegendElement | null>, questionId: string | undefined, active: boolean) {
  const time = useRef({ questionId, activeSince: 0, elapsed: 0, visible: false });
  useEffect(() => {
    if (time.current.questionId !== questionId) time.current = { questionId, activeSince: 0, elapsed: 0, visible: false };
    if (!prompt.current || !active) return;
    const tracker = time.current;
    function updateClock() {
      const now = performance.now();
      if (tracker.visible && document.visibilityState === "visible") {
        if (!tracker.activeSince) tracker.activeSince = now;
      } else if (tracker.activeSince) {
        tracker.elapsed += now - tracker.activeSince;
        tracker.activeSince = 0;
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      tracker.visible = entry.isIntersecting;
      updateClock();
    }, { threshold: 0.25 });
    observer.observe(prompt.current);
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateClock);
      tracker.visible = false;
      updateClock();
    };
  }, [active, prompt, questionId]);
  return () => {
    const tracker = time.current;
    const now = performance.now();
    const elapsed = tracker.elapsed + (tracker.activeSince ? now - tracker.activeSince : 0);
    tracker.elapsed = 0;
    if (tracker.activeSince) tracker.activeSince = now;
    return elapsed;
  };
}

export function QuestionCard({ question, mode, area, flagged, previous, secondTry = false, help, onDone, onFlag, onAttempt }: {
  question: Question; mode: Exclude<Mode, "exam" | "review">; area: Lesson["area"]; flagged: boolean;
  previous?: Attempt;
  /** A wrong first answer shows the hint and gives one more try. Only the first answer is saved. */
  secondTry?: boolean;
  /** Replaces the hint. Opening it counts as help. */
  help?: ReactNode;
  /** ready: correct at the first try and without help. correct: the last answer was right. */
  onDone?: (ready: boolean, correct: boolean) => void;
  onFlag: () => void; onAttempt: (attempt: Attempt) => void;
}) {
  const [answeredBefore] = useState(previous?.selection !== undefined);
  // Only the first answer is saved, so a saved miss with a second try shows as the first attempt.
  const savedMiss = secondTry && previous && !previous.correct ? previous.selection : undefined;
  const [selection, setSelection] = useState<number | null>(savedMiss === undefined ? previous?.selection ?? null : null);
  const [firstMiss, setFirstMiss] = useState<number | undefined>(savedMiss);
  const [hinted, setHinted] = useState(false);
  const [guessed, setGuessed] = useState(false);
  const [submitted, setSubmitted] = useState(answeredBefore);
  const prompt = useRef<HTMLLegendElement>(null);
  const answered = useRef(answeredBefore);
  const focusOnFeedback = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const takeElapsed = useQuestionTime(prompt, question.id, mode !== "live" && !submitted && firstMiss === undefined);
  const correct = selection === question.answer;
  const math = area === "mat";
  const lang = area === "en" ? "en" : undefined;
  const canRetry = answeredBefore || (!secondTry && !help);
  useEffect(() => {
    if (focusOnFeedback.current) {
      // After a first miss the next action is another answer, so the keyboard goes back to the options.
      const option = submitted ? null : feedback.current?.closest("form")?.querySelector<HTMLInputElement>("input[type=radio]:enabled");
      if (option) option.focus({ preventScroll: true });
      else feedback.current?.focus();
      feedback.current?.scrollIntoView({ block: "nearest" });
      focusOnFeedback.current = false;
    }
  }, [submitted, firstMiss]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (selection === null || answered.current) return;
    focusOnFeedback.current = true;
    if (firstMiss === undefined) {
      const at = Date.now();
      const elapsed = takeElapsed();
      onAttempt({
        id: crypto.randomUUID(), at, day: studyDay(new Date(at)), item: question.id, skill: question.skill,
        correct, help: hinted || guessed, selection,
        seconds: mode !== "live" || elapsed > 0 ? Math.max(1, Math.min(300, Math.round(elapsed / 1000))) : 0,
        mode,
      });
      if (secondTry && !correct) {
        setFirstMiss(selection);
        setSelection(null);
        setHinted(true);
        return;
      }
    }
    answered.current = true;
    setSubmitted(true);
    onDone?.(correct && firstMiss === undefined && !hinted && !guessed, correct);
  }

  function retry() {
    answered.current = false;
    takeElapsed();
    setSelection(null);
    setFirstMiss(undefined);
    setHinted(false);
    setGuessed(false);
    setSubmitted(false);
    requestAnimationFrame(() => prompt.current?.focus());
  }

  return <form className="exercise" onSubmit={submit}>
    <fieldset disabled={submitted}>
      <legend ref={prompt} tabIndex={-1} className="exercise-prompt" lang={lang}><MathText text={questionText(question.prompt)} math={math} /></legend>
      <QuestionVisual prompt={question.prompt} />
      <AnswerOptions options={question.options} answer={question.answer} selection={selection} revealed={submitted}
        discarded={firstMiss} lang={lang} math={math} onSelect={setSelection} />
    </fieldset>
    <div className="feedback-region" aria-live="polite">
      {submitted && <div tabIndex={-1} ref={feedback} className={`feedback ${correct ? "correct" : "wrong"}`}>
        <strong>{selection === null ? `La respuesta correcta es ${String.fromCharCode(65 + question.answer)}` : correct ? firstMiss === undefined ? "Correcto" : "Correcto en el segundo intento" : `Respuesta correcta: ${String.fromCharCode(65 + question.answer)}`}</strong>
        <p><MathText text={question.explanation} math={math} /></p>
      </div>}
      {!submitted && firstMiss !== undefined && <div tabIndex={-1} ref={feedback} className="feedback wrong">
        <strong>Todavía no. Lee la pista y prueba otra vez.</strong>
      </div>}
    </div>
    {!submitted && <>
      {hinted && !help && <p className="hint"><strong>Pista:</strong> <MathText text={question.hint} math={math} /></p>}
      {hinted && help && <div className="hint">{help}</div>}
      <div className="row question-actions">
        <button className="button primary" disabled={selection === null}>Comprobar</button>
        {!hinted && <button type="button" className="button secondary" onClick={() => setHinted(true)}>{help ? "Ver la regla" : "Ver pista"}</button>}
        {firstMiss === undefined && <label className="check-label"><input type="checkbox" checked={guessed} onChange={event => setGuessed(event.target.checked)} /> Estoy adivinando</label>}
      </div>
    </>}
    <div className="row exercise-footer">
      {submitted && canRetry && <button type="button" className="button secondary retry-question" onClick={retry}>Volver a intentar</button>}
      <button type="button" className="flag-button" aria-pressed={flagged} onClick={onFlag}><Icon name="flag" size={15} />{flagged ? "Duda guardada" : "Guardar duda"}</button>
    </div>
  </form>;
}
