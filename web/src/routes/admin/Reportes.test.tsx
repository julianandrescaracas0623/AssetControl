import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import type { Reporte } from '@/lib/reportes'
import { routes } from '@/router'
import { activoDe, catalogoDemo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { errorApi, json, simularSesion } from '@/test/sesion'

// Spec 032: reportar un daño desde la ficha y atenderlo en la bandeja.

afterEach(cleanup)

const ID = '00000000-0000-4000-8000-000000000401'
const REPORTE: Reporte = {
  id: '00000000-0000-4000-8000-000000000402', descripcion: 'No enciende', canal: 'web', estado: 'abierto', respuesta: null, con_foto: false,
  creado_por: 'Luis', creado_en: '2026-12-22T15:00:00Z', atendido_por: null, atendido_en: null,
  activo: { id: ID, codigo: 'R-1', nombre: 'Autoclave', estado: 'activo', ubicacion: 'Box 1' },
}

function abrir(path: string, { rol = 'admin' as Rol, yaCerrado = false, fotoFalla = false } = {}) {
  simularAncho({ movil: false })
  const catalogo = catalogoDemo(rol)
  catalogo.activos.push(activoDe({ id: ID, codigo: 'R-1', nombre: 'Autoclave' }, { categoria: catalogo.categorias[1], ubicacion: catalogo.ubicaciones[1] }))
  let reportes = [REPORTE]
  const f = simularSesion(rol, (url, init) => {
    const metodo = init.method ?? 'GET'
    if (url.startsWith('/api/reportes?')) {
      const abiertos = reportes.filter((r) => r.estado === 'abierto')
      return json(200, { abiertos: abiertos.length, reportes: url.includes('abiertos') ? abiertos : reportes.filter((r) => r.estado !== 'abierto') })
    }
    if (url === `/api/reportes/activos/${ID}`) return json(200, { reportes })
    if (url === '/api/reportes' && metodo === 'POST') {
      const cuerpo = JSON.parse(String(init.body)) as { id: string; descripcion: string }
      reportes = [{ ...REPORTE, id: cuerpo.id, descripcion: cuerpo.descripcion }, ...reportes]
      return json(201, { reporte: reportes[0] })
    }
    if (url.endsWith('/foto') && metodo === 'PUT') return fotoFalla ? errorApi(503, 'fotos_no_disponibles', 'Sin almacén.') : json(200, { reporte: reportes[0] })
    if (metodo === 'PATCH' && url.startsWith('/api/reportes/')) {
      const cambio = JSON.parse(String(init.body)) as Pick<Reporte, 'estado' | 'respuesta'>
      reportes = reportes.map((r) => ({ ...r, ...cambio, atendido_por: 'Ana', atendido_en: '2026-12-23T15:00:00Z' }))
      return yaCerrado ? errorApi(409, 'reporte_cerrado', 'Alguien ya cerró este reporte.') : json(200, { reporte: reportes[0] })
    }
    return catalogo.manejador(url, init)
  })
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
  const enviado = (metodo: string) => f.mock.calls.filter(([u, i]) => String(u).startsWith('/api/reportes') && i?.method === metodo).map(([, i]) => i!.body)
  return { f, enviado }
}

describe('/app/reportes', () => {
  it('lista los abiertos y marca uno resuelto con lo que se hizo', async () => {
    const { enviado } = abrir('/app/reportes')
    expect(await screen.findByText('No enciende')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Autoclave' }).getAttribute('href')).toBe('/app/activos/R-1')
    fireEvent.click(screen.getByRole('button', { name: 'Marcar resuelto el reporte de Autoclave' }))
    const dialogo = await screen.findByRole('dialog')
    fireEvent.change(within(dialogo).getByRole('textbox', { name: 'Qué se hizo' }), { target: { value: ' Se cambió el fusible ' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Marcar resuelto' }))
    expect(await screen.findByText('Nada por atender')).toBeTruthy()
    expect(JSON.parse(String(enviado('PATCH')[0]))).toEqual({ estado: 'resuelto', respuesta: 'Se cambió el fusible' })
  })

  it('si otro ya lo cerró, lo dice', async () => {
    abrir('/app/reportes', { yaCerrado: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar el reporte de Autoclave' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Descartar' }))
    expect(await screen.findByText('Alguien ya cerró este reporte.')).toBeTruthy()
    expect(await screen.findByText('Nada por atender')).toBeTruthy()
  })

  it('el contador no entra', async () => {
    const { f } = abrir('/app/reportes', { rol: 'contador' })
    await waitFor(() => expect(f.mock.calls.length).toBeGreaterThan(0))
    expect(screen.queryByRole('heading', { name: 'Daños reportados' })).toBeNull()
  })
})

describe('en la ficha', () => {
  it('el contador reporta con foto y ve su reporte, sin poder cerrarlo', async () => {
    const { enviado } = abrir('/app/activos/R-1', { rol: 'contador' })
    const seccion = await screen.findByRole('region', { name: 'Daños' })
    fireEvent.click(await within(seccion).findByRole('button', { name: 'Reportar un daño' }))
    const dialogo = await screen.findByRole('dialog')
    const enviar = within(dialogo).getByRole('button', { name: 'Enviar reporte' })
    fireEvent.click(enviar)
    expect(await within(dialogo).findByText('Cuenta qué le pasa')).toBeTruthy()
    fireEvent.change(within(dialogo).getByRole('textbox', { name: /^Qué le pasa/ }), { target: { value: 'Gotea agua' } })
    fireEvent.change(within(dialogo).getByTestId('entrada-foto'), { target: { files: [new File(['x'], 'd.jpg', { type: 'image/jpeg' })] } })
    fireEvent.click(enviar)
    expect(await within(seccion).findByText('Gotea agua')).toBeTruthy()
    const cuerpo = JSON.parse(String(enviado('POST')[0]))
    expect(cuerpo).toMatchObject({ activo_id: ID, descripcion: 'Gotea agua' })
    expect(enviado('PUT')).toHaveLength(1)
    expect(within(seccion).queryByRole('button', { name: /resuelto/ })).toBeNull()
  })

  it('si solo falla la foto, dice que el reporte se envió', async () => {
    abrir('/app/activos/R-1', { fotoFalla: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Reportar un daño' }))
    const dialogo = await screen.findByRole('dialog')
    fireEvent.change(within(dialogo).getByRole('textbox', { name: /^Qué le pasa/ }), { target: { value: 'Gotea agua' } })
    fireEvent.change(within(dialogo).getByTestId('entrada-foto'), { target: { files: [new File(['x'], 'd.jpg', { type: 'image/jpeg' })] } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Enviar reporte' }))
    expect(await screen.findByText(/^El reporte se envió, pero sin la foto/)).toBeTruthy()
  })
})
