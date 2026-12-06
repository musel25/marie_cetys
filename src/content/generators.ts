import type { Difficulty, Exercise, Question } from "../types";

type Rng = () => number;

interface GeneratorTemplate {
  id: string;
  difficulty: Difficulty;
  build: (rng: Rng) => Exercise;
}

const vennLegend = "Sectores del diagrama. 1 solo A · 2 A y B sin C · 3 solo B · 4 A y C sin B · 5 A, B y C · 6 B y C sin A · 7 solo C.";

function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function int(rng: Rng, min: number, max: number) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function pickDistinct<T>(rng: Rng, items: readonly T[], count: number): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy.slice(0, count);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) [x, y] = [y, x % y];
  return x || 1;
}

const superDigits: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻",
};

function formatExp(value: number) {
  return [...String(value)].map(ch => superDigits[ch] ?? ch).join("");
}

function formatNum(value: number) {
  return value < 0 ? `−${Math.abs(value)}` : String(value);
}

function formatSigned(value: number) {
  return value < 0 ? ` − ${Math.abs(value)}` : ` + ${value}`;
}

function formatFrac(numerator: number, denominator: number) {
  if (denominator < 0) {
    numerator = -numerator;
    denominator = -denominator;
  }
  const divisor = gcd(numerator, denominator);
  const n = numerator / divisor;
  const d = denominator / divisor;
  if (d === 1) return formatNum(n);
  return `${n < 0 ? "−" : ""}${Math.abs(n)}/${d}`;
}

function makeChoices(rng: Rng, correct: string, distractors: string[]): { options: string[]; answer: number } {
  const unique: string[] = [correct];
  for (const candidate of distractors) {
    const clean = candidate.trim();
    if (clean && !unique.includes(clean)) unique.push(clean);
    if (unique.length === 4) break;
  }
  let fallback = 1;
  while (unique.length < 4) {
    const num = Number(correct.replace("−", "-"));
    const extra = Number.isFinite(num) ? formatNum(num + fallback) : `${correct} (${fallback})`;
    if (!unique.includes(extra)) unique.push(extra);
    fallback++;
  }
  const order = [0, 1, 2, 3];
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [order[index], order[swap]] = [order[swap], order[index]];
  }
  return { options: order.map(index => unique[index]), answer: order.indexOf(0) };
}

function makeExercise(
  rng: Rng,
  difficulty: Difficulty,
  prompt: string,
  correct: string,
  distractors: string[],
  explanation: string,
  hint: string,
): Exercise {
  const { options, answer } = makeChoices(rng, correct, distractors);
  return { prompt, options, answer, explanation, hint, difficulty };
}

const letterPools = [
  ["A", "B", "C", "D", "E"],
  ["K", "L", "M", "P", "R"],
  ["F", "G", "H", "J", "N"],
  ["S", "T", "U", "V", "W"],
] as const;

const vennScenarios = [
  {
    noun: "un libro",
    a: "libros ilustrados", b: "libros en español", c: "libros de tapa dura",
    has: ["con ilustraciones", "en español", "de tapa dura"],
    lacks: ["sin ilustraciones", "en otro idioma", "de tapa blanda"],
  },
  {
    noun: "una tarjeta",
    a: "tarjetas azules", b: "tarjetas cuadradas", c: "tarjetas numeradas",
    has: ["azul", "cuadrada", "con número"],
    lacks: ["no azul", "redonda", "sin número"],
  },
  {
    noun: "una mochila",
    a: "mochilas negras", b: "mochilas impermeables", c: "mochilas con bolsillo lateral",
    has: ["negra", "impermeable", "con bolsillo lateral"],
    lacks: ["de otro color", "no impermeable", "sin bolsillo lateral"],
  },
  {
    noun: "una carpeta",
    a: "carpetas verdes", b: "carpetas tamaño carta", c: "carpetas con etiqueta",
    has: ["verde", "tamaño carta", "con etiqueta"],
    lacks: ["no verde", "tamaño oficio", "sin etiqueta"],
  },
] as const;

const sectorFlags: Record<number, [boolean, boolean, boolean]> = {
  1: [true, false, false],
  2: [true, true, false],
  3: [false, true, false],
  4: [true, false, true],
  5: [true, true, true],
  6: [false, true, true],
  7: [false, false, true],
};

const conditionalPairs = [
  { cond: "la alarma suena", res: "el pasillo se evacua", negCond: "la alarma no suena", negRes: "el pasillo no se evacua", extra: "todos salen al patio al mediodía" },
  { cond: "llueve en la tarde", res: "la práctica pasa al gimnasio", negCond: "no llueve en la tarde", negRes: "la práctica no pasa al gimnasio", extra: "el gimnasio abre todo el domingo" },
  { cond: "el laboratorio está ocupado", res: "la luz roja se enciende", negCond: "el laboratorio no está ocupado", negRes: "la luz roja permanece apagada", extra: "siempre hay examen cuando la luz se enciende" },
  { cond: "entregas el proyecto antes del viernes", res: "recibes revisión previa", negCond: "no entregas el proyecto antes del viernes", negRes: "no recibes revisión previa", extra: "obtienes calificación máxima automática" },
  { cond: "el autobús se retrasa", res: "el recorrido toma la vía rápida", negCond: "el autobús no se retrasa", negRes: "el recorrido no toma la vía rápida", extra: "el autobús llega antes de las siete" },
] as const;

const syllogismSets = [
  { a: "manuales técnicos", b: "novelas", c: "cuadernos de la repisa azul" },
  { a: "boletos vencidos", b: "pases válidos", c: "entradas del sobre gris" },
  { a: "ensayos anónimos", b: "textos firmados", c: "trabajos de la carpeta verde" },
  { a: "piezas defectuosas", b: "lotes aprobados", c: "muestras de la caja cuatro" },
] as const;

const chainSets = [
  { p: "se activa el sensor", q: "cierra la compuerta", r: "se detiene la bomba", negP: "no se activa el sensor", negQ: "no cierra la compuerta", negR: "no se detiene la bomba" },
  { p: "sube la temperatura", q: "enciende el ventilador", r: "baja el consumo de vapor", negP: "no sube la temperatura", negQ: "no enciende el ventilador", negR: "no baja el consumo de vapor" },
  { p: "llega el correo de confirmación", q: "se reserva el auditorio", r: "se publica el horario", negP: "no llega el correo de confirmación", negQ: "no se reserva el auditorio", negR: "no se publica el horario" },
] as const;

const templatesBySkill: Record<string, GeneratorTemplate[]> = {
  "hc-orden": [
    {
      id: "orden-tres",
      difficulty: "base",
      build(rng) {
        const [a, b, c] = pickDistinct(rng, pick(rng, letterPools), 3);
        const prompt = `${a} va antes de ${b}. ${c} va después de ${b}. ¿Qué orden cumple las dos pistas?`;
        const correct = `${a}, ${b}, ${c}`;
        return makeExercise(
          rng, "base", prompt, correct,
          [`${a}, ${c}, ${b}`, `${b}, ${a}, ${c}`, `${c}, ${b}, ${a}`],
          `${b} queda después de ${a} y antes de ${c}. El orden único es ${a}, ${b}, ${c}.`,
          `Coloca ${b} en el centro de tres casillas.`,
        );
      },
    },
    {
      id: "orden-cuatro",
      difficulty: "exam",
      build(rng) {
        const [p, m, l, k] = pickDistinct(rng, pick(rng, letterPools), 4);
        const prompt = `${m} va entre ${l} y ${p}. ${l} va antes de ${k}. ${l} no va antes de ${m}. ¿Qué orden cumple todas las pistas?`;
        const correct = `${p}, ${m}, ${l}, ${k}`;
        return makeExercise(
          rng, "exam", prompt, correct,
          [`${l}, ${m}, ${p}, ${k}`, `${p}, ${l}, ${m}, ${k}`, `${k}, ${p}, ${m}, ${l}`],
          `«${l} no va antes de ${m}» significa que ${l} va después de ${m}. Como ${m} está entre ${l} y ${p}, el orden es ${p}, ${m}, ${l}. Además ${l} va antes de ${k}, así que ${k} cierra la fila.`,
          `Reescribe «${l} no va antes de ${m}» como «${l} va después de ${m}».`,
        );
      },
    },
    {
      id: "orden-cinco",
      difficulty: "challenge",
      build(rng) {
        const [a, b, c, d, e] = pickDistinct(rng, pick(rng, letterPools), 5);
        const prompt = `Cinco fichas (${a}, ${b}, ${c}, ${d}, ${e}) van en fila. ${a} va primero. ${b} va inmediatamente antes de ${c}. ${e} va al final. ${d} va después de ${c}. ¿Qué ficha ocupa la tercera posición?`;
        return makeExercise(
          rng, "challenge", prompt, c, [b, d, a],
          `Los extremos son ${a} (1.ª) y ${e} (5.ª). En las casillas 2, 3 y 4 van ${b}, ${c} y ${d} con ${b} pegada antes de ${c} y ${d} después de ${c}: ${a}, ${b}, ${c}, ${d}, ${e}. La tercera posición es ${c}.`,
          `Fija primero los extremos (${a} y ${e}) y ubica el bloque ${b}–${c}.`,
        );
      },
    },
  ],

  "hc-secuencias": [
    {
      id: "sec-arit",
      difficulty: "base",
      build(rng) {
        const start = int(rng, 4, 25);
        const step = int(rng, 3, 9);
        const t1 = start;
        const t2 = start + step;
        const t3 = start + 2 * step;
        const missing = start + 3 * step;
        const t5 = start + 4 * step;
        const prompt = `Completa la secuencia ${t1}, ${t2}, ${t3}, ___, ${t5}.`;
        return makeExercise(
          rng, "base", prompt, String(missing),
          [String(missing - 1), String(missing + 1), String(missing + step - 1)],
          `Cada paso suma ${step}. Después de ${t3} sigue ${t3} + ${step} = ${missing}, y ${missing} + ${step} = ${t5}.`,
          `Resta el primer número al segundo y comprueba que el salto se repite.`,
        );
      },
    },
    {
      id: "sec-mixta",
      difficulty: "exam",
      build(rng) {
        const letters = "abcdefghijklmnopqrstuv";
        const startIdx = int(rng, 0, 8);
        const letterStep = pick(rng, [2, 3]);
        const numStart = int(rng, 2, 9);
        const numStep = int(rng, 2, 6);
        const item = (k: number) => `${letters[startIdx + k * letterStep]}${numStart + k * numStep}`;
        const missing = item(2);
        const wrongLetter = `${letters[startIdx + 2 * letterStep - 1]}${numStart + 2 * numStep}`;
        const wrongNum = `${letters[startIdx + 2 * letterStep]}${numStart + 2 * numStep - 1}`;
        const wrongBoth = `${letters[startIdx + 2 * letterStep + 1]}${numStart + 2 * numStep + 1}`;
        const prompt = `Completa la secuencia ${item(0)}, ${item(1)}, ___, ${item(3)}.`;
        return makeExercise(
          rng, "exam", prompt, missing, [wrongLetter, wrongNum, wrongBoth],
          `Las letras avanzan ${letterStep} posiciones en cada paso y los números suman ${numStep}. El término faltante es ${missing}.`,
          `Separa primero la serie de letras y luego la serie de números.`,
        );
      },
    },
    {
      id: "sec-creciente",
      difficulty: "challenge",
      build(rng) {
        const start = int(rng, 2, 12);
        const d0 = int(rng, 2, 5);
        const inc = pick(rng, [1, 2]);
        const t1 = start;
        const t2 = t1 + d0;
        const t3 = t2 + d0 + inc;
        const t4 = t3 + d0 + 2 * inc;
        const t5 = t4 + d0 + 3 * inc;
        const prompt = `Completa la secuencia ${t1}, ${t2}, ${t3}, ${t4}, ___.`;
        return makeExercise(
          rng, "challenge", prompt, String(t5),
          [String(t4 + d0 + 2 * inc), String(t5 + inc), String(t5 - 1)],
          `Los saltos son +${d0}, +${d0 + inc}, +${d0 + 2 * inc}. El siguiente salto es +${d0 + 3 * inc}: ${t4} + ${d0 + 3 * inc} = ${t5}.`,
          `Escribe la diferencia entre cada par consecutivo para ver cómo crece el salto.`,
        );
      },
    },
  ],

  "hc-matrices": [
    {
      id: "mat-3x3",
      difficulty: "base",
      build(rng) {
        const start = int(rng, 2, 12);
        const rowStep = int(rng, 2, 7);
        const colStep = int(rng, 2, 6);
        const cell = (r: number, c: number) => start + r * colStep + c * rowStep;
        const ans = cell(2, 2);
        const prompt = `¿Qué número completa el cuadro?\n${cell(0, 0)} | ${cell(0, 1)} | ${cell(0, 2)}\n${cell(1, 0)} | ${cell(1, 1)} | ${cell(1, 2)}\n${cell(2, 0)} | ${cell(2, 1)} | ___`;
        return makeExercise(
          rng, "base", prompt, String(ans),
          [String(ans - 1), String(ans + 1), String(ans + rowStep)],
          `Cada fila suma ${rowStep} y cada columna suma ${colStep}. La casilla final es ${cell(2, 1)} + ${rowStep} = ${ans}.`,
          `Comprueba el salto horizontal en la primera fila y el salto vertical en la primera columna.`,
        );
      },
    },
    {
      id: "mat-3x4",
      difficulty: "exam",
      build(rng) {
        const start = int(rng, 3, 10);
        const baseStep = int(rng, 3, 6);
        const rowDelta = int(rng, 2, 4);
        const cell = (r: number, c: number) => start + r * rowDelta + c * (baseStep + r);
        const a1 = cell(2, 2);
        const a2 = cell(2, 3);
        const prompt = `¿Qué dos números completan el cuadro?\n${cell(0, 0)} | ${cell(0, 1)} | ${cell(0, 2)} | ${cell(0, 3)}\n${cell(1, 0)} | ${cell(1, 1)} | ${cell(1, 2)} | ${cell(1, 3)}\n${cell(2, 0)} | ${cell(2, 1)} | ___ | ___`;
        return makeExercise(
          rng, "exam", prompt, `${a1} y ${a2}`,
          [`${a1 - 1} y ${a2 - 1}`, `${a1} y ${a2 - 1}`, `${a1 - 1} y ${a2}`],
          `La fila 1 avanza de ${baseStep} en ${baseStep}, la fila 2 de ${baseStep + 1} en ${baseStep + 1}, y la fila 3 de ${baseStep + 2} en ${baseStep + 2}. Desde ${cell(2, 1)} siguen ${a1} y ${a2}.`,
          `Mide el salto entre las dos primeras casillas de la tercera fila.`,
        );
      },
    },
    {
      id: "mat-mult",
      difficulty: "challenge",
      build(rng) {
        const a0 = int(rng, 2, 6);
        const a1 = int(rng, 3, 7);
        const a2 = int(rng, 4, 8);
        const m1 = int(rng, 2, 4);
        const add = int(rng, 2, 7);
        const row = (x: number) => [x, x * m1, x * m1 + add];
        const r0 = row(a0);
        const r1 = row(a1);
        const r2 = row(a2);
        const prompt = `¿Qué número completa el cuadro?\n${r0[0]} | ${r0[1]} | ${r0[2]}\n${r1[0]} | ${r1[1]} | ${r1[2]}\n${r2[0]} | ${r2[1]} | ___`;
        return makeExercise(
          rng, "challenge", prompt, String(r2[2]),
          [String(r2[1] + m1), String(r2[2] + add), String(r2[2] - 2)],
          `En cada fila el segundo número multiplica el primero por ${m1} y el tercero suma ${add}. Así, ${r2[1]} + ${add} = ${r2[2]}.`,
          `Compara cómo pasa la segunda columna a la tercera en las dos primeras filas.`,
        );
      },
    },
  ],

  "hc-diagramas": [
    {
      id: "venn-sector",
      difficulty: "base",
      build(rng) {
        const scenario = pick(rng, vennScenarios);
        const sector = pick(rng, [1, 2, 3, 4, 5, 6, 7]);
        const [inA, inB, inC] = sectorFlags[sector];
        const desc = [inA ? scenario.has[0] : scenario.lacks[0], inB ? scenario.has[1] : scenario.lacks[1], inC ? scenario.has[2] : scenario.lacks[2]].join(", ");
        const prompt = `${vennLegend}\nA = ${scenario.a}. B = ${scenario.b}. C = ${scenario.c}. ¿En qué sector queda ${scenario.noun} con estas características: ${desc}?`;
        const distractors = [1, 2, 3, 4, 5, 6, 7].filter(item => item !== sector).slice(0, 3).map(item => `Sector ${item}`);
        return makeExercise(
          rng, "base", prompt, `Sector ${sector}`, distractors,
          `Cumple ${[inA && "A", inB && "B", inC && "C"].filter(Boolean).join(" y ")}, y queda fuera de ${[!inA && "A", !inB && "B", !inC && "C"].filter(Boolean).join(" y ") || "ningún conjunto"}. Eso corresponde al Sector ${sector}.`,
          `Marca qué círculos (A, B o C) cumple el elemento antes de mirar los sectores.`,
        );
      },
    },
    {
      id: "venn-rasgos",
      difficulty: "exam",
      build(rng) {
        const scenario = pick(rng, vennScenarios);
        const sector = pick(rng, [2, 4, 5, 6]);
        const label = (flags: [boolean, boolean, boolean]) =>
          `${flags[0] ? scenario.has[0] : scenario.lacks[0]}, ${flags[1] ? scenario.has[1] : scenario.lacks[1]} y ${flags[2] ? scenario.has[2] : scenario.lacks[2]}`;
        const correct = label(sectorFlags[sector]);
        const otherSectors = [1, 2, 3, 4, 5, 6, 7].filter(item => item !== sector);
        const distractors = pickDistinct(rng, otherSectors, 3).map(item => label(sectorFlags[item]));
        const prompt = `${vennLegend}\nA = ${scenario.a}. B = ${scenario.b}. C = ${scenario.c}. ¿Qué elemento pertenece al sector ${sector}?`;
        return makeExercise(
          rng, "exam", prompt, correct, distractors,
          `El sector ${sector} corresponde exactamente a: ${correct}.`,
          `Verifica en la leyenda qué conjuntos incluye y qué conjunto excluye el sector ${sector}.`,
        );
      },
    },
    {
      id: "venn-exacto",
      difficulty: "challenge",
      build(rng) {
        const scenario = pick(rng, vennScenarios);
        const mode = pick(rng, ["exactamente dos", "solo uno"] as const);
        const correct = mode === "exactamente dos" ? "Sectores 2, 4 y 6" : "Sectores 1, 3 y 7";
        const distractors = mode === "exactamente dos"
          ? ["Sectores 2, 4, 5 y 6", "Sectores 1, 3 y 7", "Solo el sector 5"]
          : ["Sectores 1, 2 y 3", "Sectores 2, 4 y 6", "Sectores 1, 3, 5 y 7"];
        const prompt = `${vennLegend}\nA = ${scenario.a}. B = ${scenario.b}. C = ${scenario.c}. ¿Qué sectores representan elementos que cumplen ${mode} de las tres características?`;
        return makeExercise(
          rng, "challenge", prompt, correct, distractors,
          mode === "exactamente dos"
            ? "Los sectores 2 (A y B sin C), 4 (A y C sin B) y 6 (B y C sin A) cumplen exactamente dos condiciones; el 5 cumple las tres."
            : "Los sectores 1 (solo A), 3 (solo B) y 7 (solo C) cumplen exactamente una condición.",
          "Cuenta cuántos conjuntos (A, B, C) contiene cada sector y excluye los que tengan de más.",
        );
      },
    },
  ],

  "hc-condicional": [
    {
      id: "cond-directo",
      difficulty: "base",
      build(rng) {
        const item = pick(rng, conditionalPairs);
        const prompt = `Si ${item.cond}, entonces ${item.res}. Hoy ${item.cond}. ¿Qué debes concluir?`;
        return makeExercise(
          rng, "base", prompt,
          `${item.res[0].toUpperCase()}${item.res.slice(1)}.`,
          [
            `${item.negRes[0].toUpperCase()}${item.negRes.slice(1)}.`,
            `${item.extra[0].toUpperCase()}${item.extra.slice(1)}.`,
            "No se puede concluir nada con la regla.",
          ],
          `Al cumplirse la condición («${item.cond}»), la consecuencia («${item.res}») ocurre necesariamente.`,
          `Identifica qué parte es la condición después de «Si» y aplica la flecha en su dirección.`,
        );
      },
    },
    {
      id: "cond-contrapositiva",
      difficulty: "exam",
      build(rng) {
        const item = pick(rng, conditionalPairs);
        const prompt = `Si ${item.cond}, entonces ${item.res}. Hoy ${item.negRes}. ¿Qué debes concluir?`;
        return makeExercise(
          rng, "exam", prompt,
          `${item.negCond[0].toUpperCase()}${item.negCond.slice(1)}.`,
          [
            `${item.cond[0].toUpperCase()}${item.cond.slice(1)}.`,
            `${item.extra[0].toUpperCase()}${item.extra.slice(1)}.`,
            "No hay suficiente información para concluir.",
          ],
          `Si ${item.cond} hubiera ocurrido, entonces ${item.res}. Como ${item.negRes}, necesariamente ${item.negCond}.`,
          `Usa la contrapositiva: si falla la consecuencia, también falló la condición.`,
        );
      },
    },
    {
      id: "cond-cadena",
      difficulty: "challenge",
      build(rng) {
        const useSyllogism = rng() < 0.5;
        if (useSyllogism) {
          const s = pick(rng, syllogismSets);
          const prompt = `Ninguno de los ${s.a} está en el grupo de ${s.b}. Todos los ${s.c} son ${s.a}. ¿Qué debes concluir?`;
          return makeExercise(
            rng, "challenge", prompt,
            `Ninguno de los ${s.c} está en el grupo de ${s.b}.`,
            [
              `Todos los ${s.a} son ${s.c}.`,
              `Algunos ${s.c} están en el grupo de ${s.b}.`,
              `Todos los ${s.b} son ${s.c}.`,
            ],
            `Como todos los ${s.c} pertenecen a ${s.a}, y ningún elemento de ${s.a} pertenece a ${s.b}, ninguno de los ${s.c} está en ${s.b}.`,
            `Dibuja el conjunto de ${s.c} completamente dentro de ${s.a}, separado de ${s.b}.`,
          );
        }
        const ch = pick(rng, chainSets);
        const prompt = `Si ${ch.p}, entonces ${ch.q}. Si ${ch.q}, entonces ${ch.r}. Hoy ${ch.negR}. ¿Qué debes concluir?`;
        return makeExercise(
          rng, "challenge", prompt,
          `${ch.negP[0].toUpperCase()}${ch.negP.slice(1)}.`,
          [
            `${ch.p[0].toUpperCase()}${ch.p.slice(1)}.`,
            `${ch.q[0].toUpperCase()}${ch.q.slice(1)}.`,
            "Solo se sabe que no ocurrió el último paso.",
          ],
          `Como ${ch.negR}, entonces ${ch.negQ}. Y como ${ch.negQ}, entonces ${ch.negP}.`,
          `Recorre las flechas hacia atrás negando cada paso.`,
        );
      },
    },
  ],

  "mat-enteros": [
    {
      id: "ent-jerarquia",
      difficulty: "base",
      build(rng) {
        const a = int(rng, 2, 12);
        const b = int(rng, 2, 6);
        const c = int(rng, 1, 7);
        const d = int(rng, c + 2, c + 8);
        const ans = a - b * (c - d);
        const wrongOrder = (a - b) * (c - d);
        const wrongSign = a + b * (c - d);
        const wrongParen = a - b * c - d;
        const prompt = `Calcula ${a} − ${b}(${c} − ${d}).`;
        return makeExercise(
          rng, "base", prompt, formatNum(ans),
          [formatNum(wrongOrder), formatNum(wrongSign), formatNum(wrongParen)],
          `Primero resuelve el paréntesis: ${c} − ${d} = ${formatNum(c - d)}. Luego −${b} × (${formatNum(c - d)}) = ${formatNum(-b * (c - d))}. Finalmente ${a}${formatSigned(-b * (c - d))} = ${formatNum(ans)}.`,
          `Resuelve el paréntesis y la multiplicación antes de restar a ${a}.`,
        );
      },
    },
    {
      id: "ent-elevador",
      difficulty: "exam",
      build(rng) {
        const start = -int(rng, 1, 5);
        const up = int(rng, 4, 11);
        const down = int(rng, 6, 13);
        const ans = start + up - down;
        const prompt = `Un elevador está en el piso ${formatNum(start)}. Sube ${up} pisos y luego baja ${down}. ¿En qué piso termina?`;
        return makeExercise(
          rng, "exam", prompt, formatNum(ans),
          [formatNum(-start + up - down), formatNum(start + up + down), formatNum(start - up + down)],
          `La posición final es ${formatNum(start)} + ${up} − ${down} = ${formatNum(ans)}.`,
          `Suma los pisos que sube y resta los que baja desde ${formatNum(start)}.`,
        );
      },
    },
    {
      id: "ent-absoluto",
      difficulty: "challenge",
      build(rng) {
        const a = int(rng, 2, 8);
        const b = int(rng, a + 3, a + 10);
        const c = int(rng, 2, 5);
        const d = int(rng, 1, 4);
        const e = int(rng, d + 2, d + 6);
        const ans = Math.abs(a - b) - c * (d - e);
        const prompt = `Evalúa ∣${a} − ${b}∣ − ${c}(${d} − ${e}).`;
        return makeExercise(
          rng, "challenge", prompt, formatNum(ans),
          [formatNum((a - b) - c * (d - e)), formatNum(Math.abs(a - b) + c * (d - e)), formatNum(Math.abs(a - b) - c * (e - d))],
          `∣${a} − ${b}∣ = ∣${formatNum(a - b)}∣ = ${Math.abs(a - b)}. Además −${c}(${formatNum(d - e)}) = +${c * (e - d)}. En total: ${Math.abs(a - b)} + ${c * (e - d)} = ${ans}.`,
          `El valor absoluto convierte la resta en positiva; cuida el producto de dos signos negativos.`,
        );
      },
    },
  ],

  "mat-fracciones": [
    {
      id: "frac-suma",
      difficulty: "base",
      build(rng) {
        const [d1, d2] = pick(rng, [[3, 4], [4, 6], [5, 6], [3, 5], [4, 5], [6, 8]] as const);
        const n1 = int(rng, 1, d1 - 1);
        const n2 = int(rng, 1, d2 - 1);
        const num = n1 * d2 + n2 * d1;
        const den = d1 * d2;
        const ans = formatFrac(num, den);
        const prompt = `Calcula ${n1}/${d1} + ${n2}/${d2} en su forma simplificada.`;
        return makeExercise(
          rng, "base", prompt, ans,
          [formatFrac(n1 + n2, d1 + d2), formatFrac(Math.abs(n1 * d2 - n2 * d1) || 1, den), formatFrac(num + d1, den)],
          `Usa denominador común ${den}: (${n1 * d2} + ${n2 * d1})/${den} = ${num}/${den} = ${ans}.`,
          `Convierte ambas fracciones a un denominador común antes de sumar los numeradores.`,
        );
      },
    },
    {
      id: "frac-porcentaje",
      difficulty: "exam",
      build(rng) {
        const price = int(rng, 4, 16) * 50;
        const pct = pick(rng, [10, 15, 20, 25, 30]);
        const discount = (price * pct) / 100;
        const ans = price - discount;
        const prompt = `Una calculadora cuesta $${price} y tiene ${pct}% de descuento. ¿Cuánto pagas al final?`;
        return makeExercise(
          rng, "exam", prompt, `$${ans}`,
          [`$${discount}`, `$${price + discount}`, `$${price - pct}`],
          `El descuento es ${pct}% de ${price} = $${discount}. El precio final es ${price} − ${discount} = $${ans}.`,
          `Calcula primero el ${pct}% de ${price} y réstalo al precio original.`,
        );
      },
    },
    {
      id: "frac-razon",
      difficulty: "challenge",
      build(rng) {
        const a = int(rng, 2, 5);
        const b = int(rng, a + 1, 7);
        const unit = int(rng, 4, 12);
        const total = (a + b) * unit;
        const bigger = b * unit;
        const prompt = `Se reparten ${total} puntos entre dos equipos en razón ${a}:${b}. ¿Cuántos puntos recibe el equipo con la parte mayor?`;
        return makeExercise(
          rng, "challenge", prompt, String(bigger),
          [String(a * unit), String(Math.round(total / 2)), String(bigger + unit)],
          `Hay ${a} + ${b} = ${a + b} partes iguales. Cada parte vale ${total}/${a + b} = ${unit}. La parte mayor tiene ${b} × ${unit} = ${bigger}.`,
          `Suma los términos de la razón para saber cuánto vale una sola parte.`,
        );
      },
    },
  ],

  "mat-potencias": [
    {
      id: "pot-leyes",
      difficulty: "base",
      build(rng) {
        const base = int(rng, 2, 5);
        const m = int(rng, 3, 6);
        const n = int(rng, 2, 4);
        const k = int(rng, 2, m + n - 2);
        const exp = m + n - k;
        const prompt = `Simplifica (${base}${formatExp(m)} × ${base}${formatExp(n)})/${base}${formatExp(k)}.`;
        return makeExercise(
          rng, "base", prompt, `${base}${formatExp(exp)}`,
          [`${base}${formatExp(m * n - k)}`, `${base}${formatExp(m + n + k)}`, `${base}${formatExp(Math.max(1, exp - 1))}`],
          `Al multiplicar potencias de igual base se suman los exponentes (${m} + ${n} = ${m + n}) y al dividir se resta ${k}: ${base}${formatExp(exp)}.`,
          `Mantén la base ${base}; suma exponentes arriba y resta el exponente de abajo.`,
        );
      },
    },
    {
      id: "pot-signo",
      difficulty: "exam",
      build(rng) {
        const a = int(rng, 2, 6);
        const b = int(rng, 2, 4);
        const ans = (-a) ** 2 - b ** 2;
        const prompt = `Evalúa (−${a})² − ${b}².`;
        return makeExercise(
          rng, "exam", prompt, formatNum(ans),
          [formatNum(-(a ** 2) - b ** 2), formatNum(a ** 2 + b ** 2), formatNum((a - b) ** 2)],
          `(−${a})² = ${a * a} porque el signo negativo está dentro del paréntesis. Después ${a * a} − ${b * b} = ${formatNum(ans)}.`,
          `El cuadrado de (−${a}) es positivo, pero el signo menos delante de ${b}² se aplica después.`,
        );
      },
    },
    {
      id: "pot-raiz",
      difficulty: "challenge",
      build(rng) {
        const k = int(rng, 2, 6);
        const m = pick(rng, [2, 3, 5, 6, 7]);
        const inside = k * k * m;
        const prompt = `¿Cuál expresión es equivalente a √${inside}?`;
        return makeExercise(
          rng, "challenge", prompt, `${k}√${m}`,
          [`${m}√${k}`, `${k * k}√${m}`, `${k}√${m * 2}`],
          `Factoriza el mayor cuadrado perfecto: ${inside} = ${k * k} × ${m}. Entonces √${inside} = √${k * k} × √${m} = ${k}√${m}.`,
          `Busca el cuadrado perfecto más grande que divida exactamente a ${inside}.`,
        );
      },
    },
  ],

  "mat-ecuaciones": [
    {
      id: "ec-lineal",
      difficulty: "base",
      build(rng) {
        const a = int(rng, 2, 8);
        const x = int(rng, -5, 11);
        const b = int(rng, 3, 15);
        const rhs = a * x + b;
        const prompt = `¿Qué valor de x satisface ${a}x + ${b} = ${formatNum(rhs)}?`;
        return makeExercise(
          rng, "base", prompt, formatNum(x),
          [formatNum(x + 2), formatNum(-x || x + 1), formatNum(Math.round((rhs + b) / a))],
          `Resta ${b} en ambos lados: ${a}x = ${formatNum(rhs - b)}. Divide entre ${a}: x = ${formatNum(x)}.`,
          `Despeja ${a}x restando ${b} primero.`,
        );
      },
    },
    {
      id: "ec-parentesis",
      difficulty: "exam",
      build(rng) {
        const a = int(rng, 3, 6);
        const c = int(rng, 1, a - 1);
        const b = int(rng, 2, 7);
        const x = int(rng, 2, 10);
        const d = (a - c) * x + a * b;
        const prompt = `¿Qué valor satisface ${a}(x + ${b}) = ${c === 1 ? "" : c}x + ${d}?`;
        return makeExercise(
          rng, "exam", prompt, String(x),
          [String(x + 2), String(Math.max(1, x - 2)), String(Math.round((d - b) / (a - c)))],
          `Distribuye ${a}: ${a}x + ${a * b} = ${c === 1 ? "" : c}x + ${d}. Resta ${c === 1 ? "" : c}x y ${a * b}: ${a - c}x = ${(a - c) * x}, luego x = ${x}.`,
          `Multiplica tanto x como ${b} por ${a} antes de agrupar términos.`,
        );
      },
    },
    {
      id: "ec-desigualdad",
      difficulty: "challenge",
      build(rng) {
        const a = int(rng, 2, 6);
        const bound = int(rng, -4, 7);
        const b = int(rng, 2, 12);
        const c = b - a * bound;
        const prompt = `Resuelve la desigualdad −${a}x + ${b} < ${formatNum(c)}.`;
        return makeExercise(
          rng, "challenge", prompt, `x > ${formatNum(bound)}`,
          [`x < ${formatNum(bound)}`, `x > ${formatNum(-bound || bound + 1)}`, `x < ${formatNum(bound + 2)}`],
          `Resta ${b}: −${a}x < ${formatNum(c - b)}. Al dividir entre el negativo −${a}, el signo de desigualdad se invierte: x > ${formatNum(bound)}.`,
          `Recuerda invertir el signo < cuando divides ambos lados entre un número negativo.`,
        );
      },
    },
  ],

  "mat-polinomios": [
    {
      id: "pol-resta",
      difficulty: "base",
      build(rng) {
        const a = int(rng, 3, 9);
        const b = int(rng, 2, 8);
        const c = int(rng, 1, 7);
        const d = int(rng, 1, a - 1);
        const e = int(rng, 1, 6);
        const f = int(rng, 1, 6);
        const r2 = a - d;
        const r1 = b + e;
        const r0 = c - f;
        const formatTermX = (coef: number) =>
          coef === 0 ? "" : coef === 1 ? " + x" : coef === -1 ? " − x" : `${formatSigned(coef)}x`;
        const formatPoly = (p2: number, p1: number, p0: number) =>
          `${p2}x²${formatTermX(p1)}${p0 === 0 ? "" : formatSigned(p0)}`;
        const prompt = `Simplifica (${a}x² + ${b}x + ${c}) − (${d}x² − ${e}x + ${f}).`;
        return makeExercise(
          rng, "base", prompt, formatPoly(r2, r1, r0),
          [formatPoly(r2, b - e, r0), formatPoly(r2, r1, c + f), formatPoly(a + d, r1, r0)],
          `El signo menos cambia todos los signos del segundo paréntesis: −${d}x² + ${e}x − ${f}. Al agrupar queda ${formatPoly(r2, r1, r0)}.`,
          `Distribuye el signo negativo a cada término del segundo paréntesis.`,
        );
      },
    },
    {
      id: "pol-producto",
      difficulty: "exam",
      build(rng) {
        const a = int(rng, 2, 7);
        const b = int(rng, 1, 6);
        const mid = a - b;
        const prod = -a * b;
        const fmt = (m: number, p: number) =>
          `x²${m === 0 ? "" : m === 1 ? " + x" : m === -1 ? " − x" : formatSigned(m) + "x"}${formatSigned(p)}`;
        const prompt = `Desarrolla (x + ${a})(x − ${b}).`;
        return makeExercise(
          rng, "exam", prompt, fmt(mid, prod),
          [fmt(a + b, prod), fmt(-mid || 1, prod), fmt(mid, -prod)],
          `Multiplica cada término: x² − ${b}x + ${a}x − ${a * b} = ${fmt(mid, prod)}.`,
          `Suma los términos lineales (${a}x y −${b}x) y multiplica las constantes.`,
        );
      },
    },
    {
      id: "pol-factor",
      difficulty: "challenge",
      build(rng) {
        const a = int(rng, 2, 6);
        const b = int(rng, a + 1, 9);
        const sum = a + b;
        const prod = a * b;
        const prompt = `Factoriza completamente x² − ${sum}x + ${prod}.`;
        return makeExercise(
          rng, "challenge", prompt, `(x − ${a})(x − ${b})`,
          [`(x + ${a})(x + ${b})`, `(x − ${a})(x + ${b})`, `(x − 1)(x − ${prod})`],
          `Necesitas dos números que multipliquen a +${prod} y sumen −${sum}: −${a} y −${b}.`,
          `Si el producto es positivo y la suma es negativa, ambos números son negativos.`,
        );
      },
    },
  ],

  "mat-fracciones-algebraicas": [
    {
      id: "falg-dominio",
      difficulty: "base",
      build(rng) {
        const a = int(rng, 2, 6);
        const x = int(rng, 2, 8);
        const c = a * x;
        const num = int(rng, 1, 7);
        const prompt = `¿Para qué valor de x NO está definida la expresión (x + ${num})/(${a}x − ${c})?`;
        return makeExercise(
          rng, "base", prompt, String(x),
          [String(-num), String(-x), String(c)],
          `El denominador no puede ser cero: ${a}x − ${c} = 0 da x = ${x}.`,
          `Iguala únicamente el denominador a cero y despeja x.`,
        );
      },
    },
    {
      id: "falg-simplificar",
      difficulty: "exam",
      build(rng) {
        const a = int(rng, 2, 9);
        const prompt = `Simplifica (x² − ${a * a})/(x − ${a}) para x ≠ ${a}.`;
        return makeExercise(
          rng, "exam", prompt, `x + ${a}`,
          [`x − ${a}`, `x + ${a * a}`, `x² − ${a}`],
          `Factoriza el numerador como diferencia de cuadrados: ((x − ${a})(x + ${a}))/(x − ${a}) = x + ${a}.`,
          `Factoriza x² − ${a * a} antes de cancelar el factor común.`,
        );
      },
    },
    {
      id: "falg-suma",
      difficulty: "challenge",
      build(rng) {
        const a = int(rng, 1, 5);
        const b = int(rng, 1, 5);
        const k = pick(rng, [2, 3, 4]);
        const num = a * k + b;
        const div = gcd(num, k);
        const ans = div === k ? `${num / k}/x` : `${num / div}/(${k / div}x)`;
        const prompt = `Suma ${a}/x + ${b}/(${k}x) con x ≠ 0.`;
        return makeExercise(
          rng, "challenge", prompt, ans,
          [`${a + b}/(${k + 1}x)`, `${a + b}/(${k}x)`, `${a * k - b || 1}/(${k}x)`],
          `Usa denominador común ${k}x: (${a * k} + ${b})/(${k}x) = ${num}/(${k}x)${div > 1 ? ` = ${ans}` : ""}.`,
          `Multiplica ${a}/x arriba y abajo por ${k} para igualar denominadores.`,
        );
      },
    },
  ],

  "mat-cuadraticas": [
    {
      id: "cuad-pura",
      difficulty: "base",
      build(rng) {
        const k = int(rng, 3, 12);
        const prompt = `¿Cuál es el conjunto solución de x² = ${k * k}?`;
        return makeExercise(
          rng, "base", prompt, `{−${k}, ${k}}`,
          [`{${k}}`, `{−${k}}`, `{−${k * k}, ${k * k}}`],
          `Tanto ${k}² como (−${k})² dan ${k * k}. El conjunto solución incluye ambas raíces: {−${k}, ${k}}.`,
          `Recuerda considerar la raíz positiva y la negativa.`,
        );
      },
    },
    {
      id: "cuad-factor",
      difficulty: "exam",
      build(rng) {
        const r1 = int(rng, 1, 6);
        const r2 = int(rng, r1 + 1, 9);
        const prompt = `¿Cuál es el conjunto solución de x² − ${r1 + r2}x + ${r1 * r2} = 0?`;
        return makeExercise(
          rng, "exam", prompt, `{${r1}, ${r2}}`,
          [`{−${r1}, −${r2}}`, `{−${r1}, ${r2}}`, `{1, ${r1 * r2}}`],
          `Factoriza (x − ${r1})(x − ${r2}) = 0. Cada factor vale cero en x = ${r1} y x = ${r2}.`,
          `Busca dos números que multipliquen a ${r1 * r2} y sumen −${r1 + r2}.`,
        );
      },
    },
    {
      id: "cuad-discriminante",
      difficulty: "challenge",
      build(rng) {
        const mode = pick(rng, ["two", "one", "none"] as const);
        let a = 1;
        let b = 4;
        let c = 4;
        if (mode === "two") {
          b = int(rng, 5, 9);
          c = int(rng, 1, 5);
        } else if (mode === "one") {
          const r = int(rng, 2, 6);
          b = 2 * r;
          c = r * r;
        } else {
          b = int(rng, 2, 5);
          c = Math.ceil((b * b) / 4) + int(rng, 1, 4);
        }
        const disc = b * b - 4 * a * c;
        const correct = mode === "two" ? "Dos soluciones reales distintas" : mode === "one" ? "Una solución real doble" : "Ninguna solución real";
        const prompt = `¿Cuántas soluciones reales tiene x² + ${b}x + ${c} = 0?`;
        return makeExercise(
          rng, "challenge", prompt, correct,
          ["Dos soluciones reales distintas", "Una solución real doble", "Ninguna solución real", "Infinitas soluciones reales"].filter(item => item !== correct),
          `El discriminante es b² − 4ac = ${b}² − 4(1)(${c}) = ${formatNum(disc)}. Como es ${disc > 0 ? "positivo" : disc === 0 ? "cero" : "negativo"}, tiene ${correct.toLowerCase()}.`,
          `Calcula el discriminante Δ = b² − 4ac y revisa su signo.`,
        );
      },
    },
  ],

  "mat-funciones": [
    {
      id: "fun-eval",
      difficulty: "base",
      build(rng) {
        const a = int(rng, 2, 5);
        const b = int(rng, 1, 9);
        const x = int(rng, -4, 5);
        const ans = a * x * x - b;
        const prompt = `Si f(x) = ${a}x² − ${b}, ¿cuál es el valor de f(${formatNum(x)})?`;
        return makeExercise(
          rng, "base", prompt, formatNum(ans),
          [formatNum(-a * x * x - b), formatNum((a * x) ** 2 - b), formatNum(a * x - b)],
          `Eleva primero ${formatNum(x)} al cuadrado: (${formatNum(x)})² = ${x * x}. Luego ${a}(${x * x}) − ${b} = ${formatNum(ans)}.`,
          `Eleva x al cuadrado antes de multiplicar por ${a}.`,
        );
      },
    },
    {
      id: "fun-pendiente",
      difficulty: "exam",
      build(rng) {
        const x1 = int(rng, -3, 4);
        const dx = int(rng, 2, 5);
        const m = pick(rng, [-4, -3, -2, -1, 2, 3, 4]);
        const y1 = int(rng, -5, 6);
        const x2 = x1 + dx;
        const y2 = y1 + m * dx;
        const prompt = `¿Cuál es la pendiente de la recta que pasa por (${formatNum(x1)}, ${formatNum(y1)}) y (${formatNum(x2)}, ${formatNum(y2)})?`;
        return makeExercise(
          rng, "exam", prompt, formatNum(m),
          [formatNum(-m), formatFrac(1, m), formatNum(m + 1)],
          `La pendiente es (y₂ − y₁)/(x₂ − x₁) = (${formatNum(y2)} − (${formatNum(y1)}))/(${formatNum(x2)} − (${formatNum(x1)})) = ${formatNum(y2 - y1)}/${dx} = ${formatNum(m)}.`,
          `Divide el cambio en y entre el cambio en x en el mismo orden.`,
        );
      },
    },
    {
      id: "fun-ordenada",
      difficulty: "challenge",
      build(rng) {
        const m = pick(rng, [-3, -2, 2, 3, 4]);
        const b = int(rng, -6, 8);
        const x = int(rng, 1, 5);
        const y = m * x + b;
        const prompt = `Una recta tiene pendiente ${formatNum(m)} y pasa por (${x}, ${formatNum(y)}). ¿En qué valor de y cruza el eje vertical?`;
        return makeExercise(
          rng, "challenge", prompt, formatNum(b),
          [formatNum(y + m * x), formatNum(-b || b + 2), formatNum(y - x)],
          `Sustituye en y = mx + b: ${formatNum(y)} = ${formatNum(m)}(${x}) + b. Luego b = ${formatNum(y)} − (${formatNum(m * x)}) = ${formatNum(b)}.`,
          `Usa y = mx + b con el punto dado para despejar b.`,
        );
      },
    },
  ],

  "mat-sistemas": [
    {
      id: "sis-suma-resta",
      difficulty: "base",
      build(rng) {
        const x = int(rng, 3, 12);
        const y = int(rng, 1, x - 1);
        const sum = x + y;
        const diff = x - y;
        const prompt = `Si x + y = ${sum} y x − y = ${diff}, ¿cuánto vale x?`;
        return makeExercise(
          rng, "base", prompt, String(x),
          [String(y), String(sum - diff), String(x + 1)],
          `Suma las dos ecuaciones: 2x = ${sum + diff}, entonces x = ${x}.`,
          `Suma ambas ecuaciones para eliminar y en un solo paso.`,
        );
      },
    },
    {
      id: "sis-eliminacion",
      difficulty: "exam",
      build(rng) {
        const x = int(rng, 2, 8);
        const y = int(rng, 1, 7);
        const a = int(rng, 2, 5);
        const c1 = a * x + y;
        const c2 = x + y;
        const prompt = `Resuelve el sistema:\n${a}x + y = ${c1}\nx + y = ${c2}\n¿Cuál es el valor de y?`;
        return makeExercise(
          rng, "exam", prompt, String(y),
          [String(x), String(c1 - c2), String(y + 2)],
          `Resta la segunda ecuación a la primera: ${a - 1}x = ${c1 - c2}, así que x = ${x}. Luego y = ${c2} − ${x} = ${y}.`,
          `Resta las ecuaciones para eliminar y, halla x y sustituye para obtener y.`,
        );
      },
    },
    {
      id: "sis-paralelas",
      difficulty: "challenge",
      build(rng) {
        const m = int(rng, 2, 6);
        const b1 = int(rng, 1, 7);
        const b2 = b1 + int(rng, 2, 6);
        const prompt = `¿Cuántas soluciones tiene el sistema:\ny = ${m}x + ${b1}\ny = ${m}x + ${b2}`;
        return makeExercise(
          rng, "challenge", prompt, "Ninguna solución",
          ["Una solución", "Dos soluciones", "Infinitas soluciones"],
          `Ambas rectas tienen pendiente ${m}, pero distintas ordenadas al origen (${b1} y ${b2}). Son paralelas y nunca se cruzan.`,
          `Compara las pendientes y las ordenadas al origen de las dos rectas.`,
        );
      },
    },
  ],

  "mat-angulos": [
    {
      id: "ang-suplementarios",
      difficulty: "base",
      build(rng) {
        const a = int(rng, 25, 145);
        const ans = 180 - a;
        const prompt = `Dos ángulos son suplementarios. Si uno mide ${a}°, ¿cuánto mide el otro?`;
        return makeExercise(
          rng, "base", prompt, `${ans}°`,
          [`${Math.abs(90 - a) || 10}°`, `${360 - a}°`, `${ans + 10}°`],
          `Los ángulos suplementarios suman 180°. El otro mide 180° − ${a}° = ${ans}°.`,
          `Recuerda que suplementarios suman 180° y complementarios suman 90°.`,
        );
      },
    },
    {
      id: "ang-par-lineal",
      difficulty: "exam",
      build(rng) {
        const a = int(rng, 2, 4);
        const c = int(rng, 1, 3);
        const x = int(rng, 12, 30);
        const b = 180 - (a + c) * x;
        if (b === 0) {
          const prompt = `Dos ángulos sobre una línea recta miden ${a}x° y ${c}x°. ¿Cuánto vale x?`;
          return makeExercise(
            rng, "exam", prompt, String(x),
            [String(Math.round(90 / (a + c))), String(x + 5), String(a * x)],
            `${a}x + ${c}x = 180, entonces ${a + c}x = 180 y x = ${x}.`,
            `Los ángulos sobre una línea recta suman 180°.`,
          );
        }
        const expr1 = b > 0 ? `${a}x + ${b}` : `${a}x − ${Math.abs(b)}`;
        const prompt = `Dos ángulos adyacentes sobre una recta miden (${expr1})° y ${c === 1 ? "" : c}x°. ¿Cuánto vale x?`;
        return makeExercise(
          rng, "exam", prompt, String(x),
          [String(x + 4), String(Math.max(1, x - 4)), String(c * x + 10)],
          `Suman 180°: (${expr1}) + ${c === 1 ? "" : c}x = 180, entonces ${a + c}x = ${180 - b} y x = ${x}.`,
          `Suma las dos expresiones e iguala el resultado a 180.`,
        );
      },
    },
    {
      id: "ang-exterior",
      difficulty: "challenge",
      build(rng) {
        const a = int(rng, 32, 74);
        const b = int(rng, 35, 75);
        const ext = a + b;
        const third = 180 - ext;
        const prompt = `Dos ángulos interiores de un triángulo miden ${a}° y ${b}°. ¿Cuánto mide el ángulo exterior adyacente al tercer ángulo?`;
        return makeExercise(
          rng, "challenge", prompt, `${ext}°`,
          [`${third}°`, `${180 - a}°`, `${180 - b}°`],
          `El ángulo exterior de un triángulo equivale a la suma de los dos interiores no adyacentes: ${a}° + ${b}° = ${ext}°.`,
          `Puedes sumar directamente los dos interiores opuestos o hallar el tercer ángulo y restarlo a 180°.`,
        );
      },
    },
  ],

  "mat-triangulos": [
    {
      id: "tri-hipotenusa",
      difficulty: "base",
      build(rng) {
        const [a0, b0, c0] = pick(rng, [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]] as const);
        const k = a0 <= 5 ? int(rng, 1, 3) : 1;
        const a = a0 * k;
        const b = b0 * k;
        const c = c0 * k;
        const prompt = `Un triángulo rectángulo tiene catetos de ${a} cm y ${b} cm. ¿Cuánto mide su hipotenusa?`;
        return makeExercise(
          rng, "base", prompt, `${c} cm`,
          [`${a + b} cm`, `${c - 1} cm`, `${c + 2} cm`],
          `Por Pitágoras: c² = ${a}² + ${b}² = ${a * a} + ${b * b} = ${c * c}, luego c = ${c} cm.`,
          `Suma los cuadrados de ambos catetos y obtén la raíz cuadrada.`,
        );
      },
    },
    {
      id: "tri-cateto",
      difficulty: "exam",
      build(rng) {
        const [a0, b0, c0] = pick(rng, [[3, 4, 5], [5, 12, 13], [8, 15, 17]] as const);
        const k = a0 === 3 ? int(rng, 2, 4) : int(rng, 1, 2);
        const a = a0 * k;
        const b = b0 * k;
        const c = c0 * k;
        const prompt = `La hipotenusa de un triángulo rectángulo mide ${c} cm y uno de sus catetos mide ${a} cm. ¿Cuánto mide el otro cateto?`;
        return makeExercise(
          rng, "exam", prompt, `${b} cm`,
          [`${c - a} cm`, `${b + 2} cm`, `${Math.round(Math.sqrt(c * c + a * a))} cm`],
          `Resta los cuadrados: b² = ${c}² − ${a}² = ${c * c} − ${a * a} = ${b * b}, luego b = ${b} cm.`,
          `Para hallar un cateto, resta el cuadrado del cateto conocido al cuadrado de la hipotenusa.`,
        );
      },
    },
    {
      id: "tri-semejanza",
      difficulty: "challenge",
      build(rng) {
        const a1 = int(rng, 3, 7);
        const b1 = int(rng, 5, 11);
        const factor = pick(rng, [2, 3, 4]);
        const a2 = a1 * factor;
        const b2 = b1 * factor;
        const prompt = `Dos triángulos son semejantes. En el primero, dos lados miden ${a1} cm y ${b1} cm. En el segundo, el lado correspondiente al de ${a1} cm mide ${a2} cm. ¿Cuánto mide el lado correspondiente al de ${b1} cm?`;
        return makeExercise(
          rng, "challenge", prompt, `${b2} cm`,
          [`${b1 + (a2 - a1)} cm`, `${b2 - factor} cm`, `${b2 + factor} cm`],
          `La razón de semejanza es ${a2}/${a1} = ${factor}. Multiplica ${b1} × ${factor} = ${b2} cm.`,
          `Divide los lados correspondientes conocidos para encontrar el factor de escala.`,
        );
      },
    },
  ],

  "mat-areas": [
    {
      id: "area-perimetro",
      difficulty: "base",
      build(rng) {
        const sides = pick(rng, [[5, "pentágono"], [6, "hexágono"], [8, "octágono"]] as const);
        const length = int(rng, 3, 11);
        const ans = sides[0] * length;
        const prompt = `Un ${sides[1]} regular tiene lados de ${length} cm. ¿Cuál es su perímetro?`;
        return makeExercise(
          rng, "base", prompt, `${ans} cm`,
          [`${(sides[0] - 1) * length} cm`, `${(sides[0] + 1) * length} cm`, `${length * length} cm`],
          `Un ${sides[1]} tiene ${sides[0]} lados iguales: ${sides[0]} × ${length} = ${ans} cm.`,
          `Multiplica el número de lados del polígono por la medida de un lado.`,
        );
      },
    },
    {
      id: "area-triangulo",
      difficulty: "exam",
      build(rng) {
        const base = int(rng, 4, 10) * 2;
        const height = int(rng, 5, 13);
        const ans = (base * height) / 2;
        const prompt = `Un triángulo tiene base de ${base} cm y altura de ${height} cm. ¿Cuál es su área?`;
        return makeExercise(
          rng, "exam", prompt, `${ans} cm²`,
          [`${base * height} cm²`, `${base + height} cm²`, `${2 * (base + height)} cm²`],
          `El área del triángulo es (base × altura)/2 = (${base} × ${height})/2 = ${ans} cm².`,
          `No olvides dividir el producto de la base por la altura entre 2.`,
        );
      },
    },
    {
      id: "area-circulo",
      difficulty: "challenge",
      build(rng) {
        const r = int(rng, 3, 10);
        const area = r * r;
        const prompt = `Un círculo tiene diámetro de ${2 * r} cm. ¿Cuál es su área en términos de π?`;
        return makeExercise(
          rng, "challenge", prompt, `${area}π cm²`,
          [`${4 * area}π cm²`, `${2 * r}π cm²`, `${r}π cm²`],
          `El radio es la mitad del diámetro: r = ${r} cm. El área es πr² = ${area}π cm².`,
          `Divide primero el diámetro entre 2 para obtener el radio antes de elevar al cuadrado.`,
        );
      },
    },
  ],

  "mat-solidos": [
    {
      id: "sol-prisma",
      difficulty: "base",
      build(rng) {
        const l = int(rng, 3, 9);
        const w = int(rng, 2, 7);
        const h = int(rng, 2, 8);
        const vol = l * w * h;
        const prompt = `Una caja rectangular mide ${l} cm de largo, ${w} cm de ancho y ${h} cm de alto. ¿Cuál es su volumen?`;
        return makeExercise(
          rng, "base", prompt, `${vol} cm³`,
          [`${2 * (l * w + l * h + w * h)} cm³`, `${l + w + h} cm³`, `${l * w + h} cm³`],
          `El volumen del prisma rectangular es largo × ancho × alto = ${l} × ${w} × ${h} = ${vol} cm³.`,
          `Multiplica las tres dimensiones entre sí.`,
        );
      },
    },
    {
      id: "sol-cilindro",
      difficulty: "exam",
      build(rng) {
        const r = int(rng, 2, 6);
        const h = int(rng, 4, 11);
        const vol = r * r * h;
        const prompt = `Un cilindro tiene radio de ${r} cm y altura de ${h} cm. ¿Cuál es su volumen en términos de π?`;
        return makeExercise(
          rng, "exam", prompt, `${vol}π cm³`,
          [`${2 * r * h}π cm³`, `${r * h}π cm³`, `${r * r + h}π cm³`],
          `El volumen es área de la base por altura: πr²h = π(${r}²)(${h}) = ${vol}π cm³.`,
          `Multiplica el área circular (πr²) por la altura.`,
        );
      },
    },
    {
      id: "sol-cono",
      difficulty: "challenge",
      build(rng) {
        const r = int(rng, 2, 6);
        const h = int(rng, 2, 5) * 3;
        const vol = (r * r * h) / 3;
        const prompt = `Un cono tiene radio de ${r} cm y altura de ${h} cm. ¿Cuál es su volumen en términos de π?`;
        return makeExercise(
          rng, "challenge", prompt, `${vol}π cm³`,
          [`${r * r * h}π cm³`, `${(2 * r * h) / 3}π cm³`, `${vol * 2}π cm³`],
          `El volumen del cono es (1/3)πr²h = (1/3)π(${r}²)(${h}) = ${vol}π cm³.`,
          `Un cono tiene un tercio del volumen de un cilindro con la misma base y altura.`,
        );
      },
    },
  ],

  "mat-estadistica": [
    {
      id: "est-media",
      difficulty: "base",
      build(rng) {
        const mean = int(rng, 10, 24);
        const d1 = int(rng, 2, 6);
        const d2 = int(rng, 1, 5);
        const values = [mean - d1, mean + d2, mean + d1 - d2, mean];
        const prompt = `¿Cuál es la media (promedio) de los datos ${values.join(", ")}?`;
        return makeExercise(
          rng, "base", prompt, String(mean),
          [String(mean + 1), String(mean - 1), String(values.reduce((s, v) => s + v, 0))],
          `La suma es ${mean * 4}. Al dividir entre 4 datos, la media es ${mean}.`,
          `Suma todos los datos y divide entre cuántos hay.`,
        );
      },
    },
    {
      id: "est-mediana",
      difficulty: "exam",
      build(rng) {
        const base = int(rng, 5, 16);
        const sorted = [base, base + 2, base + 5, base + 9, base + 14];
        const shuffled = [sorted[3], sorted[0], sorted[4], sorted[1], sorted[2]];
        const median = sorted[2];
        const prompt = `¿Cuál es la mediana del conjunto ${shuffled.join(", ")}?`;
        return makeExercise(
          rng, "exam", prompt, String(median),
          [String(shuffled[2]), String(sorted[1]), String(sorted[3])],
          `Primero ordena los datos: ${sorted.join(", ")}. El valor central es ${median}.`,
          `Ordena siempre los números de menor a mayor antes de tomar el del centro.`,
        );
      },
    },
    {
      id: "est-faltante",
      difficulty: "challenge",
      build(rng) {
        const target = int(rng, 12, 22);
        const a = target - int(rng, 2, 6);
        const b = target + int(rng, 1, 5);
        const c = target - int(rng, 1, 4);
        const missing = target * 4 - (a + b + c);
        const prompt = `Cuatro calificaciones tienen un promedio exacto de ${target}. Si tres de ellas son ${a}, ${b} y ${c}, ¿cuál es la cuarta calificación?`;
        return makeExercise(
          rng, "challenge", prompt, String(missing),
          [String(target), String(missing - 2), String(missing + 3)],
          `La suma de las cuatro debe ser 4 × ${target} = ${target * 4}. Las tres conocidas suman ${a + b + c}, así que la cuarta es ${target * 4} − ${a + b + c} = ${missing}.`,
          `Multiplica el promedio deseado por 4 para saber la suma total necesaria.`,
        );
      },
    },
  ],

  "mat-probabilidad": [
    {
      id: "prob-simple",
      difficulty: "base",
      build(rng) {
        const green = int(rng, 2, 7);
        const red = int(rng, 3, 9);
        const total = green + red;
        const ans = formatFrac(green, total);
        const prompt = `Una bolsa contiene ${green} fichas verdes y ${red} fichas rojas. Si sacas una al azar, ¿cuál es la probabilidad de que sea verde?`;
        return makeExercise(
          rng, "base", prompt, ans,
          [formatFrac(red, total), formatFrac(green, red), formatFrac(1, green)],
          `Hay ${green} casos favorables de ${total} fichas en total: ${green}/${total} = ${ans}.`,
          `Suma todas las fichas para obtener el denominador.`,
        );
      },
    },
    {
      id: "prob-complemento",
      difficulty: "exam",
      build(rng) {
        const k = pick(rng, [3, 4, 5]);
        const multCount = int(rng, 3, 5);
        const n = k * multCount;
        const notMult = n - multCount;
        const ans = formatFrac(notMult, n);
        const prompt = `Se elige al azar un entero del 1 al ${n} (ambos incluidos). ¿Cuál es la probabilidad de que NO sea múltiplo de ${k}?`;
        return makeExercise(
          rng, "exam", prompt, ans,
          [formatFrac(multCount, n), formatFrac(notMult - 1, n), formatFrac(k - 1, k + 1)],
          `Del 1 al ${n} hay ${multCount} múltiplos de ${k}. Los otros ${notMult} no lo son: ${notMult}/${n} = ${ans}.`,
          `Cuenta primero los múltiplos de ${k} y réstalos al total de ${n}.`,
        );
      },
    },
    {
      id: "prob-sin-reemplazo",
      difficulty: "challenge",
      build(rng) {
        const a = int(rng, 3, 5);
        const b = int(rng, 2, 5);
        const total = a + b;
        const ans = formatFrac(a * (a - 1), total * (total - 1));
        const prompt = `En una caja hay ${a} pelotas azules y ${b} pelotas blancas. Si sacas dos pelotas seguidas sin reemplazo, ¿cuál es la probabilidad de que ambas sean azules?`;
        return makeExercise(
          rng, "challenge", prompt, ans,
          [formatFrac(a * a, total * total), formatFrac(a * (a - 1), total * total), formatFrac(2 * a, total)],
          `Primera azul: ${a}/${total}. Segunda azul sin reemplazo: ${a - 1}/${total - 1}. El producto es (${a}/${total}) × (${a - 1}/${total - 1}) = ${ans}.`,
          `Sin reemplazo, en la segunda extracción hay una pelota azul menos y una pelota total menos.`,
        );
      },
    },
  ],
};

export function hasGenerator(skill: string) {
  return Boolean(templatesBySkill[skill]?.length);
}

export function generatorSkills() {
  return Object.keys(templatesBySkill);
}

export function generatorTemplates(skill: string) {
  return templatesBySkill[skill] ?? [];
}

export function generatedQuestionId(skill: string, templateId: string, seed: number) {
  return `${skill}:gen:${templateId}:${seed >>> 0}`;
}

export function parseGeneratedQuestionId(id: string): { skill: string; templateId: string; seed: number } | null {
  const match = /^([a-z-]+):gen:([a-z0-9-]+):(\d+)$/.exec(id);
  if (!match) return null;
  const seed = Number(match[3]);
  if (!Number.isSafeInteger(seed) || seed < 0) return null;
  return { skill: match[1], templateId: match[2], seed };
}

export function resolveGeneratedQuestion(id: string): Question | undefined {
  const parsed = parseGeneratedQuestionId(id);
  if (!parsed) return undefined;
  const template = templatesBySkill[parsed.skill]?.find(entry => entry.id === parsed.templateId);
  if (!template) return undefined;
  const exercise = template.build(mulberry32(parsed.seed));
  return { ...exercise, id, skill: parsed.skill };
}

export function generateVariant(
  skill: string,
  preferred: Difficulty,
  seed: number,
  excludedIds = new Set<string>(),
  excludedPrompts = new Set<string>(),
): Question | undefined {
  const templates = templatesBySkill[skill];
  if (!templates?.length) return undefined;
  const rank = { base: 0, exam: 1, challenge: 2 };
  const ordered = [...templates].sort((a, b) =>
    Math.abs(rank[a.difficulty] - rank[preferred]) - Math.abs(rank[b.difficulty] - rank[preferred]));
  for (let attempt = 0; attempt < 16; attempt++) {
    const template = ordered[attempt % ordered.length];
    const currentSeed = ((seed + attempt * 2654435761) >>> 0) % 900_000 + 1000;
    const id = generatedQuestionId(skill, template.id, currentSeed);
    if (excludedIds.has(id)) continue;
    const exercise = template.build(mulberry32(currentSeed));
    if (excludedPrompts.has(exercise.prompt)) continue;
    return { ...exercise, id, skill };
  }
  return undefined;
}
