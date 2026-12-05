// Captura de la cámara para el lector (spec 023, req. 1–3). Se pide lo mejor que el
// teléfono pueda dar sin exigirlo (`ideal`, nunca `exact`) y se ajusta la pista solo en lo
// que dice soportar. Nada de esto es imprescindible: si el navegador no lo permite, se lee
// con lo que haya, sin error ni aviso.

/**
 * Zoom con que arranca la cámara si lo soporta. Moderado: permite leer el sticker sin
 * acercar el teléfono por debajo de su distancia mínima de enfoque (la imagen se desenfoca)
 * y deja un campo de visión amplio para encuadrar. Valor inicial; se calibra en la prueba
 * humana (A9).
 */
export const ZOOM_INICIAL = 1.5

/** Lo que `getCapabilities()` devuelve de las capacidades avanzadas (no están en `lib.dom`). */
interface CapacidadesCamara {
  focusMode?: unknown
  exposureMode?: unknown
  whiteBalanceMode?: unknown
  zoom?: unknown
  torch?: unknown
}

type OpcionAvanzada =
  | { focusMode: 'continuous' }
  | { exposureMode: 'continuous' }
  | { whiteBalanceMode: 'continuous' }
  | { zoom: number }
  | { torch: boolean }

interface PistaAjustable {
  getCapabilities?: () => CapacidadesCamara
  applyConstraints?: (restricciones: { advanced: OpcionAvanzada[] }) => Promise<void>
}

const VIDEO: MediaTrackConstraints = {
  facingMode: { ideal: 'environment' },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
  frameRate: { ideal: 30 },
}

/** Pide la cámara trasera. Los errores de `getUserMedia` se dejan pasar tal cual. */
export function abrirCamara(
  dispositivos: Pick<MediaDevices, 'getUserMedia'> = navigator.mediaDevices,
): Promise<MediaStream> {
  return dispositivos.getUserMedia({ video: VIDEO, audio: false })
}

function admiteContinuo(modos: unknown): boolean {
  return Array.isArray(modos) && modos.includes('continuous')
}

function zoomInicial(rango: unknown): number | null {
  if (typeof rango !== 'object' || rango === null) return null
  const { min, max } = rango as { min?: unknown; max?: unknown }
  if (typeof min !== 'number' || typeof max !== 'number' || max < min) return null
  return Math.min(Math.max(ZOOM_INICIAL, min), max)
}

function opcionesSoportadas(capacidades: CapacidadesCamara): OpcionAvanzada[] {
  const opciones: OpcionAvanzada[] = []
  if (admiteContinuo(capacidades.focusMode)) opciones.push({ focusMode: 'continuous' })
  if (admiteContinuo(capacidades.exposureMode)) opciones.push({ exposureMode: 'continuous' })
  if (admiteContinuo(capacidades.whiteBalanceMode)) opciones.push({ whiteBalanceMode: 'continuous' })
  const zoom = zoomInicial(capacidades.zoom)
  if (zoom !== null) opciones.push({ zoom })
  return opciones
}

/**
 * Aplica a la pista lo que soporte de enfoque, exposición y balance continuos y el zoom
 * inicial. Cada opción va por separado para que el rechazo de una no impida las demás.
 * Nunca rechaza.
 */
export async function aplicarMejoras(pista: MediaStreamTrack): Promise<void> {
  const ajustable = pista as unknown as PistaAjustable
  if (typeof ajustable.getCapabilities !== 'function' || typeof ajustable.applyConstraints !== 'function') return
  let capacidades: CapacidadesCamara
  try {
    capacidades = ajustable.getCapabilities() ?? {}
  } catch {
    return
  }
  for (const opcion of opcionesSoportadas(capacidades)) {
    try {
      await ajustable.applyConstraints({ advanced: [opcion] })
    } catch {
      // La cámara no aceptó esta opción: se sigue con la configuración que ya tenía.
    }
  }
}

/**
 * Linterna de la pista (spec 023, T4: sustituye a `switchTorch` de ZXing, que ya no se usa).
 * Solo si `getCapabilities().torch` lo dice; si no, `undefined` y la pantalla no la ofrece.
 * Encenderla o apagarla puede rechazar: lo maneja quien la llama (`Escaner`).
 */
export function linterna(pista: MediaStreamTrack): ((encendida: boolean) => Promise<void>) | undefined {
  const ajustable = pista as unknown as PistaAjustable
  if (typeof ajustable.getCapabilities !== 'function' || typeof ajustable.applyConstraints !== 'function') return undefined
  try {
    if (!ajustable.getCapabilities!()?.torch) return undefined
  } catch {
    return undefined
  }
  return (encendida) => ajustable.applyConstraints!({ advanced: [{ torch: encendida }] })
}
