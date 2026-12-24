import {
  BinaryBitmap,
  Code128Reader,
  Code39Reader,
  EAN13Reader,
  HybridBinarizer,
  RGBLuminanceSource,
} from '@zxing/library'
import { describe, expect, it } from 'vitest'

import { digitoEan13, modulos, type Formato } from './codigos'

// Spec 023, T1: el encoder del banco es propio (ZXing 0.23.0 no trae escritores), así que
// se valida solo: cada código limpio lo decodifica el lector de ZXing de su formato, que
// comprueba patrones, arranque, parada y verificador, y debe devolver el texto original.

const MODULO = 3
const SILENCIO = 12

/** Imagen limpia: 10 filas iguales, barras negras sobre blanco, con zona de silencio. */
function imagenLimpia(barras: Uint8Array): BinaryBitmap {
  const ancho = (barras.length + 2 * SILENCIO) * MODULO
  const alto = 10
  const luz = new Uint8ClampedArray(ancho * alto).fill(255)
  for (let y = 0; y < alto; y++) {
    barras.forEach((oscuro, i) => {
      if (!oscuro) return
      for (let k = 0; k < MODULO; k++) luz[y * ancho + (SILENCIO + i) * MODULO + k] = 0
    })
  }
  return new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luz, ancho, alto)))
}

function leer(formato: Formato, texto: string): string {
  const lector = formato === 'code128' ? new Code128Reader() : formato === 'code39' ? new Code39Reader() : new EAN13Reader()
  return lector.decode(imagenLimpia(modulos(formato, texto))).getText()
}

describe('codigos del banco', () => {
  it.each(['AC-0900', 'BDC-0001234', 'a~ Z{|}', ' !"#$%&()*+,-./:;<=>?@[\\]^_`'])('Code 128 B «%s» se lee igual', (texto) => {
    expect(leer('code128', texto)).toBe(texto)
  })

  it.each(['BDC-39-0007', '0123456789', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '-. $/+%'])('Code 39 «%s» se lee igual', (texto) => {
    expect(leer('code39', texto)).toBe(texto)
  })

  it.each(['770123456789', '400638133393', '000000000000', '999999999999', '123456789012'])(
    'EAN-13 %s con su dígito verificador se lee igual',
    (base) => {
      const completo = base + digitoEan13(base)
      expect(leer('ean13', completo)).toBe(completo)
    },
  )

  it.each([...'0123456789'])('EAN-13 con primer dígito %s (su mezcla de paridades) se lee igual', (primero) => {
    const base = `${primero}12345678901`
    const completo = base + digitoEan13(base)
    expect(leer('ean13', completo)).toBe(completo)
  })

  it('el dígito verificador EAN-13 coincide con ejemplos conocidos', () => {
    expect(digitoEan13('400638133393')).toBe('1')
    expect(digitoEan13('590123412345')).toBe('7')
  })

  it('un EAN-13 con el verificador equivocado no lo acepta ZXing', () => {
    const base = '770123456789'
    const malo = base + String((Number(digitoEan13(base)) + 1) % 10)
    expect(() => new EAN13Reader().decode(imagenLimpia(modulos('ean13', malo, { sinValidar: true })))).toThrow()
  })

  it('rechaza caracteres que el formato no codifica', () => {
    expect(() => modulos('code128', 'ñ')).toThrow()
    expect(() => modulos('code39', 'abc')).toThrow()
    expect(() => modulos('code39', '*')).toThrow()
    expect(() => modulos('ean13', '12345')).toThrow()
    expect(() => modulos('ean13', '7701234567890')).toThrow()
  })

  it('el ancho en módulos es el del formato', () => {
    // Code 128: 11 por símbolo (arranque, datos, verificador) + 13 de la parada.
    expect(modulos('code128', 'AC-0900').length).toBe(11 * (1 + 7 + 1) + 13)
    // Code 39 con ancho 3: 15 por carácter, 1 de separación, más los dos asteriscos.
    expect(modulos('code39', 'AB').length).toBe(4 * 15 + 3)
    // EAN-13: 3 + 42 + 5 + 42 + 3.
    expect(modulos('ean13', '7701234567897').length).toBe(95)
  })
})
