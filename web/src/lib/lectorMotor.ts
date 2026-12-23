// Motor del lector de códigos (spec 023, T4; req. 4, 7 y 8). Decide QUÉ se lee de un cuadro
// ya recortado y CUÁNDO una lectura es lo bastante segura para entregarla; el bucle de
// cámara (lectorBucle.ts) decide qué cuadro y qué región se le pasan. Sin DOM ni cámara:
// el `BarcodeDetector` y el reloj se inyectan, y el banco de pruebas usa estas mismas
// piezas (secuencia de ZXing y doble lectura), no copias.

import {
  BarcodeFormat,
  BinaryBitmap,
  ChecksumException,
  DecodeHintType,
  FormatException,
  HybridBinarizer,
  MultiFormatOneDReader,
  NotFoundException,
  RGBLuminanceSource,
} from '@zxing/library'

import { aGrises, estirarContraste, girar90, invertir, type Imagen } from './lectorImagen'

// --- Formatos ---------------------------------------------------------------------------

/** Los seis formatos de los stickers (P9 abierta; no se añaden ni se quitan aquí). */
export const FORMATOS = ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'itf'] as const
export type FormatoLectura = (typeof FORMATOS)[number]

export interface Lectura {
  texto: string
  formato: FormatoLectura
}

const FORMATO_ZXING: Record<FormatoLectura, BarcodeFormat> = {
  code_128: BarcodeFormat.CODE_128,
  code_39: BarcodeFormat.CODE_39,
  ean_13: BarcodeFormat.EAN_13,
  ean_8: BarcodeFormat.EAN_8,
  upc_a: BarcodeFormat.UPC_A,
  itf: BarcodeFormat.ITF,
}

/** Formatos sin dígito verificador obligatorio: con el motor nativo también piden dos lecturas. */
const SIN_VERIFICADOR: ReadonlySet<FormatoLectura> = new Set(['code_39', 'itf'])

// --- ZXing: un intento ------------------------------------------------------------------

export type DecodificadorZxing = (luminancia: Uint8ClampedArray, ancho: number, alto: number) => Lectura | null

/**
 * Un intento de ZXing sobre luminancia: los mismos formatos y `TRY_HARDER` que el lector de
 * la 004, `RGBLuminanceSource` y `HybridBinarizer`.
 *
 * Se usa `MultiFormatOneDReader` (y no `MultiFormatReader`): con solo formatos 1D y
 * `TRY_HARDER`, `MultiFormatReader.setHints` arma exactamente un lector, ese, y
 * `decodeWithState` solo lo llama. La diferencia es que `MultiFormatReader` de ZXing 0.23.0
 * escribe `console.warn('MultiFormatReader: non-ReaderException…')` por cada cuadro sin
 * lectura (el `NotFoundException` de los lectores 1D no es `ReaderException`), y la consola
 * del escáner debe quedar limpia (A8). Aquí se captan los tres «no hay lectura» de ZXing y
 * se relanza lo inesperado.
 */
export function crearDecodificadorZxing(): DecodificadorZxing {
  const pistas = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, FORMATOS.map((f) => FORMATO_ZXING[f])],
    [DecodeHintType.TRY_HARDER, true],
  ])
  const lector = new MultiFormatOneDReader(pistas)
  const nombres = new Map<BarcodeFormat, FormatoLectura>(FORMATOS.map((f) => [FORMATO_ZXING[f], f]))
  return (luminancia, ancho, alto) => {
    if (ancho === 0 || alto === 0) return null
    try {
      const r = lector.decode(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminancia, ancho, alto))), pistas)
      const formato = nombres.get(r.getBarcodeFormat())
      return formato ? { texto: r.getText(), formato } : null
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException) {
        return null
      }
      throw error
    } finally {
      lector.reset()
    }
  }
}

// --- ZXing: secuencia por cuadro (req. 7) -----------------------------------------------

export interface Intento {
  /** `estirarContraste` antes de decodificar. */
  contraste: boolean
  /** `invertir` (códigos claros sobre fondo oscuro). */
  invertido: boolean
}

/**
 * Req. 7: sobre el cuadro en grises con el contraste estirado, normal y luego invertido
 * (2 intentos), sin alternar binarizadores (en 1D dan las mismas filas; T3, hallazgo 1).
 * Normal va primero porque lee la mayoría de los cuadros: el caso común cuesta un intento.
 */
export const SECUENCIA_ZXING: readonly Intento[] = [
  { contraste: true, invertido: false },
  { contraste: true, invertido: true },
]

export const claveIntento = (i: Intento) => `${i.contraste ? 'contraste' : 'crudo'}/${i.invertido ? 'invertido' : 'normal'}`

/** Prepara las variantes de un cuadro una sola vez (el contraste se estira una vez). */
export function preparador(imagen: Imagen): (intento: Intento) => Uint8ClampedArray {
  const cache = new Map<string, Uint8ClampedArray>()
  return (intento) => {
    const clave = claveIntento(intento)
    let datos = cache.get(clave)
    if (!datos) {
      datos = intento.contraste ? estirarContraste(imagen.datos) : imagen.datos
      if (intento.invertido) datos = invertir(datos)
      cache.set(clave, datos)
    }
    return datos
  }
}

/** Prueba los intentos en orden y se queda con la primera lectura; dice cuántos gastó. */
export function leerConSecuencia(
  decodificar: DecodificadorZxing,
  imagen: Imagen,
  secuencia: readonly Intento[] = SECUENCIA_ZXING,
): { lectura: Lectura | null; intentos: number } {
  const preparar = preparador(imagen)
  for (let i = 0; i < secuencia.length; i++) {
    const lectura = decodificar(preparar(secuencia[i]), imagen.ancho, imagen.alto)
    if (lectura) return { lectura, intentos: i + 1 }
  }
  return { lectura: null, intentos: secuencia.length }
}

// --- Doble lectura (req. 8) -------------------------------------------------------------

/** Ventana en que la segunda lectura idéntica confirma a la primera. */
export const VENTANA_DOBLE_MS = 1500

/**
 * EAN-8 exige tres lecturas idénticas seguidas en cuadros distintos, con los dos motores
 * (decisión del humano, 2026-12-04): es el formato de los falsos positivos medidos en el
 * banco (un Code 128 inclinado leído como EAN-8 «51729011» de forma estable en la escena).
 */
export const LECTURAS_EAN8 = 3

/**
 * Ventana de las tres lecturas de EAN-8, de la primera a la tercera: 2 s. A 30 fps el bucle
 * hace varios intentos por segundo (cada uno con un cuadro nuevo), así que un sticker quieto
 * a la vista da las tres lecturas en mucho menos; 2 s deja holgura para un teléfono lento sin
 * juntar lecturas de momentos distintos (la doble lectura usa 1,5 s para dos).
 */
export const VENTANA_EAN8_MS = 2000

export type TipoMotor = 'nativo' | 'zxing'

/**
 * Cuántas lecturas idénticas seguidas pide una lectura antes de entregarse (req. 8): EAN-8,
 * tres con cualquier motor; con ZXing, dos en todo otro formato; con el nativo, dos en los
 * formatos sin verificador (Code 39, ITF) y una en los demás.
 */
export function lecturasExigidas(tipo: TipoMotor, formato: FormatoLectura): number {
  if (formato === 'ean_8') return LECTURAS_EAN8
  return tipo === 'zxing' || SIN_VERIFICADOR.has(formato) ? 2 : 1
}

export interface Confirmacion {
  /**
   * Propone el resultado del intento sobre el cuadro `cuadro` (identificador del cuadro de
   * video) en el instante `ahora` (ms); `exigidas` = `lecturasExigidas` de la lectura.
   * Devuelve la lectura si se entrega, o `null`.
   */
  proponer(lectura: Lectura | null, cuadro: number, ahora: number, exigidas: number): Lectura | null
  reiniciar(): void
}

/**
 * Regla de entrega (req. 8, A5). Una lectura que pide `exigidas` lecturas se entrega solo si,
 * con ella, hay `exigidas` lecturas idénticas (texto y formato) seguidas, cada una de OTRO
 * cuadro y todas dentro de la ventana (`ventanaMs` para dos; `ventanaTresMs` para tres, de la
 * primera a la última). Seguidas = lecturas no vacías consecutivas: un intento sin lectura
 * entre medias no corta la cadena; una lectura distinta la reemplaza; las que quedan fuera de
 * la ventana dejan de contar. Un cuadro nunca entrega dos veces, ni confirma una lectura de sí
 * mismo. Tras entregar, la cadena sigue: si el sticker sigue a la vista, se vuelve a entregar
 * (`Escaner` ya ignora la repetición durante 1 s, como antes de esta spec).
 */
export function crearConfirmacion(ventanaMs = VENTANA_DOBLE_MS, ventanaTresMs = VENTANA_EAN8_MS): Confirmacion {
  let cadena: { lectura: Lectura; cuadro: number; momentos: number[] } | null = null
  let cuadroEntregado: number | null = null
  return {
    proponer(lectura, cuadro, ahora, exigidas) {
      if (!lectura || cuadro === cuadroEntregado) return null
      if (cadena?.cuadro === cuadro) return null
      const ventana = exigidas >= 3 ? ventanaTresMs : ventanaMs
      const sigue = cadena !== null && cadena.lectura.texto === lectura.texto && cadena.lectura.formato === lectura.formato
      const momentos = (sigue ? [...cadena!.momentos, ahora] : [ahora]).filter((t) => ahora - t <= ventana).slice(-LECTURAS_EAN8)
      cadena = { lectura, cuadro, momentos }
      if (momentos.length < exigidas) return null
      cuadroEntregado = cuadro
      return lectura
    },
    reiniciar() {
      cadena = null
      cuadroEntregado = null
    },
  }
}

// --- Motor (req. 4) ---------------------------------------------------------------------

/** Lo que el motor usa de `BarcodeDetector` (no está en `lib.dom`). */
export interface DetectorNativo {
  detect(imagen: ImageData): Promise<{ rawValue: string; format: string }[]>
}

export interface ConstructorDetector {
  new (opciones: { formats: string[] }): DetectorNativo
  getSupportedFormats(): Promise<string[]>
}

/** Fallos seguidos del motor nativo tras los que se pasa a ZXing. */
export const FALLOS_PARA_ZXING = 3

export interface OpcionesAnalisis {
  /** Cuadro completo de lado (stickers en vertical): ZXing lo gira 90° antes de leer. */
  girar: boolean
  /** Identificador del cuadro de video (no se entrega dos veces por el mismo). */
  cuadro: number
  /** Instante del análisis en ms (reloj inyectable). */
  ahora: number
}

export interface Motor {
  /** El motor en uso; pasa de `nativo` a `zxing` tras `FALLOS_PARA_ZXING` fallos seguidos. */
  readonly tipo: TipoMotor
  /** Analiza el cuadro (RGBA, ya recortado a la región) y devuelve el texto si se entrega. */
  analizar(imagen: ImageData, opciones: OpcionesAnalisis): Promise<string | null>
}

export interface OpcionesMotor {
  /** `BarcodeDetector` del navegador; por defecto el global. `null`: sin motor nativo. */
  detector?: ConstructorDetector | null
  ventanaMs?: number
}

async function crearNativo(Detector: ConstructorDetector | null | undefined): Promise<DetectorNativo | null> {
  if (typeof Detector !== 'function' || typeof Detector.getSupportedFormats !== 'function') return null
  try {
    const soportados = await Detector.getSupportedFormats()
    if (!Array.isArray(soportados) || !soportados.includes('code_128')) return null
    return new Detector({ formats: FORMATOS.filter((f) => soportados.includes(f)) })
  } catch {
    return null
  }
}

function lecturaNativa(resultados: { rawValue: string; format: string }[]): Lectura | null {
  for (const r of resultados) {
    if ((FORMATOS as readonly string[]).includes(r.format) && typeof r.rawValue === 'string' && r.rawValue) {
      return { texto: r.rawValue, formato: r.format as FormatoLectura }
    }
  }
  return null
}

/**
 * Elige el motor por característica, nunca por el nombre del navegador: `BarcodeDetector`
 * si existe y entre sus formatos está Code 128 (limitado a los de `FORMATOS` que soporte);
 * si no, ZXing. El nativo pasa a ZXing tras `FALLOS_PARA_ZXING` fallos seguidos (un
 * `detect` que rechaza o lanza; «no hay código» no es un fallo).
 */
export async function crearMotor(opciones: OpcionesMotor = {}): Promise<Motor> {
  const Detector =
    'detector' in opciones
      ? opciones.detector
      : (globalThis as { BarcodeDetector?: ConstructorDetector }).BarcodeDetector
  let nativo = await crearNativo(Detector)
  let fallos = 0
  let zxing: DecodificadorZxing | null = null
  const confirmacion = crearConfirmacion(opciones.ventanaMs)

  const leerNativo = async (detector: DetectorNativo, imagen: ImageData): Promise<Lectura | null> => {
    try {
      const lectura = lecturaNativa(await detector.detect(imagen))
      fallos = 0
      return lectura
    } catch {
      fallos++
      if (fallos >= FALLOS_PARA_ZXING) {
        nativo = null
        confirmacion.reiniciar()
      }
      return null
    }
  }

  const leerZxing = (imagen: ImageData, girar: boolean): Lectura | null => {
    zxing ??= crearDecodificadorZxing()
    const grises = aGrises(imagen.data)
    const cuadro = girar ? girar90(grises, imagen.width, imagen.height) : { ancho: imagen.width, alto: imagen.height, datos: grises }
    try {
      return leerConSecuencia(zxing, cuadro).lectura
    } catch {
      // Excepción inesperada de ZXing (las de «no hay código» ya las filtra el decodificador,
      // sin ruido en consola): cuenta como intento fallido, no como «sin código». El cuadro
      // queda sin lectura, la cadena de confirmación se reinicia (nada leído antes del fallo
      // se confirma después) y el decodificador se rehace en el siguiente cuadro.
      zxing = null
      confirmacion.reiniciar()
      return null
    }
  }

  return {
    get tipo() {
      return nativo ? 'nativo' : 'zxing'
    },
    async analizar(imagen, { girar, cuadro, ahora }) {
      // El detector nativo encuentra el código en cualquier orientación: no hace falta girar.
      const tipo: TipoMotor = nativo ? 'nativo' : 'zxing'
      const lectura = nativo ? await leerNativo(nativo, imagen) : leerZxing(imagen, girar)
      const entregada = confirmacion.proponer(lectura, cuadro, ahora, lectura ? lecturasExigidas(tipo, lectura.formato) : 1)
      return entregada?.texto ?? null
    },
  }
}
