import cognitive from "./rules/cognitive.json";
import spanish from "./rules/espanol.json";
import english from "./rules/ingles.json";
import math from "./rules/math.json";

interface LessonRules {
  /** One section id per exercise of the lesson, in order. */
  bank: string[];
  /** One section id per original question of each mini-exam form, in order. */
  mini: string[][];
}

const rules: Record<string, LessonRules | undefined> = { ...cognitive, ...spanish, ...english, ...math };

/** The rule that explains each generated question, by lesson and template. */
const templateRules: Record<string, Record<string, string> | undefined> = {
  "hc-orden": { "orden-tres": "vecindad", "orden-cuatro": "extremos", "orden-cinco": "vecindad" },
  "hc-secuencias": { "sec-arit": "operacion", "sec-mixta": "componentes", "sec-creciente": "operacion" },
  "hc-matrices": { "mat-3x3": "filas-columnas", "mat-3x4": "filas-columnas", "mat-mult": "operacion" },
  "hc-diagramas": { "venn-sector": "pertenencia", "venn-rasgos": "pertenencia", "venn-exacto": "exacto" },
  "hc-condicional": { "cond-directo": "flecha", "cond-contrapositiva": "flecha", "cond-cadena": "grupos" },
  "mat-enteros": { "ent-jerarquia": "signos-y-jerarquia", "ent-elevador": "signos-y-jerarquia", "ent-absoluto": "signos-y-jerarquia" },
  "mat-fracciones": { "frac-suma": "denominador-comun", "frac-porcentaje": "cantidad-y-cambio", "frac-razon": "razon-y-proporcion" },
  "mat-potencias": { "pot-leyes": "exponentes-y-raices", "pot-signo": "base-y-signo", "pot-raiz": "exponentes-y-raices" },
  "mat-ecuaciones": { "ec-lineal": "igualdad-o-limite", "ec-parentesis": "igualdad-o-limite", "ec-desigualdad": "invertir-o-conservar" },
  "mat-polinomios": { "pol-resta": "suma-y-producto", "pol-producto": "suma-y-producto", "pol-factor": "dos-tipos-de-factor" },
  "mat-fracciones-algebraicas": { "falg-dominio": "factores-y-dominio", "falg-simplificar": "factores-y-dominio", "falg-suma": "sumar-o-dividir" },
  "mat-cuadraticas": { "cuad-pura": "raiz-y-soluciones", "cuad-factor": "factor-o-discriminante", "cuad-discriminante": "factor-o-discriminante" },
  "mat-funciones": { "fun-eval": "pendiente-y-valor", "fun-pendiente": "pendiente-y-valor", "fun-ordenada": "pendiente-y-valor" },
  "mat-sistemas": { "sis-suma-resta": "un-par-o-interseccion", "sis-eliminacion": "un-par-o-interseccion", "sis-paralelas": "paralelas-o-coincidentes" },
  "mat-angulos": { "ang-suplementarios": "igualdad-o-suplemento", "ang-par-lineal": "igualdad-o-suplemento", "ang-exterior": "interior-y-exterior" },
  "mat-triangulos": { "tri-hipotenusa": "sumar-o-restar-cuadrados", "tri-cateto": "sumar-o-restar-cuadrados", "tri-semejanza": "forma-y-tamano" },
  "mat-areas": { "area-perimetro": "borde-y-superficie", "area-triangulo": "borde-y-superficie", "area-circulo": "arco-y-sector" },
  "mat-solidos": { "sol-prisma": "base-por-altura", "sol-cilindro": "base-por-altura", "sol-cono": "base-por-altura" },
  "mat-estadistica": { "est-media": "media-mediana-y-moda", "est-mediana": "media-mediana-y-moda", "est-faltante": "media-mediana-y-moda" },
  "mat-probabilidad": { "prob-simple": "complemento-y-union", "prob-complemento": "complemento-y-union", "prob-sin-reemplazo": "con-y-sin-reemplazo" },
};

export function templateRule(skill: string, template: string): string | undefined {
  return templateRules[skill]?.[template];
}

export function bankRule(skill: string, index: number): string | undefined {
  return rules[skill]?.bank[index];
}

export function miniRule(skill: string, form: number, index: number): string | undefined {
  return rules[skill]?.mini[form]?.[index];
}
