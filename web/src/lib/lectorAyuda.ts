// Ayuda del lector (spec 023, T5; req. 11–13, A6). Máquina de estados pura: recibe por cada
// cuadro analizado la luz de la región de lectura (`medirLuz`), si hubo lectura y el instante
// (reloj inyectable), y dice qué aviso mostrar. Sin DOM, cámara ni temporizadores propios: el
// bucle (lectorBucle.ts) la alimenta y la pantalla (`Escaner`) decide cómo mostrarla.

/** Poca luz: luminancia media de la región (0–255) por debajo de este valor. Valor inicial. */
export const UMBRAL_POCA_LUZ = 55

/** Reflejo: fracción (0–1) de píxeles saturados (≥ 250) por encima de este valor. Valor inicial. */
export const UMBRAL_REFLEJO = 0.06

/**
 * Histéresis para no parpadear: «Poca luz» se quita cuando la media vuelve a
 * `UMBRAL_POCA_LUZ + HISTERESIS_LUZ` o más, y «Reflejo» cuando los saturados bajan a
 * `UMBRAL_REFLEJO − HISTERESIS_REFLEJO` o menos; en los dos casos durante `DURACION_SALIDA_MS`.
 */
export const HISTERESIS_LUZ = 10
export const HISTERESIS_REFLEJO = 0.02

/** Tiempo seguido que debe durar la condición para avisar (req. 11 y 12: 1 s). */
export const DURACION_CAUSA_MS = 1000

/** Tiempo seguido fuera de la condición (con la histéresis) para quitar el aviso. */
export const DURACION_SALIDA_MS = 1000

/** Sin ninguna lectura durante este tiempo aparece la pista (req. 13: 4 s). */
export const ESPERA_PISTA_MS = 4000

/** Cada cuánto cambia la pista (req. 13: 4 s). */
export const ROTACION_PISTA_MS = 4000

/** Pistas en el orden en que rotan (req. 13). */
export const PISTAS = ['pista_acercar', 'pista_alejar', 'pista_inclinar', 'pista_quieto'] as const
export type Pista = (typeof PISTAS)[number]

export type EstadoAyuda = 'poca_luz' | 'reflejo' | Pista

/** Textos de la spec (req. 11–13). La pantalla puede usarlos o poner los suyos (T6). */
export const TEXTO_AYUDA: Record<EstadoAyuda, string> = {
  poca_luz: 'Poca luz',
  reflejo: 'Reflejo: inclina el sticker',
  pista_acercar: 'Acerca el sticker',
  pista_alejar: 'Aleja un poco el sticker',
  pista_inclinar: 'Inclínalo para evitar el reflejo',
  pista_quieto: 'Mantén el teléfono quieto',
}

export interface EntradaAyuda {
  /** Luminancia media de la región (0–255); `null` si este cuadro no se midió. */
  luz: number | null
  /** Fracción de píxeles saturados de la región (0–1); `null` si este cuadro no se midió. */
  saturacion: number | null
  /** El lector entregó una lectura en este cuadro. */
  hayLectura: boolean
  /** Instante en ms (reloj inyectable). */
  ahora: number
}

export interface Ayuda {
  /** Avanza la máquina con un cuadro y devuelve el aviso vigente (o `null`). */
  actualizar(entrada: EntradaAyuda): EstadoAyuda | null
  /** Vuelve al estado inicial; la espera de la pista cuenta desde `ahora`. */
  reiniciar(ahora: number): void
}

/** Una causa (poca luz o reflejo) con entrada y salida sostenidas en el tiempo. */
interface Causa {
  activa: boolean
  /** Desde cuándo se cumple seguido la condición contraria al estado actual. */
  desde: number | null
}

function avanzar(causa: Causa, entra: boolean, sale: boolean, ahora: number) {
  const cambia = causa.activa ? sale : entra
  if (!cambia) {
    causa.desde = null
    return
  }
  causa.desde ??= ahora
  if (ahora - causa.desde >= (causa.activa ? DURACION_SALIDA_MS : DURACION_CAUSA_MS)) {
    causa.activa = !causa.activa
    causa.desde = null
  }
}

/**
 * Prioridad: reflejo, poca luz, pista. El reflejo va antes que la poca luz porque con los dos a
 * la vez (escena oscura con un brillo fuerte) la linterna empeoraría el reflejo; los dos van
 * antes que la pista (req. 13: la causa más específica manda). La pista desaparece al leer y
 * su espera vuelve a contar desde esa lectura; las causas solo dependen de la luz medida.
 */
export function crearAyuda(): Ayuda {
  const pocaLuz: Causa = { activa: false, desde: null }
  const reflejo: Causa = { activa: false, desde: null }
  let ultimaLectura: number | null = null

  return {
    actualizar({ luz, saturacion, hayLectura, ahora }) {
      if (luz !== null) avanzar(pocaLuz, luz < UMBRAL_POCA_LUZ, luz >= UMBRAL_POCA_LUZ + HISTERESIS_LUZ, ahora)
      if (saturacion !== null) {
        avanzar(reflejo, saturacion > UMBRAL_REFLEJO, saturacion <= UMBRAL_REFLEJO - HISTERESIS_REFLEJO, ahora)
      }
      if (hayLectura || ultimaLectura === null) ultimaLectura = ahora

      if (reflejo.activa) return 'reflejo'
      if (pocaLuz.activa) return 'poca_luz'
      const sinLeer = ahora - ultimaLectura
      if (sinLeer < ESPERA_PISTA_MS) return null
      return PISTAS[Math.floor((sinLeer - ESPERA_PISTA_MS) / ROTACION_PISTA_MS) % PISTAS.length]
    },
    reiniciar(ahora) {
      pocaLuz.activa = false
      pocaLuz.desde = null
      reflejo.activa = false
      reflejo.desde = null
      ultimaLectura = ahora
    },
  }
}

/** Cada cuánto se baja un paso la exposición mientras dura el reflejo (plan §1: un paso por segundo). */
export const INTERVALO_EXPOSICION_MS = 1000

/**
 * Ritmo de la bajada de exposición ante reflejo: dice `true` al entrar en reflejo y luego una
 * vez por cada `INTERVALO_EXPOSICION_MS` que siga; fuera del reflejo se reinicia. El tope de
 * pasos lo pone la cámara (`reductorExposicion`).
 */
export function crearRitmoExposicion(): (estado: EstadoAyuda | null, ahora: number) => boolean {
  let ultimoPaso: number | null = null
  return (estado, ahora) => {
    if (estado !== 'reflejo') {
      ultimoPaso = null
      return false
    }
    if (ultimoPaso !== null && ahora - ultimoPaso < INTERVALO_EXPOSICION_MS) return false
    ultimoPaso = ahora
    return true
  }
}
