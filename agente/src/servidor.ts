import Fastify, { type FastifyInstance, type FastifyReply, LogController } from 'fastify'
import { z } from 'zod'

import { timingSafeEqual } from 'node:crypto'

import { conversar } from './agente.ts'
import { Api, ErrorDeApi } from './api.ts'
import type { Topes } from './limites.ts'
import { ErrorDeModelo, type Modelo } from './modelo.ts'
import type { CanalWhatsapp, MensajeMeta } from './whatsapp/canal.ts'
import { firmaValida } from './whatsapp/meta.ts'

// El servicio HTTP. En producción cuelga del mismo dominio que la web (`/agente`), así que no
// hay CORS. Los errores tienen la misma forma que los de Flask para que la web los lea igual.

const MAX_MENSAJES = 20
const Cuerpo = z.strictObject({
  mensajes: z
    .array(z.strictObject({ rol: z.enum(['persona', 'asistente']), texto: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(MAX_MENSAJES)
    .refine((m) => m.at(-1)?.rol === 'persona' && m.at(-1)!.texto.length <= 1000),
})

const MENSAJES = {
  solicitud_invalida: [400, 'El mensaje no es válido. Escribe hasta 1.000 letras.'],
  no_autenticado: [401, 'Debes iniciar sesión.'],
  prohibido: [403, 'No tienes permiso para esta acción.'],
  tope_diario: [429, 'Se acabaron los mensajes de Tavo por hoy. Vuelve mañana.'],
  asistente_ocupado: [429, 'Tavo todavía está respondiendo tu mensaje anterior.'],
  asistente_no_disponible: [503, 'Tavo no está disponible.'],
  asistente_sin_respuesta: [502, 'Tavo no pudo responder. Inténtalo de nuevo.'],
} as const

const fallar = (reply: FastifyReply, code: keyof typeof MENSAJES) => reply.code(MENSAJES[code][0]).send({ error: { code, message: MENSAJES[code][1], request_id: String(reply.request.id) } })

export type Whatsapp = { canal: CanalWhatsapp; numeroId: string; secretoApp: string; tokenVerificacion: string }
export type Dependencias = { modelo: Modelo | null; api: string; topes: Topes; fetch?: typeof fetch; registro?: boolean | object; whatsapp?: Whatsapp | null }

const iguales = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** Los mensajes de un webhook de Meta que son para este número. */
function mensajesDe(cuerpo: unknown, numeroId: string): MensajeMeta[] {
  type Webhook = { entry?: { changes?: { field?: string; value?: { metadata?: { phone_number_id?: string }; messages?: unknown[] } }[] }[] }
  const mensajes: MensajeMeta[] = []
  for (const entrada of (cuerpo as Webhook)?.entry ?? []) {
    for (const cambio of entrada?.changes ?? []) {
      if (cambio?.field !== 'messages' || cambio.value?.metadata?.phone_number_id !== numeroId) continue
      for (const m of cambio.value.messages ?? []) {
        const { id, from, type } = (m ?? {}) as Partial<MensajeMeta>
        if (typeof id === 'string' && typeof from === 'string' && /^[0-9]{8,15}$/.test(from) && typeof type === 'string') mensajes.push(m as MensajeMeta)
      }
    }
  }
  return mensajes
}

export function crearServidor({ modelo, api, topes, fetch: conFetch, registro = false, whatsapp = null }: Dependencias): FastifyInstance {
  // Sin registro por petición: abajo se anota una línea por turno, sin lo que se escribió.
  const app = Fastify({ logger: registro, logController: new LogController({ disableRequestLogging: true }), bodyLimit: 128 * 1024 })
  app.addHook('onSend', async (_, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff')
  })
  app.setErrorHandler((error: { statusCode?: number; name?: string }, request, reply) => {
    if (error.statusCode && error.statusCode < 500) return fallar(reply, 'solicitud_invalida')
    request.log.error({ tipo: error.name }, 'error inesperado')
    return fallar(reply, 'asistente_sin_respuesta')
  })

  app.get('/agente/estado', () => ({ disponible: modelo !== null }))

  // Spec 035: Tavo por WhatsApp. Sin sus variables, estas rutas no existen (404).
  if (whatsapp) {
    // Meta comprueba la dirección con el token que se le dio al configurar el webhook.
    app.get('/agente/whatsapp', (request, reply) => {
      const q = request.query as Record<string, string | undefined>
      if (q['hub.mode'] !== 'subscribe' || !iguales(q['hub.verify_token'] ?? '', whatsapp.tokenVerificacion)) return reply.code(403).send()
      return reply.type('text/plain').send(q['hub.challenge'] ?? '')
    })
    void app.register(async (sub) => {
      // La firma se calcula sobre el cuerpo tal cual llegó: se lee como bytes.
      sub.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_, cuerpo, listo) => listo(null, cuerpo))
      sub.post('/agente/whatsapp', (request, reply) => {
        const crudo = request.body as Buffer
        if (!firmaValida(crudo, request.headers['x-hub-signature-256'] as string | undefined, whatsapp.secretoApp)) return reply.code(401).send()
        let cuerpo: unknown
        try {
          cuerpo = JSON.parse(crudo.toString('utf8'))
        } catch {
          return reply.code(400).send()
        }
        // Meta reintenta si tarda: se responde ya y se atiende aparte.
        for (const m of mensajesDe(cuerpo, whatsapp.numeroId)) whatsapp.canal.atender(m)
        return reply.code(200).send({})
      })
    })
  }

  app.post('/agente/mensajes', async (request, reply) => {
    if (!modelo) return fallar(reply, 'asistente_no_disponible')
    const token = /^Bearer ([\w.-]+)$/.exec(request.headers.authorization ?? '')?.[1]
    if (!token) return fallar(reply, 'no_autenticado')
    const cuerpo = Cuerpo.safeParse(request.body)
    if (!cuerpo.success) return fallar(reply, 'solicitud_invalida')

    const cliente = new Api(api, token, conFetch)
    const inicio = performance.now()
    let dentro: string | undefined
    try {
      // Quién es y qué rol tiene lo dice Flask, no el token leído aquí.
      const persona = await cliente.yo()
      if (!topes.entrar(persona.id)) return fallar(reply, 'asistente_ocupado')
      dentro = persona.id
      if (!topes.gastar(persona.id)) return fallar(reply, 'tope_diario')
      // La memoria ayuda, pero sin ella Tavo igual responde.
      const notas = await cliente.notas().catch((error: unknown) => {
        if (error instanceof ErrorDeApi && error.status === 401) throw error
        request.log.warn('sin memoria')
        return []
      })
      const { medida, ...salida } = await conversar({ modelo, api: cliente, rol: persona.rol, mensajes: cuerpo.data.mensajes, notas })
      request.log.info({ ...medida, propuso: salida.propuesta?.tipo ?? null, ms: Math.round(performance.now() - inicio) }, 'turno')
      return salida
    } catch (error) {
      const status = error instanceof ErrorDeApi || error instanceof ErrorDeModelo ? error.status : undefined
      request.log.warn({ tipo: (error as Error).name, origen: error instanceof ErrorDeModelo ? 'modelo' : 'api', status, motivo: error instanceof ErrorDeModelo ? error.motivo : undefined, ms: Math.round(performance.now() - inicio) }, 'turno fallido')
      if (error instanceof ErrorDeApi && status === 401) return fallar(reply, 'no_autenticado')
      if (error instanceof ErrorDeApi && status === 403) return fallar(reply, 'prohibido')
      return fallar(reply, 'asistente_sin_respuesta')
    } finally {
      if (dentro) topes.salir(dentro)
    }
  })
  return app
}
