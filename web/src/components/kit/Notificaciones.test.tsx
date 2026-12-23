import { act, cleanup, render, screen } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { simularAncho } from '@/test/matchMedia'

import { Notificaciones } from './Notificaciones'

// Spec 016, T4 (R2, R7): las pantallas montan los avisos flotantes (toasts) desde el
// kit, no desde components/ui/sonner. Misma superficie que un menú (popover).

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
})

describe('Notificaciones', () => {
  it('muestra los avisos flotantes en la región de notificaciones', async () => {
    render(<Notificaciones posicion="top-center" />)
    const region = document.querySelector('[data-kit=notificaciones]')
    expect(region).toBeTruthy()
    act(() => {
      toast.success('Activo guardado')
    })
    expect(await screen.findByText('Activo guardado')).toBeTruthy()
  })

  it('por defecto aparece abajo a la derecha (escritorio de administración)', async () => {
    render(<Notificaciones />)
    act(() => {
      toast('Exportación lista')
    })
    await screen.findByText('Exportación lista')
    const lista = document.querySelector('[data-sonner-toaster]')
    expect(lista?.getAttribute('data-y-position')).toBe('bottom')
    expect(lista?.getAttribute('data-x-position')).toBe('right')
  })

  // Spec 022, T6 (req. 15): en el teléfono la barra de acciones fija ocupa el borde de abajo
  // y el teclado sube desde ahí: `posicionMovil` (p. ej. arriba al centro) solo cambia el
  // teléfono; el escritorio sigue en `posicion`.
  it('en el teléfono usa `posicionMovil`; en el escritorio, `posicion`', async () => {
    simularAncho({ movil: true })
    render(<Notificaciones posicion="bottom-right" posicionMovil="top-center" />)
    act(() => {
      toast('Activo creado')
    })
    await screen.findByText('Activo creado')
    const lista = document.querySelector('[data-sonner-toaster]')
    expect(lista?.getAttribute('data-y-position')).toBe('top')
    expect(lista?.getAttribute('data-x-position')).toBe('center')
    cleanup()
    simularAncho({ movil: false })
    render(<Notificaciones posicion="bottom-right" posicionMovil="top-center" />)
    act(() => {
      toast('Exportación lista')
    })
    await screen.findByText('Exportación lista')
    expect(document.querySelector('[data-sonner-toaster]')?.getAttribute('data-y-position')).toBe('bottom')
  })

  it('la región de avisos se nombra en español', async () => {
    render(<Notificaciones />)
    act(() => {
      toast('Hola')
    })
    await screen.findByText('Hola')
    expect(document.querySelector('section[aria-live]')?.getAttribute('aria-label')).toMatch(/^Avisos/)
  })
})
