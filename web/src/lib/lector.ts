// Lector de códigos de barras con la cámara (spec 004, T8; R9; spec 023). El motor (con
// ZXing), el bucle y la cámara se cargan solo al abrir el escáner (import dinámico): no
// pesan en el resto de la web. Formatos 1D de stickers de inventario (P9: aún no se
// compran; Code 128 es el recomendado).

import type { EstadoAyuda } from './lectorAyuda'

export type { EstadoAyuda } from './lectorAyuda'

export interface Lector {
  detener(): void
  /**
   * Solo si la pista de la cámara expone `torch` (experimental, no está en todos los navegadores).
   * Nunca se enciende sola (req. 11): solo cuando la persona la pide.
   */
  linterna?: (encendida: boolean) => Promise<void>
  /**
   * Intenta enfocar en el punto tocado del visor (`x`, `y` de 0 a 1 sobre el `<video>`; req.
   * 14). Opcional y silencioso: sin soporte de la cámara no hace nada ni lanza.
   */
  enfocar?: (x: number, y: number) => void
}

export interface OpcionesLector {
  /**
   * Aviso vigente del lector (spec 023, T5): `poca_luz`, `reflejo`, una pista o `null` (sin
   * aviso). Se llama solo cuando cambia.
   */
  ayuda?: (estado: EstadoAyuda | null) => void
}

/**
 * Abre la cámara y empieza a leer. `señal` se corta cuando la pantalla ya no quiere la
 * cámara (se cerró, o React desmontó en desarrollo): el arranque pendiente se descarta
 * sin tocar el `<video>`, que para entonces puede estar mostrando otro arranque.
 */
export type CrearLector = (
  video: HTMLVideoElement,
  alLeer: (texto: string) => void,
  señal: AbortSignal,
  opciones?: OpcionesLector,
) => Promise<Lector>

export type FalloCamara = 'denegada' | 'sin_camara' | 'inseguro' | 'error'

/** Traduce el error de `getUserMedia` a lo que la pantalla explica. */
export function clasificarFallo(error: unknown): FalloCamara {
  const nombre = error instanceof Error ? error.name : ''
  if (nombre === 'NotAllowedError' || nombre === 'SecurityError') return 'denegada'
  if (nombre === 'NotFoundError' || nombre === 'OverconstrainedError' || nombre === 'NotReadableError') return 'sin_camara'
  return 'error'
}

function cancelado(): Error {
  const error = new Error('Se dejó de usar la cámara')
  error.name = 'AbortError'
  return error
}

function apagar(flujo: MediaStream) {
  flujo.getTracks().forEach((pista) => pista.stop())
}

/**
 * El lector de la cámara. Conserva el nombre de la 004 para no tocar a quien lo importa,
 * aunque desde la spec 023 (T4) ZXing es solo el motor de respaldo: el motor
 * (`lectorMotor.ts`) usa `BarcodeDetector` si el navegador lo tiene y el bucle
 * (`lectorBucle.ts`) decide qué cuadro y qué región se leen.
 */
export const crearLectorZxing: CrearLector = async (video, alLeer, señal, opciones = {}) => {
  if (!navigator.mediaDevices?.getUserMedia) {
    const error = new Error('La cámara necesita HTTPS')
    error.name = 'Inseguro'
    throw error
  }
  // La cámara se pide aquí para poder soltarla si, mientras la persona respondía al permiso,
  // la pantalla dejó de necesitarla. Motor, bucle y cámara van por import dinámico (plan 023
  // §1: nada del lector en el bundle principal) y se cargan en paralelo.
  const dispositivos = navigator.mediaDevices
  const [motor, { enfocador, iniciarBucle }, [flujo, { aplicarMejoras, linterna, reductorExposicion }]] = await Promise.all([
    import('./lectorMotor').then((modulo) => modulo.crearMotor()),
    import('./lectorBucle'),
    import('./camara').then(async (modulo) => [await modulo.abrirCamara(dispositivos), modulo] as const),
  ])
  if (señal.aborted) {
    apagar(flujo)
    throw cancelado()
  }
  // Sin esperar: la lectura arranca ya y las mejoras llegan cuando la cámara las acepte
  // (`aplicarMejoras` nunca rechaza; si la pista se apaga antes, sus rechazos se ignoran).
  flujo.getVideoTracks().forEach((pista) => void aplicarMejoras(pista))
  video.srcObject = flujo
  void Promise.resolve()
    .then(() => video.play())
    .catch(() => {})
  const pista = flujo.getVideoTracks()[0]
  // Reflejo (req. 12): el bucle pide bajar la exposición; la linterna nunca la toca el bucle.
  const cancelarBucle = iniciarBucle({
    video,
    motor,
    alLeer,
    ayuda: opciones.ayuda,
    alReflejo: pista ? reductorExposicion(pista) : undefined,
  })
  // Solo se suelta el <video> si sigue mostrando esta cámara: si ya lo tomó otro arranque, se
  // le deja su imagen.
  const detener = () => {
    cancelarBucle()
    apagar(flujo)
    if (video.srcObject === flujo) video.srcObject = null
  }
  return { detener, linterna: pista ? linterna(pista) : undefined, enfocar: pista ? enfocador(pista, video) : () => {} }
}
