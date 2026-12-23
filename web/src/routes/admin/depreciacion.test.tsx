import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import type { Activo } from '@/lib/activos'
import type { Rol } from '@/lib/api/cliente'
import { routes } from '@/router'
import { catalogoDemo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { simularSesion } from '@/test/sesion'

// Spec 028: «Valor hoy» en la ficha y la vida útil propia de un activo.

afterEach(cleanup)

function abrir(depreciacion: Activo['depreciacion'], { rol = 'admin' as Rol } = {}) {
  simularAncho({ movil: false })
  const catalogo = catalogoDemo(rol)
  catalogo.activos[0].depreciacion = depreciacion
  simularSesion(rol, catalogo.manejador)
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/activos/000215'] })} />)
  return { catalogo }
}
const compra = () => screen.findByRole('region', { name: 'Compra' })
const texto = (el: HTMLElement) => (el.textContent ?? '').replace(/\s/g, ' ')

describe('depreciación en la ficha', () => {
  it('muestra el valor de hoy y de dónde sale la vida útil', async () => {
    abrir({ vida_util_anios: 5, origen: 'categoria', valor_hoy: '1112000.00', falta: null })
    const seccion = texto(await compra())
    expect(seccion).toContain('Valor hoy$ 1.112.000,00')
    expect(seccion).toContain('5 años (de su categoría)')
    expect(seccion).toContain('no la contabilidad')
  })

  it('si falta la fecha lo dice en lugar de inventar un valor', async () => {
    abrir({ vida_util_anios: 1, origen: 'activo', valor_hoy: null, falta: 'fecha_compra' })
    const seccion = texto(await compra())
    expect(seccion).toContain('Valor hoyFalta la fecha de compra')
    expect(seccion).toContain('1 año (propia)')
  })

  it('sin configurar no aparece, y al contador tampoco aunque llegara', async () => {
    abrir(null)
    expect(texto(await compra())).not.toContain('Valor hoy')
    cleanup()
    abrir({ vida_util_anios: 5, origen: 'categoria', valor_hoy: '1.00', falta: null }, { rol: 'contador' })
    expect(texto(await compra())).not.toMatch(/Valor hoy|Vida útil/)
  })

  it('el admin le pone una vida útil propia; una inválida no se envía', async () => {
    const { catalogo } = abrir(null)
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }))
    const dialogo = await screen.findByRole('dialog', { name: 'Editar activo' })
    const vida = within(dialogo).getByLabelText('Vida útil en años')
    const guardar = () => fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    fireEvent.change(vida, { target: { value: '99' } })
    guardar()
    expect(await within(dialogo).findByText(/de 1 a 50/)).toBeTruthy()
    fireEvent.change(vida, { target: { value: '3' } })
    guardar()
    await waitFor(() => expect(catalogo.activos[0].vida_util_anios).toBe(3))
  })
})
