import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { describe, it } from 'node:test'

import { leerConfig, whatsappDe } from '../src/config.ts'
import { Topes } from '../src/limites.ts'
import type { Modelo } from '../src/modelo.ts'
import { crearServidor } from '../src/servidor.ts'
import { CanalWhatsapp, TEXTOS } from '../src/whatsapp/canal.ts'
import { Canal } from '../src/whatsapp/flask.ts'
import { Meta } from '../src/whatsapp/meta.ts'
import { apiFalsa, dice, ModeloDeGuion, pide } from './ayuda.ts'

const SECRETO_APP = 'secreto-de-la-app-de-meta'
const SECRETO_AGENTE = 'secreto-compartido-con-flask-de-32-bytes-o-mas'
const NUMERO_ID = '1234567890'
const ANA = '573104445566'
const LUIS = '573109998877'
const EXTRANO = '573000000000'

type Enviado = { para: string; tipo: string; texto: string; botones: { id: string; title: string }[]; archivo?: string }

/** Flask con el canal: Ana (admin) y Luis (contador) vinculados. Anota lo que se escribe. */
function flask(escrituras: string[], vinculados = new Map([[ANA, 'admin'], [LUIS, 'contador']])) {
  const base = apiFalsa()
  return (async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(entrada))
    const json = (status: number, cuerpo: unknown) => new Response(status === 204 ? null : JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })
    if (url.pathname.startsWith('/canales/whatsapp/')) {
      if (new Headers(init?.headers).get('X-Agente-Secreto') !== SECRETO_AGENTE) return json(401, {})
      const { telefono, codigo } = JSON.parse(String(init?.body)) as { telefono: string; codigo?: string }
      const ruta = url.pathname.split('/').at(-1)
      if (ruta === 'vincular') {
        if (codigo?.toUpperCase().replace(/\s/g, '-') !== 'TAVO-ABCD-EFGH') return json(404, {})
        vinculados.set(telefono, 'contador')
        return json(204, null)
      }
      if (ruta === 'desvincular') return vinculados.delete(telefono), json(204, null)
      const rol = vinculados.get(telefono)
      return rol ? json(200, { access_token: rol, rol }) : json(404, {})
    }
    const metodo = init?.method ?? 'GET'
    if (metodo !== 'GET') {
      escrituras.push(`${metodo} ${url.pathname} ${new Headers(init?.headers).get('If-Match') ?? ''} ${String(init?.body)}`)
      const token = new Headers(init?.headers).get('Authorization')
      return token === 'Bearer admin' ? json(200, {}) : json(403, {})
    }
    if (url.pathname === '/activos/exportar') return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="activos-20261224.xlsx"' } })
    return base(entrada, init)
  }) as typeof fetch
}

/** Meta: guarda lo que Tavo envía. */
function meta(enviados: Enviado[]) {
  return (async (entrada: string | URL | Request, init?: RequestInit) => {
    const url = String(entrada)
    assert.ok(url.startsWith(`https://graph.test/v27.0/${NUMERO_ID}/`))
    if (url.endsWith('/media')) {
      const archivo = (init?.body as FormData).get('file') as File
      return Response.json({ id: `media:${archivo.name}` })
    }
    const m = JSON.parse(String(init?.body)) as { to: string; type: string; text?: { body: string }; interactive?: { body: { text: string }; action: { buttons: { reply: { id: string; title: string } }[] } }; document?: { id: string; caption: string } }
    enviados.push({ para: m.to, tipo: m.type, texto: m.text?.body ?? m.interactive?.body.text ?? m.document?.caption ?? '', botones: m.interactive?.action.buttons.map((b) => b.reply) ?? [], archivo: m.document?.id })
    return Response.json({ messages: [{ id: 'wamid.x' }] })
  }) as typeof fetch
}

function montar(modelo: Modelo | null, { topes = new Topes(10, 10), vinculados = undefined as Map<string, string> | undefined, lineas = [] as string[] } = {}) {
  const enviados: Enviado[] = []
  const escrituras: string[] = []
  const conFetch = flask(escrituras, vinculados)
  const registro = { info: (o: object, m: string) => void lineas.push(JSON.stringify({ ...o, m })), warn: (o: object, m: string) => void lineas.push(JSON.stringify({ ...o, m })) }
  const canal = new CanalWhatsapp({ modelo, api: 'http://flask', fetch: conFetch, topes, flask: new Canal('http://flask', SECRETO_AGENTE, conFetch), meta: new Meta({ graph: 'https://graph.test/v27.0', numeroId: NUMERO_ID, token: 'token-meta' }, meta(enviados)), registro })
  const app = crearServidor({ modelo, api: 'http://flask', topes, fetch: conFetch, whatsapp: { canal, numeroId: NUMERO_ID, secretoApp: SECRETO_APP, tokenVerificacion: 'verificame' } })
  let n = 0
  const escribir = async (de: string, mensaje: object, { firma = true, numero = NUMERO_ID } = {}) => {
    const cuerpo = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: numero }, messages: [{ id: `wamid.${++n}`, from: de, ...mensaje }] } }] }] })
    const r = await app.inject({ method: 'POST', url: '/agente/whatsapp', payload: cuerpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': firma ? `sha256=${createHmac('sha256', SECRETO_APP).update(cuerpo).digest('hex')}` : 'sha256=00' } })
    await canal.esperar()
    return r
  }
  const texto = (de: string, body: string, opciones?: { firma?: boolean; numero?: string }) => escribir(de, { type: 'text', text: { body } }, opciones)
  const boton = (de: string, id: string) => escribir(de, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: 'x' } } })
  return { app, canal, enviados, escrituras, texto, boton, escribir }
}

describe('Tavo por WhatsApp', () => {
  it('Meta verifica la dirección con el token', async () => {
    const { app } = montar(new ModeloDeGuion())
    const bien = await app.inject({ url: '/agente/whatsapp?hub.mode=subscribe&hub.verify_token=verificame&hub.challenge=4242' })
    assert.equal(bien.body, '4242')
    assert.equal((await app.inject({ url: '/agente/whatsapp?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=1' })).statusCode, 403)
  })

  it('sin firma válida no atiende nada, y de otro número de Meta tampoco', async () => {
    const modelo = new ModeloDeGuion(dice('hola'))
    const { texto, enviados } = montar(modelo)
    assert.equal((await texto(ANA, 'hola', { firma: false })).statusCode, 401)
    assert.equal((await texto(ANA, 'hola', { numero: '999' })).statusCode, 200)
    assert.deepEqual(enviados, [])
    assert.equal(modelo.recibido.length, 0)
  })

  it('un número sin vincular recibe cómo vincularlo y el modelo no se llama', async () => {
    const modelo = new ModeloDeGuion()
    const { texto, enviados } = montar(modelo)
    await texto(EXTRANO, '¿cuántos activos hay?')
    assert.deepEqual(enviados.map((e) => [e.para, e.texto]), [[EXTRANO, TEXTOS.noVinculado]])
    assert.equal(modelo.recibido.length, 0)
  })

  it('vincular con el código, también escrito a mano; y desvincular', async () => {
    const { texto, enviados } = montar(new ModeloDeGuion(dice('Hay 214 activos.')))
    await texto(EXTRANO, 'Hola Tavo, mi código es TAVO-XXXX-XXXX')
    await texto(EXTRANO, 'tavo abcd efgh')
    await texto(EXTRANO, 'cuántos activos hay')
    await texto(EXTRANO, 'desvincular')
    await texto(EXTRANO, 'hola')
    assert.deepEqual(enviados.map((e) => e.texto), [TEXTOS.codigoMalo, TEXTOS.vinculado, 'Hay 214 activos.', TEXTOS.desvinculado, TEXTOS.noVinculado])
  })

  it('tras cinco códigos malos, espera', async () => {
    const { texto, enviados } = montar(new ModeloDeGuion())
    for (let i = 0; i < 6; i++) await texto(EXTRANO, 'TAVO-2222-2222')
    assert.equal(enviados.at(-1)!.texto, TEXTOS.demasiados)
  })

  it('conversa con los permisos de quien escribe y recuerda la conversación', async () => {
    const modelo = new ModeloDeGuion(pide('buscar_activos', { texto: 'autoclave' }), dice('La Autoclave (BD-100) está en Box 2.'), dice('Sí, está activa.'))
    const lineas: string[] = []
    const { texto, enviados } = montar(modelo, { lineas })
    await texto(LUIS, '¿dónde está la autoclave?')
    await texto(LUIS, '¿y está activa?')
    assert.deepEqual(enviados.map((e) => [e.para, e.texto]), [[LUIS, 'La Autoclave (BD-100) está en Box 2.'], [LUIS, 'Sí, está activa.']])
    const sistema = modelo.recibido[0]!.entrada[0] as { content: string }
    assert.match(sistema.content, /equipo de conteo.*por WhatsApp/)
    // Al contador no se le ofrecen herramientas de administrador.
    assert.ok(!modelo.recibido[0]!.herramientas.some((h) => h.name === 'valor_inventario'))
    // La segunda respuesta ve la primera pregunta.
    assert.ok(JSON.stringify(modelo.recibido[2]!.entrada).includes('dónde está la autoclave'))
    // Ni el número ni lo escrito van al registro.
    assert.ok(!lineas.join().includes(LUIS) && !lineas.join().includes('autoclave'))
  })

  it('un cambio llega con botones y solo se aplica al confirmar, desde ese número, una vez', async () => {
    const modelo = new ModeloDeGuion(pide('proponer_estado', { codigo: 'BD-100', estado: 'en_reparacion' }), dice('Revisa y pulsa «Confirmar».'))
    const { texto, boton, enviados, escrituras } = montar(modelo)
    await texto(ANA, 'pasa el BD-100 a reparación')
    const tarjeta = enviados.at(-1)!
    assert.equal(tarjeta.tipo, 'interactive')
    assert.match(tarjeta.texto, /Enviar a reparación Autoclave \(BD-100\)/)
    assert.deepEqual(tarjeta.botones.map((b) => b.title), ['Confirmar', 'Descartar'])
    assert.deepEqual(escrituras, [])
    const si = tarjeta.botones[0]!.id
    await boton(LUIS, si)
    assert.equal(enviados.at(-1)!.texto, TEXTOS.vencida)
    await boton(ANA, si)
    assert.deepEqual(escrituras, ['POST /activos/id-BD-100/estado "1" {"estado":"en_reparacion"}'])
    assert.match(enviados.at(-1)!.texto, /^Hecho: Enviar a reparación/)
    await boton(ANA, si)
    assert.equal(escrituras.length, 1)
    assert.equal(enviados.at(-1)!.texto, TEXTOS.vencida)
  })

  it('«Descartar» no hace nada', async () => {
    const { texto, boton, enviados, escrituras } = montar(new ModeloDeGuion(pide('proponer_estado', { codigo: 'BD-100', estado: 'en_reparacion' }), dice('Revisa.')))
    await texto(ANA, 'a reparación el BD-100')
    await boton(ANA, enviados.at(-1)!.botones[1]!.id)
    assert.deepEqual(escrituras, [])
    assert.equal(enviados.at(-1)!.texto, TEXTOS.descartada)
  })

  it('el reporte en Excel llega como documento', async () => {
    const { texto, boton, enviados } = montar(new ModeloDeGuion(pide('preparar_descarga', { archivo: 'activos' }), dice('Pulsa «Descargar».')))
    await texto(ANA, 'genera un reporte en excel')
    assert.equal(enviados.at(-1)!.botones[0]!.title, 'Descargar')
    await boton(ANA, enviados.at(-1)!.botones[0]!.id)
    assert.equal(enviados.at(-1)!.tipo, 'document')
    assert.equal(enviados.at(-1)!.archivo, 'media:activos-20261224.xlsx')
  })

  it('si Flask lo niega, lo dice', async () => {
    // Luis es contador: Flask le niega el cambio aunque se lo hubieran propuesto.
    const vinculados = new Map([[ANA, 'admin']])
    const { texto, boton, enviados } = montar(new ModeloDeGuion(pide('proponer_estado', { codigo: 'BD-100', estado: 'en_reparacion' }), dice('Revisa.')), { vinculados })
    await texto(ANA, 'a reparación')
    vinculados.set(ANA, 'contador')
    await boton(ANA, enviados.at(-1)!.botones[0]!.id)
    assert.match(enviados.at(-1)!.texto, /No tienes permiso/)
  })

  it('un mensaje repetido por Meta se atiende una vez; y lo que no es texto, se dice', async () => {
    const modelo = new ModeloDeGuion(dice('uno'))
    const { escribir, enviados, canal } = montar(modelo)
    const m = { id: 'wamid.igual', from: ANA, type: 'text', text: { body: 'hola' } }
    canal.atender(m)
    canal.atender(m)
    await canal.esperar()
    await escribir(ANA, { type: 'image', image: { id: 'x' } })
    assert.deepEqual(enviados.map((e) => e.texto), ['uno', TEXTOS.soloTexto])
  })

  it('el tope diario es por persona, también por WhatsApp', async () => {
    const { texto, enviados } = montar(new ModeloDeGuion(dice('a'), dice('b')), { topes: new Topes(1, 10) })
    await texto(ANA, 'uno')
    await texto(ANA, 'dos')
    assert.deepEqual(enviados.map((e) => e.texto), ['a', TEXTOS.tope])
  })

  it('sin las variables de WhatsApp las rutas no existen; con algunas, no arranca', async () => {
    const app = crearServidor({ modelo: null, api: 'http://flask', topes: new Topes(1, 1) })
    assert.equal((await app.inject({ url: '/agente/whatsapp' })).statusCode, 404)
    assert.equal(whatsappDe(leerConfig({})), null)
    assert.throws(() => whatsappDe(leerConfig({ WHATSAPP_TOKEN: 'x' })), /faltan WHATSAPP_APP_SECRET/)
    const completa = whatsappDe(leerConfig({ WHATSAPP_TOKEN: 't', WHATSAPP_APP_SECRET: 's', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_PHONE_NUMBER_ID: '1', AGENTE_SECRETO: SECRETO_AGENTE }))
    assert.equal(completa?.graph, 'https://graph.facebook.com/v27.0')
  })
})
