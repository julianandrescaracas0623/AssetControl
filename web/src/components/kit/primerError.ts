import { type RefObject, useEffect } from 'react'

// Spec 022, T1 (req. 1–3, D5): al intentar guardar, la pantalla va al primer campo con
// error en el orden del DOM (que es el orden visual de los formularios de la web):
//   1. busca el primer control con `aria-invalid="true"` (o un destino sin control, como
//      el código fijo del conteo, marcado con `data-invalido="true"` y `tabIndex={-1}`);
//   2. si está dentro de un `Panel plegable montarCerrado` cerrado, lo abre primero;
//   3. lo desplaza al centro (inmediato con `prefers-reduced-motion`) y le pone el foco al
//      terminar de desplazarse; si ya se ve entero, solo le pone el foco.
// La cabecera pegajosa y la barra fija no lo tapan: `scroll-margin` en index.css.
// Se llama solo al intentar guardar (`useIrAlPrimerError` con un contador de intentos),
// nunca al cambiar los errores: así escribir no mueve el foco.

export const SELECTOR_ERROR = '[aria-invalid="true"], [data-invalido="true"]'

/** Evento (sobre el cuerpo oculto) que abre un `Panel plegable montarCerrado`; `alAbrir` corre ya pintado. */
export const EVENTO_ABRIR_PANEL = 'kit:abrir-panel'
export type DetalleAbrirPanel = { alAbrir?: () => void }

function movimientoReducido(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Ya se ve entero, fuera de la cabecera y de la barra fija (sus `scroll-margin`). */
function aLaVista(destino: HTMLElement): boolean {
  const caja = destino.getBoundingClientRect()
  if (caja.height === 0) return false
  const estilo = getComputedStyle(destino)
  const arriba = parseFloat(estilo.scrollMarginTop) || 0
  const abajo = parseFloat(estilo.scrollMarginBottom) || 0
  return caja.top >= arriba && caja.bottom <= window.innerHeight - abajo
}

/** Tope de espera del final del desplazamiento suave (sin `scrollend`, p. ej. Safari viejo). */
export const ESPERA_DESPLAZAMIENTO_MS = 700

// Un intento nuevo, salir de la pantalla o que la persona toque o enfoque otra cosa del
// formulario mientras se desplaza dejan sin efecto el foco pendiente: no se le quita el
// campo que eligió para devolverla al del error. Solo hay un formulario a la vez.
let cancelarPendiente: (() => void) | null = null

function cancelarFocoPendiente() {
  cancelarPendiente?.()
  cancelarPendiente = null
}

function llevar(destino: HTMLElement) {
  cancelarFocoPendiente()
  const enfocar = () => destino.focus({ preventScroll: true })
  if (aLaVista(destino)) return enfocar()
  if (movimientoReducido()) {
    destino.scrollIntoView({ block: 'center', behavior: 'auto' })
    return enfocar()
  }
  destino.scrollIntoView({ block: 'center', behavior: 'smooth' })
  // El foco espera al final del desplazamiento: al enfocarse, un campo con sugerencias
  // (datalist) abre la lista del navegador y Chrome corta el desplazamiento suave a medias.
  const formulario: Node = destino.closest('form') ?? document
  let reloj = 0
  const cancelar = () => {
    document.removeEventListener('scrollend', alTerminar, true)
    formulario.removeEventListener('focusin', cancelarFocoPendiente, true)
    formulario.removeEventListener('pointerdown', cancelarFocoPendiente, true)
    window.clearTimeout(reloj)
  }
  function alTerminar() {
    cancelarFocoPendiente()
    enfocar()
  }
  document.addEventListener('scrollend', alTerminar, true)
  formulario.addEventListener('focusin', cancelarFocoPendiente, true)
  formulario.addEventListener('pointerdown', cancelarFocoPendiente, true)
  reloj = window.setTimeout(alTerminar, ESPERA_DESPLAZAMIENTO_MS)
  cancelarPendiente = cancelar
}

/**
 * Lleva al primer campo con error dentro de `contenedor`. Devuelve ese campo, o `null`
 * si no hay ninguno (entonces no hace nada).
 */
export function irAlPrimerError(contenedor: ParentNode | null | undefined): HTMLElement | null {
  const destino = contenedor?.querySelector<HTMLElement>(SELECTOR_ERROR) ?? null
  if (!destino) return null
  const plegado = destino.closest<HTMLElement>('[data-panel="cuerpo"][hidden]')
  if (plegado) {
    const detalle: DetalleAbrirPanel = { alAbrir: () => llevar(destino) }
    plegado.dispatchEvent(new CustomEvent(EVENTO_ABRIR_PANEL, { detail: detalle }))
  } else {
    llevar(destino)
  }
  return destino
}

/**
 * Va al primer error cada vez que sube `intento` (uno por cada intento de guardar con
 * errores, de la web o del servidor), después de que se pintan los errores.
 */
export function useIrAlPrimerError(contenedor: RefObject<HTMLElement | null>, intento: number) {
  useEffect(() => {
    if (intento > 0) irAlPrimerError(contenedor.current)
    return cancelarFocoPendiente
  }, [contenedor, intento])
}
