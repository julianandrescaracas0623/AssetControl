import { CircleCheck, Inbox } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'

import { EstadoActivoBadge } from '@/components/app/EstadoActivoBadge'
import { ReporteItem } from '@/components/app/Reportes'
import { EncabezadoPagina, Estado, Panel, Pestanas } from '@/components/kit'
import { mensajeDeError } from '@/lib/api/cliente'
import { type GrupoReportes, useReportes } from '@/lib/reportes'
import { rutaActivo } from '@/lib/rutas'

// Bandeja de reportes de daño (spec 032, solo admin). Reportar se hace desde la ficha.

const TOPE = 100

export default function ReportesPagina() {
  const [params, setParams] = useSearchParams()
  const grupo: GrupoReportes = params.get('ver') === 'cerrados' ? 'cerrados' : 'abiertos'
  const consulta = useReportes(grupo)
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoPagina titulo="Daños reportados" descripcion="Lo que el equipo avisa desde la ficha de cada activo." />
      <Pestanas
        etiqueta="Estado del reporte"
        pestanas={[
          { valor: 'abiertos', etiqueta: 'Por atender', conteo: consulta.data?.abiertos },
          { valor: 'cerrados', etiqueta: 'Cerrados' },
        ]}
        valor={grupo}
        onValorChange={(v) => setParams({ ver: v }, { replace: true })}
      >
        {consulta.isPending ? (
          <Estado.Cargando etiqueta="Cargando los reportes" filas={4} />
        ) : consulta.isError ? (
          <Estado.Error descripcion={mensajeDeError(consulta.error)} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
        ) : consulta.data.reportes.length === 0 ? (
          grupo === 'abiertos' ? (
            <Estado.Vacio icono={<CircleCheck />} titulo="Nada por atender" descripcion="Para avisar de un daño, abre la ficha del activo y usa «Reportar un daño»." />
          ) : (
            <Estado.Vacio icono={<Inbox />} titulo="Todavía no hay cerrados" descripcion="Aquí quedan los resueltos y los descartados." />
          )
        ) : (
          <div className="flex flex-col gap-3">
            <Panel relleno={false}>
              <ul className="divide-y">
                {consulta.data.reportes.map((r) => (
                  <li key={r.id} className="p-4">
                    <ReporteItem
                      reporte={r}
                      editable
                      cabecera={
                        <div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Link to={rutaActivo(r.activo.codigo)} className="text-cuerpo font-medium break-words hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                              {r.activo.nombre}
                            </Link>
                            {r.activo.estado !== 'activo' && <EstadoActivoBadge estado={r.activo.estado} />}
                          </div>
                          <p className="text-etiqueta font-normal text-muted-foreground">
                            <span className="font-mono text-foreground">{r.activo.codigo}</span> · {r.activo.ubicacion}
                          </p>
                        </div>
                      }
                    />
                  </li>
                ))}
              </ul>
            </Panel>
            {consulta.data.reportes.length === TOPE && <p className="text-etiqueta font-normal text-muted-foreground">Se muestran los {TOPE} más nuevos.</p>}
          </div>
        )}
      </Pestanas>
    </div>
  )
}
