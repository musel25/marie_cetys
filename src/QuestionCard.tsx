import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { Icon } from "./ui";
import { MathText } from "./MathText";
import { studyDay } from "./study";
import type { Attempt, Lesson, Mode, Question } from "./types";

export function OrderDiagram({ step = 0, preview = false }: { step?: number; preview?: boolean }) {
  const symbols = preview ? ["A", "", "C", "D"] : step < 2 ? ["", "", "", ""] : ["T", "P", "M", "R"];
  return <figure className="order-diagram" aria-label={symbols.map(s => s || "casilla vacía").join(", ")}>
    <div className="diagram-tiles" aria-hidden="true">{symbols.map((symbol, index) =>
      <span key={index} className={`diagram-tile ${symbol === "P" || (preview && !symbol) ? "tile-highlight" : ""}`}>{symbol || "·"}</span>,
    )}</div>
    <figcaption>{preview ? "Una casilla por letra" : step === 0 ? "Dibuja cuatro casillas" : step === 1 ? "Orden provisional: T–M–R" : "P queda entre T y M"}</figcaption>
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

export function AnswerOptions({ options, selection, answer, revealed, lang, math = false, onSelect }: {
  options: string[]; selection: number | null; answer: number; revealed: boolean;
  lang?: string; math?: boolean; onSelect: (index: number) => void;
}) {
  const group = useId();
  return <div className="answers">{options.map((option, index) => (
    <label className="answer" key={option} data-correct={revealed && index === answer}
      data-wrong={revealed && selection === index && index !== answer}>
      <input type="radio" name={group} required checked={selection === index} onChange={() => onSelect(index)} />
      <span className="answer-letter" aria-hidden="true">{String.fromCharCode(65 + index)}</span>
      <span lang={lang}><MathText text={option} math={math} /></span>
    </label>
  ))}</div>;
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
          <span><MathText text={option} math={math} />{selection === index && <span className="sr-only" lang="es"> (Tu respuesta)</span>}</span>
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

export function QuestionCard({ question, mode, area, flagged, previous, onFlag, onAttempt, timeInClass = false }: {
  question: Question; mode: Exclude<Mode, "exam" | "review">; area: Lesson["area"]; flagged: boolean;
  previous?: Attempt;
  timeInClass?: boolean;
  onFlag: () => void; onAttempt: (attempt: Attempt) => void;
}) {
  const [selection, setSelection] = useState<number | null>(previous?.selection ?? null);
  const [hinted, setHinted] = useState(false);
  const [guessed, setGuessed] = useState(false);
  const [submitted, setSubmitted] = useState(previous?.selection !== undefined);
  const prompt = useRef<HTMLLegendElement>(null);
  const answered = useRef(previous?.selection !== undefined);
  const focusOnFeedback = useRef(false);
  const nextFeedback = useRef<HTMLDivElement>(null);
  const timedSeparately = mode !== "live" && !timeInClass;
  const takeElapsed = useQuestionTime(prompt, question.id, timedSeparately && !submitted);
  useEffect(() => {
    if (submitted && focusOnFeedback.current) {
      nextFeedback.current?.focus();
      focusOnFeedback.current = false;
    }
  }, [submitted]);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (selection === null || answered.current) return;
    answered.current = true;
    focusOnFeedback.current = true;
    const at = Date.now();
    const elapsed = takeElapsed();
    onAttempt({
      id: crypto.randomUUID(), at, day: studyDay(new Date(at)), item: question.id, skill: question.skill,
      correct: selection === question.answer, help: hinted || guessed, selection,
      seconds: timedSeparately || elapsed > 0 ? Math.max(1, Math.min(300, Math.round(elapsed / 1000))) : 0,
      mode,
    });
    setSubmitted(true);
  }
  function retry() {
    answered.current = false;
    takeElapsed();
    setSelection(null);
    setHinted(false);
    setGuessed(false);
    setSubmitted(false);
    requestAnimationFrame(() => prompt.current?.focus());
  }
  return <form className="exercise" onSubmit={submit}>
    <fieldset disabled={submitted}>
      <legend ref={prompt} tabIndex={-1} className="exercise-prompt" lang={area === "en" ? "en" : undefined}><MathText text={questionText(question.prompt)} math={area === "mat"} /></legend>
      <QuestionVisual prompt={question.prompt} />
      <AnswerOptions options={question.options} answer={question.answer} selection={selection} revealed={submitted}
        lang={area === "en" ? "en" : undefined} math={area === "mat"} onSelect={setSelection} />
    </fieldset>
    <div className="feedback-region" aria-live="polite">
      {submitted && <div tabIndex={-1} ref={nextFeedback} className={`feedback ${selection === question.answer ? "correct" : "wrong"}`}>
        <strong>{selection === question.answer ? "Correcto" : `Respuesta correcta: ${String.fromCharCode(65 + question.answer)}`}</strong>
        <p><MathText text={question.explanation} math={area === "mat"} /></p>
      </div>}
    </div>
    {!submitted && <>
      {hinted && <p className="hint"><MathText text={question.hint} math={area === "mat"} /></p>}
      <div className="row question-actions">
        <button className="button primary" disabled={selection === null}>Comprobar</button>
        {!hinted && <button type="button" className="button secondary" onClick={() => setHinted(true)}>Ver pista</button>}
        <label className="check-label"><input type="checkbox" checked={guessed} onChange={event => setGuessed(event.target.checked)} /> Estoy adivinando</label>
      </div>
    </>}
    {submitted && <button type="button" className="button secondary retry-question" onClick={retry}>Volver a intentar</button>}
    <button type="button" className="flag-button" aria-pressed={flagged} onClick={onFlag}><Icon name="flag" size={15} />{flagged ? "Duda guardada" : "Guardar duda"}</button>
  </form>;
}
