// Bucle de lectura de la cámara (spec 023, T4; req. 5, 6, 10 y 16). Toma un cuadro del
// <video> a la vez, copia la región de lectura a un lienzo fuera de pantalla y se la pasa al
// motor. Se carga por import dinámico desde lector.ts (nada del lector en el bundle
// principal). El `ImageData` no sale de aquí: solo el texto que el motor entrega.

import { enfocar } from './camara'
import { crearAyuda, crearRitmoExposicion, type EstadoAyuda } from './lectorAyuda'
import { aGrises, medirLuz, type Luz } from './lectorImagen'
import type { Motor } from './lectorMotor'
import { puntoEnCuadro, zonaDelIntento } from './regionLectura'

/** Intervalo entre cuadros cuando el navegador no tiene `requestVideoFrameCallback`. */
export const INTERVALO_MS = 120

/**
 * Lado mayor (px) con que se copia la región al lienzo. Un cuadro de 1080p entero (o su franja
 * de 1920 px) costaría a ZXing varias veces lo que el de 640 px de antes de esta spec; por
 * encima de este lado se reduce. Valor inicial, a calibrar en la prueba humana (A9).
 */
export const LADO_MAXIMO = 1280

/**
 * Con una lectura exitosa más reciente que esto no se baja la exposición ante reflejo (spec
 * 023, req. 12, T9): un sticker blanco bien iluminado puede pasar el umbral de saturados y
 * leerse bien; bajarla entonces solo estorba. El aviso sale igual. Valor inicial, a calibrar
 * en la prueba humana (A9).
 */
export const VENTANA_LECTURA_RECIENTE_MS = 2000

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

/**
 * `Lector.enfocar` (req. 14): recibe el punto tocado sobre el `<video>` (`x`, `y` de 0 a 1 sobre
 * la caja) y enfoca en el mismo punto del cuadro, con el recorte de `object-cover` (el mismo que
 * usa la región de lectura). Sin esperar ni lanzar: `enfocar` nunca rechaza.
 */
export function enfocador(
  pista: MediaStreamTrack,
  video: Pick<HTMLVideoElement, 'videoWidth' | 'videoHeight' | 'clientWidth' | 'clientHeight'>,
): (x: number, y: number) => void {
  return (x, y) => {
    const punto = puntoEnCuadro(x, y, video.videoWidth, video.videoHeight, video.clientWidth, video.clientHeight)
    void enfocar(pista, punto.x, punto.y)
  }
}

export interface OpcionesBucle {
  video: HTMLVideoElement
  motor: Motor
  alLeer: (texto: string) => void
  /** Reloj (ms) para la ventana de la doble lectura y la ayuda; por defecto `performance.now`. */
  ahora?: () => number
  /** Aviso vigente (spec 023, T5): se llama solo cuando cambia. */
  ayuda?: (estado: EstadoAyuda | null) => void
  /**
   * Bajar un paso la exposición (req. 12): se llama al entrar en reflejo y una vez por segundo
   * mientras siga, salvo con una lectura en los últimos `VENTANA_LECTURA_RECIENTE_MS`. Nunca
   * rechaza (`reductorExposicion`).
   */
  alReflejo?: () => Promise<void>
  /**
   * Deshacer la bajada (req. 12, T9): se llama cuando el aviso de reflejo se va y al detener
   * el bucle. Nunca rechaza y sin bajada no hace nada (`reductorExposicion().restaurar`).
   */
  restaurarExposicion?: () => Promise<void>
}

/**
 * Empieza a leer y devuelve la función que lo detiene. Un intento a la vez: si llega un
 * cuadro mientras el motor trabaja, se descarta (el siguiente intento toma el cuadro más
 * reciente). Con la pestaña oculta no se pide ningún cuadro; al volver, se sigue.
 */
export function iniciarBucle({
  video,
  motor,
  alLeer,
  ahora = () => performance.now(),
  ayuda,
  alReflejo,
  restaurarExposicion,
}: OpcionesBucle): () => void {
  const dibujo = crearLienzo()
  const usaRvfc = typeof video.requestVideoFrameCallback === 'function'
  let activo = true
  let ocupado = false
  let intento = 0
  let reloj = 0
  let pedidoRvfc: number | null = null
  let temporizador: ReturnType<typeof setTimeout> | null = null
  // Luz y ayuda (req. 11–13): solo se mide si alguien la usa.
  const vigilar = Boolean(ayuda || alReflejo)
  const maquina = crearAyuda()
  const ritmoExposicion = crearRitmoExposicion()
  let avisoActual: EstadoAyuda | null = null
  let ultimaLectura: number | null = null

  function avisar(estado: EstadoAyuda | null) {
    if (estado === avisoActual) return
    // El reflejo se fue (con la histéresis de la ayuda, o al volver a la pestaña): se deshace la bajada.
    if (avisoActual === 'reflejo') void restaurarExposicion?.()
    avisoActual = estado
    ayuda?.(estado)
  }

  function actualizarAyuda(luz: Luz | null, hayLectura: boolean, momento: number) {
    const estado = maquina.actualizar({ luz: luz?.media ?? null, saturacion: luz?.saturados ?? null, hayLectura, ahora: momento })
    avisar(estado)
    if (hayLectura) ultimaLectura = momento
    const leyoHacePoco = ultimaLectura !== null && momento - ultimaLectura < VENTANA_LECTURA_RECIENTE_MS
    if (alReflejo && !leyoHacePoco && ritmoExposicion(estado, momento)) void alReflejo()
  }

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
      const momento = ahora()
      // La luz es la de la región de lectura: el cuadro completo girado no se mide (req. 11–12).
      const luz = vigilar && !captura.girar ? medirLuz(aGrises(captura.imagen.data)) : null
      let texto: string | null = null
      try {
        texto = await motor.analizar(captura.imagen, { girar: captura.girar, cuadro, ahora: momento })
      } catch {
        // El motor ya trata «no hay código» (sin excepción) y cuenta las excepciones
        // inesperadas de ZXing como un intento fallido (lectorMotor.ts). Si aun así algo lanza,
        // este cuadro queda sin lectura y el bucle sigue, sin escribir en la consola (req. 16);
        // la persona no queda sin señal: a los 4 s sin lectura aparece la pista.
      }
      if (!activo) return
      if (texto) alLeer(texto)
      if (vigilar) actualizarAyuda(luz, Boolean(texto), momento)
    } catch {
      // No se pudo copiar el cuadro (el video aún no está listo): el siguiente lo intenta de nuevo.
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
    if (document.hidden) {
      cancelarPedido()
      return
    }
    // Al volver, la espera de la pista y las causas cuentan desde ahora: se quita el aviso viejo.
    if (vigilar) {
      maquina.reiniciar(ahora())
      avisar(null)
    }
    programar()
  }
  document.addEventListener('visibilitychange', alCambiarVisibilidad)
  programar()

  return () => {
    if (activo) void restaurarExposicion?.()
    activo = false
    cancelarPedido()
    document.removeEventListener('visibilitychange', alCambiarVisibilidad)
  }
}
