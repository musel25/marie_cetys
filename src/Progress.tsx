import { useState } from "react";
import { areaOrder, areas, curriculum, lessonById } from "./content";
import { questionLabel, resolveQuestion } from "./content/bank";
import { addDays, dateLabel, paceSummary, periodStart, summary } from "./study";
import { duration, elapsedTime, Icon, miniHref, PageHeading, lessonHref, questionHref } from "./ui";
import { questionText } from "./QuestionCard";
import { MathText } from "./MathText";
import type { Period, StudyState } from "./types";

const periods = { day: "Día", week: "Semana", month: "Mes" };

function shiftPeriod(day: string, period: Period, delta: number) {
  if (period === "day") return addDays(day, delta);
  if (period === "week") return addDays(day, delta * 7);
  const value = new Date(day + "T12:00:00Z");
  value.setUTCMonth(value.getUTCMonth() + delta);
  return value.toISOString().slice(0, 10);
}

const shortDay = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
function weekLabel(from: string, to: string) { return `${Number(from.slice(-2))} al ${shortDay.format(new Date(to + "T12:00:00Z"))}`; }

export default function Progress({ state, today, onFlag }: { state: StudyState; today: string; onFlag: (id: string) => void }) {
  const [period, setPeriod] = useState<Period>("week");
  const [selected, setSelected] = useState(today);
  const first = periodStart(selected, period);
  const last = addDays(shiftPeriod(first, period, 1), -1);
  const results = summary(state, first, last);
  const pace = paceSummary(state, first, last);
  const minis = [...results.miniResults].sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  const miniCount = minis.reduce((sum, item) => sum + item.answers.length, 0);
  const miniCorrect = minis.reduce((sum, item) => sum + item.correct, 0);
  const totalQuestions = results.attempts.length + miniCount;
  const correct = results.correct + miniCorrect;
  const minutes = results.classMinutes + Math.round(results.seconds / 60);
  const completed = new Set(state.classes.filter(entry => entry.complete).map(entry => entry.skill)).size;
  const slowBySkill = new Map(pace.slowTopics.map(entry => [entry.skill, entry]));
  const mistakeCounts = new Map<string, number>();
  for (const attempt of results.attempts) if (!attempt.correct || attempt.help) {
    mistakeCounts.set(attempt.skill, (mistakeCounts.get(attempt.skill) ?? 0) + 1);
  }
  for (const mini of minis) if (mini.correct < mini.answers.length) {
    mistakeCounts.set(mini.skill, (mistakeCounts.get(mini.skill) ?? 0) + mini.answers.length - mini.correct);
  }
  const revisitIds = new Set([...mistakeCounts.keys(), ...slowBySkill.keys()]);
  const revisit = [...revisitIds]
    .map(skill => ({
      skill,
      errors: mistakeCounts.get(skill) ?? 0,
      slow: slowBySkill.get(skill),
    }))
    .sort((a, b) => (b.errors * 2 + (b.slow ? b.slow.ratio : 0)) - (a.errors * 2 + (a.slow ? a.slow.ratio : 0)))
    .slice(0, 6);
  const flagged = state.flagged.flatMap(id => {
    const lesson = lessonById.get(id.split(":")[0]);
    const question = resolveQuestion(id);
    return lesson && question ? [{ question, lesson, label: questionLabel(id) }] : [];
  });

  const bars = period === "day" ? [] : Array.from({ length: period === "week" ? 7 : 5 }, (_, index) => {
    const from = addDays(first, period === "week" ? index : index * 7);
    const to = period === "week" ? from : addDays(from, 6) > last ? last : addDays(from, 6);
    const data = summary(state, from, to);
    return { from, to, minutes: data.classMinutes + Math.round(data.seconds / 60) };
  }).filter(bar => bar.from <= last);

  return <>
    <PageHeading title="Progreso" description="Consulta tu tiempo, tus resultados y las dudas para la siguiente clase." />
    <div className="progress-controls">
      <div className="segmented" aria-label="Periodo">{Object.entries(periods).map(([key, label]) =>
        <button key={key} aria-pressed={period === key} onClick={() => { setPeriod(key as Period); setSelected(today); }}>{label}</button>,
      )}</div>
      <div className="row range-controls">
        <button className="button secondary" aria-label="Periodo anterior" onClick={() => setSelected(shiftPeriod(first, period, -1))}><Icon name="back" size={18}/></button>
        <span>{dateLabel(first)}{first !== last ? ` a ${dateLabel(last)}` : ""}</span>
        <button className="button secondary" disabled={first >= periodStart(today, period)} onClick={() => setSelected(shiftPeriod(first, period, 1))} aria-label="Periodo siguiente"><Icon name="next" size={18}/></button>
      </div>
    </div>
    <div className="metric-grid">
      <div className="metric"><span>Tiempo de estudio</span><strong>{duration(minutes, results.seconds > 0)}</strong><span>{duration(results.classMinutes)} de clase · {results.activeDays} {results.activeDays === 1 ? "día activo" : "días activos"}</span></div>
      <div className="metric"><span>Preguntas resueltas</span><strong>{totalQuestions}</strong><span>{correct} {correct === 1 ? "correcta" : "correctas"}</span></div>
      <div className="metric"><span>Porcentaje de aciertos</span><strong>{totalQuestions ? Math.round(100 * correct / totalQuestions) + "%" : "—"}</strong><span>{pace.timedQuestions ? `${Math.round(100 * pace.onPaceCorrect / pace.timedQuestions)}% a ritmo de examen` : "En el periodo"}</span></div>
      <div className="metric"><span>Clases completadas</span><strong>{results.complete}</strong><span>{completed} de {curriculum.length} en total</span></div>
    </div>
    <div className="progress-grid">
      {bars.length > 0 && <section className="panel">
        <h2>Tiempo por {period === "week" ? "día" : "semana"}</h2>
        <div className="bar-chart">
          {bars.map(bar => <div className="bar-row" key={bar.from}>
            <span>{period === "month" ? weekLabel(bar.from, bar.to) : dateLabel(bar.from)}</span>
            <meter aria-label={period === "month" ? weekLabel(bar.from, bar.to) : dateLabel(bar.from)} value={bar.minutes} max={Math.max(60, ...bars.map(entry => entry.minutes))} />
            <strong>{duration(bar.minutes)}</strong>
          </div>)}
        </div>
      </section>}
      <section className="panel">
        <h2>Resultados por área</h2>
        <div className="stat-list">
          {areaOrder.map(area => {
            const matching = results.attempts.filter(attempt => lessonById.get(attempt.skill)?.area === area);
            const matchingMinis = minis.filter(item => lessonById.get(item.skill)?.area === area);
            const count = matching.length + matchingMinis.reduce((sum, item) => sum + item.answers.length, 0);
            const right = matching.filter(attempt => attempt.correct).length + matchingMinis.reduce((sum, item) => sum + item.correct, 0);
            return <div key={area}><span>{areas[area].title}</span>{count ? <strong>{right} de {count} correctas</strong> : <span className="muted">Sin práctica</span>}</div>;
          })}
        </div>
      </section>
      <section className="panel">
        <h2>Temas para retomar</h2>
        {revisit.length === 0 ? <p className="muted">Aquí verás los temas con errores, ayuda o ritmo lento.</p> :
          <ul className="plain-list">{revisit.map(({ skill, errors, slow }) => {
            const notes = [
              errors > 0 ? `${errors} ${errors === 1 ? "error" : "errores"}` : "",
              slow ? `Lento · ${slow.avgSeconds} s (meta ${slow.targetSeconds} s)` : "",
            ].filter(Boolean).join(" · ");
            return <li key={skill}><div><a href={lessonHref(skill)}>{lessonById.get(skill)?.title ?? skill}</a><p>{notes}</p></div></li>;
          })}</ul>}
      </section>
      <section className="panel">
        <h2><Icon name="flag" size={20}/> Dudas guardadas</h2>
        {!flagged.length ? <p className="muted">Guarda un ejercicio para comentarlo durante la clase.</p> :
          <ul className="plain-list">{flagged.map(({ question, lesson, label }) => <li key={question.id}>
            <div><a href={questionHref(question.id)}>{lesson.title} · {label}</a><p className="excerpt"><MathText text={questionText(question.prompt)} math={lesson.area === "mat"} /></p></div>
            <button className="button quiet" onClick={() => onFlag(question.id)} aria-label={`Quitar duda de ${lesson.title}`}>Quitar</button>
          </li>)}</ul>}
      </section>
    </div>
    <section className="panel mini-history" aria-labelledby="mini-history-title">
      <h2 id="mini-history-title">Miniexámenes</h2>
      {minis.length === 0 ? <p className="muted">Aquí verás el tiempo y los aciertos de tus miniexámenes.</p> :
        <ul className="plain-list">{minis.map(item => <li key={item.id}>
          <div><a href={miniHref(item.skill)}>{lessonById.get(item.skill)?.title ?? item.skill}</a><p>{dateLabel(item.day)}</p></div>
          <div className="mini-history-result"><strong>{elapsedTime(item.seconds)}</strong><span>{item.correct} de {item.answers.length}</span></div>
        </li>)}</ul>}
    </section>
  </>;
}
