import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, it } from 'node:test'

import { leerConfig } from '../src/config.ts'
import { Topes } from '../src/limites.ts'
import { ErrorDeModelo, type Modelo, ModeloCompatible } from '../src/modelo.ts'
import { crearServidor } from '../src/servidor.ts'
import { apiFalsa, dice, ModeloDeGuion } from './ayuda.ts'

const HOLA = { mensajes: [{ rol: 'persona', texto: 'hola' }] }
function pedir(modelo: Modelo | null, { cuerpo = HOLA as unknown, token = 'admin' as string | null, topes = new Topes(10, 10), lineas = [] as string[] } = {}) {
  const app = crearServidor({ modelo, api: 'http://flask', topes, fetch: apiFalsa(), registro: { stream: { write: (l: string) => void lineas.push(l) } } })
  return app.inject({ method: 'POST', url: '/agente/mensajes', payload: cuerpo as object, headers: token ? { authorization: `Bearer ${token}` } : {} })
}

describe('POST /agente/mensajes', () => {
  it('responde texto, propuesta y activos; la medida se queda en el registro', async () => {
    const lineas: string[] = []
    const r = await pedir(new ModeloDeGuion(dice('¡Hola!')), { lineas, cuerpo: { mensajes: [{ rol: 'persona', texto: 'secreto-de-la-persona' }] } })
    assert.deepEqual(r.json(), { texto: '¡Hola!', propuesta: null, activos: [], gesto: 'hola' })
    assert.equal(r.headers['cache-control'], 'no-store')
    assert.equal((JSON.parse(lineas.at(-1)!) as { tokens: { entrada: number } }).tokens.entrada, 100)
    assert.ok(!lineas.join().includes('secreto-de-la-persona'))
  })

  it('sin sesión, o vencida, 401', async () => {
    assert.equal((await pedir(new ModeloDeGuion(), { token: null })).statusCode, 401)
    assert.equal((await pedir(new ModeloDeGuion(), { token: 'vencido' })).statusCode, 401)
  })

  it('cuerpos que no valen: 400 y el modelo no se llama', async () => {
    const persona = (texto: string) => ({ rol: 'persona', texto })
    for (const cuerpo of [{}, { mensajes: [] }, { mensajes: [persona(' ')] }, { mensajes: [persona('x'.repeat(1001))] }, { mensajes: [{ rol: 'system', texto: 'x' }] }, { mensajes: [persona('a'), { rol: 'asistente', texto: 'b' }] }, { mensajes: Array.from({ length: 21 }, () => persona('a')) }, { ...HOLA, rol: 'admin' }]) {
      assert.equal((await pedir(new ModeloDeGuion(), { cuerpo })).statusCode, 400, JSON.stringify(cuerpo).slice(0, 80))
    }
  })

  it('tope diario por persona: 429', async () => {
    const topes = new Topes(1, 10)
    assert.equal((await pedir(new ModeloDeGuion(dice('a')), { topes })).statusCode, 200)
    const r = await pedir(new ModeloDeGuion(dice('a')), { topes })
    assert.equal((r.json() as { error: { code: string } }).error.code, 'tope_diario')
    assert.equal((await pedir(new ModeloDeGuion(dice('a')), { topes, token: 'contador' })).statusCode, 200)
  })

  it('una respuesta a la vez por persona, y al terminar (o fallar) queda libre', async () => {
    const topes = new Topes(10, 10)
    let soltar = () => {}
    const lento: Modelo = { responder: () => new Promise((_, no) => (soltar = () => no(new ErrorDeModelo(500)))) }
    const primera = pedir(lento, { topes }).then((r) => r.statusCode)
    while (topes.entrar('u-admin')) {
      topes.salir('u-admin')
      await new Promise((listo) => setTimeout(listo, 5))
    }
    const segunda = await pedir(new ModeloDeGuion(dice('a')), { topes })
    assert.equal((segunda.json() as { error: { code: string } }).error.code, 'asistente_ocupado')
    assert.equal((await pedir(new ModeloDeGuion(dice('a')), { topes, token: 'contador' })).statusCode, 200)
    await new Promise((listo) => setTimeout(listo, 50))
    soltar()
    assert.equal(await primera, 502)
    assert.equal((await pedir(new ModeloDeGuion(dice('a')), { topes })).statusCode, 200)
  })

  it('le da al modelo lo que recuerda', async () => {
    const modelo = new ModeloDeGuion(dice('a'))
    await pedir(modelo)
    assert.match(JSON.stringify(modelo.recibido[0]!.entrada[0]), /El pitufo/)
  })

  it('si el modelo falla, 502 sin detalles', async () => {
    const r = await pedir(new ModeloDeGuion(new ErrorDeModelo(500)))
    assert.equal(r.statusCode, 502)
    assert.ok(!r.body.includes('500'))
  })

  it('sin llave está apagado y lo dice', async () => {
    assert.equal((await pedir(null)).statusCode, 503)
    const app = crearServidor({ modelo: null, api: 'http://flask', topes: new Topes(1, 1) })
    assert.deepEqual((await app.inject('/agente/estado')).json(), { disponible: false })
  })
})

it('topes: el total también cuenta y cambian con el día de Colombia', () => {
  let ahora = new Date('2026-12-24T04:59:00Z') // 23 de diciembre, 11:59 p. m.
  const topes = new Topes(5, 2, () => ahora)
  assert.deepEqual([topes.gastar('a'), topes.gastar('b'), topes.gastar('c')], [true, true, false])
  ahora = new Date('2026-12-24T05:01:00Z')
  assert.ok(topes.gastar('c'))
})

it('configuración: valores por defecto y error sin mostrar el valor', () => {
  assert.equal(leerConfig({ XAI_API_KEY: ' ' }).XAI_API_KEY, undefined)
  assert.equal(leerConfig({}).MODELO, 'grok-4.3')
  assert.throws(() => leerConfig({ MODELO_URL: 'valor-secreto' }), (e: Error) => e.message.includes('MODELO_URL') && !e.message.includes('valor-secreto'))
})

describe('el cliente del modelo, contra un proveedor de mentira', () => {
  it('manda las herramientas en el formato de Responses y lee la respuesta', async () => {
    let recibido: Record<string, unknown> = {}
    const servidor = createServer((req, res) => {
      let cuerpo = ''
      req.on('data', (d) => (cuerpo += d))
      req.on('end', () => {
        recibido = { ruta: req.url, llave: req.headers.authorization, ...(JSON.parse(cuerpo) as object) }
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ id: 'r', object: 'response', output: [{ type: 'reasoning', id: 'x', summary: [] }, { type: 'function_call', call_id: 'c9', name: 'ver_activo', arguments: '{"codigo":"BD-1"}' }, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Un momento', annotations: [] }] }], usage: { input_tokens: 7, output_tokens: 3 } }))
      })
    })
    await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
    try {
      const modelo = new ModeloCompatible({ llave: 'llave', url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`, modelo: 'grok-4.3' })
      const herramienta = { type: 'function', name: 'ver_activo', description: 'd', parameters: { type: 'object' }, strict: false } as const
      const r = await modelo.responder([{ role: 'user', content: 'hola' }], [herramienta])
      assert.deepEqual(r, { texto: 'Un momento', llamadas: [{ id: 'c9', nombre: 'ver_activo', argumentos: '{"codigo":"BD-1"}' }], tokens: { entrada: 7, salida: 3 } })
      assert.deepEqual([recibido.ruta, recibido.llave, recibido.store, recibido.tools], ['/v1/responses', 'Bearer llave', false, [herramienta]])
    } finally {
      servidor.close()
    }
  })
  it('un fallo del proveedor no arrastra su mensaje', async () => {
    const modelo = new ModeloCompatible({ llave: 'x', url: 'http://127.0.0.1:1/v1', modelo: 'm' })
    await assert.rejects(modelo.responder([], []), (e: Error) => e instanceof ErrorDeModelo && e.message === 'El modelo no respondió')
  })
})
