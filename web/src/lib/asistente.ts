import { useMutation, useQuery } from '@tanstack/react-query'

import { pedirAgente } from '@/lib/api/cliente'
import { useApiAutenticada } from '@/lib/sesion'

// Asistente (spec 033): el servicio de Node.js en `/agente`, en el mismo dominio. No guarda la
// conversación: la web le manda los últimos mensajes. Solo lee; un reporte vuelve como
// propuesta y se envía desde aquí, con la sesión de la persona, cuando ella lo confirma.

export type MensajeAsistente = { rol: 'persona' | 'asistente'; texto: string }
export type PropuestaReporte = { tipo: 'reporte'; activo_id: string; codigo: string; nombre: string; descripcion: string }
export type RespuestaAsistente = { texto: string; propuesta: PropuestaReporte | null; /** Cómo le fue buscando; decide la cara de Tavo. */ gesto: 'hola' | 'listo' | 'duda'; activos: { codigo: string; nombre: string }[] }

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
