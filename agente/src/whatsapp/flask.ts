import { ErrorDeApi } from '../api.ts'
import type { Persona } from '../api.ts'

// Lo que el servicio de Tavo le pide a Flask para WhatsApp, con el secreto compartido. Flask
// decide de qué empresa es el número y si su persona sigue activa.

export class Canal {
  readonly #base: string
  readonly #secreto: string
  readonly #fetch: typeof fetch

  constructor(base: string, secreto: string, conFetch: typeof fetch = fetch) {
    this.#base = base.replace(/\/+$/, '')
    this.#secreto = secreto
    this.#fetch = conFetch
  }

  async #pedir(ruta: string, cuerpo: object): Promise<Response> {
    const respuesta = await this.#fetch(`${this.#base}/canales/whatsapp/${ruta}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Agente-Secreto': this.#secreto },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(10_000),
      redirect: 'error',
    })
    if (!respuesta.ok && respuesta.status !== 404) throw new ErrorDeApi(respuesta.status)
    return respuesta
  }

  /** `true` si el código servía; `false` si no vale, ya se usó o venció. */
  async vincular(telefono: string, codigo: string): Promise<boolean> {
    return (await this.#pedir('vincular', { telefono, codigo })).ok
  }

  /** Acceso de 5 minutos de quien tiene vinculado el número, o `null`. */
  async acceso(telefono: string): Promise<{ token: string; rol: Persona['rol'] } | null> {
    const respuesta = await this.#pedir('acceso', { telefono })
    if (!respuesta.ok) return null
    const { access_token, rol } = (await respuesta.json()) as { access_token: string; rol: Persona['rol'] }
    return { token: access_token, rol }
  }

  async desvincular(telefono: string): Promise<void> {
    await this.#pedir('desvincular', { telefono })
  }
}
