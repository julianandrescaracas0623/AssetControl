import { act, waitFor } from '@testing-library/react'
import { expect, vi } from 'vitest'

// Spec 022, T2: ayudante de prueba para «ir al primer error» (pieza del kit de T1) en los
// formularios. jsdom no desplaza ni emite `scrollend`: se espía `scrollIntoView` y, con
// desplazamiento suave, la prueba emite `scrollend` a mano. Así ninguna prueba depende de
// la espera real de 700 ms. El modo se elige con `simularAncho({ movimientoReducido })`.

export type Desplazamiento = { el: Element; opciones: ScrollIntoViewOptions | boolean | undefined }

export function vigilarDesplazamiento() {
  const desplazados: Desplazamiento[] = []
  const espia = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element, opciones) {
    desplazados.push({ el: this, opciones })
  })

  const comoSeDesplazo = (el: Element) => {
    const ultimo = desplazados.findLast((d) => d.el === el)?.opciones
    return typeof ultimo === 'object' ? ultimo.behavior : undefined
  }

  /**
   * El campo se desplaza a la vista y recibe el foco. Con movimiento suave el foco espera
   * a `scrollend` (antes no lo tiene); con movimiento reducido llega enseguida.
   */
  async function enfocado(el: HTMLElement, { reducido = false }: { reducido?: boolean } = {}) {
    await waitFor(() => expect(comoSeDesplazo(el)).toBe(reducido ? 'auto' : 'smooth'))
    if (!reducido) {
      expect(document.activeElement).not.toBe(el)
      act(() => {
        document.dispatchEvent(new Event('scrollend'))
      })
    }
    expect(document.activeElement).toBe(el)
  }

  return { desplazados, comoSeDesplazo, enfocado, restaurar: () => espia.mockRestore() }
}

/** Lleva el foco a otro control antes de guardar, para que el salto se note. */
export const enfocarOtro = (el: HTMLElement) =>
  act(() => {
    el.focus()
  })

/**
 * Formulario que delega en el navegador (`required` sin `noValidate`, «ya cumple»): el
 * navegador lleva al primer control no válido del formulario en su orden. jsdom no mueve
 * el foco, así que se comprueba lo que el navegador usa: el formulario valida y el primer
 * control no válido es el esperado.
 */
export function primerNoValido(form: HTMLFormElement): Element | undefined {
  expect(form.noValidate).toBe(false)
  return Array.from(form.elements).find((el) => (el as HTMLInputElement).willValidate && !(el as HTMLInputElement).checkValidity())
}

/** Con desplazamiento suave, termina el desplazamiento (jsdom no emite `scrollend`). */
export const terminarDesplazamiento = () =>
  act(() => {
    document.dispatchEvent(new Event('scrollend'))
  })
