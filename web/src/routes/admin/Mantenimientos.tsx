import { CalendarCheck, CalendarClock, ClipboardCheck } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { FotoConteo } from '@/components/app/FichaConteo'
import { DialogoProgramar, DialogoRegistrar, Vence } from '@/components/app/Mantenimientos'
import { Boton, Campo, Casilla, EncabezadoPagina, Estado, Panel, Pestanas } from '@/components/kit'
import type { Activo } from '@/lib/activos'
import { mensajeDeError } from '@/lib/api/cliente'
import { normalizarBusqueda } from '@/lib/catalogo'
import { formatEntero } from '@/lib/format'
import { nombreVisible } from '@/lib/lugar'
import { formatDia, type Grupo, grupoDe, MAX_ACTIVOS, type PlanConActivo, textoFrecuencia, TIPO, type TipoMantenimiento, useMantenimientos } from '@/lib/mantenimientos'
import { rutaActivo } from '@/lib/rutas'

// Mantenimientos (spec 031, solo admin): qué está vencido, qué viene y qué falta programar.
// Se eligen varios y se programan o registran juntos: el técnico que revisa veinte equipos
// deja un solo informe.

type Pestana = Grupo | 'sin-programar'
type Fila = { id: string; activo: Activo; plan?: PlanConActivo }
const PESTANAS: { valor: Pestana; etiqueta: string }[] = [
  { valor: 'vencidos', etiqueta: 'Vencidos' },
  { valor: 'proximos', etiqueta: 'Próximos 30 días' },
  { valor: 'al-dia', etiqueta: 'Al día' },
  { valor: 'sin-programar', etiqueta: 'Sin programar' },
]
const VACIO: Record<Pestana, { titulo: string; descripcion: string }> = {
  vencidos: { titulo: 'Nada vencido', descripcion: 'Aquí aparecen los que pasen de su fecha.' },
  proximos: { titulo: 'Nada en los próximos 30 días', descripcion: 'Aquí aparecen los que se acercan a su fecha.' },
  'al-dia': { titulo: 'Todavía no hay al día', descripcion: 'Aquí quedan los que tienen más de 30 días por delante.' },
  'sin-programar': { titulo: 'Todos tienen fecha', descripcion: 'No queda ningún activo sin programar.' },
}
const destino = (f: Fila) => ({ id: f.activo.id, nombre: nombreVisible(f.activo) })

function Lista({ filas, pestana }: { filas: Fila[]; pestana: Pestana }) {
  const [filtro, setFiltro] = useState('')
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [registrando, setRegistrando] = useState<{ filas: Fila[]; tipo: TipoMantenimiento } | null>(null)
  const [programando, setProgramando] = useState<Fila[] | null>(null)

  const q = normalizarBusqueda(filtro)
  const encontradas = filas.filter(({ activo: a, plan }) =>
    normalizarBusqueda(`${a.codigo} ${a.nombre} ${a.subtipo ?? ''} ${a.ubicacion.ruta} ${a.categoria.nombre} ${plan ? TIPO[plan.tipo] : ''}`).includes(q),
  )
  // El servidor recibe hasta 100 de una vez: lo mismo que se ve y se puede elegir.
  const visibles = encontradas.slice(0, MAX_ACTIVOS)
  const marcadas = visibles.filter((f) => elegidos.has(f.id))
  const tipos = new Set(marcadas.map((f) => f.plan?.tipo))
  const terminar = () => setElegidos(new Set())
  const elegir = (id: string, v: boolean) =>
    setElegidos((x) => {
      const nuevos = new Set(x)
      if (v) nuevos.add(id)
      else nuevos.delete(id)
      return nuevos
    })

  if (filas.length === 0) return <Estado.Vacio icono={<CalendarCheck />} {...VACIO[pestana]} />

  let accion: ReactNode = null
  if (marcadas.length > 0 && pestana === 'sin-programar') {
    accion = (
      <Boton icono={<CalendarClock />} onClick={() => setProgramando(marcadas)}>
        Programar {formatEntero(marcadas.length)}
      </Boton>
    )
  } else if (tipos.size === 1) {
    accion = (
      <Boton icono={<ClipboardCheck />} onClick={() => setRegistrando({ filas: marcadas, tipo: marcadas[0].plan!.tipo })}>
        Registrar {formatEntero(marcadas.length)}
      </Boton>
    )
  } else if (tipos.size > 1) {
    accion = <p className="self-center text-etiqueta font-normal text-muted-foreground">Elige solo mantenimientos o solo calibraciones.</p>
  }

  return (
    <div className="flex flex-col gap-3">
      <Campo id="filtro-mantenimientos" etiqueta="Buscar en esta lista" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Autoclave, Box 1…" autoComplete="off" className="w-full md:w-72" />
      <Panel relleno={false} className="overflow-visible">
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-separacion border-b py-2 pr-4 pl-2 md:sticky md:top-14 md:z-10 md:rounded-t-xl md:bg-card">
          <Casilla
            etiqueta={marcadas.length > 0 ? `${formatEntero(marcadas.length)} elegidos` : 'Elegir todos'}
            etiquetaVisible
            marcada={marcadas.length === 0 ? false : marcadas.length === visibles.length ? true : 'indeterminate'}
            onMarcadaChange={(v) => setElegidos(v ? new Set(visibles.map((f) => f.id)) : new Set())}
            className="ml-2"
          />
          {accion}
        </div>
        {visibles.length === 0 ? (
          <p className="p-6 text-center text-cuerpo text-muted-foreground">Nada coincide con «{filtro.trim()}».</p>
        ) : (
          <ul className="divide-y">
            {visibles.map((fila) => {
              const { activo, plan } = fila
              const nombre = nombreVisible(activo)
              return (
                <li key={fila.id} className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-2.5 pr-4 pl-2 md:flex md:flex-nowrap">
                  <Casilla etiqueta={`Elegir ${nombre} ${activo.codigo}`} marcada={elegidos.has(fila.id)} onMarcadaChange={(v) => elegir(fila.id, v)} />
                  <FotoConteo fotoId={activo.foto?.id ?? null} className="size-10 rounded-lg md:size-14" />
                  <div className="min-w-0 md:flex-1 md:basis-40">
                    <Link to={rutaActivo(activo.codigo)} className="block text-cuerpo font-medium break-words hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                      {nombre}
                    </Link>
                    <p className="text-etiqueta font-normal break-words text-muted-foreground md:truncate">
                      <span className="font-mono text-foreground">{activo.codigo}</span> · {activo.ubicacion.ruta} · {activo.categoria.nombre}
                    </p>
                  </div>
                  {plan ? (
                    <div className="col-[-2/-1] flex items-center justify-between gap-3 md:col-auto md:w-auto">
                      <div className="flex min-w-0 flex-col items-start gap-1 md:items-end">
                        <Vence dias={plan.dias} />
                        <span className="text-etiqueta font-normal text-muted-foreground">
                          {TIPO[plan.tipo]} · {formatDia(plan.proxima_fecha)} · {textoFrecuencia(plan.cada_meses).toLowerCase()}
                        </span>
                      </div>
                      <Boton variante="secundario" className="shrink-0" aria-label={`Registrar ${TIPO[plan.tipo].toLowerCase()} de ${nombre} ${activo.codigo}`} onClick={() => setRegistrando({ filas: [fila], tipo: plan.tipo })}>
                        Registrar
                      </Boton>
                    </div>
                  ) : (
                    <Boton variante="secundario" className="col-[-2/-1] shrink-0 justify-self-start md:col-auto" aria-label={`Programar ${nombre} ${activo.codigo}`} onClick={() => setProgramando([fila])}>
                      Programar
                    </Boton>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
      {encontradas.length > visibles.length && (
        <p className="text-etiqueta font-normal text-muted-foreground">
          Se muestran los primeros {formatEntero(visibles.length)} de {formatEntero(encontradas.length)}. Usa la búsqueda para llegar a los demás.
        </p>
      )}
      {programando && <DialogoProgramar activos={programando.map(destino)} abierto onAbierto={(v) => !v && setProgramando(null)} onListo={terminar} />}
      {registrando && <DialogoRegistrar activos={registrando.filas.map(destino)} tipo={registrando.tipo} abierto onAbierto={(v) => !v && setRegistrando(null)} onListo={terminar} />}
    </div>
  )
}

function Contenido({ planes, sinProgramar }: { planes: PlanConActivo[]; sinProgramar: Activo[] }) {
  const [params, setParams] = useSearchParams()
  const de = (g: Grupo): Fila[] => planes.filter((p) => grupoDe(p.dias) === g).map((plan) => ({ id: plan.id, activo: plan.activo, plan }))
  const filas: Record<Pestana, Fila[]> = {
    vencidos: de('vencidos'),
    proximos: de('proximos'),
    'al-dia': de('al-dia'),
    'sin-programar': sinProgramar.map((activo) => ({ id: activo.id, activo })),
  }
  // Sin elegir pestaña, abre la primera que tenga algo por hacer.
  const pedida = PESTANAS.find((p) => p.valor === params.get('ver'))?.valor
  const actual = pedida ?? PESTANAS.find((p) => filas[p.valor].length > 0)?.valor ?? 'vencidos'
  return (
    <Pestanas
      etiqueta="Estado del mantenimiento"
      pestanas={PESTANAS.map((p) => ({ ...p, conteo: filas[p.valor].length }))}
      valor={actual}
      onValorChange={(v) => setParams({ ver: v }, { replace: true })}
    >
      <Lista key={actual} filas={filas[actual]} pestana={actual} />
    </Pestanas>
  )
}

export default function MantenimientosPagina() {
  const consulta = useMantenimientos()
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoPagina titulo="Mantenimientos" descripcion="Cuándo le toca mantenimiento o calibración a cada equipo, y el soporte de lo que ya se hizo." />
      {consulta.isPending ? (
        <Estado.Cargando etiqueta="Cargando los mantenimientos" filas={6} />
      ) : consulta.isError ? (
        <Estado.Error descripcion={mensajeDeError(consulta.error)} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : (
        <Contenido planes={consulta.data.planes} sinProgramar={consulta.data.sin_programar} />
      )}
    </div>
  )
}
