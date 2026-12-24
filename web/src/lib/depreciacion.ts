// Depreciación de referencia (spec 028). El cálculo es del servidor; aquí solo se lee lo
// que escribe la persona y se arma el texto. Es un valor para la clínica, no la contabilidad.

export const MAX_ANIOS = 50
export const ERROR_VIDA_UTIL = `Escribe los años completos, de 1 a ${MAX_ANIOS}, o déjala vacía`

export const textoAnios = (n: number) => `${n} ${n === 1 ? 'año' : 'años'}`

/** Años de un campo de texto: `null` si está vacío y `undefined` si no vale. */
export function aAnios(texto: string): number | null | undefined {
  const limpio = texto.trim()
  if (!limpio) return null
  const n = /^\d{1,2}$/.test(limpio) ? Number(limpio) : 0
  return n >= 1 && n <= MAX_ANIOS ? n : undefined
}
