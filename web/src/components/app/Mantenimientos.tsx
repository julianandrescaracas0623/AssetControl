import { CalendarClock, ClipboardCheck, Download, Paperclip, Trash2 } from 'lucide-react'
import { type ChangeEvent, type FormEvent, type ReactNode, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Aviso, Boton, Campo, Confirmar, Dialogo, Esqueleto, Insignia } from '@/components/kit'
import { ErrorApi, mensajeDeError } from '@/lib/api/cliente'
import { entregarConAviso } from '@/lib/descarga'
import { formatEntero } from '@/lib/format'
import {
  errorDeSoporte,
  formatDia,
  FRECUENCIAS,
  grupoDe,
  hoyEnColombia,
  type Plan,
  textoFrecuencia,
  textoVence,
  TIPO,
  type TipoMantenimiento,
  useAnularVisita,
  useMantenimientosDeActivo,
  useProgramar,
  useQuitarPlan,
  useRegistrarVisita,
  useSubirSoporte,
  useVerSoporte,
  type Visita,
} from '@/lib/mantenimientos'

// Mantenimientos (spec 031): lo que comparten la pantalla y la ficha del activo. Programar
// (cada cuánto y la próxima fecha) y registrar lo hecho con su soporte, para uno o varios.

const TIPOS = (Object.keys(TIPO) as TipoMantenimiento[]).map((valor) => ({ valor, etiqueta: TIPO[valor] }))
const TONO = { vencidos: 'error', proximos: 'aviso', 'al-dia': 'exito' } as const

export function Vence({ dias }: { dias: number }) {
  return (
    <Insignia tono={TONO[grupoDe(dias)]} icono={null}>
      {textoVence(dias)}
    </Insignia>
  )
}

type Destino = { id: string; nombre: string }
type PropsDialogo = { activos: Destino[]; abierto: boolean; onAbierto: (v: boolean) => void; onListo?: () => void }
const deQuien = (activos: Destino[]) => (activos.length === 1 ? activos[0].nombre : `${formatEntero(activos.length)} activos`)

function Pie({ enviando, onCancelar, formulario, children }: { enviando: boolean; onCancelar: () => void; formulario: string; children: string }) {
  return (
    <>
      <Boton variante="secundario" disabled={enviando} onClick={onCancelar}>
        Cancelar
      </Boton>
      <Boton type="submit" form={formulario} cargando={enviando} textoCargando="Guardando…">
        {children}
      </Boton>
    </>
  )
}

function FormularioPlan({ id, activos, actual, tipo: fijo, onEnviar, error }: { id: string; activos: Destino[]; actual?: Plan; tipo?: TipoMantenimiento; onEnviar: ReturnType<typeof useProgramar>['mutate']; error: unknown }) {
  const [tipo, setTipo] = useState<TipoMantenimiento>(actual?.tipo ?? fijo ?? 'mantenimiento')
  const [meses, setMeses] = useState(actual?.cada_meses ?? 6)
  const [proxima, setProxima] = useState(actual?.proxima_fecha ?? '')
  const [falta, setFalta] = useState(false)
  const opciones = [...new Set([...FRECUENCIAS, meses])].sort((a, b) => a - b)

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (!proxima) return setFalta(true)
    onEnviar({ activo_ids: activos.map((a) => a.id), tipo, cada_meses: meses, proxima_fecha: proxima })
  }

  return (
    <form id={id} onSubmit={enviar} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id="plan-tipo" tipo="seleccion" etiqueta="Qué se hace" opciones={TIPOS} valor={tipo} disabled={actual !== undefined || fijo !== undefined} onValorChange={(v) => setTipo(v as TipoMantenimiento)} />
        <Campo
          id="plan-meses"
          tipo="seleccion"
          etiqueta="Cada cuánto"
          opciones={opciones.map((n) => ({ valor: String(n), etiqueta: textoFrecuencia(n) }))}
          valor={String(meses)}
          onValorChange={(v) => setMeses(Number(v))}
        />
      </div>
      <Campo
        id="plan-proxima"
        type="date"
        etiqueta="Próxima fecha"
        ayuda="Al registrar uno hecho, la siguiente se calcula sola."
        obligatorio
        value={proxima}
        error={falta && !proxima ? 'Elige la próxima fecha' : undefined}
        onChange={(e: ChangeEvent<HTMLInputElement>) => setProxima(e.target.value)}
      />
      {error !== null && <Aviso tono="error" titulo="No se guardó">{mensajeDeError(error)}</Aviso>}
    </form>
  )
}

export function DialogoProgramar({ activos, abierto, onAbierto, onListo, actual, tipo }: PropsDialogo & { actual?: Plan; tipo?: TipoMantenimiento }) {
  const programar = useProgramar()
  const formulario = useId()
  return (
    <Dialogo
      abierto={abierto}
      onAbiertoChange={(v) => {
        programar.reset()
        onAbierto(v)
      }}
      titulo={actual ? `Cambiar ${TIPO[actual.tipo].toLowerCase()}` : 'Programar'}
      descripcion={deQuien(activos)}
      pie={
        <Pie formulario={formulario} enviando={programar.isPending} onCancelar={() => onAbierto(false)}>
          {actual ? 'Guardar' : 'Programar'}
        </Pie>
      }
    >
      <FormularioPlan
        id={formulario}
        activos={activos}
        actual={actual}
        tipo={tipo}
        error={programar.error}
        onEnviar={(cuerpo) =>
          programar.mutate(cuerpo, {
            onSuccess: ({ programados }) => {
              toast.success(programados === 1 ? 'Quedó programado' : `Quedaron programados ${formatEntero(programados)} activos`)
              onAbierto(false)
              onListo?.()
            },
          })
        }
      />
    </Dialogo>
  )
}

/** Botón que elige un PDF o una foto y muestra cuál quedó. */
function ElegirSoporte({ archivo, onArchivo, error }: { archivo: File | null; onArchivo: (a: File | null) => void; error?: string }) {
  const entrada = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-etiqueta">Soporte</span>
      <EntradaSoporte entrada={entrada} onArchivo={onArchivo} />
      <div className="flex min-w-0 items-center gap-separacion">
        <Boton type="button" variante="secundario" icono={<Paperclip />} className="shrink-0" onClick={() => entrada.current?.click()}>
          {archivo ? 'Cambiar' : 'Adjuntar'}
        </Boton>
        <span className="min-w-0 truncate text-cuerpo text-muted-foreground">{archivo?.name ?? 'PDF o foto. También se puede agregar después.'}</span>
      </div>
      {error && <p className="text-etiqueta font-normal text-destructive">{error}</p>}
    </div>
  )
}

function EntradaSoporte({ entrada, onArchivo }: { entrada: React.RefObject<HTMLInputElement | null>; onArchivo: (a: File) => void }) {
  return (
    <input
      ref={entrada}
      type="file"
      accept="application/pdf,image/jpeg,image/png"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      data-testid="entrada-soporte"
      onChange={(e) => {
        const elegido = e.target.files?.[0]
        e.target.value = ''
        if (elegido) onArchivo(elegido)
      }}
    />
  )
}

export function DialogoRegistrar({ activos, tipo: tipoInicial, abierto, onAbierto, onListo }: PropsDialogo & { tipo?: TipoMantenimiento }) {
  return (
    <DialogoRegistrarAbierto
      // Cada vez que se abre empieza limpio, con su propio id (reintentar no duplica).
      key={abierto ? `${tipoInicial}-${activos.map((a) => a.id).join()}` : 'cerrado'}
      {...{ activos, tipo: tipoInicial, abierto, onAbierto, onListo }}
    />
  )
}

function DialogoRegistrarAbierto({ activos, tipo: tipoInicial, abierto, onAbierto, onListo }: PropsDialogo & { tipo?: TipoMantenimiento }) {
  const registrar = useRegistrarVisita()
  const subir = useSubirSoporte()
  const formulario = useId()
  const [id] = useState(() => crypto.randomUUID())
  const [tipo, setTipo] = useState<TipoMantenimiento>(tipoInicial ?? 'mantenimiento')
  const [fecha, setFecha] = useState(hoyEnColombia)
  const [quien, setQuien] = useState('')
  const [nota, setNota] = useState('')
  const [soporte, setSoporte] = useState<File | null>(null)
  const [intentado, setIntentado] = useState(false)
  const errorSoporte = soporte ? errorDeSoporte(soporte) : undefined
  const enviando = registrar.isPending || subir.isPending

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setIntentado(true)
    if (!quien.trim() || !fecha || errorSoporte) return
    try {
      await registrar.mutateAsync({ id, activo_ids: activos.map((a) => a.id), tipo, fecha, realizado_por: quien.trim(), nota: nota.trim() || null })
    } catch {
      return // Se ve en el aviso; el mismo id permite reintentar.
    }
    try {
      if (soporte) await subir.mutateAsync({ id, archivo: soporte })
      toast.success(activos.length === 1 ? 'Quedó registrado' : `Quedó registrado en ${formatEntero(activos.length)} activos`)
    } catch (error) {
      // La visita ya está guardada: no se pierde por el archivo.
      toast.error(`Quedó registrado, pero sin el soporte: ${mensajeDeError(error)} Agrégalo desde la ficha del activo.`)
    }
    onAbierto(false)
    onListo?.()
  }

  return (
    <Dialogo
      abierto={abierto}
      onAbiertoChange={(v) => !enviando && onAbierto(v)}
      titulo="Registrar una visita hecha"
      descripcion={deQuien(activos)}
      pie={
        <Pie formulario={formulario} enviando={enviando} onCancelar={() => onAbierto(false)}>
          Registrar
        </Pie>
      }
    >
      <form id={formulario} onSubmit={(e) => void enviar(e)} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="visita-tipo" tipo="seleccion" etiqueta="Qué se hizo" opciones={TIPOS} valor={tipo} disabled={tipoInicial !== undefined} onValorChange={(v) => setTipo(v as TipoMantenimiento)} />
          <Campo id="visita-fecha" type="date" etiqueta="Fecha" max={hoyEnColombia()} value={fecha} onChange={(e: ChangeEvent<HTMLInputElement>) => setFecha(e.target.value)} />
        </div>
        <Campo
          id="visita-quien"
          etiqueta="Quién lo hizo"
          obligatorio
          placeholder="Persona o empresa"
          maxLength={120}
          value={quien}
          error={intentado && !quien.trim() ? 'Escribe quién lo hizo' : undefined}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setQuien(e.target.value)}
        />
        <Campo id="visita-nota" tipo="area" etiqueta="Nota" placeholder="Qué se cambió o encontró" rows={2} maxLength={500} value={nota} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setNota(e.target.value)} />
        <ElegirSoporte archivo={soporte} onArchivo={setSoporte} error={errorSoporte} />
        {registrar.isError && <Aviso tono="error" titulo="No se registró">{mensajeDeError(registrar.error)}</Aviso>}
      </form>
    </Dialogo>
  )
}

function VisitaDeLaFicha({ visita, editable }: { visita: Visita; editable: boolean }) {
  const ver = useVerSoporte()
  const subir = useSubirSoporte()
  const anular = useAnularVisita()
  const entrada = useRef<HTMLInputElement>(null)
  const [confirmando, setConfirmando] = useState(false)
  const nombre = `${TIPO[visita.tipo]} del ${formatDia(visita.fecha)}`

  async function bajar() {
    try {
      await entregarConAviso(await ver.mutateAsync(visita.id))
    } catch (error) {
      toast.error(mensajeDeError(error))
    }
  }
  function adjuntar(archivo: File) {
    const error = errorDeSoporte(archivo)
    if (error) return void toast.error(error)
    subir.mutate({ id: visita.id, archivo }, { onSuccess: () => toast.success('Soporte guardado'), onError: (e) => toast.error(mensajeDeError(e)) })
  }

  return (
    <li className="flex flex-col gap-1 py-2.5 first:pt-0">
      <p className="text-cuerpo font-medium">{nombre}</p>
      <p className="text-etiqueta font-normal break-words text-muted-foreground">
        {visita.realizado_por}
        {visita.activos > 1 && ` · ${formatEntero(visita.activos)} activos en la misma visita`}
      </p>
      {visita.nota && <p className="text-cuerpo break-words whitespace-pre-line">{visita.nota}</p>}
      <div className="-ml-2.5 flex flex-wrap items-center">
        {visita.soporte && (
          <Boton variante="fantasma" className="max-w-full px-2.5" icono={<Download />} cargando={ver.isPending} aria-label={`Descargar el soporte de ${nombre}`} onClick={() => void bajar()}>
            <span className="truncate">{visita.soporte.nombre}</span>
          </Boton>
        )}
        {editable && (
          <>
            <EntradaSoporte entrada={entrada} onArchivo={adjuntar} />
            <Boton variante="fantasma" className="px-2.5" icono={<Paperclip />} cargando={subir.isPending} aria-label={`${visita.soporte ? 'Cambiar' : 'Adjuntar'} el soporte de ${nombre}`} onClick={() => entrada.current?.click()}>
              {visita.soporte ? 'Cambiar' : 'Adjuntar soporte'}
            </Boton>
            <Boton variante="fantasma" className="px-2.5" icono={<Trash2 />} aria-label={`Anular ${nombre}`} onClick={() => setConfirmando(true)}>
              Anular
            </Boton>
          </>
        )}
      </div>
      <Confirmar
        abierto={confirmando}
        onAbiertoChange={setConfirmando}
        titulo="¿Anular este registro?"
        descripcion={`Se quita ${visita.activos > 1 ? `de los ${formatEntero(visita.activos)} activos de la visita` : 'de este activo'}. La próxima fecha no cambia: revísala después.`}
        textoConfirmar="Sí, anular"
        peligro
        confirmando={anular.isPending}
        onConfirmar={() => anular.mutate(visita.id, { onSuccess: () => toast.success('Registro anulado'), onError: (e) => toast.error(mensajeDeError(e)), onSettled: () => setConfirmando(false) })}
      />
    </li>
  )
}

const VISIBLES = 3

/** Sección de la ficha: los planes, lo hecho y, para el admin, sus acciones. */
export function MantenimientosDelActivo({ activo, editable }: { activo: Destino; editable: boolean }) {
  const consulta = useMantenimientosDeActivo(activo.id)
  const quitar = useQuitarPlan()
  const [programando, setProgramando] = useState<{ plan?: Plan } | null>(null)
  const [registrando, setRegistrando] = useState(false)
  const [quitando, setQuitando] = useState<Plan | null>(null)
  const [todas, setTodas] = useState(false)

  if (consulta.isPending) return <Esqueleto className="h-16 rounded-lg" />
  if (consulta.isError) {
    return (
      <Aviso tono="error" titulo="No se pudo cargar" accion={<Boton variante="secundario" onClick={() => void consulta.refetch()}>Reintentar</Boton>}>
        {consulta.error instanceof ErrorApi ? consulta.error.message : mensajeDeError(consulta.error)}
      </Aviso>
    )
  }
  const { planes, visitas } = consulta.data
  // Con uno ya programado solo se ofrece el otro: elegir el mismo lo reemplazaría.
  const libre = planes.length === 0 ? undefined : TIPOS.find((t) => !planes.some((p) => p.tipo === t.valor))?.valor
  const seVen = todas ? visitas : visitas.slice(0, VISIBLES)

  return (
    <div className="flex flex-col gap-3">
      {planes.length === 0 && visitas.length === 0 && <p className="text-cuerpo text-muted-foreground">Sin programar.</p>}
      {planes.map((plan) => (
        <Linea key={plan.id} titulo={TIPO[plan.tipo]} detalle={`${textoFrecuencia(plan.cada_meses)} · próximo: ${formatDia(plan.proxima_fecha)}`} insignia={<Vence dias={plan.dias} />}>
          {editable && (
            <>
              <Boton variante="fantasma" className="px-2.5" aria-label={`Cambiar ${TIPO[plan.tipo].toLowerCase()}`} onClick={() => setProgramando({ plan })}>
                Cambiar
              </Boton>
              <Boton variante="fantasma" className="px-2.5" aria-label={`Quitar ${TIPO[plan.tipo].toLowerCase()}`} onClick={() => setQuitando(plan)}>
                Quitar
              </Boton>
            </>
          )}
        </Linea>
      ))}
      {editable && (
        <div className="flex flex-wrap gap-separacion">
          <Boton variante="secundario" icono={<ClipboardCheck />} onClick={() => setRegistrando(true)}>
            Registrar
          </Boton>
          {planes.length < TIPOS.length && (
            <Boton variante="secundario" icono={<CalendarClock />} onClick={() => setProgramando({})}>
              Programar
            </Boton>
          )}
        </div>
      )}
      {visitas.length > 0 && (
        <ul className="divide-y border-t pt-3">
          {seVen.map((v) => (
            <VisitaDeLaFicha key={v.id} visita={v} editable={editable} />
          ))}
        </ul>
      )}
      {visitas.length > VISIBLES && !todas && (
        <Boton variante="fantasma" className="self-start px-2.5" onClick={() => setTodas(true)}>
          Ver las {formatEntero(visitas.length)}
        </Boton>
      )}
      {editable && (
        <>
          {programando && <DialogoProgramar activos={[activo]} actual={programando.plan} tipo={libre} abierto onAbierto={(v) => !v && setProgramando(null)} />}
          <DialogoRegistrar activos={[activo]} abierto={registrando} onAbierto={setRegistrando} />
          <Confirmar
            abierto={quitando !== null}
            onAbiertoChange={(v) => !v && setQuitando(null)}
            titulo={`¿Dejar de programar ${quitando ? TIPO[quitando.tipo].toLowerCase() : ''}?`}
            descripcion="No volverá a avisar. Lo que ya registraste se conserva."
            textoConfirmar="Sí, quitar"
            confirmando={quitar.isPending}
            onConfirmar={() => quitando && quitar.mutate(quitando.id, { onSuccess: () => toast.success('Ya no está programado'), onError: (e) => toast.error(mensajeDeError(e)), onSettled: () => setQuitando(null) })}
          />
        </>
      )}
    </div>
  )
}

function Linea({ titulo, detalle, insignia, children }: { titulo: string; detalle: string; insignia: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-cuerpo font-medium">
        {titulo} {insignia}
      </p>
      <p className="text-etiqueta font-normal text-muted-foreground">{detalle}</p>
      {children && <div className="-ml-2.5 flex flex-wrap">{children}</div>}
    </div>
  )
}
