import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Panel } from './Panel'
import { ESPERA_DESPLAZAMIENTO_MS, irAlPrimerError, useIrAlPrimerError } from './primerError'

// Spec 022, T1 (req. 1–3, D5): al intentar guardar, la pantalla va al primer campo con
// error en el orden del DOM: lo desplaza, le pone el foco y abre el panel plegado que lo
// contiene. Sin errores no hace nada; con movimiento reducido el desplazamiento es inmediato.
// Con desplazamiento suave, el foco espera a `scrollend`: el foco abre las sugerencias del
// navegador (datalist) y Chrome cortaba el desplazamiento a medias (visto a 375 px).

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

let desplazados: { el: Element; opciones: ScrollIntoViewOptions | boolean | undefined }[] = []

function movimientoReducido(reducido: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducido : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  )
}

beforeEach(() => {
  desplazados = []
  movimientoReducido(false)
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element, opciones) {
    desplazados.push({ el: this, opciones })
  })
})

describe('irAlPrimerError', () => {
  it('va al primer control con error en el orden del DOM; con desplazamiento suave, enfoca al terminar', () => {
    render(
      <form data-testid="f">
        <input aria-label="Código" aria-invalid="false" />
        <input aria-label="Nombre" aria-invalid="true" />
        <input aria-label="Precio" aria-invalid="true" />
      </form>,
    )
    const nombre = screen.getByRole('textbox', { name: 'Nombre' })
    expect(irAlPrimerError(screen.getByTestId('f'))).toBe(nombre)
    expect(desplazados).toEqual([{ el: nombre, opciones: { block: 'center', behavior: 'smooth' } }])
    expect(document.activeElement).not.toBe(nombre)
    act(() => {
      document.dispatchEvent(new Event('scrollend'))
    })
    expect(document.activeElement).toBe(nombre)
  })

  it('sin scrollend, el foco llega igual al vencer la espera', () => {
    vi.useFakeTimers()
    try {
      render(
        <form data-testid="f">
          <input aria-label="Nombre" aria-invalid="true" />
        </form>,
      )
      irAlPrimerError(screen.getByTestId('f'))
      vi.advanceTimersByTime(ESPERA_DESPLAZAMIENTO_MS - 1)
      expect(document.activeElement).toBe(document.body)
      vi.advanceTimersByTime(1)
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Nombre' }))
    } finally {
      vi.useRealTimers()
    }
  })

  it('si el campo ya se ve entero no desplaza: solo pone el foco', () => {
    render(
      <form data-testid="f">
        <input aria-label="Nombre" aria-invalid="true" />
      </form>,
    )
    const nombre = screen.getByRole('textbox', { name: 'Nombre' })
    vi.spyOn(nombre, 'getBoundingClientRect').mockReturnValue({ top: 200, bottom: 248, height: 48, left: 0, right: 300, width: 300, x: 0, y: 200, toJSON: () => ({}) })
    irAlPrimerError(screen.getByTestId('f'))
    expect(desplazados).toEqual([])
    expect(document.activeElement).toBe(nombre)
  })

  it('también llega a un destino sin control marcado con data-invalido (un código fijo)', () => {
    movimientoReducido(true)
    render(
      <form data-testid="f">
        <p tabIndex={-1} data-invalido="true">
          AC-0001
        </p>
        <input aria-label="Nombre" aria-invalid="true" />
      </form>,
    )
    irAlPrimerError(screen.getByTestId('f'))
    expect(document.activeElement).toBe(screen.getByText('AC-0001'))
  })

  it('sin campos con error no hace nada', () => {
    render(
      <form data-testid="f">
        <input aria-label="Nombre" aria-invalid="false" />
      </form>,
    )
    const antes = document.activeElement
    expect(irAlPrimerError(screen.getByTestId('f'))).toBeNull()
    expect(document.activeElement).toBe(antes)
    expect(desplazados).toEqual([])
    expect(irAlPrimerError(null)).toBeNull()
  })

  it('con prefers-reduced-motion el desplazamiento es inmediato', () => {
    movimientoReducido(true)
    render(
      <form data-testid="f">
        <input aria-label="Nombre" aria-invalid="true" />
      </form>,
    )
    irAlPrimerError(screen.getByTestId('f'))
    expect(desplazados[0].opciones).toEqual({ block: 'center', behavior: 'auto' })
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Nombre' }))
  })

  it('abre el panel plegado que contiene el error y después lleva el foco', async () => {
    render(
      <form data-testid="f">
        <input aria-label="Nombre" />
        <Panel titulo="Más datos" plegable montarCerrado>
          <input aria-label="Fecha" aria-invalid="true" />
        </Panel>
      </form>,
    )
    const boton = screen.getByRole('button', { name: 'Más datos' })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    irAlPrimerError(screen.getByTestId('f'))
    await waitFor(() => expect(boton.getAttribute('aria-expanded')).toBe('true'))
    const fecha = screen.getByRole('textbox', { name: 'Fecha' })
    // Desplazamiento suave: el foco espera a `scrollend` (que jsdom no emite; se emite aquí).
    await waitFor(() => expect(desplazados).toEqual([{ el: fecha, opciones: { block: 'center', behavior: 'smooth' } }]))
    expect(document.activeElement).not.toBe(fecha)
    act(() => {
      document.dispatchEvent(new Event('scrollend'))
    })
    expect(document.activeElement).toBe(fecha)
  })

  it('con movimiento reducido abre el panel plegado y lleva el foco sin esperar', async () => {
    movimientoReducido(true)
    render(
      <form data-testid="f">
        <Panel titulo="Más datos" plegable montarCerrado>
          <input aria-label="Fecha" aria-invalid="true" />
        </Panel>
      </form>,
    )
    irAlPrimerError(screen.getByTestId('f'))
    const fecha = await screen.findByRole('textbox', { name: 'Fecha' })
    await waitFor(() => expect(desplazados).toEqual([{ el: fecha, opciones: { block: 'center', behavior: 'auto' } }]))
    expect(document.activeElement).toBe(fecha)
  })

  for (const [accion, hacer] of [
    ['enfoca otro campo', (el: HTMLElement) => el.focus()],
    ['toca otro campo', (el: HTMLElement) => fireEvent.pointerDown(el)],
  ] as const) {
    it(`si la persona ${accion} mientras se desplaza, no le quita el foco`, () => {
      vi.useFakeTimers()
      try {
        render(
          <form data-testid="f">
            <input aria-label="Nombre" aria-invalid="true" />
            <input aria-label="Marca" />
          </form>,
        )
        const nombre = screen.getByRole('textbox', { name: 'Nombre' })
        const marca = screen.getByRole('textbox', { name: 'Marca' })
        irAlPrimerError(screen.getByTestId('f'))
        act(() => hacer(marca))
        const enfocadoAntes = document.activeElement
        document.dispatchEvent(new Event('scrollend'))
        vi.advanceTimersByTime(ESPERA_DESPLAZAMIENTO_MS)
        expect(document.activeElement).toBe(enfocadoAntes)
        expect(document.activeElement).not.toBe(nombre)
        expect(vi.getTimerCount()).toBe(0)
      } finally {
        vi.useRealTimers()
      }
    })
  }

  it('el orden del DOM manda: un error antes del panel plegado no lo abre', () => {
    movimientoReducido(true)
    render(
      <form data-testid="f">
        <input aria-label="Nombre" aria-invalid="true" />
        <Panel titulo="Más datos" plegable montarCerrado>
          <input aria-label="Fecha" aria-invalid="true" />
        </Panel>
      </form>,
    )
    irAlPrimerError(screen.getByTestId('f'))
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Nombre' }))
    expect(screen.getByRole('button', { name: 'Más datos' }).getAttribute('aria-expanded')).toBe('false')
  })
})

function Formulario() {
  const ref = useRef<HTMLFormElement>(null)
  const [intento, setIntento] = useState(0)
  const [valor, setValor] = useState('')
  useIrAlPrimerError(ref, intento)
  return (
    <form ref={ref}>
      <input aria-label="Nombre" aria-invalid="true" />
      <input aria-label="Precio" aria-invalid="true" value={valor} onChange={(e) => setValor(e.target.value)} />
      <button type="button" onClick={() => setIntento((i) => i + 1)}>
        Guardar
      </button>
    </form>
  )
}

describe('useIrAlPrimerError', () => {
  it('al desmontar con un foco pendiente no deja temporizador ni escuchas', () => {
    vi.useFakeTimers()
    const quitadas: string[] = []
    const quitar = document.removeEventListener.bind(document)
    vi.spyOn(document, 'removeEventListener').mockImplementation((tipo, escucha, opciones) => {
      quitadas.push(tipo)
      quitar(tipo, escucha, opciones)
    })
    try {
      const { unmount } = render(<Formulario />)
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(desplazados).toHaveLength(1)
      expect(vi.getTimerCount()).toBe(1)
      unmount()
      expect(vi.getTimerCount()).toBe(0)
      expect(quitadas).toContain('scrollend')
      // Un `scrollend` tardío ya no hace nada.
      const antes = document.activeElement
      document.dispatchEvent(new Event('scrollend'))
      expect(document.activeElement).toBe(antes)
    } finally {
      vi.useRealTimers()
    }
  })

  it('se mueve solo al intentar guardar, no al abrir ni al escribir', () => {
    movimientoReducido(true)
    render(<Formulario />)
    expect(desplazados).toEqual([])
    const nombre = screen.getByRole('textbox', { name: 'Nombre' })
    const precio = screen.getByRole('textbox', { name: 'Precio' })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(document.activeElement).toBe(nombre)
    precio.focus()
    fireEvent.change(precio, { target: { value: '120' } })
    expect(document.activeElement).toBe(precio)
    expect(desplazados).toHaveLength(1)
    // Cada intento vuelve a llevar al primer error.
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(document.activeElement).toBe(nombre)
  })
})
