import { useSyncExternalStore } from 'react'

// Spec 022, T8 (D7, req. 21): ¿está abierto el teclado del teléfono? Se da por abierto solo
// si las dos cosas se cumplen:
//   1. el foco está en un campo de texto (input que no es botón, casilla, archivo…, o textarea);
//   2. el viewport visible (`visualViewport`) es al menos UMBRAL_TECLADO px más bajo que la
//      ventana: el teclado en pantalla lo encoge (Chrome de Android e iOS Safari, por defecto).
// Así, un teclado físico o un navegador de escritorio estrecho no cuentan como «abierto», y si
// la persona baja el teclado con el gesto de atrás sin quitar el foco, deja de contar. Sin
// `visualViewport` (navegador viejo, jsdom) nunca se da por abierto: no se esconde nada que
// después no se pueda ver. El zoom con dos dedos no cuenta: se compara `height * scale`.

export const UMBRAL_TECLADO = 150

const NO_TEXTO = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color', 'image', 'hidden'])

export function esCampoDeTexto(elemento: Element | null): boolean {
  if (elemento instanceof HTMLTextAreaElement) return !elemento.readOnly && !elemento.disabled
  if (!(elemento instanceof HTMLInputElement)) return false
  return !NO_TEXTO.has(elemento.type) && !elemento.readOnly && !elemento.disabled
}

function leer(): boolean {
  const vv = window.visualViewport
  if (!vv || !esCampoDeTexto(document.activeElement)) return false
  return window.innerHeight - vv.height * vv.scale > UMBRAL_TECLADO
}

function suscribir(avisar: () => void) {
  const vv = window.visualViewport
  document.addEventListener('focusin', avisar)
  document.addEventListener('focusout', avisar)
  vv?.addEventListener('resize', avisar)
  return () => {
    document.removeEventListener('focusin', avisar)
    document.removeEventListener('focusout', avisar)
    vv?.removeEventListener('resize', avisar)
  }
}

export function useTecladoAbierto(): boolean {
  return useSyncExternalStore(suscribir, leer, () => false)
}
