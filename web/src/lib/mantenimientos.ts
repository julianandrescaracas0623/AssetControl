import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Esquemas } from '@/lib/api/cliente'
import { CLAVE_INICIO } from '@/lib/inicio'
import { useApiAutenticada } from '@/lib/sesion'

// Mantenimientos y calibraciones (spec 031). Un plan dice cada cuánto y la próxima fecha; una
// visita, lo que se hizo. Las fechas las calcula el servidor: aquí solo se ordenan y se leen.

export type TipoMantenimiento = Esquemas['TipoMantenimiento']
export type Plan = Esquemas['PlanMantenimiento']
export type PlanConActivo = Esquemas['PlanConActivo']
export type Visita = Esquemas['VisitaMantenimiento']

export const TIPO: Record<TipoMantenimiento, string> = { mantenimiento: 'Mantenimiento', calibracion: 'Calibración' }
export const FRECUENCIAS = [1, 2, 3, 4, 6, 12, 24, 36]
export const SOPORTE_MAX_BYTES = 10 * 1024 * 1024
/** Los mismos días con los que avisa el Inicio. */
export const AVISO_DIAS = 30
export const MAX_ACTIVOS = 100

export function textoFrecuencia(meses: number): string {
  if (meses === 1) return 'Cada mes'
  if (meses % 12 === 0) return meses === 12 ? 'Cada año' : `Cada ${meses / 12} años`
  return `Cada ${meses} meses`
}

export const GRUPOS = ['vencidos', 'proximos', 'al-dia'] as const
export type Grupo = (typeof GRUPOS)[number]
export const grupoDe = (dias: number): Grupo => (dias < 0 ? 'vencidos' : dias <= AVISO_DIAS ? 'proximos' : 'al-dia')

/** «Venció hace 12 días», «Es hoy», «En 5 días»; desde 60 días, en meses. */
export function textoVence(dias: number): string {
  if (dias === 0) return 'Es hoy'
  const n = Math.abs(dias)
  const cuanto = n === 1 ? '1 día' : n < 60 ? `${n} días` : `${Math.round(n / 30.4)} meses`
  return dias < 0 ? `Venció hace ${cuanto}` : `En ${cuanto}`
}

const FECHA = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
export const formatDia = (iso: string) => FECHA.format(new Date(`${iso}T12:00:00`))

/** La fecha de hoy en Colombia, como la usa el servidor. */
export const hoyEnColombia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())

const CLAVE = ['mantenimientos'] as const

export function useMantenimientos() {
  const conToken = useApiAutenticada()
  return useQuery({ queryKey: [...CLAVE, 'todos'], retry: false, queryFn: () => conToken((t) => api.mantenimientos(t)) })
}

export function useMantenimientosDeActivo(activoId: string) {
  const conToken = useApiAutenticada()
  return useQuery({ queryKey: [...CLAVE, 'activo', activoId], retry: false, queryFn: () => conToken((t) => api.mantenimientosDeActivo(t, activoId)) })
}

function useCambio<T, R>(pedir: (token: string, dato: T) => Promise<R>) {
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (dato: T) => conToken((t) => pedir(t, dato)),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: CLAVE })
      void cliente.invalidateQueries({ queryKey: CLAVE_INICIO })
    },
  })
}

export const useProgramar = () => useCambio((t, cuerpo: Esquemas['ProgramarMantenimientoBody']) => api.programarMantenimiento(t, cuerpo))
export const useRegistrarVisita = () => useCambio((t, cuerpo: Esquemas['RegistrarMantenimientoBody']) => api.registrarMantenimiento(t, cuerpo))
export const useQuitarPlan = () => useCambio((t, id: string) => api.quitarPlan(t, id))
export const useAnularVisita = () => useCambio((t, id: string) => api.anularMantenimiento(t, id))
export const useSubirSoporte = () => useCambio((t, { id, archivo }: { id: string; archivo: File }) => api.subirSoporte(t, id, archivo))

export function useVerSoporte() {
  const conToken = useApiAutenticada()
  return useMutation({ mutationFn: (id: string) => conToken((t) => api.verSoporte(t, id)) })
}

/** Lo que se puede rechazar antes de subir; el servidor mira el contenido. */
export function errorDeSoporte(archivo: File): string | undefined {
  if (!/\.(pdf|jpe?g|png)$/i.test(archivo.name)) return 'El soporte debe ser un PDF o una foto JPG o PNG'
  if (archivo.size > SOPORTE_MAX_BYTES) return 'El soporte pesa más de 10 MB'
  return undefined
}
