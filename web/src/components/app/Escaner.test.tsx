import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { CrearLector, Lector } from '@/lib/lector'
import { TEXTO_AYUDA } from '@/lib/lectorAyuda'
import { regionDeLectura } from '@/lib/regionLectura'
import { lectorFalso } from '@/test/lector'
import { Escaner } from './Escaner'

// Spec 004, T8 (R9): estados del visor, antirrebote de 1 s y cierre de la cámara.

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Escaner', () => {
  it('lee, ignora la misma lectura en menos de 1 s y apaga la cámara al salir', async () => {
    const lector = lectorFalso()
    const alLeer = vi.fn()
    const { unmount } = render(<Escaner onLectura={alLeer} crearLector={lector.crear} />)
    expect(await screen.findByText('Cámara activa')).toBeTruthy()

    vi.useFakeTimers({ toFake: ['Date'] })
    act(() => lector.leer('000215'))
    act(() => lector.leer('000215'))
    expect(alLeer).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + 1100)
    act(() => lector.leer('000215'))
    act(() => lector.leer('000216'))
    expect(alLeer.mock.calls.map(([c]) => c)).toEqual(['000215', '000215', '000216'])

    unmount()
    expect(lector.detenido).toBe(1)
  })

  it.each([
    ['NotAllowedError', 'Sin acceso a la cámara'],
    ['NotFoundError', 'No encontramos una cámara'],
    ['Inseguro', 'La cámara necesita una conexión segura'],
    ['AbortError', 'La cámara no respondió'],
  ])('%s → «%s»', async (error, titulo) => {
    const lector = lectorFalso()
    lector.fallar(error)
    render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    expect((await screen.findByRole('alert')).textContent).toContain(titulo)
  })

  it('reintentar vuelve a abrir la cámara', async () => {
    const lector = lectorFalso()
    lector.fallar('NotReadableError')
    const crear = vi.fn(lector.crear)
    render(<Escaner onLectura={vi.fn()} crearLector={crear} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar la cámara' }))
    await screen.findByRole('alert')
    expect(crear).toHaveBeenCalledTimes(2)
  })

  it('al salir mientras se pide el permiso, avisa que ya no quiere la cámara y no muestra error', async () => {
    let señal: AbortSignal | undefined
    const crear = vi.fn((_video: HTMLVideoElement, _alLeer: (t: string) => void, s: AbortSignal) => {
      señal = s
      return new Promise<never>((_, rechazar) => {
        s.addEventListener('abort', () => rechazar(Object.assign(new Error('x'), { name: 'AbortError' })))
      })
    })
    const { unmount } = render(<Escaner onLectura={vi.fn()} crearLector={crear} />)
    expect(señal?.aborted).toBe(false)
    unmount()
    expect(señal?.aborted).toBe(true)
  })

  // Spec 023, T6 (req. 11–15, A7): marco = región de lectura, avisos, linterna y enfoque.

  /** El falso, con las capacidades opcionales de la cámara que la prueba necesite. */
  function conCamara(extra: Partial<Lector>) {
    const lector = lectorFalso()
    const crear: CrearLector = async (...args) => ({ ...(await lector.crear(...args)), ...extra })
    return { lector, crear }
  }

  function aviso() {
    return screen.getByTestId('aviso-lector')
  }

  it.each(Object.entries(TEXTO_AYUDA))('el aviso «%s» se anuncia con role="status" y se quita con null', async (estado, texto) => {
    const lector = lectorFalso()
    render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    await screen.findByText('Cámara activa')
    expect(aviso().getAttribute('role')).toBe('status')
    expect(aviso().textContent).toBe('')
    expect(screen.getByText('Apunta al sticker')).toBeTruthy()

    act(() => lector.ayudar(estado as keyof typeof TEXTO_AYUDA))
    expect(aviso().textContent).toContain(texto)
    expect(screen.queryByText('Apunta al sticker')).toBeNull()

    act(() => lector.ayudar(null))
    expect(aviso().textContent).toBe('')
    expect(screen.getByText('Apunta al sticker')).toBeTruthy()
  })

  it('con «Poca luz» y linterna, el botón se destaca y la linterna no se enciende sola', async () => {
    const linterna = vi.fn(async () => {})
    const { lector, crear } = conCamara({ linterna })
    render(<Escaner onLectura={vi.fn()} crearLector={crear} />)
    const boton = await screen.findByRole('button', { name: 'Linterna' })
    expect(boton.getAttribute('data-destacada')).toBeNull()

    act(() => lector.ayudar('poca_luz'))
    const destacado = screen.getByRole('button', { name: 'Encender linterna' })
    expect(destacado.getAttribute('data-destacada')).toBe('true')
    expect(destacado.getAttribute('aria-pressed')).toBe('false')
    expect(linterna).not.toHaveBeenCalled()

    fireEvent.click(destacado)
    const apagar = await screen.findByRole('button', { name: 'Apagar linterna' })
    expect(linterna.mock.calls).toEqual([[true]])
    expect(apagar.getAttribute('data-destacada')).toBeNull()

    // Apagada y todavía con poca luz, se vuelve a destacar; otros avisos no la destacan.
    fireEvent.click(apagar)
    expect((await screen.findByRole('button', { name: 'Encender linterna' })).getAttribute('data-destacada')).toBe('true')
    act(() => lector.ayudar('reflejo'))
    expect(screen.getByRole('button', { name: 'Linterna' }).getAttribute('data-destacada')).toBeNull()
    act(() => lector.ayudar('pista_acercar'))
    expect(screen.getByRole('button', { name: 'Linterna' }).getAttribute('data-destacada')).toBeNull()
    expect(linterna.mock.calls).toEqual([[true], [false]])
  })

  it('con «Poca luz» y sin linterna, avisa y no ofrece el botón', async () => {
    const lector = lectorFalso()
    render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    await screen.findByText('Cámara activa')
    act(() => lector.ayudar('poca_luz'))
    expect(aviso().textContent).toContain('Poca luz')
    expect(screen.queryByRole('button', { name: /linterna/i })).toBeNull()
  })

  function cajaDelVideo(caja: { left: number; top: number; width: number; height: number }) {
    const video = document.querySelector('video')!
    video.getBoundingClientRect = () => ({ ...caja, x: caja.left, y: caja.top, right: caja.left + caja.width, bottom: caja.top + caja.height, toJSON: () => ({}) })
    return video
  }

  it('tocar el visor pide enfocar en ese punto (0–1 sobre la caja del video)', async () => {
    const enfocar = vi.fn()
    const { crear } = conCamara({ enfocar })
    render(<Escaner onLectura={vi.fn()} crearLector={crear} />)
    await screen.findByText('Cámara activa')
    cajaDelVideo({ left: 10, top: 20, width: 300, height: 400 })

    fireEvent.click(screen.getByTestId('visor'), { clientX: 85, clientY: 320 })
    expect(enfocar.mock.calls).toEqual([[0.25, 0.75]])
    expect(screen.getByTestId('punto-enfoque')).toBeTruthy()

    // Fuera de la caja se recorta a 0–1.
    fireEvent.click(screen.getByTestId('visor'), { clientX: 0, clientY: 9999 })
    expect(enfocar.mock.calls[1]).toEqual([0, 1])
  })

  it('tocar el visor no falla si la cámara no sabe enfocar, ni antes de abrir ni con la cámara caída', async () => {
    const lector = lectorFalso()
    const { unmount } = render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    fireEvent.click(screen.getByTestId('visor'), { clientX: 5, clientY: 5 })
    await screen.findByText('Cámara activa')
    cajaDelVideo({ left: 0, top: 0, width: 300, height: 400 })
    fireEvent.click(screen.getByTestId('visor'), { clientX: 150, clientY: 200 })
    expect(screen.queryByTestId('punto-enfoque')).toBeNull()
    unmount()

    const caido = lectorFalso()
    caido.fallar('NotAllowedError')
    render(<Escaner onLectura={vi.fn()} crearLector={caido.crear} />)
    await screen.findByRole('alert')
    fireEvent.click(screen.getByTestId('visor'), { clientX: 5, clientY: 5 })
    expect(screen.getByRole('button', { name: 'Reintentar la cámara' })).toBeTruthy()
  })

  it.each([
    ['teléfono, video apaisado', 1920, 1080, 343, 380],
    ['escritorio 4:3', 1280, 720, 560, 420],
    ['video vertical en caja ancha', 1080, 1920, 600, 280],
  ])('el marco coincide con regionDeLectura (%s)', async (_caso, vw, vh, cw, ch) => {
    const lector = lectorFalso()
    render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    await screen.findByText('Cámara activa')
    const video = document.querySelector('video')!
    Object.defineProperties(video, {
      videoWidth: { value: vw, configurable: true },
      videoHeight: { value: vh, configurable: true },
      clientWidth: { value: cw, configurable: true },
      clientHeight: { value: ch, configurable: true },
    })
    fireEvent(video, new Event('loadedmetadata'))

    // La región (píxeles del video) llevada a la caja con la escala y el recorte de object-cover.
    const region = regionDeLectura(vw, vh, cw, ch)
    const escala = Math.max(cw / vw, ch / vh)
    const esperado = {
      left: ((cw - vw * escala) / 2 + region.x * escala) / cw,
      top: ((ch - vh * escala) / 2 + region.y * escala) / ch,
      width: (region.ancho * escala) / cw,
      height: (region.alto * escala) / ch,
    }
    const marco = screen.getByTestId('marco-lectura')
    for (const lado of ['left', 'top', 'width', 'height'] as const) {
      expect(parseFloat(marco.style[lado]) / 100, lado).toBeCloseTo(esperado[lado], 6)
    }
    // Lo de arriba y lo de abajo del marco queda atenuado: no se lee.
    expect(parseFloat(screen.getByTestId('fuera-arriba').style.height) / 100).toBeCloseTo(esperado.top, 6)
    expect(parseFloat(screen.getByTestId('fuera-abajo').style.top) / 100).toBeCloseTo(esperado.top + esperado.height, 6)
  })

  it('sin medidas del video todavía, el marco es la franja central de la caja', async () => {
    const lector = lectorFalso()
    render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    await screen.findByText('Cámara activa')
    const marco = screen.getByTestId('marco-lectura')
    expect(parseFloat(marco.style.top)).toBeCloseTo(30, 6)
    expect(parseFloat(marco.style.height)).toBeCloseTo(40, 6)
    expect(parseFloat(marco.style.width)).toBeCloseTo(100, 6)
  })

  it('los textos de los avisos son los de la spec (TEXTO_AYUDA)', async () => {
    const lector = lectorFalso()
    render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    await screen.findByText('Cámara activa')
    for (const [estado, texto] of Object.entries(TEXTO_AYUDA)) {
      act(() => lector.ayudar(estado as keyof typeof TEXTO_AYUDA))
      expect(screen.getByText(texto)).toBeTruthy()
    }
  })

  it('un aviso que llega después de salir del escáner no rompe nada', async () => {
    const lector = lectorFalso()
    const { unmount } = render(<Escaner onLectura={vi.fn()} crearLector={lector.crear} />)
    await screen.findByText('Cámara activa')
    act(() => lector.ayudar('reflejo'))
    unmount()
    // Un aviso que llega después de salir no rompe nada.
    expect(() => lector.ayudar('poca_luz')).not.toThrow()
  })

  // Spec 023, T9 (hallazgo 2 de T8): sin un toque previo, Chromium bloquea `vibrate` y lo
  // escribe en la consola como error; solo se vibra si la página ya tuvo activación del usuario.
  describe('vibración al leer', () => {
    afterEach(() => {
      Reflect.deleteProperty(navigator, 'vibrate')
      Reflect.deleteProperty(navigator, 'userActivation')
    })

    async function leerCon(activacion: { hasBeenActive: boolean } | undefined) {
      const vibrate = vi.fn(() => true)
      Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
      if (activacion) Object.defineProperty(navigator, 'userActivation', { value: activacion, configurable: true })
      const lector = lectorFalso()
      const alLeer = vi.fn()
      render(<Escaner onLectura={alLeer} crearLector={lector.crear} />)
      await screen.findByText('Cámara activa')
      act(() => lector.leer('000215'))
      expect(alLeer).toHaveBeenCalledWith('000215')
      return vibrate
    }

    it('sin activación del usuario no vibra (pero la lectura se entrega)', async () => {
      expect(await leerCon({ hasBeenActive: false })).not.toHaveBeenCalled()
    })

    it('con activación del usuario vibra 40 ms', async () => {
      expect(await leerCon({ hasBeenActive: true })).toHaveBeenCalledWith(40)
    })

    it('si el navegador no tiene userActivation, vibra como antes', async () => {
      expect('userActivation' in navigator).toBe(false)
      expect(await leerCon(undefined)).toHaveBeenCalledWith(40)
    })
  })
})
