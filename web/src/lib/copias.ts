import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Esquemas } from '@/lib/api/cliente'
import { useApiAutenticada } from '@/lib/sesion'

// Copias de seguridad (spec 030). Las automáticas las hace el servidor; aquí se ven, se
// configuran, se descargan y se hace una a mano.

export type Copias = Esquemas['Copias']
export type Copia = Esquemas['Copia']
export type ConfiguracionCopias = Esquemas['ConfiguracionCopias']

export const CLAVE_COPIAS = ['copias'] as const
/** La primera automática sale a los segundos de entrar: se vuelve a mirar hasta que llegue. */
const ESPERA_PRIMERA_MS = 5_000

export function useCopias() {
  const conToken = useApiAutenticada()
  return useQuery({
    queryKey: CLAVE_COPIAS,
    retry: false,
    queryFn: () => conToken((t) => api.copias(t)),
    refetchInterval: ({ state }) =>
      state.data?.copias.length === 0 && state.data.configuracion.frecuencia !== 'apagada' && state.dataUpdateCount < 12 ? ESPERA_PRIMERA_MS : false,
  })
}

function useCambio<T>(pedir: (token: string, dato: T) => Promise<Copias>) {
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (dato: T) => conToken((t) => pedir(t, dato)),
    onSuccess: (copias) => cliente.setQueryData(CLAVE_COPIAS, copias),
  })
}

export const useCrearCopia = () => useCambio<void>((t) => api.crearCopia(t))
export const useConfigurarCopias = () => useCambio<ConfiguracionCopias>((t, cuerpo) => api.configurarCopias(t, cuerpo))

export function useDescargarCopia() {
  const conToken = useApiAutenticada()
  return useMutation({ mutationFn: (id: string) => conToken((t) => api.descargarCopia(t, id)) })
}

const PESO = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })

/** 48.213 bytes → «47,1 KB». */
export function formatPeso(bytes: number): string {
  return bytes < 1024 * 1024 ? `${PESO.format(Math.max(bytes / 1024, 0.1))} KB` : `${PESO.format(bytes / 1024 / 1024)} MB`
}
