import { afterEach, describe, expect, it, vi } from 'vitest'

import { abrirCamara, aplicarMejoras, ZOOM_INICIAL } from './camara'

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
})
