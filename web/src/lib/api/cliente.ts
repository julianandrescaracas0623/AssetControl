import type { components, paths } from './schema'

// Cliente de la API tipado con el contrato (spec 002b, T2; plan §3).
// Los tipos salen de backend/openapi.yaml (npm run api:types): si el backend cambia
// una forma, este archivo o quien lo use deja de compilar.
// En desarrollo /api lo reenvía el proxy de Vite a la API (vite.config.ts).

export const API_BASE = '/api'
export const CSRF_HEADER = 'X-AssetControl-CSRF'
/** Sin respuesta en este tiempo la llamada falla con `sin_conexion` (nunca espera para siempre). */
export const TIEMPO_MAXIMO_MS = 20_000

export type Esquemas = components['schemas']
export type Sesion = Esquemas['Sesion']
export type UsuarioActual = Esquemas['UsuarioActual']
export type Rol = Esquemas['Rol']
export type InvitacionCreada = Esquemas['InvitacionCreada']
export type UsuarioEmpresa = Esquemas['UsuarioEmpresa']
export type Ubicacion = Esquemas['Ubicacion']
export type TipoUbicacion = Esquemas['TipoUbicacion']
export type Categoria = Esquemas['Categoria']
/** Códigos del backend más `sin_conexion` (no hubo respuesta de la API). */
export type CodigoError = Esquemas['ErrorCode'] | 'sin_conexion'

/**
 * Opciones comunes de todo `fetch` a la API (spec 018 T10, riesgo R12). El documento lleva
 * `Referrer-Policy: no-referrer` (T1) y con ella un POST del mismo origen manda `Origin: null`,
 * que el servidor rechaza si falta `Sec-Fetch-Site`. `strict-origin` manda el `Origin` real y
 * un `Referer` solo con el origen (sin ruta ni fragmento). Todo fetch nuevo las extiende.
 */
const OPCIONES_FETCH = {
  credentials: 'same-origin',
  referrerPolicy: 'strict-origin',
} as const satisfies RequestInit

const MENSAJE_SIN_CONEXION = 'No se pudo conectar con el servidor. Revisa la conexión e intenta de nuevo.'
const MENSAJE_INESPERADO = 'Ocurrió un error inesperado. Intenta de nuevo.'

export class ErrorApi extends Error {
  readonly status: number
  readonly code: CodigoError
  readonly requestId: string | undefined
  /** Cuerpo completo del error (p. ej. `activo` en `codigo_existente`). */
  readonly cuerpo: unknown
  /** Segundos de `Retry-After` en un `429` (spec 014); `undefined` si no vino. */
  readonly reintentarEn: number | undefined

  constructor(
    status: number,
    code: CodigoError,
    message: string,
    requestId?: string,
    cuerpo?: unknown,
    reintentarEn?: number,
  ) {
    super(message)
    this.name = 'ErrorApi'
    this.status = status
    this.code = code
    this.requestId = requestId
    this.cuerpo = cuerpo
    this.reintentarEn = reintentarEn
  }
}

/** Texto para la persona: el del servidor (en español) o uno genérico. */
export function mensajeDeError(error: unknown): string {
  if (error instanceof ErrorApi) return error.message
  return MENSAJE_INESPERADO
}

type Metodo = 'get' | 'post' | 'patch' | 'put'
type Ruta = keyof paths
/** Métodos que el contrato declara para `R` (los ausentes son `never`). */
type MetodoDe<R extends Ruta> = {
  [M in Metodo]: [NonNullable<paths[R][M]>] extends [never] ? never : M
}[Metodo]
type Operacion<R extends Ruta, M extends Metodo> = NonNullable<paths[R][M]>
type Json<T> = T extends { content: { 'application/json': infer J } } ? J : undefined
type CuerpoDe<O> = O extends { requestBody: { content: { 'application/json': infer B } } } ? B : never
type ExitoDe<O> = O extends { responses: infer Rs }
  ? 200 extends keyof Rs
    ? Json<Rs[200]>
    : 201 extends keyof Rs
      ? Json<Rs[201]>
      : 202 extends keyof Rs
        ? Json<Rs[202]>
        : undefined
  : never

export interface Opciones<B> {
  cuerpo?: B
  /** Valores de la ruta (`/ubicaciones/{id}` → `{ id }`). */
  parametros?: Record<string, string>
  /** Parámetros de consulta; los vacíos o `undefined` no se envían. */
  consulta?: Record<string, string | number | undefined>
  /** Token de acceso (solo en memoria). */
  token?: string | null
  /** Cabecera `X-AssetControl-CSRF: 1` (refresh y logout, Q14). */
  csrf?: boolean
  /** `If-Match` con la `row_version` leída (cambios sobre un activo, spec 005). */
  version?: number
  signal?: AbortSignal
  /**
   * `redirect: 'error'` (spec 017, C1b/T16): una redirección no reenvía el cuerpo a otro
   * destino; falla como `sin_conexion`, sin reintento. Opt-in: solo la contraseña temporal.
   */
  sinRedirecciones?: boolean
}

function esErrorDeApi(valor: unknown): valor is Esquemas['Error'] {
  if (typeof valor !== 'object' || valor === null) return false
  const error = (valor as { error?: unknown }).error
  if (typeof error !== 'object' || error === null) return false
  const { code, message } = error as Record<string, unknown>
  return typeof code === 'string' && typeof message === 'string'
}

async function aError(respuesta: Response): Promise<ErrorApi> {
  let cuerpo: unknown
  try {
    cuerpo = await respuesta.json()
  } catch {
    // Un error que no es JSON no lo dio la API (proxy sin backend, red intermedia).
    return new ErrorApi(respuesta.status, 'sin_conexion', MENSAJE_SIN_CONEXION)
  }
  if (!esErrorDeApi(cuerpo)) return new ErrorApi(respuesta.status, 'error_interno', MENSAJE_INESPERADO)
  const { code, message, request_id } = cuerpo.error
  return new ErrorApi(respuesta.status, code, message, request_id, cuerpo, segundosDeReintento(respuesta))
}

/** `Retry-After` en segundos enteros (el backend no manda fechas); otro valor se ignora. */
function segundosDeReintento(respuesta: Response): number | undefined {
  const valor = respuesta.headers.get('Retry-After')?.trim()
  if (!valor || !/^\d+$/.test(valor)) return undefined
  return Number(valor)
}

export async function pedir<R extends Ruta, M extends MetodoDe<R>>(
  metodo: M,
  ruta: R,
  opciones: Opciones<CuerpoDe<Operacion<R, M>>> = {},
): Promise<ExitoDe<Operacion<R, M>>> {
  return (await pedirConEstado(metodo, ruta, opciones)).datos
}

/**
 * Como `pedir`, pero devuelve también el estado HTTP de la respuesta correcta (spec 022, T10:
 * el alta distingue `201` creado de `200` ya existía).
 */
export async function pedirConEstado<R extends Ruta, M extends MetodoDe<R>>(
  metodo: M,
  ruta: R,
  opciones: Opciones<CuerpoDe<Operacion<R, M>>> = {},
): Promise<{ estado: number; datos: ExitoDe<Operacion<R, M>> }> {
  const headers = new Headers({ Accept: 'application/json' })
  if (opciones.cuerpo !== undefined) headers.set('Content-Type', 'application/json')
  if (opciones.token) headers.set('Authorization', `Bearer ${opciones.token}`)
  if (opciones.csrf) headers.set(CSRF_HEADER, '1')
  if (opciones.version !== undefined) headers.set('If-Match', `"${opciones.version}"`)

  const url = String(ruta).replace(/\{(\w+)\}/g, (_, nombre: string) => {
    const valor = opciones.parametros?.[nombre]
    if (valor === undefined) throw new Error(`Falta el parámetro de ruta ${nombre}`)
    return encodeURIComponent(valor)
  })
  const busqueda = new URLSearchParams()
  for (const [clave, valor] of Object.entries(opciones.consulta ?? {})) {
    if (valor !== undefined && valor !== '') busqueda.set(clave, String(valor))
  }
  const sufijo = busqueda.size > 0 ? `?${busqueda}` : ''
  const plazo = new AbortController()
  const reloj = setTimeout(() => plazo.abort(), TIEMPO_MAXIMO_MS)
  try {
    let respuesta: Response
    try {
      respuesta = await fetch(`${API_BASE}${url}${sufijo}`, {
        method: metodo.toUpperCase(),
        headers,
        body: opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo),
        ...OPCIONES_FETCH,
        ...(opciones.sinRedirecciones ? { redirect: 'error' as const } : {}),
        signal: opciones.signal ? AbortSignal.any([opciones.signal, plazo.signal]) : plazo.signal,
      })
    } catch (error) {
      // Cancelación de quien llama: se propaga. Plazo vencido o red caída: sin_conexion.
      if (opciones.signal?.aborted) throw error
      throw new ErrorApi(0, 'sin_conexion', MENSAJE_SIN_CONEXION)
    }

    if (!respuesta.ok) throw await aError(respuesta)
    if (respuesta.status === 204) return { estado: 204, datos: undefined as ExitoDe<Operacion<R, M>> }
    return { estado: respuesta.status, datos: (await respuesta.json()) as ExitoDe<Operacion<R, M>> }
  } finally {
    clearTimeout(reloj)
  }
}

/**
 * El asistente (spec 033) es otro servicio en el mismo dominio, con la misma forma de error.
 * Con `cuerpo` es POST. Donde no está desplegado, la ruta devuelve la página de la web: como no
 * es JSON, cuenta como `sin_conexion`.
 */
export async function pedirAgente<T>(ruta: '/estado' | '/mensajes', espera: number, { token, cuerpo }: { token?: string; cuerpo?: unknown } = {}): Promise<T> {
  let respuesta: Response
  try {
    respuesta = await fetch(`/agente${ruta}`, {
      method: cuerpo === undefined ? 'GET' : 'POST',
      headers: { Accept: 'application/json', ...(cuerpo !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      ...OPCIONES_FETCH,
      signal: AbortSignal.timeout(espera),
    })
  } catch {
    throw new ErrorApi(0, 'sin_conexion', MENSAJE_SIN_CONEXION)
  }
  if (!respuesta.ok) throw await aError(respuesta)
  try {
    return (await respuesta.json()) as T
  } catch {
    throw new ErrorApi(respuesta.status, 'sin_conexion', MENSAJE_SIN_CONEXION)
  }
}

export interface Archivo {
  blob: Blob
  nombre: string
}

/** Nombre que manda el servidor en `Content-Disposition` (prefiere `filename*` UTF-8). */
export function nombreDeArchivo(disposicion: string | null, porDefecto: string): string {
  if (!disposicion) return porDefecto
  const extendido = /filename\*=UTF-8''([^;]+)/i.exec(disposicion)
  if (extendido) {
    try {
      return decodeURIComponent(extendido[1].trim())
    } catch {
      // Mal codificado: se usa el nombre simple.
    }
  }
  const simple = /filename="([^"]+)"/i.exec(disposicion)
  return simple ? simple[1] : porDefecto
}

/**
 * Descarga un archivo de la API (spec 009): mismo token, plazo y errores que `pedir`,
 * pero el cuerpo es binario. No lo guarda: devuelve el blob y el nombre del servidor.
 */
export async function descargar(ruta: string, token: string, porDefecto: string): Promise<Archivo> {
  const plazo = new AbortController()
  const reloj = setTimeout(() => plazo.abort(), TIEMPO_MAXIMO_MS)
  try {
    let respuesta: Response
    try {
      respuesta = await fetch(`${API_BASE}${ruta}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
        ...OPCIONES_FETCH,
        signal: plazo.signal,
      })
    } catch {
      throw new ErrorApi(0, 'sin_conexion', MENSAJE_SIN_CONEXION)
    }
    if (!respuesta.ok) throw await aError(respuesta)
    return { blob: await respuesta.blob(), nombre: nombreDeArchivo(respuesta.headers.get('Content-Disposition'), porDefecto) }
  } finally {
    clearTimeout(reloj)
  }
}

export type FormatoInforme = 'excel' | 'pdf'
/** Filtros de `GET /activos/exportar` (los mismos de la lista, sin página). */
export type FiltrosExportacion = NonNullable<Operacion<'/activos/exportar', 'get'>['parameters']['query']>
export type Foto = Esquemas['Foto']
export type TamanoFoto = 'completa' | 'mini'
/** Las subidas de fotos tienen más plazo que el resto (redes lentas en el teléfono). */
export const TIEMPO_SUBIDA_MS = 60_000

/**
 * `PUT` multipart (fotos de la spec 012 y logo de la 013), `POST` multipart (logo inicial
 * de la consola, spec 017 T9) o `DELETE` sin cuerpo. Mismo token y errores que `pedir`;
 * sin `Content-Type` propio (el navegador pone el de multipart con su separador). Las
 * subidas tienen más plazo (redes lentas).
 */
export async function enviarMultipart<T>(
  metodo: 'POST' | 'PUT' | 'DELETE',
  ruta: string,
  token: string,
  campos?: { id?: [string, string]; archivo: Blob; nombre: string },
): Promise<T | undefined> {
  let body: FormData | undefined
  if (campos) {
    body = new FormData()
    if (campos.id) body.append(campos.id[0], campos.id[1])
    body.append('archivo', campos.archivo, campos.nombre)
  }
  const plazo = new AbortController()
  const reloj = setTimeout(() => plazo.abort(), TIEMPO_SUBIDA_MS)
  try {
    let respuesta: Response
    try {
      respuesta = await fetch(`${API_BASE}${ruta}`, {
        method: metodo,
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        body,
        ...OPCIONES_FETCH,
        signal: plazo.signal,
      })
    } catch {
      throw new ErrorApi(0, 'sin_conexion', MENSAJE_SIN_CONEXION)
    }
    if (!respuesta.ok) throw await aError(respuesta)
    if (respuesta.status === 204) return undefined
    return (await respuesta.json()) as T
  } finally {
    clearTimeout(reloj)
  }
}

/** Envía una foto (spec 012): `PUT` con `foto_id` y `archivo`, o `DELETE` sin cuerpo. */
export function enviarFoto(
  metodo: 'PUT' | 'DELETE',
  ruta: string,
  token: string,
  foto?: { id: string; archivo: Blob },
): Promise<{ foto: Foto } | undefined> {
  return enviarMultipart(metodo, ruta, token, foto && { id: ['foto_id', foto.id], archivo: foto.archivo, nombre: 'foto.jpg' })
}

export type Empresa = Esquemas['Empresa']
export type EmpresaDelInforme = Esquemas['EmpresaDelInforme']
export type GuardarEmpresa = Esquemas['GuardarEmpresaBody']
export type LogoGuardado = Esquemas['LogoRespuesta']['logo']

const enRuta = (valor: string) => encodeURIComponent(valor)

export const api = {
  login: (cuerpo: Esquemas['LoginBody']) => pedir('post', '/auth/login', { cuerpo }),
  refresh: () => pedir('post', '/auth/refresh', { csrf: true }),
  logout: () => pedir('post', '/auth/logout', { csrf: true }),
  me: (token: string) => pedir('get', '/auth/me', { token }),
  // Spec 017, T4: cambio de contraseña propio; responde una sesión nueva como el login.
  cambiarContrasena: (token: string, cuerpo: Esquemas['CambiarContrasenaBody']) =>
    pedir('post', '/auth/cambiar-contrasena', { token, cuerpo }),
  crearInvitacion: (token: string, cuerpo: Esquemas['InvitarBody']) =>
    pedir('post', '/invitaciones', { token, cuerpo }),
  listarUsuarios: (token: string) => pedir('get', '/usuarios', { token }),
  // 0033: el admin cambia el rol y activa o desactiva a una persona de su empresa.
  cambiarUsuario: (token: string, usuarioId: string, cuerpo: Esquemas['CambiarUsuarioBody']) =>
    pedir('put', '/usuarios/{usuario_id}', { token, cuerpo, parametros: { usuario_id: usuarioId } }),
  validarInvitacion: (token: string) => pedir('post', '/invitaciones/validar', { cuerpo: { token } }),
  aceptarInvitacion: (cuerpo: Esquemas['AceptarBody']) => pedir('post', '/invitaciones/aceptar', { cuerpo }),
  // Spec 014: recuperar contraseña (público, con CSRF). El token va solo en el cuerpo;
  // restablecer no inicia sesión (204 sin cuerpo): se entra luego con el login.
  solicitarRecuperacion: (cuerpo: Esquemas['RecuperarBody']) =>
    pedir('post', '/auth/recuperar', { cuerpo, csrf: true }),
  restablecerContrasena: async (cuerpo: Esquemas['RestablecerBody']): Promise<void> => {
    await pedir('post', '/auth/restablecer', { cuerpo, csrf: true })
  },
  // Spec 003: catálogo (todas con el token de la sesión).
  listarUbicaciones: (token: string) => pedir('get', '/ubicaciones', { token }),
  crearUbicacion: (token: string, cuerpo: Esquemas['CrearUbicacionBody']) =>
    pedir('post', '/ubicaciones', { token, cuerpo }),
  actualizarUbicacion: (token: string, id: string, cuerpo: Esquemas['ActualizarUbicacionBody']) =>
    pedir('patch', '/ubicaciones/{id}', { token, cuerpo, parametros: { id } }),
  listarCategorias: (token: string) => pedir('get', '/categorias', { token }),
  crearCategoria: (token: string, cuerpo: Esquemas['CategoriaBody']) => pedir('post', '/categorias', { token, cuerpo }),
  renombrarCategoria: (token: string, id: string, cuerpo: Esquemas['CategoriaBody']) =>
    pedir('patch', '/categorias/{id}', { token, cuerpo, parametros: { id } }),
  cargarCategoriasSugeridas: (token: string) => pedir('post', '/categorias/sugeridas', { token }),
  // Spec 004: activos.
  resolverCodigo: (token: string, codigo: string) =>
    pedir('get', '/activos/por-codigo', { token, consulta: { codigo } }),
  // Spec 022, T14 (req. 31): hasta 5 códigos parecidos (sugerencia; sin precio ni serial).
  codigosParecidos: (token: string, codigo: string) =>
    pedir('get', '/activos/codigos-parecidos', { token, consulta: { codigo } }),
  fichaActivo: (token: string, id: string) => pedir('get', '/activos/{id}', { token, parametros: { id } }),
  buscarActivos: (
    token: string,
    consulta: {
      q?: string
      estado?: string
      ubicacion_id?: string
      pagina?: number
      categoria_id?: string
      orden?: 'codigo' | 'nombre' | 'precio'
      dir?: 'asc' | 'desc'
    },
  ) => pedir('get', '/activos', { token, consulta }),
  sugerenciasActivos: (token: string, campo: string, q: string) =>
    pedir('get', '/activos/sugerencias', { token, consulta: { campo, q } }),
  // Spec 022, T10 (req. 26): `creado` es `true` con `201` y `false` con `200` (el `id` ya
  // tenía un activo con ese código: la respuesta es lo guardado, no lo enviado).
  crearActivo: async (token: string, cuerpo: Esquemas['CrearActivoBody'] | Esquemas['DuplicarActivoBody']) => {
    const { estado, datos } = await pedirConEstado('post', '/activos', { token, cuerpo })
    return { activo: datos.activo, creado: estado === 201 }
  },
  // Spec 005: cambios (solo admin, con If-Match) e historial (ambos roles).
  editarActivo: (token: string, id: string, version: number, cuerpo: Esquemas['EditarActivoBody']) =>
    pedir('patch', '/activos/{id}', { token, cuerpo, version, parametros: { id } }),
  moverActivo: (token: string, id: string, version: number, cuerpo: Esquemas['MoverActivoBody']) =>
    pedir('post', '/activos/{id}/mover', { token, cuerpo, version, parametros: { id } }),
  cambiarEstadoActivo: (token: string, id: string, version: number, cuerpo: Esquemas['EstadoActivoBody']) =>
    pedir('post', '/activos/{id}/estado', { token, cuerpo, version, parametros: { id } }),
  darDeBajaActivo: (token: string, id: string, version: number, cuerpo: Esquemas['BajaActivoBody']) =>
    pedir('post', '/activos/{id}/baja', { token, cuerpo, version, parametros: { id } }),
  historialActivo: (token: string, id: string, antesDe?: number) =>
    pedir('get', '/activos/{id}/historial', { token, parametros: { id }, consulta: { antes_de: antesDe } }),
  // Spec 006: sesiones de conteo y verificaciones.
  listarSesiones: (token: string) => pedir('get', '/sesiones', { token }),
  sesionAbierta: (token: string) => pedir('get', '/sesiones/abierta', { token }),
  detalleSesion: (token: string, id: string) => pedir('get', '/sesiones/{id}', { token, parametros: { id } }),
  abrirSesion: (token: string, cuerpo: Esquemas['AbrirSesionBody']) => pedir('post', '/sesiones', { token, cuerpo }),
  verificar: (token: string, sesionId: string, cuerpo: Esquemas['VerificarBody']) =>
    pedir('post', '/sesiones/{id}/verificaciones', { token, cuerpo, parametros: { id: sesionId } }),
  // Spec 027: contar por lugar.
  verLugar: (token: string, sesionId: string, ubicacionId: string) =>
    pedir('get', '/sesiones/{id}/lugares/{ubicacion_id}', { token, parametros: { id: sesionId, ubicacion_id: ubicacionId } }),
  verificarLote: (token: string, sesionId: string, cuerpo: Esquemas['VerificarLoteBody']) =>
    pedir('post', '/sesiones/{id}/verificaciones/lote', { token, cuerpo, parametros: { id: sesionId } }),
  // Spec 007: discrepancias (solo admin) y pendientes.
  listarDiscrepancias: (token: string, sesionId: string, estado: 'por_resolver' | 'resueltas' | 'todas') =>
    pedir('get', '/sesiones/{id}/discrepancias', { token, parametros: { id: sesionId }, consulta: { estado } }),
  aplicarDiscrepancias: (token: string, sesionId: string, cuerpo: Esquemas['AplicarDiscrepanciasBody']) =>
    pedir('post', '/sesiones/{id}/discrepancias/aplicar', { token, cuerpo, parametros: { id: sesionId } }),
  descartarDiscrepancias: (token: string, sesionId: string, cuerpo: Esquemas['DescartarDiscrepanciasBody']) =>
    pedir('post', '/sesiones/{id}/discrepancias/descartar', { token, cuerpo, parametros: { id: sesionId } }),
  listarPendientes: (token: string, sesionId: string, consulta: { ubicacion_id?: string; pagina?: number }) =>
    pedir('get', '/sesiones/{id}/pendientes', { token, parametros: { id: sesionId }, consulta }),
  ultimaVerificacion: (token: string, sesionId: string, activoId: string) =>
    pedir('get', '/sesiones/{id}/verificaciones', { token, parametros: { id: sesionId }, consulta: { activo_id: activoId } }),
  // Spec 008: cierre, informe congelado y valor actual (solo admin).
  cerrarSesion: (token: string, sesionId: string) => pedir('post', '/sesiones/{id}/cerrar', { token, parametros: { id: sesionId } }),
  informeSesion: (token: string, sesionId: string) => pedir('get', '/sesiones/{id}/informe', { token, parametros: { id: sesionId } }),
  valorActual: (token: string) => pedir('get', '/valor-actual', { token }),
  // Spec 010: Inicio (indicadores por rol, actividad y evolución).
  inicio: (token: string) => pedir('get', '/inicio', { token }),
  actividadInicio: (token: string, antesDe?: number) =>
    pedir('get', '/inicio/actividad', { token, consulta: { antes_de: antesDe } }),
  evolucionInicio: (token: string) => pedir('get', '/inicio/evolucion', { token }),
  // Spec 009: el informe congelado como archivo (solo admin).
  exportarInforme: (token: string, sesionId: string, formato: FormatoInforme) =>
    descargar(`/sesiones/${encodeURIComponent(sesionId)}/informe/${formato}`, token, formato === 'excel' ? 'informe.xlsx' : 'informe.pdf'),
  // Spec 029: bandeja «Por completar» (solo admin).
  porCompletar: (token: string, falta: 'precio' | 'fecha' | 'serial' | 'marca' | 'foto') =>
    pedir('get', '/activos/por-completar', { token, consulta: { falta } }),
  // Spec 015, T4: la lista de activos con los filtros vigentes, en Excel (solo admin).
  exportarActivos: (token: string, consulta: FiltrosExportacion) => {
    const busqueda = new URLSearchParams()
    for (const [clave, valor] of Object.entries(consulta)) {
      if (valor !== undefined && valor !== '') busqueda.set(clave, valor)
    }
    // Sin `URLSearchParams.size`: no existe en navegadores viejos y saldría sin filtros.
    const texto = busqueda.toString()
    const sufijo = texto ? `?${texto}` : ''
    return descargar(`/activos/exportar${sufijo}`, token, 'activos.xlsx')
  },
  // Spec 012: fotos (ambos roles). La imagen se pide con el token y se muestra como blob:.
  subirFotoActivo: async (token: string, activoId: string, foto: { id: string; archivo: Blob }) =>
    (await enviarFoto('PUT', `/activos/${enRuta(activoId)}/foto`, token, foto))!.foto,
  quitarFotoActivo: async (token: string, activoId: string) => {
    await enviarFoto('DELETE', `/activos/${enRuta(activoId)}/foto`, token)
  },
  subirFotoVerificacion: async (
    token: string,
    sesionId: string,
    verificacionId: string,
    foto: { id: string; archivo: Blob },
  ) =>
    (await enviarFoto('PUT', `/sesiones/${enRuta(sesionId)}/verificaciones/${enRuta(verificacionId)}/foto`, token, foto))!
      .foto,
  verFoto: (token: string, fotoId: string, tamano: TamanoFoto) =>
    descargar(`/fotos/${enRuta(fotoId)}?tamano=${tamano}`, token, 'foto.jpg'),
  // Spec 013: datos de la empresa y su logo (solo admin).
  empresa: (token: string) => pedir('get', '/empresa', { token }),
  guardarEmpresa: (token: string, cuerpo: GuardarEmpresa) => pedir('put', '/empresa', { token, cuerpo }),
  subirLogo: async (token: string, logo: { id: string; archivo: Blob }) =>
    (await enviarMultipart<{ logo: LogoGuardado }>('PUT', '/empresa/logo', token, {
      id: ['logo_id', logo.id],
      archivo: logo.archivo,
      nombre: 'logo.png',
    }))!.logo,
  quitarLogo: async (token: string) => {
    await enviarMultipart('DELETE', '/empresa/logo', token)
  },
  verLogo: (token: string, logoId: string) => descargar(`/empresa/logo/${enRuta(logoId)}`, token, 'logo.png'),
  // Spec 034: lo que Tavo recuerda (las notas de la empresa y las propias).
  notasTavo: (token: string) => pedir('get', '/tavo/notas', { token }),
  guardarNotaTavo: (token: string, cuerpo: Esquemas['GuardarNotaTavoBody']) => pedir('post', '/tavo/notas', { token, cuerpo }),
  quitarNotaTavo: (token: string, id: string) => enviarMultipart<never>('DELETE', `/tavo/notas/${enRuta(id)}`, token),
  // Spec 035: Tavo por WhatsApp (cada quien su número).
  vinculoWhatsapp: (token: string) => pedir('get', '/whatsapp/vinculo', { token }),
  pedirCodigoWhatsapp: (token: string) => pedir('post', '/whatsapp/vinculo', { token }),
  desvincularWhatsapp: (token: string) => enviarMultipart<never>('DELETE', '/whatsapp/vinculo', token),
  // Spec 032: reportes de daño (avisar, los dos roles; la bandeja, solo admin).
  reportes: (token: string, estado: 'abiertos' | 'cerrados') => pedir('get', '/reportes', { token, consulta: { estado } }),
  reportesDeActivo: (token: string, id: string) => pedir('get', '/reportes/activos/{id}', { token, parametros: { id } }),
  crearReporte: (token: string, cuerpo: Esquemas['CrearReporteBody']) => pedir('post', '/reportes', { token, cuerpo }),
  cerrarReporte: (token: string, id: string, cuerpo: Esquemas['CerrarReporteBody']) => pedir('patch', '/reportes/{id}', { token, parametros: { id }, cuerpo }),
  subirFotoReporte: async (token: string, id: string, archivo: Blob) =>
    (await enviarMultipart<Esquemas['ReporteRespuesta']>('PUT', `/reportes/${enRuta(id)}/foto`, token, { archivo, nombre: 'foto.jpg' }))!.reporte,
  verFotoReporte: (token: string, id: string) => descargar(`/reportes/${enRuta(id)}/foto`, token, 'foto.jpg'),
  // Spec 031: mantenimientos y calibraciones (los del activo y su soporte, ambos roles).
  mantenimientos: (token: string) => pedir('get', '/mantenimientos', { token }),
  mantenimientosDeActivo: (token: string, id: string) => pedir('get', '/mantenimientos/activos/{id}', { token, parametros: { id } }),
  programarMantenimiento: (token: string, cuerpo: Esquemas['ProgramarMantenimientoBody']) => pedir('post', '/mantenimientos/planes', { token, cuerpo }),
  registrarMantenimiento: (token: string, cuerpo: Esquemas['RegistrarMantenimientoBody']) => pedir('post', '/mantenimientos', { token, cuerpo }),
  quitarPlan: (token: string, id: string) => enviarMultipart<never>('DELETE', `/mantenimientos/planes/${enRuta(id)}`, token),
  anularMantenimiento: (token: string, id: string) => enviarMultipart<never>('DELETE', `/mantenimientos/${enRuta(id)}`, token),
  subirSoporte: async (token: string, id: string, archivo: File) =>
    (await enviarMultipart<Esquemas['VisitaRespuesta']>('PUT', `/mantenimientos/${enRuta(id)}/soporte`, token, { archivo, nombre: archivo.name }))!.visita,
  verSoporte: (token: string, id: string) => descargar(`/mantenimientos/${enRuta(id)}/soporte`, token, 'soporte.pdf'),
  // Spec 030: copias de seguridad (solo admin).
  copias: (token: string) => pedir('get', '/copias', { token }),
  crearCopia: (token: string) => pedir('post', '/copias', { token }),
  configurarCopias: (token: string, cuerpo: Esquemas['ConfiguracionCopias']) => pedir('put', '/copias/configuracion', { token, cuerpo }),
  descargarCopia: (token: string, id: string) => descargar(`/copias/${enRuta(id)}/archivo`, token, 'copia.zip'),
}
