import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Esquemas } from '@/lib/api/cliente'
import { reducir, useUrlDeBlob } from '@/lib/fotos'
import { CLAVE_INICIO } from '@/lib/inicio'
import { useApiAutenticada } from '@/lib/sesion'

// Reportes de daño (spec 032): cualquiera avisa desde la ficha y el admin atiende.

export type Reporte = Esquemas['Reporte']
export type GrupoReportes = 'abiertos' | 'cerrados'
export const MIN_TEXTO = 3
export const MAX_TEXTO = 500

const CLAVE = ['reportes'] as const

export function useReportes(grupo: GrupoReportes) {
  const conToken = useApiAutenticada()
  return useQuery({ queryKey: [...CLAVE, grupo], retry: false, queryFn: () => conToken((t) => api.reportes(t, grupo)) })
}

export function useReportesDeActivo(activoId: string) {
  const conToken = useApiAutenticada()
  return useQuery({ queryKey: [...CLAVE, 'activo', activoId], retry: false, queryFn: async () => (await conToken((t) => api.reportesDeActivo(t, activoId))).reportes })
}

function useCambio<T, R>(pedir: (token: string, dato: T) => Promise<R>) {
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (dato: T) => conToken((t) => pedir(t, dato)),
    // También con error: un 409 dice que alguien ya lo cerró y la lista debe mostrarlo.
    onSettled: () => {
      void cliente.invalidateQueries({ queryKey: CLAVE })
      void cliente.invalidateQueries({ queryKey: CLAVE_INICIO })
    },
  })
}

export const useCrearReporte = () => useCambio((t, cuerpo: Esquemas['CrearReporteBody']) => api.crearReporte(t, cuerpo))
export const useSubirFotoReporte = () => useCambio(async (t, { id, archivo }: { id: string; archivo: Blob }) => api.subirFotoReporte(t, id, await reducir(archivo)))
export const useCerrarReporte = () => useCambio((t, { id, ...cuerpo }: { id: string } & Esquemas['CerrarReporteBody']) => api.cerrarReporte(t, id, cuerpo))

export function useFotoReporte(reporte: Reporte) {
  const conToken = useApiAutenticada()
  const consulta = useQuery({
    queryKey: ['foto-reporte', reporte.id],
    enabled: reporte.con_foto,
    retry: false,
    staleTime: Infinity,
    queryFn: async () => (await conToken((t) => api.verFotoReporte(t, reporte.id))).blob,
  })
  return { url: useUrlDeBlob(consulta.data), error: consulta.isError }
}
