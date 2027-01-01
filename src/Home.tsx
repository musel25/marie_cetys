import { areaOrder, areas, byArea, curriculum, lessonById, miniQuestionCount } from "./content";
import { completionRecord, sectionStatuses } from "./lessonProgress";
import { addDays, classPlan, dateLabel, miniHistory, periodStart, studyMinutes, summary, targetSecondsForSkill, type ReviewBacklog } from "./study";
import type { ClassRecord, StudyState } from "./types";
import { AreaTag, duration, Icon, lessonHref, miniHref, PageHeading } from "./ui";

type Step = { title: string; detail: string; href: string; state: "done" | "todo" | "none" };

const dayNames = ["L", "M", "X", "J", "V", "S", "D"];

export default function Home({ state, today, backlog, timedSkill, onStartClass, onComplete }: {
  state: StudyState; today: string; backlog: ReviewBacklog;
  /** The lesson of the class that is running now. */
  timedSkill?: string;
  onStartClass: (skill: string) => void; onComplete: (record: ClassRecord) => Promise<boolean>;
}) {
  const slot = classPlan(curriculum, state, today).slots[0];
  const planned = slot ? lessonById.get(slot.lessons[0]) : undefined;
  const finished = state.classes.findLast(record => record.day === today && record.complete);
  const finishedLesson = finished && !timedSkill && !state.pinned ? lessonById.get(finished.skill) : undefined;
  const lesson = (timedSkill ? lessonById.get(timedSkill) : undefined) ?? lessonById.get(state.pinned) ?? finishedLesson ?? planned;
  const completed = new Set(state.classes.filter(record => record.complete).map(record => record.skill));
  const day = summary(state, today, today);
  const answeredToday = day.attempts.length + day.miniResults.reduce((sum, result) => sum + result.answers.length, 0);
  const correctToday = day.correct + day.miniResults.reduce((sum, result) => sum + result.correct, 0);
  const minutesToday = day.classMinutes + Math.round(day.seconds / 60);

  const review: Step = backlog.totalPending > 0
    ? { title: "Repaso", detail: `${backlog.totalPending} ${backlog.totalPending === 1 ? "pregunta" : "preguntas"} para hoy`, href: timedSkill ? "#/repaso/clase" : "#/repaso", state: "todo" }
    : backlog.answeredToday > 0
      ? { title: "Repaso", detail: `Hecho. ${backlog.answeredToday} ${backlog.answeredToday === 1 ? "pregunta" : "preguntas"}`, href: "#/repaso", state: "done" }
      : { title: "Repaso", detail: "Hoy no tienes nada pendiente", href: "#/repaso", state: "none" };
  const mini = lesson && miniHistory(state.miniResults, lesson.id)[0];
  const steps: Step[] = [review];
  if (lesson) {
    const statuses = [...sectionStatuses(lesson, state.attempts).values()];
    const practiced = statuses.filter(status => status === "mastered" || status === "reinforce").length;
    const done = practiced === statuses.length || lesson === finishedLesson;
    steps.push({
      title: "Lección", href: lessonHref(lesson.id), state: done ? "done" : "todo",
      detail: done ? "Hecha" : practiced > 0 ? `${practiced} de ${statuses.length} reglas practicadas` : `${statuses.length} reglas con ejemplo y práctica`,
    }, {
      title: "Miniexamen", href: miniHref(lesson.id), state: mini ? "done" : "todo",
      detail: mini ? `${mini.correct} de ${mini.answers.length} correctas`
        : `${miniQuestionCount} preguntas, unos ${Math.ceil(miniQuestionCount * targetSecondsForSkill(lesson.id) / 60)} min`,
    });
  }
  const next = steps.find(step => step.state === "todo");
  const dayDone = !!finishedLesson && review.state !== "todo";

  const first = periodStart(today, "week");
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(first, index);
    const data = summary(state, date, date);
    const counts = date >= state.settings.start && (!state.settings.exam || date < state.settings.exam);
    return { date, minutes: data.classMinutes + Math.round(data.seconds / 60), goal: counts ? studyMinutes(date, state.settings) : 0 };
  });
  const usedMinutes = week.reduce((sum, entry) => sum + entry.minutes, 0);
  const goalMinutes = week.reduce((sum, entry) => sum + entry.goal, 0);
  const later = slot && slot.day > today && !state.pinned && !timedSkill ? dateLabel(slot.day, "long") : undefined;

  return <>
    <div className="home-top"><PageHeading title="Hoy" /><time dateTime={today}>{dateLabel(today, "long")}</time></div>
    <section className="hero" aria-labelledby="clase-de-hoy">
      <div className="hero-copy">
        {lesson && <AreaTag area={lesson.area} />}
        {dayDone ? <>
          <h2 id="clase-de-hoy">Terminaste lo de hoy</h2>
          <dl className="day-facts">
            <div><dt>Tiempo</dt><dd>{duration(minutesToday, day.seconds > 0)}</dd></div>
            <div><dt>Preguntas</dt><dd>{answeredToday}</dd></div>
            {answeredToday > 0 && <div><dt>Aciertos</dt><dd>{Math.round(100 * correctToday / answeredToday)}%</dd></div>}
          </dl>
          {planned && <p>Sigue <strong>{planned.title}</strong>, {later ?? "cuando quieras"}.</p>}
          {planned && <a className="button hero-secondary" href={lessonHref(planned.id)}>Adelantar la siguiente lección</a>}
        </> : lesson ? <>
          <h2 id="clase-de-hoy">{lesson.title}</h2>
          <p>{lesson.objective}</p>
          {later && !finishedLesson && <p className="hero-later">Hoy no tienes clase. Esta toca el {later}.</p>}
          {timedSkill ? <div className="row">{next && <a className="button hero-button" href={next.href}>Continuar con {next.title === "Lección" ? "la lección" : `el ${next.title.toLowerCase()}`}</a>}</div>
            : next && !finishedLesson ? <>
              <div className="row">
                <button className="button hero-button" onClick={() => onStartClass(lesson.id)}>Iniciar clase</button>
                <a className="button hero-secondary" href={next.href}>Estudiar sin cronómetro</a>
              </div>
              <p className="hero-note">«Iniciar clase» pone en marcha el cronómetro{review.state === "todo" ? " y abre el repaso" : " y abre la lección"}.</p>
            </> : next ? <a className="button hero-button" href={next.href}>Hacer el repaso</a>
              : mini && <button className="button hero-button" onClick={() => void onComplete(completionRecord(mini))}>Marcar la lección como terminada</button>}
        </> : <>
          <h2 id="clase-de-hoy">{completed.size >= curriculum.length ? "Temario completado" : "Estudia a tu ritmo"}</h2>
          <p>Abre cualquier lección o ajusta tus fechas.</p>
          <a className="button hero-button" href="#/temario">Ver temario</a>
        </>}
      </div>
      <ol className="day-plan" role="list" aria-label="Plan de hoy">{steps.map((step, index) =>
        <li key={step.title}><a href={step.href} data-state={step.state} aria-current={step === next ? "step" : undefined}>
          <span className="step-mark" aria-hidden="true">{step.state === "done" ? <Icon name="check" size={17}/> : index + 1}</span>
          <span className="step-text"><strong>{step.title}</strong><small>{step.detail}</small></span>
        </a></li>)}</ol>
    </section>
    <div className="home-grid">
      <section className="panel week-summary" aria-labelledby="semana">
        <div className="section-title"><h2 id="semana">Esta semana</h2><a className="text-link" href="#/progreso">Ver progreso</a></div>
        <p><strong>{duration(usedMinutes)}</strong>{goalMinutes > 0 && <span className="muted"> de {duration(goalMinutes)}</span>}</p>
        <ol className="week-days" role="list">{week.map((entry, index) => {
          const scale = Math.max(entry.goal, 60);
          return <li key={entry.date} data-today={entry.date === today || undefined} data-rest={entry.goal === 0 || undefined}>
            <span className="week-bar" aria-hidden="true"><span style={{ blockSize: `${Math.min(100, 100 * entry.minutes / scale)}%` }} /></span>
            <span aria-hidden="true">{dayNames[index]}</span><span className="sr-only">{dateLabel(entry.date, "long")}: {duration(entry.minutes)}</span>
          </li>;
        })}</ol>
      </section>
      <section className="home-curriculum" aria-labelledby="tu-temario">
        <div className="section-title"><h2 id="tu-temario">Tu temario</h2><a className="text-link" href="#/temario">Ver todos los temas</a></div>
        <div className="area-grid">{areaOrder.map(area => {
          const total = byArea[area].length;
          const done = byArea[area].filter(item => completed.has(item.id)).length;
          return <a className={`area-card area-${area}`} href={`#/temario/${area}`} key={area}>
            <h3>{areas[area].title}</h3>
            <span>{done} de {total} lecciones</span>
            <progress value={done} max={total || 1} aria-label={`Lecciones completas de ${areas[area].title}`} />
          </a>;
        })}</div>
      </section>
    </div>
  </>;
}
