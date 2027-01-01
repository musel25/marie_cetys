import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

async function openMore(page: Page) {
  await page.locator(".nav-more > summary").tap();
  return page.locator(".nav-more");
}

/** Answers the guided exercise of the open section. A wrong first answer gives one more try. */
async function answerGuided(page: Page, name: string) {
  const guided = page.getByRole("region", { name: "1. Practica con ayuda", exact: true });
  await guided.getByRole("radio", { name, exact: true }).check();
  await guided.getByRole("button", { name: "Comprobar", exact: true }).click();
  return guided;
}

type Item = { prompt: string; answer: number };

/** Reads the questions of a lesson from the development server, so the test knows the correct answers. */
async function lessonQuestions(page: Page, id: string): Promise<{ exam: Item[]; all: Item[] }> {
  return page.evaluate(async lessonId => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const [{ lessonById }, { allLessonQuestions }, { miniQuestions }] = await Promise.all(
      ["/src/content/index.ts", "/src/content/bank.ts", "/src/content/mini.ts"].map(load));
    const pick = (items: Item[]) => items.map(({ prompt, answer }) => ({ prompt, answer }));
    return { exam: pick(miniQuestions(lessonId, 0)), all: pick(allLessonQuestions(lessonById.get(lessonId))) };
  }, id);
}

function miniAnswerOptions(page: Page) {
  return page.locator(".mini-sheet").getByRole("group").getByRole("button");
}

test("gives feedback and keeps the attempt in all progress periods after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Estudiar sin cronómetro", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ordenar con pistas" })).toBeVisible();

  const practice = page.locator(".practice-block").first();
  const checkAnswer = practice.getByRole("button", { name: "Comprobar", exact: true });
  await expect(checkAnswer).toBeDisabled();
  await practice.getByRole("radio", { name: "H–G–C–F", exact: true }).check();
  await checkAnswer.click();
  await expect(page.getByText("Correcto", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Progreso" })).toBeVisible();
  await page.reload();
  for (const period of ["Día", "Semana", "Mes"]) {
    const button = page.getByRole("button", { name: period, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("100%", { exact: true })).toBeVisible();
    const questions = page.getByText("Preguntas resueltas", { exact: true }).locator("..");
    await expect(questions.getByText(/^1 correctas?$/)).toBeVisible();
  }
});

test("opens a copied lesson link in a separate browser context", async ({ page, context, browser }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/#/clase/hc-orden");
  await expect(page.getByRole("heading", { level: 1, name: "Ordenar con pistas" })).toBeVisible();
  await page.getByText("Más opciones", { exact: true }).click();
  await page.getByRole("button", { name: "Copiar enlace" }).click();
  await expect(page.getByRole("status")).toContainText("Enlace copiado.");
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(url).hash).toBe("#/clase/hc-orden");

  const shared = await browser.newPage();
  try {
    await shared.goto(url);
    await expect(shared.getByRole("heading", { level: 1, name: "Ordenar con pistas" })).toBeVisible();
    await expect(shared.getByRole("navigation", { name: "Pasos de la lección" }).getByRole("link", { name: /Miniexamen/ })).toBeVisible();
  } finally {
    await shared.close();
  }
});

test("recalculates a short study plan and saves the weekday and deadline after a reload", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-23T20:00:00Z"));
  await page.goto("/");
  await page.getByRole("link", { name: "Plan", exact: true }).click();

  const monday = page.getByRole("checkbox", { name: "Lun", exact: true });
  const tuesday = page.getByRole("checkbox", { name: "Mar", exact: true });
  const examDate = page.getByLabel(/Fecha del examen/);
  await expect(monday).toBeChecked();
  await expect(tuesday).toBeChecked();
  await monday.uncheck();
  await examDate.fill("2026-11-25");
  await page.getByRole("button", { name: "Guardar plan", exact: true }).click();
  const forecast = page.getByRole("heading", { name: "Próximas clases" }).locator("..");
  await expect(forecast.getByText(/^Faltan .* con tu horario actual/)).toBeVisible();
  const scheduledDays = forecast.getByRole("listitem");
  await expect(scheduledDays).toHaveCount(1);
  await expect(scheduledDays).toContainText(/martes,? 24 de noviembre/i);

  await page.reload();
  await expect(monday).not.toBeChecked();
  await expect(tuesday).toBeChecked();
  await expect(examDate).toHaveValue("2026-11-25");
  await expect(scheduledDays).toHaveCount(1);
  await expect(scheduledDays).toContainText(/martes,? 24 de noviembre/i);
});

test("keeps a timed answer on reload and grades it when time expires", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("link", { name: "Simulacro", exact: true }).click();
  await page.getByRole("button", { name: "Serie de 10", exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Habilidad cognoscitiva" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pregunta 1 de 10", exact: true })).toBeVisible();
  await expect(page.getByLabel(/^Tiempo restante/)).toBeVisible();

  const answer = page.getByRole("radio", { name: "P, M, L, K", exact: true });
  await answer.check();
  await expect(page.getByText("1 de 10 respondidas", { exact: true })).toBeVisible();
  await expect(page.getByText("Respuesta correcta", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(answer).toBeChecked();
  await page.clock.fastForward("10:00");

  await expect(page.getByRole("heading", { level: 1, name: "Resultado del simulacro" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "1 de 10 correctas" })).toBeVisible();
  await expect(page.getByText("9 sin responder", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "Mostrar solo errores y omisiones" }).uncheck();
  await page.getByText("Correcta · Ordenar con pistas", { exact: true }).click();
  await expect(page.getByText("Tu respuesta: P, M, L, K", { exact: true })).toBeVisible();
});

test.describe("narrow mobile viewport", () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test("fits the home page, lesson and plan without horizontal scrolling", async ({ page }) => {
    const hasOverflow = () => page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth);

    await page.goto("/");
    const openClass = page.getByRole("link", { name: "Estudiar sin cronómetro", exact: true });
    await expect(openClass).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(360);
    await expect.poll(hasOverflow).toBe(false);
    await openClass.tap();
    await expect(page.getByRole("heading", { level: 1, name: "Ordenar con pistas" })).toBeVisible();
    await expect.poll(hasOverflow).toBe(false);
    await (await openMore(page)).getByRole("link", { name: "Plan", exact: true }).tap();
    await expect(page.getByRole("heading", { level: 1, name: "Plan de estudio" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeInViewport();
    await expect.poll(hasOverflow).toBe(false);
    await page.getByLabel("Minutos al día").fill("45");
    await page.getByRole("button", { name: "Guardar plan", exact: true }).tap();
    await expect(page.getByText("Plan guardado.", { exact: true })).toBeInViewport({ ratio: 0.8 });
  });
});

test("focuses due topics with variations, exam-pace feedback, same-round retries and saves the result", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-23T20:00:00Z"));
  await page.goto("/#/clase/hc-orden/0");
  const practice = page.getByRole("region", { name: "Pregunta del banco", exact: true });
  await practice.getByRole("radio", { name: "A, B, C", exact: true }).check();
  await practice.getByRole("button", { name: "Comprobar", exact: true }).click();
  await expect(practice.getByText("Respuesta correcta: B", { exact: true })).toBeVisible();

  await page.clock.setFixedTime(new Date("2026-11-24T20:00:00Z"));
  await page.goto("/#/clase/mat-enteros");
  await page.reload();
  const math = page.locator(".practice-block").first();
  await math.getByRole("radio").first().check();
  await math.getByRole("button", { name: "Comprobar", exact: true }).click();

  await page.getByRole("link", { name: /^Repaso/ }).click();
  await expect(page.getByRole("heading", { name: "2 preguntas para hoy", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Empezar repaso", exact: true }).press("Enter");
  const first = page.getByRole("heading", { name: /^Pregunta 1 de 2$/ });
  await expect(first).toBeFocused();
  await expect(page.getByText("Ordenar con pistas", { exact: true })).toBeVisible();
  await expect(page.getByText(/Meta 50 s/)).toBeVisible();
  await expect(page.getByText(/Respuesta correcta/)).toHaveCount(0);

  const firstOption = page.getByRole("group").getByRole("button").first();
  await firstOption.click();
  await expect(firstOption).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("group").getByRole("button").first()).toBeDisabled();

  const next = page.getByRole("button", { name: /^(Siguiente|Saltar)$/ });
  const seenPrompts = new Set<string>([await page.locator("legend").innerText()]);
  for (let step = 0; step < 8; step++) {
    if (await next.isVisible()) {
      await next.click();
      seenPrompts.add(await page.locator("legend").innerText());
      const groupButtons = page.getByRole("group").getByRole("button");
      if (await groupButtons.first().isEnabled()) await groupButtons.first().click();
    } else {
      break;
    }
  }
  expect(seenPrompts.size).toBeGreaterThanOrEqual(2);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  await page.getByRole("button", { name: "Entregar repaso", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resultado del repaso" })).toBeFocused();
  const solutions = page.getByRole("region", { name: "Soluciones" });
  const solutionCount = await solutions.locator("details").count();
  expect(solutionCount).toBeGreaterThanOrEqual(2);
  await solutions.locator("details summary").first().click();
  await expect(solutions.getByText(/Respuesta correcta/).first()).toBeVisible();
  await page.getByRole("link", { name: "Ver progreso", exact: true }).click();
  const answers = page.getByText("Preguntas resueltas", { exact: true }).locator("..");
  await expect(answers.locator("strong")).toHaveText(String(solutionCount + 2));
  await page.reload();
  await expect(answers.locator("strong")).toHaveText(String(solutionCount + 2));
});

test("starts a review before the next due date and can deliver a partial round", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-23T20:00:00Z") });
  await page.goto("/#/clase/hc-orden/0");
  const practice = page.getByRole("region", { name: "Pregunta del banco", exact: true });
  await practice.getByRole("radio", { name: "A, B, C", exact: true }).check();
  await practice.getByRole("button", { name: "Comprobar", exact: true }).click();
  await expect(practice.getByText("Respuesta correcta: B", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Hoy", exact: true }).click();
  await page.getByRole("link", { name: /Hoy no tienes nada pendiente/ }).click();
  await expect(page.getByRole("heading", { name: "Estás al día" })).toBeVisible();
  await page.getByRole("button", { name: "Hacer ronda extra", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pregunta 1 de 15" })).toBeVisible();
  const legend = page.locator("legend");
  await expect(legend).toBeInViewport();
  const prompt = await legend.innerText();
  await page.clock.runFor(6000);
  await page.getByRole("group").getByRole("button").first().click();
  const answered = page.getByRole("group").getByRole("button").first();
  await expect(answered).toBeDisabled();
  const feedback = page.getByRole("status").filter({ hasText: /^(Correcto|Incorrecto)/ });
  await expect(feedback).toBeVisible();
  await expect(feedback).toContainText(/Tiempo: /);

  await page.getByRole("button", { name: "Terminar ahora", exact: true }).click();
  await expect(page.getByText(/preguntas sin responder\./)).toBeVisible();
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key === "marie-cetys:study:v1") throw new DOMException("Test", "QuotaExceededError");
      setItem.call(this, key, value);
    };
  });
  await page.getByRole("button", { name: "Entregar de todos modos", exact: true }).click();
  await expect(page.getByText(/Este navegador no pudo guardar el progreso/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("group").getByRole("button").first()).toBeDisabled();
  await expect(feedback).toBeVisible();
  await page.getByRole("button", { name: "Terminar ahora", exact: true }).click();
  await page.getByRole("button", { name: "Entregar de todos modos", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resultado del repaso" })).toBeVisible();
  const attempts = await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem("marie-cetys:study:v1")!);
    return stored.attempts.filter((item: { mode: string }) => item.mode === "review");
  });
  expect(attempts).toHaveLength(1);
  expect(attempts[0].seconds).toBeGreaterThanOrEqual(5);
  await page.getByRole("button", { name: "Ronda extra", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pregunta 1 de 15" })).toBeVisible();
  await expect(page.locator("legend")).not.toHaveText(prompt);
});

test("teaches a rule with a started example, a guided exercise and one without help", async ({ page }) => {
  await page.goto("/#/clase/hc-orden");
  await expect(page.getByRole("heading", { level: 2, name: "Antes e inmediatamente antes" })).toBeVisible();
  const example = page.getByRole("region", { name: "Ejemplo", exact: true });
  const tiles = example.locator(".diagram-tile");
  await expect(example.getByText("Orden provisional: T–M–R", { exact: true })).toBeVisible();
  await expect(tiles).toHaveText(["·", "·", "·", "·"]);
  await example.getByRole("button", { name: "Entre T y M" }).click();
  await expect(tiles).toHaveText(["T", "P", "M", "R"]);
  await expect(example.getByRole("listitem").last()).toBeFocused();

  const alone = page.getByRole("region", { name: "2. Ahora sin ayuda", exact: true });
  await expect(alone).toHaveCount(0);
  const guided = page.getByRole("region", { name: "1. Practica con ayuda", exact: true });
  const options = guided.getByRole("radio");
  await expect(options).toHaveCount(4);
  const names = await guided.locator(".answer-text").allInnerTexts();
  await answerGuided(page, names.find(name => name !== "H–G–C–F")!);
  await expect(guided.getByText("Todavía no. Lee la pista y prueba otra vez.")).toBeVisible();
  await expect(guided.locator(".hint")).toBeVisible();
  await expect(alone).toHaveCount(0);
  await answerGuided(page, "H–G–C–F");
  await expect(guided.getByText("Correcto en el segundo intento", { exact: true })).toBeVisible();

  await expect(alone.getByRole("button", { name: "Ver pista" })).toHaveCount(0);
  await alone.getByRole("radio", { name: "E, U, L, D", exact: true }).check();
  await alone.getByRole("button", { name: "Comprobar", exact: true }).click();
  await expect(alone.getByText("Correcto", { exact: true })).toBeVisible();
  await expect(page.getByText("Ya puedes con esta regla.", { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Pasos de la lección" }).getByRole("link", { name: /Antes e inmediatamente antes/ })).toContainText("Resuelto sin ayuda");
  // Only the first guided answer is saved.
  const attempts = await page.evaluate(() => JSON.parse(localStorage.getItem("marie-cetys:study:v1")!).attempts.map((item: { correct: boolean }) => item.correct));
  expect(attempts).toEqual([false, true]);

  await page.getByRole("button", { name: "Practicar más", exact: true }).click();
  const extra = page.locator(".practice-block").nth(2);
  await expect(extra.getByRole("radio")).toHaveCount(4);
  await extra.getByRole("button", { name: "Ver la regla" }).click();
  await expect(extra.getByText("Truco rápido:")).toBeVisible();

  await alone.getByRole("button", { name: "Guardar duda" }).click();
  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  await page.getByRole("link", { name: "Ordenar con pistas · Antes e inmediatamente antes · Práctica adicional", exact: true }).click();
  await expect(page).toHaveURL(/#\/clase\/hc-orden\/guiado-vecindad-practica$/);
  await expect(alone).toBeFocused();
  await expect(alone.getByText("Correcto", { exact: true })).toBeVisible();

  // The lesson opens again at the first rule without practice.
  await page.goto("/#/clase/hc-orden");
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Entre dos objetos frente a ocupar el centro");
});

test("exports progress and imports it only after confirmation", async ({ page, browser }) => {
  await page.goto("/#/clase/hc-orden");
  const practice = page.locator(".practice-block").first();
  await practice.getByRole("radio", { name: "H–G–C–F", exact: true }).check();
  await practice.getByRole("button", { name: "Comprobar", exact: true }).click();
  await page.getByText("Correcto", { exact: true }).waitFor();

  await page.getByRole("link", { name: "Plan", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descargar respaldo" }).click(),
  ]);
  const filename = await download.path();
  if (!filename) throw Error("Missing backup file");
  const clean = await browser.newPage();
  try {
    const url = new URL(page.url());
    url.hash = "/plan";
    await clean.goto(url.href);
    await clean.locator('input[type="file"]').setInputFiles({
      name: "progreso.json", mimeType: "application/json", buffer: await (await import("node:fs/promises")).readFile(filename),
    });
    await expect(clean.getByText(/El respaldo incluye 1 respuesta/)).toBeVisible();
    await clean.getByRole("button", { name: "Cargar y reemplazar" }).click();
    await expect(clean.getByText("Respaldo cargado.")).toBeVisible();
    await clean.getByRole("link", { name: "Progreso", exact: true }).click();
    await expect(clean.getByText("100%", { exact: true })).toBeVisible();
  } finally {
    await clean.close();
  }
});

test("restores a submitted question and opens its saved doubt directly", async ({ page }) => {
  await page.goto("/#/clase/hc-orden/0");
  const exercise = page.getByRole("region", { name: "Pregunta del banco", exact: true });
  await exercise.getByRole("radio", { name: "A, C, B", exact: true }).check();
  await exercise.getByRole("button", { name: "Comprobar", exact: true }).click();
  await exercise.getByRole("button", { name: "Guardar duda", exact: true }).click();
  await expect(exercise.getByRole("button", { name: "Duda guardada", exact: true })).toBeVisible();
  await page.reload();
  await expect(exercise.getByText("Correcto", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  await page.getByRole("link", { name: "Ordenar con pistas · Ejercicio 1", exact: true }).click();
  await expect(page).toHaveURL(/#\/clase\/hc-orden\/0$/);
  await expect(page.locator("#pregunta-marcada")).toBeFocused();
  await expect(exercise.getByText("Correcto", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Volver a intentar", exact: true }).click();
  await expect(exercise.getByRole("button", { name: "Comprobar", exact: true })).toBeDisabled();
});

test("renders matrix rows and columns in the lesson, review and mini-exam", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/clase/hc-matrices");
  const example = page.locator(".worked-example");
  const matrix = example.getByRole("table", { name: "Matriz de 3 filas y 3 columnas", exact: true });
  const rows = matrix.getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).getByRole("cell")).toHaveText(["6", "9", "12"]);
  await expect(rows.nth(1).getByRole("cell")).toHaveText(["10", "13", "16"]);
  const missing = rows.nth(2).getByRole("cell").nth(2);
  await expect(missing).toHaveAccessibleName("Casilla por completar");
  await expect(missing).toHaveText("___");
  await expect(example.getByText("Sumar 3", { exact: true })).toBeVisible();
  await example.locator("button.answer").first().click();
  await expect(matrix).toBeVisible();
  await expect(example.getByText(/Completa esta matriz/)).not.toContainText("6 | 9 | 12");

  const practice = await answerGuided(page, "20");
  await expect(practice.getByText("Correcto", { exact: true })).toBeVisible();
  await page.goto("/#/clase/hc-matrices/6");
  const bank = page.getByRole("region", { name: "Pregunta del banco", exact: true });
  await expect(bank.getByRole("table", { name: "Matriz de 4 filas y 4 columnas", exact: true })
    .getByRole("row").nth(3).getByRole("cell")).toHaveText(["5", "6", "4", "___"]);

  await page.getByRole("link", { name: /^Repaso/ }).click();
  await page.getByRole("button", { name: "Hacer ronda extra", exact: true }).click();
  await expect(page.getByRole("table", { name: "Matriz de 3 filas y 4 columnas", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole("group").getByRole("button").first().click();
  await page.getByRole("button", { name: "Terminar ahora", exact: true }).click();
  await page.getByRole("button", { name: "Entregar de todos modos", exact: true }).click();
  const solutions = page.getByRole("region", { name: "Soluciones", exact: true });
  await solutions.getByText(/^Pregunta 1 ·/).click();
  await expect(solutions.getByRole("table", { name: "Matriz de 3 filas y 4 columnas", exact: true })).toBeVisible();

  await page.goto("/#/mini/hc-matrices");
  await page.getByRole("button", { name: "Empezar miniexamen", exact: true }).click();
  await expect(page.getByRole("table", { name: "Matriz de 3 filas y 3 columnas", exact: true })).toBeVisible();
});

test("shows the diagram with equivalent labels in diagram exercises", async ({ page }) => {
  await page.goto("/#/clase/hc-diagramas/guiado-pertenencia-practica");
  const followUp = page.getByRole("region", { name: "2. Ahora sin ayuda", exact: true });
  const diagram = followUp.getByRole("img", { name: /Sectores del diagrama/ });
  await expect(diagram).toBeVisible();
  await expect(diagram.locator("[data-venn-label]")).toHaveText(["A", "B", "C", "1", "2", "3", "4", "5", "6", "7"]);
});

test("times ten cognitive questions and compares with the next form", async ({ page }) => {
  const firstStart = new Date("2026-11-23T20:00:00Z");
  await page.clock.setFixedTime(firstStart);
  await page.goto("/#/clase/hc-orden/examen");
  await page.getByRole("link", { name: "Hacer miniexamen", exact: true }).click();
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  const fill = async (startAt: number) => {
    for (let index = startAt; index < 10; index++) {
      await miniAnswerOptions(page).first().click();
      if (index < 9) await page.getByRole("button", { name: "Siguiente" }).click();
    }
  };
  const firstQuestion = await page.locator("legend").textContent();
  await page.getByRole("button", { name: "Reiniciar prueba" }).click();
  await expect(page.getByRole("button", { name: "Descartar intento" })).toBeFocused();
  await page.getByRole("button", { name: "Seguir con la prueba" }).click();
  await expect(page.getByRole("button", { name: "Reiniciar prueba" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Entregar miniexamen" })).toHaveCount(0);
  await expect(page.getByText("Respuesta correcta", { exact: true })).toHaveCount(0);
  await miniAnswerOptions(page).first().click();
  await page.getByRole("button", { name: "Siguiente" }).click();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pregunta 2 de 10" })).toBeVisible();
  await fill(1);
  await page.clock.setFixedTime(new Date(firstStart.getTime() + 80_000));
  await page.getByRole("button", { name: "Entregar miniexamen" }).click();
  await expect(page.locator(".result-facts")).toContainText("1 min 20 s");
  await expect(page.getByRole("heading", { name: "Reglas que te conviene practicar" })).toBeVisible();

  await page.clock.setFixedTime(new Date(firstStart.getTime() + 86_400_000));
  await page.getByRole("button", { name: "Hacer otro miniexamen" }).click();
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  await expect(page.locator("legend")).not.toHaveText(firstQuestion!);
  await fill(0);
  await page.clock.setFixedTime(new Date(firstStart.getTime() + 86_460_000));
  await page.getByRole("button", { name: "Entregar miniexamen" }).click();
  await expect(page.getByText("20 s menos que la anterior")).toBeVisible();
  await page.reload();
  await expect(page.getByText("20 s menos que la anterior")).toBeVisible();

  await page.getByRole("link", { name: "Ver progreso" }).click();
  const history = page.getByRole("region", { name: "Miniexámenes", exact: true });
  await expect(history.getByRole("listitem")).toHaveCount(2);
  await expect(history.getByText("1 min 20 s", { exact: true })).toBeVisible();
  await expect(history.getByText("1 min", { exact: true })).toBeVisible();

  await page.evaluate(() => {
    const key = "marie-cetys:study:v1";
    const backup = JSON.parse(localStorage.getItem(key)!);
    delete backup.miniResults;
    localStorage.setItem(key, JSON.stringify(backup));
  });
  await page.reload();
  await page.goto("/#/mini/hc-orden");
  await expect(page.getByRole("button", { name: "Empezar miniexamen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entregar miniexamen" })).toHaveCount(0);
});

test("saves measured class time across pauses, a reload and a miniexam", async ({ page }) => {
  const started = Date.parse("2026-11-24T20:00:00Z");
  const setMinutesSinceStart = (minutes: number) => page.clock.setFixedTime(new Date(started + minutes * 60_000));
  await page.setViewportSize({ width: 360, height: 800 });
  await setMinutesSinceStart(0);
  await page.goto("/");
  const startClass = page.getByRole("button", { name: "Iniciar clase", exact: true });
  await expect(startClass).toBeVisible();
  await startClass.press("Enter");
  await expect(page).toHaveURL(/#\/clase\/hc-orden$/);

  const runningClass = page.getByRole("region", { name: "Clase en curso", exact: true });
  const clock = runningClass.getByRole("timer", { name: "Tiempo de clase", exact: true });
  await expect(clock).toHaveText("0 s");
  await setMinutesSinceStart(12);
  await expect(clock).toHaveText("12 min");
  await runningClass.getByRole("button", { name: "Pausar", exact: true }).click();

  await page.getByRole("link", { name: /^Miniexamen/ }).click();
  await page.getByRole("link", { name: "Hacer miniexamen", exact: true }).click();
  await setMinutesSinceStart(17);
  await page.reload();
  await expect(clock).toHaveText("12 min");
  await runningClass.getByRole("button", { name: "Reanudar", exact: true }).click();
  await page.getByRole("button", { name: "Empezar miniexamen", exact: true }).click();
  for (let index = 0; index < 10; index++) {
    await miniAnswerOptions(page).first().click();
    if (index < 9) await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  }
  await setMinutesSinceStart(26);
  await page.getByRole("button", { name: "Entregar miniexamen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resultado del miniexamen" })).toBeVisible();

  await page.getByRole("link", { name: "Volver a la lección" }).click();
  await setMinutesSinceStart(47);
  await expect(clock).toHaveText("42 min");
  await expect(runningClass.getByRole("checkbox", { name: "Terminé esta clase" })).toBeChecked();
  await runningClass.getByRole("button", { name: "Guardar clase", exact: true }).click();
  await expect(runningClass).toHaveCount(0);
  await expect(startClass).toBeVisible();
  await page.getByRole("link", { name: "Hoy", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Terminaste lo de hoy" })).toBeVisible();

  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  await page.reload();
  const studyTime = page.locator(".metric").filter({ hasText: "Tiempo de estudio" });
  await expect(studyTime.getByText("42 min", { exact: true })).toBeVisible();
  await expect(studyTime.getByText(/^42 min de clase/)).toBeVisible();
  const miniexams = page.getByRole("region", { name: "Miniexámenes", exact: true });
  await expect(miniexams.getByText("9 min", { exact: true })).toBeVisible();
});

test("accepts an optional class time adjustment and a manual class entry", async ({ page }) => {
  const started = Date.parse("2026-11-24T20:00:00Z");
  await page.clock.setFixedTime(new Date(started));
  await page.goto("/#/clase/hc-orden");
  await page.getByRole("button", { name: "Iniciar clase", exact: true }).click();
  await page.clock.setFixedTime(new Date(started + 10 * 60_000));

  const runningClass = page.getByRole("region", { name: "Clase en curso", exact: true });
  await expect(runningClass.getByRole("timer", { name: "Tiempo de clase", exact: true })).toHaveText("10 min");
  const adjustment = runningClass.getByText("Ajustar minutos", { exact: true });
  const minutes = runningClass.getByLabel("Minutos", { exact: true });
  await adjustment.click();
  await minutes.fill("181");
  await adjustment.click();
  await runningClass.getByRole("button", { name: "Guardar clase", exact: true }).click();
  await expect(minutes).toBeVisible();
  await minutes.fill("8");
  await runningClass.getByRole("button", { name: "Guardar clase", exact: true }).click();
  await expect(runningClass).toHaveCount(0);

  await page.getByText("Más opciones", { exact: true }).click();
  const manual = page.getByRole("group", { name: "Registrar tiempo manual" });
  await manual.getByLabel("Minutos", { exact: true }).fill("7");
  await manual.getByRole("button", { name: "Guardar tiempo", exact: true }).click();
  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  const studyTime = page.locator(".metric").filter({ hasText: "Tiempo de estudio" });
  await expect(studyTime.getByText("15 min", { exact: true })).toBeVisible();
  await expect(studyTime.getByText(/^15 min de clase/)).toBeVisible();
});

test("starts the due review with a class and returns to the selected lesson", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-23T20:00:00Z") });
  await page.goto("/#/clase/hc-orden/0");
  const olderQuestion = page.getByRole("region", { name: "Pregunta del banco", exact: true });
  await olderQuestion.getByRole("radio", { name: "A, B, C", exact: true }).check();
  await olderQuestion.getByRole("button", { name: "Comprobar", exact: true }).click();
  await expect(olderQuestion.getByText("Respuesta correcta: B", { exact: true })).toBeVisible();

  await page.clock.fastForward(24 * 60 * 60_000);
  await page.goto("/#/clase/mat-enteros");
  await page.getByRole("button", { name: "Iniciar clase", exact: true }).click();
  await expect(page).toHaveURL(/#\/repaso\/clase$/);
  await expect(page.getByRole("button", { name: "Empezar repaso", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^Pregunta 1 de 2$/ })).toBeVisible();

  const runningClass = page.getByRole("region", { name: "Clase en curso", exact: true });
  const clock = runningClass.getByRole("timer", { name: "Tiempo de clase", exact: true });
  await page.locator(".review-work").getByRole("group").getByRole("button").first().click();
  await page.clock.fastForward("03:00");
  await expect(clock).toContainText("3 min");
  await page.getByRole("button", { name: "Terminar ahora", exact: true }).click();
  await page.getByRole("button", { name: "Entregar de todos modos", exact: true }).click();
  await expect(page.getByRole("button", { name: /Continuar repaso \(\d+\)/ })).toBeVisible();
  await page.getByRole("link", { name: "Continuar a la clase", exact: true }).click();
  await expect(page).toHaveURL(/#\/clase\/mat-enteros$/);
  await expect(page.getByRole("heading", { name: "Números reales y operaciones", level: 1 })).toBeVisible();

  await page.clock.fastForward("07:00");
  await expect(clock).toContainText("10 min");
  await runningClass.getByRole("button", { name: "Guardar clase", exact: true }).click();
  await expect(runningClass).toHaveCount(0);
  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  await page.getByRole("button", { name: "Día", exact: true }).click();
  const studyTime = page.locator(".metric").filter({ hasText: "Tiempo de estudio" });
  await expect(studyTime.getByText("10 min", { exact: true })).toBeVisible();
  await expect(studyTime.getByText(/^10 min de clase/)).toBeVisible();
  const answers = page.locator(".metric").filter({ hasText: "Preguntas resueltas" });
  await expect(answers.locator("strong")).toHaveText("1");
});

test("the orthography lesson goes from guided practice straight to a ten-question mini-exam", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-24T20:00:00Z"));
  await page.goto("/#/clase/es-ortografia");
  await expect(page.getByRole("heading", { name: "Ejercicios de prueba" })).toHaveCount(0);
  const steps = page.getByRole("navigation", { name: "Pasos de la lección" }).getByRole("link");
  await expect(steps).toHaveCount(7);
  for (let index = 0; index < 5; index++) {
    await steps.nth(index).click();
    await expect(page.getByText(`Paso ${index + 1} de 6`, { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 }).first()).toBeFocused();
    await expect(page.getByRole("region", { name: "Ejemplo", exact: true }).locator("button.answer")).toHaveCount(2);
    await expect(page.getByRole("region", { name: "1. Practica con ayuda", exact: true }).getByRole("radio")).toHaveCount(4);
  }
  await page.getByRole("link", { name: /^Siguiente: Miniexamen/ }).click();
  const miniLink = page.getByRole("link", { name: "Hacer miniexamen", exact: true });
  await expect(miniLink).toHaveAttribute("href", "#/mini/es-ortografia");
  await miniLink.click();
  await expect(page.getByRole("heading", { name: "10 preguntas", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  const feedback = page.getByRole("status").filter({ hasText: /^(Correcto|Incorrecto)/ });
  let correct = 0;
  for (let index = 0; index < 10; index++) {
    await expect(page.getByRole("heading", { name: `Pregunta ${index + 1} de 10` })).toBeVisible();
    await expect(feedback).toHaveCount(0);
    const options = miniAnswerOptions(page);
    await options.first().click();
    await expect(feedback).toBeVisible();
    const answerFeedback = await feedback.innerText();
    if (answerFeedback === "Correcto") correct++;
    if (index === 7) {
      await page.reload();
      await expect(options.first()).toHaveAccessibleName(/Tu respuesta(, correcta)?$/);
      await expect(feedback).toHaveText(answerFeedback, { useInnerText: true });
      await expect(page.getByRole("button", { name: "Entregar miniexamen" })).toHaveCount(0);
    }
    if (index < 9) await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  }
  await page.getByRole("button", { name: "Entregar miniexamen" }).click();
  await expect(page.getByRole("heading", { name: "Resultado del miniexamen" })).toBeVisible();
  await expect(page.getByText(`${correct} de 10`, { exact: true })).toBeVisible();
  const solutions = page.getByRole("region", { name: "Soluciones" });
  await expect(solutions.locator("details")).toHaveCount(10);
  await expect(solutions.getByText("Pregunta 1 · Incorrecta", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Ver progreso", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("region", { name: "Miniexámenes", exact: true }).getByRole("link", { name: "Mayúsculas y acentuación", exact: true })).toHaveAttribute("href", "#/mini/es-ortografia");
  await expect(page.getByText("Español", { exact: true }).locator("..")).toContainText("de 10");

  await page.clock.setFixedTime(new Date("2026-11-25T20:00:00Z"));
  await page.goto("/#/repaso");
  await page.reload();
  await expect(page.getByRole("link", { name: "Mayúsculas y acentuación", exact: true })).toHaveAttribute("href", "#/clase/es-ortografia");
});

test("keeps the first mini-exam answer after feedback and navigation", async ({ page }) => {
  await page.goto("/#/mini/es-ortografia");
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  await expect(page.getByRole("heading", { name: "Pregunta 1 de 10", exact: true })).toBeFocused();
  const wrongText = "El jueves, Félix ira a Ensenada.";
  const wrongAnswer = page.getByRole("button", { name: wrongText, exact: true });
  const correctText = "El jueves, Félix irá a Ensenada.";
  const feedback = page.getByRole("status").filter({ hasText: "Incorrecto" });
  for (let index = 0; index < 4; index++) await page.keyboard.press("Tab");
  await expect(wrongAnswer).toBeFocused();
  await page.keyboard.press("Space");
  await expect(feedback).toContainText(`Respuesta correcta: ${correctText}`);
  await expect(feedback).toContainText("Podrás practicarla al terminar.");
  const chosenAnswer = page.getByRole("button", { name: wrongText + " Tu respuesta", exact: true });
  const markedAnswer = page.getByRole("button", { name: correctText + " Correcta", exact: true });
  await expect(markedAnswer).toBeDisabled();
  await markedAnswer.click({ force: true });
  await expect(chosenAnswer).toBeVisible();

  await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "Anterior", exact: true }).click();
  await expect(chosenAnswer).toBeVisible();
  await expect(markedAnswer).toBeDisabled();
  await expect(feedback).toContainText(`Respuesta correcta: ${correctText}`);
});

for (const skill of ["mat-enteros", "en-sentence-order"]) {
  test(`opens the mini-exam from the steps of ${skill}`, async ({ page }) => {
    await page.goto(`/#/clase/${skill}`);
    await page.getByRole("navigation", { name: "Pasos de la lección" }).getByRole("link", { name: /^Miniexamen/ }).click();
    await page.getByRole("link", { name: "Hacer miniexamen", exact: true }).click();
    await page.getByRole("button", { name: "Empezar miniexamen" }).click();
    await expect(page.getByRole("heading", { name: "Pregunta 1 de 10" })).toBeVisible();
    await expect(miniAnswerOptions(page)).toHaveCount(4);
  });
}

test("finishes a five-question legacy draft and rotates through expanded orthography forms", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "marie-cetys:mini:es-ortografia";
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, JSON.stringify({
      id: "legacy-orthography-draft", form: 0, current: 4,
      started: Date.now() - 60_000, answers: [1, 3, 0, 2, 2],
    }));
  });
  await page.goto("/#/mini/es-ortografia");
  await expect(page.getByRole("heading", { name: "Pregunta 5 de 5" })).toBeVisible();
  const previousPrompt = await page.locator("legend").innerText();
  await page.getByRole("button", { name: "Entregar miniexamen", exact: true }).click();
  await expect(page.getByText("5 de 5", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Soluciones" }).locator("details")).toHaveCount(5);
  await page.getByRole("button", { name: "Hacer otro miniexamen" }).click();
  await expect(page.getByRole("heading", { name: "10 preguntas", exact: true })).toBeVisible();
  await expect(page.getByText(/Último intento: 5 de 5/)).toBeVisible();
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  await expect(page.getByRole("heading", { name: "Pregunta 1 de 10" })).toBeVisible();
  const retakePrompts: string[] = [];
  for (let index = 0; index < 10; index++) {
    retakePrompts.push(await page.locator("legend").innerText());
    await miniAnswerOptions(page).first().click();
    if (index < 9) await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  }
  expect(retakePrompts).not.toContain(previousPrompt);
  await page.getByRole("button", { name: "Entregar miniexamen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resultado del miniexamen" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Soluciones" }).locator("details")).toHaveCount(10);
  await page.getByRole("button", { name: "Hacer otro miniexamen" }).click();
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  await expect(page.locator("legend")).not.toHaveText(retakePrompts[0]);
});

test("finishes a ten-question legacy draft on a later orthography form", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "marie-cetys:mini:es-ortografia";
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, JSON.stringify({
      id: "legacy-orthography-ten", form: 2, current: 9,
      started: Date.now() - 60_000, answers: Array(10).fill(0),
    }));
  });
  await page.goto("/#/mini/es-ortografia");
  await expect(page.getByRole("heading", { name: "Pregunta 10 de 10" })).toBeVisible();
  await page.getByRole("button", { name: "Entregar miniexamen", exact: true }).click();
  await expect(page.getByRole("region", { name: "Soluciones" }).locator("details")).toHaveCount(10);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Resultado del miniexamen" })).toBeVisible();
});

test("keeps the question order and solutions of a fifteen-question legacy draft", async ({ page }) => {
  await page.addInitScript(() => {
    const key = "marie-cetys:mini:hc-orden";
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, JSON.stringify({
      id: "legacy-cognitive-fifteen", form: 1, current: 14, started: Date.now() - 60_000,
      answers: [3, 0, 3, 2, 0, 2, 1, 3, 0, 1, 3, 0, 2, 0, 1],
    }));
  });
  await page.goto("/#/mini/hc-orden");
  await expect(page.getByRole("heading", { name: "Pregunta 15 de 15" })).toBeVisible();
  await expect(page.locator("legend")).toContainText("F va entre D y H.");
  await page.getByRole("button", { name: "Entregar miniexamen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resultado del miniexamen" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("15 de 15", { exact: true })).toBeVisible();
  const solutions = page.getByRole("region", { name: "Soluciones" });
  await expect(solutions.locator("details")).toHaveCount(15);
  await expect(solutions.getByText("Pregunta 15 · Correcta", { exact: true })).toBeVisible();
});

test("remembers a guided answer and opens its saved doubt inside the explanation", async ({ page }) => {
  await page.goto("/#/clase/es-ortografia/paso-hiato");
  const guided = await answerGuided(page, "río tiene hiato y patio tiene diptongo.");
  await expect(guided.getByText("Correcto", { exact: true })).toBeVisible();
  await guided.getByRole("button", { name: "Guardar duda", exact: true }).click();
  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  await page.reload();
  const saved = page.getByRole("link", { name: "Mayúsculas y acentuación · Hiato y diptongo", exact: true });
  await expect(saved).toHaveAttribute("href", "#/clase/es-ortografia/guiado-hiato");
  await saved.click();
  await expect(guided).toBeFocused();
  await expect(guided.getByText("Correcto", { exact: true })).toBeVisible();
});

test("finishes an example that is not saved as practice", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/clase/es-ortografia/paso-hiato");
  const example = page.getByRole("region", { name: "Ejemplo", exact: true });
  await expect(example.getByText("Primer paso, ya resuelto")).toBeVisible();
  const answer = example.locator("button.answer").filter({ hasNotText: "Hiato" }).first();
  await answer.focus();
  await answer.press("Enter");
  await expect(example.getByText(/^Tu respuesta: /)).toBeVisible();
  await expect(example.getByRole("listitem").last()).toBeFocused();
  await expect(example.locator("button.answer")).toHaveCount(0);
  await page.getByRole("link", { name: "Progreso", exact: true }).click();
  await expect(page.getByText("Español", { exact: true }).locator("..")).toContainText("Sin práctica");
});

test("sets more study time for one date and keeps the normal weekday duration", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.clock.setFixedTime(new Date("2026-11-27T20:00:00Z"));
  await page.goto("/#/plan");
  const adjusted = page.getByRole("group", { name: "Tiempo por fecha" });
  const studyDate = adjusted.getByLabel("Fecha de estudio", { exact: true });
  const dateMinutes = adjusted.getByLabel("Minutos para esa fecha", { exact: true });
  const saturday = /sábado,? 28 de noviembre/i;
  const upcoming = page.getByRole("heading", { name: "Próximas clases" }).locator("..");
  const saturdaySlot = upcoming.getByRole("listitem").filter({ hasText: saturday });
  await expect(saturdaySlot).toHaveCount(0);

  const fridayButton = upcoming.getByRole("button", { name: /Cambiar tiempo del viernes,? 27 de noviembre/i });
  await expect(fridayButton).toBeVisible();
  await fridayButton.press("Enter");
  await expect(studyDate).toHaveValue("2026-11-27");
  await expect(dateMinutes).toHaveValue("60");
  await expect(dateMinutes).toBeFocused();

  await studyDate.fill("2026-11-28");
  await dateMinutes.fill("90");
  await adjusted.getByRole("button", { name: "Añadir tiempo", exact: true }).click();
  await page.getByRole("button", { name: "Guardar plan", exact: true }).click();

  await expect(saturdaySlot).toContainText("90 min");
  await expect(upcoming.getByRole("listitem").filter({ hasText: /viernes,? 27 de noviembre/i })).toContainText("60 min");
  await page.reload();
  await expect(adjusted.getByRole("listitem").filter({ hasText: saturday })).toContainText("90 min");
  await adjusted.getByRole("button", { name: /Cambiar tiempo del sábado,? 28 de noviembre/i }).click();
  await expect(studyDate).toHaveValue("2026-11-28");
  await expect(dateMinutes).toHaveValue("90");
  await expect(dateMinutes).toBeFocused();
  await dateMinutes.fill("105");
  await adjusted.getByRole("button", { name: "Actualizar tiempo", exact: true }).click();
  await page.getByRole("button", { name: "Guardar plan", exact: true }).click();
  await expect(saturdaySlot).toContainText("105 min");
  await expect(page.getByLabel("Minutos al día", { exact: true })).toHaveValue("60");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

  await page.getByRole("link", { name: "Hoy", exact: true }).click();
  await expect(page.getByRole("region", { name: "Esta semana" })).toContainText("de 2 h 45 min");

  await page.goto("/#/plan");
  await adjusted.getByRole("button", { name: /Quitar tiempo del sábado/i }).click();
  await page.getByRole("button", { name: "Guardar plan", exact: true }).click();
  await expect(saturdaySlot).toHaveCount(0);
});

for (const lesson of ["mat-areas", "en-verb-forms", "es-comprension"]) {
  test(`shows one rule at a time and the whole explanation for ${lesson}`, async ({ page }) => {
    await page.goto(`/#/clase/${lesson}`);
    await expect(page.getByRole("note", { name: "Ojo con esta trampa" })).toHaveCount(1);
    await expect(page.locator(".worked-example")).toHaveCount(1);
    await page.getByRole("link", { name: "Leer toda la explicación", exact: true }).click();
    await expect.poll(() => page.getByRole("note", { name: "Ojo con esta trampa" }).count()).toBeGreaterThanOrEqual(2);
    await expect(page.locator(".worked-example")).toHaveCount(0);
    await page.getByRole("link", { name: "Practicar esta regla" }).last().click();
    await expect(page.getByRole("region", { name: "1. Practica con ayuda", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Siguiente: Miniexamen/ })).toHaveAttribute("href", `#/clase/${lesson}/examen`);
  });
}

test("the diagram controls change the drawing and its text", async ({ page }) => {
  await page.goto("/#/clase/mat-enteros/paso-recta-y-distancia");
  const slider = page.getByRole("slider", { name: "Mueve el punto" });
  await slider.focus();
  await slider.press("End");
  await expect(page.getByRole("img", { name: /El punto está en 6, a 6 unidades del cero/ })).toBeVisible();
  await page.goto("/#/clase/mat-probabilidad/paso-con-y-sin-reemplazo");
  await page.getByRole("button", { name: "Con reemplazo", exact: true }).click();
  await expect(page.locator(".rule-figure figcaption")).toContainText("9/25");
});

async function serveLocalApp(route: Route, baseURL: string) {
  const { pathname, search } = new URL(route.request().url());
  const path = pathname.replace(/^\/piensa(?=\/)/, "");
  const response = await route.fetch({ url: new URL(path + search, baseURL).href });
  await route.fulfill({ response });
}

test("the alternate site keeps local study and links to the canonical sign-in", async ({ page, context, baseURL }) => {
  const legacyRequests: string[] = [];
  await page.addInitScript(() => {
    if (location.origin === "https://math.musel.dev") localStorage.setItem("marie-cetys:sync-active", "1");
  });
  await context.route("https://math.musel.dev/**", async route => {
    if (/\/api\/progress(?:\/session)?$/.test(new URL(route.request().url()).pathname)) {
      legacyRequests.push(route.request().url());
      return route.fulfill({ status: 404 });
    }
    return serveLocalApp(route, baseURL!);
  });
  const signIn = "https://piensa.musel.dev/#/sesion";
  await page.goto("https://math.musel.dev/piensa/");
  await expect(page.getByRole("link", { name: "Estudiar sin cronómetro", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Iniciar sesión", exact: true })).toHaveAttribute("href", signIn);

  await page.getByRole("link", { name: "Plan", exact: true }).click();
  const panel = page.getByRole("region", { name: "Sincronizar progreso", exact: true });
  await expect(panel.getByRole("link", { name: "Abrir inicio de sesión", exact: true })).toHaveAttribute("href", signIn);

  await page.goto("https://math.musel.dev/piensa/#/sesion");
  await expect(panel.getByRole("link", { name: "Abrir inicio de sesión", exact: true })).toHaveAttribute("href", signIn);
  await expect(page.getByLabel("Contraseña", { exact: true })).toHaveCount(0);
  expect(legacyRequests).toEqual([]);
});

test("imports alternate local progress only after confirmation in the popup", async ({ page, context, baseURL }) => {
  let remote = { revision: 0, state: null };
  await context.route("https://piensa.musel.dev/**", async route => {
    const request = route.request();
    if (new URL(request.url()).pathname !== "/api/progress") return serveLocalApp(route, baseURL!);
    if (request.method() === "PUT") remote = { revision: remote.revision + 1, state: request.postDataJSON().state };
    await route.fulfill({ json: remote });
  });
  await context.route("https://math.musel.dev/**", route => serveLocalApp(route, baseURL!));

  await page.goto("https://math.musel.dev/piensa/#/clase/hc-orden");
  const practice = page.locator(".practice-block").first();
  await practice.getByRole("radio", { name: "H–G–C–F", exact: true }).check();
  await practice.getByRole("button", { name: "Comprobar", exact: true }).click();
  await expect(practice.getByText("Correcto", { exact: true })).toBeVisible();

  await page.goto("https://piensa.musel.dev/#/plan");
  await expect(page.getByText("Este dispositivo está sincronizado.", { exact: true })).toBeVisible();
  const openPopup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Importar de math.musel.dev", exact: true }).click();
  const popup = await openPopup;
  const send = popup.getByRole("button", { name: "Enviar a piensa.musel.dev", exact: true });
  await expect(send).toBeVisible();
  expect(remote).toMatchObject({ state: { attempts: [] } });
  await send.click();
  await expect(page.getByText("Progreso anterior importado.", { exact: true })).toBeVisible();
  expect(remote).toMatchObject({ state: { attempts: [expect.objectContaining({ item: expect.any(String) })] } });
});

test("syncs local history between two devices and uploads work after a connection failure", async ({ page, browser }) => {
  const key = "a".repeat(64);
  let password = key;
  const progressKey = "marie-cetys:study:v1";
  const second = await browser.newPage();
  const start = new Date("2026-11-24T20:00:00Z");
  await page.clock.setFixedTime(start);
  await second.clock.setFixedTime(start);
  let revision = 0;
  const remote: { state: { attempts: { id: string; item: string }[]; settings: { minutes: number } } | null } = { state: null };

  async function mock(device: typeof page) {
    let connected = false;
    let offline = false;
    await device.route(/\/api\/progress(?:\/session)?$/, async route => {
      const request = route.request();
      const method = request.method();
      if (offline) return route.abort("internetdisconnected");
      if (new URL(request.url()).pathname.endsWith("/session")) {
        if (method === "DELETE") {
          connected = false;
          return route.fulfill({ status: 204 });
        }
        const body = request.postDataJSON();
        if (method === "PUT") {
          if (!connected || body.currentPassword !== password) return route.fulfill({ status: 401 });
          password = body.password;
          return route.fulfill({ status: 204 });
        }
        connected = body.username === "marie" && body.password === password;
        return route.fulfill({ status: connected ? 204 : 401 });
      }
      if (!connected) return route.fulfill({ status: 401 });
      if (method === "PUT") {
        const update = request.postDataJSON();
        if (update.revision !== revision) return route.fulfill({ status: 409 });
        remote.state = update.state;
        revision++;
      }
      return route.fulfill({ json: { revision, state: remote.state } });
    });
    return { setOffline: (value: boolean) => { offline = value; } };
  }

  const panel = (device: typeof page) => device.getByRole("region", { name: "Sincronizar progreso", exact: true });
  async function connect(device: typeof page, credential: string) {
    await device.getByRole("link", { name: "Iniciar sesión", exact: true }).click();
    const sync = panel(device);
    await expect(device.getByRole("heading", { name: "Iniciar sesión", exact: true })).toBeVisible();
    await expect(sync.getByLabel("Usuario", { exact: true })).toHaveAttribute("autocomplete", "username");
    const field = sync.getByLabel("Contraseña", { exact: true });
    await expect(field).toHaveAttribute("autocomplete", "current-password");
    await field.fill(credential);
    await sync.getByRole("button", { name: "Iniciar sesión", exact: true }).click();
    await expect(sync.getByText("Este dispositivo está sincronizado.", { exact: true })).toBeVisible();
  }

  try {
    await mock(page);
    const device = await mock(second);
    await page.goto("/#/clase/hc-orden");
    const firstPractice = page.locator(".practice-block").first();
    await firstPractice.getByRole("radio", { name: "H–G–C–F", exact: true }).check();
    await firstPractice.getByRole("button", { name: "Comprobar", exact: true }).click();
    await expect(firstPractice.getByText("Correcto", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Hoy", exact: true }).click();
    await connect(page, key);
    await expect.poll(() => remote.state?.attempts.length).toBe(1);
    const chosen = "mi contraseña de prueba";
    await panel(page).getByText("Cambiar contraseña", { exact: true }).click();
    await panel(page).getByLabel("Contraseña actual", { exact: true }).fill(key);
    await panel(page).getByLabel("Nueva contraseña", { exact: true }).fill(chosen);
    await panel(page).getByRole("button", { name: "Guardar contraseña", exact: true }).click();
    await expect(panel(page).getByText("Contraseña guardada.", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Plan", exact: true }).click();
    await page.getByLabel("Minutos al día", { exact: true }).fill("75");
    await page.getByRole("button", { name: "Guardar plan", exact: true }).click();
    await expect.poll(() => remote.state?.settings.minutes).toBe(75);

    await second.goto("/#/");
    await connect(second, chosen);
    await second.getByRole("link", { name: "Plan", exact: true }).click();
    await expect(second.getByLabel("Minutos al día", { exact: true })).toHaveValue("75");
    await second.getByRole("link", { name: "Progreso", exact: true }).click();
    await expect(second.getByText("100%", { exact: true })).toBeVisible();

    device.setOffline(true);
    await second.goto("/#/clase/es-ortografia/guiado-hiato");
    await answerGuided(second, "río tiene hiato y patio tiene diptongo.");
    await second.getByRole("link", { name: "Plan", exact: true }).click();
    await expect(panel(second).getByText(/No se pudo sincronizar/)).toBeVisible();
    expect(await second.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).attempts.length, progressKey)).toBe(2);
    expect(remote.state?.attempts.length).toBe(1);

    device.setOffline(false);
    await panel(second).getByRole("button", { name: "Sincronizar ahora", exact: true }).click();
    await expect.poll(() => remote.state?.attempts.length).toBe(2);
    await panel(page).getByRole("button", { name: "Sincronizar ahora", exact: true }).click();
    await expect.poll(() => page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).attempts.length, progressKey)).toBe(2);
    await panel(page).getByRole("button", { name: "Cerrar sesión", exact: true }).click();
    await expect(page.getByRole("link", { name: "Abrir inicio de sesión", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Hoy", exact: true }).click();
    await expect(page.getByText("Tu sesión terminó.", { exact: true })).toHaveCount(0);
    await expect.poll(() => page.evaluate(storageKey => JSON.parse(localStorage.getItem(storageKey)!).attempts.length, progressKey)).toBe(2);
  } finally {
    await second.close();
  }
});

test("carries over missed review days and highlights slow exam pace in progress", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-26T20:00:00Z") });
  await page.addInitScript(() => {
    const key = "marie-cetys:study:v1";
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      version: 1,
      settings: { start: "2026-11-20", exam: "", weekdays: [1, 2, 3, 4, 5], minutes: 60, exceptions: [], minutesByDate: {} },
      pinned: "",
      attempts: [
        { id: "m1", at: 1, day: "2026-11-20", skill: "mat-ecuaciones", item: "mat-ecuaciones:0", correct: false, help: false, seconds: 45, mode: "practice", selection: 0 },
        { id: "m2", at: 2, day: "2026-11-20", skill: "hc-orden", item: "hc-orden:0", correct: true, help: false, seconds: 85, mode: "practice", selection: 1 },
      ],
      classes: [],
      miniResults: [],
      flagged: [],
    }));
  });

  await page.goto("/");
  await page.getByRole("list", { name: "Plan de hoy" }).getByRole("link", { name: /Repaso/ }).click();
  await expect(page.getByRole("heading", { name: "4 preguntas para hoy", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Empezar repaso", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pregunta 1 de 4", exact: true })).toBeVisible();
  // Take 70 seconds (> 60s target for math / > 50s for cognitive) so exam-pace feedback flags slowness.
  await page.clock.runFor(70_000);
  await page.getByRole("group").getByRole("button").first().click();
  await expect(page.getByRole("status").filter({ hasText: /Lento|Muy lento/ })).toBeVisible();

  await page.getByRole("button", { name: "Terminar ahora", exact: true }).click();
  await page.getByRole("button", { name: "Entregar de todos modos", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resultado del repaso", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar repaso \(\d+\)/ })).toBeVisible();

  await page.getByRole("link", { name: "Ver progreso", exact: true }).click();
  await expect(page.getByText(/a ritmo de examen/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Temas para retomar" }).or(page.locator(".panel").filter({ hasText: "Temas para retomar" }))).toContainText(/Lento/);
});

test("renders powers, stacked fractions, and radicals cleanly without raw carets or mobile overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/clase/mat-potencias");
  await expect(page.locator("sup.math-sup").first()).toBeVisible();
  await expect(page.locator(".math-rad").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText("^");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  await page.goto("/#/clase/mat-fracciones-algebraicas");
  await expect(page.locator(".math-frac").first()).toBeVisible();
  await expect(page.locator("sup.math-sup").first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test("finishes a lesson without the timer and shows the day as done", async ({ page }) => {
  await page.goto("/#/mini/hc-orden");
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  for (let index = 0; index < 10; index++) {
    await miniAnswerOptions(page).first().click();
    if (index < 9) await page.getByRole("button", { name: "Siguiente", exact: true }).click();
  }
  await page.getByRole("button", { name: "Entregar miniexamen" }).click();
  await page.getByRole("link", { name: /antes|centro|pistas/i }).first().click();
  await expect(page).toHaveURL(/#\/clase\/hc-orden\/refuerzo-/);
  await page.goBack();
  await page.getByRole("button", { name: "Marcar la lección como terminada" }).click();
  await page.getByRole("link", { name: "Ir a Hoy", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Terminaste lo de hoy" })).toBeVisible();
  await expect(page.locator(".day-facts")).toContainText("10");
});

test("says that the session ended without losing the local progress", async ({ page }) => {
  await page.route(/\/api\/progress$/, route => route.fulfill({ status: 401 }));
  await page.addInitScript(() => {
    localStorage.setItem("marie-cetys:sync-active", "1");
    localStorage.setItem("marie-cetys:sync-baseline", "{}");
  });
  await page.goto("/");
  await expect(page.getByText("Tu sesión terminó.", { exact: true })).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("marie-cetys:sync-active"));
});

test("hides the phone navigation while a question is open", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#/mini/hc-orden");
  const navigation = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(navigation).toBeVisible();
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  await expect(navigation).toBeHidden();
  await page.getByRole("link", { name: "Volver a la lección" }).click();
  await expect(navigation).toBeVisible();
});

test("corrects a mini-exam error with a new exercise and remembers it on another visit", async ({ page }) => {
  await page.goto("/#/mini/hc-orden");
  const { exam: items, all } = await lessonQuestions(page, "hc-orden");
  await page.getByRole("button", { name: "Empezar miniexamen" }).click();
  for (const [index, item] of items.entries()) {
    await page.locator("button.answer").nth(index === 0 ? (item.answer + 1) % 4 : item.answer).click();
    await page.getByRole("button", { name: index < items.length - 1 ? "Siguiente" : "Entregar miniexamen", exact: true }).click();
  }
  const rules = page.getByRole("heading", { name: "Reglas que te conviene practicar" }).locator("..");
  await expect(rules).toContainText("1 error");
  await page.getByRole("link", { name: "Practicar lo que fallé" }).click();

  await expect(page.getByText("En el último miniexamen tuviste 1 error en esta regla.")).toBeVisible();
  const practice = page.getByRole("region", { name: "Ejercicio de refuerzo" });
  const prompt = await practice.locator("legend").innerText();
  expect(items.map(item => item.prompt)).not.toContain(prompt);
  const question = all.find(item => item.prompt === prompt)!;
  await practice.getByRole("radio").nth((question.answer + 1) % 4).check();
  await practice.getByRole("button", { name: "Comprobar" }).click();
  await expect(page.getByText("Todavía no.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Resolver otra" }).click();

  const another = page.locator(".practice-block");
  await expect(another.locator("legend")).not.toHaveText(prompt);
  const nextPrompt = await another.locator("legend").innerText();
  const next = all.find(item => item.prompt === nextPrompt)!;
  await another.getByRole("radio").nth(next.answer).check();
  await another.getByRole("button", { name: "Comprobar" }).click();
  await expect(page.getByText("Corregiste el error del miniexamen.")).toBeVisible();
  await page.getByRole("link", { name: "Volver al miniexamen" }).click();
  await expect(rules).toContainText("Corregida");
  await expect(page.getByRole("link", { name: "Practicar lo que fallé" })).toHaveCount(0);
  // The link also opens the result when this tab did not take the test.
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(rules).toContainText("Corregida");
});

test("the latest practice decides the message of a rule after the page opens again", async ({ page }) => {
  await page.goto("/#/clase/mat-enteros/paso-recta-y-distancia");
  const { all } = await lessonQuestions(page, "mat-enteros");
  const answerOf = async (area: Locator) => {
    const prompt = await area.locator("legend .sr-only, legend").first().evaluate(element => element.textContent);
    return all.find(item => item.prompt === prompt)!.answer;
  };
  const guided = page.getByRole("region", { name: "1. Practica con ayuda", exact: true });
  const guidedAnswer = await answerOf(guided);
  await guided.getByRole("radio").nth((guidedAnswer + 1) % 4).check();
  await guided.getByRole("button", { name: "Comprobar" }).click();
  // The keyboard goes back to an answer that is still open.
  await expect(guided.locator("input[type=radio]:enabled").first()).toBeFocused();
  await guided.getByRole("radio").nth(guidedAnswer).check();
  await guided.getByRole("button", { name: "Comprobar" }).click();
  const alone = page.getByRole("region", { name: "2. Ahora sin ayuda", exact: true });
  await alone.getByRole("radio").nth((await answerOf(alone) + 1) % 4).check();
  await alone.getByRole("button", { name: "Comprobar" }).click();
  await page.getByRole("button", { name: "Resolver otra" }).click();
  const extra = page.locator(".practice-block").nth(2);
  await extra.getByRole("radio").nth(await answerOf(extra)).check();
  await extra.getByRole("button", { name: "Comprobar" }).click();
  await expect(page.getByText("Ya puedes con esta regla.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Ya puedes con esta regla.")).toBeVisible();
  await expect(guided.getByText("Primer intento", { exact: true })).toBeVisible();
});

test("an unknown step opens the place where the student left off", async ({ page }) => {
  await page.goto("/#/clase/mat-areas/paso-no-existe");
  await expect(page.getByText("Paso 1 de 3", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "1. Practica con ayuda", exact: true })).toBeVisible();
});
