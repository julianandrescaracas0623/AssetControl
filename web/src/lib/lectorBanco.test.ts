import {
  BarcodeFormat,
  BinaryBitmap,
  BitArray,
  ChecksumException,
  DecodeHintType,
  FormatException,
  GlobalHistogramBinarizer,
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
  type CasoBanco,
  type Cuadro,
} from './banco/generador'
import { LINEA_BASE, LINEA_BASE_TOTAL, MARGEN, MEDIDO_T3, MEDIDO_T3_TOTAL, UMBRALES, UMBRAL_TOTAL } from './banco/umbrales'
import { estirarContraste, invertir } from './lectorImagen'

// Spec 023, T1 (A1, A3) y T3 (req. 7, A2): banco sintético del lector. Mide, sobre
// RGBLuminanceSource, el lector de T1 (ZXing con los formatos y TRY_HARDER de lector.ts,
// HybridBinarizer, sin invertir) y la secuencia de intentos que el motor ZXing de T4
// aplicará a cada cuadro (contraste estirado; normal y luego invertido; un solo binarizador,
// el HybridBinarizer que usa lector.ts: en 1D el global da las mismas filas, hallazgo 1).
// Imprime la tasa por condición y por formato, el aporte de cada paso y las lecturas
// erróneas, y falla si alguna condición baja de su umbral o si lee algo sin código.

const FORMATOS_ZXING: Record<string, Formato> = {
  [BarcodeFormat.CODE_128]: 'code128',
  [BarcodeFormat.CODE_39]: 'code39',
  [BarcodeFormat.EAN_13]: 'ean13',
}

interface Lectura {
  texto: string
  formato: Formato | string
}

// --- Secuencia de intentos del motor ZXing (T4 la mueve a lectorMotor.ts) -------------

interface Intento {
  /** `estirarContraste` antes de decodificar. */
  contraste: boolean
  /** `invertir` (códigos claros sobre fondo oscuro). */
  invertido: boolean
}

/**
 * Req. 7: sobre el cuadro en grises con el contraste estirado, normal y luego invertido
 * (2 intentos), sin alternar binarizadores. Normal va primero porque lee la mayoría de los
 * cuadros: el caso común cuesta un intento.
 */
const SECUENCIA_ZXING: readonly Intento[] = [
  { contraste: true, invertido: false },
  { contraste: true, invertido: true },
]

const claveIntento = (i: Intento) => `${i.contraste ? 'contraste' : 'crudo'}/${i.invertido ? 'invertido' : 'normal'}`

/** Un `MultiFormatReader` con los mismos formatos y pistas que `lector.ts` (HybridBinarizer). */
function crearDecodificador() {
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
  return (luminancia: Uint8ClampedArray, ancho: number, alto: number): Lectura | null => {
    const fuente = new RGBLuminanceSource(luminancia, ancho, alto)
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

type Decodificador = ReturnType<typeof crearDecodificador>

/** Prepara las variantes del cuadro una sola vez (el contraste se estira una vez por cuadro). */
function preparador(cuadro: Cuadro) {
  const cache = new Map<string, Uint8ClampedArray>()
  return (intento: Intento): Uint8ClampedArray => {
    const clave = `${intento.contraste}/${intento.invertido}`
    let datos = cache.get(clave)
    if (!datos) {
      datos = intento.contraste ? estirarContraste(cuadro.luminancia) : cuadro.luminancia
      if (intento.invertido) datos = invertir(datos)
      cache.set(clave, datos)
    }
    return datos
  }
}

/**
 * Prueba los intentos en orden y se queda con la primera lectura (como hará el motor).
 * Devuelve también cuántos intentos gastó.
 */
function leerConSecuencia(
  decodificar: Decodificador,
  cuadro: Cuadro,
  secuencia: readonly Intento[] = SECUENCIA_ZXING,
): { lectura: Lectura | null; intentos: number } {
  const preparar = preparador(cuadro)
  for (let i = 0; i < secuencia.length; i++) {
    const lectura = decodificar(preparar(secuencia[i]), cuadro.ancho, cuadro.alto)
    if (lectura) return { lectura, intentos: i + 1 }
  }
  return { lectura: null, intentos: secuencia.length }
}

/** El lector de T1 (lector.ts de hoy): crudo, normal. */
const INTENTO_BASE: Intento = { contraste: false, invertido: false }

// --- Estrategias medidas en el banco ---------------------------------------------------

/**
 * Cada estrategia es una secuencia; se evalúa como «la primera lectura en ese orden». Las
 * dos ablaciones de la secuencia coinciden con estrategias simples: sin contraste =
 * base + invertido; sin invertido = solo contraste.
 */
const ESTRATEGIAS: readonly { nombre: string; titulo: string; secuencia: readonly Intento[] }[] = [
  { nombre: 'base', titulo: 'base (crudo, normal = lector de T1)', secuencia: [INTENTO_BASE] },
  {
    nombre: '+inv',
    titulo: 'base + invertido (= secuencia sin contraste)',
    secuencia: [INTENTO_BASE, { contraste: false, invertido: true }],
  },
  {
    nombre: 'contr',
    titulo: 'solo contraste (= secuencia sin invertido)',
    secuencia: SECUENCIA_ZXING.filter((x) => !x.invertido),
  },
  { nombre: 'SECUENCIA', titulo: 'secuencia vigente (contraste: normal → invertido)', secuencia: SECUENCIA_ZXING },
]

/** Los intentos distintos que usan las estrategias (4: crudo/contraste × normal/invertido). */
const INTENTOS_MEDIDOS: readonly Intento[] = [
  ...new Map(ESTRATEGIAS.flatMap((e) => e.secuencia).map((x) => [claveIntento(x), x])).values(),
]

// --- Conteo ----------------------------------------------------------------------------

interface Cuenta {
  casos: number
  leidos: number
  erroneos: number
}

const nueva = (): Cuenta => ({ casos: 0, leidos: 0, erroneos: 0 })
const tasa = (c: Cuenta) => (c.casos ? c.leidos / c.casos : 0)
const pct = (c: Cuenta | undefined) => (c ? `${(100 * tasa(c)).toFixed(0).padStart(3)} %` : '   — ')

function sumar(mapa: Map<string, Cuenta>, clave: string, leido: boolean, erroneo: boolean) {
  const c = mapa.get(clave) ?? nueva()
  c.casos++
  if (leido) c.leidos++
  if (erroneo) c.erroneos++
  mapa.set(clave, c)
}

/** Resultados de una estrategia sobre todo el banco. */
class Medida {
  porCondicion = new Map<string, Cuenta>()
  porCondicionYFormato = new Map<string, Cuenta>()
  porFormato = new Map<string, Cuenta>()
  total = nueva()
  moderadas = nueva()
  lecturasSinCodigo: string[] = []
  lecturasErroneas: string[] = []

  registrar(caso: CasoBanco, lectura: Lectura | null) {
    if (!caso.codigo) {
      // Cualquier lectura en un cuadro sin código es un falso positivo (A3).
      sumar(this.porCondicion, caso.condicion, false, lectura !== null)
      if (lectura) this.lecturasSinCodigo.push(`${caso.condicion}#${caso.semilla}: ${lectura.formato} «${lectura.texto}»`)
      return
    }
    const leido = lectura?.texto === caso.codigo.texto && lectura.formato === caso.codigo.formato
    const erroneo = lectura !== null && !leido
    if (erroneo) {
      this.lecturasErroneas.push(
        `${caso.condicion}#${caso.semilla} ${caso.ancho}×${caso.alto}: ${caso.codigo.formato} «${caso.codigo.texto}» → ${lectura.formato} «${lectura.texto}»`,
      )
    }
    sumar(this.porCondicion, caso.condicion, leido, erroneo)
    sumar(this.porCondicionYFormato, `${caso.condicion}|${caso.codigo.formato}`, leido, erroneo)
    sumar(this.porFormato, caso.codigo.formato, leido, erroneo)
    for (const c of CONDICIONES.find((x) => x.nombre === caso.condicion)?.moderada ? [this.total, this.moderadas] : [this.total]) {
      c.casos++
      if (leido) c.leidos++
      if (erroneo) c.erroneos++
    }
  }
}

const medidas = new Map<string, Medida>(ESTRATEGIAS.map((e) => [e.nombre, new Medida()]))
const milisPorIntento = new Map<string, number[]>()
const milisSecuencia: number[] = []
const intentosSecuencia: number[] = []
let segundos = 0

function imprimir() {
  const formatos: Formato[] = ['code128', 'code39', 'ean13']
  const base = medidas.get('base')!
  const sec = medidas.get('SECUENCIA')!
  const filas: string[] = [
    `Banco del lector (spec 023, T3) — ${sec.total.casos} cuadros con código, ${segundos.toFixed(1)} s (intentos de cada cuadro: los que piden las estrategias, sin repetir)`,
    '',
    'SECUENCIA (contraste estirado; normal → invertido; HybridBinarizer) frente a la línea base (T1):',
    'condición          base   secuencia (n/N)    code128  code39   ean13   erróneas',
  ]
  for (const { nombre } of CONDICIONES) {
    const c = sec.porCondicion.get(nombre)!
    filas.push(
      `${nombre.padEnd(18)} ${pct(base.porCondicion.get(nombre))}  ${pct(c)}  ${`(${c.leidos}/${c.casos})`.padEnd(8)} ${formatos.map((f) => pct(sec.porCondicionYFormato.get(`${nombre}|${f}`))).join('   ')}   ${c.erroneos}`,
    )
  }
  filas.push(
    `${'TOTAL'.padEnd(18)} ${pct(base.total)}  ${pct(sec.total)}  ${`(${sec.total.leidos}/${sec.total.casos})`.padEnd(8)} ${formatos.map((f) => pct(sec.porFormato.get(f))).join('   ')}   ${sec.total.erroneos}`,
  )
  filas.push(`${'moderadas (A2)'.padEnd(18)} ${pct(base.moderadas)}  ${pct(sec.moderadas)}  (${sec.moderadas.leidos}/${sec.moderadas.casos})`)
  for (const tipo of SIN_CODIGO) {
    const c = sec.porCondicion.get(`sin_codigo_${tipo}`)!
    filas.push(`sin código (${tipo}): ${c.casos} cuadros, ${c.erroneos} lecturas`)
  }

  filas.push('', 'Aporte de cada paso (tasa por condición):')
  for (const e of ESTRATEGIAS) filas.push(`  ${e.nombre.padEnd(9)} = ${e.titulo}`)
  filas.push(`${'condición'.padEnd(18)} ${ESTRATEGIAS.map((e) => e.nombre.padStart(9)).join(' ')}`)
  for (const { nombre } of CONDICIONES) {
    filas.push(`${nombre.padEnd(18)} ${ESTRATEGIAS.map((e) => pct(medidas.get(e.nombre)!.porCondicion.get(nombre)).padStart(9)).join(' ')}`)
  }
  filas.push(`${'TOTAL'.padEnd(18)} ${ESTRATEGIAS.map((e) => pct(medidas.get(e.nombre)!.total).padStart(9)).join(' ')}`)
  filas.push(`${'moderadas'.padEnd(18)} ${ESTRATEGIAS.map((e) => pct(medidas.get(e.nombre)!.moderadas).padStart(9)).join(' ')}`)
  filas.push(`${'erróneas'.padEnd(18)} ${ESTRATEGIAS.map((e) => String(medidas.get(e.nombre)!.total.erroneos).padStart(9)).join(' ')}`)
  filas.push(`${'lecturas sin cód.'.padEnd(18)} ${ESTRATEGIAS.map((e) => String(medidas.get(e.nombre)!.lecturasSinCodigo.length).padStart(9)).join(' ')}`)

  filas.push('', 'Coste de cada intento (solo se decodifica cuando una estrategia lo necesita):')
  for (const intento of INTENTOS_MEDIDOS) {
    const clave = claveIntento(intento)
    const ms = milisPorIntento.get(clave)!
    filas.push(
      `${clave.padEnd(20)} ${String(ms.length).padStart(4)} cuadros  media ${(ms.reduce((a, b) => a + b, 0) / Math.max(1, ms.length)).toFixed(1)} ms`,
    )
  }
  const ordenados = [...milisSecuencia].sort((a, b) => a - b)
  const media = milisSecuencia.reduce((a, b) => a + b, 0) / milisSecuencia.length
  filas.push(
    '',
    `Tiempo de la secuencia por cuadro (hasta la primera lectura): media ${media.toFixed(1)} ms, p50 ${ordenados[Math.floor(ordenados.length / 2)].toFixed(1)} ms, p95 ${ordenados[Math.floor(ordenados.length * 0.95)].toFixed(1)} ms, máx ${ordenados[ordenados.length - 1].toFixed(1)} ms; intentos medios ${(intentosSecuencia.reduce((a, b) => a + b, 0) / intentosSecuencia.length).toFixed(2)}`,
  )
  for (const e of ESTRATEGIAS) {
    for (const x of medidas.get(e.nombre)!.lecturasErroneas) filas.push(`lectura errónea (${e.nombre}): ${x}`)
    for (const x of medidas.get(e.nombre)!.lecturasSinCodigo) filas.push(`lectura sin código (${e.nombre}): ${x}`)
  }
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

  it('cada condición tiene su línea base, lo medido en T3 y su umbral', () => {
    for (const { nombre } of CONDICIONES) {
      expect(LINEA_BASE[nombre], nombre).toBeTypeOf('number')
      expect(UMBRALES[nombre], nombre).toBeCloseTo(Math.max(0, MEDIDO_T3[nombre] - MARGEN), 10)
    }
    expect(UMBRAL_TOTAL).toBeCloseTo(MEDIDO_T3_TOTAL - MARGEN, 10)
  })

  it('ninguna condición medida en T3 baja de la línea base de T1 (A1)', () => {
    for (const { nombre } of CONDICIONES) {
      expect(MEDIDO_T3[nombre], nombre).toBeGreaterThanOrEqual(LINEA_BASE[nombre])
    }
    expect(MEDIDO_T3_TOTAL).toBeGreaterThanOrEqual(LINEA_BASE_TOTAL)
  })

  it('la secuencia del motor estira el contraste y prueba normal y luego invertido, 2 intentos sin repetir (req. 7)', () => {
    expect(SECUENCIA_ZXING.map(claveIntento)).toEqual(['contraste/normal', 'contraste/invertido'])
  })

  it.each(CODIGOS_BANCO.map((c) => [c.formato, c.texto] as const))(
    'el lector de T1 y la secuencia leen el %s «%s» en condición normal al primer intento',
    (formato, texto) => {
      const codigo = CODIGOS_BANCO.find((c) => c.texto === texto)!
      const cuadro = generarConCodigo(codigo, 640, 360, {}, 1)
      const decodificar = crearDecodificador()
      expect(decodificar(cuadro.luminancia, cuadro.ancho, cuadro.alto)).toEqual({ texto, formato })
      expect(leerConSecuencia(decodificar, cuadro)).toEqual({ lectura: { texto, formato }, intentos: 1 })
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
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const codigo = CODIGOS_BANCO[0]
    const cuadro = generarConCodigo(codigo, 640, 360, { invertido: true }, 1)
    const decodificar = crearDecodificador()
    expect(decodificar(cuadro.luminancia, cuadro.ancho, cuadro.alto)).toBeNull()
    expect(leerConSecuencia(decodificar, cuadro).lectura).toEqual({ texto: codigo.texto, formato: codigo.formato })
  })

  it.each(SIN_CODIGO)('ni el lector de T1 ni la secuencia leen nada en un cuadro sin código (%s) (A3)', (tipo) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const cuadro = generarSinCodigo(tipo, 640, 360, 1)
    const decodificar = crearDecodificador()
    expect(decodificar(cuadro.luminancia, cuadro.ancho, cuadro.alto)).toBeNull()
    expect(leerConSecuencia(decodificar, cuadro)).toEqual({ lectura: null, intentos: SECUENCIA_ZXING.length })
  })
})

describe.skipIf(!CORRER_BANCO)('banco del lector (npm run banco)', () => {
  beforeAll(() => {
    for (const intento of INTENTOS_MEDIDOS) milisPorIntento.set(claveIntento(intento), [])
    const decodificar = crearDecodificador()
    // ZXing 0.23.0 avisa por consola cada NotFoundException de un lector 1D («non-ReaderException»)
    // y sigue con el siguiente: es ruido, no un fallo. Se calla solo durante la corrida.
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const inicio = performance.now()
    for (const caso of casosBanco()) {
      const cuadro = caso.generar()
      const preparar = preparador(cuadro)
      // Cada intento se decodifica a lo sumo una vez por cuadro y solo si alguna estrategia
      // llega a él (todas se quedan con la primera lectura); el tiempo incluye preparar la
      // imagen la primera vez. Las estrategias comparten los resultados.
      const resultados = new Map<string, { lectura: Lectura | null; ms: number }>()
      const resultado = (intento: Intento) => {
        const clave = claveIntento(intento)
        let r = resultados.get(clave)
        if (!r) {
          const t0 = performance.now()
          const lectura = decodificar(preparar(intento), cuadro.ancho, cuadro.alto)
          r = { lectura, ms: performance.now() - t0 }
          resultados.set(clave, r)
          milisPorIntento.get(clave)!.push(r.ms)
        }
        return r
      }
      for (const e of ESTRATEGIAS) {
        let lectura: Lectura | null = null
        for (const x of e.secuencia) {
          lectura = resultado(x).lectura
          if (lectura) break
        }
        medidas.get(e.nombre)!.registrar(caso, lectura)
      }
      // Lo que costaría la secuencia en el motor: suma de los intentos hasta la primera lectura.
      let ms = 0
      let n = 0
      for (const x of SECUENCIA_ZXING) {
        const r = resultado(x)
        ms += r.ms
        n++
        if (r.lectura) break
      }
      milisSecuencia.push(ms)
      intentosSecuencia.push(n)
    }
    segundos = (performance.now() - inicio) / 1000
    aviso.mockRestore()
    imprimir()
  }, 900_000)

  it.each(CONDICIONES.map((c) => c.nombre))('«%s» con la secuencia no baja de su umbral', (nombre) => {
    expect(tasa(medidas.get('SECUENCIA')!.porCondicion.get(nombre)!)).toBeGreaterThanOrEqual(UMBRALES[nombre])
  })

  it.each(CONDICIONES.map((c) => c.nombre))('«%s» con la secuencia no baja de la línea base de T1 (A1)', (nombre) => {
    expect(tasa(medidas.get('SECUENCIA')!.porCondicion.get(nombre)!)).toBeGreaterThanOrEqual(LINEA_BASE[nombre] - MARGEN)
  })

  it('en conjunto la secuencia no baja de su umbral ni de la línea base (A1)', () => {
    const t = tasa(medidas.get('SECUENCIA')!.total)
    expect(t).toBeGreaterThanOrEqual(UMBRAL_TOTAL)
    expect(t).toBeGreaterThanOrEqual(LINEA_BASE_TOTAL - MARGEN)
  })

  it('la secuencia no lee nada en los cuadros sin código: ruido, texto, vacíos (A3)', () => {
    expect(medidas.get('SECUENCIA')!.lecturasSinCodigo).toEqual([])
  })

  it('el lector de T1 sigue dando su línea base (el banco no cambió)', () => {
    for (const { nombre } of CONDICIONES) {
      expect(tasa(medidas.get('base')!.porCondicion.get(nombre)!), nombre).toBeCloseTo(LINEA_BASE[nombre], 10)
    }
  })
})

