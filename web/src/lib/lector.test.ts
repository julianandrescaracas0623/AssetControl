import { afterEach, describe, expect, it, vi } from 'vitest'

import { crearLectorZxing } from './lector'

// La cámara no se veía tras «Permitir» (en desarrollo React monta dos veces): el primer
// arranque, ya cancelado, se resolvía después y su `detener()` dejaba el <video> sin imagen.

const decodeFromStream = vi.fn()
vi.mock('@zxing/browser', () => ({
  BrowserMultiFormatReader: class {
    decodeFromStream = decodeFromStream
  },
}))
vi.mock('@zxing/library', () => ({ BarcodeFormat: {}, DecodeHintType: {} }))

function flujoFalso() {
  const pista = { stop: vi.fn() }
  return { pista, flujo: { getTracks: () => [pista], getVideoTracks: () => [pista] } as unknown as MediaStream }
}

function camara(flujo: MediaStream, espera?: Promise<void>) {
  const getUserMedia = vi.fn(async () => {
    await espera
    return flujo
  })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  return getUserMedia
}

afterEach(() => {
  decodeFromStream.mockReset()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

describe('crearLectorZxing', () => {
  it('si se cancela mientras se pide el permiso, apaga la cámara y no toca el video', async () => {
    let permitir!: () => void
    const { flujo, pista } = flujoFalso()
    camara(flujo, new Promise<void>((r) => { permitir = r }))
    const corte = new AbortController()
    const video = document.createElement('video')
    const arranque = crearLectorZxing(video, vi.fn(), corte.signal)
    corte.abort()
    permitir()
    await expect(arranque).rejects.toMatchObject({ name: 'AbortError' })
    expect(pista.stop).toHaveBeenCalled()
    expect(decodeFromStream).not.toHaveBeenCalled()
  })

  it('al detenerse no deja sin imagen el video si otro lector ya lo usa', async () => {
    const { flujo } = flujoFalso()
    camara(flujo)
    const video = document.createElement('video')
    decodeFromStream.mockImplementation(async (s: MediaStream, v: HTMLVideoElement) => {
      v.srcObject = s
      return { stop: () => { v.srcObject = null } }
    })
    const lector = await crearLectorZxing(video, vi.fn(), new AbortController().signal)
    expect(video.srcObject).toBe(flujo)
    const otro = flujoFalso().flujo
    video.srcObject = otro
    video.play = vi.fn(async () => {})
    lector.detener()
    expect(video.srcObject).toBe(otro)
  })

  // Spec 023, T2 (req. 1–3, A4).
  it('pide la cámara con las restricciones ideales y aplica las mejoras que la pista soporta', async () => {
    const applyConstraints = vi.fn(async () => {})
    const pista = {
      stop: vi.fn(),
      getCapabilities: () => ({ focusMode: ['continuous'], zoom: { min: 1, max: 4 } }),
      applyConstraints,
    }
    const flujo = { getTracks: () => [pista], getVideoTracks: () => [pista] } as unknown as MediaStream
    const getUserMedia = camara(flujo)
    decodeFromStream.mockResolvedValue({ stop: vi.fn() })
    await crearLectorZxing(document.createElement('video'), vi.fn(), new AbortController().signal)
    expect(getUserMedia).toHaveBeenCalledWith({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    })
    await vi.waitFor(() => expect(applyConstraints).toHaveBeenCalledTimes(2))
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: 'continuous' }] })
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 1.5 }] })
    expect(decodeFromStream).toHaveBeenCalledWith(flujo, expect.anything(), expect.any(Function))
  })

  it('con una pista sin capacidades, o que rechaza las mejoras, la lectura sigue', async () => {
    const alLeer = vi.fn()
    decodeFromStream.mockImplementation(async (_s: MediaStream, _v: HTMLVideoElement, cb: (r: { getText(): string }) => void) => {
      cb({ getText: () => 'AC-0900' })
      return { stop: vi.fn() }
    })

    const sinCapacidades = flujoFalso()
    camara(sinCapacidades.flujo)
    const lector = await crearLectorZxing(document.createElement('video'), alLeer, new AbortController().signal)
    expect(alLeer).toHaveBeenCalledWith('AC-0900')
    lector.detener()
    expect(sinCapacidades.pista.stop).toHaveBeenCalled()

    const rechaza = vi.fn(async () => { throw Object.assign(new Error('no'), { name: 'OverconstrainedError' }) })
    const pista = { stop: vi.fn(), getCapabilities: () => ({ exposureMode: ['continuous'] }), applyConstraints: rechaza }
    camara({ getTracks: () => [pista], getVideoTracks: () => [pista] } as unknown as MediaStream)
    await expect(crearLectorZxing(document.createElement('video'), alLeer, new AbortController().signal)).resolves.toBeDefined()
    await vi.waitFor(() => expect(rechaza).toHaveBeenCalled())
    expect(alLeer).toHaveBeenCalledTimes(2)
  })
})
