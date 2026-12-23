// Topes diarios en memoria: cuidan el gasto. Al reiniciar el servicio vuelven a cero; el tope
// definitivo es el límite de gasto que se pone en la consola del proveedor.

const diaDe = (ahora: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora)

export class Topes {
  readonly #porPersona: number
  readonly #total: number
  readonly #ahora: () => Date
  #dia = ''
  #usados = new Map<string, number>()
  #suma = 0
  readonly #enCurso = new Set<string>()

  constructor(porPersona: number, total: number, ahora: () => Date = () => new Date()) {
    this.#porPersona = porPersona
    this.#total = total
    this.#ahora = ahora
  }

  /** Una respuesta a la vez por persona: `false` si ya hay otra en curso. */
  entrar(persona: string): boolean {
    if (this.#enCurso.has(persona)) return false
    this.#enCurso.add(persona)
    return true
  }
  salir(persona: string): void {
    this.#enCurso.delete(persona)
  }

  /** Suma un mensaje de la persona; `false` si ella o el servicio ya llegaron al tope. */
  gastar(persona: string): boolean {
    const dia = diaDe(this.#ahora())
    if (dia !== this.#dia) {
      this.#dia = dia
      this.#usados.clear()
      this.#suma = 0
    }
    const usados = this.#usados.get(persona) ?? 0
    if (usados >= this.#porPersona || this.#suma >= this.#total) return false
    this.#usados.set(persona, usados + 1)
    this.#suma += 1
    return true
  }
}
