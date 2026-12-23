import { Check, ImageOff, TriangleAlert, X } from 'lucide-react'
import { type ChangeEvent, type FormEvent, type ReactNode, useId, useState } from 'react'
import { toast } from 'sonner'

import { CampoFoto } from '@/components/app/CampoFoto'
import { Aviso, Boton, Campo, Dialogo, Esqueleto, Insignia } from '@/components/kit'
import { ErrorApi, mensajeDeError } from '@/lib/api/cliente'
import { formatEntero } from '@/lib/format'
import { MAX_TEXTO, MIN_TEXTO, type Reporte, useCerrarReporte, useCrearReporte, useFotoReporte, useReportesDeActivo, useSubirFotoReporte } from '@/lib/reportes'

// Reportes de daño (spec 032): lo que comparten la bandeja del admin y la ficha del activo.

const fechaHora = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
const ESTADO = {
  abierto: { tono: 'aviso', texto: 'Por atender' },
  resuelto: { tono: 'exito', texto: 'Resuelto' },
  descartado: { tono: 'neutro', texto: 'Descartado' },
} as const

type Activo = { id: string; nombre: string }

export function DialogoReportar({ activo, onCerrar }: { activo: Activo; onCerrar: () => void }) {
  const crear = useCrearReporte()
  const subir = useSubirFotoReporte()
  const formulario = useId()
  const [id] = useState(() => crypto.randomUUID())
  const [texto, setTexto] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [intentado, setIntentado] = useState(false)
  const corto = texto.trim().length < MIN_TEXTO
  const enviando = crear.isPending || subir.isPending

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setIntentado(true)
    if (corto) return
    try {
      await crear.mutateAsync({ id, activo_id: activo.id, descripcion: texto.trim() })
    } catch {
      return // Se ve en el aviso; el mismo id permite reintentar.
    }
    try {
      if (foto) await subir.mutateAsync({ id, archivo: foto })
      toast.success('Reporte enviado')
    } catch (error) {
      toast.error(`El reporte se envió, pero sin la foto: ${mensajeDeError(error)}`)
    }
    onCerrar()
  }

  return (
    <Dialogo
      abierto
      onAbiertoChange={(v) => !v && !enviando && onCerrar()}
      titulo="Reportar un daño"
      descripcion={activo.nombre}
      pie={
        <>
          <Boton variante="secundario" disabled={enviando} onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form={formulario} cargando={enviando} textoCargando="Enviando…">
            Enviar reporte
          </Boton>
        </>
      }
    >
      <form id={formulario} onSubmit={(e) => void enviar(e)} className="flex flex-col gap-4">
        <Campo
          id="reporte-texto"
          tipo="area"
          etiqueta="Qué le pasa"
          placeholder="No enciende, hace ruido, está roto…"
          obligatorio
          rows={3}
          maxLength={MAX_TEXTO}
          value={texto}
          error={intentado && corto ? 'Cuenta qué le pasa' : undefined}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setTexto(e.target.value)}
        />
        <CampoFoto archivo={foto} onElegir={setFoto} etiqueta="Foto del daño (opcional)" ayuda="Se guarda sin la ubicación del teléfono." deshabilitado={enviando} />
        {crear.isError && <Aviso tono="error" titulo="No se envió">{mensajeDeError(crear.error)}</Aviso>}
      </form>
    </Dialogo>
  )
}

function DialogoCerrar({ reporte, estado, onCerrar }: { reporte: Reporte; estado: 'resuelto' | 'descartado'; onCerrar: () => void }) {
  const cerrar = useCerrarReporte()
  const formulario = useId()
  const [respuesta, setRespuesta] = useState('')
  const resuelto = estado === 'resuelto'

  function enviar(e: FormEvent) {
    e.preventDefault()
    cerrar.mutate(
      { id: reporte.id, estado, respuesta: respuesta.trim() || null },
      {
        onSuccess: () => {
          toast.success(resuelto ? 'Reporte resuelto' : 'Reporte descartado')
          onCerrar()
        },
        onError: (error) => {
          // Ya no está en la lista: el aviso va fuera del diálogo, que se va con él.
          if (!(error instanceof ErrorApi) || error.code !== 'reporte_cerrado') return
          toast.error(error.message)
          onCerrar()
        },
      },
    )
  }

  return (
    <Dialogo
      abierto
      onAbiertoChange={(v) => !v && !cerrar.isPending && onCerrar()}
      titulo={resuelto ? 'Marcar como resuelto' : 'Descartar el reporte'}
      descripcion={`${reporte.activo.nombre}: ${reporte.descripcion}`}
      pie={
        <>
          <Boton variante="secundario" disabled={cerrar.isPending} onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form={formulario} cargando={cerrar.isPending} textoCargando="Guardando…">
            {resuelto ? 'Marcar resuelto' : 'Descartar'}
          </Boton>
        </>
      }
    >
      <form id={formulario} onSubmit={enviar} className="flex flex-col gap-4">
        <Campo
          id="reporte-respuesta"
          tipo="area"
          etiqueta={resuelto ? 'Qué se hizo' : 'Por qué se descarta'}
          ayuda="Opcional. Lo ve quien reportó, en la ficha del activo."
          rows={3}
          maxLength={MAX_TEXTO}
          value={respuesta}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setRespuesta(e.target.value)}
        />
        {cerrar.isError && <Aviso tono="error" titulo="No se cerró">{mensajeDeError(cerrar.error)}</Aviso>}
      </form>
    </Dialogo>
  )
}

function FotoReporte({ reporte }: { reporte: Reporte }) {
  const foto = useFotoReporte(reporte)
  const [abierta, setAbierta] = useState(false)
  if (!reporte.con_foto) return null
  if (foto.error) {
    return (
      <span className="flex size-20 shrink-0 items-center justify-center rounded-lg border text-muted-foreground">
        <ImageOff className="size-5" aria-label="No se pudo cargar la foto" />
      </span>
    )
  }
  if (!foto.url) return <Esqueleto className="size-20 shrink-0 rounded-lg" />
  return (
    <>
      <button type="button" className="shrink-0 self-start overflow-hidden rounded-lg border focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Ver la foto del daño de ${reporte.activo.nombre}`} onClick={() => setAbierta(true)}>
        <img src={foto.url} alt="" className="size-20 object-cover" />
      </button>
      <Dialogo abierto={abierta} onAbiertoChange={setAbierta} titulo={`Daño de ${reporte.activo.nombre}`} ancho="ancho">
        <img src={foto.url} alt={`Daño reportado: ${reporte.descripcion}`} className="max-h-[70vh] w-full rounded-lg object-contain" />
      </Dialogo>
    </>
  )
}

/** Un reporte. `cabecera` es el enlace al activo (bandeja); en la ficha no hace falta. */
export function ReporteItem({ reporte, editable, cabecera }: { reporte: Reporte; editable: boolean; cabecera?: ReactNode }) {
  const [cerrando, setCerrando] = useState<'resuelto' | 'descartado' | null>(null)
  const estado = ESTADO[reporte.estado]
  return (
    <>
      <div className="flex gap-3">
        <FotoReporte reporte={reporte} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {cabecera}
          <p className="text-cuerpo break-words whitespace-pre-line">{reporte.descripcion}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-etiqueta font-normal text-muted-foreground">
            <Insignia tono={estado.tono} icono={null}>
              {estado.texto}
            </Insignia>
            {reporte.creado_por}, {fechaHora.format(new Date(reporte.creado_en))}
            {reporte.canal === 'whatsapp' && ' · por WhatsApp'}
          </p>
          {reporte.atendido_en && (
            <p className="text-etiqueta font-normal break-words whitespace-pre-line text-muted-foreground">
              {reporte.respuesta && <span className="text-foreground">{reporte.respuesta} </span>}
              {reporte.atendido_por}, {fechaHora.format(new Date(reporte.atendido_en))}
            </p>
          )}
          {editable && reporte.estado === 'abierto' && (
            <div className="mt-1 flex flex-wrap gap-separacion">
              <Boton variante="secundario" icono={<Check />} aria-label={`Marcar resuelto el reporte de ${reporte.activo.nombre}`} onClick={() => setCerrando('resuelto')}>
                Resuelto
              </Boton>
              <Boton variante="fantasma" icono={<X />} aria-label={`Descartar el reporte de ${reporte.activo.nombre}`} onClick={() => setCerrando('descartado')}>
                Descartar
              </Boton>
            </div>
          )}
        </div>
      </div>
      {cerrando && <DialogoCerrar reporte={reporte} estado={cerrando} onCerrar={() => setCerrando(null)} />}
    </>
  )
}

const VISIBLES = 3

/** Sección de la ficha: los dos roles reportan y ven en qué va; cierra el admin. */
export function ReportesDelActivo({ activo, puedeReportar, esAdmin }: { activo: Activo; puedeReportar: boolean; esAdmin: boolean }) {
  const consulta = useReportesDeActivo(activo.id)
  const [reportando, setReportando] = useState(false)
  const [todos, setTodos] = useState(false)
  if (consulta.isPending) return <Esqueleto className="h-12 rounded-lg" />
  if (consulta.isError) {
    return (
      <Aviso tono="error" titulo="No se pudo cargar" accion={<Boton variante="secundario" onClick={() => void consulta.refetch()}>Reintentar</Boton>}>
        {mensajeDeError(consulta.error)}
      </Aviso>
    )
  }
  const reportes = consulta.data
  return (
    <div className="flex flex-col gap-3">
      {reportes.length === 0 && <p className="text-cuerpo text-muted-foreground">Ninguno reportado.</p>}
      {reportes.length > 0 && (
        <ul className="flex flex-col gap-3 divide-y [&>li+li]:pt-3">
          {(todos ? reportes : reportes.slice(0, VISIBLES)).map((r) => (
            <li key={r.id}>
              <ReporteItem reporte={r} editable={esAdmin} />
            </li>
          ))}
        </ul>
      )}
      {reportes.length > VISIBLES && !todos && (
        <Boton variante="fantasma" className="self-start px-2.5" onClick={() => setTodos(true)}>
          Ver los {formatEntero(reportes.length)}
        </Boton>
      )}
      {puedeReportar && (
        <Boton variante="secundario" className="self-start" icono={<TriangleAlert />} onClick={() => setReportando(true)}>
          Reportar un daño
        </Boton>
      )}
      {reportando && <DialogoReportar activo={activo} onCerrar={() => setReportando(false)} />}
    </div>
  )
}
