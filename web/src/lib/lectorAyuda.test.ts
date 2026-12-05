import { describe, expect, it } from 'vitest'

import {
  crearAyuda,
  crearRitmoExposicion,
  DURACION_CAUSA_MS,
  ESPERA_PISTA_MS,
  HISTERESIS_LUZ,
  PISTAS,
  ROTACION_PISTA_MS,
  TEXTO_AYUDA,
  UMBRAL_POCA_LUZ,
  UMBRAL_REFLEJO,
  type EntradaAyuda,
  type EstadoAyuda,
} from './lectorAyuda'

// Spec 023, T5 (req. 11–13, A6). Reloj falso: cada prueba pasa `ahora` a mano.

const NORMAL = { luz: 128, saturacion: 0 }
const OSCURO = { luz: 30, saturacion: 0 }
const SATURADO = { luz: 200, saturacion: 0.2 }

/** Alimenta la máquina con cuadros cada `paso` ms de `desde` a `hasta` (incluido). */
function correr(
  ayuda: ReturnType<typeof crearAyuda>,
  desde: number,
  hasta: number,
  luz: Pick<EntradaAyuda, 'luz' | 'saturacion'>,
  paso = 100,
): (EstadoAyuda | null)[] {
  const salida: (EstadoAyuda | null)[] = []
  for (let t = desde; t <= hasta; t += paso) salida.push(ayuda.actualizar({ ...luz, hayLectura: false, ahora: t }))
  return salida
}

describe('constantes (plan §1)', () => {
  it('umbrales y tiempos iniciales de la spec', () => {
    expect(UMBRAL_POCA_LUZ).toBe(55)
    expect(UMBRAL_REFLEJO).toBe(0.06)
    expect(DURACION_CAUSA_MS).toBe(1000)
    expect(ESPERA_PISTA_MS).toBe(4000)
    expect(ROTACION_PISTA_MS).toBe(4000)
    expect(PISTAS.map((p) => TEXTO_AYUDA[p])).toEqual([
      'Acerca el sticker',
      'Aleja un poco el sticker',
      'Inclínalo para evitar el reflejo',
      'Mantén el teléfono quieto',
    ])
    expect(TEXTO_AYUDA.poca_luz).toBe('Poca luz')
    expect(TEXTO_AYUDA.reflejo).toBe('Reflejo: inclina el sticker')
  })
})

describe('poca luz (req. 11)', () => {
  it('avisa tras 1 s seguido por debajo del umbral, no antes', () => {
    const a = crearAyuda()
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 0 })).toBeNull()
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 999 })).toBeNull()
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 1000 })).toBe('poca_luz')
  })

  it('justo en el umbral no es poca luz', () => {
    const a = crearAyuda()
    expect(correr(a, 0, 2000, { luz: UMBRAL_POCA_LUZ, saturacion: 0 })).not.toContain('poca_luz')
  })

  it('un cuadro con luz corta la cuenta: la oscuridad debe ser seguida', () => {
    const a = crearAyuda()
    correr(a, 0, 900, OSCURO)
    a.actualizar({ ...NORMAL, hayLectura: false, ahora: 950 })
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 1000 })).toBeNull()
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 1999 })).toBeNull()
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 2000 })).toBe('poca_luz')
  })

  it('con histéresis: rondar el umbral no hace parpadear el aviso', () => {
    const a = crearAyuda()
    correr(a, 0, 1000, OSCURO)
    // Alterna justo por encima y por debajo del umbral: sigue «Poca luz».
    const alternando: (EstadoAyuda | null)[] = []
    for (let t = 1100; t <= 3000; t += 100) {
      const luz = t % 200 === 0 ? UMBRAL_POCA_LUZ + 2 : UMBRAL_POCA_LUZ - 2
      alternando.push(a.actualizar({ luz, saturacion: 0, hayLectura: false, ahora: t }))
    }
    expect(new Set(alternando)).toEqual(new Set(['poca_luz']))
    // Por encima del umbral pero dentro de la histéresis, tampoco se quita.
    expect(correr(a, 3100, 6000, { luz: UMBRAL_POCA_LUZ + HISTERESIS_LUZ - 1, saturacion: 0 })).not.toContain(null)
    // Con luz suficiente durante 1 s, se quita.
    expect(a.actualizar({ ...NORMAL, hayLectura: true, ahora: 6100 })).toBe('poca_luz')
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 7099 })).toBe('poca_luz')
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 7100 })).toBeNull()
  })

  it('un cuadro sin medir (luz null) no cambia nada', () => {
    const a = crearAyuda()
    a.actualizar({ ...OSCURO, hayLectura: false, ahora: 0 })
    a.actualizar({ luz: null, saturacion: null, hayLectura: false, ahora: 500 })
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 1000 })).toBe('poca_luz')
  })
})

describe('reflejo (req. 12)', () => {
  it('avisa tras 1 s seguido por encima del umbral de saturados, no antes ni en el umbral', () => {
    const a = crearAyuda()
    expect(a.actualizar({ ...SATURADO, hayLectura: false, ahora: 0 })).toBeNull()
    expect(a.actualizar({ ...SATURADO, hayLectura: false, ahora: 999 })).toBeNull()
    expect(a.actualizar({ ...SATURADO, hayLectura: false, ahora: 1000 })).toBe('reflejo')

    const b = crearAyuda()
    expect(correr(b, 0, 2000, { luz: 200, saturacion: UMBRAL_REFLEJO })).not.toContain('reflejo')
  })

  it('con histéresis: no parpadea en el umbral y se quita tras 1 s por debajo', () => {
    const a = crearAyuda()
    correr(a, 0, 1000, SATURADO)
    expect(new Set(correr(a, 1100, 3000, { luz: 200, saturacion: UMBRAL_REFLEJO - 0.01 }))).toEqual(new Set(['reflejo']))
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 3100 })).toBe('reflejo')
    // Al quitarse el reflejo queda la pista (ya pasaron 4 s sin lectura).
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 4100 })).toBe('pista_acercar')
    expect(a.actualizar({ ...NORMAL, hayLectura: true, ahora: 4200 })).toBeNull()
  })
})

describe('pista (req. 13)', () => {
  it('aparece a los 4 s sin lectura y rota cada 4 s entre las cuatro, en orden', () => {
    const a = crearAyuda()
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 0 })).toBeNull()
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 3999 })).toBeNull()
    const vistas = [4000, 7999, 8000, 12000, 16000, 20000].map((ahora) => a.actualizar({ ...NORMAL, hayLectura: false, ahora }))
    expect(vistas).toEqual(['pista_acercar', 'pista_acercar', 'pista_alejar', 'pista_inclinar', 'pista_quieto', 'pista_acercar'])
  })

  it('desaparece al leer y la espera vuelve a contar desde la lectura', () => {
    const a = crearAyuda()
    a.actualizar({ ...NORMAL, hayLectura: false, ahora: 0 })
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 9000 })).toBe('pista_alejar')
    expect(a.actualizar({ ...NORMAL, hayLectura: true, ahora: 9100 })).toBeNull()
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 13099 })).toBeNull()
    // Tras la nueva espera vuelve a empezar por la primera pista.
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 13100 })).toBe('pista_acercar')
  })

  it('poca luz y reflejo tienen prioridad sobre la pista; reflejo sobre poca luz', () => {
    const a = crearAyuda()
    correr(a, 0, 5000, NORMAL)
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 5100 })).toBe('pista_acercar')
    expect(correr(a, 5200, 6200, OSCURO).at(-1)).toBe('poca_luz')
    // Oscuro con un brillo fuerte: reflejo.
    expect(correr(a, 6300, 7300, { luz: 30, saturacion: 0.2 }).at(-1)).toBe('reflejo')
    // Sin causas, vuelve la pista (la espera sigue contando: no hubo lectura).
    const despues = correr(a, 7400, 9000, NORMAL)
    expect(despues.at(-1)).toMatch(/^pista_/)
  })

  it('reiniciar vuelve al inicio: sin avisos y la espera cuenta desde ese instante', () => {
    const a = crearAyuda()
    correr(a, 0, 6000, OSCURO)
    a.reiniciar(10_000)
    expect(a.actualizar({ ...OSCURO, hayLectura: false, ahora: 10_500 })).toBeNull()
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 13_999 })).toBeNull()
    expect(a.actualizar({ ...NORMAL, hayLectura: false, ahora: 14_000 })).toBe('pista_acercar')
  })
})

describe('ritmo de la exposición ante reflejo', () => {
  it('un paso al entrar en reflejo y otro por cada segundo que siga; fuera de él se reinicia', () => {
    const ritmo = crearRitmoExposicion()
    expect(ritmo(null, 0)).toBe(false)
    expect(ritmo('pista_acercar', 100)).toBe(false)
    expect(ritmo('reflejo', 1000)).toBe(true)
    expect(ritmo('reflejo', 1500)).toBe(false)
    expect(ritmo('reflejo', 1999)).toBe(false)
    expect(ritmo('reflejo', 2000)).toBe(true)
    expect(ritmo('reflejo', 3000)).toBe(true)
    expect(ritmo('poca_luz', 3100)).toBe(false)
    expect(ritmo('reflejo', 3200)).toBe(true)
  })
})
