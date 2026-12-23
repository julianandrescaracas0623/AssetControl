import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Rol } from '@/lib/api/cliente'
import { guardarSala } from '@/lib/conteo'
import { routes } from '@/router'
import { catalogoDemo, sesionDe } from '@/test/catalogo'
import { simularAncho } from '@/test/matchMedia'
import { enfocarOtro, vigilarDesplazamiento } from '@/test/primerError'
import { errorApi, simularSesion } from '@/test/sesion'

// Spec 006, T7: verificar de verdad (R4–R8, Q3, Q4; CU-VER-01, 03, 06; CU-SES-04).

afterEach(cleanup)

const SESION = '00000000-0000-4000-8000-0000000000e1'
const IMPRESORA = '00000000-0000-4000-8000-0000000000d1'
const ADMINISTRACION = '00000000-0000-4000-8000-0000000000a2'
const BOX2 = '00000000-0000-4000-8000-0000000000a4'
const RUTA = `/api/sesiones/${SESION}/verificaciones`

function abrir(
  path = '/contar/activo/000215',
  {
    rol = 'contador' as Rol,
    sala = ADMINISTRACION as string | null,
    conSesion = true,
    preparar = undefined as ((catalogo: ReturnType<typeof catalogoDemo>) => void) | undefined,
  } = {},
) {
  simularAncho({ movil: true })
  guardarSala(sala)
  const catalogo = catalogoDemo(rol, { sesiones: conSesion ? [sesionDe()] : [] })
  preparar?.(catalogo)
  const f = simularSesion(rol, catalogo.manejador)
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return { f, router, catalogo }
}

const envios = (f: ReturnType<typeof simularSesion>) =>
  f.mock.calls.filter(([url, init]) => url === RUTA && init?.method === 'POST').map(([, init]) => JSON.parse(String(init?.body)))

describe('verificar (T7)', () => {
  it('confirma con la sala de trabajo, estado ok y la hora del cliente; muestra el avance de la sala', async () => {
    const { f, catalogo } = abrir()
    expect(await screen.findByRole('heading', { level: 1, name: 'Impresora multifuncional' })).toBeTruthy()
    const cabecera = screen.getByRole('banner')
    expect(within(cabecera).getByText('Conteo nov 2026')).toBeTruthy()
    expect(within(cabecera).getByText('Administración')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Verificado' })).toBeTruthy()
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === '1 de 1 verificados')).toBeTruthy()
    const [cuerpo] = envios(f)
    expect(cuerpo).toMatchObject({ activo_id: IMPRESORA, ubicacion_encontrada_id: ADMINISTRACION, estado_fisico: 'ok', nota: null })
    expect(cuerpo.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(Number.isNaN(Date.parse(cuerpo.ocurrido_en))).toBe(false)
    expect(catalogo.verificaciones).toHaveLength(1)
  })

  it('dañado con nota', async () => {
    const { f } = abrir()
    const grupo = await screen.findByRole('radiogroup', { name: 'Estado físico' })
    fireEvent.click(within(grupo).getByRole('radio', { name: /Dañado/ }))
    fireEvent.change(screen.getByLabelText(/Nota/), { target: { value: 'Bandeja rota' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    expect(envios(f)[0]).toMatchObject({ estado_fisico: 'danado', nota: 'Bandeja rota' })
  })

  it('sin respuesta queda no confirmado y reintentar reusa el mismo id sin duplicar', async () => {
    const { f, catalogo } = abrir()
    catalogo.fallar(`POST ${RUTA}`, () => {
      throw new TypeError('Failed to fetch')
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'No se pudo confirmar' })).toBeTruthy()
    expect(screen.getByText(/Reintentar no la duplica/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Verificado' })).toBeTruthy()
    const [primero, segundo] = envios(f)
    expect(segundo.id).toBe(primero.id)
    expect(catalogo.verificaciones).toHaveLength(1)
  })

  it('con la sesión cerrada mientras contaba, no se guardó y no ofrece reintentar', async () => {
    const { catalogo } = abrir()
    await screen.findByRole('button', { name: 'Confirmar' })
    catalogo.cerrarSesion(SESION)
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'La sesión se cerró' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toBeTruthy()
  })

  it('un dado de baja no se verifica', async () => {
    const { catalogo } = abrir()
    await screen.findByRole('button', { name: 'Confirmar' })
    catalogo.activos[0].estado = 'dado_de_baja'
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('Dado de baja', { selector: '[data-slot=alert-title]' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
  })

  it('si ya se verificó en la sesión lo avisa y permite verificarlo de nuevo', async () => {
    const { catalogo } = abrir()
    await screen.findByRole('button', { name: 'Confirmar' })
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    cleanup()
    simularAncho({ movil: true })
    simularSesion('contador', catalogo.manejador)
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/contar/activo/000215'] })} />)
    expect(await screen.findByText('Ya se verificó en esta sesión')).toBeTruthy()
    expect(screen.getByText(/Luis Pérez a las .* en Administración/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    expect(catalogo.verificaciones).toHaveLength(2)
  })

  it('«Está en otra ubicación» cambia solo esta verificación y se marca como diferencia', async () => {
    const { f } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Está en otra ubicación' }))
    const panel = await screen.findByRole('dialog', { name: '¿Dónde lo encontraste?' })
    expect(panel.textContent).toContain('Se registra como diferencia')
    fireEvent.click(within(panel).getByRole('option', { name: 'Consultorio 1 › Box 2' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: /Usar Administración/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    expect(envios(f)[0].ubicacion_encontrada_id).toBe(BOX2)
    expect(screen.getByText('Esperada')).toBeTruthy()
  })

  it('sin sesión abierta solo consulta', async () => {
    abrir('/contar/activo/000215', { conSesion: false })
    expect(await screen.findByText('No hay una sesión abierta')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
    expect(screen.getByRole('link', { name: /Escanear otro/ })).toBeTruthy()
  })

  it('el contador no ve precio; el admin ve el de referencia', async () => {
    const { f } = abrir()
    await screen.findByRole('heading', { level: 1, name: 'Impresora multifuncional' })
    expect(document.body.textContent).not.toContain('$')
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    for (const [url] of f.mock.calls) expect(String(url)).not.toContain('precio')
    expect(document.body.textContent).not.toContain('$')
    cleanup()
    abrir('/contar/activo/000215', { rol: 'admin' })
    expect(await screen.findByText('$ 1.390.000,00')).toBeTruthy()
  })

  it('un error que no es de red se muestra sin perder lo elegido', async () => {
    const { catalogo } = abrir()
    catalogo.fallar(`POST ${RUTA}`, () => errorApi(400, 'ubicacion_invalida', 'Elige una sala o un box activos.'))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar' }))
    expect(await screen.findByText('Elige una sala o un box activos.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeTruthy()
  })

  it('después de guardar vuelve sola a la cámara', async () => {
    const { router } = abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1600))
    })
    expect(router.state.location.pathname).toBe('/contar/escanear')
  })
})

// Spec 022, Cambio C1, T12 (req. 30, H3): sin sala, «Confirmar» no se deshabilita; al
// tocarlo no envía y lleva al selector «¿Dónde estás contando?» con su error. Reemplaza a
// la prueba «sin sala elegida la pide antes de confirmar», que esperaba el botón deshabilitado.
describe('Confirmar sin sala lleva al selector (022-T12)', () => {
  let vigilar: ReturnType<typeof vigilarDesplazamiento>
  beforeEach(() => {
    vigilar = vigilarDesplazamiento()
  })
  afterEach(() => vigilar.restaurar())

  const ERROR = 'Elige dónde estás contando para confirmar'
  const selector = () => screen.getByRole('combobox', { name: '¿Dónde estás contando?' })
  const confirmar = () => {
    const boton = screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement
    enfocarOtro(boton)
    fireEvent.click(boton)
    return boton
  }

  for (const reducido of [false, true]) {
    it(`${reducido ? 'movimiento reducido' : 'desplazamiento suave'}: no envía, marca el selector y lo enfoca`, async () => {
      const { f } = abrir('/contar/activo/000215', { sala: null })
      simularAncho({ movil: true, movimientoReducido: reducido })
      await waitFor(() => expect((selector() as HTMLButtonElement).disabled).toBe(false))
      const boton = screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement
      expect(boton.disabled).toBe(false)
      expect(boton.getAttribute('aria-disabled')).not.toBe('true')
      expect(selector().getAttribute('aria-invalid')).toBeNull()

      confirmar()
      expect(await screen.findByText(ERROR)).toBeTruthy()
      const disparador = selector()
      expect(disparador.getAttribute('aria-invalid')).toBe('true')
      const describe = disparador.getAttribute('aria-describedby')!.split(' ')
      expect(describe).toContain('sala-verificar-error')
      expect(document.getElementById('sala-verificar-error')?.textContent).toBe(ERROR)
      await vigilar.enfocado(disparador, { reducido })
      expect(envios(f)).toHaveLength(0)
    })
  }

  it('elegir la sala quita el error, no envía ni mueve el foco, y «Confirmar» envía con ella', async () => {
    const { f } = abrir('/contar/activo/000215', { sala: null })
    await waitFor(() => expect((selector() as HTMLButtonElement).disabled).toBe(false))
    confirmar()
    const disparador = selector()
    await vigilar.enfocado(disparador)
    const antes = vigilar.desplazados.length

    fireEvent.click(selector())
    fireEvent.click(await screen.findByRole('option', { name: 'Administración' }))
    await waitFor(() => expect(screen.queryByText(ERROR)).toBeNull())
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull()
    expect(envios(f)).toHaveLength(0)
    // La lista de cmdk desplaza sus propias opciones; la pantalla no vuelve a llevar al selector.
    expect(vigilar.desplazados.slice(antes).some((d) => d.el === disparador)).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    expect(envios(f)).toHaveLength(1)
    expect(envios(f)[0].ubicacion_encontrada_id).toBe(ADMINISTRACION)
  })

  it('sin error, el selector solo lleva su ayuda', async () => {
    abrir('/contar/activo/000215', { sala: null })
    await waitFor(() => expect((selector() as HTMLButtonElement).disabled).toBe(false))
    expect(selector().getAttribute('aria-describedby')).toBe('sala-verificar-ayuda')
    expect(document.getElementById('sala-verificar-ayuda')?.textContent).toMatch(/Elígela una vez/)
  })

  it('con sala elegida no hay error ni selector, y «Confirmar» envía como siempre', async () => {
    const { f } = abrir()
    await screen.findByRole('button', { name: 'Confirmar' })
    expect(screen.queryByRole('combobox', { name: '¿Dónde estás contando?' })).toBeNull()
    expect(screen.queryByText(ERROR)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    expect(envios(f)).toHaveLength(1)
    expect(vigilar.desplazados).toHaveLength(0)
  })

  it('con sala elegida, mientras envía «Confirmar» queda deshabilitado con «Confirmando…» y un doble toque hace un solo POST', async () => {
    const { catalogo } = abrir()
    await screen.findByRole('button', { name: 'Confirmar' })
    let soltar!: () => void
    const espera = new Promise<void>((r) => {
      soltar = r
    })
    const f = simularSesion('contador', (url, init) =>
      url === RUTA && init?.method === 'POST' ? espera.then(() => catalogo.manejador(url, init)!) : catalogo.manejador(url, init),
    )
    const boton = screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement
    fireEvent.click(boton)
    fireEvent.click(boton)
    const ocupado = await screen.findByRole('button', { name: 'Confirmando…' })
    expect((ocupado as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(ocupado)
    expect(envios(f)).toHaveLength(1)
    await act(async () => {
      soltar()
    })
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    expect(envios(f)).toHaveLength(1)
    expect(catalogo.verificaciones).toHaveLength(1)
  })

  it('un dado de baja sin sala no cambia: sin «Confirmar», sin selector y sin error', async () => {
    abrir('/contar/activo/000215', {
      sala: null,
      preparar: (catalogo) => {
        catalogo.activos[0].estado = 'dado_de_baja'
      },
    })
    expect(await screen.findByText('Dado de baja', { selector: '[data-slot=alert-title]' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: '¿Dónde estás contando?' })).toBeNull()
    expect(screen.queryByText(ERROR)).toBeNull()
  })
})

// Spec 022, Cambio C2, T17 (req. 35, H5): lo que se decide en cada activo (dónde está y
// cómo está) va arriba; el bloque de foto pasa después de «Estado físico» y su nota.
describe('la foto va después de «Estado físico» (022-T17, H5)', () => {
  const sigue = (antes: Element, despues: Element) => Boolean(antes.compareDocumentPosition(despues) & Node.DOCUMENT_POSITION_FOLLOWING)

  for (const sala of [ADMINISTRACION, null]) {
    it(`${sala ? 'con sala' : 'sin sala'}: «Estado físico» y la nota quedan antes de la foto, en el DOM y con Tab`, async () => {
      abrir('/contar/activo/000215', { sala })
      const estado = await screen.findByRole('radiogroup', { name: 'Estado físico' })
      const nota = screen.getByLabelText(/Nota/)
      const foto = screen.getByRole('region', { name: 'Foto del activo' })
      const lugar = sala ? screen.getByText('Encontrada en') : screen.getByRole('combobox', { name: '¿Dónde estás contando?' })
      expect(sigue(lugar, estado)).toBe(true)
      expect(sigue(estado, nota)).toBe(true)
      expect(sigue(nota, foto)).toBe(true)
      // Tab: el botón de la foto llega después de la nota y antes del historial.
      const agregar = within(foto).getByRole('button', { name: 'Agregar foto' })
      expect(sigue(nota, agregar)).toBe(true)
      expect(sigue(agregar, screen.getByRole('link', { name: /Ver historial del activo/ }))).toBe(true)
      expect(screen.getAllByRole('region', { name: 'Foto del activo' })).toHaveLength(1)
    })
  }

  it('un dado de baja no cambia: la foto sigue debajo de la tarjeta, antes del aviso, y sin editar', async () => {
    abrir('/contar/activo/000215', {
      preparar: (catalogo) => {
        catalogo.activos[0].estado = 'dado_de_baja'
      },
    })
    const aviso = await screen.findByText('Dado de baja', { selector: '[data-slot=alert-title]' })
    const foto = screen.getByRole('region', { name: 'Foto del activo' })
    expect(sigue(screen.getByRole('heading', { level: 1, name: 'Impresora multifuncional' }), foto)).toBe(true)
    expect(sigue(foto, aviso)).toBe(true)
    expect(within(foto).queryByRole('button')).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Estado físico' })).toBeNull()
  })
})

// Spec 022, Cambio C2, T17 (req. 36, H6): `useVerificar` invalida el detalle de la sesión
// al guardar y «Verificado» lo vuelve a pedir. Si el detalle ya estaba en caché (el Inicio
// lo pide), no se pinta ese avance viejo mientras llega el nuevo: las cifras las calcula
// el servidor y la web no las adelanta. Si la relectura falla, no hay fila.
describe('«Verificado» no muestra el avance anterior (022-T17, H6)', () => {
  const DETALLE = `/api/sesiones/${SESION}`
  const avance = (texto: string) => screen.queryByText((_, el) => el?.tagName === 'P' && el.textContent === texto)

  /** Pasa por el Inicio, que deja el detalle («0 de 1») en caché, y abre Verificar. */
  async function conDetalleEnCache() {
    const abierto = abrir('/contar')
    await waitFor(() => expect(screen.getByRole('progressbar', { name: 'Avance del conteo' })).toBeTruthy())
    expect(document.body.textContent).toContain('0 de 2 verificados')
    await act(async () => {
      await abierto.router.navigate('/contar/activo/000215')
    })
    await screen.findByRole('button', { name: 'Confirmar' })
    return abierto
  }

  it('con el detalle en caché y la relectura lenta, no pinta «0 de 1» y al llegar pinta «1 de 1»', async () => {
    const { catalogo } = await conDetalleEnCache()
    let soltar!: () => void
    const espera = new Promise<void>((r) => {
      soltar = r
    })
    const f = simularSesion('contador', (url, init) =>
      url === DETALLE && (init?.method ?? 'GET') === 'GET' ? espera.then(() => catalogo.manejador(url, init)!) : catalogo.manejador(url, init),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Verificado' })).toBeTruthy()
    await waitFor(() => expect(f.mock.calls.some(([url]) => url === DETALLE)).toBe(true))
    expect(avance('0 de 1 verificados')).toBeNull()
    expect(avance('1 de 1 verificados')).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
    // El hueco de la fila se reserva: al llegar la cifra, lo de abajo no salta.
    expect(document.querySelector('[data-avance="releyendo"]')).toBeTruthy()

    await act(async () => {
      soltar()
    })
    await waitFor(() => expect(avance('1 de 1 verificados')).toBeTruthy())
    expect(avance('0 de 1 verificados')).toBeNull()
    expect(screen.getByRole('progressbar', { name: 'Avance en Administración' }).getAttribute('aria-valuenow')).toBe('100')
    expect(document.querySelector('[data-avance="releyendo"]')).toBeNull()
  })

  it('con el detalle en caché y la relectura en error, no hay fila de avance', async () => {
    const { f, catalogo } = await conDetalleEnCache()
    const antes = f.mock.calls.filter(([url]) => url === DETALLE).length
    catalogo.fallar(`GET ${DETALLE}`, () => errorApi(500, 'error_interno', 'No se pudo leer la sesión.'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Verificado' })).toBeTruthy()
    await waitFor(() => expect(f.mock.calls.filter(([url]) => url === DETALLE).length).toBe(antes + 1))
    await waitFor(() => expect(document.querySelector('[data-avance="releyendo"]')).toBeNull())
    expect(document.body.textContent).not.toContain('verificados')
    expect(screen.queryByRole('progressbar')).toBeNull()
    // La verificación sí quedó guardada: el resto de la pantalla no cambia.
    expect(screen.getByText('Encontrada en')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Escanear siguiente/ })).toBeTruthy()
  })

  it('sin detalle en caché, pinta el avance una sola vez con el dato del servidor', async () => {
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar' }))
    await screen.findByRole('heading', { level: 1, name: 'Verificado' })
    await waitFor(() => expect(avance('1 de 1 verificados')).toBeTruthy())
    expect(screen.getAllByRole('progressbar')).toHaveLength(1)
  })
})

// Spec 022, Cambio C1, T14 (req. 32, 33; H1): cuando el código no existe, la pantalla pide
// los códigos parecidos antes de ofrecer crear. Con parecidos pregunta «¿Es alguno de
// estos?» y «Crear» pasa a secundaria; sin parecidos o con la consulta en error, la de hoy.
describe('código que no existe: «¿Es alguno de estos?» (022-T14)', () => {
  const PARECIDOS = '/api/activos/codigos-parecidos'
  const titulo = () => screen.findByRole('heading', { level: 1, name: '¿Es alguno de estos?' })
  const crear = () => screen.getByRole('link', { name: 'Crear activo con este código' })
  const fila = (codigo: string) => within(screen.getByRole('list', { name: 'Códigos parecidos' })).getByRole('link', { name: new RegExp(`^${codigo}\\b`) })

  it('con «000123» guardado, «123» pregunta «¿Es alguno de estos?» y la fila abre ese activo', async () => {
    const { f, router } = abrir('/contar/activo/123')
    expect(await titulo()).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'No encontramos ese código' })).toBeNull()
    // Spec 025, T2 (req. 3).
    expect(document.body.textContent).toContain('El sticker 123 no está registrado en esta empresa. Si es uno de estos, tócalo para')
    const enlace = fila('000123')
    expect(enlace.textContent).toContain('000123')
    expect(enlace.textContent).toContain('Silla ergonómica')
    expect(enlace.textContent).toContain('Consultorio 1 › Box 2')
    expect(enlace.textContent).not.toContain('Dado de baja')
    expect(enlace.getAttribute('href')).toBe('/contar/activo/000123')
    expect(f.mock.calls.filter(([url]) => String(url).startsWith(PARECIDOS)).map(([url]) => url)).toEqual([`${PARECIDOS}?codigo=123`])

    fireEvent.click(enlace)
    expect(router.state.location.pathname).toBe('/contar/activo/000123')
    expect(await screen.findByRole('heading', { level: 1, name: 'Silla ergonómica' })).toBeTruthy()
  })

  it('«Crear activo con este código» sigue disponible, no es la principal y va después de las filas', async () => {
    abrir('/contar/activo/123')
    await titulo()
    const enlace = crear()
    expect(enlace.getAttribute('href')).toBe('/contar/nuevo?codigo=123')
    expect(enlace.getAttribute('data-variante')).toBe('secundario')
    expect(document.querySelector('[data-variante=principal]')).toBeNull()
    expect(fila('000123').compareDocumentPosition(enlace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Escribir otro' }).getAttribute('href')).toBe('/contar/escribir')
    // El código escrito no cambia: sigue a la vista tal como se escribió (req. 33).
    expect(screen.getByText('123', { selector: '.font-mono' })).toBeTruthy()
  })

  it('crear desde la acción secundaria abre el alta con el código escrito, no con el parecido', async () => {
    const { router } = abrir('/contar/activo/123')
    await titulo()
    fireEvent.click(crear())
    await waitFor(() => expect(router.state.location.pathname).toBe('/contar/nuevo'))
    expect(router.state.location.search).toBe('?codigo=123')
    expect(await screen.findByRole('button', { name: 'Guardar activo' })).toBeTruthy()
  })

  it('mientras llegan los parecidos sigue «Buscando el código» y no aparece «Crear»', async () => {
    let soltar!: () => void
    const espera = new Promise<void>((r) => {
      soltar = r
    })
    const { catalogo } = abrir('/contar/activo/123')
    simularSesion('contador', (url, init) =>
      url.startsWith(PARECIDOS) ? espera.then(() => catalogo.manejador(url, init)!) : catalogo.manejador(url, init),
    )
    await waitFor(() => expect(screen.getByRole('status', { name: 'Buscando el código' })).toBeTruthy())
    // Deja pasar la respuesta de por-codigo (404): la pantalla sigue esperando los parecidos.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(screen.getByRole('status', { name: 'Buscando el código' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Crear activo con este código' })).toBeNull()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    await act(async () => {
      soltar()
    })
    expect(await titulo()).toBeTruthy()
    expect(crear()).toBeTruthy()
  })

  it('sin parecidos, la pantalla de hoy: «No encontramos ese código» con «Crear» principal', async () => {
    abrir('/contar/activo/ZZ-999')
    expect(await screen.findByRole('heading', { level: 1, name: 'No encontramos ese código' })).toBeTruthy()
    expect(screen.queryByText('¿Es alguno de estos?')).toBeNull()
    // Spec 025, T2 (req. 3).
    expect(document.body.textContent).toContain('El sticker ZZ-999 no está registrado en esta empresa. Si es un activo nuevo, regístralo.')
    expect(screen.queryByRole('list', { name: 'Códigos parecidos' })).toBeNull()
    expect(crear().getAttribute('href')).toBe('/contar/nuevo?codigo=ZZ-999')
    expect(crear().getAttribute('data-variante')).toBe('principal')
    expect(screen.getByRole('link', { name: 'Escribir otro' }).getAttribute('data-variante')).toBe('secundario')
  })

  it('si la consulta de parecidos falla, la pantalla de hoy sin error aparte y sin reintentos', async () => {
    const { f } = abrir('/contar/activo/123', {
      preparar: (c) => c.fallar(`GET ${PARECIDOS}?codigo=123`, () => errorApi(500, 'error_interno', 'Falló el servidor.')),
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'No encontramos ese código' })).toBeTruthy()
    expect(crear().getAttribute('data-variante')).toBe('principal')
    expect(screen.queryByText('¿Es alguno de estos?')).toBeNull()
    expect(screen.queryByText('Falló el servidor.')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(f.mock.calls.filter(([url]) => String(url).startsWith(PARECIDOS))).toHaveLength(1)
  })

  it('un fallo de red en la consulta de parecidos tampoco bloquea crear', async () => {
    abrir('/contar/activo/123', {
      preparar: (c) =>
        c.fallar(`GET ${PARECIDOS}?codigo=123`, () => {
          throw new TypeError('Failed to fetch')
        }),
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'No encontramos ese código' })).toBeTruthy()
    expect(crear().getAttribute('data-variante')).toBe('principal')
  })

  it('un parecido dado de baja se ve marcado y se puede abrir', async () => {
    abrir('/contar/activo/123', {
      preparar: (c) => {
        c.activos[1].estado = 'dado_de_baja'
      },
    })
    await titulo()
    const enlace = fila('000123')
    expect(within(enlace).getByText('Dado de baja')).toBeTruthy()
    expect(enlace.getAttribute('href')).toBe('/contar/activo/000123')
    expect(crear()).toBeTruthy()
  })

  it('un código existente no pide parecidos', async () => {
    const { f } = abrir('/contar/activo/000215')
    await screen.findByRole('heading', { level: 1, name: 'Impresora multifuncional' })
    expect(f.mock.calls.filter(([url]) => String(url).startsWith(PARECIDOS))).toHaveLength(0)
  })

  for (const rol of ['contador', 'admin'] as const) {
    it(`${rol}: ni las filas ni la respuesta llevan precio ni serial`, async () => {
      const { f, catalogo } = abrir('/contar/activo/123', {
        rol,
        preparar: (c) => {
          c.activos[1].serial = 'SER-77123'
        },
      })
      await titulo()
      expect(document.body.textContent).not.toContain('$')
      expect(document.body.textContent).not.toContain('389')
      expect(document.body.textContent).not.toContain('SER-77123')
      expect(f.mock.calls.filter(([url]) => String(url).startsWith(PARECIDOS))).toHaveLength(1)
      const respuesta = (await catalogo.manejador(`${PARECIDOS}?codigo=123`, { method: 'GET' })) as Response
      const cuerpo = JSON.stringify(await respuesta.json())
      expect(cuerpo).toContain('000123')
      expect(cuerpo).not.toContain('precio')
      expect(cuerpo).not.toContain('serial')
    })
  }
})

// El doble de la ruta sigue las reglas del req. 31 (ceros a la izquierda, «termina en»,
// orden y tope de 5), para que las pruebas de pantalla no dependan de un doble a medida.
describe('doble de GET /activos/codigos-parecidos (022-T14)', () => {
  const pedir = async (codigo: string, codigos: string[]) => {
    const catalogo = catalogoDemo('contador')
    const base = catalogo.activos[0]
    catalogo.activos.length = 0
    codigos.forEach((c, i) => catalogo.activos.push({ ...base, id: `00000000-0000-4000-8000-00000000f${String(i).padStart(3, '0')}`, codigo: c, serial: '123', nombre: 'Silla 123' }))
    const respuesta = (await catalogo.manejador(`/api/activos/codigos-parecidos?codigo=${encodeURIComponent(codigo)}`, { method: 'GET' })) as Response
    return { status: respuesta.status, cuerpo: (await respuesta.json()) as { parecidos?: { codigo: string }[]; code?: string } }
  }
  const codigos = async (codigo: string, guardados: string[]) => (await pedir(codigo, guardados)).cuerpo.parecidos!.map((p) => p.codigo)

  it('ceros a la izquierda primero, después «termina en»; el más corto primero', async () => {
    expect(await codigos('123', ['000123', '0123', 'A-0123', '1234', 'X123Y', 'ZZZ'])).toEqual(['0123', '000123', 'A-0123'])
    expect(await codigos('000123', ['123'])).toEqual(['123'])
    expect(await codigos('314', ['B314', '0000000314'])).toEqual(['0000000314', 'B314'])
  })

  it('solo ceros no aplica la regla de ceros; tope de 5; ni serial ni nombre', async () => {
    expect(await codigos('000', ['0', '00', 'A000'])).toEqual(['A000'])
    expect(await codigos('8', ['08', '008', 'A8', 'B8', 'C8', 'D8', 'E8'])).toEqual(['08', '008', 'A8', 'B8', 'C8'])
    expect(await codigos('123', ['ZZZ'])).toEqual([])
  })

  // Cambio C2 (req. 34): la regla de ceros solo vale si el texto son solo dígitos.
  it('regla de ceros solo con texto numérico: «0A1» no encuentra «A1»; «A1» encuentra «0A1» por «termina en»', async () => {
    expect(await codigos('0A1', ['0A1', 'A1'])).toEqual(['0A1'])
    expect(await codigos('A1', ['0A1', 'A1'])).toEqual(['A1', '0A1'])
    expect(await codigos('123', ['0A1', 'A1', '000123'])).toEqual(['000123'])
    expect(await codigos('000123', ['123', '0A1'])).toEqual(['123'])
  })

  it('un texto que no es un código responde 400 codigo_invalido', async () => {
    const { status, cuerpo } = await pedir('con espacio', ['000123'])
    expect(status).toBe(400)
    expect(JSON.stringify(cuerpo)).toContain('codigo_invalido')
  })
})
