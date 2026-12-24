import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import { errorDeSoporte, grupoDe, type PlanConActivo, textoFrecuencia, textoVence, type TipoMantenimiento, type Visita } from '@/lib/mantenimientos'
import { routes } from '@/router'
import { activoDe, catalogoDemo } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { errorApi, json, simularSesion } from '@/test/sesion'

// Spec 031: pantalla de mantenimientos y su sección en la ficha.

afterEach(cleanup)

const uid = (n: number) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`
const VISITA: Visita = { id: uid(90), tipo: 'mantenimiento', fecha: '2026-06-10', realizado_por: 'Biomédicos SAS', nota: 'Cambio de empaque', activos: 3, soporte: { nombre: 'informe.pdf', bytes: 1200 }, registrado_por: 'Ana' }

function abrir(path = '/app/mantenimientos', { rol = 'admin' as Rol, soporteFalla = false } = {}) {
  simularAncho({ movil: false })
  const catalogo = catalogoDemo(rol)
  const activo = (n: number, nombre: string) => activoDe({ id: uid(n), codigo: `M-${n}`, nombre }, { categoria: catalogo.categorias[1], ubicacion: catalogo.ubicaciones[1] })
  const [autoclave, compresor, silla, mesa] = [activo(1, 'Autoclave'), activo(2, 'Compresor'), activo(3, 'Silla'), activo(4, 'Mesa')]
  catalogo.activos.push(autoclave, compresor, silla, mesa)
  const plan = (n: number, a: typeof silla, dias: number, tipo: TipoMantenimiento = 'mantenimiento'): PlanConActivo => ({
    id: uid(n), tipo, cada_meses: 6, proxima_fecha: '2026-12-20', dias, ultima_fecha: null, activo: a,
  })
  const planes = [plan(11, autoclave, -3), plan(12, compresor, -1, 'calibracion'), plan(13, compresor, 12), plan(14, silla, 200)]
  const f = simularSesion(rol, (url, init) => {
    const metodo = init.method ?? 'GET'
    if (url === '/api/mantenimientos' && metodo === 'GET') return json(200, { planes, sin_programar: [mesa] })
    if (url === '/api/mantenimientos' && metodo === 'POST') return json(201, { visita: VISITA })
    if (url === '/api/mantenimientos/planes') return json(200, { programados: 1 })
    if (url.endsWith('/soporte') && metodo === 'PUT') return soporteFalla ? errorApi(503, 'soportes_no_disponibles', 'No se pueden guardar.') : json(200, { visita: VISITA })
    if (url === `/api/mantenimientos/activos/${uid(1)}`) return json(200, { planes: [{ ...planes[0], activo: undefined }], visitas: [VISITA] })
    if (metodo === 'DELETE') return new Response(null, { status: 204 })
    return catalogo.manejador(url, init)
  })
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
  const enviado = (metodo: string, ruta: string) => f.mock.calls.filter(([u, i]) => String(u) === ruta && i?.method === metodo).map(([, i]) => i!.body)
  return { f, enviado }
}
const pestana = (nombre: RegExp) => screen.findByRole('tab', { name: nombre })
const irA = async (nombre: RegExp) => fireEvent.mouseDown(await pestana(nombre), { button: 0 })
const escribir = (rotulo: RegExp, value: string) => fireEvent.change(screen.getByRole('textbox', { name: rotulo }), { target: { value } })

describe('lo que se lee', () => {
  it.each([
    [0, 'Es hoy', 'proximos'],
    [-1, 'Venció hace 1 día', 'vencidos'],
    [30, 'En 30 días', 'proximos'],
    [31, 'En 31 días', 'al-dia'],
    [-90, 'Venció hace 3 meses', 'vencidos'],
  ])('%s días → «%s» (%s)', (dias, texto, grupo) => {
    expect(textoVence(dias)).toBe(texto)
    expect(grupoDe(dias)).toBe(grupo)
  })
  it.each([[1, 'Cada mes'], [6, 'Cada 6 meses'], [12, 'Cada año'], [24, 'Cada 2 años'], [18, 'Cada 18 meses']])('%s meses → %s', (n, t) => expect(textoFrecuencia(n)).toBe(t))
  it('el soporte se revisa antes de subir', () => {
    expect(errorDeSoporte(new File(['x'], 'a.PDF'))).toBeUndefined()
    expect(errorDeSoporte(new File(['x'], 'a.docx'))).toMatch(/PDF/)
  })
})

describe('/app/mantenimientos', () => {
  it('abre en lo vencido, con los conteos de cada grupo', async () => {
    abrir()
    expect((await pestana(/^Vencidos/)).textContent).toContain('2')
    expect((await pestana(/^Próximos/)).textContent).toContain('1')
    expect((await pestana(/^Sin programar/)).textContent).toContain('1')
    expect(screen.getByRole('link', { name: 'Autoclave' })).toBeTruthy()
    expect(screen.getByText('Venció hace 3 días')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Silla' })).toBeNull()
  })

  it('registra uno con su soporte', async () => {
    const { enviado } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar mantenimiento de Autoclave M-1' }))
    const dialogo = await screen.findByRole('dialog')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Registrar' }))
    expect(await within(dialogo).findByText('Escribe quién lo hizo')).toBeTruthy()
    expect(enviado('POST', '/api/mantenimientos')).toHaveLength(0)
    escribir(/^Quién lo hizo/, 'Biomédicos SAS')
    fireEvent.change(within(dialogo).getByTestId('entrada-soporte'), { target: { files: [new File(['%PDF-'], 'informe.pdf')] } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Registrar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const cuerpo = JSON.parse(String(enviado('POST', '/api/mantenimientos')[0]))
    expect(cuerpo).toMatchObject({ activo_ids: [uid(1)], tipo: 'mantenimiento', realizado_por: 'Biomédicos SAS', nota: null })
    const formulario = enviado('PUT', `/api/mantenimientos/${cuerpo.id}/soporte`)[0] as unknown as FormData
    expect((formulario.get('archivo') as File).name).toBe('informe.pdf')
  })

  it('si solo falla el soporte, dice que quedó registrado', async () => {
    abrir('/app/mantenimientos', { soporteFalla: true })
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar mantenimiento de Autoclave M-1' }))
    const dialogo = await screen.findByRole('dialog')
    escribir(/^Quién lo hizo/, 'Ana')
    fireEvent.change(within(dialogo).getByTestId('entrada-soporte'), { target: { files: [new File(['%PDF-'], 'informe.pdf')] } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Registrar' }))
    expect(await screen.findByText(/^Quedó registrado, pero sin el soporte/)).toBeTruthy()
  })

  it('no mezcla mantenimiento y calibración en un registro', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Elegir todos' }))
    expect(await screen.findByText('Elige solo mantenimientos o solo calibraciones.')).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Compresor M-2' }))
    expect(await screen.findByRole('button', { name: 'Registrar 1' })).toBeTruthy()
  })

  it('programa los que no tienen fecha', async () => {
    const { enviado } = abrir('/app/mantenimientos?ver=sin-programar')
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Elegir todos' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Programar 1' }))
    const dialogo = await screen.findByRole('dialog')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Programar' }))
    expect(await within(dialogo).findByText('Elige la próxima fecha')).toBeTruthy()
    expect(enviado('POST', '/api/mantenimientos/planes')).toHaveLength(0)
  })

  it('busca dentro de la lista', async () => {
    abrir()
    await screen.findByRole('link', { name: 'Autoclave' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar en esta lista' }), { target: { value: 'calibr' } })
    expect(screen.queryByRole('link', { name: 'Autoclave' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Compresor' })).toBeTruthy()
  })

  it('cambia de grupo', async () => {
    abrir()
    await irA(/^Al día/)
    expect(await screen.findByRole('link', { name: 'Silla' })).toBeTruthy()
  })
})

describe('en la ficha del activo', () => {
  it('el admin ve el plan, lo hecho y sus acciones', async () => {
    const { enviado } = abrir('/app/activos/M-1')
    const seccion = await screen.findByRole('region', { name: 'Mantenimiento' })
    expect(await within(seccion).findByText('Venció hace 3 días')).toBeTruthy()
    expect(within(seccion).getByText('Biomédicos SAS · 3 activos en la misma visita')).toBeTruthy()
    fireEvent.click(within(seccion).getByRole('button', { name: /^Anular Mantenimiento del/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sí, anular' }))
    await waitFor(() => expect(enviado('DELETE', `/api/mantenimientos/${VISITA.id}`)).toHaveLength(1))
  })

  it('cambia un plan sin poder cambiarle el tipo', async () => {
    const { enviado } = abrir('/app/activos/M-1')
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar mantenimiento' }))
    const dialogo = await screen.findByRole('dialog')
    expect(within(dialogo).getByRole('combobox', { name: 'Qué se hace' })).toHaveProperty('disabled', true)
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar' }))
    await waitFor(() =>
      expect(JSON.parse(String(enviado('POST', '/api/mantenimientos/planes')[0]))).toEqual({ activo_ids: [uid(1)], tipo: 'mantenimiento', cada_meses: 6, proxima_fecha: '2026-12-20' }),
    )
  })

  it('con uno programado, «Programar» solo ofrece el otro', async () => {
    abrir('/app/activos/M-1')
    fireEvent.click(await screen.findByRole('button', { name: 'Programar' }))
    const tipo = within(await screen.findByRole('dialog')).getByRole('combobox', { name: 'Qué se hace' })
    expect(tipo.textContent).toContain('Calibración')
    expect(tipo).toHaveProperty('disabled', true)
  })

  it('el contador lo consulta sin acciones', async () => {
    abrir('/app/activos/M-1', { rol: 'contador' })
    const seccion = await screen.findByRole('region', { name: 'Mantenimiento' })
    expect(await within(seccion).findByRole('button', { name: /^Descargar el soporte de/ })).toBeTruthy()
    for (const nombre of [/^Registrar/, /^Programar/, /^Cambiar/, /^Quitar/, /^Anular/]) expect(within(seccion).queryByRole('button', { name: nombre })).toBeNull()
  })
})
