import { describe, expect, it } from 'vitest'

import { ALTO_FRANJA, GIRAR_CADA, marcoEnCaja, puntoEnCuadro, regionDeLectura, zonaDelIntento } from './regionLectura'

// Spec 023, req. 6: la región de lectura es la franja central (ancho completo, ~40 % del
// alto) de lo que se VE en el visor; el <video> usa object-cover, así que se compensa el
// recorte del navegador para que lo que se lee sea lo que se ve (T6 dibuja el marco igual).

describe('regionDeLectura', () => {
  it('con la caja de la misma proporción que el video, toma la franja central del cuadro', () => {
    expect(ALTO_FRANJA).toBe(0.4)
    const r = regionDeLectura(1920, 1080, 960, 540)
    expect(r.x).toBe(0)
    expect(r.ancho).toBe(1920)
    expect(r.alto).toBeCloseTo(432, 10)
    expect(r.y).toBeCloseTo(324, 10)
  })

  it('con una caja vertical (teléfono), compensa el recorte lateral de object-cover', () => {
    // Caja 375×600 sobre video 1920×1080: escala = 600/1080; se ve un ancho de 675 px del video.
    const r = regionDeLectura(1920, 1080, 375, 600)
    expect(r.ancho).toBeCloseTo(675, 10)
    expect(r.x).toBeCloseTo((1920 - 675) / 2, 10)
    expect(r.alto).toBeCloseTo(1080 * 0.4, 10)
    expect(r.y).toBeCloseTo(1080 * 0.3, 10)
  })

  it('con una caja más ancha que el video, compensa el recorte de arriba y abajo', () => {
    // Video 1080×1920 (teléfono en vertical) en caja 1440×600: escala = 1440/1080; alto visible 450.
    const r = regionDeLectura(1080, 1920, 1440, 600)
    expect(r.x).toBe(0)
    expect(r.ancho).toBe(1080)
    expect(r.alto).toBeCloseTo(450 * 0.4, 10)
    expect(r.y).toBeCloseTo((1920 - 450) / 2 + 450 * 0.3, 10)
  })

  it('si la caja aún no tiene tamaño, usa el cuadro completo como caja', () => {
    expect(regionDeLectura(640, 360, 0, 0)).toEqual(regionDeLectura(640, 360, 640, 360))
  })

  it('sin video (aún sin cuadros) la región es vacía', () => {
    expect(regionDeLectura(0, 0, 375, 600)).toEqual({ x: 0, y: 0, ancho: 0, alto: 0 })
  })

  it('cada cuarto intento lee el cuadro completo girado; los demás, la franja', () => {
    expect(GIRAR_CADA).toBe(4)
    const zonas = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => zonaDelIntento(n, 1920, 1080, 375, 600))
    expect(zonas.map((z) => z.girar)).toEqual([false, false, false, true, false, false, false, true])
    expect(zonas[0].region).toEqual(regionDeLectura(1920, 1080, 375, 600))
    expect(zonas[3].region).toEqual({ x: 0, y: 0, ancho: 1920, alto: 1080 })
  })
})

// Spec 023, T5 (req. 14): tocar el visor enfoca en el mismo punto del cuadro.
describe('puntoEnCuadro', () => {
  it('con una caja vertical, compensa el recorte lateral de object-cover', () => {
    // Caja 375×600 sobre 1920×1080: se ve un ancho de 675 px, desde x = 622,5.
    const centro = puntoEnCuadro(0.5, 0.5, 1920, 1080, 375, 600)
    expect(centro.x).toBeCloseTo(0.5, 10)
    expect(centro.y).toBeCloseTo(0.5, 10)
    const izquierda = puntoEnCuadro(0, 1, 1920, 1080, 375, 600)
    expect(izquierda.x).toBeCloseTo(622.5 / 1920, 10)
    expect(izquierda.y).toBeCloseTo(1, 10)
  })

  it('con la misma proporción o sin tamaño de caja, el punto no cambia', () => {
    expect(puntoEnCuadro(0.2, 0.7, 1920, 1080, 960, 540)).toEqual({ x: 0.2, y: 0.7 })
    expect(puntoEnCuadro(0.2, 0.7, 1920, 1080, 0, 0)).toEqual({ x: 0.2, y: 0.7 })
    expect(puntoEnCuadro(0.2, 0.7, 0, 0, 400, 400)).toEqual({ x: 0.2, y: 0.7 })
  })
})

// Spec 023, T6 (A7): el marco del visor es la región de lectura llevada a la caja.
describe('marcoEnCaja', () => {
  it.each([
    [1920, 1080, 343, 380],
    [1920, 1080, 960, 540],
    [1080, 1920, 1440, 600],
    [640, 480, 560, 420],
  ])('video %i×%i en caja %i×%i: franja central de ancho completo', (vw, vh, cw, ch) => {
    const m = marcoEnCaja(vw, vh, cw, ch)
    expect(m.x).toBeCloseTo(0, 10)
    expect(m.ancho).toBeCloseTo(1, 10)
    expect(m.y).toBeCloseTo((1 - ALTO_FRANJA) / 2, 10)
    expect(m.alto).toBeCloseTo(ALTO_FRANJA, 10)
  })

  it('es la región de lectura con la escala y el recorte de object-cover', () => {
    const [vw, vh, cw, ch] = [1920, 1080, 375, 600]
    const r = regionDeLectura(vw, vh, cw, ch)
    const escala = ch / vh
    const m = marcoEnCaja(vw, vh, cw, ch)
    expect(m.x * cw).toBeCloseTo((cw - vw * escala) / 2 + r.x * escala, 8)
    expect(m.y * ch).toBeCloseTo(r.y * escala, 8)
    expect(m.ancho * cw).toBeCloseTo(r.ancho * escala, 8)
    expect(m.alto * ch).toBeCloseTo(r.alto * escala, 8)
  })

  it('sin medidas del video o de la caja, no da NaN: franja central', () => {
    const casos: [number, number, number, number][] = [[0, 0, 0, 0], [0, 0, 343, 380], [1920, 1080, 0, 0]]
    for (const args of casos) {
      const m = marcoEnCaja(...args)
      expect(m).toEqual({ x: 0, y: expect.closeTo(0.3, 10), ancho: 1, alto: expect.closeTo(0.4, 10) })
    }
  })
})
