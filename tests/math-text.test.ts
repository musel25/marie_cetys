import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { MathText } from "../src/MathText";

function render(text: string, math = false) {
  return renderToStaticMarkup(createElement(MathText, { text, math }));
}

test("MathText renders caret exponents and Unicode superscripts as uniform <sup> tags", () => {
  const caret = render("Simplifica 2^9 y x^(n+1)", true);
  assert.ok(caret.includes('2<sup class="math-sup">9</sup>'));
  assert.ok(caret.includes('x<sup class="math-sup">n+1</sup>'));
  assert.ok(!caret.includes("^"));

  const unicode = render("10⁻³ y a⁴ · a³ ÷ a² y 12 cm³", true);
  assert.ok(unicode.includes('10<sup class="math-sup">−3</sup>'));
  assert.ok(unicode.includes('a<sup class="math-sup">4</sup>'));
  assert.ok(unicode.includes('cm<sup class="math-sup">3</sup>'));
});

test("MathText renders Unicode subscripts cleanly", () => {
  const html = render("(y₂ − y₁)/(x₂ − x₁)", true);
  assert.ok(html.includes('class="math-frac"'));
  assert.ok(html.includes('y<sub class="math-sub">2</sub>'));
  assert.ok(html.includes('x<sub class="math-sub">1</sub>'));
});

test("MathText renders stacked fractions and nested radicals with overbar", () => {
  const frac = render("Calcula 3/4 + 2/5", true);
  assert.ok(frac.includes('class="math-frac"'));
  assert.ok(frac.includes('<span class="math-num">3</span>'));
  assert.ok(frac.includes('<span class="math-den">4</span>'));

  const alg = render("Simplifica (x² − 9)/(x − 3)", true);
  assert.ok(alg.includes('class="math-frac"'));
  assert.ok(alg.includes('x<sup class="math-sup">2</sup> − 9'));
  assert.ok(alg.includes('<span class="math-den">x − 3</span>'));

  const nested = render("t = (√(s + 9))/2", true);
  assert.ok(nested.includes('class="math-frac"'));
  assert.ok(nested.includes('class="math-rad"'));
  assert.ok(nested.includes('<span class="math-rad-body">s + 9</span>'));
  assert.ok(nested.includes('<span class="math-den">2</span>'));
});

test("MathText preserves prices, Spanish/English slash pairs, blanks, times, and words", () => {
  const prices = render("Cuesta $840 con 20 % de descuento y queda en $672.", true);
  assert.ok(prices.includes("$840"));
  assert.ok(prices.includes("$672"));
  assert.ok(!prices.includes("math-frac"));

  const esPairs = render("porqué / porque y Tú / tú y 8:00 a 19:00", false);
  assert.ok(!esPairs.includes("math-frac"));
  assert.ok(esPairs.includes("porqué / porque"));

  const enWords = render("yes/no and was/were and ____ and -ing", false);
  assert.ok(!enWords.includes("math-frac"));
  assert.ok(enWords.includes("yes/no"));
  assert.ok(enWords.includes("was/were"));
  assert.ok(enWords.includes("____"));
});

test("MathText keeps trailing punctuation outside fractions and radicals and stacks θ/360", () => {
  const fracPunct = render("Queda 2/3, luego 4/5.", true);
  assert.ok(fracPunct.includes('<span class="math-den">3</span></span>,'));
  assert.ok(fracPunct.includes('<span class="math-den">5</span></span>.'));

  const radPunct = render("Calcula √9. Luego √2, sin redondear.", true);
  assert.ok(radPunct.includes('<span class="math-rad-body">9</span><span class="sr-only">)</span></span>.'));
  assert.ok(radPunct.includes('<span class="math-rad-body">2</span><span class="sr-only">)</span></span>,'));

  const theta = render("La fracción es θ/360.", true);
  assert.ok(theta.includes('<span class="math-num">θ</span>'));
  assert.ok(theta.includes('<span class="math-den">360</span></span>.'));
});
