import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, type Esquemas, type FiltrosExportacion, type FormatoInforme, pedirAgente } from '@/lib/api/cliente'
import { useApiAutenticada } from '@/lib/sesion'

// Asistente (spec 033): el servicio de Node.js en `/agente`, en el mismo dominio. No guarda la
// conversación: la web le manda los últimos mensajes. Solo lee; un reporte vuelve como
// propuesta y se envía desde aquí, con la sesión de la persona, cuando ella lo confirma. Lo
// mismo con las notas de su memoria (spec 034).

export type MensajeAsistente = { rol: 'persona' | 'asistente'; texto: string }
export type PropuestaReporte = { tipo: 'reporte'; activo_id: string; codigo: string; nombre: string; descripcion: string }
export type PropuestaNota = { tipo: 'nota' } & Esquemas['GuardarNotaTavoBody']
/** Un archivo que Tavo preparó: lo baja la web, con la sesión de la persona, al pulsar «Descargar». */
export type PropuestaDescarga =
  | { tipo: 'descarga'; archivo: 'activos'; formato: 'excel'; titulo: string; filtros: FiltrosExportacion }
  | { tipo: 'descarga'; archivo: 'informe'; formato: FormatoInforme; titulo: string; sesion_id: string }
/** Un cambio que armó Tavo. La web lo envía, tal cual y con la sesión de la persona, al pulsar «Confirmar». */
export type PeticionCambio =
  | { accion: 'estado'; activo_id: string; version: number; cuerpo: Esquemas['EstadoActivoBody'] }
  | { accion: 'mover'; activo_id: string; version: number; cuerpo: Esquemas['MoverActivoBody'] }
  | { accion: 'baja'; activo_id: string; version: number; cuerpo: Esquemas['BajaActivoBody'] }
  | { accion: 'editar'; activo_id: string; version: number; cuerpo: Esquemas['EditarActivoBody'] }
  | { accion: 'programar'; cuerpo: Esquemas['ProgramarMantenimientoBody'] }
  | { accion: 'registrar'; cuerpo: Omit<Esquemas['RegistrarMantenimientoBody'], 'id'> }
  | { accion: 'atender_dano'; reporte_id: string; cuerpo: Esquemas['CerrarReporteBody'] }
  | { accion: 'discrepancias'; sesion_id: string; decision: 'aplicar' | 'descartar'; verificaciones: string[] }
export type PropuestaCambio = { tipo: 'cambio'; titulo: string; detalle: string[]; peligro: boolean; peticion: PeticionCambio }
export type RespuestaAsistente = { texto: string; propuesta: PropuestaReporte | PropuestaNota | PropuestaDescarga | PropuestaCambio | null; /** Cómo le fue buscando; decide la cara de Tavo. */ gesto: 'hola' | 'listo' | 'duda'; activos: { codigo: string; nombre: string }[] }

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

export function useDescargar() {
  const conToken = useApiAutenticada()
  return useMutation({
    mutationFn: (p: PropuestaDescarga) =>
      conToken((t) => (p.archivo === 'activos' ? api.exportarActivos(t, p.filtros) : api.exportarInforme(t, p.sesion_id, p.formato))),
  })
}

function enviarCambio(t: string, p: PeticionCambio, idVisita: string): Promise<unknown> {
  switch (p.accion) {
    case 'estado':
      return api.cambiarEstadoActivo(t, p.activo_id, p.version, p.cuerpo)
    case 'mover':
      return api.moverActivo(t, p.activo_id, p.version, p.cuerpo)
    case 'baja':
      return api.darDeBajaActivo(t, p.activo_id, p.version, p.cuerpo)
    case 'editar':
      return api.editarActivo(t, p.activo_id, p.version, p.cuerpo)
    case 'programar':
      return api.programarMantenimiento(t, p.cuerpo)
    case 'registrar':
      // El id lo pone la tarjeta: reintentar no registra dos visitas.
      return api.registrarMantenimiento(t, { id: idVisita, ...p.cuerpo })
    case 'atender_dano':
      return api.cerrarReporte(t, p.reporte_id, p.cuerpo)
    case 'discrepancias':
      return p.decision === 'aplicar' ? api.aplicarDiscrepancias(t, p.sesion_id, { verificaciones: p.verificaciones }) : api.descartarDiscrepancias(t, p.sesion_id, { verificaciones: p.verificaciones })
  }
}

export function useAplicarCambio() {
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: ({ peticion, idVisita }: { peticion: PeticionCambio; idVisita: string }) => conToken((t) => enviarCambio(t, peticion, idVisita)),
    // El cambio se ve en todas las pantallas abiertas: se vuelve a pedir lo que esté en caché,
    // sin esperar a que termine para mostrar «Hecho».
    onSuccess: () => {
      void cliente.invalidateQueries()
    },
  })
}
