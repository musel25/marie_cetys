import { Fragment, type ReactNode } from "react";

const superMap: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4",
  "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁺": "+", "⁻": "−", "ⁿ": "n",
};

const subMap: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4",
  "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
};

const superChars = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ";
const subChars = "₀₁₂₃₄₅₆₇₈₉";

function decodeSuper(run: string) {
  return [...run].map(ch => superMap[ch] ?? ch).join("");
}

function decodeSub(run: string) {
  return [...run].map(ch => subMap[ch] ?? ch).join("");
}

function matchBalanced(text: string, openIndex: number): number {
  if (text[openIndex] !== "(") return -1;
  let depth = 0;
  for (let index = openIndex; index < text.length; index++) {
    if (text[index] === "(") depth++;
    else if (text[index] === ")") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function matchBalancedBackward(text: string, closeIndex: number): number {
  if (text[closeIndex] !== ")") return -1;
  let depth = 0;
  for (let index = closeIndex; index >= 0; index--) {
    if (text[index] === ")") depth++;
    else if (text[index] === "(") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

const simpleMathToken = /^(?:−)?(?:\d+(?:[.,]\d+)?(?:[a-zA-Zπθ](?:[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ]+|\^\d+)?)?|[a-zA-Zπθ](?:[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉]+|\^\d+)?|\d+[a-zA-Zπθ]+)$/;

function isFractionSide(text: string, isParen: boolean, mathMode: boolean): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (isParen) {
    if (!mathMode) return /[0-9√π²³⁴⁵⁶⁷⁸⁹⁰¹+=−×÷^]/.test(trimmed);
    return trimmed.length <= 48;
  }
  // Never turn English/Spanish words like yes/no or was/were into stacked fractions.
  if (/^[a-zA-ZáéíóúÁÉÍÓÚñÑ]{3,}$/.test(trimmed)) return false;
  // Require at least one digit, math symbol, or single algebraic variable in math mode.
  if (/\d|[πθ²³⁴⁵⁶⁷⁸⁹⁰¹√^]/.test(trimmed)) return simpleMathToken.test(trimmed);
  if (mathMode && /^[a-zA-Zθ]{1,2}$/.test(trimmed)) return true;
  return false;
}

interface FractionMatch {
  start: number;
  end: number;
  numerator: string;
  denominator: string;
}

function findNextFraction(text: string, from: number, mathMode: boolean): FractionMatch | null {
  for (let slash = text.indexOf("/", from); slash !== -1; slash = text.indexOf("/", slash + 1)) {
    // Skip URLs or spaced slashes ("porqué / porque", "on / at").
    if (slash === 0 || slash === text.length - 1) continue;
    if (text[slash - 1] === "/" || text[slash + 1] === "/" || text[slash - 1] === ":" || text[slash - 1] === " " || text[slash + 1] === " ") {
      continue;
    }

    // Parse numerator backwards from slash - 1.
    let numStart = slash;
    let numText = "";
    let numParen = false;
    if (text[slash - 1] === ")") {
      const open = matchBalancedBackward(text, slash - 1);
      if (open < 0) continue;
      numStart = open;
      numText = text.slice(open + 1, slash - 1);
      numParen = true;
    } else {
      let cursor = slash - 1;
      while (cursor >= from && /[0-9a-zA-Zπθ.,⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉^]/.test(text[cursor])) cursor--;
      numStart = cursor + 1;
      while (numStart < slash && /[.,]/.test(text[numStart])) numStart++;
      numText = text.slice(numStart, slash);
    }
    if (!isFractionSide(numText, numParen, mathMode)) continue;

    // Parse denominator forwards from slash + 1.
    let denEnd = slash + 1;
    let denText = "";
    let denParen = false;
    if (text[slash + 1] === "(") {
      const close = matchBalanced(text, slash + 1);
      if (close < 0) continue;
      denEnd = close + 1;
      denText = text.slice(slash + 2, close);
      denParen = true;
    } else {
      let cursor = slash + 1;
      while (cursor < text.length && /[0-9a-zA-Zπθ.,⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉^]/.test(text[cursor])) cursor++;
      while (cursor > slash + 1 && /[.,]/.test(text[cursor - 1])) cursor--;
      denEnd = cursor;
      denText = text.slice(slash + 1, denEnd);
    }
    if (!isFractionSide(denText, denParen, mathMode)) continue;

    // Reject if denominator is immediately followed by another slash (e.g. a/b/c dates).
    if (text[denEnd] === "/") continue;

    return { start: numStart, end: denEnd, numerator: numText, denominator: denText };
  }
  return null;
}

interface RadicalMatch {
  start: number;
  end: number;
  body: string;
}

function findNextRadical(text: string, from: number): RadicalMatch | null {
  const index = text.indexOf("√", from);
  if (index < 0 || index + 1 >= text.length) return null;
  if (text[index + 1] === "(") {
    const close = matchBalanced(text, index + 1);
    if (close > index + 1) {
      return { start: index, end: close + 1, body: text.slice(index + 2, close) };
    }
  }
  let cursor = index + 1;
  while (cursor < text.length && /[0-9a-zA-Zπθ.,⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉^]/.test(text[cursor])) cursor++;
  while (cursor > index + 1 && /[.,]/.test(text[cursor - 1])) cursor--;
  if (cursor > index + 1) {
    return { start: index, end: cursor, body: text.slice(index + 1, cursor) };
  }
  return null;
}

function renderInlineLeaves(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches caret exponents (^9, ^(n+1), ^−3), Unicode superscript runs, or Unicode subscript runs.
  const pattern = new RegExp(
    `\\^(?:\\(([^()]+)\\)|(−?-?\\d+|[a-zA-Z]))|([${superChars}]+)|([${subChars}]+)`,
    "g",
  );
  let last = 0;
  let match: RegExpExecArray | null;
  let part = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) {
      nodes.push(text.slice(last, match.index));
    }
    if (match[1] !== undefined || match[2] !== undefined) {
      const exp = (match[1] ?? match[2]).replace(/-/g, "−");
      nodes.push(<sup className="math-sup" key={`${keyPrefix}-sup-${part++}`}>{renderMathNodes(exp, true, `${keyPrefix}-e${part}`)}</sup>);
    } else if (match[3] !== undefined) {
      nodes.push(<sup className="math-sup" key={`${keyPrefix}-usup-${part++}`}>{decodeSuper(match[3])}</sup>);
    } else if (match[4] !== undefined) {
      nodes.push(<sub className="math-sub" key={`${keyPrefix}-usub-${part++}`}>{decodeSub(match[4])}</sub>);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function renderMathNodes(text: string, mathMode: boolean, keyPrefix = "m"): ReactNode[] {
  if (!text) return [];
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let index = 0;

  while (cursor < text.length) {
    const frac = findNextFraction(text, cursor, mathMode);
    const rad = findNextRadical(text, cursor);

    let nextKind: "frac" | "rad" | null = null;
    if (frac && rad) {
      // If radical is completely inside the fraction's numerator/denominator, parse the fraction outer-first.
      if (frac.start <= rad.start) nextKind = "frac";
      else nextKind = "rad";
    } else if (frac) {
      nextKind = "frac";
    } else if (rad) {
      nextKind = "rad";
    }

    if (!nextKind) {
      nodes.push(...renderInlineLeaves(text.slice(cursor), `${keyPrefix}-t${index++}`));
      break;
    }

    if (nextKind === "frac" && frac) {
      if (frac.start > cursor) {
        nodes.push(...renderInlineLeaves(text.slice(cursor, frac.start), `${keyPrefix}-p${index++}`));
      }
      nodes.push(
        <span className="math-frac" key={`${keyPrefix}-f${index++}`}>
          <span className="math-num">{renderMathNodes(frac.numerator, true, `${keyPrefix}-fn${index}`)}</span>
          <span className="sr-only">/</span>
          <span className="math-den">{renderMathNodes(frac.denominator, true, `${keyPrefix}-fd${index}`)}</span>
        </span>,
      );
      cursor = frac.end;
    } else if (rad) {
      if (rad.start > cursor) {
        nodes.push(...renderInlineLeaves(text.slice(cursor, rad.start), `${keyPrefix}-p${index++}`));
      }
      nodes.push(
        <span className="math-rad" key={`${keyPrefix}-r${index++}`}>
          <span className="math-rad-sign" aria-hidden="true">√</span>
          <span className="sr-only">√(</span>
          <span className="math-rad-body">{renderMathNodes(rad.body, true, `${keyPrefix}-rb${index}`)}</span>
          <span className="sr-only">)</span>
        </span>,
      );
      cursor = rad.end;
    }
  }

  return nodes.map((node, position) =>
    typeof node === "string" ? <Fragment key={`${keyPrefix}-s${position}`}>{node}</Fragment> : node,
  );
}

export function MathText({ text, math = false }: { text: string; math?: boolean }) {
  return <>{renderMathNodes(text, math)}</>;
}
