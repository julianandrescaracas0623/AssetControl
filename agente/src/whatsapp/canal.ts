import { randomUUID } from 'node:crypto'

import { conversar, type Mensaje } from '../agente.ts'
import { Api, ErrorDeApi } from '../api.ts'
import { Escritor } from '../escritura.ts'
import type { Propuesta } from '../herramientas.ts'
import type { Topes } from '../limites.ts'
import { ErrorDeModelo, type Modelo } from '../modelo.ts'
import type { Canal } from './flask.ts'
import type { Meta } from './meta.ts'

// Tavo por WhatsApp (spec 035). Cada mensaje entra con el número que lo envió: Flask dice de
// quién es y da un acceso corto con sus permisos; con él, el mismo agente que en la web. Lo que
// se propone queda en memoria hasta que esa persona, desde ese número, pulse el botón.

export type MensajeMeta = { id: string; from: string; type: string; text?: { body?: string }; interactive?: { type?: string; button_reply?: { id?: string } } }
type Registro = { info: (o: object, m: string) => void; warn: (o: object, m: string) => void }
type Pendiente = { telefono: string; propuesta: Propuesta; id: string; vence: number }

const MIN = 60_000
const VIDA_CONVERSACION = 30 * MIN
const VIDA_PROPUESTA = 15 * MIN
const VIDA_VISTO = 24 * 60 * MIN
const MAX_HISTORIA = 20
const MAX_TEXTO = 1000
const MAX_FALLOS = 5
const DONDE = 'en AssetControl abre el menú de tu cuenta › «Tavo en WhatsApp»'
const CODIGO = /TAVO[\s-]*[A-Z2-9]{4}[\s-]*[A-Z2-9]{4}/i

export const TEXTOS = {
  noVinculado: `Hola, soy Tavo, el asistente de AssetControl. Para hablar conmigo por aquí, vincula este número: ${DONDE} y envíame el código que te aparece.`,
  vinculado: '¡Listo! Este número quedó vinculado a tu cuenta de AssetControl. Pregúntame lo que necesites del sistema. Para desvincularlo, escribe «desvincular».',
  codigoMalo: `Ese código no sirve o ya venció. Pide uno nuevo: ${DONDE}.`,
  demasiados: 'Hubo demasiados intentos con códigos. Espera una hora y pide uno nuevo en la aplicación.',
  desvinculado: 'Listo, desvinculé este número. No responderé por aquí hasta que lo vuelvas a vincular.',
  soloTexto: 'Por ahora solo leo mensajes de texto.',
  largo: 'Escríbeme hasta 1.000 letras por mensaje.',
  ocupado: 'Todavía estoy respondiendo tu mensaje anterior.',
  tope: 'Se acabaron los mensajes de Tavo por hoy. Vuelve mañana.',
  noDisponible: 'Tavo no está disponible en este momento.',
  sinRespuesta: 'No pude responder. Inténtalo de nuevo.',
  vencida: 'Esa propuesta ya no está vigente. Pídemela de nuevo.',
  descartada: 'Listo, no hice nada.',
} as const

const ERRORES: Record<number, string> = {
  403: 'No tienes permiso para eso. Si te pidieron cambiar la contraseña, hazlo primero en la aplicación.',
  404: 'Ya no encontré lo que ibas a cambiar.',
  409: 'Eso cambió mientras tanto. Pídemelo de nuevo para ver cómo quedó.',
  412: 'Eso cambió mientras tanto. Pídemelo de nuevo para ver cómo quedó.',
  428: 'Eso cambió mientras tanto. Pídemelo de nuevo para ver cómo quedó.',
  400: 'El sistema no aceptó el cambio. Revísalo en la aplicación.',
  422: 'El sistema no aceptó el cambio. Revísalo en la aplicación.',
  413: 'El archivo es demasiado grande para WhatsApp. Descárgalo en la aplicación.',
}

const BOTON = { nota: 'Recordar', descarga: 'Descargar', reporte: 'Enviar reporte', cambio: 'Confirmar' } as const

/** Lo que muestra el mensaje de los botones: lo arma el código con la propuesta, no el modelo. */
export function resumen(p: Propuesta): string {
  switch (p.tipo) {
    case 'reporte':
      return `Reporte de daño\n${p.nombre} (${p.codigo})\n${p.descripcion}`
    case 'nota':
      return `Recordar, ${p.alcance === 'empresa' ? 'para toda la empresa' : 'solo para ti'}:\n${JSON.stringify(p.texto)}`
    case 'descarga':
      return p.titulo
    case 'cambio':
      return [p.titulo, ...p.detalle].join('\n')
  }
}

export class CanalWhatsapp {
  readonly #modelo: Modelo | null
  readonly #api: string
  readonly #fetch: typeof fetch | undefined
  readonly #topes: Topes
  readonly #flask: Canal
  readonly #meta: Meta
  readonly #registro: Registro
  readonly #ahora: () => number
  readonly #historias = new Map<string, { mensajes: Mensaje[]; vence: number }>()
  readonly #pendientes = new Map<string, Pendiente>()
  readonly #vistos = new Map<string, number>()
  readonly #fallos = new Map<string, { veces: number; hasta: number }>()
  readonly #colas = new Map<string, Promise<void>>()

  constructor(d: { modelo: Modelo | null; api: string; fetch?: typeof fetch; topes: Topes; flask: Canal; meta: Meta; registro: Registro; ahora?: () => number }) {
    this.#modelo = d.modelo
    this.#api = d.api
    this.#fetch = d.fetch
    this.#topes = d.topes
    this.#flask = d.flask
    this.#meta = d.meta
    this.#registro = d.registro
    this.#ahora = d.ahora ?? Date.now
  }

  #limpiar() {
    const ahora = this.#ahora()
    for (const mapa of [this.#historias, this.#pendientes] as Map<string, { vence: number }>[]) for (const [k, v] of mapa) if (v.vence < ahora) mapa.delete(k)
    for (const [k, vence] of this.#vistos) if (vence < ahora) this.#vistos.delete(k)
    for (const [k, v] of this.#fallos) if (v.hasta < ahora) this.#fallos.delete(k)
  }

  /** Pone el mensaje en la fila de su número: los de un mismo número se atienden en orden. */
  atender(m: MensajeMeta): void {
    if (this.#vistos.has(m.id)) return
    this.#vistos.set(m.id, this.#ahora() + VIDA_VISTO)
    const cola = (this.#colas.get(m.from) ?? Promise.resolve()).then(() => this.#recibir(m))
    this.#colas.set(m.from, cola)
    void cola.finally(() => this.#colas.get(m.from) === cola && this.#colas.delete(m.from))
  }

  /** Para las pruebas y el apagado: espera lo que esté en curso. */
  async esperar(): Promise<void> {
    while (this.#colas.size > 0) await Promise.all(this.#colas.values())
  }

  /** Nunca lanza: lo que falle se le dice a la persona o va al registro. */
  async #recibir(m: MensajeMeta): Promise<void> {
    this.#limpiar()
    const telefono = m.from
    const inicio = performance.now()
    try {
      if (m.type === 'interactive' && m.interactive?.button_reply?.id) await this.#boton(telefono, m.interactive.button_reply.id)
      else if (m.type === 'text' && m.text?.body?.trim()) await this.#texto(telefono, m.text.body.trim())
      else await this.#decir(telefono, TEXTOS.soloTexto)
    } catch (error) {
      const status = error instanceof ErrorDeApi || error instanceof ErrorDeModelo ? error.status : undefined
      this.#registro.warn({ tipo: (error as Error).name, status, ms: Math.round(performance.now() - inicio) }, 'whatsapp fallido')
      await this.#decir(telefono, TEXTOS.sinRespuesta)
    }
  }

  async #decir(telefono: string, texto: string) {
    try {
      await this.#meta.texto(telefono, texto)
    } catch (error) {
      this.#registro.warn({ tipo: (error as Error).name, status: (error as { status?: number }).status }, 'whatsapp sin enviar')
    }
  }

  async #texto(telefono: string, texto: string) {
    if (/^desvincular\.?$/i.test(texto)) {
      await this.#flask.desvincular(telefono)
      this.#historias.delete(telefono)
      return this.#decir(telefono, TEXTOS.desvinculado)
    }
    const codigo = CODIGO.exec(texto)?.[0]
    if (codigo) return this.#vincular(telefono, codigo)
    if (!this.#modelo) return this.#decir(telefono, TEXTOS.noDisponible)
    if (texto.length > MAX_TEXTO) return this.#decir(telefono, TEXTOS.largo)

    const acceso = await this.#flask.acceso(telefono)
    if (!acceso) return this.#decir(telefono, TEXTOS.noVinculado)
    const api = new Api(this.#api, acceso.token, this.#fetch)
    const persona = await api.yo()
    if (!this.#topes.entrar(persona.id)) return this.#decir(telefono, TEXTOS.ocupado)
    try {
      if (!this.#topes.gastar(persona.id)) return this.#decir(telefono, TEXTOS.tope)
      const notas = await api.notas().catch(() => [])
      const historia = this.#historias.get(telefono)?.mensajes ?? []
      historia.push({ rol: 'persona', texto })
      const inicio = performance.now()
      const { medida, texto: respuesta, propuesta } = await conversar({ modelo: this.#modelo, api, rol: persona.rol, mensajes: historia, notas, canal: 'whatsapp' })
      historia.push({ rol: 'asistente', texto: respuesta })
      this.#historias.set(telefono, { mensajes: historia.slice(-MAX_HISTORIA), vence: this.#ahora() + VIDA_CONVERSACION })
      this.#registro.info({ ...medida, canal: 'whatsapp', propuso: propuesta?.tipo ?? null, ms: Math.round(performance.now() - inicio) }, 'turno')
      if (!propuesta) return this.#decir(telefono, respuesta)
      const id = randomUUID()
      this.#pendientes.set(id, { telefono, propuesta, id: randomUUID(), vence: this.#ahora() + VIDA_PROPUESTA })
      await this.#meta.botones(telefono, `${respuesta}\n\n${resumen(propuesta)}`, [
        { id: `si:${id}`, titulo: BOTON[propuesta.tipo] },
        { id: `no:${id}`, titulo: 'Descartar' },
      ])
    } finally {
      this.#topes.salir(persona.id)
    }
  }

  async #vincular(telefono: string, codigo: string) {
    const fallos = this.#fallos.get(telefono)
    if (fallos && fallos.veces >= MAX_FALLOS) return this.#decir(telefono, TEXTOS.demasiados)
    if (await this.#flask.vincular(telefono, codigo)) {
      this.#fallos.delete(telefono)
      this.#historias.delete(telefono)
      return this.#decir(telefono, TEXTOS.vinculado)
    }
    this.#fallos.set(telefono, { veces: (fallos?.veces ?? 0) + 1, hasta: fallos?.hasta ?? this.#ahora() + 60 * MIN })
    return this.#decir(telefono, TEXTOS.codigoMalo)
  }

  async #boton(telefono: string, boton: string) {
    const [decision, id] = boton.split(':', 2)
    const pendiente = id ? this.#pendientes.get(id) : undefined
    // Solo el número al que se le propuso, y una sola vez.
    if (!pendiente || pendiente.telefono !== telefono || pendiente.vence < this.#ahora()) return this.#decir(telefono, TEXTOS.vencida)
    this.#pendientes.delete(id!)
    if (decision !== 'si') return this.#decir(telefono, TEXTOS.descartada)
    const acceso = await this.#flask.acceso(telefono)
    if (!acceso) return this.#decir(telefono, TEXTOS.noVinculado)
    try {
      const hecho = await new Escritor(this.#api, acceso.token, this.#fetch).aplicar(pendiente.propuesta, pendiente.id)
      this.#registro.info({ canal: 'whatsapp', aplicado: pendiente.propuesta.tipo }, 'confirmado')
      if (hecho.archivo) await this.#meta.documento(telefono, hecho.archivo, hecho.texto)
      else await this.#decir(telefono, hecho.texto)
      const historia = this.#historias.get(telefono)
      if (historia) historia.mensajes.push({ rol: 'asistente', texto: hecho.texto })
    } catch (error) {
      if (!(error instanceof ErrorDeApi)) throw error
      this.#registro.warn({ canal: 'whatsapp', aplicado: pendiente.propuesta.tipo, status: error.status }, 'confirmado fallido')
      await this.#decir(telefono, error.status === 401 ? TEXTOS.noVinculado : (ERRORES[error.status] ?? 'No pude hacerlo. Inténtalo de nuevo o hazlo en la aplicación.'))
    }
  }
}
