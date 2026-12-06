import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'

import { Boton } from '@/components/kit'
import { CountShell } from './CountShell'

// Spec 001b, T6: CountShell (R8, A6).

afterEach(cleanup)

function renderShell() {
  render(
    <MemoryRouter>
      <CountShell
        titulo="Conteo nov 2026"
        subtitulo="Administración"
        volver="/contar"
        estadoRed="en_linea"
        secundaria={<Boton variante="secundario">Escribir código</Boton>}
        principal={<Boton>Confirmar</Boton>}
      >
        <p>Contenido</p>
      </CountShell>
    </MemoryRouter>,
  )
}

describe('CountShell', () => {
  it('muestra sesión, sala, estado de red y retroceso de 44 px', () => {
    renderShell()
    const encabezado = screen.getByRole('banner')
    expect(encabezado.textContent).toContain('Conteo nov 2026')
    expect(encabezado.textContent).toContain('Administración')
    expect(screen.getByRole('status').textContent).toBe('En línea')
    const volver = screen.getByRole('link', { name: 'Volver' })
    expect(volver.getAttribute('href')).toBe('/contar')
    // Spec 016, T4: selector visual de size-11 (44 px) a size-control (48 px en conteo, D6).
    expect(volver.classList.contains('size-control')).toBe(true)
  })

  // Spec 016, T10 (Deuda T6 e): la prop libre `acciones` se retiró; la barra es siempre la
  // BarraAccion del kit con `principal` y `secundaria`. Mismas aserciones; el selector de
  // altura pasa de min-h-12 (48 px) a h-control (48 px en conteo) y h-accion (56 px).
  it('pone las acciones en una barra fija abajo, a ancho completo y de 48 px o más', () => {
    renderShell()
    const barra = screen.getByRole('contentinfo')
    for (const clase of ['sticky', 'bottom-0', '[&_[data-slot=button]]:w-full']) {
      expect(barra.classList.contains(clase), clase).toBe(true)
    }
    expect(screen.getByRole('button', { name: 'Escribir código' }).parentElement?.className).toContain('[&_[data-slot=button]]:h-control')
    expect(screen.getByRole('button', { name: 'Confirmar' }).parentElement?.className).toContain('[&_[data-slot=button]]:h-accion')
    expect(barra.querySelectorAll('[data-slot=button]')).toHaveLength(2)
  })

  it('ya no acepta una barra libre (`acciones`): solo principal y secundaria', () => {
    const malo = (
      // @ts-expect-error: `acciones` se retiró en la spec 016, T10 (Deuda T6 e).
      <CountShell titulo="x" estadoRed="en_linea" acciones={<Boton>x</Boton>}>
        <p />
      </CountShell>
    )
    expect(malo).toBeTruthy()
  })

  it('en teléfono usa una columna de 480 px', () => {
    renderShell()
    expect(screen.getByRole('main').classList.contains('max-w-[480px]')).toBe(true)
  })

  it('en computador se ensancha (768 px desde md y 1152 px desde xl), sin quedar en 480 px', () => {
    renderShell()
    const principal = screen.getByRole('main').classList
    expect(principal.contains('md:max-w-3xl')).toBe(true)
    expect(principal.contains('xl:max-w-6xl')).toBe(true)
  })
})

describe('CountShell: atajo al inicio del conteo', () => {
  function con(volver: string) {
    render(
      <MemoryRouter>
        <CountShell titulo="Unidad odontológica" volver={volver} estadoRed="en_linea">
          <p>Contenido</p>
        </CountShell>
      </MemoryRouter>,
    )
  }

  it('si «Volver» lleva a otra pantalla, también ofrece el inicio del conteo', () => {
    con('/contar/escanear')
    expect(screen.getByRole('link', { name: 'Volver' }).getAttribute('href')).toBe('/contar/escanear')
    expect(screen.getByRole('link', { name: 'Inicio del conteo' }).getAttribute('href')).toBe('/contar')
  })

  it('si «Volver» ya lleva al inicio, no repite el atajo', () => {
    con('/contar')
    expect(screen.queryByRole('link', { name: 'Inicio del conteo' })).toBeNull()
  })
})

// Spec 016, T1 (D6): el conteo usa siempre la densidad de móvil.
describe('CountShell: densidad (spec 016, T1)', () => {
  it('fija data-densidad="conteo" en el shell y en el documento', () => {
    renderShell()
    expect(screen.getByRole('main').closest('[data-densidad]')?.getAttribute('data-densidad')).toBe('conteo')
    expect(document.documentElement.getAttribute('data-densidad')).toBe('conteo')
    cleanup()
    expect(document.documentElement.hasAttribute('data-densidad')).toBe(false)
  })
})

// Spec 016, T4 (D1, D8): encabezado compacto en blanco sobre la página, botones del kit
// y barra de acción en blanco con área segura.
describe('CountShell: encabezado y barra con el kit (spec 016, T4)', () => {
  it('el encabezado es blanco con borde y el retroceso y el atajo son botones del kit', () => {
    render(
      <MemoryRouter>
        <CountShell titulo="Unidad odontológica" volver="/contar/escanear" estadoRed="en_linea">
          <p>Contenido</p>
        </CountShell>
      </MemoryRouter>,
    )
    const encabezado = screen.getByRole('banner')
    expect(encabezado.classList.contains('bg-card')).toBe(true)
    expect(encabezado.classList.contains('border-b')).toBe(true)
    for (const nombre of ['Volver', 'Inicio del conteo']) {
      const enlace = screen.getByRole('link', { name: nombre })
      expect(enlace.getAttribute('data-kit'), nombre).toBe('boton')
      expect(enlace.getAttribute('data-variante'), nombre).toBe('fantasma')
    }
  })

  it('la barra de acción es blanca, respeta el área segura y separa los objetivos 8 px', () => {
    renderShell()
    const barra = screen.getByRole('contentinfo')
    expect(barra.classList.contains('bg-card')).toBe(true)
    expect(barra.className).toContain('safe-area-inset-bottom')
    expect(barra.querySelector('.gap-separacion')).toBeTruthy()
  })
})

// Spec 016, T5 (R4, Deuda T4 g): la barra de acción del conteo es la BarraAccion del kit;
// las pantallas pasan la principal y la secundaria sin poner alturas a mano.
describe('CountShell: principal y secundaria (spec 016, T5)', () => {
  it('pone la secundaria encima y la principal abajo, de 56 px, en el pie de la pantalla', () => {
    render(
      <MemoryRouter>
        <CountShell
          titulo="Conteo"
          estadoRed="en_linea"
          secundaria={<button data-slot="button">Otra ubicación</button>}
          principal={<button data-slot="button">Confirmar</button>}
        >
          <p>Contenido</p>
        </CountShell>
      </MemoryRouter>,
    )
    const barra = screen.getByRole('contentinfo')
    expect(barra.getAttribute('data-kit')).toBe('barra-accion')
    expect(Array.from(barra.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Otra ubicación', 'Confirmar'])
    expect(screen.getByRole('button', { name: 'Confirmar' }).parentElement?.className).toContain('h-accion')
    expect(barra.className).toContain('safe-area-inset-bottom')
  })
})

// Spec 016, T10 (Deuda T4 e): «Saltar al contenido» también en el conteo.
describe('CountShell: saltar al contenido (spec 016, T10)', () => {
  it('el primer enlace es «Saltar al contenido» y lleva el foco al contenido', () => {
    renderShell()
    const saltar = screen.getAllByRole('link')[0]
    expect(saltar.textContent).toBe('Saltar al contenido')
    fireEvent.click(saltar)
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })
})

// Spec 016, T10 (Deuda T5 d): a 375 px el título se cortaba («Conteo novie…») entre los
// botones y el estado de red. El título ocupa su fila; el estado de red va en la segunda
// línea, junto a la sala.
describe('CountShell: encabezado de dos líneas (spec 016, T10)', () => {
  it('el título tiene la fila para él solo y el estado de red va junto a la sala', () => {
    renderShell()
    const titulo = screen.getByText('Conteo nov 2026')
    const estado = screen.getByRole('status')
    const sala = screen.getByText('Administración')
    expect(titulo.parentElement?.contains(estado)).toBe(true)
    expect(estado.parentElement).toBe(sala.parentElement)
    expect(titulo.parentElement?.className).toContain('text-left')
  })
})

// Spec 022, Cambio C2, T18 (req. 37, H7): el subtítulo puede ser un enlace corto (sin
// sala: «Sin sala», que lleva a elegirla) en vez de un texto que se corta a 375 px.
describe('CountShell: subtítulo como enlace (spec 022, T18)', () => {
  function con(subtitulo: Parameters<typeof CountShell>[0]['subtitulo']) {
    render(
      <MemoryRouter>
        <CountShell titulo="Conteo nov 2026" subtitulo={subtitulo} volver="/contar" estadoRed="en_linea">
          <p>Contenido</p>
        </CountShell>
      </MemoryRouter>,
    )
    return screen.getByRole('banner')
  }

  it('con un enlace: texto corto visible, nombre accesible propio y destino', () => {
    const cabecera = con({ texto: 'Sin sala', etiqueta: 'Sin sala, elegir sala', a: '/contar' })
    const enlace = within(cabecera).getByRole('link', { name: /Sin sala/ })
    expect(enlace.textContent).toBe('Sin sala')
    expect(enlace.getAttribute('aria-label')).toBe('Sin sala, elegir sala')
    expect(enlace.getAttribute('href')).toBe('/contar')
    // No se corta: el enlace no se encoge ni lleva puntos suspensivos.
    expect(enlace.className).toContain('shrink-0')
    expect(enlace.className).not.toContain('truncate')
    // Sigue en la segunda línea, junto al estado de red.
    expect(within(cabecera).getByRole('status').parentElement).toBe(enlace.parentElement)
  })

  it('con un texto: sigue siendo un párrafo, no un enlace', () => {
    const cabecera = con('Administración')
    expect(within(cabecera).getByText('Administración').tagName).toBe('P')
    expect(within(cabecera).getAllByRole('link').map((a) => a.getAttribute('aria-label'))).toEqual(['Volver'])
  })

  it('sin subtítulo: solo el estado de red en la segunda línea', () => {
    const cabecera = con(undefined)
    expect(within(cabecera).getByRole('status').parentElement?.children).toHaveLength(1)
  })
})
