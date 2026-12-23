import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { esCampoDeTexto, useTecladoAbierto } from './use-teclado-abierto'

// Spec 022, T8 (D7, req. 21): el teclado cuenta como abierto solo con foco en un campo de
// texto Y el viewport visible encogido; sin visualViewport, nunca.

function simularViewport() {
  const oyentes = new Set<() => void>()
  const vv = {
    height: 667,
    scale: 1,
    addEventListener: (_: string, f: () => void) => oyentes.add(f),
    removeEventListener: (_: string, f: () => void) => oyentes.delete(f),
  }
  vi.stubGlobal('visualViewport', vv)
  vi.stubGlobal('innerHeight', 667)
  return (cambio: Partial<typeof vv>) =>
    act(() => {
      Object.assign(vv, cambio)
      oyentes.forEach((f) => f())
    })
}

function campo(tipo = 'text') {
  const input = document.createElement('input')
  input.type = tipo
  document.body.append(input)
  return input
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('useTecladoAbierto', () => {
  it('con foco en un campo de texto y el viewport encogido, está abierto; sin foco, no', async () => {
    const viewport = simularViewport()
    const { result } = renderHook(() => useTecladoAbierto())
    const input = campo()
    act(() => input.focus())
    expect(result.current).toBe(false)
    await viewport({ height: 360 })
    expect(result.current).toBe(true)
    act(() => input.blur())
    expect(result.current).toBe(false)
  })

  it('el zoom con dos dedos no cuenta como teclado', async () => {
    const viewport = simularViewport()
    const { result } = renderHook(() => useTecladoAbierto())
    act(() => campo().focus())
    await viewport({ height: 333.5, scale: 2 })
    expect(result.current).toBe(false)
  })

  it('una casilla o un botón con foco no abren teclado', async () => {
    const viewport = simularViewport()
    const { result } = renderHook(() => useTecladoAbierto())
    act(() => campo('checkbox').focus())
    await viewport({ height: 360 })
    expect(result.current).toBe(false)
  })

  it('sin visualViewport nunca se da por abierto', () => {
    vi.stubGlobal('visualViewport', undefined)
    const { result } = renderHook(() => useTecladoAbierto())
    act(() => campo().focus())
    expect(result.current).toBe(false)
  })
})

describe('esCampoDeTexto', () => {
  it('texto, número y área sí; botón, casilla, archivo, solo lectura o deshabilitado no', () => {
    expect(esCampoDeTexto(campo('text'))).toBe(true)
    expect(esCampoDeTexto(campo('search'))).toBe(true)
    expect(esCampoDeTexto(document.createElement('textarea'))).toBe(true)
    for (const tipo of ['button', 'checkbox', 'file', 'submit']) expect(esCampoDeTexto(campo(tipo))).toBe(false)
    const soloLectura = campo()
    soloLectura.readOnly = true
    expect(esCampoDeTexto(soloLectura)).toBe(false)
    expect(esCampoDeTexto(document.createElement('button'))).toBe(false)
    expect(esCampoDeTexto(null)).toBe(false)
  })
})
