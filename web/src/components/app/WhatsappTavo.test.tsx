import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import type { VinculoWhatsapp } from '@/lib/whatsapp'
import { numeroLegible } from '@/lib/whatsapp'
import { routes } from '@/router'
import { catalogoDemo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { json, simularSesion } from '@/test/sesion'

// Spec 035: vincular el WhatsApp desde el menú de la cuenta.

afterEach(cleanup)

const NUMERO = '573001112233'
const CODIGO = { codigo: 'TAVO-ABCD-EFGH', expira_en: '2026-12-24T10:10:00Z', enlace: `https://wa.me/${NUMERO}?text=Hola` }

function abrir(estado: VinculoWhatsapp, { rol = 'admin' as Rol, ruta = '/app/activos' } = {}) {
  simularAncho({ movil: false })
  const catalogo = catalogoDemo(rol)
  const vinculo = { ...estado }
  const f = simularSesion(rol, (url, init) => {
    if (url === '/api/whatsapp/vinculo' && init.method === 'POST') {
      vinculo.pendiente = true
      return json(201, CODIGO)
    }
    if (url === '/api/whatsapp/vinculo' && init.method === 'DELETE') {
      vinculo.vinculado = null
      return new Response(null, { status: 204 })
    }
    if (url === '/api/whatsapp/vinculo') return json(200, vinculo)
    if (url === '/agente/estado') return json(200, { disponible: false })
    return catalogo.manejador(url, init)
  })
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [ruta] })} />)
  return { f, vinculo }
}

async function abrirDialogo() {
  fireEvent.pointerDown(await screen.findByRole('button', { name: /Menú de usuario/ }), { button: 0, ctrlKey: false })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Tavo en WhatsApp' }))
  return screen.findByRole('dialog', { name: 'Tavo en WhatsApp' })
}

describe('Tavo en WhatsApp', () => {
  it('pide un código y muestra el enlace que abre WhatsApp', async () => {
    abrir({ disponible: true, numero: NUMERO, vinculado: null, pendiente: false })
    const dialogo = await abrirDialogo()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Vincular mi WhatsApp' }))
    expect(await within(dialogo).findByText('TAVO-ABCD-EFGH')).toBeTruthy()
    expect(within(dialogo).getByRole('link', { name: 'Abrir WhatsApp' }).getAttribute('href')).toBe(CODIGO.enlace)
    expect(within(dialogo).getByText(/\+57 300 111 2233/)).toBeTruthy()
  })

  it('vinculado: muestra el final del número y desvincula', async () => {
    const { f } = abrir({ disponible: true, numero: NUMERO, vinculado: { telefono_final: '5566', desde: '2026-12-20T15:00:00Z' }, pendiente: false })
    const dialogo = await abrirDialogo()
    expect(within(dialogo).getByText('Vinculado al número terminado en 5566')).toBeTruthy()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Desvincular' }))
    expect(await within(dialogo).findByRole('button', { name: 'Vincular mi WhatsApp' })).toBeTruthy()
    expect(f.mock.calls.some(([u, i]) => String(u) === '/api/whatsapp/vinculo' && i?.method === 'DELETE')).toBe(true)
  })

  it('sin el canal en la empresa, la opción no aparece', async () => {
    abrir({ disponible: false })
    fireEvent.pointerDown(await screen.findByRole('button', { name: /Menú de usuario/ }), { button: 0, ctrlKey: false })
    expect(await screen.findByRole('menuitem', { name: 'Cerrar sesión' })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Tavo en WhatsApp' })).toBeNull()
  })

  it('número legible', () => {
    expect(numeroLegible('573001112233')).toBe('+57 300 111 2233')
    expect(numeroLegible('14155550100')).toBe('+14155550100')
  })
})
