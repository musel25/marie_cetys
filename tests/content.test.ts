import assert from "node:assert/strict";
import { test } from "node:test";
import { areaOrder, areas, byArea, curriculum, expectedMiniFormCount, lessonById, miniQuestionCount } from "../src/content";
import { ruleOfQuestionId } from "../src/content/bank";
import { guidedSections } from "../src/content/guides";
import { generatedQuestionId, generatorTemplates } from "../src/content/generators";
import { currentMiniForms, miniFormCount, miniQuestions } from "../src/content/mini";
import { questions } from "../src/study";

test("each exam area has enough original questions for a timed section and ordered skill prerequisites", () => {
  const lessons = new Set<string>();
  const prompts = new Set<string>();
  const itemIds = new Set<string>();

  for (const lesson of curriculum) {
    assert.match(lesson.id, new RegExp(`^${lesson.area}-[a-z-]+$`));
    assert.ok(!lessons.has(lesson.id), lesson.id);
    assert.ok(lesson.prerequisiteIds.every(id => lessons.has(id)), lesson.id);
    assert.ok(lesson.title && lesson.objective && lesson.source);
    const guided = guidedSections(lesson);
    assert.ok(guided.length >= 2, lesson.id);
    for (const section of guided) {
      assert.match(section.id, /^[a-z-]+$/);
      assert.ok(section.title.trim() && section.points.length >= 2 && section.points.every(point => point.trim()), lesson.id);
      assert.ok(section.intuition?.trim(), `${lesson.id}:${section.id}:intuition`);
      assert.ok(section.quickTest?.trim(), `${lesson.id}:${section.id}:quickTest`);
      assert.ok(
        section.contrast?.wrong?.trim() && section.contrast?.right?.trim() && section.contrast?.why?.trim(),
        `${lesson.id}:${section.id}:contrast`,
      );
      assert.ok(section.example.prompt.trim() && section.example.steps.length >= 2, section.id);
      for (const step of section.example.steps) {
        assert.ok(step.prompt.trim() && step.explanation.trim(), section.id);
        assert.ok(step.options.length >= 2 && step.options.every(option => option.trim()), section.id);
        assert.equal(new Set(step.options).size, step.options.length, section.id);
        assert.ok(Number.isInteger(step.answer) && step.answer >= 0 && step.answer < step.options.length, section.id);
      }
    }
    assert.ok(lesson.exercises.filter(exercise => exercise.difficulty === "base").length >= 3, lesson.id);
    assert.ok(lesson.exercises.filter(exercise => exercise.difficulty === "exam").length >= 4, lesson.id);
    assert.ok(lesson.exercises.some(exercise => exercise.difficulty === "challenge"), lesson.id);
    lessons.add(lesson.id);
    for (const item of [...questions(lesson), ...guided.flatMap(section => [section.question, section.followUpQuestion])]) {
      assert.ok(!itemIds.has(item.id), item.id);
      assert.ok(!prompts.has(item.prompt), item.id);
      assert.equal(item.options.length, 4, item.id);
      assert.equal(new Set(item.options.map(option => option.trim())).size, 4, item.id);
      assert.ok(item.options.every(option => option.trim()), item.id);
      assert.ok(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < 4, item.id);
      assert.ok(item.explanation.trim() && item.hint.trim(), item.id);
      itemIds.add(item.id);
      prompts.add(item.prompt);
    }
  }
  for (const area of areaOrder) {
    assert.ok(byArea[area].flatMap(lesson => lesson.exercises).length >= areas[area].count);
  }
});

test("every mini-exam has ten distinct questions with alternatives to the guided practice", () => {
  const prompts = new Set(curriculum.flatMap(lesson => [...questions(lesson), ...guidedSections(lesson).flatMap(section => [section.question, section.followUpQuestion])].map(item => item.prompt)));
  for (const lesson of curriculum) {
    const bank = new Map(lesson.exercises.map(item => [item.prompt, item]));
    const originalCount = lesson.id === "es-ortografia" ? 10 : 5;
    const formCount = miniFormCount(lesson.id);
    assert.equal(formCount, expectedMiniFormCount(lesson), lesson.id);
    const originalForms = lesson.area === "hc" || lesson.id === "es-ortografia" ? 3 : 1;
    assert.equal(currentMiniForms(lesson.id).length, originalForms, lesson.id);
    const extensions = new Set<string>();
    for (let form = 0; form < originalForms; form++) {
      const items = miniQuestions(lesson.id, form);
      assert.equal(items.length, miniQuestionCount, lesson.id);
      assert.equal(items.length, 10, lesson.id);
      assert.equal(new Set(items.map(item => item.prompt)).size, items.length, lesson.id);
      if (lesson.area === "hc") {
        assert.deepEqual(items.slice(0, originalCount).map(item => item.difficulty), ["base", "base", "exam", "exam", "exam"]);
      }
      for (const item of items.slice(0, originalCount)) {
        assert.equal(item.options.length, 4, item.id);
        assert.equal(new Set(item.options.map(option => option.trim())).size, 4, item.id);
        assert.ok(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < 4, item.id);
        assert.ok(item.options.every(option => option.trim()), item.id);
        assert.ok(item.explanation.trim() && item.hint.trim(), item.id);
        assert.ok(!prompts.has(item.prompt), item.id);
        prompts.add(item.prompt);
      }
      const extension = items.slice(originalCount);
      for (const { id, skill, ...exercise } of extension) {
        assert.equal(skill, lesson.id, id);
        assert.deepEqual(exercise, bank.get(exercise.prompt), id);
      }
      if (extension.length) {
        const promptSet = JSON.stringify(extension.map(item => item.prompt).sort());
        assert.ok(!extensions.has(promptSet), lesson.id);
        extensions.add(promptSet);
      }
    }
  }
});

test("earlier 15-question results and generated questions also point to a section", () => {
  for (const lesson of curriculum) {
    const sections = new Set(guidedSections(lesson).map(section => section.id));
    const ids = [
      ...Array.from({ length: miniFormCount(lesson.id) }, (_, form) => miniQuestions(lesson.id, form, 15)).flat().map(item => item.id),
      ...generatorTemplates(lesson.id).map(template => generatedQuestionId(lesson.id, template.id, 1000)),
    ];
    for (const id of ids) assert.ok(sections.has(ruleOfQuestionId(id) ?? ""), `${id} -> ${ruleOfQuestionId(id)}`);
  }
});

test("every new mini-exam asks about every rule, and a revision changes one question of its old form", () => {
  for (const lesson of curriculum) {
    const forms = currentMiniForms(lesson.id);
    const known = new Set(Array.from({ length: forms.length }, (_, form) => miniQuestions(lesson.id, form)).flat().map(item => item.prompt));
    for (const [place, form] of forms.entries()) {
      const items = miniQuestions(lesson.id, form);
      assert.equal(new Set(items.map(item => item.prompt)).size, miniQuestionCount, lesson.id);
      const rules = new Set(items.map(item => ruleOfQuestionId(item.id)));
      for (const section of guidedSections(lesson)) assert.ok(rules.has(section.id), `${lesson.id} form ${form} omits ${section.id}`);
      if (form === place) continue;
      const old = miniQuestions(lesson.id, place);
      const changed = items.filter((item, index) => item.prompt !== old[index].prompt);
      assert.equal(changed.length, 1, lesson.id);
      assert.ok(!known.has(changed[0].prompt), changed[0].id);
      assert.equal(new Set(changed[0].options).size, 4, changed[0].id);
      assert.equal(items[0].id, `${lesson.id}:mini:${form}:0`);
    }
  }
});

test("appending a bank question does not change a saved mini-exam form", () => {
  const lesson = lessonById.get("hc-analogias")!;
  const savedForm = miniQuestions(lesson.id, 1);
  lesson.exercises.push({ ...lesson.exercises[0], prompt: "Future addition" });
  try {
    assert.deepEqual(miniQuestions(lesson.id, 1), savedForm);
  } finally {
    lesson.exercises.pop();
  }
});

test("every bank and mini-exam question points to a section of its lesson", () => {
  for (const lesson of curriculum) {
    const sections = new Set(guidedSections(lesson).map(section => section.id));
    const ids = [...questions(lesson), ...Array.from({ length: miniFormCount(lesson.id) }, (_, form) => miniQuestions(lesson.id, form)).flat()].map(item => item.id);
    for (const id of ids) assert.ok(sections.has(ruleOfQuestionId(id) ?? ""), `${id} -> ${ruleOfQuestionId(id)}`);
    for (const section of sections) assert.ok(questions(lesson).some(item => ruleOfQuestionId(item.id) === section), `${lesson.id}:${section} has no practice`);
  }
});
