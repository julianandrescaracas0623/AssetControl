import { useQuery } from '@tanstack/react-query'

import { aPrecioCanonico, CLAVE_ACTIVOS } from '@/lib/activos'
import { api, type Esquemas } from '@/lib/api/cliente'
import { formatCOP, NO_APLICA } from '@/lib/format'
import { useApiAutenticada } from '@/lib/sesion'

// Bandeja «Por completar» (spec 029): qué falta, cómo se lee lo que se escribe y qué se
// manda. Cada dato se guarda con el PATCH de siempre (If-Match, historial).

export const FALTAS = ['precio', 'fecha', 'serial', 'marca', 'foto'] as const
export type Falta = (typeof FALTAS)[number]
/** Los que se escriben en la bandeja; la foto se toma en la ficha. */
export type Escribible = Exclude<Falta, 'foto'>

export const ROTULO: Record<Falta, string> = { precio: 'Precio', fecha: 'Fecha de compra', serial: 'Serial', marca: 'Marca', foto: 'Foto' }
export const AYUDA: Record<Falta, string> = {
  precio: 'Tienen el precio en $ 0. Escribe el valor y pulsa Enter para pasar al siguiente.',
  fecha:
    'No tienen fecha o tienen la del día en que se registraron. Elígela en el calendario; las flechas dobles cambian de año. Si solo sabes el año, elige el 1 de enero.',
  serial: 'Si el activo no trae serial, márcalo como «No aplica» y sale de la lista.',
  marca: 'Si el activo no tiene marca, márcalo como «No aplica» y sale de la lista.',
  foto: 'Abre la ficha para tomarle la foto.',
}
/** Cómo se pide cada dato: el precio en pesos, la fecha con el calendario, el serial como código. */
export const CAMPO: Record<Escribible, { tipo?: 'dinero' | 'codigo' | 'texto'; type?: 'date'; placeholder?: string; autoCapitalize?: string; spellCheck?: boolean }> = {
  precio: { tipo: 'dinero', placeholder: '389.900' },
  fecha: { type: 'date' },
  serial: { tipo: 'codigo', placeholder: 'Ej. SN4F82K1', autoCapitalize: 'characters', spellCheck: false },
  marca: { tipo: 'texto', placeholder: 'Ej. Samsung', autoCapitalize: 'words', spellCheck: false },
}

export const admiteNoAplica = (falta: Falta) => falta === 'serial' || falta === 'marca'

export function usePorCompletar(falta: Falta) {
  const conToken = useApiAutenticada()
  return useQuery({
    queryKey: [...CLAVE_ACTIVOS, 'por-completar', falta],
    retry: false,
    // Cada visita pide la lista de nuevo; mientras se escribe no cambia sola.
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: () => conToken((t) => api.porCompletar(t, falta)),
  })
}

/** "AAAA-MM-DD" (el calendario), "2022", "06/2022" o "15/06/2022" a "AAAA-MM-DD"; `null` si no es una fecha pasada. */
export function aFecha(texto: string, hoy = new Date()): string | null {
  const iso = texto.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (iso) return aFecha(`${iso[3]}/${iso[2]}/${iso[1]}`, hoy)
  const partes = texto.trim().match(/^(?:(?:(\d{1,2})[/-])?(\d{1,2})[/-])?(\d{4})$/)
  if (!partes) return null
  const [dia, mes, anio] = [Number(partes[1] ?? 1), Number(partes[2] ?? 1), Number(partes[3])]
  const fecha = new Date(anio, mes - 1, dia)
  const existe = fecha.getMonth() === mes - 1 && fecha.getDate() === dia
  if (!existe || anio < 1950 || fecha > hoy) return null
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

type Lectura = { cuerpo: Esquemas['EditarActivoBody']; texto: string } | { error: string }

/** Lo escrito como el cambio que se envía y el texto con el que se confirma. */
export function leer(falta: Escribible, escrito: string): Lectura {
  const texto = escrito.trim()
  if (falta === 'precio') {
    const precio = aPrecioCanonico(texto)
    if (!precio || Number(precio) === 0) return { error: 'Escribe un precio, por ejemplo 389.900' }
    return { cuerpo: { precio_compra: precio }, texto: formatCOP(precio) }
  }
  if (falta === 'fecha') {
    const fecha = aFecha(texto)
    if (!fecha) return { error: 'Elige una fecha que ya pasó' }
    return { cuerpo: { fecha_compra: fecha }, texto: fecha.split('-').reverse().join('/') }
  }
  if (!texto) return { error: `Escribe ${falta === 'serial' ? 'el serial' : 'la marca'} o marca «${NO_APLICA}»` }
  return { cuerpo: { [falta]: texto }, texto }
}
