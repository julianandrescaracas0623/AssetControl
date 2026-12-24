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
  exposureCompensation?: unknown
  zoom?: unknown
  torch?: unknown
}

type OpcionAvanzada =
  | { focusMode: 'continuous' }
  | { focusMode: 'single-shot'; pointsOfInterest?: { x: number; y: number }[] }
  | { exposureMode: 'continuous' }
  | { whiteBalanceMode: 'continuous' }
  | { exposureCompensation: number }
  | { zoom: number }
  | { torch: boolean }

interface PistaAjustable {
  getCapabilities?: () => CapacidadesCamara
  getSettings?: () => { exposureCompensation?: unknown }
  applyConstraints?: (restricciones: { advanced: OpcionAvanzada[] }) => Promise<void>
}

type Ajustable = PistaAjustable & Required<Pick<PistaAjustable, 'applyConstraints'>>

/** Capacidades de la pista, o `null` si no las expone, no se pueden ajustar o falla al leerlas. */
function capacidadesDe(pista: MediaStreamTrack): { ajustable: Ajustable; capacidades: CapacidadesCamara } | null {
  const ajustable = pista as unknown as PistaAjustable
  if (typeof ajustable.getCapabilities !== 'function' || typeof ajustable.applyConstraints !== 'function') return null
  try {
    return { ajustable: ajustable as Ajustable, capacidades: ajustable.getCapabilities() ?? {} }
  } catch {
    return null
  }
}

/** Aplica una opción; dice si la cámara la aceptó. Un rechazo (o un fallo síncrono) se ignora. */
async function intentar(ajustable: Ajustable, opcion: OpcionAvanzada): Promise<boolean> {
  try {
    await ajustable.applyConstraints({ advanced: [opcion] })
    return true
  } catch {
    return false
  }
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

/** Tiempo que se deja a la cámara para enfocar en el punto antes de volver a enfoque continuo. */
export const ESPERA_ENFOQUE_MS = 1500

const acotar01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0.5))

/**
 * Tocar el visor (req. 14): si la cámara admite `single-shot`, enfoca una vez en el punto
 * (`x`, `y` de 0 a 1 sobre el cuadro de video, como `pointsOfInterest`) y, pasado
 * `ESPERA_ENFOQUE_MS`, vuelve a enfoque continuo si lo admite. Si rechaza el punto, prueba
 * `single-shot` solo. Opcional y silencioso: sin soporte no hace nada; nunca rechaza.
 */
export async function enfocar(pista: MediaStreamTrack, x: number, y: number): Promise<void> {
  const camara = capacidadesDe(pista)
  if (!camara) return
  const modos = camara.capacidades.focusMode
  if (!Array.isArray(modos) || !modos.includes('single-shot')) return
  const punto = { x: acotar01(x), y: acotar01(y) }
  if (!(await intentar(camara.ajustable, { focusMode: 'single-shot', pointsOfInterest: [punto] }))) {
    await intentar(camara.ajustable, { focusMode: 'single-shot' })
  }
  if (!admiteContinuo(modos)) return
  await new Promise((resuelve) => setTimeout(resuelve, ESPERA_ENFOQUE_MS))
  await intentar(camara.ajustable, { focusMode: 'continuous' })
}

/** Pasos que, como mucho, se baja la exposición ante reflejo (tope; plan §1). Valor inicial. */
export const PASOS_EXPOSICION_MAXIMOS = 4

/** Paso de exposición si la cámara no dice uno válido (EV). */
const PASO_EXPOSICION_POR_DEFECTO = 0.5

/** Bajar un paso la exposición; `restaurar()` la devuelve al valor con que empezó. */
export type ReductorExposicion = (() => Promise<void>) & { restaurar: () => Promise<void> }

/**
 * Reflejo (req. 12): devuelve la función que baja la compensación de exposición un paso (el
 * `step` de la cámara) desde el valor actual, como mucho `PASOS_EXPOSICION_MAXIMOS` veces y
 * nunca por debajo del mínimo. `undefined` si la cámara no expone `exposureCompensation`.
 * La bajada es reversible (spec 023, T9): `restaurar()` vuelve al valor original y deja el
 * tope a cero para un reflejo nuevo; sin bajada previa no hace nada (dos llamadas seguidas
 * son inocuas). Ninguna de las dos rechaza.
 */
export function reductorExposicion(pista: MediaStreamTrack): ReductorExposicion | undefined {
  const camara = capacidadesDe(pista)
  if (!camara) return undefined
  const rango = camara.capacidades.exposureCompensation
  if (typeof rango !== 'object' || rango === null) return undefined
  const { min, max, step } = rango as { min?: unknown; max?: unknown; step?: unknown }
  if (typeof min !== 'number' || typeof max !== 'number' || max < min) return undefined
  const paso = typeof step === 'number' && step > 0 ? step : PASO_EXPOSICION_POR_DEFECTO
  let actual = 0
  try {
    const ajuste = camara.ajustable.getSettings?.().exposureCompensation
    if (typeof ajuste === 'number' && Number.isFinite(ajuste)) actual = ajuste
  } catch {
    // Sin ajustes legibles se parte de 0.
  }
  actual = Math.min(Math.max(actual, min), max)
  const original = actual
  let pasos = 0
  const bajar = async () => {
    const siguiente = Math.max(min, actual - paso)
    if (pasos >= PASOS_EXPOSICION_MAXIMOS || siguiente >= actual) return
    pasos++
    actual = siguiente
    await intentar(camara.ajustable, { exposureCompensation: siguiente })
  }
  const restaurar = async () => {
    if (pasos === 0) return
    pasos = 0
    actual = original
    await intentar(camara.ajustable, { exposureCompensation: original })
  }
  return Object.assign(bajar, { restaurar })
}
