import {
  BarcodeFormat,
  BinaryBitmap,
  ChecksumException,
  DecodeHintType,
  FormatException,
  HybridBinarizer,
  MultiFormatReader,
  NotFoundException,
  RGBLuminanceSource,
} from '@zxing/library'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { type Formato } from './banco/codigos'
import {
  CODIGOS_BANCO,
  CONDICIONES,
  SIN_CODIGO,
  casosBanco,
  generarConCodigo,
  generarSinCodigo,
  type Cuadro,
} from './banco/generador'
import { LINEA_BASE, LINEA_BASE_TOTAL, MARGEN, UMBRALES } from './banco/umbrales'

// Spec 023, T1 (A1, A3): banco sintético con el lector ACTUAL de lector.ts — ZXing con los
// mismos formatos y pistas (TRY_HARDER), HybridBinarizer y sin invertir — sobre
// RGBLuminanceSource. Imprime la tasa por condición y por formato y falla si alguna
// condición baja de su umbral (banco/umbrales.ts) o si lee algo en un cuadro sin código.

const FORMATOS_ZXING: Record<string, Formato> = {
  [BarcodeFormat.CODE_128]: 'code128',
  [BarcodeFormat.CODE_39]: 'code39',
  [BarcodeFormat.EAN_13]: 'ean13',
}

/** El lector de hoy (lector.ts): mismas pistas que BrowserMultiFormatReader recibe. */
function lectorActual() {
  const lector = new MultiFormatReader()
  lector.setHints(
    new Map<DecodeHintType, unknown>([
      [
        DecodeHintType.POSSIBLE_FORMATS,
        [
          BarcodeFormat.CODE_128,
          BarcodeFormat.CODE_39,
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.ITF,
        ],
      ],
      [DecodeHintType.TRY_HARDER, true],
    ]),
  )
  return (cuadro: Cuadro): { texto: string; formato: Formato | string } | null => {
    const fuente = new RGBLuminanceSource(cuadro.luminancia, cuadro.ancho, cuadro.alto)
    try {
      const r = lector.decodeWithState(new BinaryBitmap(new HybridBinarizer(fuente)))
      return { texto: r.getText(), formato: FORMATOS_ZXING[r.getBarcodeFormat()] ?? BarcodeFormat[r.getBarcodeFormat()] }
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException) {
        return null
      }
      throw error
    }
  }
}

interface Cuenta {
  casos: number
  leidos: number
  erroneos: number
}

const nueva = (): Cuenta => ({ casos: 0, leidos: 0, erroneos: 0 })
const tasa = (c: Cuenta) => (c.casos ? c.leidos / c.casos : 0)
const pct = (c: Cuenta | undefined) => (c ? `${(100 * tasa(c)).toFixed(0).padStart(3)} %` : '   — ')

const porCondicion = new Map<string, Cuenta>()
const porCondicionYFormato = new Map<string, Cuenta>()
const porFormato = new Map<string, Cuenta>()
const total = nueva()
const lecturasSinCodigo: string[] = []
const lecturasErroneas: string[] = []
let segundos = 0

function sumar(mapa: Map<string, Cuenta>, clave: string, leido: boolean, erroneo: boolean) {
  const c = mapa.get(clave) ?? nueva()
  c.casos++
  if (leido) c.leidos++
  if (erroneo) c.erroneos++
  mapa.set(clave, c)
}

function imprimir() {
  const formatos: Formato[] = ['code128', 'code39', 'ean13']
  const filas = [
    `Banco del lector (spec 023, T1) — ${total.casos} cuadros con código, ${lecturasSinCodigo.length} lecturas en cuadros sin código, ${segundos.toFixed(1)} s`,
    'condición          total  (n/N)    code128  code39   ean13   erróneas',
  ]
  for (const { nombre } of CONDICIONES) {
    const c = porCondicion.get(nombre)!
    filas.push(
      `${nombre.padEnd(18)} ${pct(c)}  ${`(${c.leidos}/${c.casos})`.padEnd(8)} ${formatos.map((f) => pct(porCondicionYFormato.get(`${nombre}|${f}`))).join('   ')}   ${c.erroneos}`,
    )
  }
  filas.push(`${'TOTAL'.padEnd(18)} ${pct(total)}  ${`(${total.leidos}/${total.casos})`.padEnd(8)} ${formatos.map((f) => pct(porFormato.get(f))).join('   ')}   ${total.erroneos}`)
  for (const tipo of SIN_CODIGO) {
    const c = porCondicion.get(`sin_codigo_${tipo}`)!
    filas.push(`sin código (${tipo}): ${c.casos} cuadros, ${c.erroneos} lecturas`)
  }
  for (const e of lecturasErroneas) filas.push(`lectura errónea: ${e}`)
  console.log(filas.join('\n'))
}

// La corrida completa tarda más de ~30 s (plan §4): no entra en `npm test` y se corre con
// `npm run banco` (vitest con --mode banco). En `npm test` quedan las pruebas rápidas.
const CORRER_BANCO = import.meta.env.MODE === 'banco'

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

  it('cada condición tiene su línea base y su umbral', () => {
    for (const { nombre } of CONDICIONES) {
      expect(LINEA_BASE[nombre], nombre).toBeTypeOf('number')
      expect(UMBRALES[nombre], nombre).toBeCloseTo(Math.max(0, LINEA_BASE[nombre] - MARGEN), 10)
    }
  })

  it.each(CODIGOS_BANCO.map((c) => [c.formato, c.texto] as const))(
    'el lector actual lee el %s «%s» en condición normal',
    (formato, texto) => {
      const codigo = CODIGOS_BANCO.find((c) => c.texto === texto)!
      expect(lectorActual()(generarConCodigo(codigo, 640, 360, {}, 1))).toEqual({ texto, formato })
    },
  )

  it.each(SIN_CODIGO)('no lee nada en un cuadro sin código (%s) (A3)', (tipo) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(lectorActual()(generarSinCodigo(tipo, 640, 360, 1))).toBeNull()
  })
})

describe.skipIf(!CORRER_BANCO)('banco del lector actual (npm run banco)', () => {
  beforeAll(() => {
    const leer = lectorActual()
    // ZXing 0.23.0 avisa por consola cada NotFoundException de un lector 1D («non-ReaderException»)
    // y sigue con el siguiente: es ruido, no un fallo. Se calla solo durante la corrida.
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const inicio = performance.now()
    for (const caso of casosBanco()) {
      const resultado = leer(caso.generar())
      if (!caso.codigo) {
        // Cualquier lectura en un cuadro sin código es un falso positivo (A3).
        sumar(porCondicion, caso.condicion, false, resultado !== null)
        if (resultado) lecturasSinCodigo.push(`${caso.condicion}#${caso.semilla}: ${resultado.formato} «${resultado.texto}»`)
        continue
      }
      const leido = resultado?.texto === caso.codigo.texto && resultado.formato === caso.codigo.formato
      const erroneo = resultado !== null && !leido
      if (erroneo) {
        lecturasErroneas.push(
          `${caso.condicion}#${caso.semilla} ${caso.ancho}×${caso.alto}: ${caso.codigo.formato} «${caso.codigo.texto}» → ${resultado.formato} «${resultado.texto}»`,
        )
      }
      sumar(porCondicion, caso.condicion, leido, erroneo)
      sumar(porCondicionYFormato, `${caso.condicion}|${caso.codigo.formato}`, leido, erroneo)
      sumar(porFormato, caso.codigo.formato, leido, erroneo)
      total.casos++
      if (leido) total.leidos++
      if (erroneo) total.erroneos++
    }
    segundos = (performance.now() - inicio) / 1000
    aviso.mockRestore()
    imprimir()
  }, 180_000)

  it.each(CONDICIONES.map((c) => c.nombre))('«%s» no baja de su umbral (A1)', (nombre) => {
    expect(tasa(porCondicion.get(nombre)!)).toBeGreaterThanOrEqual(UMBRALES[nombre])
  })

  it('en conjunto no baja de la línea base (A1)', () => {
    expect(tasa(total)).toBeGreaterThanOrEqual(LINEA_BASE_TOTAL - MARGEN)
  })

  it('no lee nada en los cuadros sin código: ruido, texto, vacíos (A3)', () => {
    expect(lecturasSinCodigo).toEqual([])
  })
})
