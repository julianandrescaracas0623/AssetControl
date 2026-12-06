import { ChecksumException, FormatException, MultiFormatOneDReader, NotFoundException } from '@zxing/library'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CODIGOS_BANCO, casosBanco, generarConCodigo, generarSinCodigo, type Cuadro } from './banco/generador'
import { recortarRegion } from './lectorImagen'
import {
  crearConfirmacion,
  crearDecodificadorZxing,
  crearMotor,
  FALLOS_PARA_ZXING,
  FORMATOS,
  LECTURAS_EAN8,
  lecturasExigidas,
  leerConSecuencia,
  preparador,
  SECUENCIA_ZXING,
  VENTANA_DOBLE_MS,
  VENTANA_EAN8_MS,
  type ConstructorDetector,
  type Intento,
  type Lectura,
} from './lectorMotor'
import { zonaDelIntento } from './regionLectura'

// Spec 023, T4 (req. 4, 7 y 8; A5). El motor elige BarcodeDetector o ZXing por
// característica, cae a ZXing tras 3 fallos y solo entrega una lectura cuando la regla de
// doble lectura lo permite.

/** Un cuadro de luminancia del banco como lo daría el canvas (RGBA, gris). */
function aImageData(cuadro: Cuadro): ImageData {
  const data = new Uint8ClampedArray(cuadro.luminancia.length * 4)
  for (let i = 0; i < cuadro.luminancia.length; i++) {
    const v = cuadro.luminancia[i]
    data.set([v, v, v, 255], i * 4)
  }
  return { width: cuadro.ancho, height: cuadro.alto, data } as unknown as ImageData
}

const VACIA = { width: 1, height: 1, data: new Uint8ClampedArray(4) } as unknown as ImageData

/**
 * Límite propio de las pruebas que pasan varios cuadros reales del banco por ZXing (CPU pura,
 * sin esperas). Medido en T9 (2026-12-05) en el equipo de desarrollo: ~7,6 s la más lenta con
 * la suite sola, ~10 s con `npm run banco` en paralelo y ~12,3 s con dos suites y el banco a la
 * vez, contra los 15 s generales de `vitest.config.ts`: son las más cercanas al límite y las
 * candidatas del fallo intermitente de la T8 (suite corrida tras el banco y el navegador). El
 * margen es de unas tres veces la medida con carga; no cambia lo que comprueban.
 */
const LIMITE_ZXING_MS = 40_000

/** BarcodeDetector simulado: `detect` responde lo que diga la prueba. */
function detectorFalso(soportados: string[], detect: (imagen: ImageData) => Promise<{ rawValue: string; format: string }[]>) {
  const creado = vi.fn()
  class Detector {
    static getSupportedFormats = vi.fn(async () => soportados)
    constructor(opciones: { formats: string[] }) {
      creado(opciones)
    }
    detect = vi.fn(detect)
  }
  return { Detector: Detector as unknown as ConstructorDetector, creado }
}

const leer = (texto: string, format: string) => async () => [{ rawValue: texto, format }]

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('crearMotor: elección del motor (req. 4)', () => {
  it('sin BarcodeDetector usa ZXing', async () => {
    expect('BarcodeDetector' in globalThis).toBe(false)
    expect((await crearMotor()).tipo).toBe('zxing')
    expect((await crearMotor({ detector: null })).tipo).toBe('zxing')
  })

  it('con BarcodeDetector que soporta Code 128 lo usa, limitado a los seis formatos que soporte', async () => {
    const { Detector, creado } = detectorFalso(['qr_code', 'ean_13', 'code_128', 'aztec', 'itf'], leer('AC-0900', 'code_128'))
    const motor = await crearMotor({ detector: Detector })
    expect(motor.tipo).toBe('nativo')
    expect(creado).toHaveBeenCalledWith({ formats: ['code_128', 'ean_13', 'itf'] })
    // Code 128 trae verificador: con el nativo se entrega a la primera.
    expect(await motor.analizar(VACIA, { girar: false, cuadro: 1, ahora: 0 })).toBe('AC-0900')
  })

  it('el BarcodeDetector global también se detecta por característica', async () => {
    const { Detector } = detectorFalso(['code_128'], async () => [])
    vi.stubGlobal('BarcodeDetector', Detector)
    expect((await crearMotor()).tipo).toBe('nativo')
  })

  it('si BarcodeDetector no soporta Code 128, o falla al preguntar, usa ZXing', async () => {
    expect((await crearMotor({ detector: detectorFalso(['qr_code', 'ean_13'], async () => []).Detector })).tipo).toBe('zxing')
    const roto = detectorFalso([], async () => []).Detector
    roto.getSupportedFormats = vi.fn(async () => {
      throw new Error('no')
    })
    expect((await crearMotor({ detector: roto })).tipo).toBe('zxing')
  })

  it('cae a ZXing tras 3 fallos seguidos del nativo (una excepción cuenta como fallo)', async () => {
    expect(FALLOS_PARA_ZXING).toBe(3)
    let respuesta: () => Promise<{ rawValue: string; format: string }[]> = async () => {
      throw new Error('detect falló')
    }
    const { Detector } = detectorFalso(['code_128'], () => respuesta())
    const motor = await crearMotor({ detector: Detector })

    // Dos fallos, un acierto vacío (no es fallo: reinicia la cuenta) y dos fallos más: sigue nativo.
    for (const cuadro of [1, 2]) expect(await motor.analizar(VACIA, { girar: false, cuadro, ahora: cuadro })).toBeNull()
    respuesta = async () => []
    await motor.analizar(VACIA, { girar: false, cuadro: 3, ahora: 3 })
    respuesta = () => {
      throw new Error('lanza sin promesa')
    }
    for (const cuadro of [4, 5]) await motor.analizar(VACIA, { girar: false, cuadro, ahora: cuadro })
    expect(motor.tipo).toBe('nativo')

    await motor.analizar(VACIA, { girar: false, cuadro: 6, ahora: 6 })
    expect(motor.tipo).toBe('zxing')

    // Ya con ZXing: lee de verdad el cuadro (y pide dos lecturas iguales).
    const escena = (n: number) => aImageData(generarConCodigo(CODIGOS_BANCO[0], 640, 360, {}, 1, n ? 77 + n : undefined))
    expect(await motor.analizar(escena(0), { girar: false, cuadro: 7, ahora: 100 })).toBeNull()
    expect(await motor.analizar(escena(1), { girar: false, cuadro: 8, ahora: 200 })).toBe('AC-0900')
  })
})

describe('doble lectura (req. 8, A5)', () => {
  const ac: Lectura = { texto: 'AC-0900', formato: 'code_128' }

  it('ZXing exige dos lecturas en todo formato; el nativo solo en Code 39 e ITF; EAN-8, tres en los dos', () => {
    expect(LECTURAS_EAN8).toBe(3)
    expect(Object.fromEntries(FORMATOS.map((f) => [f, lecturasExigidas('zxing', f)]))).toEqual({
      code_128: 2,
      code_39: 2,
      ean_13: 2,
      ean_8: 3,
      upc_a: 2,
      itf: 2,
    })
    expect(Object.fromEntries(FORMATOS.map((f) => [f, lecturasExigidas('nativo', f)]))).toEqual({
      code_128: 1,
      code_39: 2,
      ean_13: 1,
      ean_8: 3,
      upc_a: 1,
      itf: 2,
    })
  })

  it('dos lecturas idénticas en cuadros distintos dentro de la ventana: se entrega la segunda', () => {
    const c = crearConfirmacion()
    expect(VENTANA_DOBLE_MS).toBe(1500)
    expect(c.proponer(ac, 1, 1000, 2)).toBeNull()
    expect(c.proponer(ac, 2, 1000 + VENTANA_DOBLE_MS, 2)).toEqual(ac)
  })

  it('un intento sin lectura entre las dos no corta la cadena; una lectura distinta sí', () => {
    const c = crearConfirmacion()
    c.proponer(ac, 1, 0, 2)
    expect(c.proponer(null, 2, 100, 2)).toBeNull()
    expect(c.proponer(ac, 3, 200, 2)).toEqual(ac)

    const d = crearConfirmacion()
    d.proponer(ac, 1, 0, 2)
    expect(d.proponer({ texto: 'AC-0901', formato: 'code_128' }, 2, 100, 2)).toBeNull()
    expect(d.proponer(ac, 3, 200, 2)).toBeNull()
  })

  it('el mismo texto en otro formato no confirma', () => {
    const c = crearConfirmacion()
    c.proponer({ texto: '96365878', formato: 'ean_8' }, 1, 0, 2)
    expect(c.proponer({ texto: '96365878', formato: 'code_128' }, 2, 100, 2)).toBeNull()
  })

  it('una lectura única, o la segunda fuera de la ventana, no se entrega', () => {
    const c = crearConfirmacion()
    expect(c.proponer(ac, 1, 0, 2)).toBeNull()
    expect(c.proponer(ac, 2, VENTANA_DOBLE_MS + 1, 2)).toBeNull()
    // La de fuera de ventana empieza otra cadena: la siguiente, a tiempo, sí confirma.
    expect(c.proponer(ac, 3, VENTANA_DOBLE_MS + 200, 2)).toEqual(ac)
  })

  it('el mismo cuadro no se confirma a sí mismo ni entrega dos veces', () => {
    const c = crearConfirmacion()
    c.proponer(ac, 1, 0, 2)
    expect(c.proponer(ac, 1, 10, 2)).toBeNull()
    expect(c.proponer(ac, 2, 20, 2)).toEqual(ac)
    expect(c.proponer(ac, 2, 30, 2)).toBeNull()
    // Sin doble lectura (nativo con verificador) tampoco entrega dos veces por el mismo cuadro.
    const n = crearConfirmacion()
    expect(n.proponer(ac, 5, 0, 1)).toEqual(ac)
    expect(n.proponer(ac, 5, 1, 1)).toBeNull()
    expect(n.proponer(ac, 6, 2, 1)).toEqual(ac)
  })

  it('EAN-8: dos lecturas no bastan; la tercera idéntica, en otro cuadro y dentro de 2 s, sí', () => {
    const e8: Lectura = { texto: '51729011', formato: 'ean_8' }
    expect(VENTANA_EAN8_MS).toBe(2000)
    const c = crearConfirmacion()
    expect(c.proponer(e8, 1, 0, 3)).toBeNull()
    expect(c.proponer(e8, 2, 100, 3)).toBeNull()
    expect(c.proponer(e8, 2, 150, 3)).toBeNull() // el mismo cuadro no cuenta
    expect(c.proponer(e8, 3, VENTANA_EAN8_MS, 3)).toEqual(e8)

    // La tercera fuera de la ventana (contada desde la primera) no entrega; deja de contar la primera.
    const f = crearConfirmacion()
    f.proponer(e8, 1, 0, 3)
    f.proponer(e8, 2, 1000, 3)
    expect(f.proponer(e8, 3, VENTANA_EAN8_MS + 1, 3)).toBeNull()
    expect(f.proponer(e8, 4, VENTANA_EAN8_MS + 100, 3)).toEqual(e8)

    // Una lectura distinta entre medias corta la cadena; un intento vacío no.
    const d = crearConfirmacion()
    d.proponer(e8, 1, 0, 3)
    d.proponer(null, 2, 50, 3)
    d.proponer(e8, 3, 100, 3)
    d.proponer({ texto: 'BDC-0001234', formato: 'code_128' }, 4, 150, 2)
    expect(d.proponer(e8, 5, 200, 3)).toBeNull()
    expect(d.proponer(e8, 6, 250, 3)).toBeNull()
    expect(d.proponer(e8, 7, 300, 3)).toEqual(e8)
  })

  it('EAN-8 pide tres lecturas también con el motor nativo (con ZXing: escena 23250, abajo)', async () => {
    const { Detector } = detectorFalso(['code_128', 'ean_8'], leer('96365878', 'ean_8'))
    const nativo = await crearMotor({ detector: Detector })
    expect(await nativo.analizar(VACIA, { girar: false, cuadro: 1, ahora: 0 })).toBeNull()
    expect(await nativo.analizar(VACIA, { girar: false, cuadro: 2, ahora: 100 })).toBeNull()
    expect(await nativo.analizar(VACIA, { girar: false, cuadro: 3, ahora: 200 })).toBe('96365878')
  })

  it('con el nativo, Code 39 e ITF piden dos lecturas; EAN-13 se entrega a la primera', async () => {
    let siguiente = leer('AC-0901', 'code_39')
    const { Detector } = detectorFalso(['code_128', 'code_39', 'itf', 'ean_13'], () => siguiente())
    const motor = await crearMotor({ detector: Detector })
    expect(await motor.analizar(VACIA, { girar: false, cuadro: 1, ahora: 0 })).toBeNull()
    expect(await motor.analizar(VACIA, { girar: false, cuadro: 2, ahora: 100 })).toBe('AC-0901')

    siguiente = leer('12345670', 'itf')
    expect(await motor.analizar(VACIA, { girar: false, cuadro: 3, ahora: 200 })).toBeNull()
    expect(await motor.analizar(VACIA, { girar: false, cuadro: 4, ahora: 300 })).toBe('12345670')

    siguiente = leer('7701234567897', 'ean_13')
    expect(await motor.analizar(VACIA, { girar: false, cuadro: 5, ahora: 400 })).toBe('7701234567897')
  })

  it('con ZXing una sola lectura no se entrega; la segunda, en otro cuadro de la misma escena, sí', async () => {
    const motor = await crearMotor({ detector: null })
    const codigo = CODIGOS_BANCO[3]
    const a = aImageData(generarConCodigo(codigo, 640, 360, {}, 5))
    const b = aImageData(generarConCodigo(codigo, 640, 360, {}, 5, 991))
    expect(await motor.analizar(a, { girar: false, cuadro: 1, ahora: 0 })).toBeNull()
    expect(await motor.analizar(a, { girar: false, cuadro: 1, ahora: 50 })).toBeNull()
    expect(await motor.analizar(b, { girar: false, cuadro: 2, ahora: 100 })).toBe(codigo.texto)
  })

  it('con ZXing, el cuadro completo de lado se gira antes de leer (sticker en vertical)', async () => {
    const motor = await crearMotor({ detector: null })
    const deLado = (semillaRuido?: number) => {
      const c = generarConCodigo(CODIGOS_BANCO[2], 640, 360, {}, 9, semillaRuido)
      // Escena girada 90° antihoraria: el sticker queda vertical en un cuadro de 360×640.
      const datos = new Uint8ClampedArray(c.luminancia.length)
      for (let y = 0; y < c.alto; y++) for (let x = 0; x < c.ancho; x++) datos[(c.ancho - 1 - x) * c.alto + y] = c.luminancia[y * c.ancho + x]
      return aImageData({ ancho: c.alto, alto: c.ancho, luminancia: datos })
    }
    expect(await motor.analizar(deLado(), { girar: false, cuadro: 1, ahora: 0 })).toBeNull()
    expect(await motor.analizar(deLado(3), { girar: false, cuadro: 2, ahora: 100 })).toBeNull()
    expect(await motor.analizar(deLado(4), { girar: true, cuadro: 3, ahora: 200 })).toBeNull()
    expect(await motor.analizar(deLado(5), { girar: true, cuadro: 4, ahora: 300 })).toBe('AC-0901')
  })
})

describe('falsos positivos medidos en el banco (T1, T3)', () => {
  // Cuadros del banco que dieron una lectura errónea con una sola lectura, cada uno con el
  // intento que la produjo. «Otro cuadro» = misma escena con otro ruido de sensor (la cámara
  // quieta frente al sticker; `generarCuadro(n)`).
  const CASOS: { semilla: number; intento: Intento; erronea: Lectura }[] = [
    // T1: lector de entonces (crudo, normal), `inclinada_10`, 960×540, Code 128 «BDC-0001234».
    { semilla: 23249, intento: { contraste: false, invertido: false }, erronea: { texto: '51729011', formato: 'ean_8' } },
    // T3: contraste estirado, normal, `modulo_1.2`, 960×540, Code 128 «BDC-0001234».
    { semilla: 23418, intento: { contraste: true, invertido: false }, erronea: { texto: 'E/4"00-"2!.', formato: 'code_128' } },
    // T3: contraste estirado, invertido, `modulo_1.2`, 960×540, EAN-13 «7701234567897».
    { semilla: 23430, intento: { contraste: true, invertido: true }, erronea: { texto: '96365878', formato: 'ean_8' } },
  ]
  const casos = casosBanco()

  it.each(CASOS)('la lectura errónea de la semilla $semilla no se entrega sola ni fuera de la ventana', ({ semilla, intento, erronea }) => {
    const caso = casos.find((c) => c.semilla === semilla)!
    expect(caso.ancho).toBe(960)
    const a = caso.generar()
    // El cuadro del banco sigue dando la lectura errónea con el intento que la produjo.
    const decodificar = crearDecodificadorZxing()
    expect(decodificar(preparador({ ancho: a.ancho, alto: a.alto, datos: a.luminancia })(intento), a.ancho, a.alto)).toEqual(erronea)

    // Regla de ZXing: ni sola, ni seguida de otra lectura, ni del mismo cuadro, ni repetida fuera de la ventana.
    const c = crearConfirmacion()
    expect(c.proponer(erronea, 1, 0, 2)).toBeNull()
    expect(c.proponer(erronea, 1, 10, 2)).toBeNull()
    expect(c.proponer({ texto: caso.codigo!.texto, formato: 'code_128' }, 2, 100, 2)).toBeNull()
    const fuera = crearConfirmacion()
    expect(fuera.proponer(erronea, 1, 0, 2)).toBeNull()
    expect(fuera.proponer(erronea, 2, VENTANA_DOBLE_MS + 1, 2)).toBeNull()
  })

  it.each(CASOS)(
    'el motor ZXing, con la región de lectura del bucle, no entrega la errónea de la semilla $semilla en 8 cuadros de la escena',
    async ({ semilla, erronea }) => {
      const caso = casos.find((c) => c.semilla === semilla)!
      const motor = await crearMotor({ detector: null })
      const entregas: (string | null)[] = []
      for (let n = 1; n <= 8; n++) {
        const cuadro = caso.generarCuadro(n - 1)
        const { region, girar } = zonaDelIntento(n, cuadro.ancho, cuadro.alto, cuadro.ancho, cuadro.alto)
        const zona = recortarRegion(cuadro.luminancia, cuadro.ancho, cuadro.alto, region)
        entregas.push(await motor.analizar(aImageData({ ancho: zona.ancho, alto: zona.alto, luminancia: zona.datos }), { girar, cuadro: n, ahora: n * 250 }))
      }
      expect(entregas).not.toContain(erronea.texto)
    },
    LIMITE_ZXING_MS,
  )

  it('límite conocido: ni las tres lecturas de EAN-8 protegen de un error estable de la escena', () => {
    // Medido en T4: en la escena 23249 (Code 128 «BDC-0001234» inclinado 10°, 960×540) la
    // secuencia sobre el cuadro COMPLETO da el EAN-8 «51729011» en los cuadros n = 3, 4 y 5
    // seguidos (y en 1 y 10 de 0–11); con la regla de EAN-8 (tres lecturas, decisión del humano
    // del 2026-12-04) se entrega al tercero. La franja no lo lee en esa escena (prueba de arriba).
    const caso = casos.find((c) => c.semilla === 23249)!
    const decodificar = crearDecodificadorZxing()
    const lecturas = [3, 4, 5].map((n) => {
      const c = caso.generarCuadro(n)
      return leerConSecuencia(decodificar, { ancho: c.ancho, alto: c.alto, datos: c.luminancia }).lectura
    })
    const c = crearConfirmacion()
    expect(c.proponer(lecturas[0], 1, 0, 3)).toBeNull()
    expect(c.proponer(lecturas[1], 2, 100, 3)).toBeNull()
    expect(c.proponer(lecturas[2], 3, 200, 3)).toEqual({ texto: '51729011', formato: 'ean_8' })
  })

  it('límite conocido: el motor ZXing entrega el EAN-8 falso de la escena 23250 al tercer cuadro de la franja', async () => {
    // Medido en T4: en la vecina 23250 la franja central lee el EAN-8 «51729011» en los 12
    // cuadros probados (0–11, distinto ruido): el error es de la escena, no del ruido, y ni dos
    // ni tres lecturas lo filtran. El banco lo cuenta como lectura errónea del motor
    // (tasks.md, T4; P9 sigue abierta). Esta prueba fija ese dato y que antes del tercero no sale.
    const caso = casos.find((c) => c.semilla === 23250)!
    const motor = await crearMotor({ detector: null })
    const entregas: (string | null)[] = []
    for (let n = 1; n <= 3; n++) {
      const cuadro = caso.generarCuadro(n - 1)
      const { region, girar } = zonaDelIntento(n, cuadro.ancho, cuadro.alto, cuadro.ancho, cuadro.alto)
      expect(girar).toBe(false)
      const zona = recortarRegion(cuadro.luminancia, cuadro.ancho, cuadro.alto, region)
      entregas.push(await motor.analizar(aImageData({ ancho: zona.ancho, alto: zona.alto, luminancia: zona.datos }), { girar, cuadro: n, ahora: n * 250 }))
    }
    expect(entregas).toEqual([null, null, '51729011'])
  })
})

describe('ZXing en el motor', () => {
  it('la secuencia es contraste estirado y luego normal e invertido (req. 7)', () => {
    expect(SECUENCIA_ZXING).toEqual([
      { contraste: true, invertido: false },
      { contraste: true, invertido: true },
    ])
  })

  it('un cuadro sin código no deja avisos en la consola (A8) ni lecturas (A3)', async () => {
    const aviso = vi.spyOn(console, 'warn')
    const error = vi.spyOn(console, 'error')
    const motor = await crearMotor({ detector: null })
    for (const [n, tipo] of (['ruido', 'texto', 'vacio'] as const).entries()) {
      expect(await motor.analizar(aImageData(generarSinCodigo(tipo, 640, 360, 1)), { girar: false, cuadro: n, ahora: n })).toBeNull()
    }
    expect(aviso).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  }, LIMITE_ZXING_MS)

  it('una imagen vacía no se decodifica', () => {
    expect(crearDecodificadorZxing()(new Uint8ClampedArray(0), 0, 0)).toBeNull()
  })

  // Spec 023, T5: deuda (d) de la revisión de T4.
  it('crearDecodificadorZxing relanza las excepciones inesperadas (no las de «no hay código»)', () => {
    const decode = vi.spyOn(MultiFormatOneDReader.prototype, 'decode')
    try {
      const decodificar = crearDecodificadorZxing()
      decode.mockImplementationOnce(() => {
        throw new TypeError('inesperada')
      })
      expect(() => decodificar(new Uint8ClampedArray(4), 2, 2)).toThrow('inesperada')
      for (const Excepcion of [NotFoundException, ChecksumException, FormatException]) {
        decode.mockImplementationOnce(() => {
          throw new Excepcion()
        })
        expect(decodificar(new Uint8ClampedArray(4), 2, 2)).toBeNull()
      }
    } finally {
      decode.mockRestore()
    }
  })

  it('en el motor, una excepción inesperada de ZXing cuenta como intento fallido: sin lectura y la cadena se reinicia', async () => {
    const consola = (['log', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m))
    const decode = vi.spyOn(MultiFormatOneDReader.prototype, 'decode')
    try {
      const motor = await crearMotor({ detector: null })
      const codigo = CODIGOS_BANCO[0]
      const escena = (ruido?: number) => aImageData(generarConCodigo(codigo, 640, 360, {}, 1, ruido))
      expect(await motor.analizar(escena(), { girar: false, cuadro: 1, ahora: 0 })).toBeNull()
      decode.mockImplementationOnce(() => {
        throw new TypeError('inesperada')
      })
      await expect(motor.analizar(escena(11), { girar: false, cuadro: 2, ahora: 100 })).resolves.toBeNull()
      // Sin el reinicio, esta lectura confirmaría la del cuadro 1; tras el fallo hacen falta dos nuevas.
      expect(await motor.analizar(escena(12), { girar: false, cuadro: 3, ahora: 200 })).toBeNull()
      expect(await motor.analizar(escena(13), { girar: false, cuadro: 4, ahora: 300 })).toBe(codigo.texto)
      for (const espia of consola) expect(espia).not.toHaveBeenCalled()
    } finally {
      decode.mockRestore()
      consola.forEach((espia) => espia.mockRestore())
    }
  })

  it('la caída a ZXing a mitad de una cadena de confirmación reinicia la cuenta', async () => {
    const codigo = CODIGOS_BANCO[2] // Code 39 «AC-0901»: con el nativo también pide dos lecturas.
    let respuesta: () => Promise<{ rawValue: string; format: string }[]> = leer(codigo.texto, 'code_39')
    const { Detector } = detectorFalso(['code_128', 'code_39'], () => respuesta())
    const motor = await crearMotor({ detector: Detector })
    expect(await motor.analizar(VACIA, { girar: false, cuadro: 1, ahora: 0 })).toBeNull()
    respuesta = async () => {
      throw new Error('detect falló')
    }
    for (const cuadro of [2, 3, 4]) expect(await motor.analizar(VACIA, { girar: false, cuadro, ahora: cuadro * 10 })).toBeNull()
    expect(motor.tipo).toBe('zxing')
    // ZXing lee el mismo código: sin el reinicio confirmaría la lectura nativa del cuadro 1.
    const escena = (ruido?: number) => aImageData(generarConCodigo(codigo, 640, 360, {}, 1, ruido))
    expect(await motor.analizar(escena(), { girar: false, cuadro: 5, ahora: 50 })).toBeNull()
    expect(await motor.analizar(escena(21), { girar: false, cuadro: 6, ahora: 60 })).toBe(codigo.texto)
  })
})
