import { z } from 'zod'

// Configuración desde el entorno. Un valor mal puesto detiene el arranque con el nombre de la
// variable, nunca con su valor (la llave es un secreto).

const vacioEsNada = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v)
const texto = (defecto: string) => z.preprocess(vacioEsNada, z.string().trim().default(defecto))
const entero = (defecto: number, max: number) => z.preprocess(vacioEsNada, z.coerce.number().int().min(1).max(max).default(defecto))
const url = (defecto: string) => z.preprocess(vacioEsNada, z.url({ protocol: /^https?$/ }).default(defecto))

const Entorno = z.object({
  XAI_API_KEY: z.preprocess(vacioEsNada, z.string().trim().optional()),
  MODELO: texto('grok-4.3'),
  MODELO_URL: url('https://api.grok.com/v1'),
  ASSETCONTROL_API: url('http://127.0.0.1:5000'),
  PORT: entero(5100, 65535),
  MAX_DIARIO_PERSONA: entero(60, 10_000),
  MAX_DIARIO_TOTAL: entero(500, 1_000_000),
})

export type Config = z.infer<typeof Entorno>

export function leerConfig(entorno: Record<string, string | undefined>): Config {
  const leido = Entorno.safeParse(entorno)
  if (!leido.success) throw new Error(`Configuración no válida: ${[...new Set(leido.error.issues.map((i) => i.path.join('.')))].join(', ')}`)
  return leido.data
}
