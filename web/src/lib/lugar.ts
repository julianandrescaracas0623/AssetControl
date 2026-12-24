import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'

import { CLAVE_ACTIVOS } from '@/lib/activos'
import { api, ErrorApi, type Esquemas, type Ubicacion } from '@/lib/api/cliente'
import { normalizarBusqueda, rutaDe } from '@/lib/catalogo'
import { formatEntero } from '@/lib/format'
import { useApiAutenticada, useSesion } from '@/lib/sesion'
import { CLAVE_SESIONES } from '@/lib/sesiones'

// Contar por lugar (spec 027): la lista de lo que debería haber en un lugar, lo que la
// persona va marcando y su envío en lotes. Lo marcado es un borrador de la pestaña: no
// cuenta en el avance hasta que el servidor responde (ADR-002: no hay cola sin conexión).

export type ActivoDeLugar = Esquemas['ActivoDeLugar']
export type Metodo = Esquemas['VerificarLoteBody']['metodo']
type ItemLote = Esquemas['VerificarLoteBody']['verificaciones'][number]

/** Un activo marcado como visto y aún no guardado. */
export interface Marca {
  /** `id` de la verificación: el mismo en cada reintento (R2); cambia si cambia lo marcado. */
  id: string
  metodo: Metodo
  estado: 'ok' | 'danado'
  nota: string
  /** Dónde se vio, si no fue en este lugar (R6: el activo no se mueve). */
  otra?: string
}
export type Marcas = Record<string, Marca>

// --- Cómo se nombra un activo --------------------------------------------------------------

/** El dato si dice algo: «No aplica» y los vacíos no aportan al reconocer un activo. */
export function dato(valor: string | null | undefined): string | null {
  const limpio = valor?.trim()
  return limpio && !/^(no aplica|n\/?a|ninguno|-+)$/i.test(limpio) ? limpio : null
}

/** ¿`largo` dice todo lo de `corto`? Sin contar tildes, mayúsculas ni «de», «con», «para». */
function contiene(largo: string, corto: string): boolean {
  const palabras = (t: string) => normalizarBusqueda(t).split(/[^a-z0-9ñ]+/).filter((p) => p && !/^(de|con|para|del|la|el)$/.test(p))
  const tiene = new Set(palabras(largo))
  return palabras(corto).every((p) => tiene.has(p))
}

/**
 * Nombre que distingue: el subtipo suele repetir el nombre con el detalle («Archivador» y
 * «Archivador con 6 gavetas»); entonces gana el subtipo. Si dicen lo mismo, el nombre.
 */
export function nombreVisible(a: Pick<ActivoDeLugar, 'nombre' | 'subtipo'>): string {
  const subtipo = dato(a.subtipo)
  return subtipo && contiene(subtipo, a.nombre) && !contiene(a.nombre, subtipo) ? subtipo : a.nombre
}

/** Segunda línea: marca y modelo; sin ellos, el subtipo si agrega algo, o la categoría. */
export function detalleVisible(a: ActivoDeLugar): string {
  const [marca, modelo] = [dato(a.marca), dato(a.modelo)]
  // «Power» y «Power 1000»: el modelo ya trae la marca.
  const fabricante = marca && modelo && contiene(modelo, marca) ? modelo : [marca, modelo].filter(Boolean).join(' ')
  if (fabricante) return fabricante
  const subtipo = dato(a.subtipo)
  return subtipo && !contiene(nombreVisible(a), subtipo) ? subtipo : a.categoria.nombre
}

export function coincide(a: ActivoDeLugar, texto: string): boolean {
  const q = normalizarBusqueda(texto)
  return !q || normalizarBusqueda([a.codigo, a.nombre, a.subtipo, a.marca, a.modelo, a.serial].filter(Boolean).join(' ')).includes(q)
}

// --- Cómo va cada uno ---------------------------------------------------------------------

/** Cómo está un activo en este conteo: lo marcado manda sobre lo guardado. */
export function situacion(activo: ActivoDeLugar, marca: Marca | undefined, lugarId: string, ubicaciones: Ubicacion[]) {
  const guardado = activo.verificacion
  const visto = Boolean(marca ?? guardado)
  const danado = marca ? marca.estado === 'danado' : guardado?.estado_fisico === 'danado'
  const otra = marca
    ? marca.otra && rutaDe(ubicaciones, marca.otra)
    : guardado && guardado.ubicacion_encontrada.id !== lugarId
      ? guardado.ubicacion_encontrada.ruta
      : undefined
  const texto = !visto ? 'Sin ver' : [danado ? 'Visto con daño' : 'Visto', otra && `en ${otra}`].filter(Boolean).join(' ')
  return { visto, danado: Boolean(danado), otra: otra || undefined, novedad: Boolean(danado || otra), texto }
}

export const textoVistos = (n: number) => `${formatEntero(n)} ${n === 1 ? 'visto' : 'vistos'}`
export const textoGuardar = (n: number) => (n === 0 ? 'Marca lo que veas' : `Guardar ${textoVistos(n)}`)

// --- Datos ----------------------------------------------------------------------------------

const claveLugar = (sesionId: string | undefined, id: string | undefined) => [...CLAVE_SESIONES, 'lugar', sesionId, id]

export function useLugar(sesionId: string | undefined, id: string | undefined) {
  const conToken = useApiAutenticada()
  return useQuery({
    queryKey: claveLugar(sesionId, id),
    enabled: Boolean(sesionId && id),
    retry: false,
    queryFn: () => conToken((t) => api.verLugar(t, sesionId!, id!)),
  })
}

// --- Enviar ---------------------------------------------------------------------------------

/** El servidor admite 25 por lote y 4 KB por petición (con margen). */
export const MAX_POR_LOTE = 20
const MAX_BYTES = 3800
const bytes = (valor: unknown) => new TextEncoder().encode(JSON.stringify(valor)).length

/** Reparte lo marcado en lotes que el servidor acepta, sin mezclar métodos. */
export function lotes(marcas: Marcas, ubicacionId: string, ahora = new Date()): Esquemas['VerificarLoteBody'][] {
  const salida: Esquemas['VerificarLoteBody'][] = []
  for (const metodo of ['lista', 'escaneo'] as const) {
    let actual: Esquemas['VerificarLoteBody'] | null = null
    for (const [activoId, m] of Object.entries(marcas).filter(([, x]) => x.metodo === metodo)) {
      const item: ItemLote = {
        id: m.id,
        activo_id: activoId,
        estado_fisico: m.estado,
        ...(m.nota.trim() ? { nota: m.nota.trim() } : {}),
        ...(m.otra ? { ubicacion_encontrada_id: m.otra } : {}),
      }
      if (!actual || actual.verificaciones.length >= MAX_POR_LOTE || bytes(actual) + bytes(item) + 1 > MAX_BYTES) {
        actual = { metodo, ubicacion_encontrada_id: ubicacionId, ocurrido_en: ahora.toISOString(), verificaciones: [] }
        salida.push(actual)
      }
      actual.verificaciones.push(item)
    }
  }
  return salida
}

export type ResultadoEnvio = {
  /** Guardados (también los que ya lo estaban por un intento anterior). */
  guardados: string[]
  /** El servidor no los admite: dados de baja o inexistentes. */
  rechazados: string[]
  /** Lo que detuvo el envío: `sin_respuesta` se puede reintentar sin duplicar. */
  fallo: 'sin_respuesta' | 'sesion_cerrada' | { mensaje: string } | null
}

/** Envía lo marcado, lote por lote, y vuelve a pedir lo que cambió. */
export function useEnviarVistos(sesionId: string | undefined, ubicacionId: string | undefined) {
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  return useCallback(
    async (marcas: Marcas): Promise<ResultadoEnvio> => {
      const salida: ResultadoEnvio = { guardados: [], rechazados: [], fallo: null }
      try {
        for (const lote of lotes(marcas, ubicacionId!)) {
          const { resultados } = await conToken((t) => api.verificarLote(t, sesionId!, lote))
          for (const r of resultados) {
            const guardado = r.resultado === 'guardada' || r.resultado === 'ya_guardada'
            ;(guardado ? salida.guardados : salida.rechazados).push(r.activo_id)
          }
        }
      } catch (error) {
        const ambiguo = !(error instanceof ErrorApi) || error.status === 0 || error.status === 408 || error.status >= 500
        salida.fallo = ambiguo ? 'sin_respuesta' : error.code === 'sesion_cerrada' ? 'sesion_cerrada' : { mensaje: error.message }
      }
      // El lugar se espera: la pantalla no puede mostrar «sin ver» lo que acaba de guardar.
      for (const parte of ['detalle', 'pendientes', 'verificacion']) {
        void cliente.invalidateQueries({ queryKey: [...CLAVE_SESIONES, parte] })
      }
      for (const id of salida.guardados) void cliente.invalidateQueries({ queryKey: [...CLAVE_ACTIVOS, 'historial', id] })
      if (salida.fallo !== 'sesion_cerrada') await cliente.invalidateQueries({ queryKey: claveLugar(sesionId, ubicacionId) })
      return salida
    },
    [conToken, cliente, sesionId, ubicacionId],
  )
}

// --- Borrador -------------------------------------------------------------------------------

function leer(clave: string): Marcas {
  try {
    return JSON.parse(window.sessionStorage.getItem(clave) ?? '{}') as Marcas
  } catch {
    return {}
  }
}

function escribir(clave: string, marcas: Marcas) {
  try {
    if (Object.keys(marcas).length > 0) window.sessionStorage.setItem(clave, JSON.stringify(marcas))
    else window.sessionStorage.removeItem(clave)
  } catch {
    // Sin almacenamiento de la pestaña: queda en memoria.
  }
}

/**
 * Lo marcado en un lugar. Sobrevive a salir y volver en la misma pestaña (abrir otro
 * activo, el historial); es de esta persona, esta sesión y este lugar.
 */
export function useMarcas(sesionId: string, ubicacionId: string) {
  const usuario = useSesion().sesion?.usuario.id
  const clave = `assetcontrol.vistos.${usuario}.${sesionId}.${ubicacionId}`
  const [marcas, setMarcas] = useState<Marcas>(() => leer(clave))
  const vigentes = useRef(marcas)

  const cambiar = useCallback(
    (cambio: (antes: Marcas) => Marcas) => {
      const nuevas = cambio(vigentes.current)
      vigentes.current = nuevas
      escribir(clave, nuevas)
      setMarcas(nuevas)
    },
    [clave],
  )

  /** Marca o cambia un activo; `null` quita la marca. Cada cambio es otra verificación. */
  const marcar = useCallback(
    (activoId: string, datos: Partial<Omit<Marca, 'id'>> | null) =>
      cambiar((antes) => {
        const resto = { ...antes }
        delete resto[activoId]
        if (!datos) return resto
        const base = antes[activoId] ?? { metodo: 'lista' as const, estado: 'ok' as const, nota: '' }
        return { ...antes, [activoId]: { ...base, ...datos, id: crypto.randomUUID() } }
      }),
    [cambiar],
  )

  /** Quita las marcas ya resueltas, salvo que hayan cambiado mientras se enviaban. */
  const soltar = useCallback(
    (activos: string[], enviadas: Marcas) =>
      cambiar((antes) => Object.fromEntries(Object.entries(antes).filter(([id, m]) => !(activos.includes(id) && enviadas[id]?.id === m.id)))),
    [cambiar],
  )

  return { marcas, marcar, soltar }
}
