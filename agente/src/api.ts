// Cliente de la API de AssetControl. Cada llamada lleva el token de quien escribe: el agente ve
// exactamente lo que esa persona puede ver, y la base sigue protegida por Flask y su RLS.
// Solo sabe leer: no hay ningún método que escriba.

export class ErrorDeApi extends Error {
  status: number
  constructor(status: number) {
    super(`La API respondió ${status}`)
    this.status = status
  }
}

export type Persona = { id: string; rol: 'admin' | 'contador' }

export type ActivoApi = {
  id: string
  codigo: string
  nombre: string
  estado: string
  categoria: { nombre: string }
  ubicacion: { ruta: string }
  serial: string | null
  marca: string | null
  modelo: string | null
  subtipo: string | null
  fecha_compra: string | null
  /** Solo llega si quien pregunta es administrador. */
  precio_compra?: string
  /** Para los cambios: la versión que se leyó (If-Match). */
  row_version?: number
}
export type PlanApi = { tipo: string; cada_meses: number; proxima_fecha: string; dias: number; ultima_fecha: string | null }
export type ReporteApi = { id: string; descripcion: string; estado: string; respuesta: string | null; creado_en: string; activo: { codigo: string; nombre: string; ubicacion: string } }
/** Lo que Tavo recuerda. `empresa` la guardó un administrador; `personal`, quien escribe. */
export type NotaApi = { alcance: 'empresa' | 'personal'; texto: string }
export type InicioApi = {
  activos_hoy: { unidades: number; en_reparacion: number }
  valor_actual?: { total: string }
  mantenimientos?: { vencidos: number; proximos: number } | null
  reportes_abiertos?: number
}

export type UbicacionApi = { id: string; nombre: string; tipo: string; padre_id: string | null; activa: boolean }
export type CategoriaApi = { id: string; nombre: string; vida_util_anios: number | null }
export type SesionApi = { id: string; nombre: string; tipo: string; estado: string; fecha_corte: string; abierta_en: string; cerrada_en: string | null }
type Fila = { id: string; etiqueta: string; valor: string; unidades: number }
export type ValorApi = { total: string; unidades: number; en_reparacion: { valor: string; unidades: number }; por_categoria: Fila[]; por_ubicacion: Fila[] }
export type InformeApi = {
  sesion: SesionApi
  totales: { encontrado: string; no_encontrado: string; registrado: string; unidades_encontrado: number; unidades_no_encontrado: number; unidades_registrado: number }
  no_encontrados: { codigo: string; nombre: string; ubicacion: { ruta: string }; precio: string; en_reparacion: boolean }[]
}
export type DiscrepanciaApi = { verificacion_id: string; activo: { codigo: string; nombre: string }; ubicacion_esperada: { ruta: string }; ubicacion_encontrada: { ruta: string }; estado: string; recibido_en: string }
export type EventoApi = { tipo: string; ocurrido_en: string; datos: Record<string, unknown> }
export type FiltrosActivos = { q?: string; estado?: string; ubicacion_id?: string; categoria_id?: string }

export class Api {
  readonly #base: string
  readonly #token: string
  readonly #fetch: typeof fetch

  constructor(base: string, token: string, conFetch: typeof fetch = fetch) {
    this.#base = base.replace(/\/+$/, '')
    this.#token = token
    this.#fetch = conFetch
  }

  async #get<T>(ruta: string, consulta: Record<string, string> = {}): Promise<T> {
    const q = new URLSearchParams(consulta).toString()
    const respuesta = await this.#fetch(`${this.#base}${ruta}${q ? `?${q}` : ''}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${this.#token}` },
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    })
    if (!respuesta.ok) throw new ErrorDeApi(respuesta.status)
    return (await respuesta.json()) as T
  }

  async yo(): Promise<Persona> {
    const { usuario, rol } = await this.#get<{ usuario: { id: string }; rol: Persona['rol'] }>('/auth/me')
    return { id: usuario.id, rol }
  }
  buscar = (q: string, estado?: string) => this.#get<{ activos: ActivoApi[]; total: number }>('/activos', { q, ...(estado && { estado }) })
  activo = async (codigo: string) => (await this.#get<{ activo: ActivoApi }>('/activos/por-codigo', { codigo })).activo
  planesDe = async (id: string) => (await this.#get<{ planes: PlanApi[] }>(`/mantenimientos/activos/${id}`)).planes
  reportesDe = async (id: string) => (await this.#get<{ reportes: ReporteApi[] }>(`/reportes/activos/${id}`)).reportes
  planes = async () => (await this.#get<{ planes: (PlanApi & { activo: ActivoApi })[] }>('/mantenimientos')).planes
  reportesAbiertos = () => this.#get<{ abiertos: number; reportes: ReporteApi[] }>('/reportes', { estado: 'abiertos' })
  notas = async () => (await this.#get<{ notas: NotaApi[] }>('/tavo/notas')).notas
  inicio = () => this.#get<InicioApi>('/inicio')
  listar = (filtros: FiltrosActivos) => this.#get<{ activos: ActivoApi[]; total: number }>('/activos', filtros as Record<string, string>)
  ubicaciones = async () => (await this.#get<{ ubicaciones: UbicacionApi[] }>('/ubicaciones')).ubicaciones
  categorias = async () => (await this.#get<{ categorias: CategoriaApi[] }>('/categorias')).categorias
  valor = () => this.#get<ValorApi>('/valor-actual')
  sesiones = async () => (await this.#get<{ sesiones: SesionApi[] }>('/sesiones')).sesiones
  informe = (id: string) => this.#get<InformeApi>(`/sesiones/${encodeURIComponent(id)}/informe`)
  discrepancias = async (id: string) => (await this.#get<{ discrepancias: DiscrepanciaApi[] }>(`/sesiones/${encodeURIComponent(id)}/discrepancias`)).discrepancias
  historial = async (id: string) => (await this.#get<{ eventos: EventoApi[] }>(`/activos/${encodeURIComponent(id)}/historial`)).eventos
  porCompletar = async () => (await this.#get<{ conteos: Record<string, number> }>('/activos/por-completar', { falta: 'precio' })).conteos
  usuarios = async () => (await this.#get<{ usuarios: { rol: string; activa: boolean; debe_cambiar_password: boolean }[] }>('/usuarios')).usuarios
  copias = () => this.#get<{ configuracion: { frecuencia: string; conservar: number }; atrasada: boolean; guardada_aparte: boolean; copias: { origen: string; creada_en: string; activos: number }[] }>('/copias')
}
