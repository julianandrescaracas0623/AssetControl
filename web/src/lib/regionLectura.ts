// Región de lectura del escáner (spec 023, req. 6). Función pura, compartida por el bucle
// del lector (qué parte del cuadro se lee) y por el visor de T6 (dónde se dibuja el marco),
// para que lo que se ve sea lo que se lee.

import type { Region } from './lectorImagen'

/** Fracción del alto visible que ocupa la franja central de lectura. */
export const ALTO_FRANJA = 0.4

/**
 * Franja central de ancho completo y `ALTO_FRANJA` del alto de lo que se VE del video, en
 * píxeles del video. El `<video>` del visor usa `object-cover`: el navegador escala el
 * cuadro hasta cubrir la caja y recorta lo que sobra por los lados (o arriba y abajo); la
 * región descarta esa parte que no se ve. Si la caja aún no tiene tamaño, se toma el cuadro
 * completo como caja; sin video, la región es vacía.
 */
export function regionDeLectura(videoAncho: number, videoAlto: number, cajaAncho: number, cajaAlto: number): Region {
  if (!(videoAncho > 0 && videoAlto > 0)) return { x: 0, y: 0, ancho: 0, alto: 0 }
  if (!(cajaAncho > 0 && cajaAlto > 0)) {
    cajaAncho = videoAncho
    cajaAlto = videoAlto
  }
  const escala = Math.max(cajaAncho / videoAncho, cajaAlto / videoAlto)
  const visibleAncho = Math.min(videoAncho, cajaAncho / escala)
  const visibleAlto = Math.min(videoAlto, cajaAlto / escala)
  const alto = visibleAlto * ALTO_FRANJA
  return {
    x: (videoAncho - visibleAncho) / 2,
    y: (videoAlto - visibleAlto) / 2 + (visibleAlto - alto) / 2,
    ancho: visibleAncho,
    alto,
  }
}

/** Cada cuántos intentos se lee el cuadro completo girado 90° en vez de la franja (req. 6). */
export const GIRAR_CADA = 4

/**
 * Qué se lee en el intento `n` (1, 2, 3…): la franja central, salvo cada `GIRAR_CADA`
 * intentos, en que se lee el cuadro completo girado 90° (stickers en vertical).
 */
export function zonaDelIntento(
  n: number,
  videoAncho: number,
  videoAlto: number,
  cajaAncho: number,
  cajaAlto: number,
): { region: Region; girar: boolean } {
  if (n % GIRAR_CADA === 0) return { region: { x: 0, y: 0, ancho: videoAncho, alto: videoAlto }, girar: true }
  return { region: regionDeLectura(videoAncho, videoAlto, cajaAncho, cajaAlto), girar: false }
}
