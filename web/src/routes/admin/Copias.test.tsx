import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import { type Copias, formatPeso } from '@/lib/copias'
import * as descarga from '@/lib/descarga'
import { routes } from '@/router'
import { simularAncho } from '@/test/matchMedia'
import { errorApi, json, simularSesion } from '@/test/sesion'

// Spec 030: Ajustes › Copias de seguridad.

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const COPIA = { id: '00000000-0000-4000-8000-000000000001', origen: 'automatica' as const, creada_en: '2026-12-23T05:03:00Z', creada_por: null, bytes: 48213, activos: 214 }
const BASE: Copias = { configuracion: { frecuencia: 'diaria', conservar: 30 }, guardada_aparte: false, atrasada: false, copias: [COPIA] }

function abrir(inicial: Partial<Copias> = {}, { rol = 'admin' as Rol, fallo = false } = {}) {
  simularAncho({ movil: false })
  let datos = { ...BASE, ...inicial }
  const f = simularSesion(rol, (url, init) => {
    if (!url.startsWith('/api/copias')) return undefined
    if (fallo) return errorApi(503, 'copias_no_disponibles', 'Las copias de seguridad no están configuradas.')
    if (url.endsWith('/archivo')) {
      return new Response('PK', { status: 200, headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="copia.zip"' } })
    }
    if (init?.method === 'POST') {
      datos = { ...datos, copias: [{ ...COPIA, id: COPIA.id.replace(/1$/, '2'), origen: 'manual', creada_por: 'Ana', activos: 1 }, ...datos.copias] }
      return json(201, datos)
    }
    if (init?.method === 'PUT') datos = { ...datos, configuracion: JSON.parse(String(init.body)) }
    return json(200, datos)
  })
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/copias'] })} />)
  return { f }
}

describe('/app/copias', () => {
  it('muestra las copias, qué llevan y que conviene descargar una', async () => {
    abrir()
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'Automática · 214 activos · 47,1 KB')).toBeTruthy()
    expect(screen.getByText('Descarga una de vez en cuando')).toBeTruthy()
    expect(screen.queryByText('Las copias automáticas no están saliendo')).toBeNull()
    expect(screen.queryByText('Datos ficticios', { exact: false })).toBeNull()
  })

  it('hace una a mano y queda en la lista', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Hacer una copia ahora' }))
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'A mano, Ana · 1 activo · 47,1 KB')).toBeTruthy()
  })

  it('descarga con el nombre del servidor', async () => {
    const entregar = vi.spyOn(descarga, 'entregarConAviso').mockResolvedValue('descargado')
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: /^Descargar la copia del/ }))
    await waitFor(() => expect(entregar).toHaveBeenCalledWith(expect.objectContaining({ nombre: 'copia.zip' })))
  })

  it('cambia la configuración y avisa al apagarlas', async () => {
    const { f } = abrir()
    const guardar = await screen.findByRole('button', { name: 'Guardar' })
    expect(guardar).toHaveProperty('disabled', true)
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Cada cuánto' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'No hacer automáticas' }))
    expect(await screen.findByText('Solo tendrás las copias que hagas a mano.')).toBeTruthy()
    fireEvent.click(guardar)
    await waitFor(() => {
      const put = f.mock.calls.find(([, i]) => i?.method === 'PUT')
      expect(JSON.parse(String(put?.[1]?.body))).toEqual({ frecuencia: 'apagada', conservar: 30 })
    })
  })

  it('avisa fuerte si van atrasadas y no pide descargar si están aparte', async () => {
    abrir({ atrasada: true, guardada_aparte: true })
    expect(await screen.findByText('Las copias automáticas no están saliendo')).toBeTruthy()
    expect(screen.queryByText('Descarga una de vez en cuando')).toBeNull()
  })

  it('sin copias dice que la primera sale sola', async () => {
    abrir({ copias: [] })
    expect(await screen.findByText('Todavía no hay copias')).toBeTruthy()
  })

  it('si no están configuradas lo dice y no ofrece hacer una', async () => {
    abrir({}, { fallo: true })
    expect(await screen.findByText('Las copias de seguridad no están configuradas.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Hacer una copia ahora' })).toBeNull()
  })

  it('el contador no entra', async () => {
    const { f } = abrir({}, { rol: 'contador' })
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Copias de seguridad' })).toBeNull())
    expect(f.mock.calls.some(([url]) => String(url).startsWith('/api/copias'))).toBe(false)
  })
})

it.each([
  [10, '0,1 KB'],
  [48213, '47,1 KB'],
  [3_250_000, '3,1 MB'],
])('%s bytes → %s', (bytes, texto) => expect(formatPeso(bytes)).toBe(texto))
