import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import type { RespuestaAsistente } from '@/lib/asistente'
import { routes } from '@/router'
import { catalogoDemo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { errorApi, json, simularSesion } from '@/test/sesion'

// Spec 033: el chat con el asistente en la cabecera.

// Como en Chrome reciente: devuelve una promesa.
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn(() => Promise.resolve()) as unknown as typeof Element.prototype.scrollIntoView
})
afterEach(cleanup)

const PROPUESTA = { tipo: 'reporte' as const, activo_id: '00000000-0000-4000-8000-000000000501', codigo: 'BD-100', nombre: 'Autoclave', descripcion: 'Bota agua' }

function abrir(respuestas: (RespuestaAsistente | Response)[], { rol = 'admin' as Rol, estado = json(200, { disponible: true }) } = {}) {
  simularAncho({ movil: false })
  const catalogo = catalogoDemo(rol)
  const f = simularSesion(rol, (url, init) => {
    if (url === '/agente/estado') return estado
    if (url === '/agente/mensajes') {
      const r = respuestas.shift()!
      return r instanceof Response ? r : json(200, r)
    }
    if (url === '/api/reportes' && init.method === 'POST') return json(201, { reporte: {} })
    return catalogo.manejador(url, init)
  })
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/activos'] })} />)
  const cuerpos = (ruta: string) => f.mock.calls.filter(([u, i]) => String(u) === ruta && i?.method === 'POST').map(([, i]) => JSON.parse(String(i!.body)) as Record<string, unknown>)
  return { f, cuerpos }
}
const abrirPanel = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Tavo, asistente con IA' }))
  return screen.findByRole('dialog', { name: 'Tavo' })
}
function escribir(panel: HTMLElement, texto: string) {
  const campo = within(panel).getByRole('textbox', { name: 'Escribe tu mensaje' })
  fireEvent.change(campo, { target: { value: texto } })
  fireEvent.keyDown(campo, { key: 'Enter' })
}

describe('Asistente', () => {
  it('pregunta con toda la conversación y enlaza los activos', async () => {
    const { cuerpos } = abrir([
      { texto: 'La Autoclave (BD-100) está en Box 2.', propuesta: null, gesto: 'listo', activos: [{ codigo: 'BD-100', nombre: 'Autoclave' }] },
      { texto: 'Está activa.', propuesta: null, gesto: 'hola', activos: [] },
    ])
    const panel = await abrirPanel()
    escribir(panel, '¿dónde está la autoclave?')
    expect(await within(panel).findByText('La Autoclave (BD-100) está en Box 2.')).toBeTruthy()
    expect(panel.querySelector('li [data-gesto]')?.getAttribute('data-gesto')).toBe('listo')
    expect(within(panel).getByRole('link', { name: /Autoclave/ }).getAttribute('href')).toBe('/app/activos/BD-100')
    escribir(panel, '¿y funciona?')
    expect(await within(panel).findByText('Está activa.')).toBeTruthy()
    expect(cuerpos('/agente/mensajes')[1]).toEqual({
      mensajes: [
        { rol: 'persona', texto: '¿dónde está la autoclave?' },
        { rol: 'asistente', texto: 'La Autoclave (BD-100) está en Box 2.' },
        { rol: 'persona', texto: '¿y funciona?' },
      ],
    })
  })

  it('un reporte solo se envía al confirmarlo', async () => {
    const { cuerpos } = abrir([{ texto: 'Revisa y envía.', propuesta: PROPUESTA, gesto: 'hola', activos: [] }], { rol: 'contador' })
    const panel = await abrirPanel()
    escribir(panel, 'la autoclave bota agua')
    const enviar = await within(panel).findByRole('button', { name: 'Enviar reporte' })
    expect(cuerpos('/api/reportes')).toHaveLength(0)
    fireEvent.click(enviar)
    expect(await within(panel).findByText('Reporte enviado')).toBeTruthy()
    expect(cuerpos('/api/reportes')[0]).toMatchObject({ activo_id: PROPUESTA.activo_id, descripcion: 'Bota agua' })
  })

  it('si falla, se puede reintentar sin escribir de nuevo', async () => {
    const { cuerpos } = abrir([errorApi(502, 'asistente_sin_respuesta', 'El asistente no pudo responder. Inténtalo de nuevo.'), { texto: 'Ahora sí.', propuesta: null, gesto: 'hola', activos: [] }])
    const panel = await abrirPanel()
    escribir(panel, 'hola')
    fireEvent.click(await within(panel).findByRole('button', { name: 'Reintentar' }))
    expect(await within(panel).findByText('Ahora sí.')).toBeTruthy()
    expect(cuerpos('/agente/mensajes')[1]).toEqual(cuerpos('/agente/mensajes')[0])
  })

  it('la conversación sigue al cerrar y volver a abrir', async () => {
    abrir([{ texto: 'Hola, Ana.', propuesta: null, gesto: 'hola', activos: [] }])
    const panel = await abrirPanel()
    escribir(panel, 'hola')
    await within(panel).findByText('Hola, Ana.')
    fireEvent.click(within(panel).getByRole('button', { name: 'Cerrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(await abrirPanel()).getByText('Hola, Ana.')).toBeTruthy()
  })

  it.each([
    ['está apagado', json(200, { disponible: false })],
    ['no está desplegado (responde la página)', new Response('<!doctype html>', { status: 200 })],
  ])('sin botón si %s', async (_, estado) => {
    const { f } = abrir([], { estado })
    await waitFor(() => expect(f.mock.calls.some(([u]) => String(u) === '/agente/estado')).toBe(true))
    await screen.findByRole('navigation', { name: 'Navegación principal' })
    expect(screen.queryByRole('button', { name: 'Tavo, asistente con IA' })).toBeNull()
  })
})
