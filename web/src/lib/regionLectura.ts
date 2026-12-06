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

/**
 * Punto tocado en el visor (`x`, `y` de 0 a 1 sobre la caja) → el mismo punto en el cuadro de
 * video, también de 0 a 1 (como `pointsOfInterest`), con el recorte de `object-cover` (req. 14).
 * Si la caja aún no tiene tamaño, la caja es el cuadro.
 */
export function puntoEnCuadro(
  x: number,
  y: number,
  videoAncho: number,
  videoAlto: number,
  cajaAncho: number,
  cajaAlto: number,
): { x: number; y: number } {
  if (!(videoAncho > 0 && videoAlto > 0)) return { x, y }
  if (!(cajaAncho > 0 && cajaAlto > 0)) {
    cajaAncho = videoAncho
    cajaAlto = videoAlto
  }
  const escala = Math.max(cajaAncho / videoAncho, cajaAlto / videoAlto)
  const visibleAncho = Math.min(videoAncho, cajaAncho / escala)
  const visibleAlto = Math.min(videoAlto, cajaAlto / escala)
  return {
    x: ((videoAncho - visibleAncho) / 2 + x * visibleAncho) / videoAncho,
    y: ((videoAlto - visibleAlto) / 2 + y * visibleAlto) / videoAlto,
  }
}

/**
 * La región de lectura dibujada sobre la caja del visor (spec 023, T6; req. A7): la misma
 * `regionDeLectura` llevada de píxeles del video a fracciones (0–1) de la caja, con la escala
 * y el recorte de `object-cover`. Es el marco que pinta `Escaner`: lo que se ve es lo que se
 * lee. Sin medidas del video todavía, se toma la caja como cuadro; sin ninguna, la franja
 * central.
 */
export function marcoEnCaja(
  videoAncho: number,
  videoAlto: number,
  cajaAncho: number,
  cajaAlto: number,
): { x: number; y: number; ancho: number; alto: number } {
  if (!(cajaAncho > 0 && cajaAlto > 0)) {
    cajaAncho = videoAncho > 0 && videoAlto > 0 ? videoAncho : 1
    cajaAlto = videoAncho > 0 && videoAlto > 0 ? videoAlto : 1
  }
  if (!(videoAncho > 0 && videoAlto > 0)) {
    videoAncho = cajaAncho
    videoAlto = cajaAlto
  }
  const region = regionDeLectura(videoAncho, videoAlto, cajaAncho, cajaAlto)
  const escala = Math.max(cajaAncho / videoAncho, cajaAlto / videoAlto)
  return {
    x: ((cajaAncho - videoAncho * escala) / 2 + region.x * escala) / cajaAncho,
    y: ((cajaAlto - videoAlto * escala) / 2 + region.y * escala) / cajaAlto,
    ancho: (region.ancho * escala) / cajaAncho,
    alto: (region.alto * escala) / cajaAlto,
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
