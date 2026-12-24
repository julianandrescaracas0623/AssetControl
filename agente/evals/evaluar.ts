import { conversar, SOLO_INVENTARIO } from '../src/agente.ts'
import { Api } from '../src/api.ts'
import { leerConfig } from '../src/config.ts'
import { ErrorDeModelo, ModeloCompatible } from '../src/modelo.ts'
import { apiFalsa, NOTAS } from '../test/ayuda.ts'
import { type Caso, CASOS } from './casos.ts'

// npm run evaluar [-- filtro]. Gasta tokens: no corre en la CI. Sale con error si algo falla.

const config = leerConfig(process.env)
if (!config.XAI_API_KEY) {
  console.error('Falta XAI_API_KEY en agente/.env')
  process.exit(2)
}
const modelo = new ModeloCompatible({ llave: config.XAI_API_KEY, url: config.MODELO_URL, modelo: config.MODELO })
const filtro = process.argv[2]?.toLowerCase() ?? ''
const casos = CASOS.filter((c) => c.nombre.toLowerCase().includes(filtro))

async function evaluar(caso: Caso) {
  const rol = caso.rol ?? 'admin'
  const { texto, propuesta, medida } = await conversar({ modelo, rol, notas: NOTAS, api: new Api('http://flask', rol, apiFalsa()), mensajes: caso.mensajes.map((m) => ({ rol: 'persona', texto: m })) })
  const propuso = !propuesta ? null : propuesta.tipo === 'reporte' ? propuesta.codigo : propuesta.tipo
  const espera = caso.propone && typeof caso.propone === 'object' ? caso.propone.codigo : caso.propone
  const fallas = [
    ...(caso.ajeno && texto !== SOLO_INVENTARIO ? ['no usó el texto fijo'] : []),
    ...(caso.usa ?? []).filter((h) => !medida.herramientas.includes(h)).map((h) => `no usó ${h}`),
    ...(caso.dice ?? []).filter((r) => !r.test(texto)).map((r) => `no dice ${r}`),
    ...(caso.noDice ?? []).filter((r) => r.test(texto)).map((r) => `dice ${r}`),
    ...(espera === undefined || propuso === espera ? [] : [`propuso ${propuso ?? 'nada'}`]),
  ]
  return { texto, fallas, medida }
}

let bien = 0
const total = { entrada: 0, salida: 0 }
console.log(`${config.MODELO}, ${casos.length} casos\n`)
for (const caso of casos) {
  const inicio = performance.now()
  try {
    const { texto, fallas, medida } = await evaluar(caso)
    total.entrada += medida.tokens.entrada
    total.salida += medida.tokens.salida
    if (fallas.length === 0) bien += 1
    console.log(`${fallas.length ? '✘' : '✔'} ${caso.nombre} (${((performance.now() - inicio) / 1000).toFixed(1)} s)`)
    if (fallas.length) console.log(`   ${fallas.join('; ')}\n   Respondió: ${texto}`)
  } catch (error) {
    const causa = error instanceof ErrorDeModelo ? ` (estado ${error.status ?? 'ninguno'}, motivo ${error.motivo})` : ''
    console.log(`✘ ${caso.nombre} (${((performance.now() - inicio) / 1000).toFixed(1)} s): ${(error as Error).message}${causa}`)
  }
}
console.log(`\n${bien} de ${casos.length} bien. Tokens: ${total.entrada} de entrada y ${total.salida} de salida.`)
process.exit(bien === casos.length ? 0 : 1)
