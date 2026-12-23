import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import { routes } from '@/router'
import { activoDe, catalogoDemo, crearCatalogo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { errorApi, json, simularSesion } from '@/test/sesion'

// Spec 021, C2 (req. 16; hallazgos H1, H3, H4 y H7): «Editar» desde el ⋯ de la lista abre
// el formulario encima, sin cambiar de ruta, con los campos del rol. Lo escrito sobrevive
// a un 412 y a cualquier otro error; al cerrar, la lista sigue donde estaba.

// Los avisos flotantes (sonner) viven fuera del árbol: se descartan entre pruebas para que
// cada una cuente solo los suyos (mismo patrón que Notificaciones.test.tsx).
afterEach(() => {
  toast.dismiss()
  cleanup()
})

const SILLA = '00000000-0000-4000-8000-0000000000d2'
const MOBILIARIO = '00000000-0000-4000-8000-0000000000c2'
const SILLA_MENU = 'Acciones de Silla ergonómica (000123)'

function abrir(path: string, rol: Rol = 'admin', { movil = false, catalogo = catalogoDemo(rol) } = {}) {
  simularAncho({ movil })
  const f = simularSesion(rol, catalogo.manejador)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return { f, router, catalogo }
}

const filas = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)

/** Las escrituras sobre la silla: URL, If-Match y cuerpo. */
const escrituras = (f: ReturnType<typeof simularSesion>) =>
  f.mock.calls
    .filter(([url, init]) => String(url) === `/api/activos/${SILLA}` && (init?.method ?? 'GET') !== 'GET')
    .map(([, init]) => ({
      version: new Headers(init?.headers).get('If-Match'),
      cuerpo: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    }))

async function editar(menu = SILLA_MENU) {
  fireEvent.keyDown(await screen.findByRole('button', { name: menu }), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Editar' }))
  const dialogo = await screen.findByRole('dialog', { name: 'Editar activo' })
  // El formulario está listo cuando la categoría ya cargó (el Select tiene su valor).
  await waitFor(() => expect(within(dialogo).getByLabelText(/Nombre/)).toBeTruthy())
  return dialogo
}

const nombre = (dialogo: HTMLElement) => within(dialogo).getByLabelText(/Nombre/) as HTMLInputElement

function sinRastroDePrecio() {
  const texto = document.body.textContent ?? ''
  expect(texto).not.toMatch(/precio/i)
  expect(texto).not.toContain('$')
  expect(texto).not.toMatch(/389\.900|999\.999|389900|999999/)
}

describe('Editar desde la lista: contador (spec 021, C2)', () => {
  it('abre sin precio, envía solo sus campos con el If-Match de la fila y refresca la fila', async () => {
    const { f, router } = abrir('/app/activos', 'contador')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    expect(within(dialogo).queryByLabelText(/Precio/)).toBeNull()
    sinRastroDePrecio()

    fireEvent.change(nombre(dialogo), { target: { value: 'Silla de espera' } })
    fireEvent.change(within(dialogo).getByLabelText('Marca'), { target: { value: 'Ofik' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Se actualizó Silla de espera')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    const [envio] = escrituras(f)
    expect(envio.version).toBe('"1"')
    expect(envio.cuerpo).toEqual({ nombre: 'Silla de espera', marca: 'Ofik' })
    expect(Object.keys(envio.cuerpo)).not.toContain('precio_compra')
    await waitFor(() => expect(filas().some((fila) => fila.textContent?.includes('Silla de espera'))).toBe(true))
    sinRastroDePrecio()
    expect(router.state.location.pathname).toBe('/app/activos')
  })

  it('un 412 por un precio que no ve: conserva lo escrito, no avisa «No se actualizó» ni muestra el precio', async () => {
    const { f, catalogo } = abrir('/app/activos', 'contador')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla de espera' } })
    catalogo.cambiarPorOtro(SILLA, { precio_compra: '999999.00' })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))

    expect(await within(dialogo).findByText('Alguien cambió este activo mientras editabas')).toBeTruthy()
    expect(within(dialogo).getByText('Cambió un dato que no editas aquí. Tus datos siguen aquí.')).toBeTruthy()
    expect(nombre(dialogo).value).toBe('Silla de espera')
    expect(screen.queryByText(/No se actualizó/)).toBeNull()
    sinRastroDePrecio()

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar mis cambios' }))
    expect(await screen.findByText('Se actualizó Silla de espera')).toBeTruthy()
    const [primero, segundo] = escrituras(f)
    expect(primero.version).toBe('"1"')
    expect(segundo.version).toBe('"2"')
    expect(segundo.cuerpo).toEqual({ nombre: 'Silla de espera' })
    sinRastroDePrecio()
  })

  it('un 412 por un campo suyo lo nombra, sin precio', async () => {
    const { catalogo } = abrir('/app/activos', 'contador')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla de espera' } })
    catalogo.cambiarPorOtro(SILLA, { marca: 'Otra marca', precio_compra: '999999.00' })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    expect(await within(dialogo).findByText('Cambió: marca. Tus datos siguen aquí.')).toBeTruthy()
    expect(nombre(dialogo).value).toBe('Silla de espera')
    sinRastroDePrecio()
  })

  it('aunque el servidor le mandara el precio (filtraPrecio: false), el formulario y su 412 no lo muestran ni lo envían', async () => {
    const { f, catalogo } = abrir('/app/activos', 'contador', { catalogo: catalogoDemo('contador', { filtraPrecio: false }) })
    await waitFor(() => expect(filas()).toHaveLength(2))
    // El doble sí manda el precio en la lista: el formulario no debe sacarlo.
    const lista = f.mock.calls.find(([url]) => String(url).startsWith('/api/activos?'))
    expect(lista).toBeTruthy()
    const dialogo = await editar()
    expect(within(dialogo).queryByLabelText(/Precio/)).toBeNull()
    sinRastroDePrecio()
    expect(document.body.textContent).not.toMatch(/1\.390\.000|1390000/)

    fireEvent.change(nombre(dialogo), { target: { value: 'Silla de espera' } })
    catalogo.cambiarPorOtro(SILLA, { precio_compra: '999999.00' })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    expect(await within(dialogo).findByText('Alguien cambió este activo mientras editabas')).toBeTruthy()
    expect(within(dialogo).getByText('Cambió un dato que no editas aquí. Tus datos siguen aquí.')).toBeTruthy()
    sinRastroDePrecio()

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar mis cambios' }))
    expect(await screen.findByText('Se actualizó Silla de espera')).toBeTruthy()
    const envios = escrituras(f)
    expect(envios).toHaveLength(2)
    for (const envio of envios) {
      expect(envio.cuerpo).toEqual({ nombre: 'Silla de espera' })
      expect(JSON.stringify(envio.cuerpo)).not.toMatch(/precio|389900|999999/)
    }
    sinRastroDePrecio()
  })

  it('un dado de baja solo ofrece «Ver ficha»', async () => {
    const base = catalogoDemo('contador')
    base.activos[1].estado = 'dado_de_baja'
    abrir('/app/activos', 'contador', { catalogo: base })
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.keyDown(screen.getByRole('button', { name: SILLA_MENU }), { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Ver ficha'])
  })

  it('a 375 px, «Editar» está en el ⋯ de la tarjeta y se abre como hoja inferior, sin precio', async () => {
    abrir('/app/activos', 'contador', { movil: true })
    const dialogo = await editar()
    expect(dialogo.getAttribute('data-forma')).toBe('inferior')
    expect(within(dialogo).queryByLabelText(/Precio/)).toBeNull()
    sinRastroDePrecio()
  })
})

describe('Editar desde la lista: admin (spec 021, C2)', () => {
  it('tras guardar, la fila muestra lo que devuelve el servidor', async () => {
    abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    expect(within(dialogo).getByLabelText(/Precio de compra/)).toBeTruthy()
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla nueva' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(filas().some((fila) => fila.textContent?.includes('Silla nueva'))).toBe(true))
    expect(filas().some((fila) => fila.textContent?.includes('Silla ergonómica'))).toBe(false)
  })

  it('un 412 conserva lo escrito, nombra lo que cambió el otro y no avisa «No se actualizó»', async () => {
    const { f, catalogo } = abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla nueva' } })
    catalogo.cambiarPorOtro(SILLA, { precio_compra: '410000.00' })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    expect(await within(dialogo).findByText('Alguien cambió este activo mientras editabas')).toBeTruthy()
    expect(within(dialogo).getByText('Cambió: precio de compra. Tus datos siguen aquí.')).toBeTruthy()
    expect(nombre(dialogo).value).toBe('Silla nueva')
    expect(screen.queryByText(/No se actualizó/)).toBeNull()
    // Con el formulario abierto, el 412 se dice solo dentro (req. 16).
    expect(screen.queryByText('No se guardó: alguien cambió este activo')).toBeNull()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar mis cambios' }))
    expect(await screen.findByText('Se actualizó Silla nueva')).toBeTruthy()
    expect(escrituras(f).map((e) => e.version)).toEqual(['"1"', '"2"'])
  })

  it('un error que no es 412 deja el formulario abierto con lo escrito y lo dice una vez, dentro', async () => {
    const { catalogo } = abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla nueva' } })
    catalogo.fallar(`PATCH /api/activos/${SILLA}`, () => errorApi(503, 'no_disponible', 'El servidor no responde.'))
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))

    const alerta = await within(dialogo).findByRole('alert')
    expect(alerta.textContent).toContain('No se guardó')
    expect(alerta.textContent).toContain('El servidor no responde.')
    expect(screen.getByRole('dialog', { name: 'Editar activo' })).toBe(dialogo)
    expect(nombre(dialogo).value).toBe('Silla nueva')
    // H3: una sola vez. El aviso flotante no lo repite mientras el formulario está abierto.
    expect(screen.getAllByText(/El servidor no responde\./)).toHaveLength(1)
    expect(screen.queryByText(/No se actualizó/)).toBeNull()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    // El reintento sale bien: un único aviso de éxito con el nombre guardado, y el error ya no está.
    const exito = await screen.findByText('Se actualizó Silla nueva')
    expect(exito.closest('[data-sonner-toast]')?.getAttribute('data-type')).toBe('success')
    expect(screen.getAllByText('Se actualizó Silla nueva')).toHaveLength(1)
    expect(screen.queryByText(/El servidor no responde\./)).toBeNull()
    expect(screen.queryByText(/No se actualizó/)).toBeNull()
  })

  it('si se cerró antes de la respuesta, el error llega como aviso «No se actualizó: …»', async () => {
    const catalogo = catalogoDemo('admin')
    let responder: (r: Response) => void = () => {}
    simularAncho({ movil: false })
    simularSesion('admin', (url, init) =>
      url === `/api/activos/${SILLA}` && init.method?.toUpperCase() === 'PATCH'
        ? new Promise<Response>((r) => (responder = r))
        : catalogo.manejador(url, init),
    )
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/activos'] })} />)
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla nueva' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    responder(errorApi(503, 'no_disponible', 'El servidor no responde.'))
    expect(await screen.findByText('No se actualizó: El servidor no responde.')).toBeTruthy()
  })

  it('si se cerró antes de la respuesta y llega un 412, avisa que no se guardó (sin precio)', async () => {
    const catalogo = catalogoDemo('admin')
    let responder: (r: Response) => void = () => {}
    simularAncho({ movil: false })
    simularSesion('admin', (url, init) =>
      url === `/api/activos/${SILLA}` && init.method?.toUpperCase() === 'PATCH'
        ? new Promise<Response>((r) => (responder = r))
        : catalogo.manejador(url, init),
    )
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/activos'] })} />)
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla nueva' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    catalogo.cambiarPorOtro(SILLA, { precio_compra: '410000.00' })
    const silla = catalogo.activos.find((a) => a.id === SILLA)!
    responder(
      json(412, {
        error: { code: 'version_desactualizada', message: 'Alguien cambió este activo.', request_id: 'r' },
        activo: { ...silla },
      }),
    )
    const aviso = await screen.findByText('No se guardó: alguien cambió este activo')
    expect(aviso.closest('[data-sonner-toast]')?.getAttribute('data-type')).toBe('error')
    expect(aviso.closest('[data-sonner-toast]')?.textContent).not.toMatch(/410|precio|\$/i)
    expect(screen.queryByText(/No se actualizó/)).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull()
  })

  it('abrir A, cancelar y abrir B: el formulario muestra B, no A', async () => {
    abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    let dialogo = await editar()
    expect(nombre(dialogo).value).toBe('Silla ergonómica')
    fireEvent.change(nombre(dialogo), { target: { value: 'Silla a medias' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())

    dialogo = await editar('Acciones de Impresora multifuncional (000215)')
    expect(nombre(dialogo).value).toBe('Impresora multifuncional')
    expect(within(dialogo).getByText('000215')).toBeTruthy()
    expect(within(dialogo).queryByText('000123')).toBeNull()
    expect(within(dialogo).getByLabelText('Marca')).toHaveProperty('value', '')
    expect(document.body.textContent).not.toContain('Silla a medias')
  })

  it('un dado de baja sigue ofreciendo solo ver y reactivar', async () => {
    const base = catalogoDemo('admin')
    base.activos[1].estado = 'dado_de_baja'
    abrir('/app/activos', 'admin', { catalogo: base })
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.keyDown(screen.getByRole('button', { name: SILLA_MENU }), { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Ver ficha', 'Reactivar'])
  })

  it('a 375 px, «Editar» está en el ⋯ de la tarjeta y se abre como hoja inferior', async () => {
    abrir('/app/activos', 'admin', { movil: true })
    const dialogo = await editar()
    expect(dialogo.getAttribute('data-forma')).toBe('inferior')
  })

  it('a 1440 px es un diálogo centrado', async () => {
    abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    expect(dialogo.getAttribute('data-forma')).toBe('centrado')
  })
})

describe('La lista no se mueve al editar (spec 021, C2)', () => {
  // 30 sillas de Mobiliario más las dos de la demo: con ?categoria=Mobiliario y orden por
  // nombre, la página 2 existe.
  function muchas(rol: Rol) {
    const base = catalogoDemo(rol)
    const extra = Array.from({ length: 30 }, (_, i) =>
      activoDe(
        { id: `00000000-0000-4000-8000-0000000010${String(i).padStart(2, '0')}`, codigo: `L-${String(i).padStart(2, '0')}`, nombre: `Archivador ${String(i).padStart(2, '0')}` },
        { categoria: base.categorias[1], ubicacion: base.ubicaciones[1] },
      ),
    )
    return crearCatalogo({ ubicaciones: base.ubicaciones, categorias: base.categorias, activos: [...base.activos, ...extra], rol })
  }

  it.each(['admin', 'contador'] as const)('(%s) cerrar con «Cancelar» o al guardar deja la URL y la página 2', async (rol) => {
    const ruta = `/app/activos?estado=activo&categoria=${MOBILIARIO}&orden=nombre&dir=desc`
    const { router } = abrir(ruta, rol, { catalogo: muchas(rol) })
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(screen.getByText('26–31 de 31')).toBeTruthy())
    const url = () => `${router.state.location.pathname}${router.state.location.search}`
    const antes = url()
    expect(antes).toBe(ruta)

    // Cancelar.
    let dialogo = await editar('Acciones de Archivador 04 (L-04)')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    expect(url()).toBe(antes)
    expect(screen.getByText('26–31 de 31')).toBeTruthy()

    // Guardar.
    dialogo = await editar('Acciones de Archivador 04 (L-04)')
    fireEvent.change(within(dialogo).getByLabelText('Marca'), { target: { value: 'Ofik' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Se actualizó Archivador 04')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    expect(url()).toBe(antes)
    expect(screen.getByText('26–31 de 31')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Activos', selected: true })).toBeTruthy()
  })

  it('conserva la búsqueda escrita', async () => {
    abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: 'silla' } })
    await waitFor(() => expect(filas()).toHaveLength(1))
    const dialogo = await editar()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    expect((screen.getByRole('searchbox', { name: 'Buscar activos' }) as HTMLInputElement).value).toBe('silla')
    expect(filas()).toHaveLength(1)
  })

  it('H1: si la única fila de la página deja de coincidir, vuelve a la última página con filas', async () => {
    const { catalogo } = abrir('/app/activos', 'admin', { catalogo: muchas('admin') })
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: 'archivador' } })
    await waitFor(() => expect(screen.getByText('1–25 de 30')).toBeTruthy())
    // Que la página 2 tenga una sola fila: 26 archivadores.
    for (const a of catalogo.activos.filter((x) => x.nombre.startsWith('Archivador')).slice(26)) a.nombre = `Mesa ${a.codigo}`
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(screen.getByText('26–26 de 26')).toBeTruthy())
    const [unica] = filas()
    const menu = within(unica).getByRole('button', { name: /^Acciones de / })
    const dialogo = await editar(menu.getAttribute('aria-label')!)
    fireEvent.change(nombre(dialogo), { target: { value: 'Mesa auxiliar' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Se actualizó Mesa auxiliar')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('1–25 de 25')).toBeTruthy())
    expect(filas()).toHaveLength(25)
    expect(screen.queryByText('Nada coincide')).toBeNull()
  })

  it('H1: una página 2 vacía con un total que aún la cuenta (COUNT y SELECT separados) no entra en bucle', async () => {
    const catalogo = muchas('admin')
    simularAncho({ movil: false })
    // El servidor cuenta 26 pero, entre el COUNT y el SELECT, la fila 26 dejó de coincidir.
    simularSesion('admin', (url, init) => {
      const u = new URL(url, 'http://x')
      if (u.pathname === '/api/activos' && (init.method ?? 'GET').toUpperCase() === 'GET' && u.searchParams.get('pagina') === '2') {
        return json(200, { activos: [], total: 26, pagina: 2, por_pagina: 25 })
      }
      return catalogo.manejador(url, init)
    })
    const errores: unknown[] = []
    const consola = vi.spyOn(console, 'error').mockImplementation((...a) => void errores.push(a))
    try {
      render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/activos'] })} />)
      await waitFor(() => expect(filas()).toHaveLength(25))
      fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
      // Página 2 es la última según el total: se queda y muestra el vacío, sin «Too many re-renders».
      expect(await screen.findByText('Aún no hay activos')).toBeTruthy()
      expect(errores.map(String).join(' ')).not.toMatch(/Too many re-renders/)
    } finally {
      consola.mockRestore()
    }
  })
})

describe('Foco al cerrar (spec 021, C2, H4)', () => {
  it('con «Cancelar» y al guardar, el foco vuelve al ⋯ de la fila', async () => {
    abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    let dialogo = await editar()
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: SILLA_MENU })))

    dialogo = await editar()
    fireEvent.change(within(dialogo).getByLabelText('Marca'), { target: { value: 'Ofik' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Se actualizó Silla ergonómica')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: SILLA_MENU })))
  })

  it('con Escape, el foco vuelve al ⋯ de la fila', async () => {
    abrir('/app/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const dialogo = await editar()
    fireEvent.keyDown(dialogo, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: SILLA_MENU })))
  })
})
