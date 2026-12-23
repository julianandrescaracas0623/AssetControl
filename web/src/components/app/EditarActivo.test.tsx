import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import { routes } from '@/router'
import { catalogoDemo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { simularSesion } from '@/test/sesion'

// Spec 022, T4 (req. 6a; P-022-1 = a): la edición usa las mismas sugerencias que el alta, así
// que tampoco ofrece «No aplica» en marca ni en modelo. Es un filtro de presentación: la
// petición es la misma y el servidor no cambia. Nombre y subtipo no se filtran.

afterEach(cleanup)

const LISTA = ['No aplica', 'NO APLICA', ' no  aplicá ', 'Samsung', 'No aplica a garantía']

function abrir() {
  const catalogo = catalogoDemo('admin')
  const valores: Record<string, string[]> = { marca: LISTA, modelo: LISTA, nombre: ['No aplica', 'Silla'], subtipo: ['No aplica', 'Silla'] }
  simularAncho({ movil: false })
  const f = simularSesion('admin', (url, init) => {
    const [ruta, consulta = ''] = url.split('?')
    const propios = valores[new URLSearchParams(consulta).get('campo') ?? '']
    if (ruta === '/api/activos/sugerencias' && propios) return Response.json({ valores: propios })
    return catalogo.manejador(url, init)
  })
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/admin/activos/000123'] })} />)
  return f
}

const opcionesDe = (campo: HTMLElement) => [...document.getElementById(campo.getAttribute('list')!)!.querySelectorAll('option')].map((o) => o.value)

describe('EditarActivo: sugerencias sin «No aplica» (022-T4, req. 6a)', () => {
  it('marca y modelo descartan «No aplica» entero; nombre y subtipo lo muestran', async () => {
    const f = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }))
    const dialogo = await screen.findByRole('dialog', { name: 'Editar activo' })
    for (const nombre of ['Marca', 'Modelo']) {
      const campo = within(dialogo).getByRole('combobox', { name: nombre })
      fireEvent.focus(campo)
      await waitFor(() => expect(opcionesDe(campo)).toEqual(['Samsung', 'No aplica a garantía']))
    }
    for (const nombre of [/Nombre/, /Subtipo/]) {
      const campo = within(dialogo).getByRole('combobox', { name: nombre })
      fireEvent.focus(campo)
      await waitFor(() => expect(opcionesDe(campo)).toContain('No aplica'))
    }
    const pedidas = f.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/activos/sugerencias'))
    expect(pedidas).toHaveLength(4)
    // La edición no tiene el control «No aplica» (es del alta).
    expect(within(dialogo).queryByRole('button', { name: /no aplica/i })).toBeNull()
  })
})
