import { ArrowLeft, Check, SendHorizontal, Trash2 } from 'lucide-react'
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'

import { Tavo } from '@/components/app/Tavo'
import { Aviso, Boton, Dialogo } from '@/components/kit'
import { Textarea } from '@/components/ui/textarea'
import type { Rol } from '@/lib/api/cliente'
import { mensajeDeError } from '@/lib/api/cliente'
import { MAX_TEXTO, type PropuestaNota, type PropuestaReporte, type RespuestaAsistente, useAsistenteDisponible, useGuardarNota, useNotas, usePreguntar, useQuitarNota } from '@/lib/asistente'
import { useCrearReporte } from '@/lib/reportes'
import { rutaActivo } from '@/lib/rutas'
import { useRol } from '@/lib/sesion'
import { cn } from '@/lib/utils'

// Chat con el asistente (spec 033). La conversación vive mientras la aplicación esté abierta:
// se puede cerrar el panel, mirar una ficha y volver. No se guarda en ningún lado.

type Linea = { id: string; rol: 'persona'; texto: string } | ({ id: string; rol: 'asistente' } & RespuestaAsistente)

const EJEMPLOS: Record<Rol, string[]> = {
  admin: ['¿Qué mantenimientos están vencidos?', '¿Qué daños hay por atender?', '¿Cuánto vale el inventario?'],
  contador: ['¿Dónde está el autoclave?', 'Quiero reportar un daño', '¿Cuántos activos hay?'],
}

/** Lo que armó Tavo. Nada se envía hasta pulsar el botón. */
function TarjetaPropuesta({ children, accion, enviando, listo, hecho, onConfirmar }: { children: ReactNode; accion: string; enviando: boolean; listo: string; hecho: boolean; onConfirmar: () => void }) {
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
          <Boton cargando={enviando} textoCargando="Enviando…" onClick={onConfirmar}>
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

const ALCANCES = [
  { alcance: 'empresa', titulo: 'De la empresa' },
  { alcance: 'personal', titulo: 'Solo contigo' },
] as const

/** Lo que Tavo recuerda. Se agrega conversando; aquí se revisa y se quita. */
function Memoria({ rol, onVolver }: { rol: Rol; onVolver: () => void }) {
  const notas = useNotas()
  const quitar = useQuitarNota()
  return (
    <div className="flex flex-col gap-4">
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

function Burbuja({ linea, onIrse }: { linea: Linea; onIrse: () => void }) {
  if (linea.rol === 'persona') {
    return (
      <li className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-cuerpo break-words whitespace-pre-line text-primary-foreground">
        <span className="sr-only">Tú: </span>
        {linea.texto}
      </li>
    )
  }
  return (
    <li className="flex max-w-[95%] items-start gap-2 self-start">
      <Tavo gesto={linea.gesto} className="mt-0.5 size-8" />
      <div className="flex min-w-0 flex-col gap-2">
        <div className="rounded-2xl rounded-bl-md bg-muted px-3.5 py-2 text-cuerpo break-words whitespace-pre-line">
          <span className="sr-only">Tavo: </span>
          {linea.texto}
        </div>
        {linea.propuesta?.tipo === 'reporte' && <TarjetaReporte propuesta={linea.propuesta} />}
        {linea.propuesta?.tipo === 'nota' && <TarjetaNota propuesta={linea.propuesta} />}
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

function Chat({ rol, lineas, setLineas, onIrse, onMemoria }: { rol: Rol; lineas: Linea[]; setLineas: (cambio: (x: Linea[]) => Linea[]) => void; onIrse: () => void; onMemoria: () => void }) {
  const preguntar = usePreguntar()
  const [texto, setTexto] = useState('')
  const final = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Con llaves: en Chrome reciente devuelve una promesa y React la tomaría por limpieza.
    void final.current?.scrollIntoView?.({ block: 'end' })
  }, [lineas, preguntar.isPending, preguntar.isError])

  function pedir(historia: Linea[]) {
    preguntar.mutate(
      historia.map(({ rol: r, texto: t }) => ({ rol: r, texto: t })),
      { onSuccess: (r) => setLineas((x) => [...x, { id: crypto.randomUUID(), rol: 'asistente', ...r }]) },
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
      <div className="flex flex-1 flex-col gap-4 pb-4">
        {lineas.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <Tavo className="size-20" />
            <p className="text-cuerpo">Hola, soy Tavo. Pregúntame por un activo o cuéntame qué se dañó. Por ejemplo:</p>
            {EJEMPLOS[rol].map((e) => (
              <Boton key={e} variante="secundario" className="h-auto min-h-control py-1.5 text-left whitespace-normal" onClick={() => enviar(e)}>
                {e}
              </Boton>
            ))}
          </div>
        ) : (
          <ol className="flex flex-col gap-3" aria-live="polite" aria-label="Conversación">
            {lineas.map((l) => (
              <Burbuja key={l.id} linea={l} onIrse={onIrse} />
            ))}
          </ol>
        )}
        {preguntar.isPending && (
          <p role="status" className="flex items-center gap-2 text-cuerpo text-muted-foreground">
            <Tavo gesto="busca" className="size-8" />
            Buscando…
          </p>
        )}
        {preguntar.isError && (
          <Aviso tono="error" titulo={mensajeDeError(preguntar.error)} accion={<Boton variante="secundario" onClick={() => pedir(lineas)}>Reintentar</Boton>} />
        )}
      </div>
      <form
        className="sticky -bottom-4 -mx-4 flex flex-col gap-1.5 border-t bg-popover px-4 py-3 md:-bottom-5 md:-mx-5 md:px-5"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          enviar(texto)
        }}
      >
        <div className="flex items-end gap-separacion">
          <Textarea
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
        <div className="flex items-center justify-between gap-2">
          <p className="text-etiqueta font-normal text-muted-foreground">Puede equivocarse: revisa lo importante. No escribas datos de pacientes.</p>
          <Boton variante="fantasma" className="shrink-0 px-2" onClick={onMemoria}>
            Memoria
          </Boton>
        </div>
      </form>
      <div ref={final} />
    </div>
  )
}

/** Botón de la cabecera y su panel. Sin servicio en el servidor no se pinta nada. */
export function Asistente() {
  const disponible = useAsistenteDisponible()
  const rol = useRol()
  const [abierto, setAbierto] = useState(false)
  const [lineas, setLineas] = useState<Linea[]>([])
  const [enMemoria, setEnMemoria] = useState(false)
  if (!disponible || !rol) return null
  return (
    <>
      <Boton variante="fantasma" className="gap-1.5 px-2" aria-label="Tavo, asistente con IA" onClick={() => setAbierto(true)}>
        <Tavo className="size-6" />
        <span className="hidden text-sm font-medium md:inline">Tavo</span>
      </Boton>
      <Dialogo abierto={abierto} onAbiertoChange={setAbierto} titulo="Tavo" descripcion="Asistente con IA" forma="lateral" className={cn('max-md:h-[85dvh]')}>
        {/* El chat sigue montado: una respuesta en camino no se pierde por mirar la memoria. */}
        <div className={enMemoria ? 'hidden' : 'contents'}>
          <Chat rol={rol} lineas={lineas} setLineas={setLineas} onIrse={() => setAbierto(false)} onMemoria={() => setEnMemoria(true)} />
        </div>
        {enMemoria && <Memoria rol={rol} onVolver={() => setEnMemoria(false)} />}
      </Dialogo>
    </>
  )
}
