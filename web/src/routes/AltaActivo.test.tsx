import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { act } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import { guardarSala } from '@/lib/conteo'
import { routes } from '@/router'
import { catalogoDemo } from '@/test/catalogo'
import { lectorFalso } from '@/test/lector'
import { simularAncho, simularEscritorio } from '@/test/matchMedia'
import { errorApi, llamadas, simularSesion } from '@/test/sesion'

// Spec 004, T6 (R3, R4, R6, Q3; A5): altas reales sin cámara, en conteo y en
// administración. El `id` se reutiliza en cada reintento; el contador no ve precios.

afterEach(cleanup)

const lector = vi.hoisted(() => ({ actual: null as ReturnType<typeof import('@/test/lector').lectorFalso> | null }))
vi.mock('@/lib/lector', async (original) => ({
  ...(await original<typeof import('@/lib/lector')>()),
  crearLectorZxing: (...args: Parameters<import('@/lib/lector').CrearLector>) => lector.actual!.crear(...args),
}))

function abrir(path: string, rol: Rol = 'admin', catalogo = catalogoDemo(rol), { movimientoReducido = false } = {}) {
  simularAncho({ movil: rol === 'contador', movimientoReducido })
  const f = simularSesion(rol, catalogo.manejador)
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
  return { f, catalogo }
}

const posts = (f: ReturnType<typeof simularSesion>) =>
  llamadas(f, '/api/activos')
    .filter(([, init]) => init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>)

async function elegir(etiqueta: RegExp, opcion: string) {
  const disparador = screen.getByRole('combobox', { name: etiqueta })
  await waitFor(() => expect(disparador.hasAttribute('disabled')).toBe(false))
  fireEvent.click(disparador)
  fireEvent.click(await screen.findByRole('option', { name: opcion }))
}

async function elegirSelect(etiqueta: RegExp, opcion: string) {
  const disparador = screen.getByRole('combobox', { name: etiqueta })
  await waitFor(() => expect(disparador.hasAttribute('disabled')).toBe(false))
  fireEvent.keyDown(disparador, { key: 'Enter' })
  fireEvent.click(await screen.findByRole('option', { name: opcion }))
}

describe('alta en administración', () => {
  it('no guarda sin código, nombre, precio, categoría ni ubicación', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await screen.findByRole('heading', { level: 1, name: 'Registrar activo' })
    expect(screen.getByText('Lista cerrada de la empresa.')).toBeTruthy() // spec 025, T2 (req. 1): ayuda de Categoría
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    for (const mensaje of ['Escanea o escribe el código del sticker', 'Escribe el nombre', 'Escribe el precio', 'Elige la categoría', 'Elige la ubicación']) {
      expect(screen.getByText(mensaje)).toBeTruthy()
    }
    expect(posts(f)).toHaveLength(0)
  })

  it('avisa que un código ya existe y enlaza al activo', async () => {
    abrir('/admin/activos/nuevo')
    fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: '000123' } })
    expect(await screen.findByText(/Ese código ya existe: Silla ergonómica/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Abrir activo' }).getAttribute('href')).toBe('/app/activos/000123')
  })

  // 022-T5 (D3): antes copiaba también precio, marca, modelo, subtipo y ubicación; ahora
  // solo nombre y categoría, y el admin escribe el precio.
  it('copia de un parecido (solo nombre y categoría) y guarda con el precio canónico que escribe el admin', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'ac-0458' } })
    expect(await screen.findByText('Código libre')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.click(screen.getByRole('combobox', { name: /Copiar de un parecido/ }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'Buscar activo parecido' }), { target: { value: 'silla' } })
    fireEvent.click(await screen.findByRole('option', { name: /Silla ergonómica/ }))
    expect((screen.getByRole('combobox', { name: /Nombre/ }) as HTMLInputElement).value).toBe('Silla ergonómica')
    expect((screen.getByRole('textbox', { name: /Precio de compra/ }) as HTMLInputElement).value).toBe('')
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '389.900' } })
    await elegir(/Ubicación/, 'Consultorio 1 › Box 2')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [cuerpo] = posts(f)
    expect(cuerpo).toMatchObject({
      codigo: 'AC-0458',
      nombre: 'Silla ergonómica',
      precio_compra: '389900.00',
      categoria_id: '00000000-0000-4000-8000-0000000000c2',
      ubicacion_id: '00000000-0000-4000-8000-0000000000a4',
      marca: null,
      subtipo: 'Silla ergonómica',
    })
    expect(cuerpo).not.toHaveProperty('copiar_de')
    expect(String(cuerpo.id)).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('un error de red ofrece reintentar con el mismo id', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    catalogo.fallar('POST /api/activos', () => new Response('<html></html>', { status: 502 }))
    fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'NUEVO-1' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Lámpara' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '120.000' } })
    await elegirSelect(/Categoría/, 'Mobiliario')
    await elegir(/Ubicación/, 'Administración')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(primero.precio_compra).toBe('120000.00')
  })
})

describe('alta en el modo conteo', () => {
  // 022-T5 (D3): antes el contador duplicaba (`copiar_de`, el servidor copiaba el precio);
  // ahora copia nombre y categoría, escribe el precio y el alta es normal, sin `copiar_de`.
  it('el contador copia nombre y categoría, escribe el precio sin volver a verlo y el alta no lleva copiar_de', async () => {
    const { f } = abrir('/contar/nuevo?codigo=ac-0500', 'contador')
    expect(await screen.findByText('AC-0500')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Coincide' }))
    fireEvent.click(screen.getByRole('combobox', { name: /Copiar de un parecido/ }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'Buscar activo parecido' }), { target: { value: 'silla' } })
    fireEvent.click(await screen.findByRole('option', { name: /Silla ergonómica/ }))
    const precio = screen.getByRole('textbox', { name: /Precio/ }) as HTMLInputElement
    expect(precio.value).toBe('')
    fireEvent.change(precio, { target: { value: '250.000' } })
    await elegir(/Ubicación/, 'Administración')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [cuerpo] = posts(f)
    expect(cuerpo).not.toHaveProperty('copiar_de')
    expect(cuerpo).toMatchObject({
      codigo: 'AC-0500',
      nombre: 'Silla ergonómica',
      categoria_id: '00000000-0000-4000-8000-0000000000c2',
      precio_compra: '250000.00',
      ubicacion_id: '00000000-0000-4000-8000-0000000000a2',
    })
    expect(document.body.textContent).not.toContain('389')
    expect(document.body.textContent).not.toContain('250.000')
  })

  it('un código que ya existe ofrece abrir el activo', async () => {
    const { catalogo } = abrir('/contar/nuevo?codigo=NUEVO-2', 'contador')
    catalogo.activos.push({ ...catalogo.activos[0], id: '00000000-0000-4000-8000-0000000000d9', codigo: 'NUEVO-2' })
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio/ }), { target: { value: '10' } })
    await elegirSelect(/Categoría/, 'Mobiliario')
    await elegir(/Ubicación/, 'Administración')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await screen.findByText('Ese código ya está registrado')
    expect(within(aviso.closest('[data-slot=alert]')!).getByRole('link', { name: 'Abrir activo' }).getAttribute('href')).toBe('/contar/activo/NUEVO-2')
  })

  it('un precio en formato colombiano se envía canónico; uno mal escrito se marca', async () => {
    const { f, catalogo } = abrir('/contar/nuevo?codigo=NUEVO-3', 'contador')
    catalogo.fallar('POST /api/activos', () => errorApi(400, 'ubicacion_invalida', 'Elige una sala o un box activos.'))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    const precio = screen.getByRole('textbox', { name: /Precio/ })
    fireEvent.change(precio, { target: { value: '1.2.3' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Consultorio 1 › Box 2')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(screen.getByText('Escribe el precio en pesos, por ejemplo 389.900')).toBeTruthy()
    fireEvent.change(precio, { target: { value: '1.250.000,50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Elige una sala o un box activos.')).toBeTruthy()
    expect(posts(f)[0].precio_compra).toBe('1250000.50')
  })
})

describe('sugerencias (T7)', () => {
  it('al enfocar nombre y marca sugiere lo ya registrado, sin precio', async () => {
    const { f } = abrir('/contar/nuevo?codigo=NUEVO-4', 'contador')
    const nombre = await screen.findByRole('combobox', { name: /Nombre/ })
    fireEvent.focus(nombre)
    fireEvent.change(nombre, { target: { value: 'sil' } })
    const lista = document.getElementById(nombre.getAttribute('list')!)!
    await waitFor(() => expect([...lista.querySelectorAll('option')].map((o) => o.value)).toEqual(['Silla ergonómica']))
    const pedidas = f.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/activos/sugerencias'))
    expect(pedidas.at(-1)).toBe('/api/activos/sugerencias?campo=nombre&q=sil')
    expect(lista.textContent).not.toContain('389')
  })
})

describe('escanear en administración (T8)', () => {
  it('la cámara llena el código normalizado y cierra el visor', async () => {
    lector.actual = lectorFalso()
    abrir('/admin/activos/nuevo')
    fireEvent.click(await screen.findByRole('button', { name: 'Usar la cámara' }))
    await screen.findByText('Cámara activa')
    act(() => lector.actual!.leer('ac-0777'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect((screen.getByRole('textbox', { name: /Código del sticker/ }) as HTMLInputElement).value).toBe('AC-0777')
    expect(lector.actual.detenido).toBe(1)
  })

  // Una lectura que no cumple Q1 (espacios, caracteres inválidos) no toca el campo ni cierra
  // el visor: avisa, igual que el escáner del conteo (Escanear.tsx, Escritorio.tsx).
  it('una lectura que no es de un sticker no cambia el código, deja el visor abierto y avisa', async () => {
    const error = vi.spyOn(toast, 'error')
    const exito = vi.spyOn(toast, 'success')
    lector.actual = lectorFalso()
    abrir('/admin/activos/nuevo')
    const campo = (await screen.findByRole('textbox', { name: /Código del sticker/ })) as HTMLInputElement
    fireEvent.change(campo, { target: { value: 'AC-0100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Usar la cámara' }))
    await screen.findByText('Cámara activa')
    act(() => lector.actual!.leer('AC 0778 texto con espacios'))
    expect(error).toHaveBeenCalledWith('Ese código no es de un sticker de inventario: AC 0778 texto con espacios')
    expect(exito).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(lector.actual.detenido).toBe(0)
    expect(campo.value).toBe('AC-0100')
    error.mockRestore()
    exito.mockRestore()
  })
})

// Spec 015, T10 (R11; Q9 = A; maquetas t10-registrar-A, t10-registrar-otro, t10-contar-nuevo):
// dos columnas en escritorio, foco inicial, Enter del lector en el código pasa a Nombre,
// Enter guarda en los demás campos y Ctrl+Enter es «Guardar y registrar otro». Spec 022, T4
// (D4): «registrar otro» conserva solo categoría y ubicación; marca, modelo y serial vuelven a
// «No aplica» y el subtipo vuelve a seguir al nombre (antes conservaba marca, modelo y subtipo).

const valor = (nombre: RegExp, rol: 'textbox' | 'combobox' = 'textbox') => (screen.getByRole(rol, { name: nombre }) as HTMLInputElement).value

/** El control «No aplica» de marca, modelo o serial (spec 022, T4). */
const noAplica = (campo: string) => screen.getByRole('button', { name: `${campo}: no aplica` })

async function llenarAdmin(codigo: string) {
  const campoCodigo = await screen.findByRole('textbox', { name: /Código del sticker/ })
  fireEvent.change(campoCodigo, { target: { value: codigo } })
  fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
  fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla auxiliar' } })
  fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '1.250.000' } })
  await elegirSelect(/Categoría/, 'Mobiliario')
  await elegir(/Ubicación/, 'Consultorio 1 › Box 2')
  fireEvent.change(screen.getByRole('combobox', { name: /Marca/ }), { target: { value: 'Ergodent' } })
  fireEvent.change(screen.getByRole('combobox', { name: /Modelo/ }), { target: { value: 'SA-40' } })
  fireEvent.change(screen.getByRole('combobox', { name: /Subtipo/ }), { target: { value: 'Silla' } })
  fireEvent.change(screen.getByRole('textbox', { name: /Serial/ }), { target: { value: 'EG-1' } })
  await focoDevuelto()
}

/** Radix devuelve el foco al selector en un `setTimeout(0)` al cerrarse: esperarlo. */
const focoDevuelto = () => act(() => new Promise((listo) => setTimeout(listo, 0)))

describe('Registrar activo mejorado en administración (015-T10)', () => {
  it('el foco empieza en el código y su Enter pasa a Nombre sin guardar', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    const codigo = await screen.findByRole('textbox', { name: /Código del sticker/ })
    await waitFor(() => expect(document.activeElement).toBe(codigo))
    fireEvent.change(codigo, { target: { value: 'NUEVO-10' } })
    fireEvent.keyDown(codigo, { key: 'Enter' })
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: /Nombre/ }))
    expect(posts(f)).toHaveLength(0)
  })

  it('«Más datos» está a la vista sin desplegar y el resumen muestra lo que conserva «registrar otro»', async () => {
    abrir('/admin/activos/nuevo')
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    expect(screen.getByRole('textbox', { name: /Serial/ })).toBeTruthy()
    expect(screen.getByRole('combobox', { name: /Subtipo/ })).toBeTruthy()
    const resumen = screen.getByRole('region', { name: 'Resumen' })
    // 022-T4 (D4): antes decía «Conserva categoría, ubicación, marca, modelo y subtipo…».
    expect(resumen.textContent).toContain('Conserva categoría y ubicación. Lo demás vuelve a empezar.')
    expect(resumen.textContent).not.toMatch(/marca|modelo|subtipo/i)
    expect(within(resumen).getByRole('switch', { name: /Varias unidades iguales/ }).getAttribute('aria-checked')).toBe('false')
  })

  it('el resumen refleja lo escrito, con el precio en COP', async () => {
    abrir('/admin/activos/nuevo')
    await llenarAdmin('nuevo-11')
    const resumen = screen.getByRole('region', { name: 'Resumen' })
    await waitFor(() => expect(resumen.textContent).toContain('NUEVO-11'))
    expect(resumen.textContent).toContain('Silla auxiliar')
    expect(resumen.textContent).toContain('Mobiliario')
    expect(resumen.textContent).toContain('Consultorio 1 › Box 2')
    expect(resumen.textContent).toContain('$ 1.250.000,00')
  })

  it('Enter en un campo de datos guarda', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-12')
    fireEvent.keyDown(screen.getByRole('textbox', { name: /Precio de compra/ }), { key: 'Enter' })
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(posts(f)).toHaveLength(1)
  })

  it('Ctrl+Enter guarda y deja el formulario listo para otro (D4), con el foco en el código', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-13')
    expect(await screen.findByText('Código libre')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('textbox', { name: /Serial/ }), { key: 'Enter', ctrlKey: true })
    const aviso = (await screen.findByText(/Ahora escanea el siguiente sticker/)).closest('[data-kit=aviso]') as HTMLElement // 022-T6: sin role vivo
    expect(aviso.textContent).toContain('Silla auxiliar · NUEVO-13')
    expect(within(aviso).getByRole('link', { name: 'Ver el activo' }).getAttribute('href')).toBe('/app/activos/NUEVO-13')
    const codigo = screen.getByRole('textbox', { name: /Código del sticker/ })
    await waitFor(() => expect(document.activeElement).toBe(codigo))
    expect((codigo as HTMLInputElement).value).toBe('')
    // El aviso de «ya existe» del código anterior no se queda pegado al campo vacío.
    await act(() => new Promise((listo) => setTimeout(listo, 100)))
    expect(screen.queryByText(/Ese código ya existe/)).toBeNull()
    expect(codigo.getAttribute('aria-invalid')).toBe('false')
    expect(valor(/Nombre/, 'combobox')).toBe('')
    expect(valor(/Precio de compra/)).toBe('')
    expect(valor(/Serial/)).toBe('')
    // 022-T4 (D4): marca, modelo y serial ya no se conservan; vuelven a «No aplica». El
    // subtipo (tocado en el activo anterior) vuelve a seguir al nombre, vacío.
    expect(valor(/Marca/, 'combobox')).toBe('')
    expect(valor(/Modelo/, 'combobox')).toBe('')
    expect(valor(/Subtipo/, 'combobox')).toBe('')
    for (const campo of ['Marca', 'Modelo', 'Serial']) expect(noAplica(campo).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('combobox', { name: /Categoría/ }).textContent).toContain('Mobiliario')
    expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).toContain('Box 2')
    expect(screen.getByRole('checkbox', { name: /Revisé que coincide/ }).getAttribute('aria-checked')).toBe('false')
    // El precio no se arrastra: sin escribirlo no se guarda.
    fireEvent.change(codigo, { target: { value: 'NUEVO-14' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla auxiliar' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    expect(screen.getByText('Escribe el precio')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '900.000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await waitFor(() => expect(document.body.textContent).toContain('Silla auxiliar · NUEVO-14 en'))
    const [primero, segundo] = posts(f)
    expect(segundo.id).not.toBe(primero.id)
    expect(segundo).toMatchObject({
      codigo: 'NUEVO-14',
      precio_compra: '900000.00',
      marca: null,
      modelo: null,
      subtipo: 'Silla auxiliar',
      serial: null,
      categoria_id: primero.categoria_id,
      ubicacion_id: primero.ubicacion_id,
    })
  })

  it('«Varias unidades iguales» (apagado por defecto) conserva también nombre y precio', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-15')
    fireEvent.click(screen.getByRole('switch', { name: /Varias unidades iguales/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(valor(/Código del sticker/)).toBe('')
    expect(valor(/Serial/)).toBe('')
    expect(valor(/Nombre/, 'combobox')).toBe('Silla auxiliar')
    expect(valor(/Precio de compra/)).toBe('1.250.000')
    expect(posts(f)).toHaveLength(1)
  })

  // Revisión de T10: lo que se escribe mientras se guarda no se pierde (Q9: lo conservado
  // sale del estado actual, no del que había al hacer clic).
  function abrirConEspera() {
    const catalogo = catalogoDemo('admin')
    let soltar = () => {}
    let retener = false
    simularAncho({ movil: false })
    const f = simularSesion('admin', (url, init) => {
      if (!retener || url !== '/api/activos' || init.method !== 'POST') return catalogo.manejador(url, init)
      retener = false
      return new Promise<void>((listo) => (soltar = listo)).then(() => catalogo.manejador(url, init)!)
    })
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/admin/activos/nuevo'] })} />)
    return { f, retener: () => (retener = true), soltar: () => act(async () => soltar()) }
  }

  // 022-T4 (D4): antes se probaba con marca y modelo (lo que se conservaba); ahora con la
  // ubicación, que sigue conservándose, y la marca editada en vuelo ya no se arrastra.
  it('«Guardar y registrar otro» conserva la ubicación elegida mientras se guardaba, no la marca', async () => {
    const { f, retener, soltar } = abrirConEspera()
    await llenarAdmin('NUEVO-30')
    retener()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await waitFor(() => expect(posts(f)).toHaveLength(1))
    await elegir(/Ubicación/, 'Administración')
    fireEvent.change(screen.getByRole('combobox', { name: /Marca/ }), { target: { value: 'Otra marca' } })
    await focoDevuelto()
    await soltar()
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    const ubicacion = screen.getByRole('combobox', { name: /Ubicación/ })
    expect(ubicacion.textContent).toContain('Administración')
    expect(screen.getByRole('combobox', { name: /Categoría/ }).textContent).toContain('Mobiliario')
    expect(valor(/Marca/, 'combobox')).toBe('')
    expect(valor(/Modelo/, 'combobox')).toBe('')
    expect(valor(/Subtipo/, 'combobox')).toBe('')
    expect(valor(/Código del sticker/)).toBe('')
    expect(valor(/Nombre/, 'combobox')).toBe('')
    expect(valor(/Precio de compra/)).toBe('')
    // Lo conservado se resalta hasta que se cambia; lo que vuelve a empezar, no.
    expect(ubicacion.className).toContain('bg-brand-soft')
    expect(screen.getByRole('combobox', { name: /Categoría/ }).className).toContain('bg-brand-soft')
    expect(screen.getByRole('combobox', { name: /Marca/ }).className).not.toContain('bg-brand-soft')
    expect(document.body.textContent).not.toMatch(/se conserva/i)
  })

  it('«Varias unidades iguales» conserva lo editado mientras se guardaba', async () => {
    const { f, retener, soltar } = abrirConEspera()
    await llenarAdmin('NUEVO-31')
    fireEvent.click(screen.getByRole('switch', { name: /Varias unidades iguales/ }))
    retener()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    await waitFor(() => expect(posts(f)).toHaveLength(1))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla auxiliar gris' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '1.300.000' } })
    await soltar()
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(valor(/Nombre/, 'combobox')).toBe('Silla auxiliar gris')
    expect(valor(/Precio de compra/)).toBe('1.300.000')
    expect(valor(/Código del sticker/)).toBe('')
    expect(valor(/Serial/)).toBe('')
  })

  it.each([
    ['un 502', () => new Response('<html></html>', { status: 502 })],
    ['un error de red', () => Promise.reject(new TypeError('Failed to fetch')) as unknown as Response],
  ])('«Guardar y registrar otro» tras %s reintenta con el mismo id y lo cambia solo al guardar', async (_, falla) => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-32')
    catalogo.fallar('POST /api/activos', falla)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    expect(await screen.findByText(/^No se guardó: /)).toBeTruthy()
    expect(valor(/Código del sticker/)).toBe('NUEVO-32')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    fireEvent.change(screen.getByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'NUEVO-33' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla auxiliar' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '900.000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await waitFor(() => expect(document.body.textContent).toContain('Silla auxiliar · NUEVO-33 en'))
    const ids = posts(f).map((c) => c.id)
    expect(ids).toHaveLength(3)
    expect(ids[1]).toBe(ids[0])
    expect(ids[2]).not.toBe(ids[0])
  })

  it.each([
    ['en composición (IME)', { isComposing: true }],
    ['repetido (tecla sostenida)', { repeat: true }],
  ])('Enter %s no guarda', async (_, extra) => {
    const { f } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-34')
    const precio = screen.getByRole('textbox', { name: /Precio de compra/ })
    fireEvent.keyDown(precio, { key: 'Enter', ...extra })
    fireEvent.keyDown(precio, { key: 'Enter', ctrlKey: true, ...extra })
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(posts(f)).toHaveLength(0)
    expect(screen.queryByText('Activo creado')).toBeNull()
    expect(screen.queryByText(/Ahora escanea el siguiente sticker/)).toBeNull()
  })

  // Cierre de T10 (security M1): mantener Enter no envía el formulario de forma implícita
  // ni lanza un segundo POST mientras el primero está en vuelo.
  it('Enter o Ctrl+Enter sostenidos no lanzan un segundo POST mientras se guarda', async () => {
    const { f, retener, soltar } = abrirConEspera()
    await llenarAdmin('NUEVO-36')
    retener()
    const precio = screen.getByRole('textbox', { name: /Precio de compra/ })
    fireEvent.keyDown(precio, { key: 'Enter' })
    await waitFor(() => expect(posts(f)).toHaveLength(1))
    expect(fireEvent.keyDown(precio, { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(precio, { key: 'Enter', ctrlKey: true, repeat: true })).toBe(false)
    // El envío implícito del navegador (submit del formulario) tampoco duplica.
    fireEvent.submit(precio.closest('form')!)
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(posts(f)).toHaveLength(1)
    await soltar()
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(posts(f)).toHaveLength(1)
  })

  it('con «Varias unidades iguales» no dice que se borran nombre y precio', async () => {
    abrir('/admin/activos/nuevo')
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    const resumen = screen.getByRole('region', { name: 'Resumen' })
    fireEvent.click(within(resumen).getByRole('switch', { name: /Varias unidades iguales/ }))
    expect(resumen.textContent).not.toContain('Conserva categoría y ubicación. Lo demás vuelve a empezar.')
    expect(resumen.textContent).toContain('también nombre y precio')
  })

  it('Enter dentro de una lista emergente (portal) no guarda', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-35')
    fireEvent.click(screen.getByRole('combobox', { name: /Ubicación/ }))
    const buscar = await screen.findByPlaceholderText('Buscar sala o box…')
    expect(buscar.closest('form')).toBeNull()
    fireEvent.change(buscar, { target: { value: 'zzz' } })
    fireEvent.keyDown(buscar, { key: 'Enter' })
    fireEvent.keyDown(buscar, { key: 'Enter', ctrlKey: true })
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(posts(f)).toHaveLength(0)
    expect(screen.queryByText('Activo creado')).toBeNull()
  })

  it('la foto se puede arrastrar al recuadro', async () => {
    abrir('/admin/activos/nuevo')
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    const zona = screen.getByText(/Arrastra una foto aquí/).closest('[data-zona-foto]') as HTMLElement
    const archivo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], 'IMG_0002.jpg', { type: 'image/jpeg' })
    fireEvent.drop(zona, { dataTransfer: { files: [archivo], types: ['Files'] } })
    expect(await screen.findByRole('img', { name: 'Vista previa de la foto' })).toBeTruthy()
  })

  it.each([
    ['un archivo que no es imagen', new File(['hola'], 'notas.txt', { type: 'text/plain' })],
    ['un SVG', new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })],
  ])('al recuadro de la foto se ignora %s', async (_, archivo) => {
    abrir('/admin/activos/nuevo')
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    const zona = screen.getByText(/Arrastra una foto aquí/).closest('[data-zona-foto]') as HTMLElement
    fireEvent.drop(zona, { dataTransfer: { files: [archivo], types: ['Files'] } })
    await act(() => new Promise((listo) => setTimeout(listo, 20)))
    expect(screen.queryByRole('img', { name: 'Vista previa de la foto' })).toBeNull()
    expect(screen.getByText(/Arrastra una foto aquí/)).toBeTruthy()
  })
})

// Spec 020, T5 (R6; P13): en el computador el alta es una sola, la del marco
// (/app/activos/nuevo, RegistrarActivo) para los dos roles; /contar/nuevo redirige ahí con
// su query (el código no encontrado en el conteo llega cargado). En el teléfono sigue el
// alta del conteo. El contador escribe el precio al dar de alta y después no lo ve: ni en
// el resumen, ni en «Activo creado». 022-T5: copiar no trae el precio para nadie.
describe('Registrar activo en el computador, por rol (020-T5)', () => {
  function abrirEscritorio(path: string, rol: Rol = 'contador', catalogo = catalogoDemo(rol)) {
    simularEscritorio()
    const f = simularSesion(rol, catalogo.manejador)
    const router = createMemoryRouter(routes, { initialEntries: [path] })
    render(<RouterProvider router={router} />)
    return { f, catalogo, router }
  }

  afterEach(() => guardarSala(null))

  const sinPrecio = (...cifras: string[]) => {
    for (const cifra of cifras) expect(document.body.textContent, cifra).not.toContain(cifra)
  }

  it('en el computador /contar/nuevo lleva al alta del marco con la query y el código cargado', async () => {
    const { router } = abrirEscritorio('/contar/nuevo?codigo=nuevo-20')
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/activos/nuevo'))
    expect(router.state.location.search).toBe('?codigo=nuevo-20')
    const codigo = (await screen.findByRole('textbox', { name: /Código del sticker/ })) as HTMLInputElement
    expect(codigo.value).toBe('NUEVO-20')
    // El código ya viene del sticker: el cursor empieza en Nombre.
    const nombre = screen.getByRole('combobox', { name: /Nombre/ })
    await waitFor(() => expect(document.activeElement).toBe(nombre))
    expect(screen.getByRole('navigation', { name: /principal/i })).toBeTruthy()
  })

  it('en el teléfono /contar/nuevo sigue siendo el alta del conteo', async () => {
    simularAncho({ movil: true })
    const catalogo = catalogoDemo('contador')
    simularSesion('contador', catalogo.manejador)
    const router = createMemoryRouter(routes, { initialEntries: ['/contar/nuevo?codigo=nuevo-26'] })
    render(<RouterProvider router={router} />)
    expect(await screen.findByRole('checkbox', { name: 'Coincide' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/contar/nuevo')
    expect(screen.queryByRole('textbox', { name: /Código del sticker/ })).toBeNull()
  })

  it('en el teléfono, el pie trae «Guardar y registrar otro» y sin código en la URL se escribe', async () => {
    abrir('/contar/nuevo', 'contador')
    expect(await screen.findByRole('button', { name: 'Guardar y registrar otro' })).toBeTruthy()
    expect(screen.getByRole('textbox', { name: /Código del sticker/ })).toBeTruthy()
  })

  it('/app/activos/nuevo?codigo= precarga el código también para el admin', async () => {
    abrirEscritorio('/app/activos/nuevo?codigo=%20ac-0600%20', 'admin')
    expect(((await screen.findByRole('textbox', { name: /Código del sticker/ })) as HTMLInputElement).value).toBe('AC-0600')
  })

  it('un código de la URL con caracteres no válidos no se precarga y el cursor queda en el código', async () => {
    abrirEscritorio('/app/activos/nuevo?codigo=%3Cb%3Eac%2A06', 'admin')
    const codigo = (await screen.findByRole('textbox', { name: /Código del sticker/ })) as HTMLInputElement
    expect(codigo.value).toBe('')
    await waitFor(() => expect(document.activeElement).toBe(codigo))
  })

  it('si llega desde el conteo, ofrece «Volver al conteo» en el pie y en «Activo creado»', async () => {
    simularEscritorio()
    const catalogo = catalogoDemo('contador')
    simularSesion('contador', catalogo.manejador)
    const router = createMemoryRouter(routes, {
      initialEntries: [{ pathname: '/app/activos/nuevo', search: '?codigo=NUEVO-29', state: { desde: 'conteo' } }],
    })
    render(<RouterProvider router={router} />)
    const volver = await screen.findByRole('link', { name: 'Volver al conteo' })
    expect(volver.getAttribute('href')).toBe('/contar/escanear')
    expect(screen.queryByRole('link', { name: 'Cancelar' })).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '500.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Volver al conteo' }).getAttribute('href')).toBe('/contar/escanear')
  })

  it('sin venir del conteo no aparece «Volver al conteo» y el pie conserva «Cancelar»', async () => {
    abrirEscritorio('/app/activos/nuevo?codigo=NUEVO-30')
    expect((await screen.findByRole('link', { name: 'Cancelar' })).getAttribute('href')).toBe('/app/activos')
    expect(screen.queryByRole('link', { name: 'Volver al conteo' })).toBeNull()
  })

  it('la ubicación empieza en la sala donde se está contando', async () => {
    guardarSala('00000000-0000-4000-8000-0000000000a4')
    abrirEscritorio('/contar/nuevo?codigo=nuevo-27')
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).toContain('Box 2'))
    expect(screen.getByText('Viene de la sala donde estás contando.')).toBeTruthy()
  })

  it('el contador escribe el precio, se envía tal cual y después no lo ve en ninguna parte', async () => {
    // Aunque el servidor devolviera el precio, la pantalla no lo pinta (dos capas).
    const { f } = abrirEscritorio('/app/activos/nuevo?codigo=NUEVO-21', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    const precio = await screen.findByRole('textbox', { name: /Precio de compra/ })
    expect(screen.getByText('Después de guardar, solo lo verán los administradores.')).toBeTruthy()
    expect(screen.queryByText('Solo lo ven los administradores.')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(precio, { target: { value: '1.250.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    const resumen = screen.getByRole('region', { name: 'Resumen' })
    expect(within(resumen).queryByText('Precio')).toBeNull()
    expect(resumen.textContent).not.toContain('1.250.000')
    expect(resumen.textContent).toContain('El precio no se muestra aquí; después de guardar, solo lo ven los administradores.')
    // «Varias unidades iguales» conservaría el precio en el formulario: no es del contador.
    expect(screen.queryByRole('switch', { name: /Varias unidades iguales/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [cuerpo] = posts(f)
    expect(cuerpo).toMatchObject({ codigo: 'NUEVO-21', nombre: 'Monitor', precio_compra: '1250000.00' })
    expect(cuerpo).not.toHaveProperty('copiar_de')
    expect(screen.getByRole('link', { name: 'Ver el activo' }).getAttribute('href')).toBe('/app/activos/NUEVO-21')
    sinPrecio('1.250.000', '1250000', 'Precio')
  })

  it('el contador con Ctrl+Enter sigue con otro sin ver el precio y «Ver el activo» va al marco', async () => {
    const { f } = abrirEscritorio('/app/activos/nuevo?codigo=NUEVO-22', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    fireEvent.click(await screen.findByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '500.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    fireEvent.change(screen.getByRole('combobox', { name: /Marca/ }), { target: { value: 'LG' } })
    await focoDevuelto()
    fireEvent.keyDown(screen.getByRole('combobox', { name: /Nombre/ }), { key: 'Enter', ctrlKey: true })
    const aviso = (await screen.findByText(/Ahora escanea el siguiente sticker/)).closest('[data-kit=aviso]') as HTMLElement // 022-T6: sin role vivo
    expect(within(aviso).getByRole('link', { name: 'Ver el activo' }).getAttribute('href')).toBe('/app/activos/NUEVO-22')
    const codigo = screen.getByRole('textbox', { name: /Código del sticker/ })
    await waitFor(() => expect(document.activeElement).toBe(codigo))
    expect(valor(/Precio de compra/)).toBe('')
    expect(valor(/Nombre/, 'combobox')).toBe('')
    // 022-T4 (D4): antes la marca «LG» se conservaba; ahora vuelve a «No aplica».
    expect(valor(/Marca/, 'combobox')).toBe('')
    expect(noAplica('Marca').getAttribute('aria-pressed')).toBe('true')
    expect(posts(f)[0]).toMatchObject({ precio_compra: '500000.00', marca: 'LG', subtipo: 'Monitor' })
    sinPrecio('500.000', '500000')
  })

  // 022-T5 (D3): antes el contador duplicaba (cuerpo con `copiar_de` y solo serial y
  // ubicación; Nombre, Precio y Marca escondidos). Ahora copia nombre y categoría, ve y
  // escribe el precio, y el cuerpo es un alta normal sin `copiar_de`.
  it('el contador copia sin ver el precio del parecido, lo escribe, no hay copiar_de y «registrar otro» no arrastra la copia', async () => {
    const { f } = abrirEscritorio('/app/activos/nuevo?codigo=NUEVO-23')
    fireEvent.click(await screen.findByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.click(screen.getByRole('combobox', { name: /Copiar de un parecido/ }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'Buscar activo parecido' }), { target: { value: 'silla' } })
    fireEvent.click(await screen.findByRole('option', { name: /Silla ergonómica/ }))
    await focoDevuelto()
    expect(screen.queryByText(/Se copia de/)).toBeNull()
    // Nombre y categoría copiados y editables; precio y marca a la vista, sin copiar.
    expect(valor(/Nombre/, 'combobox')).toBe('Silla ergonómica')
    expect(valor(/Precio de compra/)).toBe('')
    expect(valor(/Marca/, 'combobox')).toBe('')
    expect(screen.getByRole('textbox', { name: /Serial/ })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Resumen' }).textContent).toContain('Silla ergonómica')
    expect(screen.getByRole('region', { name: 'Resumen' }).textContent).toContain('Mobiliario')
    sinPrecio('389')
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '75.000' } })
    await elegir(/Ubicación/, 'Administración')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    const [cuerpo] = posts(f)
    expect(cuerpo).not.toHaveProperty('copiar_de')
    expect(cuerpo).toMatchObject({ codigo: 'NUEVO-23', nombre: 'Silla ergonómica', categoria_id: '00000000-0000-4000-8000-0000000000c2', precio_compra: '75000.00' })
    expect(valor(/Nombre/, 'combobox')).toBe('')
    expect(valor(/Precio de compra/)).toBe('')
    expect(screen.getByRole('combobox', { name: /Copiar de un parecido/ }).textContent).not.toContain('Silla ergonómica')
    sinPrecio('389', '75.000')
  })

  // Defensa en dos capas (cierre de 015-T10, security M2): aunque el servidor enviara el
  // precio del activo copiado, el formulario no lo carga. 022-T5: ya no hay «Quitar la
  // copia»; copiar no lee el precio para ningún rol.
  it('el contador que copia no carga el precio aunque el activo lo traiga', async () => {
    abrirEscritorio('/contar/nuevo?codigo=NUEVO-25', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    fireEvent.click(await screen.findByRole('combobox', { name: /Copiar de un parecido/ }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'Buscar activo parecido' }), { target: { value: 'silla' } })
    fireEvent.click(await screen.findByRole('option', { name: /Silla ergonómica/ }))
    await focoDevuelto()
    expect(valor(/Precio de compra/)).toBe('')
    expect(valor(/Nombre/, 'combobox')).toBe('Silla ergonómica')
    expect(screen.queryByRole('button', { name: 'Quitar la copia' })).toBeNull()
    sinPrecio('389')
  })

  it('las sugerencias del contador al escribir el nombre no traen precio', async () => {
    const { f } = abrirEscritorio('/app/activos/nuevo?codigo=NUEVO-28')
    const nombre = await screen.findByRole('combobox', { name: /Nombre/ })
    fireEvent.focus(nombre)
    fireEvent.change(nombre, { target: { value: 'sil' } })
    const lista = document.getElementById(nombre.getAttribute('list')!)!
    await waitFor(() => expect([...lista.querySelectorAll('option')].map((o) => o.value)).toEqual(['Silla ergonómica']))
    expect(f.mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api/activos/sugerencias')).at(-1)).toBe('/api/activos/sugerencias?campo=nombre&q=sil')
    expect(lista.textContent).not.toContain('389')
  })

  it('el admin conserva precio en el resumen, su ayuda y varias unidades; copiar no le cambia el precio', async () => {
    const { router } = abrirEscritorio('/contar/nuevo?codigo=NUEVO-24', 'admin')
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/activos/nuevo'))
    const precio = await screen.findByRole('textbox', { name: /Precio de compra/ })
    expect(screen.getByText('Solo lo ven los administradores.')).toBeTruthy()
    fireEvent.change(precio, { target: { value: '389.900' } })
    const resumen = screen.getByRole('region', { name: 'Resumen' })
    expect(within(resumen).getByText('$ 389.900,00')).toBeTruthy()
    expect(resumen.textContent).not.toContain('El precio no se muestra aquí')
    expect(within(resumen).getByRole('switch', { name: /Varias unidades iguales/ })).toBeTruthy()
    // 022-T5 (D3): copiar ya no trae el precio, tampoco al admin; deja el que escribió.
    fireEvent.change(precio, { target: { value: '120.000' } })
    fireEvent.click(screen.getByRole('combobox', { name: /Copiar de un parecido/ }))
    fireEvent.change(await screen.findByRole('combobox', { name: 'Buscar activo parecido' }), { target: { value: 'silla' } })
    fireEvent.click(await screen.findByRole('option', { name: /Silla ergonómica/ }))
    expect(valor(/Precio de compra/)).toBe('120.000')
    expect(screen.queryByText(/Se copia de/)).toBeNull()
  })
})

// Spec 022, T1 (req. 1–2, D5): al guardar, la pantalla va al primer campo con error en el
// orden visual (desplaza, pone el foco y abre «Más datos» plegado). También con los errores
// del servidor por campo. Escribir no mueve el foco: solo se mueve al intentar guardar.
describe('ir al primer error (022-T1)', () => {
  // El movimiento se elige en cada prueba: suave (el de siempre; el foco espera a
  // `scrollend`, que jsdom no emite y la prueba emite a mano) o reducido (inmediato).
  // Así ninguna prueba depende de la espera real de 700 ms.
  let desplazados: { el: Element; opciones: ScrollIntoViewOptions | boolean | undefined }[] = []
  let reducido = false
  beforeEach(() => {
    desplazados = []
    reducido = false
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element, opciones) {
      desplazados.push({ el: this, opciones })
    })
  })
  afterEach(() => vi.restoreAllMocks())

  const desplazadosA = () => desplazados.map((d) => d.el)
  const comoSeDesplazo = (el: Element) => {
    const ultimo = desplazados.findLast((d) => d.el === el)?.opciones
    return typeof ultimo === 'object' ? ultimo.behavior : undefined
  }
  const guardarActivo = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
  /** El campo se desplaza a la vista y recibe el foco: con movimiento suave, al terminar el desplazamiento. */
  async function enfocado(el: HTMLElement) {
    await waitFor(() => expect(comoSeDesplazo(el)).toBe(reducido ? 'auto' : 'smooth'))
    if (!reducido) {
      expect(document.activeElement).not.toBe(el)
      act(() => {
        document.dispatchEvent(new Event('scrollend'))
      })
    }
    expect(document.activeElement).toBe(el)
  }
  /** Lleva el foco a otro control, para que el salto se note. */
  const enfocarOtro = (el: HTMLElement) => act(() => el.focus())

  async function llenarObligatorios({ nombre = 'Lámpara', ubicacion = true, confirmar = true } = {}) {
    if (confirmar) fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide|Coincide/ }))
    if (nombre) fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: nombre } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '120.000' } })
    await elegirSelect(/Categoría/, 'Mobiliario')
    if (ubicacion) await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
  }

  for (const [pantalla, movil, conMovimientoReducido] of [
    ['escritorio (1440 px), desplazamiento suave', false, false],
    ['teléfono (375 px), movimiento reducido', true, true],
  ] as const) {
    describe(`/app/activos/nuevo, admin, ${pantalla}`, () => {
      function abrirAdmin(catalogo = catalogoDemo('admin')) {
        reducido = conMovimientoReducido
        simularAncho({ movil, movimientoReducido: reducido })
        const f = simularSesion('admin', catalogo.manejador)
        render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/activos/nuevo'] })} />)
        return { f, catalogo }
      }

      it('con Nombre vacío lleva el foco a Nombre y lo desplaza a la vista', async () => {
        const { f } = abrirAdmin()
        fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'QA-T1-01' } })
        await llenarObligatorios({ nombre: '' })
        const nombre = screen.getByRole('combobox', { name: /Nombre/ })
        expect(document.activeElement).not.toBe(nombre)
        guardarActivo()
        await enfocado(nombre)
        expect(desplazadosA()).toContain(nombre)
        expect(nombre.getAttribute('aria-describedby')).toBe('nombre-error')
        expect(posts(f)).toHaveLength(0)
      })

      it('con el código sin confirmar y el Nombre vacío, el foco va a la casilla (va antes)', async () => {
        abrirAdmin()
        fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'QA-T1-02' } })
        await llenarObligatorios({ nombre: '', confirmar: false })
        guardarActivo()
        await enfocado(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
      })

      it('con la ubicación vacía el foco va al disparador de Ubicación, unido a su error', async () => {
        abrirAdmin()
        fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'QA-T1-03' } })
        await llenarObligatorios({ ubicacion: false })
        guardarActivo()
        const ubicacion = screen.getByRole('combobox', { name: /Ubicación/ })
        await enfocado(ubicacion)
        expect(ubicacion.getAttribute('aria-invalid')).toBe('true')
        expect(ubicacion.getAttribute('aria-describedby')).toBe('ubicacion-error')
        expect(document.getElementById('ubicacion-error')?.textContent).toContain('Elige la ubicación')
      })

      it('con todo vacío el foco va al código, el primero', async () => {
        abrirAdmin()
        const codigo = await screen.findByRole('textbox', { name: /Código del sticker/ })
        await enfocarOtro(screen.getByRole('combobox', { name: /Nombre/ }))
        guardarActivo()
        await enfocado(codigo)
      })

      for (const [status, code, campo, rolCampo] of [
        [409, 'codigo_existente', /Código del sticker/, 'textbox'],
        [400, 'codigo_invalido', /Código del sticker/, 'textbox'],
        [400, 'precio_invalido', /Precio de compra/, 'textbox'],
        [400, 'ubicacion_invalida', /Ubicación/, 'combobox'],
      ] as const) {
        it(`un ${status} ${code} del servidor lleva el foco a su campo`, async () => {
          const { catalogo } = abrirAdmin()
          catalogo.fallar('POST /api/activos', () => errorApi(status, code, 'Revisa este campo.'))
          fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'QA-T1-04' } })
          await llenarObligatorios()
          await enfocarOtro(screen.getByRole('combobox', { name: /Nombre/ }))
          guardarActivo()
          const destino = screen.getByRole(rolCampo, { name: campo })
          await enfocado(destino)
          expect(destino.getAttribute('aria-invalid')).toBe('true')
        })
      }
    })
  }

  it('escribir en un campo con error no mueve el foco a otro campo', async () => {
    reducido = true
    abrir('/app/activos/nuevo', 'admin', undefined, { movimientoReducido: true })
    fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'QA-T1-05' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    guardarActivo()
    const nombre = screen.getByRole('combobox', { name: /Nombre/ })
    await enfocado(nombre)
    const precio = screen.getByRole('textbox', { name: /Precio de compra/ })
    expect(precio.getAttribute('aria-invalid')).toBe('true')
    await enfocarOtro(precio)
    const antes = desplazados.length
    fireEvent.change(precio, { target: { value: '1' } })
    fireEvent.change(precio, { target: { value: '12' } })
    fireEvent.change(nombre, { target: { value: 'Lámpara' } })
    await focoDevuelto()
    expect(document.activeElement).toBe(precio)
    expect(desplazados).toHaveLength(antes)
  })

  it('el contador en /app/activos/nuevo (teléfono) también va al primer error', async () => {
    abrir('/app/activos/nuevo?codigo=QA-T1-06', 'contador')
    fireEvent.click(await screen.findByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '120.000' } })
    guardarActivo()
    await enfocado(screen.getByRole('combobox', { name: /Nombre/ }))
  })

  describe('/contar/nuevo (teléfono, contador)', () => {
    it('con Nombre vacío lleva el foco a Nombre', async () => {
      abrir('/contar/nuevo?codigo=QA-T1-10', 'contador')
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
      guardarActivo()
      const nombre = screen.getByRole('combobox', { name: /Nombre/ })
      await enfocado(nombre)
      expect(desplazadosA()).toContain(nombre)
    })

    it('sin confirmar el código el foco va a «Coincide», antes que Nombre', async () => {
      abrir('/contar/nuevo?codigo=QA-T1-11', 'contador')
      const casilla = await screen.findByRole('checkbox', { name: 'Coincide' })
      guardarActivo()
      await enfocado(casilla)
    })

    it('una fecha futura dentro de «Más datos» plegado abre el panel y deja el foco en la fecha', async () => {
      abrir('/contar/nuevo?codigo=QA-T1-12', 'contador')
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
      await llenarObligatorios({ confirmar: false })
      const plegable = screen.getByRole('button', { name: /Más datos/ })
      fireEvent.click(plegable)
      fireEvent.change(screen.getByRole('textbox', { name: /Fecha de compra/ }), { target: { value: '2099-01-01' } })
      fireEvent.click(plegable)
      expect(plegable.getAttribute('aria-expanded')).toBe('false')
      guardarActivo()
      await waitFor(() => expect(plegable.getAttribute('aria-expanded')).toBe('true'))
      const fecha = screen.getByRole('textbox', { name: /Fecha de compra/ })
      await enfocado(fecha)
      expect(fecha.getAttribute('aria-describedby')).toBe('fecha-error')
      expect(desplazadosA()).toContain(fecha)
    })

    it('un 400 precio_invalido del servidor lleva el foco al precio', async () => {
      const { catalogo } = abrir('/contar/nuevo?codigo=QA-T1-13', 'contador')
      catalogo.fallar('POST /api/activos', () => errorApi(400, 'precio_invalido', 'El precio no es válido.'))
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
      await llenarObligatorios({ confirmar: false })
      await enfocarOtro(screen.getByRole('combobox', { name: /Nombre/ }))
      guardarActivo()
      await enfocado(screen.getByRole('textbox', { name: /Precio de compra/ }))
    })

    it('un 409 codigo_existente con el código fijo lleva el foco al código', async () => {
      reducido = true
      const { catalogo } = abrir('/contar/nuevo?codigo=QA-T1-14', 'contador', undefined, { movimientoReducido: true })
      catalogo.fallar('POST /api/activos', () => errorApi(409, 'codigo_existente', 'Ese código ya está registrado.'))
      fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
      await llenarObligatorios({ confirmar: false })
      await enfocarOtro(screen.getByRole('combobox', { name: /Nombre/ }))
      guardarActivo()
      const codigo = screen.getByText('QA-T1-14')
      await enfocado(codigo)
      expect(codigo.getAttribute('aria-describedby')).toBe('codigo-error')
    })
  })
})

// Spec 022, T4 (req. 4–6a; D1, D2, D4): «No aplica» en marca, modelo y serial (encendido si y
// solo si el campo está vacío; se envía null, nunca el texto), el subtipo que sigue al nombre
// y «Guardar y registrar otro» que conserva solo categoría y ubicación.
describe('campos del alta (022-T4)', () => {
  afterEach(() => guardarSala(null))

  /** Sugerencias del servidor (mock) para un campo; lo demás lo atiende el catálogo. */
  function conSugerencias(catalogo: ReturnType<typeof catalogoDemo>, valores: Partial<Record<string, string[]>>) {
    return {
      ...catalogo,
      manejador: (url: string, init: RequestInit) => {
        const [ruta, consulta = ''] = url.split('?')
        const campo = new URLSearchParams(consulta).get('campo') ?? ''
        const propios = valores[campo]
        if (ruta === '/api/activos/sugerencias' && propios) return Response.json({ valores: propios })
        return catalogo.manejador(url, init)
      },
    }
  }

  async function llenarMinimo(codigo: string, nombre = 'Silla') {
    fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: codigo } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: nombre } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '120.000' } })
    await elegirSelect(/Categoría/, 'Mobiliario')
    await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
  }

  const opcionesDe = (campo: HTMLElement) => [...document.getElementById(campo.getAttribute('list')!)!.querySelectorAll('option')].map((o) => o.value)

  it('al abrir, marca, modelo y serial muestran «No aplica» encendido y se envían como null', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    for (const campo of ['Marca', 'Modelo', 'Serial']) {
      const control = noAplica(campo)
      expect(control.getAttribute('aria-pressed')).toBe('true')
      expect(control.textContent).toBe('No aplica')
      expect(control.getAttribute('type')).toBe('button')
    }
    await llenarMinimo('NUEVO-40')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [cuerpo] = posts(f)
    expect(cuerpo).toMatchObject({ marca: null, modelo: null, serial: null })
    expect(JSON.stringify(cuerpo)).not.toMatch(/no aplica/i)
  })

  it('escribir apaga «No aplica», vaciar lo enciende, tocarlo apagado vacía y tocarlo encendido enfoca', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    const marca = await screen.findByRole('combobox', { name: /Marca/ })
    fireEvent.change(marca, { target: { value: 'Samsung' } })
    expect(noAplica('Marca').getAttribute('aria-pressed')).toBe('false')
    // Los demás no cambian.
    expect(noAplica('Modelo').getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(marca, { target: { value: '' } })
    expect(noAplica('Marca').getAttribute('aria-pressed')).toBe('true')
    // Solo espacios cuenta como vacío (se enviaría null).
    fireEvent.change(marca, { target: { value: '   ' } })
    expect(noAplica('Marca').getAttribute('aria-pressed')).toBe('true')
    const serial = screen.getByRole('textbox', { name: /Serial/ }) as HTMLInputElement
    fireEvent.change(serial, { target: { value: 'SN-1' } })
    fireEvent.click(noAplica('Serial'))
    expect(serial.value).toBe('')
    expect(noAplica('Serial').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(noAplica('Modelo'))
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: /Modelo/ }))
    fireEvent.change(marca, { target: { value: 'Samsung' } })
    await llenarMinimo('NUEVO-41')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(posts(f)[0]).toMatchObject({ marca: 'Samsung', modelo: null, serial: null })
  })

  it('el lector sabe a qué campo pertenece cada «No aplica»', async () => {
    abrir('/admin/activos/nuevo')
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    for (const [campo, id] of [
      ['Marca', 'marca'],
      ['Modelo', 'modelo'],
      ['Serial', 'serial'],
    ] as const) {
      expect(noAplica(campo).getAttribute('aria-controls')).toBe(id)
    }
  })

  it('el subtipo sigue al nombre mientras no se toque; tocado, se queda y se envía', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    const nombre = await screen.findByRole('combobox', { name: /Nombre/ })
    const subtipo = screen.getByRole('combobox', { name: /Subtipo/ }) as HTMLInputElement
    expect(screen.getByText('Empieza igual al nombre; añade el detalle.')).toBeTruthy()
    fireEvent.change(nombre, { target: { value: 'Silla' } })
    expect(subtipo.value).toBe('Silla')
    fireEvent.change(subtipo, { target: { value: 'Silla ergonómica' } })
    fireEvent.change(nombre, { target: { value: 'Sillón' } })
    expect(subtipo.value).toBe('Silla ergonómica')
    await llenarMinimo('NUEVO-42', 'Sillón')
    expect(subtipo.value).toBe('Silla ergonómica')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(posts(f)[0]).toMatchObject({ nombre: 'Sillón', subtipo: 'Silla ergonómica' })
  })

  it('sin tocar el subtipo se envía igual al nombre, recortado; vaciado tras tocarlo se envía null', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await llenarMinimo('NUEVO-43', '  Lámpara de pie  ')
    expect(valor(/Subtipo/, 'combobox')).toBe('  Lámpara de pie  ')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(posts(f)[0]).toMatchObject({ nombre: 'Lámpara de pie', subtipo: 'Lámpara de pie' })
    fireEvent.change(screen.getByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'NUEVO-44' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Mesa' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '50.000' } })
    fireEvent.change(screen.getByRole('combobox', { name: /Subtipo/ }), { target: { value: '' } })
    // Ya tocado: no vuelve a seguir al nombre.
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Mesa auxiliar' } })
    expect(valor(/Subtipo/, 'combobox')).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(posts(f)[1]).toMatchObject({ nombre: 'Mesa auxiliar', subtipo: null })
  })

  it('«Guardar y registrar otro» conserva solo categoría y ubicación, con id nuevo, y el subtipo vuelve a seguir al nombre', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-45')
    fireEvent.change(screen.getByRole('textbox', { name: /Fecha de compra/ }), { target: { value: '2024-03-01' } })
    const archivo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], 'IMG_0003.jpg', { type: 'image/jpeg' })
    fireEvent.drop(screen.getByText(/Arrastra una foto aquí/).closest('[data-zona-foto]') as HTMLElement, { dataTransfer: { files: [archivo], types: ['Files'] } })
    expect(await screen.findByRole('img', { name: 'Vista previa de la foto' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(screen.getByRole('combobox', { name: /Categoría/ }).textContent).toContain('Mobiliario')
    expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).toContain('Box 2')
    for (const campo of [/Código del sticker/, /Precio de compra/, /Serial/, /Fecha de compra/]) expect(valor(campo)).toBe('')
    for (const campo of [/Nombre/, /Marca/, /Modelo/, /Subtipo/]) expect(valor(campo, 'combobox')).toBe('')
    for (const campo of ['Marca', 'Modelo', 'Serial']) expect(noAplica(campo).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('img', { name: 'Vista previa de la foto' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/se conserva/i)
    // El subtipo vuelve a seguir al nombre en el activo siguiente.
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Taburete' } })
    expect(valor(/Subtipo/, 'combobox')).toBe('Taburete')
    fireEvent.change(screen.getByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'NUEVO-46' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '80.000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [primero, segundo] = posts(f)
    expect(primero).toMatchObject({ marca: 'Ergodent', modelo: 'SA-40', subtipo: 'Silla', serial: 'EG-1', fecha_compra: '2024-03-01' })
    expect(segundo.id).not.toBe(primero.id)
    expect(segundo).toMatchObject({
      codigo: 'NUEVO-46',
      nombre: 'Taburete',
      subtipo: 'Taburete',
      precio_compra: '80000.00',
      marca: null,
      modelo: null,
      serial: null,
      fecha_compra: null,
      categoria_id: primero.categoria_id,
      ubicacion_id: primero.ubicacion_id,
    })
  })

  it('«Varias unidades iguales» conserva todo menos código y serial, que vuelve a «No aplica»', async () => {
    abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-47')
    fireEvent.change(screen.getByRole('textbox', { name: /Fecha de compra/ }), { target: { value: '2024-03-01' } })
    fireEvent.click(screen.getByRole('switch', { name: /Varias unidades iguales/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(valor(/Código del sticker/)).toBe('')
    expect(valor(/Serial/)).toBe('')
    expect(noAplica('Serial').getAttribute('aria-pressed')).toBe('true')
    expect(valor(/Nombre/, 'combobox')).toBe('Silla auxiliar')
    expect(valor(/Precio de compra/)).toBe('1.250.000')
    expect(valor(/Marca/, 'combobox')).toBe('Ergodent')
    expect(valor(/Modelo/, 'combobox')).toBe('SA-40')
    expect(valor(/Subtipo/, 'combobox')).toBe('Silla')
    expect(valor(/Fecha de compra/)).toBe('1 de mar de 2024')
    expect(noAplica('Marca').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('combobox', { name: /Categoría/ }).textContent).toContain('Mobiliario')
    expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).toContain('Box 2')
  })

  it('«Registrar otro» desde «Activo creado» conserva la ubicación y vuelve a «No aplica» y al espejo', async () => {
    abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-48')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar otro' }))
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).toContain('Box 2')
    for (const campo of ['Marca', 'Modelo', 'Serial']) expect(noAplica(campo).getAttribute('aria-pressed')).toBe('true')
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Banco' } })
    expect(valor(/Subtipo/, 'combobox')).toBe('Banco')
  })

  it('en /contar/nuevo (teléfono) «Más datos» trae los tres «No aplica» y el contador no ve el precio tras guardar', async () => {
    const { f } = abrir('/contar/nuevo?codigo=NUEVO-49', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '700.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
    fireEvent.click(screen.getByRole('button', { name: /Más datos/ }))
    for (const campo of ['Marca', 'Modelo', 'Serial']) expect(noAplica(campo).getAttribute('aria-pressed')).toBe('true')
    expect(valor(/Subtipo/, 'combobox')).toBe('Monitor')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(posts(f)[0]).toMatchObject({ nombre: 'Monitor', subtipo: 'Monitor', marca: null, modelo: null, serial: null, precio_compra: '700000.00' })
    expect(document.body.textContent).not.toContain('700.000')
    expect(document.body.textContent).not.toContain('700000')
    expect(screen.getByRole('combobox', { name: /Ubicación/ }).textContent).toContain('Administración')
    expect(screen.getByRole('combobox', { name: /Categoría/ }).textContent).toContain('Electrónica')
  })

  // Req. 6a (P-022-1 = a): filtro de presentación en `useSugerencias`.
  it('las sugerencias de marca y modelo no ofrecen «No aplica»; las de nombre y subtipo sí', async () => {
    const lista = ['No aplica', 'NO APLICA', ' no  aplicá ', 'Samsung', 'No aplica a garantía']
    const catalogo = conSugerencias(catalogoDemo('admin'), { marca: lista, modelo: lista, nombre: ['No aplica', 'Silla'], subtipo: ['No aplica', 'Silla'] })
    const { f } = abrir('/admin/activos/nuevo', 'admin', catalogo)
    const pedidas = () => f.mock.calls.filter(([url]) => String(url).startsWith('/api/activos/sugerencias')).length
    for (const nombre of [/Marca/, /Modelo/]) {
      const campo = await screen.findByRole('combobox', { name: nombre })
      fireEvent.focus(campo)
      await waitFor(() => expect(opcionesDe(campo)).toEqual(['Samsung', 'No aplica a garantía']))
    }
    for (const nombre of [/Nombre/, /Subtipo/]) {
      const campo = screen.getByRole('combobox', { name: nombre })
      fireEvent.focus(campo)
      await waitFor(() => expect(opcionesDe(campo)).toEqual(['No aplica', 'Silla']))
    }
    // Una petición por campo: el filtro no pide nada más al servidor.
    expect(pedidas()).toBe(4)
  })
})

// Spec 022, T6 (D6, req. 12–15): avisos flotantes (sonner, montado por AppShell y Maqueta).
// El aviso flotante anuncia el resultado; lo que queda en la pantalla («Activo creado», el
// aviso del último registrado) se ve, pero no es otra región viva con lo mismo (req. 15).
describe('avisos al guardar (022-T6)', () => {
  afterEach(() => {
    toast.dismiss()
  })

  const avisoFlotante = async (texto: string | RegExp) => (await screen.findByText(texto)).closest('[data-sonner-toast]') as HTMLElement
  const textoDeLosAvisos = () => [...document.querySelectorAll('[data-sonner-toast]')].map((e) => e.textContent ?? '').join(' | ')
  /** Regiones vivas de la página (fuera de la de avisos flotantes) que mencionan `texto`. */
  const vivasCon = (texto: string) =>
    [...document.querySelectorAll('[role=status], [role=alert], [aria-live]:not([aria-live=off])')].filter(
      (e) => !e.closest('[data-sonner-toaster]') && !e.querySelector('[data-sonner-toaster]') && (e.textContent ?? '').includes(texto),
    )

  async function llenarContador(codigo: string) {
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
    expect(screen.getByText(codigo)).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '700.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
  }

  it('«Guardar activo» avisa «Activo creado: <nombre> · <código>» y «Activo creado» no lo anuncia otra vez', async () => {
    abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-60')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-60')).toBeTruthy()
    expect(screen.getByText(/quedó registrado en/).closest('[data-kit=aviso]')?.getAttribute('role')).toBeNull()
    expect(vivasCon('NUEVO-60')).toEqual([])
  })

  it('«Guardar y registrar otro» avisa que el formulario ya está listo para el siguiente sticker, sin doble anuncio', async () => {
    abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-61')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    const aviso = await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-61')
    expect(aviso.textContent).toMatch(/listo para el siguiente sticker/)
    // El aviso del último registrado sigue en la pantalla (con «Ver el activo»), sin role vivo.
    const enLinea = screen.getByText(/Ahora escanea el siguiente sticker/).closest('[data-kit=aviso]')
    expect(enLinea?.getAttribute('role')).toBeNull()
    expect(vivasCon('NUEVO-61')).toEqual([])
  })

  it('«Varias unidades iguales» también avisa «Activo creado»', async () => {
    abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-62')
    fireEvent.click(screen.getByRole('switch', { name: /Varias unidades iguales/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-62')
    expect(aviso.textContent).toMatch(/listo para el siguiente sticker/)
  })

  it.each([
    ['«Guardar activo»', 'Guardar activo'],
    ['«Guardar y registrar otro»', 'Guardar y registrar otro'],
  ])('el contador recibe el aviso de %s sin el precio (P13)', async (_, boton) => {
    abrir('/contar/nuevo?codigo=NUEVO-63', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    await llenarContador('NUEVO-63')
    fireEvent.click(screen.getByRole('button', { name: boton }))
    expect(await avisoFlotante('Activo creado: Monitor · NUEVO-63')).toBeTruthy()
    expect(textoDeLosAvisos()).not.toMatch(/700|\$|COP/)
  })

  it.each([
    ['un 502', () => new Response('<html></html>', { status: 502 })],
    ['un error de red', () => Promise.reject(new TypeError('Failed to fetch')) as unknown as Response],
  ])('tras %s avisa «No se guardó: …» con «Reintentar», que reenvía el mismo id', async (_, falla) => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-64')
    catalogo.fallar('POST /api/activos', falla)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante(/^No se guardó: /)
    // Sin un segundo aviso en línea con lo mismo.
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }))
    expect(await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-64')).toBeTruthy()
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(posts(f)).toHaveLength(2)
  })

  it('en /contar/nuevo «Reintentar» del aviso reenvía el mismo id y sigue con «registrar otro»', async () => {
    const { f, catalogo } = abrir('/contar/nuevo?codigo=NUEVO-65', 'contador')
    await llenarContador('NUEVO-65')
    catalogo.fallar('POST /api/activos', () => new Response('<html></html>', { status: 503 }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y registrar otro' }))
    fireEvent.click(within(await avisoFlotante(/^No se guardó: /)).getByRole('button', { name: 'Reintentar' }))
    expect((await avisoFlotante('Activo creado: Monitor · NUEVO-65')).textContent).toMatch(/listo para el siguiente sticker/)
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(await screen.findByText(/Ahora escanea el siguiente sticker/)).toBeTruthy()
  })

  it('un 409 del servidor avisa «No se guardó» sin «Reintentar», lleva al código y no lo anuncia otra vez', async () => {
    abrir('/admin/activos/nuevo')
    await llenarAdmin('000123')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante(/^No se guardó: Ese código ya está registrado/)
    expect(within(aviso).queryByRole('button', { name: 'Reintentar' })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /Código del sticker/ })))
    expect(vivasCon('Ese código ya existe')).toEqual([])
  })

  it('un error que detecta la web antes de enviar no lanza aviso', async () => {
    const { f } = abrir('/admin/activos/nuevo')
    await screen.findByRole('textbox', { name: /Código del sticker/ })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(screen.getByText('Escribe el nombre')).toBeTruthy()
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(textoDeLosAvisos()).toBe('')
    expect(posts(f)).toHaveLength(0)
  })
})

// Spec 022, Cambio C1, T10 (req. 24–28): «Reintentar» reenvía el intento que falló (cuerpo,
// opciones y foto) con el mismo `id`; cambiar el formulario cierra el aviso y olvida el
// intento; un `200` con cambios avisa de lo que no se guardó (sin cifras); un `400
// solicitud_invalida` con otro código consulta `GET /activos/{id}`.
describe('«Reintentar» con el intento que falló (022-T10)', () => {
  afterEach(() => {
    toast.dismiss()
  })

  const POST = 'POST /api/activos'
  const avisoFlotante = async (texto: string | RegExp) => (await screen.findByText(texto)).closest('[data-sonner-toast]') as HTMLElement
  const textoDeLosAvisos = () => [...document.querySelectorAll('[data-sonner-toast]')].map((e) => e.textContent ?? '').join(' | ')
  const red = () => Promise.reject(new TypeError('Failed to fetch')) as unknown as Response
  const sinAvisoDeError = () => waitFor(() => expect(screen.queryByText(/^No se guardó: /)).toBeNull())
  const advertencia = /^Ya se había guardado tu primer intento/
  const fotoSubida = (f: ReturnType<typeof simularSesion>) =>
    f.mock.calls.filter(([url, init]) => /\/api\/activos\/[^/]+\/foto$/.test(String(url)) && init?.method === 'PUT')
  const gets = (f: ReturnType<typeof simularSesion>, id: unknown) =>
    llamadas(f, `/api/activos/${String(id)}`).filter(([, init]) => (init?.method ?? 'GET') === 'GET')

  async function fallarYEsperar(boton = 'Guardar activo') {
    fireEvent.click(screen.getByRole('button', { name: boton }))
    return avisoFlotante(/^No se guardó: /)
  }

  async function soltarFoto() {
    const zona = screen.getByText(/Arrastra una foto aquí/).closest('[data-zona-foto]') as HTMLElement
    const archivo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], 'IMG_0003.jpg', { type: 'image/jpeg' })
    fireEvent.drop(zona, { dataTransfer: { files: [archivo], types: ['Files'] } })
    await screen.findByRole('img', { name: 'Vista previa de la foto' })
  }

  it('reintento puro: el segundo POST lleva el mismo id y un cuerpo idéntico, sin advertencia', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-70')
    catalogo.fallar(POST, red)
    const aviso = await fallarYEsperar()
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }))
    expect(await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-70')).toBeTruthy()
    const [primero, segundo] = posts(f)
    expect(segundo).toEqual(primero)
    expect(textoDeLosAvisos()).not.toMatch(advertencia)
  })

  it('cambiar el Nombre tras el fallo cierra el aviso; «Guardar» envía el nombre nuevo con el mismo id', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-71')
    catalogo.fallar(POST, red)
    await fallarYEsperar()
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla auxiliar gris' } })
    await sinAvisoDeError()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await avisoFlotante('Activo creado: Silla auxiliar gris · NUEVO-71')).toBeTruthy()
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(segundo.nombre).toBe('Silla auxiliar gris')
  })

  it.each([
    ['desmarcar «coincide con el sticker»', () => fireEvent.click(screen.getByRole('checkbox', { name: /Revisé que coincide/ }))],
    ['encender «Varias unidades iguales»', () => fireEvent.click(screen.getByRole('switch', { name: /Varias unidades iguales/ }))],
    ['elegir una foto', soltarFoto],
  ])('%s tras el fallo cierra el aviso', async (_, cambio) => {
    const { catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-72')
    catalogo.fallar(POST, red)
    await fallarYEsperar()
    await cambio()
    await sinAvisoDeError()
  })

  it('con «Varias unidades iguales» encendido, «Reintentar» aplica la siguiente unidad del intento', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-73')
    fireEvent.click(screen.getByRole('switch', { name: /Varias unidades iguales/ }))
    catalogo.fallar(POST, red)
    const aviso = await fallarYEsperar()
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(valor(/Código del sticker/)).toBe('')
    expect(valor(/Nombre/, 'combobox')).toBe('Silla auxiliar')
    expect(valor(/Precio de compra/)).toBe('1.250.000')
    const [primero, segundo] = posts(f)
    expect(segundo).toEqual(primero)
  })

  it('«Reintentar» sube la foto elegida en el intento', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-74')
    await soltarFoto()
    catalogo.fallar(POST, red)
    const aviso = await fallarYEsperar()
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }))
    expect(await avisoFlotante(/^Foto guardada: Silla auxiliar · NUEVO-74/)).toBeTruthy()
    const [primero] = posts(f)
    expect(fotoSubida(f).map(([url]) => String(url))).toEqual([expect.stringContaining(`/api/activos/${String(primero.id)}/foto`)])
  })

  it('doble toque a «Reintentar»: un solo POST más', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-75')
    catalogo.fallar(POST, red)
    const aviso = await fallarYEsperar()
    const reintentar = within(aviso).getByRole('button', { name: 'Reintentar' })
    fireEvent.click(reintentar)
    fireEvent.click(reintentar)
    expect(await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-75')).toBeTruthy()
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(posts(f)).toHaveLength(2)
  })

  it('el primer POST llegó: tras cambiar nombre y precio, el 200 sigue con lo guardado y avisa sin cifras, con «Ver activo»', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-76')
    catalogo.perderRespuesta(POST)
    await fallarYEsperar()
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Silla de espera' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '2.400.000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante(advertencia)
    expect(aviso.textContent).toContain('Ya se había guardado tu primer intento: Silla auxiliar · NUEVO-76. No se guardaron tus cambios en: Nombre, Precio.')
    expect(aviso.textContent).not.toMatch(/1\.250|1250|2\.400|2400|\$|COP/)
    // Camino de éxito con lo guardado, no con lo del formulario.
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(document.body.textContent).toContain('Silla auxiliar · NUEVO-76 quedó registrado')
    expect(document.body.textContent).not.toContain('Silla de espera ·')
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    // Persistente: sigue ahí pasado el tiempo de un aviso normal.
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(screen.getByText(advertencia)).toBeTruthy()
    fireEvent.click(within(aviso).getByRole('button', { name: 'Ver activo' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Silla auxiliar/ })).toBeTruthy()
  })

  it('el contador (teléfono, /contar/nuevo) recibe la misma advertencia y el DOM no tiene el precio (P13)', async () => {
    const { f, catalogo } = abrir('/contar/nuevo?codigo=NUEVO-77', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '700.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
    catalogo.perderRespuesta(POST)
    await fallarYEsperar()
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor curvo' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '800.000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante(advertencia)
    // El subtipo sin tocar sigue al nombre (D2): también se envió distinto y se nombra.
    expect(aviso.textContent).toContain('Ya se había guardado tu primer intento: Monitor · NUEVO-77. No se guardaron tus cambios en: Nombre, Precio, Subtipo.')
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/700|800|\$|COP/)
    expect(posts(f)).toHaveLength(2)
  })

  it('el primer POST llegó y se reintenta sin cambios: 200 es el éxito normal, sin advertencia', async () => {
    const { catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-78')
    catalogo.perderRespuesta(POST)
    const aviso = await fallarYEsperar()
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }))
    expect(await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-78')).toBeTruthy()
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(textoDeLosAvisos()).not.toMatch(advertencia)
  })

  async function cambiarCodigo(codigo: string) {
    fireEvent.change(screen.getByRole('textbox', { name: /Código del sticker/ }), { target: { value: codigo } })
    const casilla = screen.getByRole('checkbox', { name: /Revisé que coincide/ })
    if (casilla.getAttribute('aria-checked') !== 'true') fireEvent.click(casilla)
  }

  it('el primer POST llegó y se cambió el código: el 400 consulta GET /activos/{id} y sigue con lo guardado, con «Código»', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-79')
    catalogo.perderRespuesta(POST)
    await fallarYEsperar()
    await cambiarCodigo('NUEVO-790')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante(advertencia)
    expect(aviso.textContent).toContain('Ya se había guardado tu primer intento: Silla auxiliar · NUEVO-79. No se guardaron tus cambios en: Código.')
    expect(aviso.textContent).toContain('El código de un activo no se puede cambiar.')
    expect(aviso.textContent).not.toMatch(/1\.250|1250|\$|COP/)
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(document.body.textContent).toContain('Silla auxiliar · NUEVO-79 quedó registrado')
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(gets(f, primero.id)).toHaveLength(1)
    await waitFor(() => expect(textoDeLosAvisos()).not.toMatch(/No se guardó:/))
  })

  // Ajuste del req. 27 (decisión del humano, 2026-11-30, «No reiniciar el alta»): antes el 404
  // rotaba el `id`; ahora es un error de validación más y el `id` se conserva.
  it('400 con otro código y GET /activos/{id} en 404: error de validación sin «Reintentar» y el siguiente POST lleva el mismo id', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-80')
    catalogo.fallar(POST, () => new Response('<html></html>', { status: 502 }))
    await fallarYEsperar()
    await cambiarCodigo('NUEVO-800')
    catalogo.fallar(POST, () => errorApi(400, 'solicitud_invalida', 'Ese identificador ya se usó para otro activo.'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante('No se guardó: Ese identificador ya se usó para otro activo. Revisa los datos opcionales.')
    expect(within(aviso).queryByRole('button', { name: 'Reintentar' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await avisoFlotante('Activo creado: Silla auxiliar · NUEVO-800')).toBeTruthy()
    const [primero, segundo, tercero] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(gets(f, primero.id)).toHaveLength(1)
    expect(tercero.id).toBe(primero.id)
    expect(tercero.codigo).toBe('NUEVO-800')
  })

  it('el primer intento se guarda después del 404: el siguiente «Guardar» llega al aviso con «Código» y no crea un segundo activo', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-82')
    // El primer POST llega (queda guardado) pero la web recibe un error de red.
    catalogo.perderRespuesta(POST)
    await fallarYEsperar()
    const id = String(posts(f)[0].id)
    await cambiarCodigo('NUEVO-820')
    // Un 400 de validación y un GET 404 antes del COMMIT del primer intento.
    catalogo.fallar(POST, () => errorApi(400, 'solicitud_invalida', 'La solicitud no es válida.'))
    catalogo.fallar(`GET /api/activos/${id}`, () => errorApi(404, 'no_encontrado', 'El recurso no existe.'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const error = await avisoFlotante('No se guardó: La solicitud no es válida. Revisa los datos opcionales.')
    expect(within(error).queryByRole('button', { name: 'Reintentar' })).toBeNull()
    // El siguiente «Guardar» (mismo id) recibe el 400 de identificador usado y el GET trae el activo.
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante(advertencia)
    expect(aviso.textContent).toContain('Ya se había guardado tu primer intento: Silla auxiliar · NUEVO-82. No se guardaron tus cambios en: Código.')
    expect(aviso.textContent).toContain('El código de un activo no se puede cambiar.')
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const enviados = posts(f)
    expect(enviados).toHaveLength(3)
    expect(enviados.map((c) => c.id)).toEqual([id, id, id])
    expect(gets(f, id)).toHaveLength(2)
    expect(catalogo.activos.filter((a) => a.id === id)).toHaveLength(1)
    expect(catalogo.activos.some((a) => a.codigo === 'NUEVO-820')).toBe(false)
  })

  it('en /contar/nuevo (contador), el 404 tampoco rota el id', async () => {
    const { f, catalogo } = abrir('/contar/nuevo', 'contador')
    fireEvent.change(await screen.findByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'NUEVO-83' } })
    fireEvent.click(screen.getByRole('checkbox', { name: /coincide/i }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '700.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
    catalogo.fallar(POST, () => new Response('<html></html>', { status: 502 }))
    await fallarYEsperar()
    fireEvent.change(screen.getByRole('textbox', { name: /Código del sticker/ }), { target: { value: 'NUEVO-830' } })
    const casilla = screen.getByRole('checkbox', { name: /coincide/i })
    if (casilla.getAttribute('aria-checked') !== 'true') fireEvent.click(casilla)
    catalogo.fallar(POST, () => errorApi(400, 'solicitud_invalida', 'La solicitud no es válida.'))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante('No se guardó: La solicitud no es válida. Revisa los datos opcionales.')
    expect(within(aviso).queryByRole('button', { name: 'Reintentar' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await avisoFlotante('Activo creado: Monitor · NUEVO-830')).toBeTruthy()
    const [primero, segundo, tercero] = posts(f)
    expect(gets(f, primero.id)).toHaveLength(1)
    expect([segundo.id, tercero.id]).toEqual([primero.id, primero.id])
    expect(tercero.codigo).toBe('NUEVO-830')
  })

  it.each([
    [
      '«Copiar de un parecido»',
      async () => {
        fireEvent.click(screen.getByRole('combobox', { name: /Copiar de un parecido/ }))
        fireEvent.change(await screen.findByRole('combobox', { name: 'Buscar activo parecido' }), { target: { value: 'silla' } })
        fireEvent.click(await screen.findByRole('option', { name: /Silla ergonómica/ }))
      },
    ],
    ['elegir otra Categoría', () => elegirSelect(/Categoría/, 'Electrónica')],
    ['elegir otra Ubicación', () => elegir(/Ubicación/, 'Administración')],
  ])('%s tras el fallo cierra el aviso y «Guardar» conserva el id', async (_, cambio) => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-84')
    catalogo.fallar(POST, red)
    await fallarYEsperar()
    await cambio()
    await focoDevuelto()
    await sinAvisoDeError()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(segundo).not.toEqual(primero)
  })

  it('«Quitar foto» tras el fallo cierra el aviso y «Guardar» conserva el id, sin subir la foto', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-85')
    await soltarFoto()
    catalogo.fallar(POST, red)
    await fallarYEsperar()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar foto' }))
    await sinAvisoDeError()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    const [primero, segundo] = posts(f)
    expect(segundo.id).toBe(primero.id)
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(fotoSubida(f)).toHaveLength(0)
  })

  it('«Ver activo» de la advertencia, pulsado por el contador desde /contar/nuevo, abre la ficha sin precio en el DOM (P13)', async () => {
    const { catalogo } = abrir('/contar/nuevo?codigo=NUEVO-86', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Coincide' }))
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Precio de compra/ }), { target: { value: '700.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
    catalogo.perderRespuesta(POST)
    await fallarYEsperar()
    fireEvent.change(screen.getByRole('combobox', { name: /Nombre/ }), { target: { value: 'Monitor curvo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante(advertencia)
    fireEvent.click(within(aviso).getByRole('button', { name: 'Ver activo' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Monitor/ })).toBeTruthy()
    await act(() => new Promise((listo) => setTimeout(listo, 50)))
    expect(document.body.textContent).not.toMatch(/700|\$|COP|Precio de compra/)
  })

  it('400 con otro código y GET /activos/{id} que falla: «No se pudo comprobar…» con «Reintentar» del mismo cuerpo', async () => {
    const { f, catalogo } = abrir('/admin/activos/nuevo')
    await llenarAdmin('NUEVO-81')
    catalogo.perderRespuesta(POST)
    await fallarYEsperar()
    await cambiarCodigo('NUEVO-810')
    const id = String(posts(f)[0].id)
    catalogo.fallar(`GET /api/activos/${id}`, () => new Response('<html></html>', { status: 503 }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar activo' }))
    const aviso = await avisoFlotante('No se pudo comprobar si el primer intento se guardó.')
    fireEvent.click(within(aviso).getByRole('button', { name: 'Reintentar' }))
    const advertido = await avisoFlotante(advertencia)
    expect(advertido.textContent).toContain('No se guardaron tus cambios en: Código.')
    const [primero, segundo, tercero] = posts(f)
    expect(segundo.id).toBe(primero.id)
    expect(tercero).toEqual(segundo)
    expect(gets(f, id)).toHaveLength(2)
  })
})

// Spec 022, T8 (D7, req. 19–21): en la versión de teléfono de las dos altas, Enter pasa al
// siguiente campo del recorrido (código → Nombre → Precio → Categoría si está vacía →
// Ubicación si está vacía; en «Más datos», cada campo al siguiente) y nunca guarda; en el
// último, quita el foco (cierra el teclado). Cada campo de texto declara `enterkeyhint`.
// «Guardar activo» va en una barra fija abajo (fuera del panel del formulario), que se
// vuelve invisible mientras el teclado está abierto (lo detecta `visualViewport`).
describe('comodidad en el teléfono (022-T8)', () => {
  function abrirTelefono(path: string, rol: Rol = 'admin', catalogo = catalogoDemo(rol)) {
    simularAncho({ movil: true })
    const f = simularSesion(rol, catalogo.manejador)
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
    return { f, catalogo }
  }
  const nombre = () => screen.getByRole('combobox', { name: /Nombre/ })
  const precio = () => screen.getByRole('textbox', { name: /Precio de compra/ })
  const pista = (el: HTMLElement) => el.getAttribute('enterkeyhint')
  const enter = (el: HTMLElement, extra: Record<string, unknown> = {}) => {
    el.focus()
    return fireEvent.keyDown(el, { key: 'Enter', ...extra })
  }
  const barra = () => screen.getByRole('button', { name: 'Guardar activo' }).closest('[data-kit=barra-accion]') as HTMLElement | null

  /** visualViewport simulado: alto menor que 667 con un campo enfocado = teclado abierto. */
  function simularTeclado() {
    const oyentes = new Set<() => void>()
    const vv = {
      height: 667,
      scale: 1,
      addEventListener: (_: string, f: () => void) => oyentes.add(f),
      removeEventListener: (_: string, f: () => void) => oyentes.delete(f),
    }
    vi.stubGlobal('visualViewport', vv)
    vi.stubGlobal('innerHeight', 667)
    return (alto: number) =>
      act(() => {
        vv.height = alto
        oyentes.forEach((f) => f())
      })
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe.each([
    ['/app/activos/nuevo', '/app/activos/nuevo?codigo=QA-T8-01'],
    ['/contar/nuevo', '/contar/nuevo?codigo=QA-T8-01'],
  ])('%s', (_, ruta) => {
    const rol: Rol = ruta.startsWith('/contar') ? 'contador' : 'admin'

    it('Enter en Nombre pasa a Precio y no guarda; en Precio pasa a Categoría vacía', async () => {
      const { f } = abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      fireEvent.change(nombre(), { target: { value: 'Silla' } })
      enter(nombre())
      expect(document.activeElement).toBe(precio())
      fireEvent.change(precio(), { target: { value: '120.000' } })
      enter(precio())
      expect(document.activeElement).toBe(screen.getByRole('combobox', { name: /Categoría/ }))
      // Ni Enter ni Ctrl+Enter guardan en el teléfono.
      enter(precio(), { ctrlKey: true })
      fireEvent.click(screen.getByRole('checkbox', { name: /coincide/i }))
      enter(nombre())
      await act(() => new Promise((listo) => setTimeout(listo, 50)))
      expect(posts(f)).toHaveLength(0)
      expect(screen.queryByText(/Activo creado/)).toBeNull()
    })

    it('con categoría elegida y sin ubicación, Enter en Precio pasa a Ubicación', async () => {
      abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      await elegirSelect(/Categoría/, 'Mobiliario')
      await focoDevuelto()
      enter(precio())
      expect(document.activeElement).toBe(screen.getByRole('combobox', { name: /Ubicación/ }))
    })

    it('con categoría y ubicación elegidas, Precio es el último: Enter cierra el teclado y declara «done»', async () => {
      const { f } = abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      expect(pista(nombre())).toBe('next')
      expect(pista(precio())).toBe('next')
      await elegirSelect(/Categoría/, 'Mobiliario')
      await elegir(/Ubicación/, 'Administración')
      await focoDevuelto()
      expect(pista(precio())).toBe('done')
      fireEvent.change(nombre(), { target: { value: 'Silla' } })
      fireEvent.change(precio(), { target: { value: '120.000' } })
      enter(precio())
      expect(document.activeElement).toBe(document.body)
      await act(() => new Promise((listo) => setTimeout(listo, 50)))
      expect(posts(f)).toHaveLength(0)
    })

    it('el precio abre el teclado numérico con coma (inputmode decimal)', async () => {
      abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      expect(precio().getAttribute('inputmode')).toBe('decimal')
    })

    it('en «Más datos», Enter pasa de Marca a Modelo, a Subtipo y a Serial, que cierra el teclado', async () => {
      const { f } = abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      const plegable = screen.queryByRole('button', { name: /Más datos/ })
      if (plegable) fireEvent.click(plegable)
      const marca = screen.getByRole('combobox', { name: /Marca/ })
      const modelo = screen.getByRole('combobox', { name: /Modelo/ })
      const subtipo = screen.getByRole('combobox', { name: /Subtipo/ })
      const serial = screen.getByRole('textbox', { name: /Serial/ })
      expect([marca, modelo, subtipo, serial].map(pista)).toEqual(['next', 'next', 'next', 'done'])
      enter(marca)
      expect(document.activeElement).toBe(modelo)
      enter(modelo)
      expect(document.activeElement).toBe(subtipo)
      enter(subtipo)
      expect(document.activeElement).toBe(serial)
      enter(serial)
      expect(document.activeElement).toBe(document.body)
      expect(posts(f)).toHaveLength(0)
    })

    it('«Guardar activo» va en la barra fija abajo, fuera del panel del formulario, con «Guardar y registrar otro»', async () => {
      abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      expect(screen.getAllByRole('button', { name: 'Guardar activo' })).toHaveLength(1)
      const pie = barra()
      expect(pie).not.toBeNull()
      expect(pie!.closest('[data-kit=panel]')).toBeNull()
      expect(pie!.closest('form')).toBeNull()
      expect(pie!.className).toContain('sticky')
      expect(within(pie!).getByRole('button', { name: 'Guardar y registrar otro' })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Guardar activo' }).getAttribute('type')).toBe('submit')
    })

    it('con el teclado abierto la barra se vuelve invisible y vuelve al cerrarlo', async () => {
      const teclado = simularTeclado()
      abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      expect(barra()!.className).not.toContain('invisible')
      act(() => nombre().focus())
      // Solo el foco no basta (un teclado físico no abre nada): el viewport visible tiene que encogerse.
      expect(barra()!.className).not.toContain('invisible')
      await teclado(360)
      expect(barra()!.className).toContain('invisible')
      await teclado(667)
      expect(barra()!.className).not.toContain('invisible')
      await teclado(360)
      act(() => nombre().blur())
      expect(barra()!.className).not.toContain('invisible')
    })

    // Req. 20: Enter NUNCA guarda en el teléfono, tampoco con modificadores (tableta con
    // teclado Bluetooth bajo 1024 px): siempre sin envío implícito y sin pasar de campo.
    it.each([
      ['Shift+Enter', { shiftKey: true }],
      ['Alt+Enter', { altKey: true }],
      ['Ctrl+Enter', { ctrlKey: true }],
      ['Cmd+Enter', { metaKey: true }],
    ])('%s con el formulario completo no guarda ni envía el formulario', async (_, extra) => {
      const { f } = abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      fireEvent.click(screen.getByRole('checkbox', { name: /coincide/i }))
      fireEvent.change(nombre(), { target: { value: 'Silla' } })
      fireEvent.change(precio(), { target: { value: '120.000' } })
      await elegirSelect(/Categoría/, 'Mobiliario')
      await elegir(/Ubicación/, 'Administración')
      await focoDevuelto()
      // `false` = preventDefault: el navegador no hará el envío implícito.
      expect(enter(precio(), extra)).toBe(false)
      expect(document.activeElement).toBe(precio())
      expect(enter(nombre(), extra)).toBe(false)
      expect(document.activeElement).toBe(nombre())
      await act(() => new Promise((listo) => setTimeout(listo, 50)))
      expect(posts(f)).toHaveLength(0)
      expect(screen.queryByText(/Activo creado/)).toBeNull()
    })

    it.each([
      ['sostenido (repeat)', { repeat: true }],
      ['en composición (IME)', { isComposing: true }],
    ])('Enter %s no avanza ni guarda', async (_, extra) => {
      const { f } = abrirTelefono(ruta, rol)
      await screen.findByRole('combobox', { name: /Nombre/ })
      fireEvent.click(screen.getByRole('checkbox', { name: /coincide/i }))
      fireEvent.change(nombre(), { target: { value: 'Silla' } })
      fireEvent.change(precio(), { target: { value: '120.000' } })
      await elegirSelect(/Categoría/, 'Mobiliario')
      await elegir(/Ubicación/, 'Administración')
      await focoDevuelto()
      expect(enter(nombre(), extra)).toBe(false)
      expect(document.activeElement).toBe(nombre())
      expect(enter(precio(), extra)).toBe(false)
      expect(document.activeElement).toBe(precio())
      await act(() => new Promise((listo) => setTimeout(listo, 50)))
      expect(posts(f)).toHaveLength(0)
    })
  })

  it('/app/activos/nuevo: el código pasa a Nombre con Enter (lector USB) y declara «next»', async () => {
    const { f } = abrirTelefono('/app/activos/nuevo')
    const codigo = await screen.findByRole('textbox', { name: /Código del sticker/ })
    expect(pista(codigo)).toBe('next')
    fireEvent.change(codigo, { target: { value: 'QA-T8-02' } })
    enter(codigo)
    expect(document.activeElement).toBe(nombre())
    expect(posts(f)).toHaveLength(0)
  })

  it('/contar/nuevo sin código en la URL: el código escrito pasa a Nombre', async () => {
    abrirTelefono('/contar/nuevo', 'contador')
    const codigo = await screen.findByRole('textbox', { name: /Código del sticker/ })
    expect(pista(codigo)).toBe('next')
    enter(codigo)
    expect(document.activeElement).toBe(nombre())
  })

  it('el botón de la barra guarda (formulario por atributo) y el contador no ve el precio después (P13)', async () => {
    const { f } = abrirTelefono('/app/activos/nuevo?codigo=QA-T8-03', 'contador', catalogoDemo('contador', { filtraPrecio: false }))
    fireEvent.click(await screen.findByRole('checkbox', { name: /Revisé que coincide/ }))
    fireEvent.change(nombre(), { target: { value: 'Monitor' } })
    fireEvent.change(precio(), { target: { value: '700.000' } })
    await elegirSelect(/Categoría/, 'Electrónica')
    await elegir(/Ubicación/, 'Administración')
    await focoDevuelto()
    fireEvent.click(within(barra()!).getByRole('button', { name: 'Guardar y registrar otro' }))
    await screen.findByText(/Ahora escanea el siguiente sticker/)
    expect(posts(f)).toHaveLength(1)
    expect(document.body.textContent).not.toMatch(/700\.000|700000/)
  })

  it('en escritorio no hay barra fija: el pie sigue en el panel y Enter guarda (015)', async () => {
    simularAncho({ movil: false })
    const catalogo = catalogoDemo('admin')
    const f = simularSesion('admin', catalogo.manejador)
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/app/activos/nuevo'] })} />)
    await llenarAdmin('QA-T8-04')
    expect(barra()).toBeNull()
    expect(screen.getByRole('button', { name: 'Guardar activo' }).closest('[data-kit=panel]')).not.toBeNull()
    expect(pista(nombre())).toBeNull()
    fireEvent.keyDown(precio(), { key: 'Enter' })
    expect(await screen.findByText('Activo creado')).toBeTruthy()
    expect(posts(f)).toHaveLength(1)
  })
})
