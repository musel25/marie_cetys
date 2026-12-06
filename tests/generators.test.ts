import assert from "node:assert/strict";
import { test } from "node:test";
import { lessonById } from "../src/content";
import { generatedQuestionId, generatorSkills, generatorTemplates, generateVariant, parseGeneratedQuestionId, resolveGeneratedQuestion } from "../src/content/generators";

test("every math and structured cognitive generator produces valid deterministic questions", () => {
  const skills = generatorSkills();
  assert.equal(skills.length, 20);
  for (const skill of skills) {
    assert.ok(lessonById.has(skill), `Unknown skill ${skill}`);
    const templates = generatorTemplates(skill);
    assert.deepEqual(templates.map(template => template.difficulty).sort(), ["base", "challenge", "exam"], skill);
    for (const template of templates) {
      const prompts = new Set<string>();
      for (let seed = 1001; seed <= 1020; seed++) {
        const id = generatedQuestionId(skill, template.id, seed);
        assert.ok(id.length <= 100, id);
        assert.deepEqual(parseGeneratedQuestionId(id), { skill, templateId: template.id, seed });
        const question = resolveGeneratedQuestion(id);
        assert.ok(question, id);
        assert.equal(question.id, id);
        assert.equal(question.skill, skill);
        assert.equal(question.difficulty, template.difficulty);
        assert.ok(question.prompt.trim().length > 10, id);
        assert.equal(question.options.length, 4, id);
        assert.equal(new Set(question.options.map(option => option.trim())).size, 4, `${id}: duplicate options ${question.options.join(" | ")}`);
        assert.ok(question.options.every(option => option.trim().length > 0), id);
        assert.ok(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4, id);
        assert.ok(question.explanation.trim().length > 10, id);
        assert.ok(question.hint.trim().length > 5, id);
        for (const text of [question.prompt, ...question.options, question.explanation, question.hint]) {
          assert.ok(!text.includes("^"), `Raw caret exponent found in ${id}: ${text}`);
        }
        assert.deepEqual(resolveGeneratedQuestion(id), question);
        prompts.add(question.prompt);
      }
      assert.ok(prompts.size >= 3, `${skill}:${template.id} should vary prompts across seeds`);
    }
  }
});

test("generateVariant avoids excluded ids and prompts while preferring the requested difficulty", () => {
  const first = generateVariant("mat-ecuaciones", "exam", 42);
  assert.ok(first);
  assert.equal(first.difficulty, "exam");
  const second = generateVariant("mat-ecuaciones", "exam", 42, new Set([first.id]), new Set([first.prompt]));
  assert.ok(second);
  assert.notEqual(second.id, first.id);
  assert.notEqual(second.prompt, first.prompt);
});
