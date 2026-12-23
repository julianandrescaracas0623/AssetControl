import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { routes } from '@/router'
import { activoDe, catalogoDemo, crearCatalogo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { errorApi, simularSesion } from '@/test/sesion'

// Spec 004, T9 (R10, Q6): lista y ficha de activos con datos reales, solo lectura.

afterEach(cleanup)

function abrir(
  path: string,
  catalogo: ReturnType<typeof catalogoDemo> = catalogoDemo('admin'),
  opciones: { movil?: boolean; rol?: 'admin' | 'contador' } = {},
) {
  simularAncho({ movil: opciones.movil ?? false })
  const f = simularSesion(opciones.rol ?? 'admin', catalogo.manejador)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return { f, router, catalogo }
}

const pedidas = (f: ReturnType<typeof simularSesion>, parte: string) =>
  f.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/activos?') && url.includes(parte))

const filas = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
/** Spec 021, C3: el cuerpo no tiene filas de datos; solo filas fantasma ocultas al lector. */
const sinFilasDeDatos = () =>
  Array.from(screen.getByRole('table').querySelectorAll('tbody tr')).every((tr) => tr.getAttribute('aria-hidden') === 'true' && tr.textContent === '')
/** Texto de la descripción accesible (aria-describedby) de un elemento. */
const descripcion = (el: Element) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')

describe('/admin/activos', () => {
  it('lista con precio, categoría y ruta, y busca en el servidor', async () => {
    const { f } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const silla = filas().find((fila) => fila.textContent?.includes('000123'))!
    expect(silla.textContent).toContain('Silla ergonómica')
    expect(silla.textContent).toContain('Consultorio 1 › Box 2')
    expect(silla.textContent).toContain('$ 389.900,00')
    expect(screen.queryByText(/Datos ficticios/)).toBeNull()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: 'impre' } })
    await waitFor(() => expect(filas()).toHaveLength(1))
    expect(filas()[0].textContent).toContain('Impresora multifuncional')
    expect(pedidas(f, 'q=impre')).toHaveLength(1)
  })

  it('las pestañas filtran por estado en el servidor', async () => {
    const { f } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'En reparación' }), { button: 0 })
    await waitFor(() => expect(pedidas(f, 'estado=en_reparacion')).toHaveLength(1))
  })

  it('pagina de 25 en 25', async () => {
    const base = catalogoDemo('admin')
    const extra = Array.from({ length: 30 }, (_, i) =>
      activoDe(
        { id: `00000000-0000-4000-8000-0000000010${String(i).padStart(2, '0')}`, codigo: `L-${i}`, nombre: `Archivador ${i}` },
        { categoria: base.categorias[1], ubicacion: base.ubicaciones[1] },
      ),
    )
    const catalogo = crearCatalogo({ ubicaciones: base.ubicaciones, categorias: base.categorias, activos: [...base.activos, ...extra] })
    abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(25))
    expect(screen.getByText('1–25 de 32')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(filas()).toHaveLength(7))
    expect(screen.getByText('26–32 de 32')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Siguiente ›' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('vacío invita a registrar; sin coincidencias ofrece limpiar', async () => {
    abrir('/admin/activos', crearCatalogo())
    expect(await screen.findByText('Aún no hay activos')).toBeTruthy()
    cleanup()
    abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: 'zzzz' } })
    expect(await screen.findByText('Nada coincide')).toBeTruthy()
    expect(screen.getByText('Prueba con otro código, nombre, serial, estado, categoría o ubicación.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => expect(filas()).toHaveLength(2))
  })

  it('el menú de cada fila abre la ficha con la acción (spec 005, T8)', async () => {
    const { router } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Acciones de Silla ergonómica (000123)' }), { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Ver ficha', 'Editar', 'Mover', 'Dar de baja'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Mover' }))
    expect(await screen.findByRole('dialog', { name: 'Mover activo' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/app/activos/000123')
  })

  it('editar abre el formulario sobre la lista y avisa al guardar', async () => {
    const { router } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Acciones de Silla ergonómica (000123)' }), { key: 'Enter' })
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Editar' }))
    const dialogo = await screen.findByRole('dialog', { name: 'Editar activo' })
    expect(router.state.location.pathname).toBe('/app/activos')
    fireEvent.change(within(dialogo).getByLabelText(/Nombre/), { target: { value: 'Silla nueva' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Se actualizó Silla nueva')).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar activo' })).toBeNull())
    expect(router.state.location.pathname).toBe('/app/activos')
  })

  it('un dado de baja solo ofrece ver y reactivar', async () => {
    const base = catalogoDemo('admin')
    base.activos[1].estado = 'dado_de_baja'
    abrir('/admin/activos', base)
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Acciones de Silla ergonómica (000123)' }), { key: 'Enter' })
    const menu = await screen.findByRole('menu')
    expect(within(menu).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['Ver ficha', 'Reactivar'])
  })

  it('filtra por ubicación en el servidor y se quita con un toque', async () => {
    const { f, router } = abrir('/admin/activos?ubicacion=00000000-0000-4000-8000-0000000000a4')
    await waitFor(() => expect(filas()).toHaveLength(1))
    expect(filas()[0].textContent).toContain('Silla ergonómica')
    expect(pedidas(f, 'ubicacion_id=00000000-0000-4000-8000-0000000000a4').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('combobox', { name: /Ubicación/ }))
    fireEvent.click(await screen.findByRole('option', { name: 'Todas las ubicaciones' }))
    await waitFor(() => expect(filas()).toHaveLength(2))
    expect(router.state.location.search).toBe('')

    fireEvent.click(screen.getByRole('combobox', { name: /^Ubicación/ }))
    fireEvent.click(await screen.findByRole('option', { name: /Administración/ }))
    await waitFor(() => expect(filas()).toHaveLength(1))
    expect(filas()[0].textContent).toContain('Impresora multifuncional')
  })
})

describe('Exportar la lista (spec 015, T4)', () => {
  function capturarDescargas() {
    const descargas: { nombre: string; tipo: string }[] = []
    const blobs = new Map<string, Blob>()
    let n = 0
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        const url = `blob:prueba/${n++}`
        blobs.set(url, blob)
        return url
      },
      revokeObjectURL: vi.fn(),
    }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      descargas.push({ nombre: this.download, tipo: blobs.get(this.href)?.type ?? '' })
    })
    return descargas
  }

  const exportaciones = (f: ReturnType<typeof simularSesion>) =>
    f.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/activos/exportar'))

  afterEach(() => vi.restoreAllMocks())

  it('descarga el Excel del servidor con su nombre y con token', async () => {
    const descargas = capturarDescargas()
    const { f } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    await waitFor(() => expect(descargas).toEqual([{ nombre: 'activos-20261118.xlsx', tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }]))
    expect(await screen.findByText('Se descargó «activos-20261118.xlsx»')).toBeTruthy()
    expect(screen.queryByText(/llega con la spec/)).toBeNull()
    const llamada = f.mock.calls.find(([url]) => String(url).startsWith('/api/activos/exportar'))!
    expect(llamada[0]).toBe('/api/activos/exportar')
    expect(new Headers(llamada[1]?.headers).get('Authorization')).toBe('Bearer jwt.admin')
  })

  it('manda los filtros vigentes (búsqueda, estado y ubicación), no la página', async () => {
    capturarDescargas()
    const { f } = abrir('/admin/activos?ubicacion=00000000-0000-4000-8000-0000000000a4')
    await waitFor(() => expect(filas()).toHaveLength(1))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: ' silla ' } })
    await waitFor(() => expect(pedidas(f, 'q=silla')).toHaveLength(1))
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Activos' }), { button: 0 })
    await waitFor(() => expect(pedidas(f, 'estado=activo')).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    await waitFor(() => expect(exportaciones(f)).toHaveLength(1))
    const url = new URL(exportaciones(f)[0], 'http://x')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'silla',
      estado: 'activo',
      ubicacion_id: '00000000-0000-4000-8000-0000000000a4',
    })
  })

  it('con categoría y orden los manda, y sin orden no manda orden ni dir', async () => {
    capturarDescargas()
    const { f } = abrir(
      '/admin/activos?categoria=00000000-0000-4000-8000-0000000000c2&orden=codigo&dir=desc&ubicacion=00000000-0000-4000-8000-0000000000a4',
    )
    await waitFor(() => expect(filas()).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    await waitFor(() => expect(exportaciones(f)).toHaveLength(1))
    const url = new URL(exportaciones(f)[0], 'http://x')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      categoria_id: '00000000-0000-4000-8000-0000000000c2',
      orden: 'codigo',
      dir: 'desc',
      ubicacion_id: '00000000-0000-4000-8000-0000000000a4',
    })
    expect(url.searchParams.has('pagina')).toBe(false)
  })

  it('desde la página 2 tampoco manda la página (useExportarActivos)', async () => {
    capturarDescargas()
    const base = catalogoDemo('admin')
    const extra = Array.from({ length: 30 }, (_, i) =>
      activoDe(
        { id: `00000000-0000-4000-8000-0000000020${String(i).padStart(2, '0')}`, codigo: `P-${i}`, nombre: `Archivador ${i}` },
        { categoria: base.categorias[1], ubicacion: base.ubicaciones[1] },
      ),
    )
    const catalogo = crearCatalogo({ ubicaciones: base.ubicaciones, categorias: base.categorias, activos: [...base.activos, ...extra] })
    const { f } = abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(filas()).toHaveLength(7))
    expect(pedidas(f, 'pagina=2').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    await waitFor(() => expect(exportaciones(f)).toHaveLength(1))
    expect(exportaciones(f)[0]).toBe('/api/activos/exportar')
  })

  it('mientras exporta dice «Exportando…» y no deja pedir otra vez', async () => {
    capturarDescargas()
    const catalogo = catalogoDemo('admin')
    let soltar: () => void = () => {}
    const manejador = catalogo.manejador
    catalogo.manejador = (url, init) =>
      url.startsWith('/api/activos/exportar') ? new Promise<Response>((r) => (soltar = () => r(manejador(url, init) as Response))) : manejador(url, init)
    const { f } = abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    const boton = await screen.findByRole('button', { name: 'Exportando…' })
    expect((boton as HTMLButtonElement).disabled).toBe(true)
    expect(boton.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(boton)
    expect(exportaciones(f)).toHaveLength(1)
    soltar()
    await waitFor(() => expect((screen.getByRole('button', { name: 'Exportar' }) as HTMLButtonElement).disabled).toBe(false))
  })

  it('si el servidor lo rechaza explica por qué y no descarga nada', async () => {
    const descargas = capturarDescargas()
    const catalogo = catalogoDemo('admin')
    const mensaje = 'Hay más de 5.000 activos para exportar. Filtra por búsqueda, estado o ubicación.'
    catalogo.fallar('GET /api/activos/exportar', () => errorApi(413, 'exportacion_demasiado_grande', mensaje))
    abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    expect(await screen.findByText(`No se pudo exportar: ${mensaje}`)).toBeTruthy()
    expect(descargas).toEqual([])
  })
})

describe('Abrir la ficha desde la fila (spec 015, T4; R2)', () => {
  const fila = (codigo: string) => filas().find((f) => f.textContent?.includes(codigo))!

  it('doble clic en la fila abre la ficha', async () => {
    const { router } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.doubleClick(within(fila('000123')).getByText('Consultorio 1 › Box 2'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/activos/000123'))
  })

  it('Enter con la fila enfocada abre la ficha; otras teclas no', async () => {
    const { router } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const silla = fila('000123')
    expect(silla.tabIndex).toBe(0)
    silla.focus()
    fireEvent.keyDown(silla, { key: ' ' })
    expect(router.state.location.pathname).toBe('/app/activos')
    fireEvent.keyDown(silla, { key: 'Enter' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/activos/000123'))
  })

  it('doble clic o Enter en el menú de acciones no navega desde la fila', async () => {
    const { router } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const menu = screen.getByRole('button', { name: 'Acciones de Silla ergonómica (000123)' })
    fireEvent.doubleClick(menu)
    fireEvent.keyDown(menu, { key: 'Enter' })
    expect(await screen.findByRole('menu')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/app/activos')
  })

  it('el enlace del nombre sigue abriendo la ficha y su doble clic no navega dos veces', async () => {
    const { router } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const enlace = within(fila('000123')).getByRole('link', { name: 'Silla ergonómica' })
    expect(enlace.getAttribute('href')).toBe('/app/activos/000123')
    const antes = router.state.historyAction
    fireEvent.doubleClick(enlace)
    expect(router.state.location.pathname).toBe('/app/activos')
    expect(router.state.historyAction).toBe(antes)
    fireEvent.click(enlace)
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/activos/000123'))
  })
})

const MOBILIARIO = '00000000-0000-4000-8000-0000000000c2'
const ELECTRONICA = '00000000-0000-4000-8000-0000000000c1'
const BOX = '00000000-0000-4000-8000-0000000000a4'
const SEDE = '00000000-0000-4000-8000-0000000000a1'

const consulta = (router: { state: { location: { search: string } } }) => new URLSearchParams(router.state.location.search)

function muchosActivos() {
  const base = catalogoDemo('admin')
  const extra = Array.from({ length: 30 }, (_, i) =>
    activoDe(
      { id: `00000000-0000-4000-8000-0000000030${String(i).padStart(2, '0')}`, codigo: `L-${i}`, nombre: `Archivador ${i}` },
      { categoria: base.categorias[1], ubicacion: base.ubicaciones[1] },
    ),
  )
  return crearCatalogo({ ubicaciones: base.ubicaciones, categorias: base.categorias, activos: [...base.activos, ...extra] })
}

function colgarLista(catalogo: ReturnType<typeof catalogoDemo>, cuando: (url: string) => boolean) {
  const original = catalogo.manejador
  let soltar: () => void = () => {}
  catalogo.manejador = (url, init) => {
    if (cuando(url)) return new Promise<Response>((resolver) => (soltar = () => resolver(original(url, init) as Response)))
    return original(url, init)
  }
  return () => soltar()
}

describe('Lista: orden, categoría, vacíos y espera (spec 021)', () => {
  const encabezado = (nombre: string) => screen.getByRole('columnheader', { name: nombre })

  it('ordena por código y nombre desde el encabezado, y la URL no guarda el orden por defecto', async () => {
    const { router } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    expect(screen.queryByText(/Orden: más recientes primero/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Orden/ })).toBeNull()
    for (const nombre of ['Código', 'Nombre', 'Precio de compra']) {
      expect(encabezado(nombre).getAttribute('aria-sort')).toBe('none')
    }
    for (const nombre of ['Categoría', 'Estado']) {
      expect(encabezado(nombre).getAttribute('aria-sort')).toBeNull()
      expect(within(encabezado(nombre)).getByRole('button', { name: new RegExp(nombre) })).toBeTruthy()
    }
    expect(encabezado('Ubicación').getAttribute('aria-sort')).toBeNull()
    expect(within(encabezado('Ubicación')).getByRole('combobox', { name: /^Ubicación/ })).toBeTruthy()

    fireEvent.click(within(encabezado('Código')).getByRole('button'))
    await waitFor(() => expect(encabezado('Código').getAttribute('aria-sort')).toBe('ascending'))
    expect(consulta(router).get('orden')).toBe('codigo')
    expect(consulta(router).get('dir')).toBe('asc')
    expect(consulta(router).has('estado')).toBe(false)

    fireEvent.click(within(encabezado('Código')).getByRole('button'))
    await waitFor(() => expect(encabezado('Código').getAttribute('aria-sort')).toBe('descending'))
    expect(consulta(router).get('dir')).toBe('desc')

    fireEvent.click(within(encabezado('Nombre')).getByRole('button'))
    await waitFor(() => expect(encabezado('Nombre').getAttribute('aria-sort')).toBe('ascending'))
    expect(consulta(router).get('orden')).toBe('nombre')
    expect(consulta(router).get('dir')).toBe('asc')
    expect(encabezado('Código').getAttribute('aria-sort')).toBe('none')
  })

  it('el precio solo se ordena si es admin, con la flecha del lado del número', async () => {
    abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    const th = encabezado('Precio de compra')
    expect(th.className).toContain('text-right')
    const boton = within(th).getByRole('button')
    expect(boton.className).not.toContain('flex-row-reverse')
    expect(boton.className).toMatch(/ml-auto|justify-end/)
    expect(boton.lastElementChild?.tagName).toBe('svg')
    expect(th.getAttribute('aria-sort')).toBe('none')
  })

  it('elegir categoría pone ?categoria=, manda categoria_id y vuelve a la página 1', async () => {
    const { f, router } = abrir('/admin/activos', muchosActivos())
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(pedidas(f, 'pagina=2').length).toBeGreaterThan(0))
    await waitFor(() => expect(filas().length).toBeGreaterThan(0))
    const filtro = screen.getByRole('button', { name: 'Categoría' })
    expect(filtro.getAttribute('data-kit')).toBe('filtro')
    fireEvent.click(filtro)
    const grupo = await screen.findByRole('radiogroup', { name: 'Categoría' })
    for (const radio of within(grupo).getAllByRole('radio')) {
      expect(radio.closest('label')?.textContent ?? '').not.toMatch(/\(/)
    }
    fireEvent.click(within(grupo).getByRole('radio', { name: 'Electrónica' }))
    await waitFor(() => expect(consulta(router).get('categoria')).toBe(ELECTRONICA))
    const pedidasCategoria = pedidas(f, `categoria_id=${ELECTRONICA}`)
    expect(pedidasCategoria.length).toBeGreaterThan(0)
    expect(pedidasCategoria.every((url) => url.includes('pagina=1'))).toBe(true)
    expect(pedidasCategoria.some((url) => url.includes('pagina=2'))).toBe(false)
  })

  it('la ubicación sigue en el LocationPicker y la pestaña se escribe en la URL', async () => {
    const { router } = abrir('/admin/activos?estado=en_reparacion')
    await waitFor(() => expect(screen.getByRole('tab', { name: 'En reparación' }).getAttribute('aria-selected')).toBe('true'))
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeTruthy()
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Activos' }), { button: 0 })
    await waitFor(() => expect(consulta(router).get('estado')).toBe('activo'))
    await waitFor(() => expect(filas().length).toBeGreaterThan(0))
    fireEvent.click(screen.getByRole('combobox', { name: /^Ubicación/ }))
    fireEvent.click(await screen.findByRole('option', { name: /Administración/ }))
    await waitFor(() => {
      expect(consulta(router).get('estado')).toBe('activo')
      expect(consulta(router).get('ubicacion')).toBe('00000000-0000-4000-8000-0000000000a2')
    })
  })

  it('atrás y adelante mueven la pestaña con la URL', async () => {
    const { router } = abrir('/admin/activos?estado=en_reparacion')
    await waitFor(() => expect(screen.getByRole('tab', { name: 'En reparación' }).getAttribute('aria-selected')).toBe('true'))
    await router.navigate('/app/activos?estado=activo')
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Activos' }).getAttribute('aria-selected')).toBe('true'))
    await router.navigate(-1)
    await waitFor(() => expect(screen.getByRole('tab', { name: 'En reparación' }).getAttribute('aria-selected')).toBe('true'))
  })

  it('limpiar quita orden, dir, categoría, ubicación, estado y la búsqueda', async () => {
    const { router } = abrir(`/admin/activos?orden=nombre&dir=desc&categoria=${MOBILIARIO}&ubicacion=${BOX}&estado=activo`)
    await waitFor(() => expect(filas()).toHaveLength(1))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: 'silla' } })
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => expect(filas()).toHaveLength(2))
    const q = consulta(router)
    expect(q.has('orden')).toBe(false)
    expect(q.has('dir')).toBe(false)
    expect(q.has('categoria')).toBe(false)
    expect(q.has('ubicacion')).toBe(false)
    expect(q.has('estado')).toBe(false)
    expect((screen.getByRole('searchbox', { name: 'Buscar activos' }) as HTMLInputElement).value).toBe('')
    expect(screen.getByRole('tab', { name: 'Todos' }).getAttribute('aria-selected')).toBe('true')
  })

  it('cada pestaña vacía explica qué pasa y no ofrece limpiar', async () => {
    const base = catalogoDemo('admin')
    for (const activo of base.activos) activo.estado = 'dado_de_baja'
    abrir('/admin/activos?estado=activo', base)
    expect(await screen.findByText('No hay activos en uso')).toBeTruthy()
    expect(screen.getByText('Los que estén en reparación o dados de baja están en las otras pestañas.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull()
    cleanup()

    const reparacion = abrir('/admin/activos?estado=en_reparacion')
    expect(await screen.findByText('No hay activos en reparación')).toBeTruthy()
    expect(screen.getByText('Cuando uno pase a reparación, aparecerá aquí.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => expect(consulta(reparacion.router).has('estado')).toBe(false))
    expect(screen.getByRole('tab', { name: 'Todos' }).getAttribute('aria-selected')).toBe('true')
    cleanup()

    const baja = abrir('/admin/activos?estado=dado_de_baja')
    expect(await screen.findByText('No hay activos dados de baja')).toBeTruthy()
    expect(screen.getByText('Los activos que des de baja aparecerán aquí.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => expect(consulta(baja.router).has('estado')).toBe(false))
    cleanup()

    abrir('/admin/activos?orden=codigo&dir=asc', crearCatalogo())
    expect(await screen.findByText('Aún no hay activos')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /Registrar activo/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Ir a escanear' })).toBeTruthy()
    expect(screen.queryByText('Nada coincide')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull()
  })

  it('con categoría o ubicación y cero filas dice que nada coincide', async () => {
    abrir(`/admin/activos?categoria=${SEDE}`)
    expect(await screen.findByText('Nada coincide')).toBeTruthy()
    expect(screen.getByText('Prueba con otro código, nombre, serial, estado, categoría o ubicación.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeTruthy()
    cleanup()

    abrir(`/admin/activos?ubicacion=${SEDE}`)
    expect(await screen.findByText('Nada coincide')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeTruthy()
  })

  it('al cambiar de página o de pestaña no deja las filas anteriores', async () => {
    const catalogo = muchosActivos()
    const soltar = colgarLista(catalogo, (url) => url.includes('pagina=2'))
    abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    expect(screen.queryByText('Silla ergonómica')).toBeNull()
    expect(screen.queryByText('Impresora multifuncional')).toBeNull()
    // C3: la tabla y sus encabezados siguen; el cuerpo solo tiene filas fantasma.
    expect(screen.getByRole('columnheader', { name: /^Categoría/ })).toBeTruthy()
    expect(filas()).toHaveLength(0)
    expect(sinFilasDeDatos()).toBe(true)
    soltar()
    await waitFor(() => expect(filas()).toHaveLength(7))
    cleanup()

    const otro = catalogoDemo('admin')
    const soltarTab = colgarLista(otro, (url) => url.includes('estado=en_reparacion'))
    abrir('/admin/activos', otro)
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'En reparación' }), { button: 0 })
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    expect(screen.queryByText('Silla ergonómica')).toBeNull()
    expect(screen.queryByText('Impresora multifuncional')).toBeNull()
    expect(filas()).toHaveLength(0)
    expect(sinFilasDeDatos()).toBe(true)
    soltarTab()
    expect(await screen.findByText('No hay activos en reparación')).toBeTruthy()
  })

  it('la búsqueda espera 300 ms y hasta entonces sigue el resultado vigente', async () => {
    const { f } = abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: 'zzzz' } })
    expect(pedidas(f, 'q=zzzz')).toHaveLength(0)
    await new Promise((r) => setTimeout(r, 250))
    expect(pedidas(f, 'q=zzzz')).toHaveLength(0)
    expect(filas()).toHaveLength(2)
    await waitFor(() => expect(pedidas(f, 'q=zzzz')).toHaveLength(1))
  })

  it('al teclear desde la página 2 no pide la página 1 hasta enviar el texto', async () => {
    const { f } = abrir('/admin/activos', muchosActivos())
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(filas()).toHaveLength(7))
    const pagina1Antes = pedidas(f, 'pagina=1').length
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar activos' }), { target: { value: 'zzzz' } })
    await new Promise((r) => setTimeout(r, 250))
    expect(pedidas(f, 'q=zzzz')).toHaveLength(0)
    expect(pedidas(f, 'pagina=1')).toHaveLength(pagina1Antes)
    expect(filas()).toHaveLength(7)
    await waitFor(() => expect(pedidas(f, 'q=zzzz')).toHaveLength(1))
    expect(pedidas(f, 'q=zzzz')[0]).toMatch(/pagina=1/)
    expect(pedidas(f, 'q=zzzz')[0]).not.toMatch(/pagina=2/)
  })

  it('en el teléfono el botón Orden marca una opción y el precio solo aparece para el admin', async () => {
    const { router } = abrir('/admin/activos?orden=codigo&dir=desc', catalogoDemo('admin'), { movil: true })
    expect(await screen.findByRole('link', { name: /Silla ergonómica/ })).toBeTruthy()
    expect(screen.queryByRole('columnheader')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Orden/ }))
    const grupo = await screen.findByRole('radiogroup', { name: 'Orden' })
    expect(within(grupo).getAllByRole('radio').map((r) => r.closest('label')?.textContent?.trim())).toEqual([
      'Más recientes',
      'Código menor a mayor',
      'Código mayor a menor',
      'Nombre A–Z',
      'Nombre Z–A',
      'Precio menor a mayor',
      'Precio mayor a menor',
    ])
    expect((within(grupo).getByRole('radio', { name: 'Código mayor a menor' }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(within(grupo).getByRole('radio', { name: 'Más recientes' }))
    await waitFor(() => {
      expect(consulta(router).has('orden')).toBe(false)
      expect(consulta(router).has('dir')).toBe(false)
    })
    cleanup()

    abrir('/app/activos', catalogoDemo('contador'), { movil: true, rol: 'contador' })
    expect(await screen.findByRole('link', { name: /Silla ergonómica/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Orden/ }))
    const delContador = await screen.findByRole('radiogroup', { name: 'Orden' })
    const opciones = within(delContador).getAllByRole('radio').map((r) => r.closest('label')?.textContent?.trim())
    expect(opciones).toEqual(['Más recientes', 'Código menor a mayor', 'Código mayor a menor', 'Nombre A–Z', 'Nombre Z–A'])
    expect(document.body.textContent ?? '').not.toMatch(/precio/i)
    expect(screen.queryByRole('button', { name: /Exportar/ })).toBeNull()
    cleanup()

    abrir('/admin/activos', crearCatalogo(), { movil: true })
    expect(await screen.findByText('Aún no hay activos')).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Orden/ })).toBeTruthy()
  })

  it('el contador con ?orden=precio ve el error de carga y el DOM no dice precio', async () => {
    abrir('/app/activos?orden=precio&dir=asc', catalogoDemo('contador'), { rol: 'contador' })
    expect(await screen.findByText('No se pudieron cargar los activos')).toBeTruthy()
    expect(screen.getByText('La solicitud no es válida.')).toBeTruthy()
    // C3: el error va dentro de la tabla, con sus encabezados y sin filas de datos.
    const tabla = screen.getByRole('table', { name: 'Activos' })
    expect(within(tabla).getByText('No se pudieron cargar los activos')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: /^Categoría/ })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: /^Estado/ })).toBeTruthy()
    const cuerpo = within(tabla.querySelector('tbody') as HTMLElement).getAllByRole('row')
    expect(cuerpo).toHaveLength(1)
    expect(within(cuerpo[0]).getAllByRole('cell')).toHaveLength(1)
    expect(document.body.textContent ?? '').not.toMatch(/precio/i)
    expect(screen.queryByRole('button', { name: /Exportar/ })).toBeNull()
  })

  it('un dir desconocido (?dir=arriba) se trata como ascendente', async () => {
    const { f } = abrir('/admin/activos?orden=codigo&dir=arriba')
    await waitFor(() => expect(filas()).toHaveLength(2))
    expect(encabezado('Código').getAttribute('aria-sort')).toBe('ascending')
    const pedidasOrden = pedidas(f, 'orden=codigo')
    expect(pedidasOrden.length).toBeGreaterThan(0)
    expect(pedidasOrden.every((url) => url.includes('dir=asc'))).toBe(true)
    expect(pedidasOrden.some((url) => url.includes('arriba'))).toBe(false)
  })

  it('el contador con ?orden=precio en el teléfono ve marcada «Más recientes», el error y ningún precio', async () => {
    abrir('/app/activos?orden=precio&dir=asc', catalogoDemo('contador'), { movil: true, rol: 'contador' })
    expect(await screen.findByText('No se pudieron cargar los activos')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Orden/ }))
    const grupo = await screen.findByRole('radiogroup', { name: 'Orden' })
    const marcadas = within(grupo)
      .getAllByRole('radio')
      .filter((r) => (r as HTMLInputElement).checked)
      .map((r) => r.closest('label')?.textContent?.trim())
    expect(marcadas).toEqual(['Más recientes'])
    expect(screen.getByText('No se pudieron cargar los activos')).toBeTruthy()
    expect(document.body.textContent ?? '').not.toMatch(/precio/i)
  })
})

describe('Filtros en el encabezado, «Orden» y subtítulo (spec 021, C1)', () => {
  const encabezado = (nombre: RegExp) => screen.getByRole('columnheader', { name: nombre })
  const ADMINISTRACION = '00000000-0000-4000-8000-0000000000a2'

  async function cerrarPanel() {
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }

  for (const rol of ['admin', 'contador'] as const) {
    it(`a 1440 px (${rol}) los filtros están en el encabezado y la barra solo busca`, async () => {
      abrir('/app/activos', catalogoDemo(rol), { rol })
      await waitFor(() => expect(filas()).toHaveLength(2))
      expect(within(encabezado(/^Categoría/)).getByRole('button', { name: /^Categoría/ })).toBeTruthy()
      expect(within(encabezado(/^Ubicación/)).getByRole('combobox', { name: /^Ubicación/ })).toBeTruthy()
      expect(within(encabezado(/^Estado/)).getByRole('button', { name: /^Estado/ })).toBeTruthy()
      // La barra no repite los controles: un solo botón de categoría (el del encabezado),
      // ningún «Orden» y ningún LocationPicker de barra.
      expect(screen.getAllByRole('button', { name: /^Categoría/ })).toHaveLength(1)
      expect(screen.queryByRole('button', { name: /^Orden/ })).toBeNull()
      expect(screen.getAllByRole('combobox', { name: /Ubicación/ })).toHaveLength(1)
      expect(screen.queryByRole('combobox', { name: 'Filtrar por ubicación' })).toBeNull()
      expect(screen.queryByText('Todas las ubicaciones')).toBeNull()
      expect(screen.getByRole('searchbox', { name: 'Buscar activos' })).toBeTruthy()
      if (rol === 'contador') expect(document.body.textContent ?? '').not.toMatch(/precio/i)
    })
  }

  it('a 375 px la barra tiene Orden, Categoría y el LocationPicker, sin encabezados', async () => {
    abrir('/admin/activos', catalogoDemo('admin'), { movil: true })
    expect(await screen.findByRole('link', { name: /Silla ergonómica/ })).toBeTruthy()
    expect(screen.queryByRole('columnheader')).toBeNull()
    expect(screen.getByRole('button', { name: /^Orden/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Categoría/ })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Filtrar por ubicación' })).toBeTruthy()
  })

  it('el Estado del encabezado y las pestañas son la misma fuente, de ida y vuelta', async () => {
    const base = catalogoDemo('admin')
    base.activos[0].estado = 'en_reparacion'
    const { router } = abrir('/admin/activos', base)
    await waitFor(() => expect(filas()).toHaveLength(2))

    fireEvent.click(within(encabezado(/^Estado/)).getByRole('button', { name: 'Estado' }))
    const grupo = await screen.findByRole('radiogroup', { name: 'Estado' })
    expect(within(grupo).getAllByRole('radio').map((r) => r.closest('label')?.textContent?.trim())).toEqual(['Activos', 'En reparación', 'Dados de baja'])
    fireEvent.click(within(grupo).getByRole('radio', { name: 'En reparación' }))
    await waitFor(() => expect(consulta(router).get('estado')).toBe('en_reparacion'))
    expect(screen.getByRole('tab', { name: 'En reparación' }).getAttribute('aria-selected')).toBe('true')
    await cerrarPanel()
    await waitFor(() => expect(filas()).toHaveLength(1))
    expect(within(encabezado(/^Estado/)).getByRole('button', { name: 'Estado, En reparación' })).toBeTruthy()

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Activos' }), { button: 0 })
    await waitFor(() => expect(consulta(router).get('estado')).toBe('activo'))
    await waitFor(() => expect(filas()).toHaveLength(1))
    fireEvent.click(within(encabezado(/^Estado/)).getByRole('button', { name: 'Estado, Activos' }))
    const otraVez = await screen.findByRole('radiogroup', { name: 'Estado' })
    expect((within(otraVez).getByRole('radio', { name: 'Activos' }) as HTMLInputElement).checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }))
    await waitFor(() => expect(consulta(router).has('estado')).toBe(false))
    expect(screen.getByRole('tab', { name: 'Todos' }).getAttribute('aria-selected')).toBe('true')
    await cerrarPanel()
    await waitFor(() => expect(filas()).toHaveLength(2))
    expect(within(encabezado(/^Estado/)).getByRole('button', { name: 'Estado' })).toBeTruthy()
  })

  it('la categoría del encabezado pone ?categoria=, cambia su nombre, vuelve a la página 1 y se limpia', async () => {
    const { f, router } = abrir('/admin/activos', muchosActivos())
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(filas()).toHaveLength(7))
    fireEvent.click(within(encabezado(/^Categoría/)).getByRole('button', { name: 'Categoría' }))
    const grupo = await screen.findByRole('radiogroup', { name: 'Categoría' })
    expect(screen.queryByRole('button', { name: 'Limpiar' })).toBeNull()
    fireEvent.click(within(grupo).getByRole('radio', { name: 'Mobiliario' }))
    await waitFor(() => expect(consulta(router).get('categoria')).toBe(MOBILIARIO))
    const pedidasCategoria = pedidas(f, `categoria_id=${MOBILIARIO}`)
    expect(pedidasCategoria.length).toBeGreaterThan(0)
    expect(pedidasCategoria.every((url) => url.includes('pagina=1'))).toBe(true)
    await cerrarPanel()
    await waitFor(() => expect(filas()).toHaveLength(25))
    const boton = within(encabezado(/^Categoría/)).getByRole('button', { name: 'Categoría, Mobiliario' })
    fireEvent.click(boton)
    await screen.findByRole('radiogroup', { name: 'Categoría' })
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }))
    await waitFor(() => expect(consulta(router).has('categoria')).toBe(false))
  })

  it('la ubicación del encabezado busca, pone ?ubicacion=, vuelve a la página 1 y «Todas las ubicaciones» la quita', async () => {
    const { f, router } = abrir('/admin/activos', muchosActivos())
    await waitFor(() => expect(filas()).toHaveLength(25))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    await waitFor(() => expect(filas()).toHaveLength(7))
    fireEvent.click(within(encabezado(/^Ubicación/)).getByRole('combobox', { name: 'Ubicación' }))
    fireEvent.change(await screen.findByPlaceholderText('Buscar sala o box…'), { target: { value: 'admin' } })
    await waitFor(() => expect(screen.queryByRole('option', { name: /Consultorio 1/ })).toBeNull())
    fireEvent.click(screen.getByRole('option', { name: /Administración/ }))
    await waitFor(() => expect(consulta(router).get('ubicacion')).toBe(ADMINISTRACION))
    const pedidasUbicacion = pedidas(f, `ubicacion_id=${ADMINISTRACION}`)
    expect(pedidasUbicacion.length).toBeGreaterThan(0)
    expect(pedidasUbicacion.every((url) => url.includes('pagina=1'))).toBe(true)
    await waitFor(() => expect(filas()).toHaveLength(25))
    const picker = within(encabezado(/^Ubicación/)).getByRole('combobox', { name: 'Ubicación, Administración' })
    fireEvent.click(picker)
    fireEvent.click(await screen.findByRole('option', { name: 'Todas las ubicaciones' }))
    await waitFor(() => expect(consulta(router).has('ubicacion')).toBe(false))
  })

  it('con filtro, el título de la columna se ve oscuro; sin filtro, tenue', async () => {
    abrir(`/admin/activos?ubicacion=${BOX}`)
    await waitFor(() => expect(filas()).toHaveLength(1))
    expect(within(encabezado(/^Ubicación/)).getByText('Ubicación').className).toContain('text-foreground')
    expect(within(encabezado(/^Categoría/)).getByRole('button', { name: 'Categoría' }).className).not.toMatch(/(^|\s)text-foreground/)
    cleanup()
    abrir('/admin/activos')
    await waitFor(() => expect(filas()).toHaveLength(2))
    expect(within(encabezado(/^Ubicación/)).getByText('Ubicación').className).not.toContain('text-foreground')
  })

  it('«Orden» no tiene «Limpiar»; Categoría y Estado sí, con un valor elegido', async () => {
    abrir('/admin/activos?orden=nombre&dir=desc', catalogoDemo('admin'), { movil: true })
    expect(await screen.findByRole('link', { name: /Silla ergonómica/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Orden/ }))
    const panel = (await screen.findByRole('radiogroup', { name: 'Orden' })).closest('[role="dialog"]') as HTMLElement
    expect(within(panel).getAllByRole('radio')).toHaveLength(7)
    expect(within(panel).queryByRole('button', { name: 'Limpiar' })).toBeNull()
    fireEvent.click(within(panel).getByRole('radio', { name: 'Precio mayor a menor' }))
    await waitFor(() => expect(within(panel).getByRole('radio', { name: 'Precio mayor a menor' }).matches(':checked')).toBe(true))
    expect(within(panel).queryByRole('button', { name: 'Limpiar' })).toBeNull()
    await cerrarPanel()
    cleanup()

    abrir(`/admin/activos?categoria=${MOBILIARIO}`, catalogoDemo('admin'), { movil: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Categoría, Mobiliario' }))
    await screen.findByRole('radiogroup', { name: 'Categoría' })
    expect(screen.getByRole('button', { name: 'Limpiar' })).toBeTruthy()
    cleanup()

    abrir(`/admin/activos?categoria=${MOBILIARIO}&estado=activo`)
    await waitFor(() => expect(filas()).toHaveLength(1))
    fireEvent.click(within(encabezado(/^Categoría/)).getByRole('button', { name: 'Categoría, Mobiliario' }))
    await screen.findByRole('radiogroup', { name: 'Categoría' })
    expect(screen.getByRole('button', { name: 'Limpiar' })).toBeTruthy()
    await cerrarPanel()
    fireEvent.click(within(encabezado(/^Estado/)).getByRole('button', { name: 'Estado, Activos' }))
    await screen.findByRole('radiogroup', { name: 'Estado' })
    expect(screen.getByRole('button', { name: 'Limpiar' })).toBeTruthy()
  })

  it('el subtítulo conserva su forma mientras carga y no muestra el total anterior', async () => {
    const catalogo = muchosActivos()
    const soltar = colgarLista(catalogo, (url) => url.includes('pagina=2') || url.includes('estado=activo'))
    abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(25))
    const subtitulo = () => screen.getByText(/· una fila por unidad física$/)
    expect(subtitulo().textContent).toBe('32 registrados · una fila por unidad física')

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente ›' }))
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    expect(subtitulo().textContent).toMatch(/registrados · una fila por unidad física$/)
    expect(subtitulo().textContent).not.toMatch(/32/)
    expect(screen.queryByText('Una fila por unidad física')).toBeNull()
    soltar()
    await waitFor(() => expect(filas()).toHaveLength(7))
    expect(subtitulo().textContent).toBe('32 registrados · una fila por unidad física')

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Activos' }), { button: 0 })
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    expect(subtitulo().textContent).toMatch(/encontrados · una fila por unidad física$/)
    expect(subtitulo().textContent).not.toMatch(/32/)
    soltar()
    await waitFor(() => expect(subtitulo().textContent).toBe('32 encontrados · una fila por unidad física'))
  })
})

describe('Encabezado fijo en escritorio (spec 021, C3)', () => {
  const encabezado = (nombre: RegExp) => screen.getByRole('columnheader', { name: nombre })
  const ADMINISTRACION = '00000000-0000-4000-8000-0000000000a2'

  function encabezadosConControl() {
    expect(within(encabezado(/^Categoría/)).getByRole('button', { name: /^Categoría/ })).toBeTruthy()
    expect(within(encabezado(/^Ubicación/)).getByRole('combobox', { name: /^Ubicación/ })).toBeTruthy()
    expect(within(encabezado(/^Estado/)).getByRole('button', { name: /^Estado/ })).toBeTruthy()
  }

  it('mientras carga, a 1440 px, los encabezados están con su control y su aria-sort', async () => {
    const catalogo = catalogoDemo('admin')
    const soltar = colgarLista(catalogo, (url) => url.startsWith('/api/activos?'))
    abrir('/admin/activos?orden=codigo&dir=desc', catalogo)
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    await waitFor(() => encabezadosConControl())
    expect(encabezado(/^Código/).getAttribute('aria-sort')).toBe('descending')
    expect(encabezado(/^Nombre/).getAttribute('aria-sort')).toBe('none')
    expect(encabezado(/^Precio de compra/).getAttribute('aria-sort')).toBe('none')
    expect(sinFilasDeDatos()).toBe(true)
    soltar()
    await waitFor(() => expect(filas()).toHaveLength(2))
  })

  it('con «Nada coincide» y una categoría, su encabezado sigue y su «Limpiar» quita solo la categoría', async () => {
    const { router } = abrir(`/admin/activos?categoria=${MOBILIARIO}&ubicacion=${ADMINISTRACION}&estado=activo&orden=nombre&dir=asc`)
    expect(await screen.findByText('Nada coincide')).toBeTruthy()
    expect(within(screen.getByRole('table', { name: 'Activos' })).getByText('Nada coincide')).toBeTruthy()
    await waitFor(() => encabezadosConControl())
    const disparador = within(encabezado(/^Categoría/)).getByRole('button', { name: 'Categoría, Mobiliario' })
    fireEvent.click(disparador)
    await screen.findByRole('radiogroup', { name: 'Categoría' })
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }))
    await waitFor(() => expect(consulta(router).has('categoria')).toBe(false))
    const q = consulta(router)
    expect(q.get('ubicacion')).toBe(ADMINISTRACION)
    expect(q.get('estado')).toBe('activo')
    expect(q.get('orden')).toBe('nombre')
    expect(q.get('dir')).toBe('asc')
    await waitFor(() => expect(document.activeElement).toBe(disparador))
  })

  it('el vacío de la pestaña y «Aún no hay activos» también llevan los encabezados', async () => {
    abrir('/admin/activos?estado=en_reparacion')
    expect(await screen.findByText('No hay activos en reparación')).toBeTruthy()
    await waitFor(() => encabezadosConControl())
    cleanup()
    abrir('/admin/activos', crearCatalogo())
    expect(await screen.findByText('Aún no hay activos')).toBeTruthy()
    expect(within(screen.getByRole('table', { name: 'Activos' })).getByRole('link', { name: 'Ir a escanear' })).toBeTruthy()
    encabezadosConControl()
  })

  it('al elegir en Categoría, Estado o Ubicación con la consulta colgada, el foco vuelve al mismo disparador', async () => {
    const catalogo = muchosActivos()
    const soltar = colgarLista(
      catalogo,
      (url) => url.startsWith('/api/activos?') && (url.includes('categoria_id=') || url.includes('estado=') || url.includes('ubicacion_id=')),
    )
    abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(25))
    await waitFor(() => expect((within(encabezado(/^Ubicación/)).getByRole('combobox') as HTMLButtonElement).disabled).toBe(false))

    const categoria = within(encabezado(/^Categoría/)).getByRole('button', { name: 'Categoría' })
    fireEvent.click(categoria)
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'Categoría' })).getByRole('radio', { name: 'Mobiliario' }))
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(categoria))
    expect(categoria.isConnected).toBe(true)
    expect(screen.queryByRole('radiogroup', { name: 'Categoría' })).toBeNull()
    soltar()
    await waitFor(() => expect(filas().length).toBeGreaterThan(0))
    expect(within(encabezado(/^Categoría/)).getByRole('button', { name: 'Categoría, Mobiliario' })).toBe(categoria)

    const estado = within(encabezado(/^Estado/)).getByRole('button', { name: 'Estado' })
    fireEvent.click(estado)
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'Estado' })).getByRole('radio', { name: 'En reparación' }))
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(estado))
    soltar()
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Cargando activos' })).toBeNull())
    expect(within(encabezado(/^Estado/)).getByRole('button', { name: 'Estado, En reparación' })).toBe(estado)

    const ubicacion = within(encabezado(/^Ubicación/)).getByRole('combobox', { name: 'Ubicación' })
    fireEvent.click(ubicacion)
    fireEvent.click(await screen.findByRole('option', { name: /Administración/ }))
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(ubicacion))
    expect(document.activeElement).not.toBe(document.body)
    soltar()
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Cargando activos' })).toBeNull())
    expect(within(encabezado(/^Ubicación/)).getByRole('combobox', { name: /^Ubicación, / })).toBe(ubicacion)
  })

  it('a 375 px no hay encabezados y las tarjetas no cambian', async () => {
    abrir('/admin/activos', catalogoDemo('admin'), { movil: true })
    expect(await screen.findByRole('link', { name: /Silla ergonómica/ })).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('columnheader')).toBeNull()
  })

  // Menor d: mientras carga, el lector oye un texto natural, no «Contando registrados…».
  it('mientras carga, el subtítulo se lee «Cargando el total» y lo visible queda oculto al lector', async () => {
    const catalogo = catalogoDemo('admin')
    const soltar = colgarLista(catalogo, (url) => url.startsWith('/api/activos?'))
    abrir('/admin/activos', catalogo)
    expect(await screen.findByRole('status', { name: 'Cargando activos' })).toBeTruthy()
    const visible = screen.getByText(/registrados · una fila por unidad física$/)
    expect(visible.closest('[aria-hidden="true"]')).toBeTruthy()
    const subtitulo = visible.parentElement as HTMLElement
    expect(within(subtitulo).getByText('Cargando el total').className).toContain('sr-only')
    expect(document.body.textContent ?? '').not.toMatch(/Contando/)
    soltar()
    await waitFor(() => expect(screen.getByText('2 registrados · una fila por unidad física')).toBeTruthy())
    expect(screen.queryByText('Cargando el total')).toBeNull()
  })

  // Menor e: mientras cargan las ubicaciones, el combobox del encabezado se llama
  // «Ubicación» y el «Cargando ubicaciones…» es su descripción.
  it('mientras cargan las ubicaciones, el combobox se llama «Ubicación» y lo describe «Cargando ubicaciones…»', async () => {
    const catalogo = catalogoDemo('admin')
    const original = catalogo.manejador
    let soltar: () => void = () => {}
    catalogo.manejador = (url, init) =>
      url === '/api/ubicaciones' ? new Promise<Response>((r) => (soltar = () => r(original(url, init) as Response))) : original(url, init)
    abrir('/admin/activos', catalogo)
    await waitFor(() => expect(filas()).toHaveLength(2))
    const combo = within(encabezado(/^Ubicación/)).getByRole('combobox', { name: 'Ubicación' })
    expect((combo as HTMLButtonElement).disabled).toBe(true)
    expect(descripcion(combo)).toBe('Cargando ubicaciones…')
    soltar()
    await waitFor(() => expect((combo as HTMLButtonElement).disabled).toBe(false))
    expect(descripcion(combo)).toBe('')
  })
})

describe('ficha', () => {
  it('muestra los datos reales con precio para el admin', async () => {
    abrir('/admin/activos/000123')
    expect(await screen.findByRole('heading', { level: 1, name: 'Silla ergonómica' })).toBeTruthy()
    // 015-T7: la ruta va en el encabezado y en la tarjeta «Ubicación».
    expect(screen.getByText('Consultorio 1 › Box 2', { selector: 'dd' })).toBeTruthy()
    expect(screen.getByText('$ 389.900,00')).toBeTruthy()
    expect(screen.getByText('Rimax')).toBeTruthy()
  })
})
