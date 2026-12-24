import OpenAI from 'openai'

import type { DefinicionHerramienta } from './herramientas.ts'

// El modelo detrás de una interfaz pequeña: el agente no sabe cuál es. Grok habla el mismo
// formato que la Responses API de OpenAI, así que el SDK de OpenAI sirve cambiando la dirección.

export type Llamada = { id: string; nombre: string; argumentos: string }
export type Entrada =
  | { role: 'system' | 'user' | 'assistant'; content: string }
  | { type: 'function_call'; call_id: string; name: string; arguments: string }
  | { type: 'function_call_output'; call_id: string; output: string }
export type Respuesta = { texto: string; llamadas: Llamada[]; tokens: { entrada: number; salida: number } }

export interface Modelo {
  responder(entrada: Entrada[], herramientas: DefinicionHerramienta[]): Promise<Respuesta>
}

export class ErrorDeModelo extends Error {
  status: number | undefined
  /** `tiempo`, `red` o el código corto del proveedor: dice qué pasó sin traer la conversación. */
  motivo: string
  constructor(status?: number, motivo = 'desconocido') {
    super('El modelo no respondió')
    this.status = status
    this.motivo = motivo
  }
}

export class ModeloCompatible implements Modelo {
  readonly #cliente: OpenAI
  readonly #modelo: string

  constructor({ llave, url, modelo }: { llave: string; url: string; modelo: string }) {
    this.#cliente = new OpenAI({ apiKey: llave, baseURL: url, timeout: 30_000, maxRetries: 1 })
    this.#modelo = modelo
  }

  async responder(entrada: Entrada[], herramientas: DefinicionHerramienta[]): Promise<Respuesta> {
    let r: OpenAI.Responses.Response
    try {
      r = await this.#cliente.responses.create({
        model: this.#modelo,
        input: entrada,
        tools: herramientas,
        max_output_tokens: 1500,
        // Que el proveedor no guarde la conversación para continuarla: la manda la web.
        store: false,
      })
    } catch (error) {
      // Sin el mensaje original: puede traer parte de la conversación.
      const api = error instanceof OpenAI.APIError ? error : undefined
      const motivo = error instanceof OpenAI.APIConnectionTimeoutError ? 'tiempo' : error instanceof OpenAI.APIConnectionError ? 'red' : (api?.code ?? api?.type ?? 'desconocido')
      throw new ErrorDeModelo(api?.status, String(motivo).slice(0, 60))
    }
    return {
      texto: r.output_text ?? '',
      llamadas: r.output.filter((i) => i.type === 'function_call').map((i) => ({ id: i.call_id, nombre: i.name, argumentos: i.arguments })),
      tokens: { entrada: r.usage?.input_tokens ?? 0, salida: r.usage?.output_tokens ?? 0 },
    }
  }
}
