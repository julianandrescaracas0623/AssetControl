import { z } from 'zod'

// Configuración desde el entorno. Un valor mal puesto detiene el arranque con el nombre de la
// variable, nunca con su valor (la llave es un secreto).

const vacioEsNada = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v)
const texto = (defecto: string) => z.preprocess(vacioEsNada, z.string().trim().default(defecto))
const entero = (defecto: number, max: number) => z.preprocess(vacioEsNada, z.coerce.number().int().min(1).max(max).default(defecto))
const opcional = z.preprocess(vacioEsNada, z.string().trim().optional())
const url = (defecto: string) => z.preprocess(vacioEsNada, z.url({ protocol: /^https?$/ }).default(defecto))

const Entorno = z.object({
  XAI_API_KEY: z.preprocess(vacioEsNada, z.string().trim().optional()),
  MODELO: texto('grok-4.3'),
  MODELO_URL: url('https://api.grok.com/v1'),
  ASSETCONTROL_API: url('http://127.0.0.1:5000'),
  PORT: entero(5100, 65535),
  MAX_DIARIO_PERSONA: entero(60, 10_000),
  MAX_DIARIO_TOTAL: entero(500, 1_000_000),
  // Spec 035: Tavo por WhatsApp. Las cinco o ninguna.
  WHATSAPP_TOKEN: opcional,
  WHATSAPP_APP_SECRET: opcional,
  WHATSAPP_VERIFY_TOKEN: opcional,
  WHATSAPP_PHONE_NUMBER_ID: opcional,
  AGENTE_SECRETO: z.preprocess(vacioEsNada, z.string().trim().min(32).optional()),
  WHATSAPP_GRAPH_URL: url('https://graph.facebook.com/v27.0'),
})
const DE_WHATSAPP = ['WHATSAPP_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'AGENTE_SECRETO'] as const

export type Config = z.infer<typeof Entorno>
export type ConfigWhatsapp = { token: string; secretoApp: string; tokenVerificacion: string; numeroId: string; secretoAgente: string; graph: string }

/** El canal de WhatsApp si están sus cinco variables; `null` si no hay ninguna. */
export function whatsappDe(config: Config): ConfigWhatsapp | null {
  const puestas = DE_WHATSAPP.filter((n) => config[n])
  if (puestas.length === 0) return null
  if (puestas.length < DE_WHATSAPP.length) throw new Error(`Configuración no válida: faltan ${DE_WHATSAPP.filter((n) => !config[n]).join(', ')}`)
  return { token: config.WHATSAPP_TOKEN!, secretoApp: config.WHATSAPP_APP_SECRET!, tokenVerificacion: config.WHATSAPP_VERIFY_TOKEN!, numeroId: config.WHATSAPP_PHONE_NUMBER_ID!, secretoAgente: config.AGENTE_SECRETO!, graph: config.WHATSAPP_GRAPH_URL.replace(/\/+$/, '') }
}

export function leerConfig(entorno: Record<string, string | undefined>): Config {
  const leido = Entorno.safeParse(entorno)
  if (!leido.success) throw new Error(`Configuración no válida: ${[...new Set(leido.error.issues.map((i) => i.path.join('.')))].join(', ')}`)
  return leido.data
}
