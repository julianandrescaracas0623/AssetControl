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
}
export type PlanApi = { tipo: string; cada_meses: number; proxima_fecha: string; dias: number; ultima_fecha: string | null }
export type ReporteApi = { descripcion: string; estado: string; respuesta: string | null; creado_en: string; activo: { codigo: string; nombre: string; ubicacion: string } }
/** Lo que Tavo recuerda. `empresa` la guardó un administrador; `personal`, quien escribe. */
export type NotaApi = { alcance: 'empresa' | 'personal'; texto: string }
export type InicioApi = {
  activos_hoy: { unidades: number; en_reparacion: number }
  valor_actual?: { total: string }
  mantenimientos?: { vencidos: number; proximos: number } | null
  reportes_abiertos?: number
}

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
}
