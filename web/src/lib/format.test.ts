import { describe, expect, it } from 'vitest'

import { esNoAplica, formatCOP, formatEntero, formatUnidades, NO_APLICA } from './format'

// Spec 001b, T7: dinero es-CO sin pasar por float (docs/08 §2.3; AGENTS: nunca float).

describe('formatCOP', () => {
  it.each([
    ['0', '$ 0,00'],
    ['0.5', '$ 0,50'],
    ['389900.00', '$ 389.900,00'],
    ['1234567.8', '$ 1.234.567,80'],
    ['276850300.00', '$ 276.850.300,00'],
    ['999999999999.99', '$ 999.999.999.999,99'],
    ['-1500', '-$ 1.500,00'],
  ])('%s → %s', (entrada, salida) => {
    expect(formatCOP(entrada)).toBe(salida)
  })

  it('rechaza valores que no son decimales del servidor', () => {
    for (const malo of ['1,5', '12.345', 'abc', '', '1e6']) {
      expect(() => formatCOP(malo), malo).toThrow()
    }
  })
})

describe('formatEntero', () => {
  it('agrupa miles con punto', () => {
    expect(formatEntero(219)).toBe('219')
    expect(formatEntero(1234567)).toBe('1.234.567')
  })
})

describe('formatUnidades', () => {
  it.each([
    [0, '0 unidades'],
    [1, '1 unidad'],
    [2, '2 unidades'],
    [1250, '1.250 unidades'],
  ])('%s → %s', (n, esperado) => expect(formatUnidades(n)).toBe(esperado))
})

// Spec 022, T4 (D1, req. 6a; P-022-1 = a): «No aplica» es NULL marcado; la web reconoce el
// texto entero escrito a mano antes de la spec para no sugerirlo (sin tocar los datos).
describe('esNoAplica', () => {
  it('el texto de la interfaz es «No aplica»', () => {
    expect(NO_APLICA).toBe('No aplica')
    expect(esNoAplica(NO_APLICA)).toBe(true)
  })

  it.each(['No aplica', 'no aplica', 'NO APLICA', 'No Aplicá', ' no  aplica ', 'nó aplica', '\tNo aplica\n'])('«%s» es «No aplica»', (texto) => {
    expect(esNoAplica(texto)).toBe(true)
  })

  it.each(['No aplica a garantía', 'Aplica', 'No', 'noaplica', 'N/A', '', 'Samsung'])('«%s» no es «No aplica»', (texto) => {
    expect(esNoAplica(texto)).toBe(false)
  })
})
