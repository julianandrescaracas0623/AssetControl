// Preprocesado del cuadro para el lector de códigos (spec 023, T3; req. 7 y 11–12). Funciones
// puras sobre arreglos de luminancia (un byte por píxel, fila a fila): sin DOM, canvas ni
// React, para probarlas con arreglos pequeños y medirlas en el banco. Ninguna modifica su
// entrada; todas devuelven arreglos nuevos.

export interface Imagen {
  ancho: number
  alto: number
  datos: Uint8ClampedArray
}

export interface Region {
  x: number
  y: number
  ancho: number
  alto: number
}

/** Un píxel cuenta como saturado (reflejo) desde este valor de luminancia. */
export const UMBRAL_SATURADO = 250

function comprobarTamano(datos: Uint8ClampedArray, ancho: number, alto: number) {
  if (datos.length !== ancho * alto) {
    throw new RangeError(`La imagen mide ${ancho}×${alto} pero trae ${datos.length} píxeles`)
  }
}

/**
 * RGBA (como `ImageData.data`) → luminancia. Mismos pesos enteros que las fuentes de
 * luminancia de ZXing: (306·R + 601·G + 117·B + 512) >> 10. El alfa se ignora.
 */
export function aGrises(rgba: Uint8ClampedArray): Uint8ClampedArray {
  if (rgba.length % 4 !== 0) throw new RangeError('RGBA debe tener 4 valores por píxel')
  const grises = new Uint8ClampedArray(rgba.length / 4)
  for (let i = 0, j = 0; i < grises.length; i++, j += 4) {
    grises[i] = (306 * rgba[j] + 601 * rgba[j + 1] + 117 * rgba[j + 2] + 512) >> 10
  }
  return grises
}

/**
 * Copia la región pedida. Las coordenadas se redondean (`round(x)` … `round(x + ancho)`) y
 * se acotan a la imagen; una región del todo fuera o sin tamaño da una imagen vacía.
 */
export function recortarRegion(datos: Uint8ClampedArray, ancho: number, alto: number, region: Region): Imagen {
  comprobarTamano(datos, ancho, alto)
  const x0 = Math.max(0, Math.round(region.x))
  const x1 = Math.min(ancho, Math.round(region.x + region.ancho))
  const y0 = Math.max(0, Math.round(region.y))
  const y1 = Math.min(alto, Math.round(region.y + region.alto))
  if (x1 <= x0 || y1 <= y0) return { ancho: 0, alto: 0, datos: new Uint8ClampedArray(0) }
  const w = x1 - x0
  const salida = new Uint8ClampedArray(w * (y1 - y0))
  for (let y = y0; y < y1; y++) {
    salida.set(datos.subarray(y * ancho + x0, y * ancho + x1), (y - y0) * w)
  }
  return { ancho: w, alto: y1 - y0, datos: salida }
}

/** Gira 90° en sentido horario: el ancho pasa a ser el alto (stickers en vertical). */
export function girar90(datos: Uint8ClampedArray, ancho: number, alto: number): Imagen {
  comprobarTamano(datos, ancho, alto)
  const salida = new Uint8ClampedArray(datos.length)
  // El píxel (x, y) va a la columna alto − 1 − y de la fila x de la imagen girada.
  for (let y = 0; y < alto; y++) {
    const destino = alto - 1 - y
    for (let x = 0; x < ancho; x++) salida[x * alto + destino] = datos[y * ancho + x]
  }
  return { ancho: alto, alto: ancho, datos: salida }
}

export interface OpcionesContraste {
  /** Percentil (0–1) que pasa a negro. Por defecto 0,01. */
  bajo?: number
  /** Percentil (0–1) que pasa a blanco. Por defecto 0,99. */
  alto?: number
}

/**
 * Estiramiento del histograma: el valor del percentil `bajo` pasa a 0 y el del percentil
 * `alto` a 255, lineal entre ellos y recortado fuera. Con percentiles (y no mínimo y
 * máximo) un reflejo pequeño o un punto negro no se comen el rango. Los percentiles son
 * índices del arreglo ordenado: `floor(bajo·(n−1))` y `ceil(alto·(n−1))`. Una imagen
 * plana (sin rango entre los dos) se devuelve igual.
 */
export function estirarContraste(datos: Uint8ClampedArray, opciones: OpcionesContraste = {}): Uint8ClampedArray {
  const bajo = opciones.bajo ?? 0.01
  const alto = opciones.alto ?? 0.99
  if (!(bajo >= 0 && alto <= 1 && bajo <= alto)) throw new RangeError('Percentiles fuera de [0, 1] o invertidos')
  const n = datos.length
  if (n === 0) return new Uint8ClampedArray(0)

  const histograma = new Uint32Array(256)
  for (let i = 0; i < n; i++) histograma[datos[i]]++
  const valorEn = (indice: number) => {
    let acumulado = 0
    for (let v = 0; v < 256; v++) {
      acumulado += histograma[v]
      if (acumulado > indice) return v
    }
    return 255
  }
  const lo = valorEn(Math.floor(bajo * (n - 1)))
  const hi = valorEn(Math.ceil(alto * (n - 1)))
  if (hi <= lo) return Uint8ClampedArray.from(datos)

  // Tabla de 256 entradas: Math.round explícito (la asignación a Uint8ClampedArray
  // redondea a par) y recorte a [0, 255].
  const tabla = new Uint8ClampedArray(256)
  // (v − lo)·255 / (hi − lo) en ese orden: multiplicar primero por 255/(hi − lo) pierde
  // exactitud en los medios (25·5,1 = 127,4999…).
  for (let v = 0; v < 256; v++) tabla[v] = Math.min(255, Math.max(0, Math.round(((v - lo) * 255) / (hi - lo))))
  const salida = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) salida[i] = tabla[datos[i]]
  return salida
}

/** Negativo (255 − v): para códigos claros sobre fondo oscuro. */
export function invertir(datos: Uint8ClampedArray): Uint8ClampedArray {
  const salida = new Uint8ClampedArray(datos.length)
  for (let i = 0; i < datos.length; i++) salida[i] = 255 - datos[i]
  return salida
}

export interface Luz {
  /** Luminancia media (0–255). */
  media: number
  /** Fracción (0–1) de píxeles con luminancia ≥ `UMBRAL_SATURADO`. */
  saturados: number
}

/** Mide la luz de la región (alimenta los avisos de poca luz y reflejo). Vacía: 0 y 0. */
export function medirLuz(datos: Uint8ClampedArray): Luz {
  const n = datos.length
  if (n === 0) return { media: 0, saturados: 0 }
  let suma = 0
  let saturados = 0
  for (let i = 0; i < n; i++) {
    suma += datos[i]
    if (datos[i] >= UMBRAL_SATURADO) saturados++
  }
  return { media: suma / n, saturados: saturados / n }
}
