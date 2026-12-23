// Encoder de códigos de barras SOLO para el banco de pruebas del lector (spec 023, T1).
// @zxing/library 0.23.0 solo trae lectores; esto genera los módulos (1 = barra oscura,
// 0 = espacio) sin zona de silencio. No lo importa ningún código de producción.
// Se valida en codigos.test.ts decodificando con los lectores de ZXing.

export type Formato = 'code128' | 'code39' | 'ean13'

// Code 128: anchos (barra, espacio, ...) de los valores 0..105; 106 es la parada.
const CODE128 = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 ' +
  '221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 ' +
  '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 ' +
  '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
  '114131 311141 411131 211412 211214 211232 2331112'
).split(' ')
const START_B = 104
const STOP = 106

// Code 39: 9 elementos por carácter (barra, espacio, ...), bit en 1 = ancho; el primer
// elemento es el bit más alto. El asterisco es arranque y parada.
const ALFABETO_39 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%'
const CODE39 = [
  0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064, 0x109, 0x049, 0x148, 0x019, 0x118,
  0x058, 0x00d, 0x10c, 0x04c, 0x01c, 0x103, 0x043, 0x142, 0x013, 0x112, 0x052, 0x007, 0x106, 0x046, 0x016,
  0x181, 0x0c1, 0x1c0, 0x091, 0x190, 0x0d0, 0x085, 0x184, 0x0c4, 0x0a8, 0x0a2, 0x08a, 0x02a,
]
const ASTERISCO_39 = 0x094
const ANCHO_39 = 3

// EAN-13: anchos de los dígitos con paridad impar (L, empieza con espacio); G es L al revés
// y R tiene los anchos de L pero empieza con barra. El primer dígito fija la mezcla L/G.
const EAN_L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112']
const EAN_PARIDAD = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']

/** Agrega elementos alternos empezando por `oscuro`. */
function anchos(salida: number[], elementos: string | number[], oscuro: boolean) {
  for (const e of elementos) {
    for (let k = 0; k < Number(e); k++) salida.push(oscuro ? 1 : 0)
    oscuro = !oscuro
  }
}

function code128(texto: string): number[] {
  const valores = [...texto].map((c) => {
    const codigo = c.charCodeAt(0)
    if (codigo < 32 || codigo > 126) throw new Error(`Code 128 B no codifica «${c}»`)
    return codigo - 32
  })
  let suma = START_B
  valores.forEach((v, i) => (suma += v * (i + 1)))
  const simbolos = [START_B, ...valores, suma % 103, STOP]
  const salida: number[] = []
  for (const s of simbolos) anchos(salida, CODE128[s], true)
  return salida
}

function code39(texto: string): number[] {
  const patrones = [...texto].map((c) => {
    const i = ALFABETO_39.indexOf(c)
    if (i < 0) throw new Error(`Code 39 no codifica «${c}»`)
    return CODE39[i]
  })
  const salida: number[] = []
  ;[ASTERISCO_39, ...patrones, ASTERISCO_39].forEach((patron, n) => {
    if (n > 0) salida.push(0) // separación estrecha entre caracteres
    const elementos: number[] = []
    for (let bit = 8; bit >= 0; bit--) elementos.push((patron >> bit) & 1 ? ANCHO_39 : 1)
    anchos(salida, elementos, true)
  })
  return salida
}

/** Dígito verificador EAN-13 de los 12 primeros dígitos. */
export function digitoEan13(base: string): string {
  if (!/^\d{12}$/.test(base)) throw new Error('EAN-13 necesita 12 dígitos')
  let suma = 0
  for (let i = 0; i < 12; i++) suma += Number(base[i]) * (i % 2 === 0 ? 1 : 3)
  return String((10 - (suma % 10)) % 10)
}

function ean13(texto: string, sinValidar: boolean): number[] {
  if (!/^\d{13}$/.test(texto)) throw new Error('EAN-13 necesita 13 dígitos')
  if (!sinValidar && digitoEan13(texto.slice(0, 12)) !== texto[12]) throw new Error('Dígito verificador EAN-13 incorrecto')
  const d = [...texto].map(Number)
  const paridad = EAN_PARIDAD[d[0]]
  const salida: number[] = []
  anchos(salida, '111', true)
  for (let i = 1; i <= 6; i++) {
    const l = EAN_L[d[i]]
    anchos(salida, paridad[i - 1] === 'L' ? l : [...l].reverse().join(''), false)
  }
  anchos(salida, '11111', false)
  for (let i = 7; i <= 12; i++) anchos(salida, EAN_L[d[i]], true)
  anchos(salida, '111', true)
  return salida
}

/** Módulos del código (1 = barra oscura), sin zona de silencio. */
export function modulos(formato: Formato, texto: string, opciones: { sinValidar?: boolean } = {}): Uint8Array {
  const salida = formato === 'code128' ? code128(texto) : formato === 'code39' ? code39(texto) : ean13(texto, !!opciones.sinValidar)
  return Uint8Array.from(salida)
}
