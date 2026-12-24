import { leerConfig } from './config.ts'
import { Topes } from './limites.ts'
import { ModeloCompatible } from './modelo.ts'
import { crearServidor } from './servidor.ts'

const config = leerConfig(process.env)
const modelo = config.XAI_API_KEY ? new ModeloCompatible({ llave: config.XAI_API_KEY, url: config.MODELO_URL, modelo: config.MODELO }) : null
const app = crearServidor({ modelo, api: config.ASSETCONTROL_API, topes: new Topes(config.MAX_DIARIO_PERSONA, config.MAX_DIARIO_TOTAL), registro: { base: undefined } })
if (!modelo) app.log.warn('Asistente apagado: falta XAI_API_KEY.')

for (const senal of ['SIGINT', 'SIGTERM'] as const) process.once(senal, () => void app.close().then(() => process.exit(0)))
await app.listen({ host: '0.0.0.0', port: config.PORT })
