// Umbrales del banco del lector (spec 023). Tasa de lectura correcta (0–1) por condición,
// sobre 24 cuadros cada una (4 códigos × 2 tamaños × 3 variantes).
// T1 fija LINEA_BASE con el lector de entonces (ZXing JS con TRY_HARDER, HybridBinarizer,
// sin invertir ni preprocesar; `npm run banco`, 2026-12-04). A1 pide que después de T4
// ninguna condición baje de ella. T3 y T4 suben UMBRALES hasta lo medido (menos MARGEN). Es una medida de
// regresión sobre imágenes sintéticas, no una promesa de campo.

const N = 24

export const LINEA_BASE: Record<string, number> = {
  normal: 24 / N,
  borrosa_1: 22 / N,
  borrosa_2: 14 / N,
  borrosa_3: 0 / N,
  'oscura_0.50': 24 / N,
  'oscura_0.30': 23 / N,
  'oscura_0.15': 12 / N,
  sobreexpuesta_2: 20 / N,
  sobreexpuesta_3: 23 / N,
  inclinada_5: 24 / N,
  inclinada_10: 15 / N,
  inclinada_25: 0 / N,
  reflejo_leve: 24 / N,
  reflejo_fuerte: 0 / N,
  ruido_15: 4 / N,
  ruido_30: 0 / N,
  modulo_2: 24 / N,
  'modulo_1.2': 6 / N,
  invertida: 0 / N,
  combinada: 0 / N,
}

/** Tasa del conjunto (480 cuadros con código). */
export const LINEA_BASE_TOTAL = 259 / 480

/** Holgura de un cuadro (1/24 ≈ 0,042) para que el redondeo entre plataformas no rompa la prueba. */
export const MARGEN = 0.05

/**
 * T3 (2026-12-04, `npm run banco`): la secuencia de intentos del motor ZXing (contraste
 * estirado; normal y luego invertido; HybridBinarizer; `SECUENCIA_ZXING` en
 * lectorBanco.test.ts). Da lo mismo que la de 4 intentos medida antes (con los dos
 * binarizadores), porque en 1D el global no cambia las filas.
 * Ninguna condición queda por debajo de LINEA_BASE (lo comprueba lectorBanco.test.ts).
 */
export const MEDIDO_T3: Record<string, number> = {
  normal: 24 / N,
  borrosa_1: 24 / N,
  borrosa_2: 15 / N,
  borrosa_3: 0 / N,
  'oscura_0.50': 24 / N,
  'oscura_0.30': 23 / N,
  'oscura_0.15': 14 / N,
  sobreexpuesta_2: 20 / N,
  sobreexpuesta_3: 23 / N,
  inclinada_5: 24 / N,
  inclinada_10: 16 / N,
  inclinada_25: 0 / N,
  reflejo_leve: 24 / N,
  reflejo_fuerte: 0 / N,
  ruido_15: 7 / N,
  ruido_30: 0 / N,
  modulo_2: 24 / N,
  'modulo_1.2': 6 / N,
  invertida: 23 / N,
  combinada: 0 / N,
}

export const MEDIDO_T3_TOTAL = 291 / 480

/**
 * T4 (2026-12-05, `npm run banco`): el MOTOR, es decir, lo que entrega el bucle en 8 intentos
 * (dos ciclos de franja ×3 + completo girado), un cuadro distinto de la misma escena por
 * intento, 250 ms entre intentos, con la confirmación del motor (ZXing: dos lecturas; EAN-8,
 * tres). Ver banco/medir.ts. Es la cifra que vigila UMBRALES. Ninguna condición queda por
 * debajo de LINEA_BASE (A1); `oscura_0.15` (13/24) queda por debajo de T3 (14/24), dentro del
 * margen de un cuadro; `ruido_15` (7/24) iguala a T3.
 */
export const MEDIDO_T4: Record<string, number> = {
  normal: 24 / N,
  borrosa_1: 24 / N,
  borrosa_2: 20 / N,
  borrosa_3: 0 / N,
  'oscura_0.50': 24 / N,
  'oscura_0.30': 24 / N,
  'oscura_0.15': 13 / N,
  sobreexpuesta_2: 20 / N,
  sobreexpuesta_3: 23 / N,
  inclinada_5: 24 / N,
  inclinada_10: 16 / N,
  inclinada_25: 0 / N,
  reflejo_leve: 24 / N,
  reflejo_fuerte: 0 / N,
  ruido_15: 7 / N,
  ruido_30: 0 / N,
  modulo_2: 24 / N,
  'modulo_1.2': 6 / N,
  invertida: 23 / N,
  combinada: 0 / N,
}

export const MEDIDO_T4_TOTAL = 296 / 480

export const UMBRALES: Record<string, number> = Object.fromEntries(
  Object.entries(MEDIDO_T4).map(([nombre, medido]) => [nombre, Math.max(0, medido - MARGEN)]),
)

export const UMBRAL_TOTAL = MEDIDO_T4_TOTAL - MARGEN

/** Una lectura errónea del MOTOR en el banco: la escena (condición y semilla), su tamaño y lo leído. */
export interface ErroneaConocida {
  condicion: string
  semilla: number
  ancho: number
  alto: number
  /** Formato leído, con el nombre de ZXing (`ean_8`, `code_128`…). */
  formato: string
  texto: string
}

/**
 * Lecturas erróneas del MOTOR aceptadas como límite conocido (spec 023, req. 8 y A5; tasks.md
 * T4). Decisión del humano (2026-12-05): mantener EAN-8 y fijar este límite. En
 * `inclinada_10`, semilla 23250 (960×540), el Code 128 «BDC-0001234» se lee como EAN-8 «51729011» en
 * todos los cuadros de la escena (error estable, no del ruido), así que ni la doble lectura ni
 * las tres de EAN-8 lo evitan. El banco exige exactamente esta lista: falla si aparece otra
 * errónea o si esta deja de aparecer (entonces se retira de aquí).
 */
export const ERRONEAS_CONOCIDAS: readonly ErroneaConocida[] = [
  { condicion: 'inclinada_10', semilla: 23250, ancho: 960, alto: 540, formato: 'ean_8', texto: '51729011' },
]
