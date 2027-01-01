import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { areas, areaOrder, byArea, curriculum, lessonById, resourceLinks } from "./content";
import ClassTimerPanel from "./ClassTimerPanel";
import { classTimerRecord, pauseClassTimer, readClassTimer, resumeClassTimer, startClassTimer, writeClassTimer, type ClassTimer } from "./classTimer";
import { Exam } from "./Exam";
import { classPlan, loadState, reviewBacklog, reviewCards, saveState, studyDay } from "./study";
import type { Area, Attempt, ClassRecord, MiniResult, StudyState } from "./types";
import Home from "./Home";
import { lessonStatus, type LessonStatus } from "./lessonProgress";
import { duration, Icon, lessonHref, PageHeading, type IconName } from "./ui";
import { mergeImportedProgress, mergePlanSettings, mergeProgress, sameProgress, type ProgressBaseline } from "./progressSync";
import { isPreviousProgressPage, PreviousProgressPage, primaryOrigin, requestPreviousProgress } from "./previousProgress";
import SyncPanel from "./SyncPanel";
import { useProgressSync } from "./useProgressSync";

const navigation: { id: string; label: string; icon: IconName; secondary?: boolean }[] = [
  { id: "", label: "Hoy", icon: "home" },
  { id: "temario", label: "Temario", icon: "map" },
  { id: "repaso", label: "Repaso", icon: "repeat" },
  { id: "progreso", label: "Progreso", icon: "graph" },
  { id: "simulacro", label: "Simulacro", icon: "clock", secondary: true },
  { id: "plan", label: "Plan", icon: "calendar", secondary: true },
];
const Review = lazy(() => import("./Review"));
const MiniExam = lazy(() => import("./MiniExam"));
const Workbook = lazy(() => import("./Workbook"));
const Progress = lazy(() => import("./Progress"));
const Planner = lazy(() => import("./Planner"));
function readRoute() { return location.hash.replace(/^#\/?/, "").split("/").slice(0, 3); }

const lessonLabels: Record<LessonStatus, string> = {
  new: "", started: "En curso", reinforce: "Por reforzar", practiced: "Practicada", complete: "",
};

function Curriculum({ filter, state, todaySkill }: { filter: Area | undefined; state: StudyState; todaySkill?: string }) {
  const selected = filter ? [filter] : areaOrder;
  return <>
    <PageHeading title="Temario" description="Abre cualquier lección. Si estás aprendiendo un tema, sigue el orden de su área." />
    <nav aria-label="Áreas del temario" className="filter-list">
      <a className="filter-chip" href="#/temario" aria-current={!filter ? "page" : undefined}>Todas</a>
      {areaOrder.map(area => <a key={area} className="filter-chip" href={`#/temario/${area}`} aria-current={filter === area ? "page" : undefined}>{areas[area].short}</a>)}
    </nav>
    <div className={`curriculum-grid ${filter ? "single" : ""}`}>{selected.map(area => {
      const lessons = byArea[area].map(lesson => ({ lesson, status: lessonStatus(lesson, state), complete: state.classes.some(record => record.complete && record.skill === lesson.id) }));
      return <section className={`panel curriculum-panel area-${area}`} key={area}>
        <div className="section-title"><h2>{areas[area].title}</h2><span>{lessons.filter(item => item.complete).length} de {lessons.length}</span></div>
        <ol className="topic-list" role="list">{lessons.map(({ lesson, status, complete }, index) => {
          const isToday = lesson.id === todaySkill;
          return <li key={lesson.id}><a href={lessonHref(lesson.id)} data-today={isToday || undefined}>
            <span className={`topic-index ${complete ? "done" : ""}`} aria-hidden="true">{complete ? <Icon name="check" size={16}/> : index + 1}</span>
            <span><strong>{lesson.title}</strong><span className="topic-objective">{lesson.objective}</span></span>
            {complete && <span className="sr-only">Terminada</span>}
            {(isToday || lessonLabels[status]) && <span className="topic-status" data-status={isToday ? "today" : status}>{isToday ? "Hoy" : lessonLabels[status]}</span>}
          </a></li>;
        })}</ol>
      </section>;
    })}</div>
    <section className="panel source-panel"><h2>Material de apoyo</h2>
      <ul className="plain-list">{resourceLinks.map(resource => <li key={resource.url}><div><a href={resource.url} target="_blank" rel="noreferrer">{resource.title}</a><p>{resource.description}</p></div></li>)}</ul>
    </section>
  </>;
}

export function App() {
  return isPreviousProgressPage() ? <main id="main-content" className="main-content"><PreviousProgressPage /></main> : <StudyApp />;
}

function StudyApp() {
  const [initial] = useState(loadState);
  const [state, setState] = useState(initial.state);
  const [localChange, setLocalChange] = useState(0);
  const currentState = useRef(initial.state);
  const unsaved = useRef(false);
  const [route, setRoute] = useState(readRoute);
  const [message, announce] = useState(initial.recovered ? "No se encontró un progreso válido en este navegador." : "");
  const [today, setToday] = useState(studyDay);
  const [classTimer, setClassTimer] = useState(() => {
    try {
      const timer = readClassTimer(sessionStorage);
      return timer && lessonById.has(timer.skill) && !initial.state.classes.some(record => record.id === timer.id) ? timer : null;
    } catch { return null; }
  });
  const savingClass = useRef(false);
  const main = useRef<HTMLElement>(null);
  const moreMenu = useRef<HTMLDetailsElement>(null);
  const [page = "", id, target] = route;
  const cards = useMemo(() => reviewCards(state.attempts, state.miniResults), [state.attempts, state.miniResults]);
  const studied = useMemo(() => {
    const completed = new Set(state.classes.filter(record => record.complete).map(record => record.skill));
    return curriculum.filter(item => cards.has(item.id) || completed.has(item.id));
  }, [cards, state.classes]);
  const backlog = useMemo(() => reviewBacklog(studied, state, today), [studied, state, today]);
  const due = backlog.dueTopics;

  useEffect(() => {
    function closeMenu(event: Event) {
      const menu = moreMenu.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menu.contains(event.target as Node)) menu.open = false;
    }
    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", closeMenu);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", closeMenu);
    };
  }, []);

  useEffect(() => {
    function navigate() {
      const next = readRoute();
      setRoute(next);
      window.scrollTo(0, 0);
      if (!next[2]) requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
    }
    function updateDate() { setToday(studyDay()); }
    function readOtherTab() {
      const saved = loadState();
      if (!saved.found || unsaved.current) return;
      currentState.current = saved.state;
      setState(saved.state);
    }
    window.addEventListener("hashchange", navigate);
    window.addEventListener("focus", updateDate);
    window.addEventListener("storage", readOtherTab);
    const clock = window.setInterval(updateDate, 30_000);
    return () => {
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("focus", updateDate);
      window.removeEventListener("storage", readOtherTab);
      window.clearInterval(clock);
    };
  }, []);

  const snapshot = useCallback(() => {
    const saved = loadState();
    return saved.found && !unsaved.current ? saved.state : currentState.current;
  }, []);

  const update = useCallback((transform: (before: StudyState) => StudyState, savedMessage?: string, fromSync = false) => {
    function commit() {
      const next = transform(snapshot());
      if (fromSync && !unsaved.current && sameProgress(currentState.current, next)) return true;
      if (!fromSync) setLocalChange(change => change + 1);
      currentState.current = next;
      setState(next);
      try {
        saveState(next);
        unsaved.current = false;
        if (savedMessage) announce(savedMessage);
        return true;
      } catch {
        unsaved.current = true;
        announce("Este navegador no pudo guardar el progreso. Descarga un respaldo desde Plan.");
        return false;
      }
    }
    if (navigator.locks) {
      return navigator.locks.request("marie-cetys:study", commit).catch(() => commit());
    }
    return Promise.resolve(commit());
  }, [snapshot]);
  const applyRemote = useCallback((remote: StudyState, captured: ProgressBaseline) =>
    update(before => mergeProgress(before, remote, captured), undefined, true), [update]);
  const syncAvailable = location.origin === primaryOrigin ||
    (import.meta.env.DEV && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname));
  const sync = useProgressSync({ available: syncAvailable, change: localChange, snapshot, apply: applyRemote });
  const connected = sync.connected;
  function importBackup(data: StudyState) {
    return update(before => connected ? mergeImportedProgress(before, data) : data);
  }
  async function importPrevious() {
    const previous = await requestPreviousProgress();
    await update(before => mergeImportedProgress(before, previous));
    await sync.syncNow().catch(() => { /* the imported history is already stored locally */ });
  }

  function addAttempts(items: Attempt[]) {
    return update(before => {
      const ids = new Set(before.attempts.map(attempt => attempt.id));
      return { ...before, attempts: [...before.attempts, ...items.filter(item => !ids.has(item.id))] };
    });
  }
  function addMini(result: MiniResult) {
    return update(before => before.miniResults.some(entry => entry.id === result.id) ? before
      : { ...before, miniResults: [...before.miniResults, result] });
  }
  function toggleFlag(id: string) {
    update(before => ({ ...before, flagged: before.flagged.includes(id) ? before.flagged.filter(item => item !== id) : [...before.flagged, id] }));
  }
  function recordClass(record: ClassRecord) {
    return update(
      before => before.classes.some(entry => entry.id === record.id) ? before
        : { ...before, classes: [...before.classes, record], pinned: record.complete && before.pinned === record.skill ? "" : before.pinned },
      (record.complete ? "Clase completa. " : "") + `Guardaste ${duration(record.minutes)} de clase.`,
    );
  }

  function updateClassTimer(timer: ClassTimer | null) {
    setClassTimer(timer);
    try { writeClassTimer(sessionStorage, timer); } catch { /* keep the timer in memory */ }
  }

  function startClass(skill: string) {
    if (classTimer) return;
    updateClassTimer(startClassTimer(crypto.randomUUID(), skill, Date.now()));
    if (backlog.totalPending > 0) location.hash = "/repaso/clase";
    else if (page !== "clase" || id !== skill) location.hash = lessonHref(skill);
    else requestAnimationFrame(() => document.getElementById("class-timer-title")?.focus());
  }

  async function saveTimedClass(complete: boolean, minutes?: number) {
    if (!classTimer || savingClass.current) return;
    const at = Date.now();
    const paused = pauseClassTimer(classTimer, at);
    const record = classTimerRecord(paused, at, complete, minutes);
    if (!record) return;
    savingClass.current = true;
    updateClassTimer(paused);
    try {
      if (!await recordClass(record)) return;
      updateClassTimer(null);
      if (page === "repaso" && id === "clase") location.hash = lessonHref(record.skill);
      else requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
    } finally { savingClass.current = false; }
  }

  const signInHref = syncAvailable ? "#/sesion" : primaryOrigin + "/#/sesion";
  const syncPanel = { ...sync, signInHref, importPrevious: location.origin === primaryOrigin ? importPrevious : undefined };
  const lesson = id ? lessonById.get(id) : undefined;
  const timedLesson = classTimer ? lessonById.get(classTimer.skill) : undefined;
  const classRunning = !!classTimer && classTimer.startedAt !== null;
  const reviewLesson = page === "repaso" && id === "clase" ? timedLesson : undefined;
  const active = page === "clase" || page === "mini" ? "temario" : page;
  const content = page === "" ? <Home state={state} today={today} backlog={backlog} timedSkill={timedLesson?.id}
    onStartClass={startClass} onComplete={recordClass} />
    : page === "temario" ? <Curriculum state={state} filter={areaOrder.find(area => area === id)}
      todaySkill={timedLesson?.id ?? (state.pinned || classPlan(curriculum, state, today).slots.find(slot => slot.day === today)?.lessons[0])}/>
    : page === "clase" && lesson ? <Suspense fallback={<p>Cargando la lección…</p>}>
      <Workbook key={lesson.id + (target ?? "")} lesson={lesson} target={target} state={state} onAttempt={item => addAttempts([item])} onClass={recordClass}
        classRunning={classRunning} onStartClass={classTimer ? undefined : () => startClass(lesson.id)}
        onFlag={toggleFlag} announce={announce} onPin={pinned => { update(before => ({ ...before, pinned }), pinned ? "Clase fijada en el inicio." : "Clase quitada del inicio."); }}/>
    </Suspense>
    : page === "mini" && lesson ? <Suspense fallback={<p>Cargando miniexamen…</p>}>
      <MiniExam key={lesson.id} lesson={lesson} showResult={target === "resultado"} results={state.miniResults} attempts={state.attempts} onFinish={addMini} onComplete={recordClass}
        classRunning={!!classTimer} completed={state.classes.some(record => record.complete && record.skill === lesson.id)} />
    </Suspense>
    : page === "repaso" ? <Suspense fallback={<p>Cargando el repaso…</p>}>
      <Review key={reviewLesson ? classTimer?.id : "repaso"} due={due} studied={studied} backlog={backlog} today={today} state={state}
        classId={reviewLesson ? classTimer?.id : undefined} classLesson={reviewLesson} classRunning={classRunning}
        onAttempts={addAttempts} onFlag={toggleFlag} />
    </Suspense>
    : page === "simulacro" ? <Exam state={state} onAttempts={addAttempts}/>
    : page === "progreso" ? <Suspense fallback={<p>Cargando el progreso…</p>}>
      <Progress state={state} today={today} onFlag={toggleFlag}/>
    </Suspense>
    : page === "sesion" ? <>
      <PageHeading title={connected ? "Mi sesión" : "Iniciar sesión"} />
      <SyncPanel {...syncPanel} accountPage />
    </>
    : page === "plan" ? <Suspense fallback={<p>Cargando el plan…</p>}>
      <Planner state={state} today={today} onSettings={(settings, base) => update(before => ({
          ...before, settings: mergePlanSettings(settings, before.settings, base),
        }))}
        onImport={importBackup} mergeBackup={connected}
        sync={syncPanel} />
    </Suspense>
    : <><PageHeading title="No encontramos esa página" /><a href="#/">Volver a Hoy</a></>;

  const account = { id: "sesion", label: "Mi sesión", icon: "user" as IconName };
  function navLink(item: { id: string; label: string; icon: IconName }, className?: string) {
    return <a href={`#/${item.id}`} className={className} aria-current={active === item.id ? "page" : undefined} key={item.id}>
      <Icon name={item.icon} size={20}/><span>{item.label}</span>
      {item.id === "repaso" && backlog.totalPending > 0 && <span className="nav-count" aria-label={`${backlog.totalPending} preguntas para hoy`}>{backlog.totalPending}</span>}
    </a>;
  }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); main.current?.focus(); }}>Ir al contenido</a>
    <header className="sidebar">
      <a className="brand" href="#/" aria-label="Marie PIENSE II, inicio"><span className="brand-mark"><Icon name="book" size={22}/></span><span><strong>Marie</strong>{" "}<small>PIENSE II</small></span></a>
      <nav aria-label="Navegación principal">
        {navigation.map(item => navLink(item, item.secondary ? "nav-secondary" : undefined))}
        {connected && navLink(account, "nav-secondary")}
        <details className="nav-more" key={route.join("/")} ref={moreMenu}>
          <summary data-active={[...navigation.filter(item => item.secondary), account].some(item => item.id === active) || undefined}><Icon name="more" size={20}/><span>Más</span></summary>
          <div>{navigation.filter(item => item.secondary).map(item => navLink(item))}{connected && navLink(account)}</div>
        </details>
      </nav>
      <div className="sidebar-note"><Icon name="calendar" size={17}/><span>{state.settings.weekdays.length} días por semana<br/><strong>{duration(state.settings.minutes)} por sesión</strong></span></div>
    </header>
    <main id="main-content" ref={main} tabIndex={-1} className="main-content">
      {["", "progreso"].includes(page) && ["disconnected", "unavailable"].includes(sync.status) &&
        <aside className="panel sign-in-prompt" aria-label="Acceso al progreso">
          <p>{sync.expired ? <><strong>Tu sesión terminó.</strong> Tu progreso sigue guardado en este dispositivo. Inicia sesión para guardarlo también en tu cuenta.</>
            : syncAvailable ? "Inicia sesión para guardar tu avance y verlo en cualquier dispositivo."
            : "Tu progreso se guarda en este navegador. Inicia sesión en piensa.musel.dev para sincronizar."}</p>
          <a className="button primary" href={signInHref}>Iniciar sesión</a>
        </aside>}
      {classTimer && timedLesson && <ClassTimerPanel key={classTimer.id} timer={classTimer}
        lessonDone={state.miniResults.some(result => result.skill === classTimer.skill && result.day === today)} lessonTitle={timedLesson.title}
        lessonLink={reviewLesson || (page === "clase" && lesson?.id === timedLesson.id) ? undefined : lessonHref(timedLesson.id)}
        onToggle={at => updateClassTimer(classRunning ? pauseClassTimer(classTimer, at) : resumeClassTimer(classTimer, at))}
        onSave={saveTimedClass} />}
      {content}
    </main>
    <div role="status" className={message ? "announcement" : "sr-only"} onClick={() => announce("")}>{message}{message && <button onClick={() => announce("")} aria-label="Cerrar aviso">×</button>}</div>
  </div>;
}
