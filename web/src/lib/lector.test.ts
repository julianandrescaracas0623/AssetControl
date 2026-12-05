import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { crearLectorZxing } from './lector'
import type { Motor, OpcionesAnalisis } from './lectorMotor'

// La cámara no se veía tras «Permitir» (en desarrollo React monta dos veces): el primer
// arranque, ya cancelado, se resolvía después y su `detener()` dejaba el <video> sin imagen.
// Spec 023, T4: el lector ya no usa `decodeFromStream` de ZXing; pone la cámara en el
// <video> y analiza los cuadros con su propio bucle (lectorBucle.ts) y el motor
// (lectorMotor.ts), que aquí se simula.

const analizar = vi.fn<(imagen: ImageData, opciones: OpcionesAnalisis) => Promise<string | null>>()
const crearMotor = vi.fn(async (): Promise<Motor> => ({ tipo: 'zxing', analizar }))
vi.mock('./lectorMotor', () => ({ crearMotor: () => crearMotor() }))

// Lienzo fuera de pantalla simulado (jsdom no dibuja): registra qué parte del video se copia.
const dibujar = vi.fn()
class LienzoFalso {
  width = 0
  height = 0
  getContext() {
    return {
      drawImage: dibujar,
      getImageData: (_x: number, _y: number, w: number, h: number) =>
        ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }) as unknown as ImageData,
    }
  }
}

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

/** <video> con cuadros de 1920×1080 y `requestVideoFrameCallback` que la prueba dispara. */
function videoFalso({ conRvfc = true } = {}) {
  const video = document.createElement('video')
  Object.defineProperty(video, 'videoWidth', { value: 1920 })
  Object.defineProperty(video, 'videoHeight', { value: 1080 })
  video.play = vi.fn(async () => {})
  const pendientes = new Map<number, VideoFrameRequestCallback>()
  let siguiente = 0
  let presentados = 0
  const cancelar = vi.fn((id: number) => void pendientes.delete(id))
  if (conRvfc) {
    video.requestVideoFrameCallback = (cb) => {
      pendientes.set(++siguiente, cb)
      return siguiente
    }
    video.cancelVideoFrameCallback = cancelar
  }
  /** Presenta un cuadro nuevo: corre las devoluciones pendientes. */
  const cuadro = () => {
    presentados++
    const cbs = [...pendientes.values()]
    pendientes.clear()
    cbs.forEach((cb) => cb(0, { presentedFrames: presentados } as VideoFrameCallbackMetadata))
  }
  return { video, cuadro, pendientes, cancelar }
}

function ocultarPestana(oculta: boolean) {
  Object.defineProperty(document, 'hidden', { value: oculta, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', LienzoFalso)
  analizar.mockResolvedValue(null)
})

afterEach(() => {
  analizar.mockReset()
  crearMotor.mockClear()
  dibujar.mockReset()
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(document, 'hidden')
})

describe('crearLectorZxing', () => {
  it('si se cancela mientras se pide el permiso, apaga la cámara y no toca el video', async () => {
    let permitir!: () => void
    const { flujo, pista } = flujoFalso()
    camara(flujo, new Promise<void>((r) => { permitir = r }))
    const corte = new AbortController()
    const { video, cuadro } = videoFalso()
    const arranque = crearLectorZxing(video, vi.fn(), corte.signal)
    corte.abort()
    permitir()
    await expect(arranque).rejects.toMatchObject({ name: 'AbortError' })
    expect(pista.stop).toHaveBeenCalled()
    expect(video.srcObject ?? null).toBeNull()
    expect(video.play).not.toHaveBeenCalled()
    cuadro()
    expect(analizar).not.toHaveBeenCalled()
  })

  it('al detenerse no deja sin imagen el video si otro lector ya lo usa', async () => {
    const { flujo } = flujoFalso()
    camara(flujo)
    const { video } = videoFalso()
    const lector = await crearLectorZxing(video, vi.fn(), new AbortController().signal)
    expect(video.srcObject).toBe(flujo)
    const otro = flujoFalso().flujo
    video.srcObject = otro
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
    const { video } = videoFalso()
    await crearLectorZxing(video, vi.fn(), new AbortController().signal)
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
    expect(video.srcObject).toBe(flujo)
    expect(video.play).toHaveBeenCalled()
  })

  it('con una pista sin capacidades, o que rechaza las mejoras, la lectura sigue', async () => {
    const alLeer = vi.fn()
    analizar.mockResolvedValue('AC-0900')

    const sinCapacidades = flujoFalso()
    camara(sinCapacidades.flujo)
    const primero = videoFalso()
    const lector = await crearLectorZxing(primero.video, alLeer, new AbortController().signal)
    primero.cuadro()
    await vi.waitFor(() => expect(alLeer).toHaveBeenCalledWith('AC-0900'))
    lector.detener()
    expect(sinCapacidades.pista.stop).toHaveBeenCalled()

    const rechaza = vi.fn(async () => { throw Object.assign(new Error('no'), { name: 'OverconstrainedError' }) })
    const pista = { stop: vi.fn(), getCapabilities: () => ({ exposureMode: ['continuous'] }), applyConstraints: rechaza }
    camara({ getTracks: () => [pista], getVideoTracks: () => [pista] } as unknown as MediaStream)
    const segundo = videoFalso()
    await expect(crearLectorZxing(segundo.video, alLeer, new AbortController().signal)).resolves.toBeDefined()
    await vi.waitFor(() => expect(rechaza).toHaveBeenCalled())
    segundo.cuadro()
    await vi.waitFor(() => expect(alLeer).toHaveBeenCalledTimes(2))
  })
})

// Spec 023, T4 (req. 5, 6, 10 y 16).
describe('bucle de lectura', () => {
  it('analiza un cuadro a la vez: si hay un intento en curso, descarta los cuadros sin acumularlos', async () => {
    const { flujo } = flujoFalso()
    camara(flujo)
    const { video, cuadro } = videoFalso()
    let terminar!: (texto: string | null) => void
    analizar.mockImplementationOnce(() => new Promise((r) => { terminar = r }))
    const alLeer = vi.fn()
    await crearLectorZxing(video, alLeer, new AbortController().signal)

    cuadro()
    for (let i = 0; i < 5; i++) cuadro()
    expect(analizar).toHaveBeenCalledTimes(1)
    terminar('AC-0900')
    await vi.waitFor(() => expect(alLeer).toHaveBeenCalledWith('AC-0900'))
    // Al terminar no se ponen al día los cuadros descartados: sigue con el próximo cuadro.
    expect(analizar).toHaveBeenCalledTimes(1)
    cuadro()
    await vi.waitFor(() => expect(analizar).toHaveBeenCalledTimes(2))
    expect(analizar.mock.calls.map(([, o]) => o.cuadro)).toEqual([1, 7])
  })

  it('lee la franja central y, cada cuarto intento, el cuadro completo girado; reduce lo grande', async () => {
    const { flujo } = flujoFalso()
    camara(flujo)
    const { video, cuadro } = videoFalso()
    await crearLectorZxing(video, vi.fn(), new AbortController().signal)
    for (let i = 1; i <= 4; i++) {
      cuadro()
      await vi.waitFor(() => expect(analizar).toHaveBeenCalledTimes(i))
    }
    expect(analizar.mock.calls.map(([, o]) => o.girar)).toEqual([false, false, false, true])
    // Franja: ancho completo, 40 % del alto en el centro (la caja aún sin tamaño = el cuadro),
    // dibujada a lo sumo con 1280 px de lado.
    expect(dibujar.mock.calls[0]).toEqual([video, 0, 324, 1920, 432, 0, 0, 1280, 288])
    expect(analizar.mock.calls[0][0]).toMatchObject({ width: 1280, height: 288 })
    expect(dibujar.mock.calls[3]).toEqual([video, 0, 0, 1920, 1080, 0, 0, 1280, 720])
  })

  it('sin requestVideoFrameCallback usa un temporizador de 120 ms', async () => {
    vi.useFakeTimers()
    try {
      const { flujo } = flujoFalso()
      camara(flujo)
      const { video } = videoFalso({ conRvfc: false })
      const lector = await crearLectorZxing(video, vi.fn(), new AbortController().signal)
      await vi.advanceTimersByTimeAsync(119)
      expect(analizar).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(analizar).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(240)
      expect(analizar).toHaveBeenCalledTimes(3)
      lector.detener()
      await vi.advanceTimersByTimeAsync(1000)
      expect(analizar).toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })

  it('con la pestaña oculta se pausa y al volver se reanuda', async () => {
    const { flujo } = flujoFalso()
    camara(flujo)
    const { video, cuadro, pendientes, cancelar } = videoFalso()
    await crearLectorZxing(video, vi.fn(), new AbortController().signal)
    cuadro()
    await vi.waitFor(() => expect(analizar).toHaveBeenCalledTimes(1))

    ocultarPestana(true)
    expect(cancelar).toHaveBeenCalled()
    expect(pendientes.size).toBe(0)
    cuadro()
    expect(analizar).toHaveBeenCalledTimes(1)

    ocultarPestana(false)
    expect(pendientes.size).toBe(1)
    cuadro()
    await vi.waitFor(() => expect(analizar).toHaveBeenCalledTimes(2))
  })

  it('al detenerse apaga la cámara, cancela el bucle y suelta el video', async () => {
    const { flujo, pista } = flujoFalso()
    camara(flujo)
    const { video, cuadro, pendientes, cancelar } = videoFalso()
    const alLeer = vi.fn()
    analizar.mockResolvedValue('AC-0900')
    const lector = await crearLectorZxing(video, alLeer, new AbortController().signal)
    lector.detener()
    expect(pista.stop).toHaveBeenCalled()
    expect(cancelar).toHaveBeenCalled()
    expect(pendientes.size).toBe(0)
    expect(video.srcObject).toBeNull()
    cuadro()
    ocultarPestana(false)
    expect(pendientes.size).toBe(0)
    expect(analizar).not.toHaveBeenCalled()
    expect(alLeer).not.toHaveBeenCalled()
  })

  it('una lectura que termina después de detener no se entrega', async () => {
    const { flujo } = flujoFalso()
    camara(flujo)
    const { video, cuadro } = videoFalso()
    let terminar!: (texto: string | null) => void
    analizar.mockImplementationOnce(() => new Promise((r) => { terminar = r }))
    const alLeer = vi.fn()
    const lector = await crearLectorZxing(video, alLeer, new AbortController().signal)
    cuadro()
    lector.detener()
    terminar('AC-0900')
    await Promise.resolve()
    await Promise.resolve()
    expect(alLeer).not.toHaveBeenCalled()
  })

  it('solo sale el texto leído: el cuadro no se entrega, ni se registra en la consola (req. 16)', async () => {
    const consola = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
    const { flujo } = flujoFalso()
    camara(flujo)
    const { video, cuadro } = videoFalso()
    const alLeer = vi.fn()
    analizar.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('motor')).mockResolvedValue('AC-0900')
    await crearLectorZxing(video, alLeer, new AbortController().signal)
    for (let i = 1; i <= 3; i++) {
      cuadro()
      await vi.waitFor(() => expect(analizar).toHaveBeenCalledTimes(i))
    }
    await vi.waitFor(() => expect(alLeer).toHaveBeenCalled())
    expect(alLeer.mock.calls).toEqual([['AC-0900']])
    for (const espia of consola) expect(espia).not.toHaveBeenCalled()
  })

  it('ofrece la linterna solo si la pista la expone, y la cambia por la pista', async () => {
    const applyConstraints = vi.fn(async () => {})
    const pista = { stop: vi.fn(), getCapabilities: () => ({ torch: true }), applyConstraints }
    camara({ getTracks: () => [pista], getVideoTracks: () => [pista] } as unknown as MediaStream)
    const conLinterna = await crearLectorZxing(videoFalso().video, vi.fn(), new AbortController().signal)
    await conLinterna.linterna!(true)
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] })

    camara(flujoFalso().flujo)
    const sinLinterna = await crearLectorZxing(videoFalso().video, vi.fn(), new AbortController().signal)
    expect(sinLinterna.linterna).toBeUndefined()
  })
})
