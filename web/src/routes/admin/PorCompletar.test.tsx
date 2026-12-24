import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import { aFecha, leer } from '@/lib/porCompletar'
import { routes } from '@/router'
import { activoDe, catalogoDemo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { errorApi, simularSesion } from '@/test/sesion'

// Spec 029: bandeja «Por completar».

afterEach(cleanup)

const id = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`

function abrir(path = '/app/por-completar', { rol = 'admin' as Rol, sillas = 3 } = {}) {
  simularAncho({ movil: false })
  const catalogo = catalogoDemo(rol)
  for (let i = 1; i <= sillas; i++) {
    catalogo.activos.push(
      activoDe({ id: id(i), codigo: `S-${i}`, nombre: 'Silla', precio_compra: '0.00' }, { categoria: catalogo.categorias[1], ubicacion: catalogo.ubicaciones[1] }),
    )
  }
  const f = simularSesion(rol, catalogo.manejador)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  const enviados = () => f.mock.calls.filter(([, i]) => i?.method === 'PATCH').map(([, i]) => JSON.parse(String(i?.body)))
  const silla = (n: number) => catalogo.activos.find((a) => a.id === id(n))!
  return { catalogo, router, enviados, silla }
}
const celda = (dato: string, codigo: string) => screen.findByRole<HTMLInputElement>('textbox', { name: `${dato} de Silla ${codigo}` })
const escribir = (campo: HTMLElement, value: string) => fireEvent.change(campo, { target: { value } })

describe('lo que se escribe', () => {
  const hoy = new Date(2026, 11, 23)
  it.each([
    ['2022-06-15', '2022-06-15'],
    ['2026-12-24', null],
    ['2022', '2022-01-01'],
    ['6/2022', '2022-06-01'],
    ['15/06/2022', '2022-06-15'],
    ['15-6-2022', '2022-06-15'],
    ['23/12/2026', '2026-12-23'],
    ['24/12/2026', null],
    ['31/02/2022', null],
    ['13/2022', null],
    ['1900', null],
    ['22', null],
    ['ayer', null],
  ])('fecha «%s» → %s', (texto, esperado) => expect(aFecha(texto, hoy)).toBe(esperado))

  it('un precio de cero no completa nada', () => {
    expect(leer('precio', '0')).toHaveProperty('error')
    expect(leer('precio', '120.000')).toMatchObject({ cuerpo: { precio_compra: '120000.00' } })
    expect(leer('marca', '  ')).toHaveProperty('error')
  })
})

describe('/app/por-completar', () => {
  it('Enter guarda y pasa al siguiente; lo guardado queda a la vista', async () => {
    const { silla, enviados } = abrir()
    const primera = await celda('Precio', 'S-1')
    expect(screen.queryByText('Datos ficticios')).toBeNull()
    escribir(primera, '120.000')
    fireEvent.keyDown(primera, { key: 'Enter' })
    expect(document.activeElement).toBe(await celda('Precio', 'S-2'))
    expect(await screen.findByText(/\$\s120\.000/)).toBeTruthy()
    expect(silla(1).precio_compra).toBe('120000.00')
    expect(enviados()).toEqual([{ precio_compra: '120000.00' }])
    expect(screen.getByRole('tab', { name: /Precio.*2/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el guardado' }))
    await waitFor(() => expect(screen.queryByText('S-1')).toBeNull())
    expect(await celda('Precio', 'S-2')).toBeTruthy()
  })

  it('un valor que no sirve lo dice en su fila, no se envía y el foco se queda', async () => {
    const { enviados } = abrir()
    const primera = await celda('Precio', 'S-1')
    primera.focus()
    escribir(primera, 'mucho')
    fireEvent.keyDown(primera, { key: 'Enter' })
    expect(await screen.findByText(/Escribe un precio/)).toBeTruthy()
    expect(document.activeElement).toBe(primera)
    expect(enviados()).toEqual([])
  })

  it('la fecha se elige en el calendario y se guarda', async () => {
    const { silla } = abrir('/app/por-completar?falta=fecha', { sillas: 1 })
    const campo = await celda('Fecha de compra', 'S-1')
    expect(campo.closest('[data-kit=fecha]')).toBeTruthy()
    expect(campo.getAttribute('type')).toBe('text')
    fireEvent.click(campo)
    expect(screen.getByRole('dialog', { name: 'Elige una fecha' })).toBeTruthy()
    fireEvent.change(campo, { target: { value: '2023-03-14' } })
    fireEvent.click(within(campo.closest('li')!).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(silla(1).fecha_compra).toBe('2023-03-14'))
  })

  it('el serial se escribe como código y la marca con un ejemplo', async () => {
    abrir('/app/por-completar?falta=serial', { sillas: 1 })
    const serial = await celda('Serial', 'S-1')
    expect(serial.className).toContain('font-mono')
    expect(serial.getAttribute('autocapitalize')).toBe('characters')
    cleanup()
    abrir('/app/por-completar?falta=marca', { sillas: 1 })
    expect((await celda('Marca', 'S-1')).getAttribute('placeholder')).toBe('Ej. Samsung')
  })

  it('pone el mismo valor a los elegidos', async () => {
    const { silla } = abrir('/app/por-completar?falta=fecha')
    escribir(await screen.findByLabelText('Buscar en esta lista'), 'silla')
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Elegir todos' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Silla S-3' }))
    escribir(await screen.findByRole('textbox', { name: 'Fecha de compra para los elegidos' }), '2022-01-01')
    // La búsqueda también deja la silla ergonómica del catálogo de prueba.
    fireEvent.click(screen.getByRole('button', { name: 'Poner a 3' }))
    expect(await screen.findByText('Listo: 01/01/2022 en 3 activos')).toBeTruthy()
    expect([1, 2, 3].map((n) => silla(n).fecha_compra)).toEqual(['2022-01-01', '2022-01-01', null])
  })

  it('«No aplica» saca de la lista a lo que no lleva serial', async () => {
    const { silla } = abrir('/app/por-completar?falta=serial', { sillas: 1 })
    const fila = (await celda('Serial', 'S-1')).closest('li')!
    fireEvent.click(within(fila).getByRole('button', { name: 'No aplica' }))
    await waitFor(() => expect(silla(1).serial).toBe('No aplica'))
  })

  it('si falla lo dice en la fila y conserva lo escrito', async () => {
    const { catalogo } = abrir()
    catalogo.fallar(`PATCH /api/activos/${id(1)}`, () => errorApi(500, 'error_interno', 'Falló el servidor.'))
    const primera = await celda('Precio', 'S-1')
    escribir(primera, '5000')
    fireEvent.keyDown(primera, { key: 'Enter' })
    expect(await screen.findByText('Falló el servidor.')).toBeTruthy()
    expect((await celda('Precio', 'S-1')).value).toBe('5000')
  })

  it('si otra persona lo cambió no la pisa', async () => {
    const { catalogo, silla } = abrir()
    const primera = await celda('Precio', 'S-1')
    catalogo.cambiarPorOtro(id(1), { precio_compra: '99.00' })
    escribir(primera, '5000')
    fireEvent.keyDown(primera, { key: 'Enter' })
    expect(await screen.findByText(/Alguien lo cambió/)).toBeTruthy()
    expect(silla(1).precio_compra).toBe('99.00')
  })

  it('sin faltantes lo celebra; la foto lleva a la ficha', async () => {
    abrir('/app/por-completar', { sillas: 0 })
    expect(await screen.findByText('No falta ninguno')).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Foto/ }), { button: 0 })
    expect((await screen.findAllByRole('link', { name: 'Abrir ficha' }))[0].getAttribute('href')).toContain('/app/activos/')
  })

  it('el contador no entra', async () => {
    abrir('/app/por-completar', { rol: 'contador' })
    await waitFor(() => expect(screen.queryByRole('tab', { name: /Precio/ })).toBeNull())
    expect(screen.queryByRole('link', { name: 'Por completar' })).toBeNull()
  })
})
