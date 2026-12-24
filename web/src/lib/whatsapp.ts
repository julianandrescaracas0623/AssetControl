import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Esquemas } from '@/lib/api/cliente'
import { useApiAutenticada } from '@/lib/sesion'

// Spec 035: vincular el WhatsApp de cada quien con Tavo.

export type VinculoWhatsapp = Esquemas['VinculoWhatsapp']
export type CodigoWhatsapp = Esquemas['CodigoWhatsapp']

const CLAVE = ['whatsapp', 'vinculo'] as const

export function useVinculoWhatsapp({ esperandoCodigo = false } = {}) {
  const conToken = useApiAutenticada()
  return useQuery({
    queryKey: CLAVE,
    queryFn: () => conToken((t) => api.vinculoWhatsapp(t)),
    staleTime: 60_000,
    retry: false,
    // Mientras hay un código a la vista, se ve llegar el vínculo sin recargar.
    refetchInterval: esperandoCodigo ? 3000 : false,
  })
}

function useCambioVinculo<R>(pedir: (token: string) => Promise<R>) {
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  return useMutation({ mutationFn: () => conToken(pedir), onSuccess: () => cliente.invalidateQueries({ queryKey: CLAVE }) })
}

export const usePedirCodigoWhatsapp = () => useCambioVinculo((t) => api.pedirCodigoWhatsapp(t))
export const useDesvincularWhatsapp = () => useCambioVinculo((t) => api.desvincularWhatsapp(t))

/** `573001112233` → `+57 300 111 2233` (los de Colombia); otros, con su `+`. */
export function numeroLegible(numero: string): string {
  const co = /^57(\d{3})(\d{3})(\d{4})$/.exec(numero)
  return co ? `+57 ${co[1]} ${co[2]} ${co[3]}` : `+${numero}`
}
