import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Activo } from '@/lib/activos'
import type { Rol } from '@/lib/api/cliente'
import { guardarSala } from '@/lib/conteo'
import { type ActivoDeLugar, detalleVisible, lotes, type Marca, nombreVisible } from '@/lib/lugar'
import { routes } from '@/router'
import { activoDe, catalogoDemo, sesionDe } from '@/test/catalogo'
import { lectorFalso, teclear } from '@/test/lector'
import { simularAncho, simularEscritorio } from '@/test/matchMedia'
import { errorApi, simularSesion } from '@/test/sesion'

// Spec 027: contar por lugar (lista en el teléfono y en el computador) y escaneo continuo.

const lector = vi.hoisted(() => ({ actual: null as ReturnType<typeof import('@/test/lector').lectorFalso> | null }))
vi.mock('@/lib/lector', async (original) => ({
  ...(await original<typeof import('@/lib/lector')>()),
  crearLectorZxing: (...args: Parameters<import('@/lib/lector').CrearLector>) => lector.actual!.crear(...args),
}))

const SESION = '00000000-0000-4000-8000-0000000000e1'
const ADMINISTRACION = '00000000-0000-4000-8000-0000000000a2'
const BOX2 = '00000000-0000-4000-8000-0000000000a4'
const LOTE = `/api/sesiones/${SESION}/verificaciones/lote`
const IMPRESORA = '00000000-0000-4000-8000-0000000000d1'
const ARCHIVADOR = '00000000-0000-4000-8000-0000000000d3'
const SILLA = '00000000-0000-4000-8000-0000000000d4'

beforeEach(() => {
  window.sessionStorage.clear()
  lector.actual = lectorFalso()
})
afterEach(() => {
  cleanup()
  guardarSala(null)
})

function abrir(path = `/contar/lugar/${ADMINISTRACION}`, { rol = 'contador' as Rol, escritorio = false, conSesion = true } = {}) {
  if (escritorio) simularEscritorio()
  else simularAncho({ movil: true })
  const catalogo = catalogoDemo(rol, { sesiones: conSesion ? [sesionDe()] : [] })
  const lugar = { categoria: catalogo.categorias[1], ubicacion: catalogo.ubicaciones[1] }
  const nuevo = (datos: Partial<Activo> & Pick<Activo, 'id' | 'codigo' | 'nombre'>) => catalogo.activos.push(activoDe(datos, lugar))
  nuevo({ id: ARCHIVADOR, codigo: '000300', nombre: 'Archivador', subtipo: 'Archivador con 6 gavetas', marca: 'No aplica' })
  nuevo({ id: SILLA, codigo: '000301', nombre: 'Silla', marca: 'Rimax', modelo: 'Eterna', serial: 'SR-9' })
  const f = simularSesion(rol, catalogo.manejador)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  const enviados = () => f.mock.calls.filter(([u, i]) => u === LOTE && i?.method === 'POST').map(([, i]) => JSON.parse(String(i?.body)))
  return { catalogo, router, enviados }
}

/** El botón que marca la fila (no el de la foto). */
const fila = (nombre: RegExp) => screen.findByRole('button', { name: nombre, pressed: false })
const marcada = (nombre: RegExp) => screen.findByRole('button', { name: nombre, pressed: true })

describe('nombres y lotes', () => {
  const activo = (datos: Partial<ActivoDeLugar>) => ({ nombre: 'Silla', subtipo: null, marca: null, modelo: null, categoria: { id: 'c', nombre: 'Mobiliario' }, ...datos }) as ActivoDeLugar

  it('el subtipo gana si detalla el nombre; «No aplica» no se muestra', () => {
    expect(nombreVisible(activo({ subtipo: 'Silla azul' }))).toBe('Silla azul')
    expect(nombreVisible(activo({ nombre: 'Báscula', subtipo: 'bascula digital' }))).toBe('bascula digital')
    expect(nombreVisible(activo({ nombre: 'Archivador de 4 gavetas', subtipo: 'Archivador con 4 gavetas' }))).toBe('Archivador de 4 gavetas')
    expect(nombreVisible(activo({ nombre: 'Archivador de 5 gavetas', subtipo: 'Archivador con 5 gavetas blanco' }))).toBe('Archivador con 5 gavetas blanco')
    expect(detalleVisible(activo({ marca: 'Power', modelo: 'Power 1000' }))).toBe('Power 1000')
    expect(nombreVisible(activo({ subtipo: 'No aplica' }))).toBe('Silla')
    expect(detalleVisible(activo({ marca: 'No aplica', modelo: 'NO APLICA' }))).toBe('Mobiliario')
    expect(detalleVisible(activo({ marca: 'Rimax', modelo: 'Eterna' }))).toBe('Rimax Eterna')
    expect(detalleVisible(activo({ nombre: 'Botiquín', subtipo: 'De pared' }))).toBe('De pared')
  })

  it('reparte por método, por cantidad y por tamaño, sin perder ni repetir', () => {
    const marca = (i: number, datos: Partial<Marca> = {}): Marca => ({ id: `v${i}`.padStart(36, '0'), metodo: 'lista', estado: 'ok', nota: '', ...datos })
    const marcas = Object.fromEntries([
      ...Array.from({ length: 45 }, (_, i) => [`a${i}`.padStart(36, '0'), marca(i, { nota: 'ñ'.repeat(120) })]),
      ['scan'.padEnd(36, '0'), marca(99, { metodo: 'escaneo' })],
    ])
    const salida = lotes(marcas, BOX2)
    for (const lote of salida) {
      expect(new TextEncoder().encode(JSON.stringify(lote)).length).toBeLessThanOrEqual(4096)
      expect(lote.verificaciones.length).toBeLessThanOrEqual(20)
    }
    expect(new Set(salida.flatMap((l) => l.verificaciones.map((v) => v.id))).size).toBe(46)
    expect(salida.filter((l) => l.metodo === 'escaneo')).toHaveLength(1)
  })
})

describe('la lista del lugar en el teléfono', () => {
  it('muestra qué es cada cosa, sin precio para el contador, y no envía nada al marcar', async () => {
    const { enviados } = abrir()
    const archivador = await fila(/Archivador con 6 gavetas/)
    expect(archivador.textContent).toContain('000300')
    expect(archivador.textContent).toContain('Mobiliario')
    expect(archivador.textContent).not.toContain('No aplica')
    expect((await fila(/^Silla/)).textContent).toContain('Rimax Eterna')
    fireEvent.click(archivador)
    expect(await marcada(/Archivador con 6 gavetas/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Guardar 1 visto' })).toBeTruthy()
    expect(screen.getByText('1 de 3 vistos')).toBeTruthy()
    expect(document.body.textContent).not.toContain('$')
    expect(enviados()).toEqual([])
    fireEvent.click(await marcada(/Archivador con 6 gavetas/))
    expect(screen.getByRole('link', { name: 'Contar escaneando' })).toBeTruthy()
  })

  it('guarda todo en una petición y resume lo que falta y a dónde seguir', async () => {
    const { enviados, catalogo } = abrir()
    fireEvent.click(await fila(/Archivador con 6 gavetas/))
    fireEvent.click(await fila(/^Silla/))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 2 vistos' }))
    expect(await screen.findByRole('heading', { level: 1, name: '2 de 3 vistos' })).toBeTruthy()
    const [lote] = enviados()
    expect(enviados()).toHaveLength(1)
    expect(lote).toMatchObject({ metodo: 'lista', ubicacion_encontrada_id: ADMINISTRACION })
    expect(lote.verificaciones.map((v: { activo_id: string }) => v.activo_id)).toEqual([ARCHIVADOR, SILLA])
    expect(catalogo.verificaciones).toHaveLength(2)
    const falta = screen.getByRole('region', { name: 'Falta por ver' })
    expect(within(falta).getByText('Impresora multifuncional')).toBeTruthy()
    expect((await screen.findByRole('link', { name: 'Seguir con Consultorio 1 › Box 2' })).getAttribute('href')).toBe(`/contar/lugar/${BOX2}`)
    fireEvent.click(screen.getByRole('button', { name: 'Volver a la lista' }))
    expect(await marcada(/^Silla/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Contar escaneando' })).toBeTruthy()
  })

  it('la foto abre la ficha: daño, nota y otro lugar quedan en la verificación', async () => {
    const { enviados } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Ver la ficha de Silla, 000301' }))
    let ficha = await screen.findByRole('dialog')
    expect(within(ficha).getByText('SR-9')).toBeTruthy()
    expect(within(ficha).queryByText('Precio de compra')).toBeNull()
    fireEvent.click(within(ficha).getByRole('button', { name: 'Está dañado' }))
    fireEvent.change(within(ficha).getByLabelText('Nota (qué tiene)'), { target: { value: ' Pata rota ' } })
    fireEvent.click(within(ficha).getByRole('button', { name: 'En otro lugar' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Consultorio 1 › Box 2' }))
    ficha = await screen.findByRole('dialog', { name: 'Silla' })
    fireEvent.click(await within(ficha).findByRole('button', { name: 'Listo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect((await marcada(/^Silla/)).textContent).toContain('Visto con daño en Consultorio 1 › Box 2')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 visto' }))
    const novedad = await screen.findByRole('region', { name: 'Con novedad' })
    expect(within(novedad).getByText(/Visto con daño en Consultorio 1/)).toBeTruthy()
    expect(enviados()[0].verificaciones).toEqual([
      { id: expect.any(String), activo_id: SILLA, estado_fisico: 'danado', nota: 'Pata rota', ubicacion_encontrada_id: BOX2 },
    ])
  })

  it('«Lo vi» desde la ficha marca; el admin sí ve el precio', async () => {
    abrir(undefined, { rol: 'admin' })
    fireEvent.click(await screen.findByRole('button', { name: /Ver la ficha de Impresora/ }))
    const ficha = await screen.findByRole('dialog')
    expect(within(ficha).getByText('Precio de compra')).toBeTruthy()
    fireEvent.click(within(ficha).getByRole('button', { name: 'Lo vi' }))
    expect(await marcada(/Impresora/)).toBeTruthy()
  })

  it('lo ya guardado no se desmarca: abre su ficha, y reportar un daño es otra verificación', async () => {
    const { enviados, catalogo } = abrir()
    fireEvent.click(await fila(/^Silla/))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 visto' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Volver a la lista' }))
    fireEvent.click(await marcada(/^Silla/))
    const ficha = await screen.findByRole('dialog')
    fireEvent.click(within(ficha).getByRole('button', { name: 'Está dañado' }))
    fireEvent.click(within(ficha).getByRole('button', { name: 'Listo' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar 1 visto' }))
    await screen.findByRole('region', { name: 'Con novedad' })
    const [primera, segunda] = enviados().map((l) => l.verificaciones[0].id)
    expect(primera).not.toBe(segunda)
    expect(catalogo.verificaciones.map((v) => v.estado_fisico)).toEqual(['ok', 'danado'])
  })

  it('si no llegó al servidor avisa, conserva lo marcado y reintenta con el mismo id', async () => {
    const { enviados, catalogo } = abrir()
    catalogo.fallar(`POST ${LOTE}`, () => errorApi(503, 'error_interno', 'Falló.'))
    fireEvent.click(await fila(/^Silla/))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 visto' }))
    expect(await screen.findByText('No se pudo confirmar todo')).toBeTruthy()
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar 1 visto' }))
    expect(await screen.findByRole('heading', { level: 1, name: '1 de 3 vistos' })).toBeTruthy()
    const [primero, segundo] = enviados().map((l) => l.verificaciones[0].id)
    expect(primero).toBe(segundo)
    expect(catalogo.verificaciones).toHaveLength(1)
  })

  it('si se guardó pero la respuesta se perdió, deja de estar por guardar', async () => {
    const { catalogo } = abrir()
    catalogo.perderRespuesta(`POST ${LOTE}`)
    fireEvent.click(await fila(/^Silla/))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 visto' }))
    expect(await screen.findByRole('link', { name: 'Contar escaneando' })).toBeTruthy()
    expect(await marcada(/^Silla/)).toBeTruthy()
    expect(catalogo.verificaciones).toHaveLength(1)
  })

  it('con la sesión cerrada dice que no se guardó', async () => {
    const { catalogo } = abrir()
    fireEvent.click(await fila(/^Silla/))
    catalogo.cerrarSesion(SESION)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 1 visto' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'La sesión se cerró' })).toBeTruthy()
  })

  it('un activo dado de baja mientras tanto se nombra y los demás se guardan', async () => {
    const { catalogo } = abrir()
    fireEvent.click(await fila(/^Silla/))
    fireEvent.click(await fila(/Archivador con 6/))
    catalogo.cambiarPorOtro(SILLA, { estado: 'dado_de_baja' })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar 2 vistos' }))
    expect(await screen.findByText('Algunos no se guardaron')).toBeTruthy()
    expect(catalogo.verificaciones.map((v) => v.activo.id)).toEqual([ARCHIVADOR])
  })

  it('lo marcado sobrevive a salir y volver', async () => {
    const { router } = abrir()
    fireEvent.click(await fila(/^Silla/))
    await act(() => router.navigate('/contar'))
    await screen.findByRole('heading', { level: 1, name: 'Conteo nov 2026' })
    await act(() => router.navigate(`/contar/lugar/${ADMINISTRACION}`))
    expect(await marcada(/^Silla/)).toBeTruthy()
  })

  it('sin sesión abierta lo dice', async () => {
    abrir(undefined, { conSesion: false })
    expect(await screen.findByText('No hay una sesión abierta')).toBeTruthy()
  })
})

describe('escaneo continuo en el teléfono', () => {
  async function escaneando() {
    guardarSala(ADMINISTRACION)
    const salida = abrir('/contar/escanear')
    await screen.findByText('0 de 3 vistos')
    await waitFor(() => expect(screen.getByText('Cámara activa')).toBeTruthy())
    return salida
  }
  const leer = (codigo: string) => act(async () => lector.actual!.leer(codigo))

  it('un sticker del lugar se guarda solo y la cámara sigue', async () => {
    const { enviados, router } = await escaneando()
    await leer('000301')
    await leer('000300')
    expect(await screen.findByText('2 de 3 vistos')).toBeTruthy()
    expect(document.querySelector('[data-lectura]')!.getAttribute('data-lectura')).toBe('guardado')
    expect(document.querySelector('[data-lectura]')!.textContent).toContain('Archivador con 6 gavetas')
    expect(within(screen.getByRole('region', { name: 'Leídos antes' })).getByText('Silla')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/contar/escanear')
    expect(enviados().map((l) => l.metodo)).toEqual(['escaneo', 'escaneo'])
  })

  it('leer dos veces el mismo no lo cuenta dos veces', async () => {
    const { enviados } = await escaneando()
    await leer('000301')
    await screen.findByText('1 de 3 vistos')
    await leer('000300')
    await screen.findByText('2 de 3 vistos')
    await leer('000301')
    expect(await screen.findByText(/Ya estaba visto/)).toBeTruthy()
    expect(enviados()).toHaveLength(2)
  })

  it('uno de otro lugar no se confirma solo: abre «Verificar»', async () => {
    const { enviados, router } = await escaneando()
    await leer('000123')
    expect(router.state.location.pathname).toBe('/contar/activo/000123')
    expect(await screen.findByRole('button', { name: 'Confirmar' })).toBeTruthy()
    expect(enviados()).toEqual([])
  })

  it('si falla queda a la vista y reintenta con el mismo id', async () => {
    const { catalogo, enviados } = await escaneando()
    catalogo.fallar(`POST ${LOTE}`, () => errorApi(503, 'error_interno', 'Falló.'))
    await leer('000301')
    expect(await screen.findByText('No se guardó Silla (000301)')).toBeTruthy()
    await leer('000300')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(catalogo.verificaciones).toHaveLength(2))
    const ids = enviados().map((l) => l.verificaciones[0].id)
    expect(ids[0]).toBe(ids[2])
  })
})

describe('contar por lugar en el computador', () => {
  const campo = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Código, nombre o serial' })

  it('/contar/lugar lleva al lugar donde se contaba o al primero con pendientes', async () => {
    const { router } = abrir('/contar/lugar', { escritorio: true })
    await waitFor(() => expect(router.state.location.pathname).toBe(`/contar/lugar/${ADMINISTRACION}`))
    const nav = await screen.findByRole('navigation', { name: 'Lugares' })
    const actual = await within(nav).findByRole('link', { name: /Administración/ })
    expect(actual.getAttribute('aria-current')).toBe('page')
    expect(actual.textContent).toContain('Faltan 3')
  })

  it('un clic marca y muestra la ficha a la derecha; se guarda todo junto y se queda en la lista', async () => {
    const { enviados } = abrir(undefined, { escritorio: true })
    fireEvent.click(await fila(/^Silla/))
    fireEvent.click(await fila(/Impresora/))
    const ficha = screen.getByRole('complementary', { name: 'Ficha del activo' })
    expect(within(ficha).getByRole('heading', { name: 'Impresora multifuncional' })).toBeTruthy()
    fireEvent.click(within(ficha).getByRole('button', { name: 'Está dañado' }))
    fireEvent.click(within(ficha).getByRole('button', { name: 'Guardar 2 vistos' }))
    expect(await screen.findByRole('button', { name: 'Marca lo que veas' })).toBeTruthy()
    expect(enviados()).toHaveLength(1)
    expect(enviados()[0].verificaciones.find((v: { activo_id: string }) => v.activo_id === IMPRESORA).estado_fisico).toBe('danado')
    expect((await marcada(/Impresora/)).textContent).toContain('Visto con daño')
  })

  it('el lector marca aunque el foco esté en una tarjeta, y su Enter no la desmarca', async () => {
    abrir(undefined, { escritorio: true })
    const silla = await fila(/^Silla/)
    fireEvent.click(silla)
    silla.focus()
    teclear('000300')
    // jsdom no envía el formulario con Enter: lo que importa es que el foco ya está en el campo.
    expect(document.activeElement).toBe(campo())
    fireEvent.submit(campo().closest('form')!)
    expect(await marcada(/Archivador con 6/)).toBeTruthy()
    expect(screen.getByText('Archivador con 6 gavetas (000300) marcado')).toBeTruthy()
    fireEvent.change(campo(), { target: { value: '' } })
    expect(await marcada(/^Silla/)).toBeTruthy()
  })

  it('escribir filtra; con varios no elige por la persona', async () => {
    abrir(undefined, { escritorio: true })
    await fila(/^Silla/)
    fireEvent.change(campo(), { target: { value: '0003' } })
    expect(screen.queryByRole('button', { name: /Impresora/ })).toBeNull()
    fireEvent.submit(campo().closest('form')!)
    expect(screen.getByText('2 activos coinciden: haz clic en el que ves')).toBeTruthy()
    fireEvent.change(campo(), { target: { value: 'rimax' } })
    fireEvent.submit(campo().closest('form')!)
    expect(await marcada(/^Silla/)).toBeTruthy()
  })

  it('un código de otro lugar se confirma aparte y vuelve a la lista con lo marcado', async () => {
    const { router, catalogo } = abrir(undefined, { escritorio: true })
    fireEvent.click(await fila(/^Silla/))
    fireEvent.change(campo(), { target: { value: '000123' } })
    fireEvent.submit(campo().closest('form')!)
    await waitFor(() => expect(router.state.location.pathname).toBe('/contar/activo/000123'))
    fireEvent.click(await screen.findByRole('button', { name: /Confirmar/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe(`/contar/lugar/${ADMINISTRACION}`))
    expect(catalogo.verificaciones[0].ubicacion_encontrada.id).toBe(ADMINISTRACION)
    expect(await marcada(/^Silla/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Guardar 1 visto' })).toBeTruthy()
  })
})
