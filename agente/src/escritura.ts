import { ErrorDeApi } from './api.ts'
import type { Propuesta } from './herramientas.ts'

// Lo único que escribe: aplica una propuesta que la persona confirmó con un botón de WhatsApp,
// con su propio acceso. Son las mismas peticiones que envía la web al pulsar la tarjeta. Las
// herramientas del modelo no reciben esto: solo leen (`Api`).

export type Archivo = { nombre: string; tipo: string; datos: Uint8Array }
export type Hecho = { texto: string; archivo?: Archivo }

const MAX_ARCHIVO = 20 * 1024 * 1024

export class Escritor {
  readonly #base: string
  readonly #token: string
  readonly #fetch: typeof fetch

  constructor(base: string, token: string, conFetch: typeof fetch = fetch) {
    this.#base = base.replace(/\/+$/, '')
    this.#token = token
    this.#fetch = conFetch
  }

  async #pedir(metodo: 'POST' | 'PATCH', ruta: string, cuerpo: unknown, version?: number): Promise<void> {
    const respuesta = await this.#fetch(`${this.#base}${ruta}`, {
      method: metodo,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${this.#token}`, ...(version !== undefined && { 'If-Match': `"${version}"` }) },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
    })
    if (!respuesta.ok) throw new ErrorDeApi(respuesta.status)
  }

  async #bajar(ruta: string, porDefecto: string): Promise<Archivo> {
    const respuesta = await this.#fetch(`${this.#base}${ruta}`, { headers: { Authorization: `Bearer ${this.#token}` }, signal: AbortSignal.timeout(60_000), redirect: 'error' })
    if (!respuesta.ok) throw new ErrorDeApi(respuesta.status)
    const datos = new Uint8Array(await respuesta.arrayBuffer())
    if (datos.byteLength > MAX_ARCHIVO) throw new ErrorDeApi(413)
    const nombre = /filename="?([\w.-]+)"?/.exec(respuesta.headers.get('Content-Disposition') ?? '')?.[1] ?? porDefecto
    return { nombre, tipo: respuesta.headers.get('Content-Type')?.split(';')[0] ?? 'application/octet-stream', datos }
  }

  /** `id` lo pone quien confirmó, una vez por propuesta: reintentar no crea dos. */
  async aplicar(p: Propuesta, id: string): Promise<Hecho> {
    const e = encodeURIComponent
    switch (p.tipo) {
      case 'reporte':
        await this.#pedir('POST', '/reportes', { id, activo_id: p.activo_id, descripcion: p.descripcion })
        return { texto: `Listo, envié el reporte de ${p.nombre} (${p.codigo}).` }
      case 'nota':
        await this.#pedir('POST', '/tavo/notas', { alcance: p.alcance, texto: p.texto })
        return { texto: 'Listo, lo recordaré.' }
      case 'descarga':
        if (p.archivo === 'activos') {
          const consulta = new URLSearchParams(Object.entries(p.filtros).filter(([, v]) => v) as [string, string][]).toString()
          return { texto: p.titulo, archivo: await this.#bajar(`/activos/exportar${consulta ? `?${consulta}` : ''}`, 'activos.xlsx') }
        }
        return { texto: p.titulo, archivo: await this.#bajar(`/sesiones/${e(p.sesion_id)}/informe/${p.formato}`, p.formato === 'excel' ? 'informe.xlsx' : 'informe.pdf') }
      case 'cambio': {
        const q = p.peticion
        switch (q.accion) {
          case 'estado':
          case 'mover':
          case 'baja':
            await this.#pedir('POST', `/activos/${e(q.activo_id)}/${q.accion}`, q.cuerpo, q.version)
            break
          case 'editar':
            await this.#pedir('PATCH', `/activos/${e(q.activo_id)}`, q.cuerpo, q.version)
            break
          case 'programar':
            await this.#pedir('POST', '/mantenimientos/planes', q.cuerpo)
            break
          case 'registrar':
            await this.#pedir('POST', '/mantenimientos', { id, ...q.cuerpo })
            break
          case 'atender_dano':
            await this.#pedir('PATCH', `/reportes/${e(q.reporte_id)}`, q.cuerpo)
            break
          case 'discrepancias':
            await this.#pedir('POST', `/sesiones/${e(q.sesion_id)}/discrepancias/${q.decision}`, { verificaciones: q.verificaciones })
            break
        }
        return { texto: `Hecho: ${p.titulo}.` }
      }
    }
  }
}
