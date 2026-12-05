// Bucle de lectura de la cámara (spec 023, T4; req. 5, 6, 10 y 16). Toma un cuadro del
// <video> a la vez, copia la región de lectura a un lienzo fuera de pantalla y se la pasa al
// motor. Se carga por import dinámico desde lector.ts (nada del lector en el bundle
// principal). El `ImageData` no sale de aquí: solo el texto que el motor entrega.

import type { Motor } from './lectorMotor'
import { zonaDelIntento } from './regionLectura'

/** Intervalo entre cuadros cuando el navegador no tiene `requestVideoFrameCallback`. */
export const INTERVALO_MS = 120

/**
 * Lado mayor (px) con que se copia la región al lienzo. Un cuadro de 1080p entero (o su franja
 * de 1920 px) costaría a ZXing varias veces lo que el de 640 px de antes de esta spec; por
 * encima de este lado se reduce. Valor inicial, a calibrar en la prueba humana (A9).
 */
export const LADO_MAXIMO = 1280

type Contexto = Pick<CanvasRenderingContext2D, 'drawImage' | 'getImageData'>

interface Lienzo {
  width: number
  height: number
}

function crearLienzo(): { lienzo: Lienzo; contexto: Contexto } | null {
  try {
    const lienzo = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')
    const contexto = lienzo.getContext('2d', { willReadFrequently: true }) as Contexto | null
    return contexto ? { lienzo, contexto } : null
  } catch {
    return null
  }
}

export interface OpcionesBucle {
  video: HTMLVideoElement
  motor: Motor
  alLeer: (texto: string) => void
  /** Reloj (ms) para la ventana de la doble lectura; por defecto `performance.now`. */
  ahora?: () => number
}

/**
 * Empieza a leer y devuelve la función que lo detiene. Un intento a la vez: si llega un
 * cuadro mientras el motor trabaja, se descarta (el siguiente intento toma el cuadro más
 * reciente). Con la pestaña oculta no se pide ningún cuadro; al volver, se sigue.
 */
export function iniciarBucle({ video, motor, alLeer, ahora = () => performance.now() }: OpcionesBucle): () => void {
  const dibujo = crearLienzo()
  const usaRvfc = typeof video.requestVideoFrameCallback === 'function'
  let activo = true
  let ocupado = false
  let intento = 0
  let reloj = 0
  let pedidoRvfc: number | null = null
  let temporizador: ReturnType<typeof setTimeout> | null = null

  function capturar(): { imagen: ImageData; girar: boolean } | null {
    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!dibujo || !vw || !vh) return null
    const { region, girar } = zonaDelIntento(++intento, vw, vh, video.clientWidth, video.clientHeight)
    if (region.ancho <= 0 || region.alto <= 0) return null
    const escala = Math.min(1, LADO_MAXIMO / Math.max(region.ancho, region.alto))
    const ancho = Math.max(1, Math.round(region.ancho * escala))
    const alto = Math.max(1, Math.round(region.alto * escala))
    if (dibujo.lienzo.width !== ancho) dibujo.lienzo.width = ancho
    if (dibujo.lienzo.height !== alto) dibujo.lienzo.height = alto
    dibujo.contexto.drawImage(video, region.x, region.y, region.ancho, region.alto, 0, 0, ancho, alto)
    return { imagen: dibujo.contexto.getImageData(0, 0, ancho, alto), girar }
  }

  async function analizar(cuadro: number) {
    ocupado = true
    try {
      const captura = capturar()
      if (!captura) return
      const texto = await motor.analizar(captura.imagen, { girar: captura.girar, cuadro, ahora: ahora() })
      if (texto && activo) alLeer(texto)
    } catch {
      // Un cuadro que no se pudo leer no detiene el bucle; el siguiente lo intenta de nuevo.
    } finally {
      ocupado = false
    }
  }

  function alCuadro(cuadro: number) {
    if (!activo) return
    if (!ocupado && !document.hidden) void analizar(cuadro)
    programar()
  }

  function programar() {
    if (!activo || document.hidden || pedidoRvfc !== null || temporizador !== null) return
    if (usaRvfc) {
      pedidoRvfc = video.requestVideoFrameCallback((_t, datos) => {
        pedidoRvfc = null
        alCuadro(datos?.presentedFrames ?? ++reloj)
      })
    } else {
      // Cada 120 ms hay al menos un cuadro nuevo (30 fps = 33 ms): cada vuelta es otro cuadro.
      temporizador = setTimeout(() => {
        temporizador = null
        alCuadro(++reloj)
      }, INTERVALO_MS)
    }
  }

  function cancelarPedido() {
    if (pedidoRvfc !== null) video.cancelVideoFrameCallback(pedidoRvfc)
    if (temporizador !== null) clearTimeout(temporizador)
    pedidoRvfc = null
    temporizador = null
  }

  const alCambiarVisibilidad = () => {
    if (document.hidden) cancelarPedido()
    else programar()
  }
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
  programar()

  return () => {
    activo = false
    cancelarPedido()
    document.removeEventListener('visibilitychange', alCambiarVisibilidad)
  }
}
