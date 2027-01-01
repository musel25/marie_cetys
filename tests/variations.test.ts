import assert from "node:assert/strict";
import { test } from "node:test";
import { curriculum, lessonById } from "../src/content";
import { allLessonQuestions, resolveQuestion, ruleOfQuestionId } from "../src/content/bank";
import { hasGenerator } from "../src/content/generators";
import { guidedSections } from "../src/content/guides";
import { miniFormCount, miniQuestions } from "../src/content/mini";
import { lessonVariations, variationSkills } from "../src/content/variations";
import { questions, retryQuestionFor } from "../src/study";

test("every non-generator lesson has curated method-grouped variations without duplicate prompts", () => {
  const nonGenerated = curriculum.filter(lesson => !hasGenerator(lesson.id)).map(lesson => lesson.id).sort();
  assert.deepEqual([...variationSkills()].sort(), nonGenerated);
  assert.equal(nonGenerated.length, 19);

  const existingPrompts = new Set<string>();
  for (const lesson of curriculum) {
    for (const item of questions(lesson)) existingPrompts.add(item.prompt);
    for (const section of guidedSections(lesson)) {
      existingPrompts.add(section.question.prompt);
      existingPrompts.add(section.followUpQuestion.prompt);
    }
    const forms = miniFormCount(lesson.id);
    for (let form = 0; form < forms; form++) {
      for (const item of miniQuestions(lesson.id, form)) existingPrompts.add(item.prompt);
    }
  }

  const variationIds = new Set<string>();
  for (const skill of curriculum.map(lesson => lesson.id).filter(id => lessonVariations(id).length > 0)) {
    const lesson = lessonById.get(skill)!;
    const validRules = new Set(guidedSections(lesson).map(section => section.id));
    const variations = lessonVariations(skill);
    if (nonGenerated.includes(skill)) {
      assert.ok(variations.length >= 6, skill);
      const difficulties = new Set(variations.map(item => item.difficulty));
      assert.ok(difficulties.has("base") && difficulties.has("exam") && difficulties.has("challenge"), skill);
    }

    for (const item of variations) {
      assert.ok(item.id.length <= 100, item.id);
      assert.ok(!variationIds.has(item.id), item.id);
      assert.ok(validRules.has(item.rule), `${item.id} has unknown rule ${item.rule}`);
      assert.equal(ruleOfQuestionId(item.id), item.rule, item.id);
      assert.ok(!existingPrompts.has(item.prompt), `Duplicate prompt in ${item.id}`);
      assert.equal(item.options.length, 4, item.id);
      assert.equal(new Set(item.options.map(option => option.trim())).size, 4, item.id);
      assert.ok(item.options.every(option => option.trim().length > 0), item.id);
      assert.ok(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < 4, item.id);
      assert.ok(item.explanation.trim().length > 10, item.id);
      assert.ok(item.hint.trim().length > 5, item.id);
      assert.deepEqual(resolveQuestion(item.id), item);
      variationIds.add(item.id);
      existingPrompts.add(item.prompt);
    }
    assert.ok(allLessonQuestions(lesson).some(item => item.id === variations[0].id), skill);
  }
});

test("missed guided or verbal variations retry with a sibling testing the exact same rule", () => {
  const guided = resolveQuestion("es-ortografia:guiado-porques")!;
  assert.ok(guided);
  const retry = retryQuestionFor(guided, new Set([guided.id]), new Set([guided.prompt]), 42);
  assert.notEqual(retry.id, guided.id);
  assert.equal(ruleOfQuestionId(retry.id), "porques");

  const enVar = resolveQuestion("en-verb-forms:var:activa-pasiva:0")!;
  assert.ok(enVar);
  const enRetry = retryQuestionFor(enVar, new Set([enVar.id]), new Set([enVar.prompt]), 99);
  assert.notEqual(enRetry.id, enVar.id);
  assert.equal(ruleOfQuestionId(enRetry.id), "activa-pasiva");
});
