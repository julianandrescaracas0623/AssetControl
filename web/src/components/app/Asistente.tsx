import { ArrowLeft, BookMarked, Check, FileSpreadsheet, FileText, Minus, SendHorizontal, Trash2 } from 'lucide-react'
import { type CSSProperties, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'

import { type GestoTavo, Tavo } from '@/components/app/Tavo'
import { Aviso, Boton } from '@/components/kit'
import { Textarea } from '@/components/ui/textarea'
import { useIsMobile } from '@/hooks/use-mobile'
import type { Rol } from '@/lib/api/cliente'
import { mensajeDeError } from '@/lib/api/cliente'
import { MAX_TEXTO, type PropuestaCambio, type PropuestaDescarga, type PropuestaNota, type PropuestaReporte, type RespuestaAsistente, useAplicarCambio, useAsistenteDisponible, useDescargar, useGuardarNota, useNotas, usePreguntar, useQuitarNota } from '@/lib/asistente'
import { entregarConAviso } from '@/lib/descarga'
import { useCrearReporte } from '@/lib/reportes'
import { rutaActivo } from '@/lib/rutas'
import { useRol } from '@/lib/sesion'
import { cn } from '@/lib/utils'

// Chat con el asistente (spec 033). La conversación vive mientras la aplicación esté abierta:
// se puede cerrar la ventana, mirar una ficha y volver. No se guarda en ningún lado.

type Linea = { id: string; rol: 'persona'; texto: string } | ({ id: string; rol: 'asistente' } & RespuestaAsistente)

const EJEMPLOS: Record<Rol, string[]> = {
  admin: ['¿Qué mantenimientos están vencidos?', 'Genera un Excel de los activos', '¿Cuánto vale el inventario?'],
  contador: ['¿Dónde está el autoclave?', 'Quiero reportar un daño', '¿Cuántos activos hay?'],
}

/** Lo que armó Tavo. Nada se envía hasta pulsar el botón. */
function TarjetaPropuesta({ children, accion, enviando, listo, hecho, onConfirmar, peligro = false }: { children: ReactNode; accion: string; enviando: boolean; listo: string; hecho: boolean; onConfirmar: () => void; peligro?: boolean }) {
  const [descartado, setDescartado] = useState(false)
  if (descartado) return <p className="text-etiqueta font-normal text-muted-foreground">Descartado.</p>
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3">
      {children}
      {hecho ? (
        <p role="status" className="flex items-center gap-1.5 text-cuerpo font-medium text-success">
          <Check className="size-4" aria-hidden="true" /> {listo}
        </p>
      ) : (
        <div className="flex flex-wrap gap-separacion">
          <Boton variante={peligro ? 'peligro' : 'principal'} cargando={enviando} textoCargando="Enviando…" onClick={onConfirmar}>
            {accion}
          </Boton>
          <Boton variante="fantasma" disabled={enviando} onClick={() => setDescartado(true)}>
            Descartar
          </Boton>
        </div>
      )}
    </div>
  )
}

function TarjetaReporte({ propuesta }: { propuesta: PropuestaReporte }) {
  const crear = useCrearReporte()
  const [id] = useState(() => crypto.randomUUID())
  return (
    <TarjetaPropuesta
      accion="Enviar reporte"
      listo="Reporte enviado"
      enviando={crear.isPending}
      hecho={crear.isSuccess}
      onConfirmar={() => crear.mutate({ id, activo_id: propuesta.activo_id, descripcion: propuesta.descripcion }, { onError: (e) => toast.error(mensajeDeError(e)) })}
    >
      <div>
        <p className="text-cuerpo font-medium break-words">{propuesta.nombre}</p>
        <p className="font-mono text-etiqueta font-normal text-muted-foreground">{propuesta.codigo}</p>
      </div>
      <p className="text-cuerpo break-words whitespace-pre-line">{propuesta.descripcion}</p>
    </TarjetaPropuesta>
  )
}

function TarjetaNota({ propuesta: { texto, alcance } }: { propuesta: PropuestaNota }) {
  const guardar = useGuardarNota()
  return (
    <TarjetaPropuesta
      accion="Recordar"
      listo="Tavo lo recordará"
      enviando={guardar.isPending}
      hecho={guardar.isSuccess}
      onConfirmar={() => guardar.mutate({ texto, alcance }, { onError: (e) => toast.error(mensajeDeError(e)) })}
    >
      <p className="text-cuerpo break-words">{texto}</p>
      <p className="text-etiqueta font-normal text-muted-foreground">{alcance === 'empresa' ? 'La usará con todo el equipo.' : 'La usará solo contigo.'}</p>
    </TarjetaPropuesta>
  )
}

function TarjetaDescarga({ propuesta }: { propuesta: PropuestaDescarga }) {
  const descargar = useDescargar()
  return (
    <TarjetaPropuesta
      accion="Descargar"
      listo="Descargado"
      enviando={descargar.isPending}
      hecho={descargar.isSuccess}
      onConfirmar={() => descargar.mutate(propuesta, { onSuccess: (archivo) => void entregarConAviso(archivo), onError: (e) => toast.error(mensajeDeError(e)) })}
    >
      <p className="flex items-center gap-2 text-cuerpo font-medium break-words">
        {propuesta.formato === 'pdf' ? <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <FileSpreadsheet className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
        {propuesta.titulo}
      </p>
    </TarjetaPropuesta>
  )
}

function TarjetaCambio({ propuesta }: { propuesta: PropuestaCambio }) {
  const aplicar = useAplicarCambio()
  const [idVisita] = useState(() => crypto.randomUUID())
  return (
    <TarjetaPropuesta
      accion="Confirmar"
      listo="Hecho"
      peligro={propuesta.peligro}
      enviando={aplicar.isPending}
      hecho={aplicar.isSuccess}
      onConfirmar={() => aplicar.mutate({ peticion: propuesta.peticion, idVisita }, { onError: (e) => toast.error(mensajeDeError(e)) })}
    >
      <p className="text-cuerpo font-medium break-words">{propuesta.titulo}</p>
      <ul className="flex flex-col gap-0.5 text-etiqueta font-normal break-words text-muted-foreground">
        {propuesta.detalle.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>
    </TarjetaPropuesta>
  )
}

const ALCANCES = [
  { alcance: 'empresa', titulo: 'De la empresa' },
  { alcance: 'personal', titulo: 'Solo contigo' },
] as const

/** Lo que Tavo recuerda. Se agrega conversando; aquí se revisa y se quita. */
function Memoria({ rol, onVolver }: { rol: Rol; onVolver: () => void }) {
  const notas = useNotas()
  const quitar = useQuitarNota()
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
      <Boton variante="fantasma" className="self-start px-2" icono={<ArrowLeft />} onClick={onVolver}>
        Volver al chat
      </Boton>
      <p className="text-cuerpo text-muted-foreground">Para que Tavo recuerde algo, díselo en el chat. Por ejemplo: «recuerda que al compresor le decimos el pitufo».</p>
      {notas.isPending && <p role="status" className="text-cuerpo text-muted-foreground">Cargando…</p>}
      {notas.isError && <Aviso tono="error" titulo={mensajeDeError(notas.error)} accion={<Boton variante="secundario" onClick={() => void notas.refetch()}>Reintentar</Boton>} />}
      {notas.data &&
        ALCANCES.map(({ alcance, titulo }) => {
          const lista = notas.data.filter((n) => n.alcance === alcance)
          return (
            <section key={alcance} aria-label={titulo} className="flex flex-col gap-1">
              <h3 className="text-cuerpo font-medium">{titulo}</h3>
              {lista.length === 0 && <p className="text-cuerpo text-muted-foreground">Nada todavía.</p>}
              <ul className="divide-y">
                {lista.map((n) => (
                  <li key={n.id} className="flex items-center gap-2 py-1.5">
                    <p className="min-w-0 flex-1 text-cuerpo break-words">{n.texto}</p>
                    {(alcance === 'personal' || rol === 'admin') && (
                      <Boton
                        variante="fantasma"
                        soloIcono
                        icono={<Trash2 />}
                        aria-label={`Olvidar: ${n.texto}`}
                        disabled={quitar.isPending}
                        onClick={() => quitar.mutate(n.id, { onError: (e) => toast.error(mensajeDeError(e)) })}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
    </div>
  )
}

function Burbuja({ linea, onIrse, ultima = false }: { linea: Linea; onIrse: () => void; ultima?: boolean }) {
  if (linea.rol === 'persona') {
    return (
      <li className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-primary px-3.5 py-2 motion-safe:animate-tavo-entrada text-cuerpo break-words whitespace-pre-line text-primary-foreground">
        <span className="sr-only">Tú: </span>
        {linea.texto}
      </li>
    )
  }
  return (
    <li className="flex max-w-[95%] items-start gap-2 self-start motion-safe:animate-tavo-entrada">
      <Tavo gesto={linea.gesto} vivo={ultima} className="mt-0.5 size-8" />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="rounded-2xl rounded-bl-md bg-muted px-3.5 py-2 text-cuerpo break-words whitespace-pre-line">
          <span className="sr-only">Tavo: </span>
          {linea.texto}
        </div>
        {linea.propuesta?.tipo === 'reporte' && <TarjetaReporte propuesta={linea.propuesta} />}
        {linea.propuesta?.tipo === 'nota' && <TarjetaNota propuesta={linea.propuesta} />}
        {linea.propuesta?.tipo === 'descarga' && <TarjetaDescarga propuesta={linea.propuesta} />}
        {linea.propuesta?.tipo === 'cambio' && <TarjetaCambio propuesta={linea.propuesta} />}
        {!linea.propuesta && linea.activos.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {linea.activos.map((a) => (
              <Boton key={a.codigo} asChild variante="secundario" className="max-w-full px-2.5">
                <Link to={rutaActivo(a.codigo)} onClick={onIrse}>
                  <span className="truncate">{a.nombre}</span>
                  <span className="font-mono text-etiqueta font-normal text-muted-foreground">{a.codigo}</span>
                </Link>
              </Boton>
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

function Chat({ rol, lineas, setLineas, onIrse, campo, onGesto }: { rol: Rol; lineas: Linea[]; setLineas: (cambio: (x: Linea[]) => Linea[]) => void; onIrse: () => void; campo: RefObject<HTMLTextAreaElement | null>; onGesto: (g: GestoTavo) => void }) {
  const preguntar = usePreguntar()
  const [texto, setTexto] = useState('')
  const final = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Con llaves: en Chrome reciente devuelve una promesa y React la tomaría por limpieza.
    void final.current?.scrollIntoView?.({ block: 'end' })
  }, [lineas, preguntar.isPending, preguntar.isError])

  // La cara de Tavo en la cabecera: atento si la persona escribe, escaneando mientras busca y,
  // al responder, el gesto de la respuesta por un momento.
  const [reaccion, setReaccion] = useState<GestoTavo | null>(null)
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined)
  const gesto: GestoTavo = preguntar.isPending ? 'busca' : texto.trim() ? 'atento' : (reaccion ?? 'hola')
  useEffect(() => onGesto(gesto), [gesto, onGesto])
  useEffect(() => () => clearTimeout(reloj.current), [])

  function pedir(historia: Linea[]) {
    preguntar.mutate(
      historia.map(({ rol: r, texto: t }) => ({ rol: r, texto: t })),
      {
        onSuccess: (r) => {
          setLineas((x) => [...x, { id: crypto.randomUUID(), rol: 'asistente', ...r }])
          setReaccion(r.gesto === 'hola' ? 'listo' : r.gesto)
          clearTimeout(reloj.current)
          reloj.current = setTimeout(() => setReaccion(null), 2600)
        },
        onError: () => setReaccion('duda'),
      },
    )
  }
  function enviar(pregunta: string) {
    const limpio = pregunta.trim()
    if (!limpio || preguntar.isPending) return
    // Si la anterior falló, la nueva la reemplaza: no quedan dos seguidas sin respuesta.
    const previas = lineas.at(-1)?.rol === 'persona' ? lineas.slice(0, -1) : lineas
    const historia: Linea[] = [...previas, { id: crypto.randomUUID(), rol: 'persona', texto: limpio }]
    setLineas(() => historia)
    setTexto('')
    pedir(historia)
  }
  function alTeclear(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    enviar(texto)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-3 py-3">
        {lineas.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <Tavo vivo className="size-16" />
            <p className="text-cuerpo">Hola, soy Tavo. Pregúntame por un activo o cuéntame qué se dañó. Por ejemplo:</p>
            {EJEMPLOS[rol].map((e) => (
              <Boton key={e} variante="secundario" className="h-auto min-h-control py-1.5 text-left whitespace-normal" onClick={() => enviar(e)}>
                {e}
              </Boton>
            ))}
          </div>
        ) : (
          <ol className="flex flex-col gap-3" aria-live="polite" aria-label="Conversación">
            {lineas.map((l, i) => (
              <Burbuja key={l.id} linea={l} onIrse={onIrse} ultima={i === lineas.length - 1} />
            ))}
          </ol>
        )}
        {preguntar.isPending && (
          // Como en un chat: Tavo escanea y salen los puntos de «escribiendo».
          <p role="status" className="flex items-center gap-2 self-start motion-safe:animate-tavo-entrada">
            <Tavo gesto="busca" className="size-8" />
            <span className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-muted px-3.5 py-3" aria-hidden="true">
              {[0, 150, 300].map((demora) => (
                <span key={demora} className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-tavo-punto" style={{ animationDelay: `${demora}ms` }} />
              ))}
            </span>
            <span className="sr-only">Buscando…</span>
          </p>
        )}
        {preguntar.isError && (
          <Aviso tono="error" titulo={mensajeDeError(preguntar.error)} accion={<Boton variante="secundario" onClick={() => pedir(lineas)}>Reintentar</Boton>} />
        )}
        <div ref={final} />
      </div>
      <form
        className="flex flex-col gap-1.5 border-t bg-card px-3 py-2.5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          enviar(texto)
        }}
      >
        <div className="flex items-end gap-separacion">
          <Textarea
            ref={campo}
            aria-label="Escribe tu mensaje"
            placeholder="Escribe tu mensaje"
            rows={1}
            maxLength={MAX_TEXTO}
            value={texto}
            className="max-h-32 min-h-control flex-1 resize-none bg-card py-2 text-base md:text-sm"
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={alTeclear}
          />
          <Boton type="submit" soloIcono icono={<SendHorizontal />} aria-label="Enviar" disabled={!texto.trim() || preguntar.isPending} />
        </div>
        <p className="text-etiqueta font-normal text-muted-foreground">Puede equivocarse: revisa lo importante. No escribas datos de pacientes.</p>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------------------------------
// Burbuja flotante y ventana del chat (estilo Messenger). La burbuja se arrastra a cualquier
// parte (también con las flechas) y su lugar se recuerda en este navegador.

const CLAVE_LUGAR = 'assetcontrol.tavo.lugar'
const BURBUJA = 56
const MARGEN = 12
/** Distancia a los bordes derecho e inferior: así sigue en su esquina si cambia el tamaño. */
type Lugar = { derecha: number; abajo: number }

const lugarInicial = (): Lugar => ({ derecha: 20, abajo: window.innerWidth < 768 ? 84 : 20 })

function acotar({ derecha, abajo }: Lugar): Lugar {
  const maxDerecha = Math.max(MARGEN, window.innerWidth - BURBUJA - MARGEN)
  const maxAbajo = Math.max(MARGEN, window.innerHeight - BURBUJA - MARGEN)
  return { derecha: Math.min(Math.max(derecha, MARGEN), maxDerecha), abajo: Math.min(Math.max(abajo, MARGEN), maxAbajo) }
}

function leerLugar(): Lugar {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_LUGAR) ?? 'null') as Partial<Lugar> | null
    if (guardado && typeof guardado.derecha === 'number' && typeof guardado.abajo === 'number') return acotar(guardado as Lugar)
  } catch {
    // Valor roto: se vuelve a la esquina.
  }
  return lugarInicial()
}

function guardarLugar(lugar: Lugar) {
  try {
    localStorage.setItem(CLAVE_LUGAR, JSON.stringify(lugar))
  } catch {
    // Sin almacenamiento: se recuerda mientras la página siga abierta.
  }
}

function useLugar() {
  const [lugar, setLugar] = useState(leerLugar)
  useEffect(() => {
    const alCambiar = () => setLugar((l) => acotar(l))
    window.addEventListener('resize', alCambiar)
    return () => window.removeEventListener('resize', alCambiar)
  }, [])
  const mover = (siguiente: Lugar, guardar = true) => {
    const acotado = acotar(siguiente)
    setLugar(acotado)
    if (guardar) guardarLugar(acotado)
  }
  return { lugar, mover }
}

const PASO_TECLA = 24

/** La burbuja: un clic abre o cierra; arrastrarla más de 5 px solo la mueve. */
function BurbujaTavo({ gesto, abierto, aviso, oculta, lugar, mover, onAlternar, boton }: { gesto: GestoTavo; abierto: boolean; aviso: boolean; oculta: boolean; lugar: Lugar; mover: (l: Lugar, guardar?: boolean) => void; onAlternar: () => void; boton: RefObject<HTMLButtonElement | null> }) {
  const arrastre = useRef<{ x: number; y: number; desde: Lugar; movido: boolean } | null>(null)
  const [saludo, setSaludo] = useState(false)
  // Soltar después de arrastrar dispara un clic: ese no abre la ventana.
  const ignorarClic = useRef(false)

  function alBajar(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    arrastre.current = { x: e.clientX, y: e.clientY, desde: lugar, movido: false }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  function hasta(e: PointerEvent<HTMLButtonElement>, a: NonNullable<typeof arrastre.current>): Lugar {
    return { derecha: a.desde.derecha - (e.clientX - a.x), abajo: a.desde.abajo - (e.clientY - a.y) }
  }
  function alMover(e: PointerEvent<HTMLButtonElement>) {
    const a = arrastre.current
    if (!a) return
    if (!a.movido && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 5) return
    a.movido = true
    mover(hasta(e, a), false)
  }
  function alSoltar(e: PointerEvent<HTMLButtonElement>) {
    const a = arrastre.current
    arrastre.current = null
    if (!a?.movido) return
    ignorarClic.current = true
    mover(hasta(e, a))
  }
  function alClic() {
    if (ignorarClic.current) {
      ignorarClic.current = false
      return
    }
    onAlternar()
  }
  function alTecla(e: KeyboardEvent<HTMLButtonElement>) {
    const delta = { ArrowLeft: [PASO_TECLA, 0], ArrowRight: [-PASO_TECLA, 0], ArrowUp: [0, PASO_TECLA], ArrowDown: [0, -PASO_TECLA] }[e.key]
    if (!delta) return
    e.preventDefault()
    mover({ derecha: lugar.derecha + delta[0]!, abajo: lugar.abajo + delta[1]! })
  }

  return (
    <button
      ref={boton}
      type="button"
      aria-label="Tavo, asistente con IA"
      aria-expanded={abierto}
      aria-describedby="tavo-ayuda-mover"
      title="Tavo · arrástralo para moverlo"
      onPointerDown={alBajar}
      onPointerMove={alMover}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setSaludo(true)}
      onPointerLeave={() => setSaludo(false)}
      onPointerUp={alSoltar}
      onPointerCancel={() => (arrastre.current = null)}
      onClick={alClic}
      onKeyDown={alTecla}
      style={{ right: lugar.derecha, bottom: lugar.abajo, width: BURBUJA, height: BURBUJA }}
      className={cn(
        'fixed z-40 flex touch-none items-center justify-center rounded-full border bg-card shadow-lg outline-none select-none',
        'cursor-grab transition-shadow hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:cursor-grabbing',
        abierto && 'ring-2 ring-primary/40',
        oculta && 'hidden',
      )}
    >
      {/* Flota siempre; si llegó una respuesta con la ventana cerrada, salta para llamar. Al pasar
          el cursor, sonríe. Si está buscando con la ventana cerrada, escanea. */}
      <span className={cn(aviso && !abierto ? 'motion-safe:animate-tavo-llamado' : 'motion-safe:animate-tavo-flotar')}>
        <Tavo vivo gesto={saludo ? 'listo' : gesto === 'busca' ? 'busca' : 'hola'} className="size-10" />
      </span>
      {aviso && !abierto && <span className="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-card bg-primary" aria-hidden="true" />}
      <span id="tavo-ayuda-mover" className="sr-only">
        Las flechas lo mueven por la pantalla.
      </span>
    </button>
  )
}

/** Dónde se abre la ventana: del lado de la pantalla donde hay más espacio, junto a la burbuja. */
function estiloVentana(lugar: Lugar): CSSProperties {
  const ancho = window.innerWidth
  const alto = window.innerHeight
  const centroX = ancho - lugar.derecha - BURBUJA / 2
  const centroY = alto - lugar.abajo - BURBUJA / 2
  const estilo: CSSProperties = {}
  if (centroX > ancho / 2) estilo.right = Math.max(MARGEN, lugar.derecha)
  else estilo.left = Math.max(MARGEN, ancho - lugar.derecha - BURBUJA)
  if (centroY > alto / 2) estilo.bottom = lugar.abajo + BURBUJA + 12
  else estilo.top = alto - lugar.abajo + 12
  return estilo
}

/** Burbuja flotante y su ventana. Sin servicio en el servidor no se pinta nada. */
export function Asistente() {
  const disponible = useAsistenteDisponible()
  const rol = useRol()
  const [abierto, setAbierto] = useState(false)
  const [lineas, setLineas] = useState<Linea[]>([])
  const [enMemoria, setEnMemoria] = useState(false)
  const [vistas, setVistas] = useState(0)
  const [gesto, setGesto] = useState<GestoTavo>('hola')
  const { lugar, mover } = useLugar()
  const boton = useRef<HTMLButtonElement>(null)
  const campo = useRef<HTMLTextAreaElement>(null)
  const ventana = useRef<HTMLDivElement>(null)
  const movil = useIsMobile()

  const respuestas = lineas.filter((l) => l.rol === 'asistente').length
  useEffect(() => {
    if (abierto) campo.current?.focus()
  }, [abierto])

  if (!disponible || !rol) return null

  // Lo que respondió con la ventana abierta ya se vio; lo que llegue cerrada, enciende el punto.
  function ocultar() {
    setVistas(respuestas)
    setAbierto(false)
  }
  function cerrar() {
    ocultar()
    // En el teléfono la burbuja reaparece al cerrar: el foco va cuando ya se ve.
    requestAnimationFrame(() => boton.current?.focus())
  }

  return (
    <>
      <div
        ref={ventana}
        role="dialog"
        aria-modal="false"
        aria-label="Tavo"
        hidden={!abierto}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            cerrar()
          }
        }}
        style={movil ? undefined : estiloVentana(lugar)}
        className={cn(
          'fixed z-40 flex flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl',
          movil ? 'inset-x-2 top-16 bottom-2' : 'h-[min(560px,calc(100dvh-7rem))] w-[360px]',
          'motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95',
        )}
      >
        <div className="flex items-center gap-2.5 border-b bg-card px-3 py-2">
          {/* La clave reinicia el salto cada vez que cambia de cara. */}
          <span key={gesto} className={cn(gesto !== 'hola' && gesto !== 'atento' && 'motion-safe:animate-tavo-salto')}>
            <Tavo vivo gesto={gesto} className="size-9" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-cuerpo leading-tight font-semibold">Tavo</span>
            <span className="flex items-center gap-1.5 text-etiqueta leading-tight font-normal text-muted-foreground">
              <span className={cn('size-2 rounded-full bg-success', gesto === 'busca' && 'motion-safe:animate-pulse')} aria-hidden="true" />
              {gesto === 'busca' ? 'Buscando…' : 'Asistente con IA'}
            </span>
          </div>
          <Boton variante="fantasma" soloIcono icono={<BookMarked />} aria-label="Memoria" title="Lo que Tavo recuerda" aria-pressed={enMemoria} onClick={() => setEnMemoria((v) => !v)} />
          <Boton variante="fantasma" soloIcono icono={<Minus />} aria-label="Cerrar" title="Cerrar (la conversación se conserva)" onClick={cerrar} />
        </div>
        {/* El chat sigue montado: una respuesta en camino no se pierde por mirar la memoria. */}
        <div className={enMemoria ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}>
          <Chat rol={rol} lineas={lineas} setLineas={setLineas} onIrse={ocultar} campo={campo} onGesto={setGesto} />
        </div>
        {enMemoria && <Memoria rol={rol} onVolver={() => setEnMemoria(false)} />}
      </div>
      {/* En el teléfono la ventana ocupa la pantalla: la burbuja no la tapa. */}
      <BurbujaTavo gesto={gesto} abierto={abierto} aviso={!abierto && respuestas > vistas} oculta={movil && abierto} lugar={lugar} mover={mover} onAlternar={() => (abierto ? cerrar() : (setVistas(respuestas), setAbierto(true)))} boton={boton} />
    </>
  )
}
