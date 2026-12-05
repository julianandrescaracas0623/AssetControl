import { describe, expect, it } from 'vitest'

import {
  type Imagen,
  UMBRAL_SATURADO,
  aGrises,
  estirarContraste,
  girar90,
  invertir,
  medirLuz,
  recortarRegion,
} from './lectorImagen'

// Spec 023, T3 (req. 7): preprocesado puro sobre arreglos, sin DOM ni canvas.

const arr = (...v: number[]) => Uint8ClampedArray.from(v)

describe('aGrises', () => {
  it('convierte RGBA a luminancia con los pesos de ZXing (306, 601, 117) e ignora el alfa', () => {
    const rgba = arr(
      0, 0, 0, 255, //
      255, 255, 255, 0,
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 255, 255,
      100, 150, 200, 128,
    )
    // (306·r + 601·g + 117·b + 512) >> 10
    expect(Array.from(aGrises(rgba))).toEqual([0, 255, 76, 150, 29, 141])
  })

  it('un arreglo vacío da un arreglo vacío', () => {
    expect(aGrises(new Uint8ClampedArray(0))).toEqual(new Uint8ClampedArray(0))
  })

  it('rechaza un largo que no es múltiplo de 4', () => {
    expect(() => aGrises(arr(1, 2, 3))).toThrow(RangeError)
  })
})

describe('recortarRegion', () => {
  // 4×3:
  //  0  1  2  3
  //  4  5  6  7
  //  8  9 10 11
  const img = arr(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)

  it('recorta la región pedida', () => {
    expect(recortarRegion(img, 4, 3, { x: 1, y: 1, ancho: 2, alto: 2 })).toEqual({
      ancho: 2,
      alto: 2,
      datos: arr(5, 6, 9, 10),
    })
  })

  it('la región completa da una copia igual', () => {
    const r = recortarRegion(img, 4, 3, { x: 0, y: 0, ancho: 4, alto: 3 })
    expect(r).toEqual({ ancho: 4, alto: 3, datos: img })
    expect(r.datos).not.toBe(img)
  })

  it('una región que se sale de los límites se acota a la imagen', () => {
    expect(recortarRegion(img, 4, 3, { x: -2, y: 2, ancho: 4, alto: 5 })).toEqual({
      ancho: 2,
      alto: 1,
      datos: arr(8, 9),
    })
    expect(recortarRegion(img, 4, 3, { x: 3, y: -1, ancho: 9, alto: 9 })).toEqual({
      ancho: 1,
      alto: 3,
      datos: arr(3, 7, 11),
    })
  })

  it('redondea coordenadas fraccionarias', () => {
    // x: round(0,6) = 1 … round(2,6) = 3; y: round(0,4) = 0 … round(0,8) = 1.
    expect(recortarRegion(img, 4, 3, { x: 0.6, y: 0.4, ancho: 2, alto: 0.4 })).toEqual({
      ancho: 2,
      alto: 1,
      datos: arr(1, 2),
    })
  })

  it('una región del todo fuera de la imagen o sin tamaño da una imagen vacía', () => {
    const vacia = { ancho: 0, alto: 0, datos: new Uint8ClampedArray(0) }
    expect(recortarRegion(img, 4, 3, { x: 5, y: 0, ancho: 2, alto: 2 })).toEqual(vacia)
    expect(recortarRegion(img, 4, 3, { x: 0, y: -4, ancho: 2, alto: 2 })).toEqual(vacia)
    expect(recortarRegion(img, 4, 3, { x: 1, y: 1, ancho: 0, alto: 2 })).toEqual(vacia)
    expect(recortarRegion(img, 4, 3, { x: 1, y: 1, ancho: -3, alto: 2 })).toEqual(vacia)
  })

  it('rechaza datos que no miden ancho × alto', () => {
    expect(() => recortarRegion(img, 5, 3, { x: 0, y: 0, ancho: 1, alto: 1 })).toThrow(RangeError)
  })
})

describe('girar90', () => {
  it('gira una imagen no cuadrada 90° en sentido horario e intercambia ancho y alto', () => {
    // 3×2:      girada 2×3:
    //  1 2 3     4 1
    //  4 5 6     5 2
    //            6 3
    expect(girar90(arr(1, 2, 3, 4, 5, 6), 3, 2)).toEqual({ ancho: 2, alto: 3, datos: arr(4, 1, 5, 2, 6, 3) })
  })

  it('una fila se vuelve columna', () => {
    expect(girar90(arr(1, 2, 3, 4), 4, 1)).toEqual({ ancho: 1, alto: 4, datos: arr(1, 2, 3, 4) })
    expect(girar90(arr(1, 2, 3, 4), 1, 4)).toEqual({ ancho: 4, alto: 1, datos: arr(4, 3, 2, 1) })
  })

  it('cuatro giros devuelven la imagen original', () => {
    let r: Imagen = { ancho: 3, alto: 2, datos: arr(1, 2, 3, 4, 5, 6) }
    for (let i = 0; i < 4; i++) r = girar90(r.datos, r.ancho, r.alto)
    expect(r).toEqual({ ancho: 3, alto: 2, datos: arr(1, 2, 3, 4, 5, 6) })
  })

  it('una imagen vacía sigue vacía', () => {
    expect(girar90(new Uint8ClampedArray(0), 0, 0)).toEqual({ ancho: 0, alto: 0, datos: new Uint8ClampedArray(0) })
  })

  it('rechaza datos que no miden ancho × alto', () => {
    expect(() => girar90(arr(1, 2, 3), 2, 2)).toThrow(RangeError)
  })
})

describe('estirarContraste', () => {
  it('sin recorte lleva el mínimo a 0 y el máximo a 255, con redondeo', () => {
    // lo = 100, hi = 150; (v − 100) · 255 / 50
    expect(Array.from(estirarContraste(arr(100, 110, 125, 150), { bajo: 0, alto: 1 }))).toEqual([0, 51, 128, 255])
  })

  it('con percentiles ignora una mancha saturada y un punto negro aislados', () => {
    // 20 píxeles: uno a 0, uno a 255 y el resto entre 100 y 117. Percentiles 0,06 y 0,94:
    // índices del arreglo ordenado floor(0,06·19) = 1 y ceil(0,94·19) = 18 → lo = 100, hi = 117.
    const datos = arr(0, 255, ...Array.from({ length: 18 }, (_, i) => 100 + i))
    const r = estirarContraste(datos, { bajo: 0.06, alto: 0.94 })
    expect(r[0]).toBe(0) // por debajo de lo se recorta a 0
    expect(r[1]).toBe(255) // por encima de hi se recorta a 255
    expect(r[2]).toBe(0) // 100 = lo
    expect(r[19]).toBe(255) // 117 = hi
    expect(r[10]).toBe(Math.round(((108 - 100) * 255) / 17)) // 120
  })

  it('los percentiles por defecto son 1 % y 99 %', () => {
    // 100 píxeles 0..99: índices floor(0,01·99) = 0 y ceil(0,99·99) = 99 → lo = 0, hi = 99.
    const datos = Uint8ClampedArray.from({ length: 100 }, (_, i) => i)
    const r = estirarContraste(datos)
    expect(r[0]).toBe(0)
    expect(r[99]).toBe(255)
    expect(r[33]).toBe(85)
  })

  it('una imagen plana (sin rango) se devuelve igual, en un arreglo nuevo', () => {
    const datos = arr(80, 80, 80, 80)
    const r = estirarContraste(datos)
    expect(r).toEqual(datos)
    expect(r).not.toBe(datos)
  })

  it('un arreglo vacío da un arreglo vacío', () => {
    expect(estirarContraste(new Uint8ClampedArray(0))).toEqual(new Uint8ClampedArray(0))
  })

  it('no modifica la entrada', () => {
    const datos = arr(100, 150)
    estirarContraste(datos, { bajo: 0, alto: 1 })
    expect(datos).toEqual(arr(100, 150))
  })

  it('rechaza percentiles fuera de [0, 1] o invertidos', () => {
    expect(() => estirarContraste(arr(1, 2), { bajo: -0.1, alto: 1 })).toThrow(RangeError)
    expect(() => estirarContraste(arr(1, 2), { bajo: 0, alto: 1.1 })).toThrow(RangeError)
    expect(() => estirarContraste(arr(1, 2), { bajo: 0.6, alto: 0.4 })).toThrow(RangeError)
  })
})

describe('invertir', () => {
  it('devuelve 255 − v en un arreglo nuevo', () => {
    const datos = arr(0, 1, 128, 255)
    const r = invertir(datos)
    expect(r).toEqual(arr(255, 254, 127, 0))
    expect(datos).toEqual(arr(0, 1, 128, 255))
  })

  it('un arreglo vacío da un arreglo vacío', () => {
    expect(invertir(new Uint8ClampedArray(0))).toEqual(new Uint8ClampedArray(0))
  })
})

describe('medirLuz', () => {
  it('da la luminancia media y la fracción de píxeles saturados (≥ 250)', () => {
    expect(UMBRAL_SATURADO).toBe(250)
    expect(medirLuz(arr(0, 100, 249, 250, 255))).toEqual({ media: 170.8, saturados: 0.4 })
  })

  it('una imagen negra: media 0, sin saturados', () => {
    expect(medirLuz(arr(0, 0, 0, 0))).toEqual({ media: 0, saturados: 0 })
  })

  it('un arreglo vacío da media 0 y saturados 0 (sin dividir entre cero)', () => {
    expect(medirLuz(new Uint8ClampedArray(0))).toEqual({ media: 0, saturados: 0 })
  })
})
