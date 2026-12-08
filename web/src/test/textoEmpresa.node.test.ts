import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// Spec 025, T2 (req. 10; A4; plan §2; prueba de Node: lee archivos, la tipa
// tsconfig.node.json). AssetControl es para empresas de cualquier sector: el código de
// la web no dice «clínica» salvo en la lista permitida (un identificador y los datos
// ficticios de las maquetas). No recorre las pruebas (`*.test.*`) ni `src/test/`.

const SRC = path.resolve(import.meta.dirname, '..')

const PALABRA = /cl[ií]nica/i

/**
 * Fuera de esta tarea: la consola de plataforma la cambia la T3, que vacía esta lista.
 * Rutas relativas a `src`, con `/`; las que terminan en `/` son carpetas.
 */
const EXCLUIDOS_POR_AHORA: readonly string[] = ['routes/plataforma/', 'lib/api/plataforma.ts']

/** Líneas exactas (sin sangría) que pueden conservar la palabra, por archivo. */
const PERMITIDAS: Readonly<Record<string, readonly string[]>> = {
  // Identificador (variable local con el nombre del tenant): no es un texto.
  'components/app/AppShell.tsx': [
    "const clinica = useSesion().sesion?.tenant.nombre ?? ''",
    '{iniciales(clinica)}',
    '<span className="block truncate font-medium text-sidebar-foreground">{clinica}</span>',
  ],
  // Datos ficticios de las maquetas: «Clínica Demo» es un valor, no un rótulo.
  'mocks/datos-ficticios.ts': [
    '// real: "Clínica Demo", personas y cifras inventadas. Las cifras agregadas',
    "export const CLINICA = { nombre: 'Clínica Demo', ciudad: 'Cartago' }",
  ],
}

function fuentes(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const completo = path.join(dir, nombre)
    if (statSync(completo).isDirectory()) return fuentes(completo)
    return /\.tsx?$/.test(nombre) && !/\.test\.tsx?$/.test(nombre) ? [completo] : []
  })
}

const relativa = (archivo: string) => path.relative(SRC, archivo).split(path.sep).join('/')

const excluido = (rel: string) =>
  rel.startsWith('test/') || EXCLUIDOS_POR_AHORA.some((e) => (e.endsWith('/') ? rel.startsWith(e) : rel === e))

/** Cada línea con la palabra: `archivo:línea: texto`. */
function menciones(): { rel: string; numero: number; texto: string }[] {
  return fuentes(SRC)
    .map((archivo) => ({ archivo, rel: relativa(archivo) }))
    .filter(({ rel }) => !excluido(rel))
    .flatMap(({ archivo, rel }) =>
      readFileSync(archivo, 'utf8')
        .split(/\r?\n/)
        .map((linea, i) => ({ rel, numero: i + 1, texto: linea.trim() }))
        .filter(({ texto }) => PALABRA.test(texto)),
    )
}

describe('texto «empresa» en lugar de «clínica» (spec 025)', () => {
  it('recorre el código de la web', () => {
    const todas = fuentes(SRC).map(relativa)
    expect(todas.length).toBeGreaterThan(100)
    expect(todas).toContain('components/app/AppShell.tsx')
    expect(todas).toContain('lib/api/schema.d.ts')
  })

  it('ningún archivo dice «clínica» fuera de la lista permitida', () => {
    const sobrantes = menciones()
      .filter(({ rel, texto }) => !(PERMITIDAS[rel] ?? []).includes(texto))
      .map(({ rel, numero, texto }) => `${rel}:${numero}: ${texto}`)
    expect(sobrantes).toEqual([])
  })

  it('la lista permitida no tiene entradas obsoletas', () => {
    const vistas = menciones()
    const obsoletas = Object.entries(PERMITIDAS).flatMap(([rel, lineas]) =>
      lineas.filter((linea) => !vistas.some((m) => m.rel === rel && m.texto === linea)).map((linea) => `${rel}: ${linea}`),
    )
    expect(obsoletas).toEqual([])
  })
})
