// Banco sintético del lector de stickers (spec 023, T1; A1, A3). Genera cuadros de
// luminancia (un byte por píxel, como los que ve ZXing) de forma determinista: misma
// semilla, mismo cuadro. Escena = fondo gris con textura + sticker blanco con el código,
// y encima las degradaciones de una cámara de teléfono. Solo lo importan las pruebas.
//
// Diferencia con el lector real: este usa HTMLCanvasElementLuminanceSource (admite girar
// 90°) y el banco usa RGBLuminanceSource (no gira). Por eso no hay stickers en vertical;
// las inclinaciones de ±5° a ±25° no dependen de ese giro.

import { digitoEan13, modulos, type Formato } from './codigos'

export interface CodigoBanco {
  formato: Formato
  texto: string
}

export const CODIGOS_BANCO: readonly CodigoBanco[] = [
  { formato: 'code128', texto: 'AC-0900' },
  { formato: 'code128', texto: 'BDC-0001234' },
  { formato: 'code39', texto: 'AC-0901' },
  { formato: 'ean13', texto: '770123456789' + digitoEan13('770123456789') },
]

export const TAMANOS_BANCO: readonly (readonly [number, number])[] = [
  [640, 360],
  [960, 540],
]

/** Degradaciones de una condición. Todas opcionales; sin ninguna, la escena es «normal». */
export interface Degradacion {
  /** Radio del box blur en píxeles (1–3). */
  borrosidad?: number
  /** Poca luz: ganancia (0,15–0,5) con gamma. */
  pocaLuz?: number
  /** Sobreexposición: ganancia (2–3) con recorte en 255. */
  sobreexposicion?: number
  /** Inclinación del sticker en grados; el signo se sortea por cuadro. */
  inclinacion?: number
  /** Reflejo: mancha gaussiana que satura parte de las barras. */
  reflejo?: { amplitud: number; sigma: number }
  /** Ruido gaussiano adicional (desviación en niveles de 0–255). */
  ruido?: number
  /** Ancho del módulo en píxeles; si falta, 3 px a 640 y 4 px a 960. */
  modulo?: number
  /** Blanco sobre negro. */
  invertido?: boolean
}

export interface Condicion {
  nombre: string
  /** Moderada según A2 (borrosidad leve, poca luz moderada, sobreexposición moderada, inclinación ≤ 10°). */
  moderada: boolean
  degradacion: Degradacion
}

export const CONDICIONES: readonly Condicion[] = [
  { nombre: 'normal', moderada: false, degradacion: {} },
  { nombre: 'borrosa_1', moderada: true, degradacion: { borrosidad: 1 } },
  { nombre: 'borrosa_2', moderada: false, degradacion: { borrosidad: 2 } },
  { nombre: 'borrosa_3', moderada: false, degradacion: { borrosidad: 3 } },
  { nombre: 'oscura_0.50', moderada: true, degradacion: { pocaLuz: 0.5 } },
  { nombre: 'oscura_0.30', moderada: false, degradacion: { pocaLuz: 0.3 } },
  { nombre: 'oscura_0.15', moderada: false, degradacion: { pocaLuz: 0.15 } },
  { nombre: 'sobreexpuesta_2', moderada: true, degradacion: { sobreexposicion: 2 } },
  { nombre: 'sobreexpuesta_3', moderada: false, degradacion: { sobreexposicion: 3 } },
  { nombre: 'inclinada_5', moderada: true, degradacion: { inclinacion: 5 } },
  { nombre: 'inclinada_10', moderada: true, degradacion: { inclinacion: 10 } },
  { nombre: 'inclinada_25', moderada: false, degradacion: { inclinacion: 25 } },
  { nombre: 'reflejo_leve', moderada: false, degradacion: { reflejo: { amplitud: 200, sigma: 0.06 } } },
  { nombre: 'reflejo_fuerte', moderada: false, degradacion: { reflejo: { amplitud: 320, sigma: 0.12 } } },
  { nombre: 'ruido_15', moderada: false, degradacion: { ruido: 15 } },
  { nombre: 'ruido_30', moderada: false, degradacion: { ruido: 30 } },
  { nombre: 'modulo_2', moderada: false, degradacion: { modulo: 2 } },
  { nombre: 'modulo_1.2', moderada: false, degradacion: { modulo: 1.2 } },
  { nombre: 'invertida', moderada: false, degradacion: { invertido: true } },
  {
    nombre: 'combinada',
    moderada: false,
    degradacion: { borrosidad: 1, pocaLuz: 0.3, inclinacion: 10, ruido: 10 },
  },
]

/** Cuadros sin código (A3): solo ruido, texto sobre el sticker, o fondo con sticker vacío. */
export type SinCodigo = 'ruido' | 'texto' | 'vacio'
export const SIN_CODIGO: readonly SinCodigo[] = ['ruido', 'texto', 'vacio']

export const VARIANTES_POR_CASO = 3
export const VARIANTES_SIN_CODIGO = 6

export interface Cuadro {
  ancho: number
  alto: number
  luminancia: Uint8ClampedArray
}

export interface CasoBanco {
  condicion: string
  /** `null` en los cuadros sin código. */
  codigo: CodigoBanco | null
  ancho: number
  alto: number
  semilla: number
  generar(): Cuadro
  /**
   * Otro cuadro de la misma escena (spec 023, T4: doble lectura). `n` ≥ 1: misma escena,
   * misma degradación y mismo reflejo, con otro ruido de sensor (`semillaCuadro`). `n` = 0
   * es `generar()`.
   */
  generarCuadro(n: number): Cuadro
}

// --- Azar determinista ---------------------------------------------------------------

/** mulberry32: PRNG de 32 bits, suficiente para un banco de pruebas. */
export function crearAzar(semilla: number): () => number {
  let a = semilla >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gauss(azar: () => number): number {
  const u = Math.max(azar(), 1e-12)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * azar())
}

// Ruido por píxel: muestras normales precalculadas (Box–Muller por píxel es lo que más
// tarda); el PRNG del cuadro elige la muestra, así que sigue siendo determinista.
const TABLA_GAUSS = (() => {
  const azar = crearAzar(0x9a055)
  return Float32Array.from({ length: 1 << 16 }, () => gauss(azar))
})()

function gaussRapido(azar: () => number): number {
  return TABLA_GAUSS[(azar() * 65536) | 0]
}

function entre(azar: () => number, min: number, max: number) {
  return min + (max - min) * azar()
}

// --- Escena --------------------------------------------------------------------------

/** Fondo gris con textura suave (ondas) y grano fino. */
function fondo(ancho: number, alto: number, azar: () => number): Float32Array {
  const salida = new Float32Array(ancho * alto)
  const base = entre(azar, 90, 150)
  const ondas = Array.from({ length: 3 }, () => ({
    fx: entre(azar, 0.002, 0.03),
    fy: entre(azar, 0.002, 0.03),
    fase: entre(azar, 0, 2 * Math.PI),
    amp: entre(azar, 5, 20),
  }))
  // sin(a + b) = sin a·cos b + cos a·sin b: se precalcula por columna y por fila.
  const columnas = ondas.map((o) => {
    const sen = new Float32Array(ancho)
    const cos = new Float32Array(ancho)
    for (let x = 0; x < ancho; x++) {
      sen[x] = o.amp * Math.sin(o.fx * x + o.fase)
      cos[x] = o.amp * Math.cos(o.fx * x + o.fase)
    }
    return { sen, cos }
  })
  const [a, b, c] = columnas
  for (let y = 0; y < alto; y++) {
    const [ca, sa, cb, sb, cc, sc] = ondas.flatMap((o) => [Math.cos(o.fy * y), Math.sin(o.fy * y)])
    const fila = y * ancho
    for (let x = 0; x < ancho; x++) {
      const ondaX = a.sen[x] * ca + a.cos[x] * sa + b.sen[x] * cb + b.cos[x] * sb + c.sen[x] * cc + c.cos[x] * sc
      salida[fila + x] = base + ondaX + 16 * azar() - 8
    }
  }
  return salida
}

interface Sticker {
  /** Módulos del código (o vacío). */
  barras: Uint8Array | null
  modulo: number
  ancho: number
  alto: number
  /** Inicio y alto de la franja de barras dentro del sticker. */
  barraX: number
  barraY: number
  barraAlto: number
  papel: number
  tinta: number
  /** Trazos de «texto» (rectángulos en coordenadas del sticker). */
  trazos: [number, number, number, number][]
}

const SILENCIO_MODULOS = 10

function crearSticker(
  barras: Uint8Array | null,
  modulo: number,
  altoCuadro: number,
  invertido: boolean,
  azar: () => number,
): Sticker {
  const barraAlto = Math.round(altoCuadro * 0.2)
  const anchoCodigo = barras ? barras.length * modulo : Math.round(altoCuadro * 1.2)
  const margenX = SILENCIO_MODULOS * modulo
  const margenY = Math.round(altoCuadro * 0.05)
  const papelClaro = entre(azar, 215, 240)
  const tintaOscura = entre(azar, 25, 55)
  const sticker: Sticker = {
    barras,
    modulo,
    ancho: anchoCodigo + 2 * margenX,
    alto: barraAlto + 2 * margenY,
    barraX: margenX,
    barraY: margenY,
    barraAlto,
    papel: invertido ? tintaOscura : papelClaro,
    tinta: invertido ? papelClaro : tintaOscura,
    trazos: [],
  }
  return sticker
}

function tintaEn(s: Sticker, u: number, v: number): boolean {
  if (s.barras) {
    if (v < s.barraY || v >= s.barraY + s.barraAlto) return false
    const i = Math.floor((u - s.barraX) / s.modulo)
    return i >= 0 && i < s.barras.length && s.barras[i] === 1
  }
  for (const [x, y, w, h] of s.trazos) if (u >= x && u < x + w && v >= y && v < y + h) return true
  return false
}

/** Pinta el sticker girado `angulo` grados alrededor de (cx, cy), con 3×3 submuestras. */
function pintarSticker(img: Float32Array, ancho: number, alto: number, s: Sticker, cx: number, cy: number, angulo: number) {
  const rad = (angulo * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const mitadX = (Math.abs(cos) * s.ancho + Math.abs(sin) * s.alto) / 2 + 2
  const mitadY = (Math.abs(sin) * s.ancho + Math.abs(cos) * s.alto) / 2 + 2
  const x0 = Math.max(0, Math.floor(cx - mitadX))
  const x1 = Math.min(ancho - 1, Math.ceil(cx + mitadX))
  const y0 = Math.max(0, Math.floor(cy - mitadY))
  const y1 = Math.min(alto - 1, Math.ceil(cy + mitadY))
  const SUB = [-1 / 3, 0, 1 / 3]
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let dentro = 0
      let suma = 0
      for (const sy of SUB) {
        for (const sx of SUB) {
          const dx = x + 0.5 + sx - cx
          const dy = y + 0.5 + sy - cy
          // Rotación inversa: del cuadro a coordenadas del sticker.
          const u = dx * cos + dy * sin + s.ancho / 2
          const v = -dx * sin + dy * cos + s.alto / 2
          if (u < 0 || u >= s.ancho || v < 0 || v >= s.alto) continue
          dentro++
          suma += tintaEn(s, u, v) ? s.tinta : s.papel
        }
      }
      if (dentro === 0) continue
      const i = y * ancho + x
      img[i] = (img[i] * (9 - dentro) + suma) / 9
    }
  }
}

// --- Degradaciones -------------------------------------------------------------------

function boxBlur(img: Float32Array, ancho: number, alto: number, r: number): Float32Array {
  const tmp = new Float32Array(img.length)
  const salida = new Float32Array(img.length)
  const n = 2 * r + 1
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      let s = 0
      for (let k = -r; k <= r; k++) s += img[y * ancho + Math.min(ancho - 1, Math.max(0, x + k))]
      tmp[y * ancho + x] = s / n
    }
  }
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      let s = 0
      for (let k = -r; k <= r; k++) s += tmp[Math.min(alto - 1, Math.max(0, y + k)) * ancho + x]
      salida[y * ancho + x] = s / n
    }
  }
  return salida
}

const GAMMA_POCA_LUZ = 1.3
const RUIDO_SENSOR = 2

function degradar(
  img: Float32Array,
  ancho: number,
  alto: number,
  d: Degradacion,
  azar: () => number,
  zonaCodigo: { cx: number; cy: number; ancho: number; alto: number } | null,
  azarRuido: () => number = azar,
): Uint8ClampedArray {
  let trabajo = d.borrosidad ? boxBlur(img, ancho, alto, d.borrosidad) : img
  if (d.pocaLuz) {
    const g = d.pocaLuz
    trabajo = trabajo.map((v) => 255 * g * Math.pow(Math.max(0, v) / 255, GAMMA_POCA_LUZ))
  }
  if (d.sobreexposicion) {
    const g = d.sobreexposicion
    trabajo = trabajo.map((v) => Math.min(255, v * g))
  }
  if (d.reflejo) {
    // La mancha cae sobre las barras, en un punto sorteado; su tamaño es relativo al ancho.
    const zona = zonaCodigo ?? { cx: ancho / 2, cy: alto / 2, ancho: ancho / 2, alto: alto / 4 }
    const mx = zona.cx + entre(azar, -0.35, 0.35) * zona.ancho
    const my = zona.cy + entre(azar, -0.3, 0.3) * zona.alto
    const sx = d.reflejo.sigma * ancho
    const sy = sx * 0.8
    const { amplitud } = d.reflejo
    for (let y = 0; y < alto; y++) {
      const ey = ((y - my) * (y - my)) / (2 * sy * sy)
      if (ey > 12) continue
      for (let x = 0; x < ancho; x++) {
        const e = ((x - mx) * (x - mx)) / (2 * sx * sx) + ey
        if (e < 12) trabajo[y * ancho + x] += amplitud * Math.exp(-e)
      }
    }
  }
  const sigma = Math.hypot(RUIDO_SENSOR, d.ruido ?? 0)
  const salida = new Uint8ClampedArray(ancho * alto)
  for (let i = 0; i < salida.length; i++) salida[i] = Math.round(trabajo[i] + sigma * gaussRapido(azarRuido))
  return salida
}

// --- Cuadros -------------------------------------------------------------------------

function moduloBase(ancho: number) {
  return ancho >= 960 ? 4 : 3
}

/**
 * Semilla del ruido de sensor del cuadro `n` (≥ 1) de una escena: lo único que cambia entre
 * dos cuadros consecutivos de la cámara quieta frente al sticker (spec 023, T4).
 */
export function semillaCuadro(semilla: number, n: number): number {
  return (Math.imul(semilla, 0x9e3779b1) + Math.imul(n, 0x85ebca6b)) >>> 0
}

/**
 * Cuadro con código. Sin `semillaCuadro`, el ruido de sensor sigue el PRNG de la escena (los
 * cuadros de T1–T3, sin cambios); con ella, la escena es la misma y solo cambia ese ruido.
 */
export function generarConCodigo(
  codigo: CodigoBanco,
  ancho: number,
  alto: number,
  d: Degradacion,
  semilla: number,
  semillaRuido?: number,
): Cuadro {
  const azar = crearAzar(semilla)
  const img = fondo(ancho, alto, azar)
  const modulo = d.modulo ?? moduloBase(ancho)
  const sticker = crearSticker(modulos(codigo.formato, codigo.texto), modulo, alto, !!d.invertido, azar)
  const angulo = (d.inclinacion ?? 0) * (azar() < 0.5 ? -1 : 1)
  // Centro sorteado de modo que el sticker (sin girar) quede dentro del cuadro.
  const holguraX = Math.max(0, (ancho - sticker.ancho) / 2 - 4)
  const holguraY = Math.max(0, (alto - sticker.alto) / 2 - 4)
  const cx = ancho / 2 + entre(azar, -1, 1) * holguraX * 0.6
  const cy = alto / 2 + entre(azar, -1, 1) * holguraY * 0.6
  pintarSticker(img, ancho, alto, sticker, cx, cy, angulo)
  const zona = { cx, cy, ancho: sticker.ancho - 2 * sticker.barraX, alto: sticker.barraAlto }
  const azarRuido = semillaRuido === undefined ? azar : crearAzar(semillaRuido)
  return { ancho, alto, luminancia: degradar(img, ancho, alto, d, azar, zona, azarRuido) }
}

/** Cuadro sin código; `semillaRuido` como en `generarConCodigo`. */
export function generarSinCodigo(tipo: SinCodigo, ancho: number, alto: number, semilla: number, semillaRuido?: number): Cuadro {
  const azar = crearAzar(semilla)
  if (tipo === 'ruido') {
    const luminancia = new Uint8ClampedArray(ancho * alto)
    const media = entre(azar, 60, 190)
    const sigma = entre(azar, 20, 60)
    const azarRuido = semillaRuido === undefined ? azar : crearAzar(semillaRuido)
    for (let i = 0; i < luminancia.length; i++) luminancia[i] = Math.round(media + sigma * gaussRapido(azarRuido))
    return { ancho, alto, luminancia }
  }
  const img = fondo(ancho, alto, azar)
  const sticker = stickerSinCodigo(ancho, alto, tipo === 'texto', azar)
  pintarSticker(img, ancho, alto, sticker, ancho / 2, alto / 2, entre(azar, -8, 8))
  const ruido = entre(azar, 0, 10)
  const azarRuido = semillaRuido === undefined ? azar : crearAzar(semillaRuido)
  return { ancho, alto, luminancia: degradar(img, ancho, alto, { ruido }, azar, null, azarRuido) }
}

/** Sticker sin código: vacío, o lleno de renglones de «texto». */
function stickerSinCodigo(ancho: number, alto: number, conTexto: boolean, azar: () => number): Sticker {
  const s = crearSticker(null, moduloBase(ancho), alto, false, azar)
  if (!conTexto) return s
  s.ancho = Math.round(ancho * 0.7)
  s.alto = Math.round(alto * 0.4)
  const margen = Math.round(alto * 0.04)
  const letraAlto = Math.max(6, Math.round(alto * 0.045))
  for (let renglon = margen; renglon + letraAlto <= s.alto - margen; renglon += Math.round(letraAlto * 1.6)) {
    let x = margen
    while (x < s.ancho - margen - letraAlto) {
      const letraAncho = Math.round(letraAlto * entre(azar, 0.5, 0.8))
      const grosor = Math.max(1, Math.round(letraAlto / 7))
      const n = 1 + Math.floor(azar() * 3)
      for (let k = 0; k < n; k++) {
        if (azar() < 0.6) s.trazos.push([x + Math.floor(azar() * letraAncho), renglon, grosor, letraAlto])
        else s.trazos.push([x, renglon + Math.floor(azar() * letraAlto), letraAncho, grosor])
      }
      x += letraAncho + Math.round(letraAlto * (azar() < 0.15 ? 0.9 : 0.25))
    }
  }
  return s
}

/** Todos los casos del banco, en orden estable. Los cuadros se generan al pedirlos. */
export function casosBanco(): CasoBanco[] {
  const casos: CasoBanco[] = []
  let semilla = 23_000
  for (const condicion of CONDICIONES) {
    for (const codigo of CODIGOS_BANCO) {
      for (const [ancho, alto] of TAMANOS_BANCO) {
        for (let v = 0; v < VARIANTES_POR_CASO; v++) {
          const s = semilla++
          casos.push({
            condicion: condicion.nombre,
            codigo,
            ancho,
            alto,
            semilla: s,
            generar: () => generarConCodigo(codigo, ancho, alto, condicion.degradacion, s),
            generarCuadro: (n) =>
              generarConCodigo(codigo, ancho, alto, condicion.degradacion, s, n === 0 ? undefined : semillaCuadro(s, n)),
          })
        }
      }
    }
  }
  for (const tipo of SIN_CODIGO) {
    for (const [ancho, alto] of TAMANOS_BANCO) {
      for (let v = 0; v < VARIANTES_SIN_CODIGO; v++) {
        const s = semilla++
        casos.push({
          condicion: `sin_codigo_${tipo}`,
          codigo: null,
          ancho,
          alto,
          semilla: s,
          generar: () => generarSinCodigo(tipo, ancho, alto, s),
          generarCuadro: (n) => generarSinCodigo(tipo, ancho, alto, s, n === 0 ? undefined : semillaCuadro(s, n)),
        })
      }
    }
  }
  return casos
}
