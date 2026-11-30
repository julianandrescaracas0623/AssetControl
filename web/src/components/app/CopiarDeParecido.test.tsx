import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import { routes } from '@/router'
import { catalogoDemo } from '@/test/catalogo'
import { simularAncho, simularEscritorio } from '@/test/matchMedia'
import { llamadas, simularSesion } from '@/test/sesion'

// Spec 022, T5 (D3, req. 7–11): «Copiar de un parecido» copia solo nombre y categoría, para
// los dos roles; el alta es normal (sin `copiar_de`); el buscador pide desde 2 caracteres,
// dice «Buscando…» sin filas viejas y cada fila trae nombre, código, categoría y ruta, nunca
// precio. A 375 px va después del código y antes de Nombre, en las dos altas.

afterEach(cleanup)

type Opciones = { movil?: boolean; filtraPrecio?: boolean; retener?: (url: string) => boolean }

function abrir(path: string, rol: Rol, { movil = true, filtraPrecio, retener }: Opciones = {}) {
  if (movil) simularAncho({ movil: true })
  else simularEscritorio()
  const catalogo = catalogoDemo(rol, { filtraPrecio })
  const f = simularSesion(rol, (url, init) => (retener?.(url) ? new Promise<Response>(() => {}) : catalogo.manejador(url, init)))
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
  return { f, catalogo }
}

const busquedas = (f: ReturnType<typeof simularSesion>) =>
  f.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/activos?'))

const posts = (f: ReturnType<typeof simularSesion>) =>
  llamadas(f, '/api/activos')
    .filter(([, init]) => init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)

/** Radix devuelve el foco al selector en un `setTimeout(0)` al cerrarse: esperarlo. */
const focoDevuelto = () => act(() => new Promise((listo) => setTimeout(listo, 0)))
const pausa = (ms: number) => act(() => new Promise((listo) => setTimeout(listo, ms)))

const valor = (nombre: RegExp, rol: 'textbox' | 'combobox' = 'textbox') => (screen.getByRole(rol, { name: nombre }) as HTMLInputElement).value

async function abrirBuscador() {
  fireEvent.click(await screen.findByRole('combobox', { name: /Copiar de un parecido/ }))
  return screen.findByRole('combobox', { name: 'Buscar activo parecido' })
}

async function copiarSilla() {
  fireEvent.change(await abrirBuscador(), { target: { value: 'silla' } })
  fireEvent.click(await screen.findByRole('option', { name: /Silla ergonómica/ }))
  await focoDevuelto()
}

async function elegir(etiqueta: RegExp, opcion: string) {
  const disparador = screen.getByRole('combobox', { name: etiqueta })
  await waitFor(() => expect(disparador.hasAttribute('disabled')).toBe(false))
  fireEvent.click(disparador)
  fireEvent.click(await screen.findByRole('option', { name: opcion }))
}

const ALTAS: { nombre: string; path: string; rol: Rol }[] = [
  { nombre: 'alta del marco, admin', path: '/app/activos/nuevo?codigo=nuevo-60', rol: 'admin' },
  { nombre: 'alta del marco, contador', path: '/app/activos/nuevo?codigo=nuevo-61', rol: 'contador' },
  { nombre: 'alta del conteo, admin', path: '/contar/nuevo?codigo=nuevo-62', rol: 'admin' },
  { nombre: 'alta del conteo, contador', path: '/contar/nuevo?codigo=nuevo-63', rol: 'contador' },
]

describe('copiar de un parecido: solo nombre y categoría (022-T5, D3)', () => {
  it.each(ALTAS)('$nombre: rellena nombre y categoría, deja lo demás y el alta no lleva copiar_de', async ({ path, rol }) => {
    const { f } = abrir(path, rol, { filtraPrecio: false })
    if (path.startsWith('/contar')) fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
    else fireEvent.click(await screen.findByRole('checkbox', { name: /Revisé que coincide/ }))
    // En el teléfono del conteo, «Más datos» empieza plegado.
    const masDatos = screen.queryByRole('button', { name: /Más datos/ })
    if (masDatos) fireEvent.click(masDatos)
    fireEvent.change(await screen.findByRole('combobox', { name: /Marca/ }), { target: { value: 'LG' } })
    await copiarSilla()
    // Nombre y categoría, editables.
    const nombre = screen.getByRole('combobox', { name: /Nombre/ }) as HTMLInputElement
    expect(nombre.value).toBe('Silla ergonómica')
    expect(nombre.disabled).toBe(false)
    expect(screen.getByRole('combobox', { name: /Categoría/ }).textContent).toContain('Mobiliario')
    // Lo demás queda como estaba: marca «LG» (no «Rimax»), precio vacío y a la vista.
    expect(valor(/Marca/, 'combobox')).toBe('LG')
    expect(valor(/Precio de compra/)).toBe('')
    expect(valor(/Serial/)).toBe('')
    // El disparador dice qué se copió; ya no hay aviso «Se copia de…».
    expect(screen.getByRole('combobox', { name: /Copiar de un parecido/ }).textContent).toContain('Silla ergonómica · 000123')
    expect(screen.queryByText(/Se copia de/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Quitar la copia' })).toBeNull()
    // El precio del parecido nunca llega al formulario (ni para el admin).
    expect(document.body.textContent).not.toContain('389')
    fireEvent.change(nombre, { target: { value: 'Silla ergonómica gris' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '120.000' } })
    await elegir(/Ubicación/, 'Administración')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [cuerpo] = posts(f)
    expect(cuerpo).not.toHaveProperty('copiar_de')
    expect(cuerpo).toMatchObject({
      nombre: 'Silla ergonómica gris',
      categoria_id: '00000000-0000-4000-8000-0000000000c2',
      precio_compra: '120000.00',
      ubicacion_id: '00000000-0000-4000-8000-0000000000a2',
      marca: 'LG',
      modelo: null,
      serial: null,
      subtipo: 'Silla ergonómica gris',
    })
    if (rol === 'contador') expect(document.body.textContent).not.toContain('120.000')
  })

  it('no toca la ubicación elegida ni la llena si está vacía', async () => {
    abrir('/app/activos/nuevo?codigo=nuevo-64', 'admin')
    await screen.findByRole('checkbox', { name: /Revisé que coincide/ })
    await copiarSilla()
    expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).not.toContain('Box 2')
    await elegir(/Ubicación/, 'Administración')
    fireEvent.change(await abrirBuscador(), { target: { value: 'impre' } })
    fireEvent.click(await screen.findByRole('option', { name: /Impresora multifuncional/ }))
    await focoDevuelto()
    expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).toContain('Administración')
    expect(valor(/Nombre/, 'combobox')).toBe('Impresora multifuncional')
  })

  it('el subtipo sigue al nombre copiado si no se tocó', async () => {
    abrir('/app/activos/nuevo?codigo=nuevo-65', 'contador')
    await screen.findByRole('checkbox', { name: /Revisé que coincide/ })
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Mesa' } })
    await copiarSilla()
    expect(valor(/Subtipo/, 'combobox')).toBe('Silla ergonómica')
  })

  it('copiar no pisa un subtipo ya tocado', async () => {
    const { f } = abrir('/app/activos/nuevo?codigo=nuevo-66', 'admin')
    fireEvent.click(await screen.findByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla' } })
    fireEvent.change(screen.getByRole('combobox', { name: /Subtipo/ }), { target: { value: 'Silla de espera' } })
    await copiarSilla()
    expect(valor(/Nombre/, 'combobox')).toBe('Silla ergonómica')
    expect(valor(/Subtipo/, 'combobox')).toBe('Silla de espera')
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '50.000' } })
    await elegir(/Ubicación/, 'Administración')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(posts(f)[0]).toMatchObject({ nombre: 'Silla ergonómica', subtipo: 'Silla de espera' })
  })

  it('el texto de ayuda dice qué copia, para los dos roles', async () => {
    for (const rol of ['admin', 'contador'] as const) {
      abrir('/app/activos/nuevo?codigo=nuevo-67', rol)
      const disparador = await screen.findByRole('combobox', { name: /Copiar de un parecido/ })
      expect(disparador.getAttribute('aria-describedby')).toBeTruthy()
      expect(document.getElementById(disparador.getAttribute('aria-describedby')!)?.textContent).toBe('Copia nombre y categoría')
      cleanup()
    }
  })
})

describe('buscador de «Copiar de un parecido» (022-T5, req. 9–10)', () => {
  it('con menos de 2 letras no pide nada y lo dice', async () => {
    const { f } = abrir('/contar/nuevo?codigo=nuevo-70', 'contador')
    const campo = await abrirBuscador()
    const lista = screen.getByRole('listbox')
    expect(within(lista).getByText('Escribe al menos 2 letras del nombre o del código')).toBeTruthy()
    fireEvent.change(campo, { target: { value: 's' } })
    await pausa(400)
    fireEvent.change(campo, { target: { value: '  s  ' } })
    await pausa(400)
    expect(busquedas(f)).toEqual([])
    expect(within(lista).getByText('Escribe al menos 2 letras del nombre o del código')).toBeTruthy()
    expect(within(lista).queryAllByRole('option')).toHaveLength(0)
  })

  it('desde 2 letras pide la primera página sin otros filtros, tras la pausa', async () => {
    const { f } = abrir('/contar/nuevo?codigo=nuevo-71', 'contador')
    fireEvent.change(await abrirBuscador(), { target: { value: 'si' } })
    expect(busquedas(f)).toEqual([])
    expect(await screen.findByRole('option', { name: /Silla ergonómica/ })).toBeTruthy()
    expect(busquedas(f)).toEqual(['/api/activos?q=si'])
  })

  it('mientras espera dice «Buscando…» y no deja filas de otra búsqueda', async () => {
    const { f } = abrir('/contar/nuevo?codigo=nuevo-72', 'contador', { retener: (url) => url === '/api/activos?q=impre' })
    const campo = await abrirBuscador()
    fireEvent.change(campo, { target: { value: 'silla' } })
    expect(await screen.findByRole('option', { name: /Silla ergonómica/ })).toBeTruthy()
    // En la pausa de escritura: ya no muestra lo de «silla».
    fireEvent.change(campo, { target: { value: 'impre' } })
    expect(within(screen.getByRole('listbox')).getByRole('status').textContent).toContain('Buscando…')
    expect(screen.queryByRole('option', { name: /Silla ergonómica/ })).toBeNull()
    // Con la petición en vuelo, igual.
    await waitFor(() => expect(busquedas(f)).toContain('/api/activos?q=impre'))
    expect(within(screen.getByRole('listbox')).getByRole('status').textContent).toContain('Buscando…')
    expect(screen.queryByRole('option')).toBeNull()
  })

  it('cada fila trae nombre, código, categoría y ruta', async () => {
    abrir('/contar/nuevo?codigo=nuevo-73', 'contador')
    fireEvent.change(await abrirBuscador(), { target: { value: 'silla' } })
    const fila = await screen.findByRole('option', { name: /Silla ergonómica/ })
    expect(fila.textContent).toContain('Silla ergonómica')
    expect(fila.textContent).toContain('000123')
    expect(fila.textContent).toContain('Mobiliario')
    expect(fila.textContent).toContain('Consultorio 1 › Box 2')
  })

  it('sin resultados y con error lo dice', async () => {
    const { catalogo } = abrir('/contar/nuevo?codigo=nuevo-74', 'contador')
    const campo = await abrirBuscador()
    fireEvent.change(campo, { target: { value: 'zzz' } })
    expect(await screen.findByText('Sin activos con ese nombre o código')).toBeTruthy()
    catalogo.fallar('GET /api/activos?q=otra', () => new Response('<html></html>', { status: 502 }))
    fireEvent.change(campo, { target: { value: 'otra' } })
    expect(await screen.findByText('No se pudo buscar. Intenta de nuevo.')).toBeTruthy()
  })

  it('para el contador no hay precio en el buscador ni tras copiar, aunque el servidor lo enviara', async () => {
    abrir('/contar/nuevo?codigo=nuevo-75', 'contador', { filtraPrecio: false })
    fireEvent.change(await abrirBuscador(), { target: { value: 'i' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Buscar activo parecido' }), { target: { value: 'il' } })
    await screen.findAllByRole('option')
    const lista = screen.getByRole('listbox')
    expect(lista.textContent).not.toMatch(/389|1\.390|1390|\$/)
    fireEvent.click(screen.getByRole('option', { name: /Silla ergonómica/ }))
    await focoDevuelto()
    expect(valor(/Precio de compra/)).toBe('')
    expect(document.body.textContent).not.toMatch(/389|1\.390|1390/)
  })
})

describe('lugar de «Copiar de un parecido» a 375 px (022-T5, req. 11)', () => {
  const antes = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  it.each([
    { nombre: 'alta del marco, admin', path: '/app/activos/nuevo', rol: 'admin' as Rol },
    { nombre: 'alta del marco, contador', path: '/app/activos/nuevo', rol: 'contador' as Rol },
    { nombre: 'alta del conteo, admin', path: '/contar/nuevo', rol: 'admin' as Rol },
    { nombre: 'alta del conteo, contador', path: '/contar/nuevo', rol: 'contador' as Rol },
  ])('$nombre: después del código y antes de Nombre, en el DOM y con Tab', async ({ path, rol }) => {
    abrir(path, rol)
    const codigo = await screen.findByRole('textbox', { name: /Código del sticker/ })
    const copiar = screen.getByRole('combobox', { name: /Copiar de un parecido/ })
    const nombre = screen.getByRole('combobox', { name: /Nombre/ })
    expect(antes(codigo, copiar)).toBe(true)
    expect(antes(copiar, nombre)).toBe(true)
    // Sin tabindex positivos: el orden del teclado es el del DOM.
    for (const el of [codigo, copiar, nombre]) expect(Number(el.getAttribute('tabindex') ?? 0)).toBeLessThanOrEqual(0)
    expect(document.querySelectorAll('[tabindex]:not([tabindex="0"]):not([tabindex^="-"])')).toHaveLength(0)
    // Entre el código y Nombre, el primer control enfocable que no es del código es «Copiar».
    const enfocables = [...document.querySelectorAll<HTMLElement>('input, button, select, a[href], [role=combobox]')].filter((el) => !el.hasAttribute('disabled') && el.getAttribute('tabindex') !== '-1')
    const entre = enfocables.slice(enfocables.indexOf(codigo) + 1, enfocables.indexOf(nombre))
    expect(entre.at(-1)).toBe(copiar)
  })

  it('en el teléfono, el código fijo del conteo también va antes de «Copiar»', async () => {
    abrir('/contar/nuevo?codigo=nuevo-76', 'contador')
    const codigo = await screen.findByText('NUEVO-76')
    const copiar = screen.getByRole('combobox', { name: /Copiar de un parecido/ })
    expect(antes(codigo, copiar)).toBe(true)
    expect(antes(copiar, screen.getByRole('combobox', { name: /Nombre/ }))).toBe(true)
  })
})
