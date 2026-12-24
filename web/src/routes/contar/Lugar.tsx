import { CircleAlert, CircleCheck, ClipboardList, Lock, RefreshCw, ScanBarcode, TriangleAlert } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'

import { CountShell } from '@/components/app/CountShell'
import { FichaConteo, FotoConteo, MarcaVisto } from '@/components/app/FichaConteo'
import { Mensaje } from '@/components/app/MensajeConteo'
import { Aviso, Boton, Dialogo, Estado, Panel } from '@/components/kit'
import { useEsEscritorio } from '@/hooks/use-escritorio'
import type { Ubicacion } from '@/lib/api/cliente'
import { mensajeDeError } from '@/lib/api/cliente'
import { rutaDe } from '@/lib/catalogo'
import { guardarSala, rutaLugar, useSalaDeTrabajo } from '@/lib/conteo'
import { formatEntero } from '@/lib/format'
import { type ActivoDeLugar, detalleVisible, type Marca, type Marcas, nombreVisible, type ResultadoEnvio, situacion, textoGuardar, textoVistos, useEnviarVistos, useLugar, useMarcas } from '@/lib/lugar'
import { type SesionConteo, useDetalleSesion, useSesionAbierta } from '@/lib/sesiones'

import { LugarEscritorio } from './LugarEscritorio'

// Contar por lugar (spec 027; diseño «AssetControl - Rediseño del conteo»). La persona se
// para en un lugar, toca lo que ve y guarda todo de una vez, en lugar de abrir y confirmar
// activo por activo. Tocar la foto abre la ficha (datos y novedades).
//
// Reglas que no cambian: nada cuenta hasta que el servidor responde (ADR-002); cada marca
// lleva su id y reintentar no duplica (R2); lo guardado no se edita: cambiarlo es otra
// verificación y cuenta la última (R3); verlo en otro lugar no lo mueve (R6); el contador
// no ve precios (P13). No hay «Marcar todos» a propósito: contar es haberlo visto.

export interface EstadoLugar {
  sesion: SesionConteo
  id: string
  ruta: string
  activos: ActivoDeLugar[]
  ubicaciones: Ubicacion[]
  marcas: Marcas
  marcar: (activoId: string, datos: Partial<Omit<Marca, 'id'>> | null) => void
  porGuardar: number
  /** Vistos en total: guardados y marcados. */
  vistos: number
  enviando: boolean
  guardar: () => void
  aviso: ReactNode
}

function Lista({ lugar, onFicha }: { lugar: EstadoLugar; onFicha: (a: ActivoDeLugar) => void }) {
  return (
    <ul className="-mx-4 divide-y border-y bg-card md:mx-0 md:overflow-hidden md:rounded-xl md:border-x">
      {lugar.activos.map((a) => {
        const marca = lugar.marcas[a.id]
        const s = situacion(a, marca, lugar.id, lugar.ubicaciones)
        const nombre = nombreVisible(a)
        return (
          <li key={a.id} className="flex items-center pl-4">
            <button
              type="button"
              aria-label={`Ver la ficha de ${nombre}, ${a.codigo}`}
              onClick={() => onFicha(a)}
              className="shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <FotoConteo fotoId={a.foto_id} className="size-15 rounded-xl" />
            </button>
            <button
              type="button"
              // Lo ya guardado no se desmarca (la verificación es inmutable): abre su ficha.
              aria-pressed={s.visto}
              disabled={lugar.enviando}
              onClick={() => (a.verificacion && !marca ? onFicha(a) : lugar.marcar(a.id, marca ? null : {}))}
              className="flex min-h-20 min-w-0 flex-1 items-center gap-3 py-2 pr-4 pl-3.5 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-base leading-snug font-medium break-words">{nombre}</span>
                <span className="block truncate text-etiqueta font-normal text-muted-foreground">
                  <span className="font-mono text-foreground">{a.codigo}</span> · {detalleVisible(a)}
                </span>
                {s.novedad && <span className="block truncate text-etiqueta text-warning">{s.texto}</span>}
              </span>
              <MarcaVisto visto={s.visto} novedad={s.novedad} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** Resumen tras guardar: qué faltó, qué quedó con novedad y a dónde seguir. */
function Resumen({ lugar, onVolver }: { lugar: EstadoLugar; onVolver: () => void }) {
  const detalle = useDetalleSesion(lugar.sesion.id)
  // La lista pudo quedar a mitad de camino: el resultado se lee desde arriba.
  useEffect(() => {
    document.documentElement.scrollTop = 0
  }, [])
  const siguiente = (detalle.data?.avance.por_ubicacion ?? []).find((f) => f.pendientes > 0 && f.ubicacion.id !== lugar.id)
  const faltan = lugar.activos.filter((a) => !a.verificacion)
  const novedades = lugar.activos.flatMap((a) => {
    const s = situacion(a, undefined, lugar.id, lugar.ubicaciones)
    return s.novedad ? [{ a, texto: s.texto }] : []
  })
  const fila = (a: ActivoDeLugar, extra?: string) => (
    <li key={a.id} className="flex min-h-fila items-center gap-3 px-4 py-2">
      <FotoConteo fotoId={a.foto_id} className="size-11 rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className="block text-cuerpo font-medium break-words">{nombreVisible(a)}</span>
        <span className="block truncate text-etiqueta font-normal text-muted-foreground">
          <span className="font-mono">{a.codigo}</span>
          {extra && <span className="text-warning"> · {extra}</span>}
        </span>
      </span>
    </li>
  )
  return (
    <CountShell
      titulo={lugar.ruta}
      subtitulo={lugar.sesion.nombre}
      volver="/contar"
      estadoRed="guardado"
      secundaria={
        faltan.length > 0 ? (
          <Boton variante="secundario" onClick={onVolver}>
            Volver a la lista
          </Boton>
        ) : undefined
      }
      principal={
        <Boton asChild tamano="accion">
          {siguiente ? <Link to={rutaLugar(siguiente.ubicacion.id)}>Seguir con {siguiente.ubicacion.ruta}</Link> : <Link to="/contar">Volver al inicio</Link>}
        </Boton>
      }
    >
      <div data-guardado="" role="status" className="-mx-4 -mt-4 flex flex-col gap-1 bg-success px-5 py-6 text-primary-foreground md:mx-0 md:mt-0 md:rounded-xl">
        <span className="flex items-center gap-2 text-cuerpo">
          <CircleCheck className="size-5" aria-hidden="true" />
          Guardado
        </span>
        <h1 className="text-titulo-pagina">
          {formatEntero(lugar.activos.length - faltan.length)} de {textoVistos(lugar.activos.length)}
        </h1>
      </div>
      {lugar.aviso}
      {faltan.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Falta por ver">
          <div>
            <h2 className="text-titulo-seccion">{faltan.length === 1 ? 'Falta 1 por ver' : `Faltan ${formatEntero(faltan.length)} por ver`}</h2>
            <p className="text-etiqueta font-normal text-muted-foreground">Quedan pendientes hasta que alguien los vea.</p>
          </div>
          <Panel relleno={false}>
            <ul className="divide-y">{faltan.map((a) => fila(a))}</ul>
          </Panel>
        </section>
      )}
      {novedades.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Con novedad">
          <h2 className="text-titulo-seccion">Con novedad</h2>
          <Panel relleno={false}>
            <ul className="divide-y">{novedades.map(({ a, texto }) => fila(a, texto))}</ul>
          </Panel>
        </section>
      )}
    </CountShell>
  )
}

function LugarTelefono({ lugar }: { lugar: EstadoLugar }) {
  const [ficha, setFicha] = useState<string | null>(null)
  const abierta = lugar.activos.find((a) => a.id === ficha)
  const marca = abierta && lugar.marcas[abierta.id]
  const vista = abierta && situacion(abierta, marca, lugar.id, lugar.ubicaciones)
  return (
    <CountShell
      titulo={lugar.ruta}
      subtitulo={`${formatEntero(lugar.vistos)} de ${textoVistos(lugar.activos.length)}`}
      volver="/contar"
      estadoRed={lugar.enviando ? 'enviando' : 'en_linea'}
      principal={
        lugar.porGuardar > 0 ? (
          <Boton tamano="accion" cargando={lugar.enviando} textoCargando="Guardando…" onClick={lugar.guardar}>
            {textoGuardar(lugar.porGuardar)}
          </Boton>
        ) : (
          <Boton asChild variante="secundario" tamano="accion">
            <Link to="/contar/escanear">
              <ScanBarcode />
              Contar escaneando
            </Link>
          </Boton>
        )
      }
    >
      <h1 className="sr-only">{lugar.ruta}</h1>
      <p className="text-cuerpo text-muted-foreground">Toca lo que veas. La foto abre la ficha.</p>
      {lugar.aviso}
      <Lista lugar={lugar} onFicha={(a) => setFicha(a.id)} />
      <Dialogo
        abierto={Boolean(abierta)}
        onAbiertoChange={(v) => !v && setFicha(null)}
        titulo={abierta ? nombreVisible(abierta) : ''}
        descripcion={abierta && `${abierta.codigo} · ${vista?.texto}`}
        className="mx-auto max-w-[480px]"
        pie={
          abierta && (
            <>
              {marca && (
                <Boton variante="fantasma" onClick={() => lugar.marcar(abierta.id, null)}>
                  Quitar lo marcado
                </Boton>
              )}
              <Boton
                onClick={() => {
                  if (!vista?.visto) lugar.marcar(abierta.id, {})
                  setFicha(null)
                }}
              >
                {vista?.visto ? 'Listo' : 'Lo vi'}
              </Boton>
            </>
          )
        }
      >
        {abierta && (
          <FichaConteo
            key={abierta.id}
            activo={abierta}
            marca={marca}
            lugarId={lugar.id}
            ubicaciones={lugar.ubicaciones}
            onMarcar={(datos) => lugar.marcar(abierta.id, datos)}
          />
        )}
      </Dialogo>
    </CountShell>
  )
}

function avisoDe({ fallo, rechazados }: ResultadoEnvio, activos: ActivoDeLugar[]): ReactNode {
  if (fallo === 'sin_respuesta') {
    return (
      <Aviso tono="aviso" titulo="No se pudo confirmar todo">
        Lo que sigue por guardar no cuenta todavía. Guarda otra vez: <b>reintentar no duplica.</b>
      </Aviso>
    )
  }
  if (fallo && typeof fallo === 'object') {
    return (
      <Aviso tono="error" titulo="No se guardó">
        {fallo.mensaje}
      </Aviso>
    )
  }
  if (rechazados.length > 0) {
    const nombres = rechazados.map((id) => activos.find((a) => a.id === id)).flatMap((a) => (a ? [`${nombreVisible(a)} (${a.codigo})`] : []))
    return (
      <Aviso tono="aviso" titulo="Algunos no se guardaron">
        {nombres.join(', ')}: el activo ya no está vigente. Avísale al administrador si lo ves.
      </Aviso>
    )
  }
  return null
}

function Contando({ sesion, id, ruta, activos, ubicaciones }: { sesion: SesionConteo; id: string; ruta: string; activos: ActivoDeLugar[]; ubicaciones: Ubicacion[] }) {
  const escritorio = useEsEscritorio()
  const { marcas: todas, marcar, soltar } = useMarcas(sesion.id, id)
  const enviar = useEnviarVistos(sesion.id, id)
  const [enviando, setEnviando] = useState(false)
  const [ultimo, setUltimo] = useState<ResultadoEnvio | null>(null)
  const [resumen, setResumen] = useState(false)

  // Una marca que el servidor ya tiene (la respuesta se perdió) no está por guardar; la de
  // un activo que ya no es de este lugar no se puede ver ni quitar: no se envía.
  const marcas: Marcas = Object.fromEntries(
    activos.flatMap((a) => (todas[a.id] && todas[a.id].id !== a.verificacion?.id ? [[a.id, todas[a.id]]] : [])),
  )
  const porGuardar = Object.keys(marcas).length

  async function guardar() {
    if (enviando || porGuardar === 0) return
    setEnviando(true)
    const resultado = await enviar(marcas)
    soltar([...resultado.guardados, ...resultado.rechazados], marcas)
    setUltimo(resultado)
    setEnviando(false)
    if (!resultado.fallo) setResumen(true)
  }

  if (ultimo?.fallo === 'sesion_cerrada') {
    return (
      <CountShell
        titulo={ruta}
        subtitulo={sesion.nombre}
        volver="/contar"
        estadoRed="en_linea"
        principal={
          <Boton asChild tamano="accion">
            <Link to="/contar">Volver al inicio</Link>
          </Boton>
        }
      >
        <Mensaje tono="peligro" icono={<Lock />} titulo="La sesión se cerró">
          <p>
            El administrador cerró {sesion.nombre}. {porGuardar === 1 ? '1 activo' : `${formatEntero(porGuardar)} activos`} <b>no se guardaron</b>.
          </p>
        </Mensaje>
      </CountShell>
    )
  }

  const lugar: EstadoLugar = {
    sesion,
    id,
    ruta,
    activos,
    ubicaciones,
    marcas,
    marcar,
    porGuardar,
    vistos: activos.filter((a) => a.verificacion || marcas[a.id]).length,
    enviando,
    guardar: () => void guardar(),
    aviso: ultimo && avisoDe(ultimo, activos),
  }
  if (escritorio) return <LugarEscritorio lugar={lugar} />
  return resumen ? <Resumen lugar={lugar} onVolver={() => setResumen(false)} /> : <LugarTelefono lugar={lugar} />
}

function PantallaLugar({ id }: { id: string }) {
  const sesion = useSesionAbierta()
  const { ubicaciones } = useSalaDeTrabajo()
  const consulta = useLugar(sesion.data?.id, id)
  const lista = ubicaciones.data ?? []
  const contable = lista.some((u) => u.id === id && u.activa && u.tipo !== 'sede')
  // El lugar que se cuenta es la sala de trabajo: el escáner y «Verificar» la usan (Q4).
  useEffect(() => {
    if (contable) guardarSala(id)
  }, [contable, id])

  const shell = { titulo: rutaDe(lista, id) || 'Contar', subtitulo: sesion.data?.nombre, volver: '/contar', estadoRed: 'en_linea' as const }
  if (sesion.isSuccess && !sesion.data) {
    return (
      <CountShell {...shell}>
        <Estado.Vacio icono={<ClipboardList />} titulo="No hay una sesión abierta" descripcion="Se puede contar cuando el administrador abre una." />
      </CountShell>
    )
  }
  const error = sesion.error ?? consulta.error ?? ubicaciones.error
  if (error && !consulta.data) {
    return (
      <CountShell {...shell}>
        <Mensaje
          tono="peligro"
          icono={<CircleAlert />}
          titulo="No se pudo cargar el lugar"
          accion={
            <Boton
              variante="secundario"
              icono={<RefreshCw />}
              onClick={() => {
                if (sesion.isError) void sesion.refetch()
                if (consulta.isError) void consulta.refetch()
                if (ubicaciones.isError) void ubicaciones.refetch()
              }}
            >
              Reintentar
            </Boton>
          }
        >
          <p>{mensajeDeError(error)}</p>
        </Mensaje>
      </CountShell>
    )
  }
  if (!sesion.data || !consulta.data || !ubicaciones.data) {
    return (
      <CountShell {...shell}>
        <Estado.Cargando etiqueta="Cargando el lugar" filas={6} />
      </CountShell>
    )
  }
  const { ubicacion, activos } = consulta.data
  return <Contando sesion={sesion.data} id={id} ruta={ubicacion.ruta} activos={activos} ubicaciones={lista} />
}

export default function Lugar() {
  const { id = '' } = useParams()
  // Otro lugar es otro borrador y otro envío (key).
  return <PantallaLugar key={id} id={id} />
}

/** /contar/lugar: al lugar donde se estaba contando o al primero con pendientes. */
export function LugarSiguiente() {
  const escritorio = useEsEscritorio()
  const navigate = useNavigate()
  const sesion = useSesionAbierta()
  const { sala, ubicaciones } = useSalaDeTrabajo()
  const detalle = useDetalleSesion(sesion.data?.id)
  const filas = detalle.data?.avance.por_ubicacion ?? []
  const destino = sala ?? (filas.find((f) => f.pendientes > 0) ?? filas[0])?.ubicacion.id
  if (!escritorio) return <Navigate to="/contar" replace />
  if (sesion.isSuccess && ubicaciones.isSuccess && (sala || detalle.isSuccess) && destino) return <Navigate to={rutaLugar(destino)} replace />
  const error = sesion.error ?? ubicaciones.error ?? detalle.error
  const vacio = sesion.isSuccess && (!sesion.data || (detalle.isSuccess && ubicaciones.isSuccess))
  return (
    <CountShell titulo="Contar" volver="/app" estadoRed="en_linea">
      {error ? (
        <Estado.Error descripcion={mensajeDeError(error)} onReintentar={() => navigate(0)} />
      ) : vacio ? (
        <Estado.Vacio
          icono={sesion.data ? <TriangleAlert /> : <ClipboardList />}
          titulo={sesion.data ? 'Aún no hay activos por contar' : 'No hay una sesión abierta'}
          descripcion={sesion.data ? 'Registra activos y vuelve a contar.' : 'Mientras tanto puedes consultar un activo por su código.'}
          accion={
            <Boton asChild variante="secundario">
              <Link to="/contar/escanear">Consultar un activo</Link>
            </Boton>
          }
        />
      ) : (
        <Estado.Cargando etiqueta="Buscando el lugar" filas={4} />
      )}
    </CountShell>
  )
}


