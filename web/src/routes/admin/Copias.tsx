import { DatabaseBackup, Download } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'

import { Aviso, Boton, Campo, EncabezadoPagina, Estado, Panel } from '@/components/kit'
import { mensajeDeError } from '@/lib/api/cliente'
import { type ConfiguracionCopias, type Copia, type Copias, formatPeso, useConfigurarCopias, useCopias, useCrearCopia, useDescargarCopia } from '@/lib/copias'
import { entregarConAviso } from '@/lib/descarga'
import { formatEntero } from '@/lib/format'

// Ajustes › Copias de seguridad (spec 030, solo admin). Dice sin rodeos cuándo fue la última,
// qué lleva y dónde queda: una copia que se cree a salvo y no lo está es peor que ninguna.

const fechaHora = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
const FRECUENCIAS = [
  { valor: 'diaria', etiqueta: 'Todos los días' },
  { valor: 'semanal', etiqueta: 'Una vez por semana' },
  { valor: 'apagada', etiqueta: 'No hacer automáticas' },
]
const CANTIDADES = [7, 15, 30, 60, 90]

function Configuracion({ actual }: { actual: ConfiguracionCopias }) {
  const guardar = useConfigurarCopias()
  const [valores, setValores] = useState(actual)
  const igual = valores.frecuencia === actual.frecuencia && valores.conservar === actual.conservar
  const cantidades = [...new Set([...CANTIDADES, actual.conservar])].sort((a, b) => a - b)

  function enviar(e: FormEvent) {
    e.preventDefault()
    guardar.mutate(valores, {
      onSuccess: () => toast.success('Se guardó la configuración de las copias'),
    })
  }

  return (
    <Panel titulo="Copias automáticas" descripcion="Salen de noche. Si el servidor estaba reiniciándose, salen con el primer uso del día.">
      <form onSubmit={enviar} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo
            id="frecuencia"
            tipo="seleccion"
            etiqueta="Cada cuánto"
            opciones={FRECUENCIAS}
            valor={valores.frecuencia}
            onValorChange={(v) => setValores({ ...valores, frecuencia: v as ConfiguracionCopias['frecuencia'] })}
          />
          <Campo
            id="conservar"
            tipo="seleccion"
            etiqueta="Cuántas guardar"
            ayuda="Al llegar a ese número se borra la más vieja."
            opciones={cantidades.map((n) => ({ valor: String(n), etiqueta: `Las últimas ${n}` }))}
            valor={String(valores.conservar)}
            onValorChange={(v) => setValores({ ...valores, conservar: Number(v) })}
            disabled={valores.frecuencia === 'apagada'}
          />
        </div>
        {valores.frecuencia === 'apagada' && <Aviso tono="aviso" titulo="Solo tendrás las copias que hagas a mano." />}
        {guardar.isError && <Aviso tono="error" titulo="No se guardó">{mensajeDeError(guardar.error)}</Aviso>}
        <Boton type="submit" className="self-start" disabled={igual} cargando={guardar.isPending} textoCargando="Guardando…">
          Guardar
        </Boton>
      </form>
    </Panel>
  )
}

function Fila({ copia }: { copia: Copia }) {
  const descargar = useDescargarCopia()
  const cuando = fechaHora.format(new Date(copia.creada_en))

  async function bajar() {
    try {
      await entregarConAviso(await descargar.mutateAsync(copia.id))
    } catch (error) {
      toast.error(mensajeDeError(error))
    }
  }

  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-cuerpo font-medium">{cuando}</p>
        <p className="text-etiqueta font-normal text-muted-foreground">
          {copia.origen === 'automatica' ? 'Automática' : `A mano${copia.creada_por ? `, ${copia.creada_por}` : ''}`} · {formatEntero(copia.activos)}{' '}
          {copia.activos === 1 ? 'activo' : 'activos'} · <span className="whitespace-nowrap">{formatPeso(copia.bytes)}</span>
        </p>
      </div>
      <Boton variante="secundario" icono={<Download />} cargando={descargar.isPending} aria-label={`Descargar la copia del ${cuando}`} onClick={() => void bajar()}>
        Descargar
      </Boton>
    </li>
  )
}

function Contenido({ datos }: { datos: Copias }) {
  const { configuracion, copias } = datos
  return (
    <div className="flex flex-col gap-6">
      {datos.atrasada && (
        <Aviso tono="error" titulo="Las copias automáticas no están saliendo">
          La última es del {fechaHora.format(new Date(copias[0].creada_en))}. Haz una ahora y avisa a quien administra el sistema.
        </Aviso>
      )}
      {!datos.guardada_aparte && (
        <Aviso tono="info" anunciar={false} titulo="Descarga una de vez en cuando">
          Las copias se guardan en el mismo proveedor que la base de datos. Una en tu computador te cubre si se pierde esa cuenta.
        </Aviso>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Panel titulo="Copias guardadas" relleno={false}>
          {copias.length === 0 ? (
            <Estado.Vacio
              icono={<DatabaseBackup />}
              titulo="Todavía no hay copias"
              descripcion={configuracion.frecuencia === 'apagada' ? 'Las automáticas están apagadas. Haz una a mano.' : 'La primera sale sola en unos minutos. También puedes hacerla ya.'}
            />
          ) : (
            <ul className="divide-y">
              {copias.map((c) => (
                <Fila key={c.id} copia={c} />
              ))}
            </ul>
          )}
        </Panel>
        <div className="flex flex-col gap-6">
          <Configuracion key={`${configuracion.frecuencia}-${configuracion.conservar}`} actual={configuracion} />
          <Panel titulo="Qué lleva cada copia">
            <ul className="flex list-disc flex-col gap-1.5 pl-4 text-cuerpo">
              <li>Los activos con sus precios, historial, ubicaciones y categorías, y todos los conteos, mantenimientos y reportes.</li>
              <li>Un Excel con la lista de activos, para abrirlo sin este sistema.</li>
              <li>No lleva los archivos de fotos y soportes ni las contraseñas.</li>
            </ul>
            <p className="mt-3 text-cuerpo text-muted-foreground">Trae precios y correos: guárdala en un lugar seguro. Para restaurarla, pídeselo a quien administra el sistema.</p>
          </Panel>
        </div>
      </div>
    </div>
  )
}

export default function CopiasPagina() {
  const consulta = useCopias()
  const crear = useCrearCopia()

  return (
    <div className="flex flex-col gap-6">
      <EncabezadoPagina
        titulo="Copias de seguridad"
        descripcion="Lo que permite recuperar el inventario si algo sale mal."
        acciones={
          consulta.isSuccess && (
            <Boton
              icono={<DatabaseBackup />}
              cargando={crear.isPending}
              textoCargando="Haciendo la copia…"
              onClick={() =>
                crear.mutate(undefined, {
                  onSuccess: () => toast.success('Copia lista'),
                  onError: (error) => toast.error(mensajeDeError(error)),
                })
              }
            >
              Hacer una copia ahora
            </Boton>
          )
        }
      />
      {consulta.isPending ? (
        <Estado.Cargando etiqueta="Cargando las copias" filas={5} />
      ) : consulta.isError ? (
        <Estado.Error descripcion={mensajeDeError(consulta.error)} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : (
        <Contenido datos={consulta.data} />
      )}
    </div>
  )
}
