import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Esquemas, pedirAgente } from '@/lib/api/cliente'
import { useApiAutenticada } from '@/lib/sesion'

// Asistente (spec 033): el servicio de Node.js en `/agente`, en el mismo dominio. No guarda la
// conversación: la web le manda los últimos mensajes. Solo lee; un reporte vuelve como
// propuesta y se envía desde aquí, con la sesión de la persona, cuando ella lo confirma. Lo
// mismo con las notas de su memoria (spec 034).

export type MensajeAsistente = { rol: 'persona' | 'asistente'; texto: string }
export type PropuestaReporte = { tipo: 'reporte'; activo_id: string; codigo: string; nombre: string; descripcion: string }
export type PropuestaNota = { tipo: 'nota' } & Esquemas['GuardarNotaTavoBody']
export type RespuestaAsistente = { texto: string; propuesta: PropuestaReporte | PropuestaNota | null; /** Cómo le fue buscando; decide la cara de Tavo. */ gesto: 'hola' | 'listo' | 'duda'; activos: { codigo: string; nombre: string }[] }

export const MAX_TEXTO = 1000
const MAX_MENSAJES = 20
/** El servicio puede llamar varias veces al modelo antes de responder. */
const ESPERA_MS = 90_000

/** ¿Hay asistente en este servidor? Sin respuesta clara, no: el botón no aparece. */
export function useAsistenteDisponible(): boolean {
  const consulta = useQuery({
    queryKey: ['asistente', 'estado'],
    retry: false,
    staleTime: Infinity,
    queryFn: () => pedirAgente<{ disponible: boolean }>('/estado', 5_000),
  })
  return consulta.data?.disponible === true
}

export function usePreguntar() {
  const conToken = useApiAutenticada()
  return useMutation({
    mutationFn: (mensajes: MensajeAsistente[]) =>
      conToken((token) =>
        pedirAgente<RespuestaAsistente>('/mensajes', ESPERA_MS, { token, cuerpo: { mensajes: mensajes.slice(-MAX_MENSAJES) } }),
      ),
  })
}

export type Nota = Esquemas['NotaTavo']
const CLAVE_NOTAS = ['tavo', 'notas'] as const

export function useNotas() {
  const conToken = useApiAutenticada()
  return useQuery({ queryKey: CLAVE_NOTAS, retry: false, queryFn: async () => (await conToken((t) => api.notasTavo(t))).notas })
}

function useCambioNotas<T, R>(pedir: (token: string, dato: T) => Promise<R>) {
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: (dato: T) => conToken((t) => pedir(t, dato)),
    onSettled: () => cliente.invalidateQueries({ queryKey: CLAVE_NOTAS }),
  })
}
export const useGuardarNota = () => useCambioNotas((t, cuerpo: Esquemas['GuardarNotaTavoBody']) => api.guardarNotaTavo(t, cuerpo))
export const useQuitarNota = () => useCambioNotas((t, id: string) => api.quitarNotaTavo(t, id))
