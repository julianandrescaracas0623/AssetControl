// Banco sintético del lector (spec 023, T1 (A1, A3), T3 (req. 7) y T4 (req. 6 y 8; A1–A3)):
// la medición larga de `npm run banco`. Solo la importan pruebas (no entra al bundle).
//
// Reutiliza las piezas del motor (lectorMotor.ts: decodificador, secuencia y confirmación) y
// la región del bucle (regionLectura.ts), no copias. Mide sobre cada escena:
//  - base: el lector de T1 (cuadro completo, sin preprocesar, una lectura);
//  - franja: la secuencia del motor sobre la franja central, una lectura;
//  - franja×2: la franja en dos cuadros seguidos, con la confirmación del motor;
//  - MOTOR: lo que entregaría el bucle en dos ciclos, 8 intentos (franja ×3, completo girado,
//    franja ×3, completo girado), cada uno sobre un cuadro distinto de la misma escena, 250 ms
//    entre intentos (2 s), con la confirmación del motor (doble lectura; EAN-8, triple).
// «Cuadro distinto de la misma escena» = misma escena (fondo, sticker, posición, degradación y
// reflejo) con otro ruido de sensor (`generarCuadro(n)`): lo que cambia entre dos cuadros de
// una cámara quieta. Es una simulación optimista en lo demás (no hay movimiento ni cambio de
// enfoque entre cuadros); 8 intentos en 2 s se acercan a la cámara a 30 fps, que en ese
// tiempo da más cuadros de los que el bucle alcanza a analizar.
//
// Para que la corrida quede en unos minutos (T4):
//  - Las condiciones se reparten en cinco archivos (`lectorBanco.motorN.test.ts`) que vitest
//    corre en paralelo; cada uno comprueba sus condiciones y su subtotal.
//  - El intento girado no se ejecuta en las escenas con código (cuenta como intento sin
//    lectura): todas tienen el sticker horizontal, y T4 midió en las 516 escenas que el
//    girado no lee ninguna (0 lecturas, 0 erróneas). Sí se ejecuta en las escenas sin código
//    (A3). El giro se mide aparte (`lectorBanco.giro.test.ts`): las 24 escenas «normal» en
//    vertical, y el girado sobre las mismas en horizontal (debe seguir sin leer: el supuesto).
//  - Ya no se mide la secuencia en el cuadro completo (lo de T3, documentado en tasks.md T3 y
//    T4); la tabla muestra MEDIDO_T3 como referencia.

import { beforeAll, describe, expect, it } from 'vitest'

import { girar90, recortarRegion, type Imagen } from '../lectorImagen'
import {
  crearConfirmacion,
  crearDecodificadorZxing,
  lecturasExigidas,
  leerConSecuencia,
  type DecodificadorZxing,
  type Lectura,
} from '../lectorMotor'
import { GIRAR_CADA, zonaDelIntento } from '../regionLectura'
import { type Formato } from './codigos'
import { CONDICIONES, SIN_CODIGO, casosBanco, type CasoBanco, type Cuadro } from './generador'
import { ERRONEAS_CONOCIDAS, LINEA_BASE, MARGEN, MEDIDO_T3, MEDIDO_T4, UMBRALES, type ErroneaConocida } from './umbrales'

const claveErronea = (e: ErroneaConocida) => `${e.condicion}#${e.semilla} ${e.ancho}×${e.alto} → ${e.formato} «${e.texto}»`
const esConocida = (e: ErroneaConocida) => ERRONEAS_CONOCIDAS.some((k) => claveErronea(k) === claveErronea(e))

/** La corrida larga solo con `npm run banco` (vitest con --mode banco). */
export const CORRER_BANCO = import.meta.env.MODE === 'banco'

export const FORMATO_BANCO: Record<string, Formato> = { code_128: 'code128', code_39: 'code39', ean_13: 'ean13' }

/** Intentos del bucle que mide el banco: dos ciclos (franja ×3 + completo girado). */
export const INTENTOS_MOTOR = 2 * GIRAR_CADA
/** Separación nominal entre intentos (ms): los 8 intentos ocupan 2 s. */
export const PASO_MS = 250

export const imagenDe = (c: Cuadro): Imagen => ({ ancho: c.ancho, alto: c.alto, datos: c.luminancia })

/** La imagen que lee el bucle en el intento `n` (la caja del visor = el cuadro, sin recorte). */
export function zona(c: Cuadro, n: number): { imagen: Imagen; girar: boolean } {
  const { region, girar } = zonaDelIntento(n, c.ancho, c.alto, c.ancho, c.alto)
  const recorte = recortarRegion(c.luminancia, c.ancho, c.alto, region)
  return { imagen: girar ? girar90(recorte.datos, recorte.ancho, recorte.alto) : recorte, girar }
}

/** Escena girada 90° antihoraria: el sticker queda en vertical (prueba del intento girado). */
export function deLado(c: Cuadro): Cuadro {
  const datos = new Uint8ClampedArray(c.luminancia.length)
  for (let y = 0; y < c.alto; y++) for (let x = 0; x < c.ancho; x++) datos[(c.ancho - 1 - x) * c.alto + y] = c.luminancia[y * c.ancho + x]
  return { ancho: c.alto, alto: c.ancho, luminancia: datos }
}

function cronometrar<T>(ms: number[], f: () => T): T {
  const t0 = performance.now()
  const r = f()
  ms.push(performance.now() - t0)
  return r
}

/**
 * La lectura del intento `n` (1, 2, …) del bucle sobre el cuadro `n − 1` de la escena, con
 * caché (las estrategias comparten las lecturas) y sin ejecutar el girado si `saltarGirado`.
 */
function lectorDeIntentos(
  decodificar: DecodificadorZxing,
  cuadroN: (n: number) => Cuadro,
  tiempos: Map<string, number[]>,
  saltarGirado: boolean,
): (n: number) => Lectura | null {
  const lecturas = new Map<number, Lectura | null>()
  return (n) => {
    if (!lecturas.has(n)) {
      if (saltarGirado && zonaDelIntento(n, 1, 1, 1, 1).girar) {
        lecturas.set(n, null)
      } else {
        const { imagen, girar } = zona(cuadroN(n - 1), n)
        lecturas.set(n, cronometrar(tiempos.get(girar ? 'girado' : 'franja')!, () => leerConSecuencia(decodificar, imagen).lectura))
      }
    }
    return lecturas.get(n)!
  }
}

/**
 * El bucle sobre los intentos 1…`intentos` (`PASO_MS` entre ellos): devuelve la primera
 * lectura entregada por la confirmación del motor (ZXing) o `null`. Se para al entregar.
 */
function cicloDelMotor(lectura: (n: number) => Lectura | null, intentos: number): Lectura | null {
  const confirmacion = crearConfirmacion()
  for (let n = 1; n <= intentos; n++) {
    const l = lectura(n)
    const entregada = confirmacion.proponer(l, n, n * PASO_MS, l ? lecturasExigidas('zxing', l.formato) : 1)
    if (entregada) return entregada
  }
  return null
}

// --- Conteo ----------------------------------------------------------------------------

interface Cuenta {
  casos: number
  leidos: number
  erroneos: number
}

const nueva = (): Cuenta => ({ casos: 0, leidos: 0, erroneos: 0 })
const tasa = (c: Cuenta) => (c.casos ? c.leidos / c.casos : 0)
const pct = (c: Cuenta | undefined) => (c ? `${(100 * tasa(c)).toFixed(0).padStart(3)} %` : '   — ')
const pctDe = (v: number) => `${(100 * v).toFixed(0).padStart(3)} %`

function sumar(mapa: Map<string, Cuenta>, clave: string, leido: boolean, erroneo: boolean) {
  const c = mapa.get(clave) ?? nueva()
  c.casos++
  if (leido) c.leidos++
  if (erroneo) c.erroneos++
  mapa.set(clave, c)
}

/** Resultados de una estrategia sobre las escenas medidas. */
class Medida {
  porCondicion = new Map<string, Cuenta>()
  porCondicionYFormato = new Map<string, Cuenta>()
  porFormato = new Map<string, Cuenta>()
  total = nueva()
  moderadas = nueva()
  lecturasSinCodigo: string[] = []
  lecturasErroneas: string[] = []
  /** Las mismas erróneas, para compararlas con ERRONEAS_CONOCIDAS. */
  erroneas: ErroneaConocida[] = []
  /** Erróneas conocidas por condición (para la tabla). */
  conocidasPorCondicion = new Map<string, number>()

  registrar(caso: CasoBanco, lectura: Lectura | null) {
    if (!caso.codigo) {
      // Cualquier lectura en un cuadro sin código es un falso positivo (A3).
      sumar(this.porCondicion, caso.condicion, false, lectura !== null)
      if (lectura) this.lecturasSinCodigo.push(`${caso.condicion}#${caso.semilla}: ${lectura.formato} «${lectura.texto}»`)
      return
    }
    const leido = lectura?.texto === caso.codigo.texto && FORMATO_BANCO[lectura.formato] === caso.codigo.formato
    const erroneo = lectura !== null && !leido
    if (erroneo) {
      const e: ErroneaConocida = {
        condicion: caso.condicion,
        semilla: caso.semilla,
        ancho: caso.ancho,
        alto: caso.alto,
        formato: lectura.formato,
        texto: lectura.texto,
      }
      const conocida = esConocida(e)
      if (conocida) this.conocidasPorCondicion.set(caso.condicion, (this.conocidasPorCondicion.get(caso.condicion) ?? 0) + 1)
      this.erroneas.push(e)
      this.lecturasErroneas.push(
        `${caso.condicion}#${caso.semilla} ${caso.ancho}×${caso.alto}: ${caso.codigo.formato} «${caso.codigo.texto}» → ${lectura.formato} «${lectura.texto}»${conocida ? ' (conocida)' : ''}`,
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

const ESTRATEGIAS: readonly { nombre: string; titulo: string }[] = [
  { nombre: 'base', titulo: 'lector de T1: cuadro completo, crudo, normal; una lectura' },
  { nombre: 'franja', titulo: 'secuencia (contraste: normal → invertido) en la franja central (40 % del alto); una lectura' },
  { nombre: 'franja×2', titulo: 'franja en dos cuadros seguidos, con la confirmación del motor' },
  {
    nombre: 'MOTOR',
    titulo: `bucle: ${INTENTOS_MOTOR} intentos (franja ×3 + completo girado, dos veces), un cuadro por intento, ${PASO_MS} ms entre intentos, con la confirmación del motor`,
  },
]

function resumenMs(ms: number[]) {
  const o = [...ms].sort((a, b) => a - b)
  const media = ms.reduce((a, b) => a + b, 0) / Math.max(1, ms.length)
  return `${String(ms.length).padStart(5)} intentos  media ${media.toFixed(1)} ms, p50 ${(o[Math.floor(o.length / 2)] ?? 0).toFixed(1)} ms, p95 ${(o[Math.floor(o.length * 0.95)] ?? 0).toFixed(1)} ms, máx ${(o[o.length - 1] ?? 0).toFixed(1)} ms`
}

const suma = (nombres: readonly string[], f: (n: string) => number) => nombres.reduce((a, n) => a + f(n), 0)

// --- Banco del motor, por partes ---------------------------------------------------------

/**
 * Banco del motor sobre las `condiciones` dadas (y las escenas sin código si `sinCodigo`):
 * imprime la tabla de su parte y comprueba, por condición, el umbral (MEDIDO_T4 − MARGEN) y la
 * línea base de T1 (A1), el subtotal de la parte, 0 lecturas sin código (A3), 0 erróneas del
 * motor salvo las conocidas (`ERRONEAS_CONOCIDAS`) y que el lector de T1 sigue dando su línea base (el banco no cambió).
 */
export function describirBancoMotor(parte: string, condiciones: readonly string[], sinCodigo = false) {
  for (const c of condiciones) if (!CONDICIONES.some((x) => x.nombre === c)) throw new Error(`condición desconocida: ${c}`)

  describe.skipIf(!CORRER_BANCO)(`banco del lector, ${parte} (npm run banco)`, () => {
    const medidas = new Map<string, Medida>(ESTRATEGIAS.map((e) => [e.nombre, new Medida()]))
    const tiempos = new Map<string, number[]>(['base', 'franja', 'girado'].map((k) => [k, []]))

    beforeAll(() => {
      const decodificar = crearDecodificadorZxing()
      const inicio = performance.now()
      const casos = casosBanco().filter((c) => (c.codigo ? condiciones.includes(c.condicion) : sinCodigo))
      for (const caso of casos) {
        const cuadros = new Map<number, Cuadro>()
        const cuadroN = (n: number) => {
          let c = cuadros.get(n)
          if (!c) {
            c = caso.generarCuadro(n)
            cuadros.set(n, c)
          }
          return c
        }
        const primero = cuadroN(0)
        const base = cronometrar(tiempos.get('base')!, () => decodificar(primero.luminancia, primero.ancho, primero.alto))
        // Las lecturas de los intentos se calculan una vez (y solo las que hagan falta) y las
        // comparten las estrategias. El girado solo se ejecuta en las escenas sin código.
        const lectura = lectorDeIntentos(decodificar, cuadroN, tiempos, caso.codigo !== null)
        const exigidas = (l: Lectura | null) => (l ? lecturasExigidas('zxing', l.formato) : 1)
        const doble = crearConfirmacion()
        const franjaDoble =
          doble.proponer(lectura(1), 1, PASO_MS, exigidas(lectura(1))) ?? doble.proponer(lectura(2), 2, 2 * PASO_MS, exigidas(lectura(2)))
        const resultados: Record<string, Lectura | null> = {
          base,
          franja: lectura(1),
          'franja×2': franjaDoble,
          MOTOR: cicloDelMotor(lectura, INTENTOS_MOTOR),
        }
        for (const e of ESTRATEGIAS) medidas.get(e.nombre)!.registrar(caso, resultados[e.nombre])
      }
      imprimir(parte, condiciones, sinCodigo, medidas, tiempos, (performance.now() - inicio) / 1000)
    }, 900_000)

    const motor = () => medidas.get('MOTOR')!

    if (condiciones.length > 0) {
      it.each(condiciones)('«%s» con el motor no baja de su umbral', (nombre) => {
        expect(tasa(motor().porCondicion.get(nombre)!)).toBeGreaterThanOrEqual(UMBRALES[nombre])
      })

      it.each(condiciones)('«%s» con el motor no baja de la línea base de T1 (A1)', (nombre) => {
        expect(tasa(motor().porCondicion.get(nombre)!)).toBeGreaterThanOrEqual(LINEA_BASE[nombre])
      })

      it(`el subtotal de la parte con el motor no baja de lo medido en T4 menos el margen`, () => {
        const medido = suma(condiciones, (n) => MEDIDO_T4[n]) / condiciones.length
        expect(tasa(motor().total)).toBeGreaterThanOrEqual(medido - MARGEN)
      })

      it('el lector de T1 sigue dando su línea base (el banco no cambió)', () => {
        for (const nombre of condiciones) {
          expect(tasa(medidas.get('base')!.porCondicion.get(nombre)!), nombre).toBeCloseTo(LINEA_BASE[nombre], 10)
        }
      })
    }

    it('ninguna estrategia lee nada en los cuadros sin código: ruido, texto, vacíos (A3)', () => {
      for (const e of ESTRATEGIAS) expect(medidas.get(e.nombre)!.lecturasSinCodigo, e.nombre).toEqual([])
    })

    // 0 erróneas salvo las conocidas (ERRONEAS_CONOCIDAS, decisión del humano 2026-12-05):
    // falla si aparece otra o si una conocida de esta parte deja de aparecer.
    it('el motor no entrega lecturas erróneas salvo las conocidas (doble lectura; EAN-8, triple)', () => {
      const esperadas = ERRONEAS_CONOCIDAS.filter((e) => condiciones.includes(e.condicion)).map(claveErronea).sort()
      expect(motor().erroneas.map(claveErronea).sort()).toEqual(esperadas)
    })
  })
}

function imprimir(
  parte: string,
  condiciones: readonly string[],
  sinCodigo: boolean,
  medidas: Map<string, Medida>,
  tiempos: Map<string, number[]>,
  segundos: number,
) {
  const formatos: Formato[] = ['code128', 'code39', 'ean13']
  const base = medidas.get('base')!
  const motor = medidas.get('MOTOR')!
  const filas: string[] = [
    `Banco del lector (spec 023, T4), ${parte} — ${motor.total.casos} escenas con código, ${segundos.toFixed(1)} s`,
    '',
    `MOTOR (${INTENTOS_MOTOR} intentos con la confirmación del motor) frente a la línea base (T1) y a T3 (MEDIDO_T3, cuadro completo; no se vuelve a medir):`,
    'condición          base     T3   MOTOR (n/N)      code128  code39   ean13   erróneas',
  ]
  const conConocidas = (n: number, conocidas: number) => (conocidas ? `${n} (${conocidas} conocida${conocidas > 1 ? 's' : ''})` : String(n))
  for (const nombre of condiciones) {
    const c = motor.porCondicion.get(nombre)!
    filas.push(
      `${nombre.padEnd(18)} ${pct(base.porCondicion.get(nombre))}  ${pctDe(MEDIDO_T3[nombre])}  ${pct(c)}  ${`(${c.leidos}/${c.casos})`.padEnd(8)} ${formatos.map((f) => pct(motor.porCondicionYFormato.get(`${nombre}|${f}`))).join('   ')}   ${conConocidas(c.erroneos, motor.conocidasPorCondicion.get(nombre) ?? 0)}`,
    )
  }
  if (condiciones.length > 0) {
    const conocidas = suma(condiciones, (n) => motor.conocidasPorCondicion.get(n) ?? 0)
    filas.push(
      `${'subtotal'.padEnd(18)} ${pct(base.total)}  ${pctDe(suma(condiciones, (n) => MEDIDO_T3[n]) / condiciones.length)}  ${pct(motor.total)}  ${`(${motor.total.leidos}/${motor.total.casos})`.padEnd(8)} ${formatos.map((f) => pct(motor.porFormato.get(f))).join('   ')}   ${conConocidas(motor.total.erroneos, conocidas)}`,
    )
    if (motor.moderadas.casos) filas.push(`${'moderadas (A2)'.padEnd(18)} ${pct(base.moderadas)}    —    ${pct(motor.moderadas)}  (${motor.moderadas.leidos}/${motor.moderadas.casos})`)
  }
  if (sinCodigo) {
    for (const tipo of SIN_CODIGO) {
      const c = motor.porCondicion.get(`sin_codigo_${tipo}`)!
      filas.push(`sin código (${tipo}): ${c.casos} escenas, ${c.erroneos} lecturas`)
    }
  }

  filas.push('', 'Aporte de cada paso (tasa por condición):')
  for (const e of ESTRATEGIAS) filas.push(`  ${e.nombre.padEnd(9)} = ${e.titulo}`)
  filas.push(`${'condición'.padEnd(18)} ${ESTRATEGIAS.map((e) => e.nombre.padStart(9)).join(' ')}`)
  for (const nombre of condiciones) {
    filas.push(`${nombre.padEnd(18)} ${ESTRATEGIAS.map((e) => pct(medidas.get(e.nombre)!.porCondicion.get(nombre)).padStart(9)).join(' ')}`)
  }
  for (const [titulo, f] of [
    ['erróneas', (m: Medida) => String(m.total.erroneos)],
    ['lecturas sin cód.', (m: Medida) => String(m.lecturasSinCodigo.length)],
  ] as const) {
    filas.push(`${titulo.padEnd(18)} ${ESTRATEGIAS.map((e) => f(medidas.get(e.nombre)!).padStart(9)).join(' ')}`)
  }

  filas.push('', 'Tiempo de la secuencia por intento (Node, computador de desarrollo; informativo):')
  for (const [clave, ms] of tiempos) filas.push(`${clave.padEnd(9)} ${resumenMs(ms)}`)
  for (const e of ESTRATEGIAS) {
    for (const x of medidas.get(e.nombre)!.lecturasErroneas) filas.push(`lectura errónea (${e.nombre}): ${x}`)
    for (const x of medidas.get(e.nombre)!.lecturasSinCodigo) filas.push(`lectura sin código (${e.nombre}): ${x}`)
  }
  console.log(filas.join('\n'))
}

// --- Giro 90° ------------------------------------------------------------------------------

/**
 * El intento girado (cada cuarto intento, cuadro completo) sobre las 24 escenas «normal»: en
 * vertical (la escena girada; solo el girado puede leerla) y en horizontal (no debe leer nada:
 * es el supuesto con que el banco del motor no ejecuta el girado en las escenas con código).
 */
export function describirBancoGiro() {
  describe.skipIf(!CORRER_BANCO)('banco del lector: giro 90° (npm run banco)', () => {
    const verticalFranja = new Medida()
    const verticalMotor = new Medida()
    const horizontalGirado = new Medida()
    const tiempos = new Map<string, number[]>([
      ['franja', []],
      ['girado', []],
    ])

    beforeAll(() => {
      const decodificar = crearDecodificadorZxing()
      const inicio = performance.now()
      for (const caso of casosBanco().filter((c) => c.condicion === 'normal')) {
        const lectura = lectorDeIntentos(decodificar, (n) => deLado(caso.generarCuadro(n)), tiempos, false)
        verticalFranja.registrar(caso, lectura(1))
        verticalMotor.registrar(caso, cicloDelMotor(lectura, INTENTOS_MOTOR))
        horizontalGirado.registrar(caso, leerConSecuencia(decodificar, zona(caso.generarCuadro(GIRAR_CADA - 1), GIRAR_CADA).imagen).lectura)
      }
      const filas = [
        `Giro 90° (escenas «normal», ${verticalMotor.total.casos}; ${((performance.now() - inicio) / 1000).toFixed(1)} s):`,
        `  sticker vertical: franja ${pct(verticalFranja.total)}; bucle de ${INTENTOS_MOTOR} intentos (2 girados) con la confirmación del motor ${pct(verticalMotor.total)} (${verticalMotor.total.leidos}/${verticalMotor.total.casos}), erróneas ${verticalMotor.total.erroneos}`,
        `  sticker horizontal, intento girado: ${horizontalGirado.total.leidos} lecturas correctas, ${horizontalGirado.total.erroneos} erróneas`,
        '  tiempos por intento en las escenas en vertical (informativo):',
      ]
      for (const [clave, ms] of tiempos) filas.push(`  ${clave.padEnd(9)} ${resumenMs(ms)}`)
      for (const x of [...verticalMotor.lecturasErroneas, ...horizontalGirado.lecturasErroneas]) filas.push(`  lectura errónea: ${x}`)
      console.log(filas.join('\n'))
    }, 300_000)

    it('el bucle lee todos los stickers en vertical (medido en T4: 24/24) sin erróneas', () => {
      expect(tasa(verticalMotor.total)).toBeGreaterThanOrEqual(1 - MARGEN)
      expect(verticalMotor.lecturasErroneas).toEqual([])
    })

    it('el intento girado no lee nada en los stickers horizontales (supuesto del banco del motor)', () => {
      expect(horizontalGirado.total.leidos).toBe(0)
      expect(horizontalGirado.lecturasErroneas).toEqual([])
    })
  })
}
