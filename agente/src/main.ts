import { leerConfig, whatsappDe } from './config.ts'
import { Topes } from './limites.ts'
import { ModeloCompatible } from './modelo.ts'
import { crearServidor } from './servidor.ts'
import { CanalWhatsapp } from './whatsapp/canal.ts'
import { Canal } from './whatsapp/flask.ts'
import { Meta } from './whatsapp/meta.ts'

const config = leerConfig(process.env)
const modelo = config.XAI_API_KEY ? new ModeloCompatible({ llave: config.XAI_API_KEY, url: config.MODELO_URL, modelo: config.MODELO }) : null
const topes = new Topes(config.MAX_DIARIO_PERSONA, config.MAX_DIARIO_TOTAL)
const wa = whatsappDe(config)
// El canal escribe en el mismo registro que el servidor; se conecta al crearlo.
const registro = { info: (o: object, m: string) => app.log.info(o, m), warn: (o: object, m: string) => app.log.warn(o, m) }
const canal = wa && new CanalWhatsapp({ modelo, api: config.ASSETCONTROL_API, topes, flask: new Canal(config.ASSETCONTROL_API, wa.secretoAgente), meta: new Meta(wa), registro })
const app = crearServidor({ modelo, api: config.ASSETCONTROL_API, topes, registro: { base: undefined }, whatsapp: wa && canal && { canal, numeroId: wa.numeroId, secretoApp: wa.secretoApp, tokenVerificacion: wa.tokenVerificacion } })
if (!modelo) app.log.warn('Asistente apagado: falta XAI_API_KEY.')
if (!wa) app.log.info('WhatsApp apagado: faltan sus variables.')

for (const senal of ['SIGINT', 'SIGTERM'] as const) process.once(senal, () => void app.close().then(() => canal?.esperar()).then(() => process.exit(0)))
await app.listen({ host: '0.0.0.0', port: config.PORT })
