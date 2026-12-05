import { BinaryBitmap, BitArray, GlobalHistogramBinarizer, HybridBinarizer, NotFoundException, RGBLuminanceSource } from '@zxing/library'
import { describe, expect, it } from 'vitest'

import { CODIGOS_BANCO, CONDICIONES, SIN_CODIGO, casosBanco, generarConCodigo, generarSinCodigo } from './banco/generador'
import { FORMATO_BANCO, imagenDe, zona } from './banco/medir'
import {
  LINEA_BASE,
  LINEA_BASE_TOTAL,
  MARGEN,
  MEDIDO_T3,
  MEDIDO_T3_TOTAL,
  MEDIDO_T4,
  MEDIDO_T4_TOTAL,
  UMBRALES,
  UMBRAL_TOTAL,
} from './banco/umbrales'
import { estirarContraste } from './lectorImagen'
import { crearDecodificadorZxing, leerConSecuencia, SECUENCIA_ZXING } from './lectorMotor'

// Spec 023, T1 (A1, A3), T3 (req. 7) y T4: pruebas rápidas del banco sintético del lector
// (en `npm test`). La corrida completa tarda varios minutos (plan §4) y va con `npm run banco`
// (vitest con --mode banco): `lectorBanco.motor1…5.test.ts` (el motor, por condiciones, en
// paralelo) y `lectorBanco.giro.test.ts` (el intento girado); el código común está en
// `banco/medir.ts`, con la descripción de lo que se mide.

describe('banco: pruebas rápidas (en npm test)', () => {
  it('el generador es determinista: misma semilla, mismo cuadro', () => {
    const codigo = CODIGOS_BANCO[0]
    const d = CONDICIONES.find((c) => c.nombre === 'combinada')!.degradacion
    const a = generarConCodigo(codigo, 640, 360, d, 7)
    const b = generarConCodigo(codigo, 640, 360, d, 7)
    const c = generarConCodigo(codigo, 640, 360, d, 8)
    expect(a.luminancia).toEqual(b.luminancia)
    expect(a.luminancia).not.toEqual(c.luminancia)
  })

  it('otro cuadro de la misma escena solo cambia el ruido de sensor (doble lectura del banco)', () => {
    const caso = casosBanco().find((c) => c.condicion === 'normal')!
    const a = caso.generar()
    expect(caso.generarCuadro(0).luminancia).toEqual(a.luminancia)
    const b = caso.generarCuadro(1)
    expect(b.luminancia).not.toEqual(a.luminancia)
    expect(caso.generarCuadro(1).luminancia).toEqual(b.luminancia)
    // Ruido de sensor σ = 2 en cada cuadro: la diferencia media entre los dos es de unos 2,3 niveles.
    let suma = 0
    for (let i = 0; i < a.luminancia.length; i++) suma += Math.abs(a.luminancia[i] - b.luminancia[i])
    expect(suma / a.luminancia.length).toBeGreaterThan(1)
    expect(suma / a.luminancia.length).toBeLessThan(4)
  })

  it('cada condición tiene su línea base, lo medido en T3 y T4 y su umbral', () => {
    for (const { nombre } of CONDICIONES) {
      expect(LINEA_BASE[nombre], nombre).toBeTypeOf('number')
      expect(MEDIDO_T3[nombre], nombre).toBeTypeOf('number')
      expect(UMBRALES[nombre], nombre).toBeCloseTo(Math.max(0, MEDIDO_T4[nombre] - MARGEN), 10)
    }
    expect(UMBRAL_TOTAL).toBeCloseTo(MEDIDO_T4_TOTAL - MARGEN, 10)
  })

  it('ninguna condición medida en T3 ni en T4 (motor) baja de la línea base de T1 (A1)', () => {
    for (const { nombre } of CONDICIONES) {
      expect(MEDIDO_T3[nombre], nombre).toBeGreaterThanOrEqual(LINEA_BASE[nombre])
      expect(MEDIDO_T4[nombre], nombre).toBeGreaterThanOrEqual(LINEA_BASE[nombre])
    }
    expect(MEDIDO_T3_TOTAL).toBeGreaterThanOrEqual(LINEA_BASE_TOTAL)
    expect(MEDIDO_T4_TOTAL).toBeGreaterThanOrEqual(LINEA_BASE_TOTAL)
    // Que el motor siga dando MEDIDO_T4 lo comprueba el banco completo (`npm run banco`).
  })

  it.each(CODIGOS_BANCO.map((c) => [c.formato, c.texto] as const))(
    'el lector de T1 y la secuencia del motor leen el %s «%s» en condición normal al primer intento',
    (formato, texto) => {
      const codigo = CODIGOS_BANCO.find((c) => c.texto === texto)!
      const cuadro = generarConCodigo(codigo, 640, 360, {}, 1)
      const decodificar = crearDecodificadorZxing()
      const lectura = decodificar(cuadro.luminancia, cuadro.ancho, cuadro.alto)
      expect(lectura?.texto).toBe(texto)
      expect(FORMATO_BANCO[lectura!.formato]).toBe(formato)
      expect(leerConSecuencia(decodificar, imagenDe(cuadro))).toEqual({ lectura, intentos: 1 })
      // Y también en la franja central del bucle.
      expect(leerConSecuencia(decodificar, zona(cuadro, 1).imagen).lectura).toEqual(lectura)
    },
  )

  it('para códigos 1D los dos binarizadores dan las mismas filas (HybridBinarizer hereda getBlackRow)', () => {
    // Hallazgo de T3: en ZXing 0.23.0 HybridBinarizer solo cambia getBlackMatrix (2D); los
    // lectores 1D piden filas con getBlackRow, que es el de GlobalHistogramBinarizer. Por eso
    // alternar binarizadores no aporta nada en 1D (ver tasks.md, T3).
    expect(Object.prototype.hasOwnProperty.call(HybridBinarizer.prototype, 'getBlackRow')).toBe(false)
    for (const degradacion of [{}, { pocaLuz: 0.15 }, { invertido: true }, { inclinacion: 10, ruido: 15 }]) {
      const cuadro = generarConCodigo(CODIGOS_BANCO[0], 640, 360, degradacion, 3)
      for (const datos of [cuadro.luminancia, estirarContraste(cuadro.luminancia)]) {
        const fuente = new RGBLuminanceSource(datos, cuadro.ancho, cuadro.alto)
        const hibrido = new HybridBinarizer(fuente)
        const global = new GlobalHistogramBinarizer(fuente)
        expect(new BinaryBitmap(hibrido).getWidth()).toBe(cuadro.ancho)
        for (let y = 0; y < cuadro.alto; y += 15) {
          // Una fila sin rango lanza NotFoundException: también debe pasar en los dos.
          const fila = (b: GlobalHistogramBinarizer) => {
            try {
              return Array.from(b.getBlackRow(y, new BitArray(cuadro.ancho)).getBitArray())
            } catch (error) {
              if (error instanceof NotFoundException) return 'sin rango'
              throw error
            }
          }
          expect(fila(hibrido)).toEqual(fila(global))
        }
      }
    }
  })

  it('la secuencia lee un código invertido (blanco sobre negro) que el lector de T1 no lee', () => {
    const codigo = CODIGOS_BANCO[0]
    const cuadro = generarConCodigo(codigo, 640, 360, { invertido: true }, 1)
    const decodificar = crearDecodificadorZxing()
    expect(decodificar(cuadro.luminancia, cuadro.ancho, cuadro.alto)).toBeNull()
    expect(leerConSecuencia(decodificar, imagenDe(cuadro)).lectura).toEqual({ texto: codigo.texto, formato: 'code_128' })
  })

  it.each(SIN_CODIGO)('ni el lector de T1 ni la secuencia leen nada en un cuadro sin código (%s) (A3)', (tipo) => {
    const cuadro = generarSinCodigo(tipo, 640, 360, 1)
    const decodificar = crearDecodificadorZxing()
    expect(decodificar(cuadro.luminancia, cuadro.ancho, cuadro.alto)).toBeNull()
    expect(leerConSecuencia(decodificar, imagenDe(cuadro))).toEqual({ lectura: null, intentos: SECUENCIA_ZXING.length })
  })
})
