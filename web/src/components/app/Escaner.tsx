import { Flashlight, FlashlightOff, Info, LoaderCircle, TriangleAlert, VideoOff } from 'lucide-react'
import { type MouseEvent, useEffect, useRef, useState } from 'react'

import { Boton } from '@/components/kit'
import { type CrearLector, clasificarFallo, crearLectorZxing, type EstadoAyuda, type FalloCamara, type Lector } from '@/lib/lector'
import { marcoEnCaja } from '@/lib/regionLectura'

// Visor del escáner (docs/08 §7.1; spec 004, T8; R9). Lee solo, sin tocar nada; una
// lectura repetida del mismo código en menos de 1 s se ignora. Si la cámara falla, lo
// explica y deja la entrada manual a la mano (la pone quien usa el componente).
// Spec 016, T5: botones del kit (48 px en conteo) y visor con el radio de tarjeta.
// Spec 023, T6 (req. 11–15, A7): el marco es la región que el lector lee de verdad
// (`regionDeLectura`, con el recorte de object-cover) y lo de fuera queda atenuado; los
// avisos del lector («Poca luz», «Reflejo», pistas) se anuncian con role="status" debajo
// del marco; con poca luz el botón de linterna se destaca (nunca se enciende sola); tocar
// el visor pide enfocar en ese punto.

const ANTIRREBOTE_MS = 1000
const PUNTO_ENFOQUE_MS = 800

// Los mismos textos que `TEXTO_AYUDA` de lib/lectorAyuda.ts (la prueba lo comprueba). Se
// repiten aquí para no traer ese módulo del lector al bundle principal (spec 023, req. 17).
const AVISOS: Record<EstadoAyuda, string> = {
  poca_luz: 'Poca luz',
  reflejo: 'Reflejo: inclina el sticker',
  pista_acercar: 'Acerca el sticker',
  pista_alejar: 'Aleja un poco el sticker',
  pista_inclinar: 'Inclínalo para evitar el reflejo',
  pista_quieto: 'Mantén el teléfono quieto',
}

const porcentaje = (fraccion: number) => `${fraccion * 100}%`
const entre0y1 = (n: number) => Math.min(1, Math.max(0, n))

const MENSAJES: Record<FalloCamara, { titulo: string; texto: string }> = {
  denegada: {
    titulo: 'Sin acceso a la cámara',
    texto: 'Actívala en los permisos del navegador para esta página, o escribe el código del sticker.',
  },
  sin_camara: { titulo: 'No encontramos una cámara', texto: 'Escribe el código del sticker.' },
  inseguro: {
    titulo: 'La cámara necesita una conexión segura',
    texto: 'Abre la web con https:// para escanear, o escribe el código del sticker.',
  },
  error: { titulo: 'La cámara no respondió', texto: 'Vuelve a intentarlo o escribe el código del sticker.' },
}

export function Escaner({
  onLectura,
  crearLector = crearLectorZxing,
  className = 'min-h-[380px]',
}: {
  onLectura: (texto: string) => void
  crearLector?: CrearLector
  className?: string
}) {
  const video = useRef<HTMLVideoElement>(null)
  const ultima = useRef<{ texto: string; en: number } | null>(null)
  const alLeer = useRef(onLectura)
  const [estado, setEstado] = useState<'iniciando' | 'leyendo' | FalloCamara>('iniciando')
  const [lector, setLector] = useState<Lector | null>(null)
  const [linterna, setLinterna] = useState(false)
  const [intento, setIntento] = useState(0)
  const [ayuda, setAyuda] = useState<EstadoAyuda | null>(null)
  const [marco, setMarco] = useState(() => marcoEnCaja(0, 0, 0, 0))
  const [punto, setPunto] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    alLeer.current = onLectura
  }, [onLectura])

  useEffect(() => {
    let cancelado = false
    let activo: Lector | null = null
    const corte = new AbortController()
    crearLector(video.current!, (texto) => {
      const ahora = Date.now()
      if (ultima.current && ultima.current.texto === texto && ahora - ultima.current.en < ANTIRREBOTE_MS) return
      ultima.current = { texto, en: ahora }
      // Sin un toque previo el navegador bloquea la vibración y lo anota como error en la
      // consola (spec 023, T9): solo se vibra con activación del usuario, o si no se puede saber.
      if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(40)
      alLeer.current(texto)
    }, corte.signal, {
      ayuda: (aviso) => {
        if (!cancelado) setAyuda(aviso)
      },
    })
      .then((creado) => {
        if (cancelado) {
          creado.detener()
          return
        }
        activo = creado
        setLector(creado)
        setEstado('leyendo')
      })
      .catch((error: unknown) => {
        if (cancelado) return
        setEstado(error instanceof Error && error.name === 'Inseguro' ? 'inseguro' : clasificarFallo(error))
      })
    return () => {
      cancelado = true
      corte.abort()
      activo?.detener()
    }
  }, [crearLector, intento])

  // El marco sigue al video y a la caja: cambia al llegar las medidas del video, al girar
  // el teléfono o al cambiar el tamaño del visor. Mismas medidas que usa el bucle del lector.
  useEffect(() => {
    const v = video.current!
    const medir = () => {
      const nuevo = marcoEnCaja(v.videoWidth, v.videoHeight, v.clientWidth, v.clientHeight)
      setMarco((previo) =>
        previo.x === nuevo.x && previo.y === nuevo.y && previo.ancho === nuevo.ancho && previo.alto === nuevo.alto ? previo : nuevo,
      )
    }
    v.addEventListener('loadedmetadata', medir)
    v.addEventListener('resize', medir)
    const observador = new ResizeObserver(medir)
    observador.observe(v)
    return () => {
      v.removeEventListener('loadedmetadata', medir)
      v.removeEventListener('resize', medir)
      observador.disconnect()
    }
  }, [])

  useEffect(() => {
    if (!punto) return
    const reloj = setTimeout(() => setPunto(null), PUNTO_ENFOQUE_MS)
    return () => clearTimeout(reloj)
  }, [punto])

  // Tocar el visor pide enfocar ahí (req. 14): opcional, sin error si la cámara no sabe.
  function alTocar(evento: MouseEvent) {
    if (estado !== 'leyendo' || !lector?.enfocar) return
    const caja = video.current!.getBoundingClientRect()
    if (!(caja.width > 0 && caja.height > 0)) return
    const x = entre0y1((evento.clientX - caja.left) / caja.width)
    const y = entre0y1((evento.clientY - caja.top) / caja.height)
    lector.enfocar(x, y)
    setPunto({ x, y })
  }

  async function cambiarLinterna() {
    if (!lector?.linterna) return
    try {
      await lector.linterna(!linterna)
      setLinterna(!linterna)
    } catch {
      setLinterna(false)
    }
  }

  const fallo = estado !== 'iniciando' && estado !== 'leyendo' ? MENSAJES[estado] : null
  const aviso = estado === 'leyendo' ? ayuda : null
  const hayLinterna = Boolean(lector?.linterna)
  // Destacada solo mientras falta luz y está apagada: encenderla es siempre un toque de la persona.
  const linternaDestacada = aviso === 'poca_luz' && hayLinterna && !linterna
  const detalleAviso =
    aviso !== 'poca_luz' || linterna ? null : hayLinterna ? 'Enciende la linterna' : 'Acércate a una luz'

  return (
    <div className="flex flex-col gap-3">
      <div
        data-testid="visor"
        className={`relative flex flex-1 items-center justify-center overflow-hidden rounded-xl bg-ink text-ink-foreground ${className}`}
        onClick={alTocar}
      >
        <video ref={video} className="absolute inset-0 size-full object-cover" muted playsInline aria-hidden="true" />
        {fallo ? (
          <div role="alert" className="relative flex max-w-xs flex-col items-center gap-3 px-6 text-center">
            <VideoOff className="size-8" aria-hidden="true" />
            <p className="font-semibold">{fallo.titulo}</p>
            <p className="text-sm text-ink-foreground/80">{fallo.texto}</p>
            {estado !== 'inseguro' && (
              <Boton
                variante="secundario"
                onClick={() => {
                  setAyuda(null)
                  setLinterna(false)
                  setEstado('iniciando')
                  setIntento((n) => n + 1)
                }}
              >
                Reintentar la cámara
              </Boton>
            )}
          </div>
        ) : (
          <>
            {/* Fuera del marco no se lee: se atenúa. El texto va sobre esa franja oscura. */}
            <div data-testid="fuera-arriba" className="absolute inset-x-0 top-0 bg-ink/70" style={{ height: porcentaje(marco.y) }}>
              <span className="absolute top-3 left-3 inline-flex h-7 items-center gap-1.5 rounded-full border border-ink-foreground/30 bg-ink/60 px-2.5 text-xs">
                {estado === 'iniciando' ? (
                  <LoaderCircle className="size-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                ) : (
                  <span className="size-2 rounded-full bg-success-border" aria-hidden="true" />
                )}
                {estado === 'iniciando' ? 'Abriendo la cámara…' : 'Cámara activa'}
              </span>
            </div>
            <div
              data-testid="marco-lectura"
              className="absolute"
              style={{ left: porcentaje(marco.x), top: porcentaje(marco.y), width: porcentaje(marco.ancho), height: porcentaje(marco.alto) }}
              aria-hidden="true"
            >
              <span className="absolute top-2 left-2 size-7 rounded-tl-lg border-t-4 border-l-4 border-ink-foreground" />
              <span className="absolute top-2 right-2 size-7 rounded-tr-lg border-t-4 border-r-4 border-ink-foreground" />
              <span className="absolute bottom-2 left-2 size-7 rounded-bl-lg border-b-4 border-l-4 border-ink-foreground" />
              <span className="absolute right-2 bottom-2 size-7 rounded-br-lg border-r-4 border-b-4 border-ink-foreground" />
              <span className="absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-brand-border" />
            </div>
            <div
              data-testid="fuera-abajo"
              className="absolute inset-x-0 bottom-0 flex flex-col items-center justify-center gap-1 bg-ink/70 px-4 text-center"
              style={{ top: porcentaje(marco.y + marco.alto) }}
            >
              <div role="status" data-testid="aviso-lector" className="flex max-w-full flex-col items-center gap-1 empty:hidden">
                {aviso && (
                  <>
                    <span
                      key={aviso}
                      className={`inline-flex min-h-8 max-w-full items-center gap-2 rounded-full border bg-ink/85 px-3 py-1 text-sm font-semibold animate-in fade-in duration-200 motion-reduce:animate-none ${
                        aviso === 'poca_luz' || aviso === 'reflejo' ? 'border-warning-border' : 'border-ink-foreground/30'
                      }`}
                    >
                      {aviso === 'poca_luz' || aviso === 'reflejo' ? (
                        <TriangleAlert className="size-4 shrink-0 text-warning-border" aria-hidden="true" />
                      ) : (
                        <Info className="size-4 shrink-0 text-ink-foreground/80" aria-hidden="true" />
                      )}
                      {AVISOS[aviso]}
                    </span>
                    {detalleAviso && <span className="text-sm text-ink-foreground/80">{detalleAviso}</span>}
                  </>
                )}
              </div>
              {!aviso && (
                <>
                  <span className="font-semibold">Apunta al sticker</span>
                  <span className="text-sm text-ink-foreground/80">Se lee solo, sin tocar nada</span>
                </>
              )}
            </div>
            {punto && (
              <span
                data-testid="punto-enfoque"
                className="pointer-events-none absolute size-14 -translate-1/2 rounded-full border-2 border-ink-foreground animate-in zoom-in-125 fade-in duration-200 motion-reduce:animate-none"
                style={{ left: porcentaje(punto.x), top: porcentaje(punto.y) }}
                aria-hidden="true"
              />
            )}
          </>
        )}
        <p className="sr-only" role="status">
          {estado === 'leyendo' ? 'Cámara activa: apunta al código de barras del sticker.' : estado === 'iniciando' ? 'Abriendo la cámara.' : ''}
        </p>
      </div>
      {lector?.linterna && (
        <Boton
          variante={linternaDestacada ? 'principal' : 'secundario'}
          className={linternaDestacada ? 'self-stretch' : 'self-end'}
          data-destacada={linternaDestacada || undefined}
          aria-pressed={linterna}
          icono={linterna ? <FlashlightOff /> : <Flashlight />}
          onClick={() => void cambiarLinterna()}
        >
          {linterna ? 'Apagar linterna' : linternaDestacada ? 'Encender linterna' : 'Linterna'}
        </Boton>
      )}
    </div>
  )
}
