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
// `escena` decide el cuadro: un gris uniforme (`brillo`) con una fracción de píxeles
// saturados (255) al principio (`saturados`).
const dibujar = vi.fn()
const escena = { brillo: 0, saturados: 0 }
class LienzoFalso {
  width = 0
  height = 0
  getContext() {
    return {
      drawImage: dibujar,
      getImageData: (_x: number, _y: number, w: number, h: number) => {
        const data = new Uint8ClampedArray(w * h * 4).fill(escena.brillo)
        data.fill(255, 0, Math.round(w * h * escena.saturados) * 4)
        return { width: w, height: h, data } as unknown as ImageData
      },
    }
  }
}

/** Reloj del bucle (`performance.now`) que la prueba mueve a mano. */
function relojFalso() {
  const reloj = { ahora: 0 }
  vi.spyOn(performance, 'now').mockImplementation(() => reloj.ahora)
  return reloj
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
  vi.restoreAllMocks()
  escena.brillo = 0
  escena.saturados = 0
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

// Spec 023, T5 (req. 11–14, A6).
describe('luz y ayuda', () => {
  /** Presenta un cuadro en el instante `t` y espera a que el bucle lo analice. */
  async function cuadroEn(reloj: { ahora: number }, cuadro: () => void, t: number) {
    const antes = analizar.mock.calls.length
    reloj.ahora = t
    cuadro()
    await vi.waitFor(() => expect(analizar).toHaveBeenCalledTimes(antes + 1))
    // El aviso se calcula tras el motor: deja correr la promesa del intento.
    await new Promise((r) => setTimeout(r, 0))
  }

  function pistaCon(capacidades: Record<string, unknown>) {
    const applyConstraints = vi.fn<(r: { advanced: Record<string, unknown>[] }) => Promise<void>>(async () => {})
    const pista = { stop: vi.fn(), getCapabilities: () => capacidades, getSettings: () => ({ exposureCompensation: 0 }), applyConstraints }
    camara({ getTracks: () => [pista], getVideoTracks: () => [pista] } as unknown as MediaStream)
    return applyConstraints
  }

  it('con cuadros oscuros avisa «poca_luz» tras 1 s, una sola vez, y la linterna no se enciende sola', async () => {
    const reloj = relojFalso()
    const applyConstraints = pistaCon({ torch: true })
    escena.brillo = 20
    const { video, cuadro } = videoFalso()
    const ayuda = vi.fn()
    const lector = await crearLectorZxing(video, vi.fn(), new AbortController().signal, { ayuda })
    expect(lector.linterna).toBeDefined()
    for (const t of [0, 500, 900]) await cuadroEn(reloj, cuadro, t)
    expect(ayuda).not.toHaveBeenCalled()
    await cuadroEn(reloj, cuadro, 1100)
    await cuadroEn(reloj, cuadro, 1300)
    expect(ayuda.mock.calls).toEqual([['poca_luz']])
    expect(JSON.stringify(applyConstraints.mock.calls)).not.toContain('torch')
  })

  it('el cuadro completo girado no cuenta para la luz de la región', async () => {
    const reloj = relojFalso()
    camara(flujoFalso().flujo)
    escena.brillo = 20
    const { video, cuadro } = videoFalso()
    const ayuda = vi.fn()
    await crearLectorZxing(video, vi.fn(), new AbortController().signal, { ayuda })
    // Intentos 1–3: franja oscura; el 4.º (girado) llega pasado 1 s pero no se mide.
    for (const t of [0, 300, 600, 1200]) await cuadroEn(reloj, cuadro, t)
    expect(analizar.mock.calls.map(([, o]) => o.girar)).toEqual([false, false, false, true])
    expect(ayuda).not.toHaveBeenCalled()
    await cuadroEn(reloj, cuadro, 1300)
    expect(ayuda.mock.calls).toEqual([['poca_luz']])
  })

  it('con reflejo avisa y baja la exposición un paso por segundo, con tope; nunca toca la linterna', async () => {
    const reloj = relojFalso()
    const applyConstraints = pistaCon({ torch: true, exposureCompensation: { min: -3, max: 3, step: 0.5 } })
    escena.brillo = 180
    escena.saturados = 0.2
    const { video, cuadro } = videoFalso()
    const ayuda = vi.fn()
    await crearLectorZxing(video, vi.fn(), new AbortController().signal, { ayuda })
    // Un cuadro cada 250 ms durante 8 s (los girados no miden, pero el reflejo sigue activo).
    for (let t = 0; t <= 8000; t += 250) await cuadroEn(reloj, cuadro, t)
    expect(ayuda.mock.calls).toEqual([['reflejo']])
    const exposiciones = applyConstraints.mock.calls
      .map(([r]) => r.advanced[0])
      .filter((o) => 'exposureCompensation' in o)
    expect(exposiciones).toEqual([
      { exposureCompensation: -0.5 },
      { exposureCompensation: -1 },
      { exposureCompensation: -1.5 },
      { exposureCompensation: -2 },
    ])
    expect(JSON.stringify(applyConstraints.mock.calls)).not.toContain('torch')
  })

  it('tras 4 s sin lectura da la pista, que desaparece al leer', async () => {
    const reloj = relojFalso()
    camara(flujoFalso().flujo)
    escena.brillo = 128
    const { video, cuadro } = videoFalso()
    const ayuda = vi.fn()
    const alLeer = vi.fn()
    await crearLectorZxing(video, alLeer, new AbortController().signal, { ayuda })
    await cuadroEn(reloj, cuadro, 0)
    await cuadroEn(reloj, cuadro, 3900)
    expect(ayuda).not.toHaveBeenCalled()
    await cuadroEn(reloj, cuadro, 4000)
    expect(ayuda.mock.calls).toEqual([['pista_acercar']])
    analizar.mockResolvedValueOnce('AC-0900')
    await cuadroEn(reloj, cuadro, 4100)
    expect(alLeer).toHaveBeenCalledWith('AC-0900')
    expect(ayuda.mock.calls).toEqual([['pista_acercar'], [null]])
  })

  it('el aviso no acumula cuadros: con un intento en curso no se mide ni se avisa', async () => {
    const reloj = relojFalso()
    camara(flujoFalso().flujo)
    escena.brillo = 128
    const { video, cuadro } = videoFalso()
    const ayuda = vi.fn()
    await crearLectorZxing(video, vi.fn(), new AbortController().signal, { ayuda })
    let terminar!: (texto: string | null) => void
    analizar.mockImplementationOnce(() => new Promise((r) => { terminar = r }))
    reloj.ahora = 0
    cuadro()
    for (const t of [1000, 3000, 5000, 9000]) {
      reloj.ahora = t
      cuadro()
    }
    expect(dibujar).toHaveBeenCalledTimes(1)
    terminar(null)
    await new Promise((r) => setTimeout(r, 0))
    expect(ayuda).not.toHaveBeenCalled()
    await cuadroEn(reloj, cuadro, 9100)
    // Un solo aviso, del cuadro analizado, no uno por cada cuadro descartado.
    expect(ayuda.mock.calls).toEqual([['pista_alejar']])
  })

  it('al ocultar y volver a la pestaña, el aviso se quita y la espera vuelve a contar', async () => {
    const reloj = relojFalso()
    camara(flujoFalso().flujo)
    escena.brillo = 128
    const { video, cuadro } = videoFalso()
    const ayuda = vi.fn()
    await crearLectorZxing(video, vi.fn(), new AbortController().signal, { ayuda })
    await cuadroEn(reloj, cuadro, 0)
    await cuadroEn(reloj, cuadro, 4000)
    expect(ayuda.mock.calls).toEqual([['pista_acercar']])
    ocultarPestana(true)
    reloj.ahora = 60_000
    ocultarPestana(false)
    expect(ayuda.mock.calls).toEqual([['pista_acercar'], [null]])
    await cuadroEn(reloj, cuadro, 63_000)
    expect(ayuda).toHaveBeenCalledTimes(2)
  })

  it('sin callback de ayuda el lector funciona igual (compatibilidad de CrearLector)', async () => {
    camara(flujoFalso().flujo)
    const { video, cuadro } = videoFalso()
    const alLeer = vi.fn()
    analizar.mockResolvedValue('AC-0900')
    await crearLectorZxing(video, alLeer, new AbortController().signal)
    cuadro()
    await vi.waitFor(() => expect(alLeer).toHaveBeenCalledWith('AC-0900'))
  })

  it('enfocar pide el punto tocado a la cámara (en coordenadas del cuadro) si lo soporta', async () => {
    const applyConstraints = pistaCon({ focusMode: ['single-shot', 'continuous'] })
    const { video } = videoFalso()
    // Caja de 400×400 con object-cover sobre 1920×1080: solo se ve el centro (1080×1080).
    Object.defineProperty(video, 'clientWidth', { value: 400 })
    Object.defineProperty(video, 'clientHeight', { value: 400 })
    const lector = await crearLectorZxing(video, vi.fn(), new AbortController().signal)
    lector.enfocar!(0, 0.5)
    await vi.waitFor(() =>
      expect(applyConstraints).toHaveBeenCalledWith({
        advanced: [{ focusMode: 'single-shot', pointsOfInterest: [{ x: 420 / 1920, y: 0.5 }] }],
      }),
    )
  })

  it('enfocar sin soporte no lanza ni toca la cámara', async () => {
    const { flujo } = flujoFalso()
    camara(flujo)
    const lector = await crearLectorZxing(videoFalso().video, vi.fn(), new AbortController().signal)
    expect(() => lector.enfocar!(0.5, 0.5)).not.toThrow()
  })
})
