import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { conversar, instrucciones, mencionados } from '../src/agente.ts'
import { Api, ErrorDeApi } from '../src/api.ts'
import type { Respuesta } from '../src/modelo.ts'
import { apiFalsa, dice, ModeloDeGuion, pide } from './ayuda.ts'

const hablar = (modelo: ModeloDeGuion, texto: string, rol: 'admin' | 'contador' = 'admin', pedidas: string[] = []) =>
  conversar({ modelo, api: new Api('http://flask', rol, apiFalsa(pedidas)), rol, mensajes: [{ rol: 'persona', texto }] })

describe('el ciclo del agente', () => {
  it('usa la herramienta, responde y enlaza solo lo que menciona', async () => {
    const modelo = new ModeloDeGuion(pide('buscar_activos', { texto: 'a' }), dice('La Autoclave (BD-100) está en Box 2.'))
    const salida = await hablar(modelo, '¿dónde está la autoclave?')
    assert.equal(salida.texto, 'La Autoclave (BD-100) está en Box 2.')
    assert.deepEqual(salida.activos, [{ codigo: 'BD-100', nombre: 'Autoclave' }])
    assert.deepEqual(salida.medida, { vueltas: 2, herramientas: ['buscar_activos'], tokens: { entrada: 200, salida: 20 } })
  })

  it('un reporte se propone, nunca se envía', async () => {
    const pedidas: string[] = []
    const modelo = new ModeloDeGuion(pide('proponer_reporte', { codigo: 'bd-100', descripcion: 'Bota agua' }), dice('Revisa y pulsa «Enviar reporte».'))
    const { propuesta } = await hablar(modelo, 'la autoclave bota agua', 'contador', pedidas)
    assert.deepEqual(propuesta, { tipo: 'reporte', activo_id: 'id-BD-100', codigo: 'BD-100', nombre: 'Autoclave', descripcion: 'Bota agua' })
    assert.ok(pedidas.every((p) => p.startsWith('GET ')), pedidas.join())
  })

  it('un activo dado de baja no se propone', async () => {
    const modelo = new ModeloDeGuion(pide('proponer_reporte', { codigo: 'BD-300', descripcion: 'Rota' }), dice('Está dada de baja.'))
    assert.equal((await hablar(modelo, 'la silla vieja está rota')).propuesta, null)
  })

  it('no da vueltas sin fin: en la última ya no hay herramientas', async () => {
    const modelo = new ModeloDeGuion(...Array.from({ length: 4 }, () => pide('resumen_inventario')), { ...pide('resumen_inventario'), texto: 'Son 214.' })
    const salida = await hablar(modelo, '¿cuántos hay?')
    assert.equal(salida.texto, 'Son 214.')
    assert.deepEqual(modelo.recibido.at(-1)?.herramientas, [])
  })

  it('el gesto dice cómo le fue en la última búsqueda', async () => {
    const nada = pide('buscar_activos', { texto: 'tomógrafo' })
    const algo = pide('buscar_activos', { texto: 'autoclave' })
    assert.equal((await hablar(new ModeloDeGuion(dice('¡Hola!')), 'hola')).gesto, 'hola')
    assert.equal((await hablar(new ModeloDeGuion(nada, dice('No hay.')), 'x')).gesto, 'duda')
    assert.equal((await hablar(new ModeloDeGuion(nada, algo, dice('Aquí.')), 'x')).gesto, 'listo')
  })

  it('si el modelo no dice nada, hay una frase', async () => {
    assert.match((await hablar(new ModeloDeGuion(dice('  ')), 'hola')).texto, /otra forma/)
  })

  it('varias herramientas a la vez vuelven cada una con su llamada', async () => {
    const dos = pide('ver_activo', { codigo: 'BD-100' }, 'a')
    dos.llamadas.push(...pide('ver_activo', { codigo: 'BD-200' }, 'b').llamadas)
    const modelo = new ModeloDeGuion(dos, dice('ok'))
    await hablar(modelo, 'compara')
    const salidas = modelo.recibido[1]!.entrada.filter((e) => 'type' in e && e.type === 'function_call_output')
    assert.deepEqual(salidas.map((s) => 'call_id' in s && s.call_id), ['a', 'b'])
  })
})

describe('permisos y datos', () => {
  it('al contador no se le ofrecen las del admin ni le llega ningún precio', async () => {
    const modelo = new ModeloDeGuion(pide('ver_activo', { codigo: 'BD-100' }), dice('ok'))
    await hablar(modelo, '¿cuánto vale la autoclave?', 'contador')
    const nombres = modelo.recibido[0]!.herramientas.map((h) => h.name)
    assert.ok(!nombres.includes('danos_por_atender') && !nombres.includes('mantenimientos_pendientes'))
    assert.ok(!JSON.stringify(modelo.recibido).includes('8500000'))
  })

  it('si el modelo pide una que no le toca, no se ejecuta', async () => {
    const pedidas: string[] = []
    for (const nombre of ['danos_por_atender', 'constructor', 'borrar_todo']) {
      const modelo = new ModeloDeGuion(pide(nombre), dice('No puedo.'))
      await hablar(modelo, 'muéstrame', 'contador', pedidas)
      assert.ok('error' in modelo.resultado())
    }
    assert.deepEqual(pedidas, [])
  })

  it('al modelo no le llegan nombres, correos ni ids internos', async () => {
    const modelo = new ModeloDeGuion(pide('danos_por_atender'), pide('mantenimientos_pendientes'), dice('ok'))
    await hablar(modelo, '¿qué hay pendiente?')
    const todo = JSON.stringify(modelo.recibido.at(-1)!.entrada)
    for (const privado of ['Luis', '@', 'id-BD', 'row_version']) assert.ok(!todo.includes(privado), privado)
  })

  it('pendientes: solo los vencidos o cercanos', async () => {
    const modelo = new ModeloDeGuion(pide('mantenimientos_pendientes'), dice('ok'))
    await hablar(modelo, '¿qué está vencido?')
    const r = modelo.resultado() as unknown as { total: number; vencidos: number; lista: { codigo: string; precio_cop?: string }[] }
    assert.deepEqual([r.total, r.vencidos, r.lista[0]?.codigo], [1, 1, 'BD-100'])
  })
})

describe('errores', () => {
  const casos: [string, Respuesta][] = [
    ['código que no existe', pide('ver_activo', { codigo: 'XX' })],
    ['argumentos que no cumplen', pide('ver_activo', { codigo: 5 })],
    ['JSON roto', { ...pide('ver_activo'), llamadas: [{ id: 'c', nombre: 'ver_activo', argumentos: '{' }] }],
  ]
  for (const [caso, llamada] of casos) {
    it(`${caso}: el modelo lo sabe y puede explicarlo`, async () => {
      const modelo = new ModeloDeGuion(llamada, dice('No lo encontré.'))
      assert.equal((await hablar(modelo, 'x')).texto, 'No lo encontré.')
      assert.ok('error' in modelo.resultado())
    })
  }
  it('la sesión vencida sale del agente: la renueva la web', async () => {
    const api = new Api('http://flask', 'vencido', apiFalsa())
    const modelo = new ModeloDeGuion(pide('resumen_inventario'))
    await assert.rejects(conversar({ modelo, api, rol: 'admin', mensajes: [{ rol: 'persona', texto: 'x' }] }), (e) => e instanceof ErrorDeApi && e.status === 401)
  })
})

it('mencionados: códigos enteros, no pedazos', () => {
  const vistos = new Map([['BD-1', 'Micromotor'], ['BD-100', 'Autoclave']])
  assert.deepEqual(mencionados('Es la bd-100.', vistos), [{ codigo: 'BD-100', nombre: 'Autoclave' }])
  assert.deepEqual(mencionados('Ninguno', vistos), [])
})

it('las instrucciones llevan la fecha de Colombia y el rol', () => {
  const texto = instrucciones('contador', new Date('2026-12-24T02:00:00Z'))
  assert.match(texto, /23 de diciembre de 2026/)
  assert.match(texto, /no ve precios/)
})
