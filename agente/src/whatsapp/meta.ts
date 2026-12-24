import { createHmac, timingSafeEqual } from 'node:crypto'

import type { Archivo } from '../escritura.ts'

// La API de WhatsApp de Meta (Cloud API): enviar texto, botones y documentos, y comprobar la
// firma de cada webhook. Nada de lo que se envía o recibe va al registro.

export class ErrorDeMeta extends Error {
  status: number
  constructor(status: number) {
    super(`WhatsApp respondió ${status}`)
    this.status = status
  }
}

/** `X-Hub-Signature-256` es `sha256=` + HMAC del cuerpo tal cual llegó, con el secreto de la app. */
export function firmaValida(cuerpo: Buffer, firma: string | undefined, secreto: string): boolean {
  const recibida = /^sha256=([0-9a-f]{64})$/.exec(firma ?? '')?.[1]
  if (!recibida) return false
  const esperada = createHmac('sha256', secreto).update(cuerpo).digest()
  return timingSafeEqual(esperada, Buffer.from(recibida, 'hex'))
}

export type Boton = { id: string; titulo: string }

const MAX_TEXTO = 4096
const MAX_CUERPO_BOTONES = 1024

export class Meta {
  readonly #url: string
  readonly #token: string
  readonly #fetch: typeof fetch

  constructor({ graph, numeroId, token }: { graph: string; numeroId: string; token: string }, conFetch: typeof fetch = fetch) {
    this.#url = `${graph}/${encodeURIComponent(numeroId)}`
    this.#token = token
    this.#fetch = conFetch
  }

  async #enviar(ruta: string, cuerpo: string | FormData, json: boolean): Promise<unknown> {
    const respuesta = await this.#fetch(`${this.#url}${ruta}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.#token}`, ...(json && { 'Content-Type': 'application/json' }) },
      body: cuerpo,
      signal: AbortSignal.timeout(30_000),
      redirect: 'error',
    })
    if (!respuesta.ok) throw new ErrorDeMeta(respuesta.status)
    return respuesta.json()
  }

  #mensaje(para: string, contenido: object) {
    return this.#enviar('/messages', JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: para, ...contenido }), true)
  }

  texto(para: string, texto: string) {
    return this.#mensaje(para, { type: 'text', text: { preview_url: false, body: texto.slice(0, MAX_TEXTO) } })
  }

  /** Hasta tres botones de respuesta; el título, de 20 letras como máximo. */
  botones(para: string, texto: string, botones: Boton[]) {
    return this.#mensaje(para, {
      type: 'interactive',
      interactive: { type: 'button', body: { text: texto.slice(0, MAX_CUERPO_BOTONES) }, action: { buttons: botones.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.titulo.slice(0, 20) } })) } },
    })
  }

  async documento(para: string, archivo: Archivo, leyenda: string) {
    const formulario = new FormData()
    formulario.set('messaging_product', 'whatsapp')
    formulario.set('type', archivo.tipo)
    formulario.set('file', new Blob([archivo.datos], { type: archivo.tipo }), archivo.nombre)
    const { id } = (await this.#enviar('/media', formulario, false)) as { id: string }
    return this.#mensaje(para, { type: 'document', document: { id, filename: archivo.nombre, caption: leyenda.slice(0, 1024) } })
  }
}
