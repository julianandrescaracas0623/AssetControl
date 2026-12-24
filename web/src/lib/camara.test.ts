import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  abrirCamara,
  aplicarMejoras,
  enfocar,
  ESPERA_ENFOQUE_MS,
  PASOS_EXPOSICION_MAXIMOS,
  reductorExposicion,
  ZOOM_INICIAL,
} from './camara'

// Spec 023, req. 1–3 y A4: la cámara se pide con valores ideales y solo se aplica lo que
// la pista dice soportar; un rechazo no rompe nada ni se le muestra al usuario.

type Restricciones = { advanced: Record<string, unknown>[] }

function pistaFalsa(capacidades?: Record<string, unknown>, rechaza: (r: Restricciones) => boolean = () => false) {
  const applyConstraints = vi.fn(async (r: Restricciones) => {
    if (rechaza(r)) throw Object.assign(new Error('no'), { name: 'OverconstrainedError' })
  })
  const pista: Record<string, unknown> = { stop: vi.fn(), applyConstraints }
  if (capacidades) pista.getCapabilities = () => capacidades
  return { pista: pista as unknown as MediaStreamTrack, applyConstraints }
}

/** Cada llamada aplica una sola opción: devuelve las opciones en el orden en que se pidieron. */
function opcionesAplicadas(applyConstraints: ReturnType<typeof pistaFalsa>['applyConstraints']) {
  return applyConstraints.mock.calls.map(([r]) => {
    expect(r.advanced).toHaveLength(1)
    return r.advanced[0]
  })
}

const TODAS = {
  focusMode: ['manual', 'single-shot', 'continuous'],
  exposureMode: ['manual', 'continuous'],
  whiteBalanceMode: ['manual', 'continuous'],
  zoom: { min: 1, max: 8, step: 0.1 },
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

describe('abrirCamara', () => {
  it('pide la cámara trasera a 1920×1080 y 30 fps como ideales, nunca exact', async () => {
    const flujo = {} as MediaStream
    const getUserMedia = vi.fn(async () => flujo)
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
    await expect(abrirCamara()).resolves.toBe(flujo)
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(getUserMedia).toHaveBeenCalledWith({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    })
    expect(JSON.stringify(getUserMedia.mock.calls)).not.toContain('exact')
  })

  it('acepta los dispositivos inyectados y deja pasar el error de getUserMedia sin traducirlo', async () => {
    const error = Object.assign(new Error('no'), { name: 'NotAllowedError' })
    const getUserMedia = vi.fn(async () => { throw error })
    await expect(abrirCamara({ getUserMedia })).rejects.toBe(error)
  })
})

describe('aplicarMejoras', () => {
  it('aplica enfoque, exposición y balance continuos y el zoom inicial cuando la cámara los soporta', async () => {
    const { pista, applyConstraints } = pistaFalsa(TODAS)
    await aplicarMejoras(pista)
    expect(opcionesAplicadas(applyConstraints)).toEqual([
      { focusMode: 'continuous' },
      { exposureMode: 'continuous' },
      { whiteBalanceMode: 'continuous' },
      { zoom: ZOOM_INICIAL },
    ])
  })

  it('el zoom inicial es moderado', () => {
    expect(ZOOM_INICIAL).toBeGreaterThan(1)
    expect(ZOOM_INICIAL).toBeLessThanOrEqual(2)
  })

  it('solo aplica las capacidades que la pista expone', async () => {
    const { pista, applyConstraints } = pistaFalsa({
      focusMode: ['manual', 'single-shot'],
      exposureMode: ['continuous'],
    })
    await aplicarMejoras(pista)
    expect(opcionesAplicadas(applyConstraints)).toEqual([{ exposureMode: 'continuous' }])
  })

  it('sin ninguna capacidad útil no llama a applyConstraints', async () => {
    const { pista, applyConstraints } = pistaFalsa({ width: { min: 1, max: 1920 } })
    await aplicarMejoras(pista)
    expect(applyConstraints).not.toHaveBeenCalled()
  })

  it('si una opción se rechaza, aplica las demás y no lanza error', async () => {
    const { pista, applyConstraints } = pistaFalsa(TODAS, (r) => 'focusMode' in r.advanced[0] || 'zoom' in r.advanced[0])
    await expect(aplicarMejoras(pista)).resolves.toBeUndefined()
    expect(opcionesAplicadas(applyConstraints)).toEqual([
      { focusMode: 'continuous' },
      { exposureMode: 'continuous' },
      { whiteBalanceMode: 'continuous' },
      { zoom: ZOOM_INICIAL },
    ])
  })

  it('si applyConstraints lanza de forma síncrona, sigue con las demás sin error', async () => {
    const applyConstraints = vi.fn((r: Restricciones) => {
      if ('exposureMode' in r.advanced[0]) throw new TypeError('no soportado')
      return Promise.resolve()
    })
    const pista = { getCapabilities: () => TODAS, applyConstraints } as unknown as MediaStreamTrack
    await expect(aplicarMejoras(pista)).resolves.toBeUndefined()
    expect(applyConstraints).toHaveBeenCalledTimes(4)
  })

  it('sin getCapabilities no hace nada ni lanza error', async () => {
    const { pista, applyConstraints } = pistaFalsa()
    await expect(aplicarMejoras(pista)).resolves.toBeUndefined()
    expect(applyConstraints).not.toHaveBeenCalled()
  })

  it('si getCapabilities lanza, no hace nada ni lanza error', async () => {
    const applyConstraints = vi.fn(async () => {})
    const pista = {
      getCapabilities: () => { throw new Error('no') },
      applyConstraints,
    } as unknown as MediaStreamTrack
    await expect(aplicarMejoras(pista)).resolves.toBeUndefined()
    expect(applyConstraints).not.toHaveBeenCalled()
  })

  it('sin applyConstraints no lanza error', async () => {
    const pista = { getCapabilities: () => TODAS } as unknown as MediaStreamTrack
    await expect(aplicarMejoras(pista)).resolves.toBeUndefined()
  })

  it('acota el zoom al máximo de la cámara', async () => {
    const { pista, applyConstraints } = pistaFalsa({ zoom: { min: 1, max: 1.2 } })
    await aplicarMejoras(pista)
    expect(opcionesAplicadas(applyConstraints)).toEqual([{ zoom: 1.2 }])
  })

  it('nunca pone el zoom por debajo del mínimo de la cámara', async () => {
    const { pista, applyConstraints } = pistaFalsa({ zoom: { min: 2, max: 10 } })
    await aplicarMejoras(pista)
    expect(opcionesAplicadas(applyConstraints)).toEqual([{ zoom: 2 }])
  })

  it('sin rango numérico de zoom no lo toca', async () => {
    const { pista, applyConstraints } = pistaFalsa({ zoom: true })
    await aplicarMejoras(pista)
    expect(applyConstraints).not.toHaveBeenCalled()
  })

  it('nunca enciende la linterna (req. 11: solo la persona la enciende)', async () => {
    const { pista, applyConstraints } = pistaFalsa({ ...TODAS, torch: true })
    await aplicarMejoras(pista)
    expect(JSON.stringify(applyConstraints.mock.calls)).not.toContain('torch')
  })
})

// Spec 023, T5 (req. 12 y 14).
describe('enfocar', () => {
  it('con single-shot enfoca en el punto y luego vuelve a continuo', async () => {
    vi.useFakeTimers()
    try {
      const { pista, applyConstraints } = pistaFalsa(TODAS)
      const enfoque = enfocar(pista, 0.25, 0.75)
      await vi.advanceTimersByTimeAsync(0)
      expect(opcionesAplicadas(applyConstraints)).toEqual([{ focusMode: 'single-shot', pointsOfInterest: [{ x: 0.25, y: 0.75 }] }])
      await vi.advanceTimersByTimeAsync(ESPERA_ENFOQUE_MS)
      await expect(enfoque).resolves.toBeUndefined()
      expect(opcionesAplicadas(applyConstraints)).toEqual([
        { focusMode: 'single-shot', pointsOfInterest: [{ x: 0.25, y: 0.75 }] },
        { focusMode: 'continuous' },
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it('acota el punto a 0–1', async () => {
    vi.useFakeTimers()
    try {
      const { pista, applyConstraints } = pistaFalsa({ focusMode: ['single-shot'] })
      const enfoque = enfocar(pista, -0.2, 1.4)
      await vi.advanceTimersByTimeAsync(ESPERA_ENFOQUE_MS)
      await enfoque
      // Sin continuo entre sus modos, no intenta volver a él.
      expect(opcionesAplicadas(applyConstraints)).toEqual([{ focusMode: 'single-shot', pointsOfInterest: [{ x: 0, y: 1 }] }])
    } finally {
      vi.useRealTimers()
    }
  })

  it('si rechaza el punto, intenta single-shot solo; si todo rechaza, no lanza', async () => {
    vi.useFakeTimers()
    try {
      const { pista, applyConstraints } = pistaFalsa(TODAS, () => true)
      const enfoque = enfocar(pista, 0.5, 0.5)
      await vi.advanceTimersByTimeAsync(ESPERA_ENFOQUE_MS)
      await expect(enfoque).resolves.toBeUndefined()
      expect(opcionesAplicadas(applyConstraints)).toEqual([
        { focusMode: 'single-shot', pointsOfInterest: [{ x: 0.5, y: 0.5 }] },
        { focusMode: 'single-shot' },
        { focusMode: 'continuous' },
      ])
    } finally {
      vi.useRealTimers()
    }
  })

  it('sin soporte (sin single-shot, sin getCapabilities o si lanza) no hace nada ni lanza', async () => {
    const soloContinuo = pistaFalsa({ focusMode: ['continuous'] })
    await expect(enfocar(soloContinuo.pista, 0.5, 0.5)).resolves.toBeUndefined()
    expect(soloContinuo.applyConstraints).not.toHaveBeenCalled()

    const sinCapacidades = pistaFalsa()
    await expect(enfocar(sinCapacidades.pista, 0.5, 0.5)).resolves.toBeUndefined()
    expect(sinCapacidades.applyConstraints).not.toHaveBeenCalled()

    const lanza = { getCapabilities: () => { throw new Error('no') }, applyConstraints: vi.fn() } as unknown as MediaStreamTrack
    await expect(enfocar(lanza, 0.5, 0.5)).resolves.toBeUndefined()
    await expect(enfocar({} as MediaStreamTrack, 0.5, 0.5)).resolves.toBeUndefined()
  })
})

describe('reductorExposicion', () => {
  const EXPOSICION = { exposureCompensation: { min: -2, max: 2, step: 0.5 } }

  function pistaConExposicion(capacidades: Record<string, unknown>, actual?: number, rechaza?: () => boolean) {
    const p = pistaFalsa(capacidades, rechaza)
    ;(p.pista as unknown as Record<string, unknown>).getSettings = () => (actual === undefined ? {} : { exposureCompensation: actual })
    return p
  }

  it('baja un paso por llamada desde el valor actual, con tope de pasos', async () => {
    const { pista, applyConstraints } = pistaConExposicion({ exposureCompensation: { min: -10, max: 10, step: 0.5 } }, 1)
    const bajar = reductorExposicion(pista)!
    for (let i = 0; i < PASOS_EXPOSICION_MAXIMOS + 3; i++) await bajar()
    expect(opcionesAplicadas(applyConstraints)).toEqual(
      Array.from({ length: PASOS_EXPOSICION_MAXIMOS }, (_, i) => ({ exposureCompensation: 1 - 0.5 * (i + 1) })),
    )
  })

  it('nunca baja del mínimo de la cámara', async () => {
    const { pista, applyConstraints } = pistaConExposicion(EXPOSICION, -1.25)
    const bajar = reductorExposicion(pista)!
    for (let i = 0; i < 5; i++) await bajar()
    expect(opcionesAplicadas(applyConstraints)).toEqual([{ exposureCompensation: -1.75 }, { exposureCompensation: -2 }])
  })

  it('sin valor actual parte de 0; sin paso válido usa medio paso', async () => {
    const { pista, applyConstraints } = pistaConExposicion({ exposureCompensation: { min: -2, max: 2 } })
    await reductorExposicion(pista)!()
    expect(opcionesAplicadas(applyConstraints)).toEqual([{ exposureCompensation: -0.5 }])
  })

  it('si la cámara rechaza, no lanza', async () => {
    const { pista } = pistaConExposicion(EXPOSICION, 0, () => true)
    await expect(reductorExposicion(pista)!()).resolves.toBeUndefined()
  })

  it('sin exposureCompensation, sin getCapabilities o si lanza: undefined', () => {
    expect(reductorExposicion(pistaFalsa(TODAS).pista)).toBeUndefined()
    expect(reductorExposicion(pistaFalsa().pista)).toBeUndefined()
    expect(reductorExposicion(pistaFalsa({ exposureCompensation: true }).pista)).toBeUndefined()
    const lanza = { getCapabilities: () => { throw new Error('no') }, applyConstraints: vi.fn() } as unknown as MediaStreamTrack
    expect(reductorExposicion(lanza)).toBeUndefined()
  })

  it('nunca toca la linterna', async () => {
    const { pista, applyConstraints } = pistaConExposicion({ ...EXPOSICION, torch: true }, 0)
    const bajar = reductorExposicion(pista)!
    for (let i = 0; i < 3; i++) await bajar()
    await bajar.restaurar()
    expect(JSON.stringify(applyConstraints.mock.calls)).not.toContain('torch')
  })

  // Spec 023, T9 (req. 12 matizado): la bajada es reversible.
  it('restaurar vuelve al valor original tras la bajada; una segunda llamada no hace nada', async () => {
    const { pista, applyConstraints } = pistaConExposicion(EXPOSICION, 0.5)
    const bajar = reductorExposicion(pista)!
    await bajar()
    await bajar()
    await bajar.restaurar()
    await bajar.restaurar()
    expect(opcionesAplicadas(applyConstraints)).toEqual([
      { exposureCompensation: 0 },
      { exposureCompensation: -0.5 },
      { exposureCompensation: 0.5 },
    ])
  })

  it('restaurar sin bajada previa no toca la cámara', async () => {
    const { pista, applyConstraints } = pistaConExposicion(EXPOSICION, 0)
    const bajar = reductorExposicion(pista)!
    await expect(bajar.restaurar()).resolves.toBeUndefined()
    expect(applyConstraints).not.toHaveBeenCalled()
  })

  it('si la cámara rechaza al restaurar, no lanza', async () => {
    let rechazar = false
    const { pista, applyConstraints } = pistaConExposicion(EXPOSICION, 0, () => rechazar)
    const bajar = reductorExposicion(pista)!
    await bajar()
    rechazar = true
    await expect(bajar.restaurar()).resolves.toBeUndefined()
    expect(opcionesAplicadas(applyConstraints)).toEqual([{ exposureCompensation: -0.5 }, { exposureCompensation: 0 }])
  })

  it('tras restaurar, un reflejo nuevo vuelve a bajar desde el original con su propio tope', async () => {
    const { pista, applyConstraints } = pistaConExposicion({ exposureCompensation: { min: -10, max: 10, step: 0.5 } }, 0)
    const bajar = reductorExposicion(pista)!
    for (let i = 0; i < PASOS_EXPOSICION_MAXIMOS + 1; i++) await bajar()
    await bajar.restaurar()
    await bajar()
    const valores = opcionesAplicadas(applyConstraints).map((o) => o.exposureCompensation)
    expect(valores).toEqual([-0.5, -1, -1.5, -2, 0, -0.5])
  })
})
