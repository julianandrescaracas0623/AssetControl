import { Archive, ArchiveRestore, Download, Eye, FilterX, MapPin, MoreHorizontal, Pencil, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'

import { EditarActivo } from '@/components/app/EditarActivo'
import { EstadoActivoBadge } from '@/components/app/EstadoActivoBadge'
import { LocationPicker } from '@/components/app/LocationPicker'
import { Boton, type ColumnaTabla, EncabezadoPagina, Filtro, Menu, type OpcionMenu, type OrdenTabla, Pestanas, TablaDatos } from '@/components/kit'
import { useIsMobile } from '@/hooks/use-mobile'
import { type Activo, useBuscarActivos, useExportarActivos } from '@/lib/activos'
import { mensajeDeError } from '@/lib/api/cliente'
import { useCategorias, useUbicaciones } from '@/lib/catalogo'
import { formatCOP, formatEntero } from '@/lib/format'
import { entregarConAviso } from '@/lib/descarga'
import { rutaActivo, rutaApp } from '@/lib/rutas'
import { useRol } from '@/lib/sesion'

// Activos (docs/08 §4.3, §7.7; spec 004, T9): búsqueda por código, nombre o serial,
// filtro por estado y paginación en el servidor (25 por página). Spec 005, T8: el menú
// de cada fila abre la ficha con la acción (mover, dar de baja o reactivar) y la lista
// filtra por ubicación (`?ubicacion=`; llega desde el aviso "tiene activos"). «Editar»
// no sale de la lista: abre el formulario encima (spec 021, C2, abajo).
// Spec 016, T8 (R2, R5): presentación con el kit. Pestañas de estado subrayadas, la
// TablaDatos con la búsqueda en su barra, menú ⋯ del kit y, por debajo de md, una tarjeta
// por activo. En escritorio el filtro de ubicación va en el encabezado de su columna; en
// el teléfono, en la barra. En los dos es el LocationPicker (con buscador): el Filtro del
// kit no busca y las salas pueden ser muchas (Deuda T3 g). Mismas llamadas, mismos
// filtros (los aplica el servidor) y mismos textos.
// Spec 020, T4 (R5): la misma lista para el contador, sin precio (ni columna, ni cifra en
// la tarjeta), sin «Exportar» y con el menú de la fila limitado a ver y editar. El
// servidor ya no le envía el precio ni le deja exportar, mover o dar de baja.
// Spec 021: orden por Código, Nombre y Precio (admin). En escritorio, categoría,
// ubicación y estado se filtran desde el encabezado de la columna (el mismo icono
// chico que la flecha de orden); la barra no repite esos controles. En el teléfono,
// donde no hay encabezados, categoría y ubicación siguen en la barra y el estado en
// las pestañas. «Editar» abre el formulario sobre la lista: al guardar se avisa y
// se sigue en la misma vista.
// Spec 021, C2 (R16): «Editar», en el ⋯ de la fila o de la tarjeta, abre EditarActivo
// encima con la fila (su row_version y, al admin, su precio). Abrir y cerrar no toca la URL
// ni la página. El diálogo queda montado al cerrarse para que una respuesta en vuelo aún
// avise (H3), y el foco vuelve al ⋯ que lo abrió (H4). Si al guardar la página se queda
// sin filas (la fila dejó de coincidir y era la única), salta a la última página según el total (H1).
// Spec 021, C3 (R17): en escritorio la tabla conserva sus encabezados (orden y filtros) al
// cargar, sin filas y con error (`encabezadoFijo`): elegir un filtro no cierra su panel
// por desmontarse ni deja el foco en <body>.

type Pestaña = 'todos' | Activo['estado']

const PESTANAS: { valor: Pestaña; etiqueta: string }[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'activo', etiqueta: 'Activos' },
  { valor: 'en_reparacion', etiqueta: 'En reparación' },
  { valor: 'dado_de_baja', etiqueta: 'Dados de baja' },
]

type CampoOrden = 'codigo' | 'nombre' | 'precio'

const OPCIONES_ORDEN = [
  { valor: 'recientes', etiqueta: 'Más recientes' },
  { valor: 'codigo:asc', etiqueta: 'Código menor a mayor' },
  { valor: 'codigo:desc', etiqueta: 'Código mayor a menor' },
  { valor: 'nombre:asc', etiqueta: 'Nombre A–Z' },
  { valor: 'nombre:desc', etiqueta: 'Nombre Z–A' },
]
const OPCIONES_ORDEN_PRECIO = [
  { valor: 'precio:asc', etiqueta: 'Precio menor a mayor' },
  { valor: 'precio:desc', etiqueta: 'Precio mayor a menor' },
]

function pestañaDe(estado: string | null): Pestaña {
  return estado === 'activo' || estado === 'en_reparacion' || estado === 'dado_de_baja' ? estado : 'todos'
}

function campoOrden(valor: string | null): CampoOrden | undefined {
  return valor === 'codigo' || valor === 'nombre' || valor === 'precio' ? valor : undefined
}

function dirOrden(valor: string | null): 'asc' | 'desc' | undefined {
  return valor === 'asc' || valor === 'desc' ? valor : undefined
}

const ficha = (a: Activo) => rutaActivo(a.codigo)

const OPCIONES_ESTADO = [
  { valor: 'activo', etiqueta: 'Activos' },
  { valor: 'en_reparacion', etiqueta: 'En reparación' },
  { valor: 'dado_de_baja', etiqueta: 'Dados de baja' },
]

function opcionesDe(activo: Activo, esAdmin: boolean, alEditar: (activo: Activo) => void): OpcionMenu[] {
  const ver: OpcionMenu = { etiqueta: 'Ver ficha', icono: <Eye />, href: ficha(activo) }
  if (activo.estado === 'dado_de_baja') {
    return esAdmin ? [ver, { etiqueta: 'Reactivar', icono: <ArchiveRestore />, href: `${ficha(activo)}?accion=reactivar` }] : [ver]
  }
  const editar: OpcionMenu = { etiqueta: 'Editar', icono: <Pencil />, alElegir: () => alEditar(activo) }
  if (!esAdmin) return [ver, editar]
  return [
    ver,
    editar,
    { etiqueta: 'Mover', icono: <MapPin />, href: `${ficha(activo)}?accion=mover` },
    { etiqueta: 'Dar de baja', icono: <Archive />, href: `${ficha(activo)}?accion=baja`, peligro: true, separadorAntes: true },
  ]
}

/** El ⋯ de un activo en la página, para devolverle el foco al cerrar «Editar» (H4). */
const ACCIONES_DE = 'data-acciones-de'

function AccionesFila({ activo, esAdmin, onEditar }: { activo: Activo; esAdmin: boolean; onEditar: (activo: Activo) => void }) {
  return (
    <Menu
      rotulo={activo.codigo}
      opciones={opcionesDe(activo, esAdmin, onEditar)}
      disparador={
        <Boton
          data-acciones-de={activo.id}
          variante="fantasma"
          soloIcono
          icono={<MoreHorizontal />}
          aria-label={`Acciones de ${activo.nombre} (${activo.codigo})`}
          className="text-muted-foreground hover:text-foreground"
        />
      }
    />
  )
}

/** Tarjeta del teléfono: nombre (enlace a la ficha), código · categoría · ubicación, estado y precio (solo admin). */
function TarjetaActivo({ activo: a, esAdmin }: { activo: Activo; esAdmin: boolean }) {
  return (
    <Link
      to={ficha(a)}
      className="-m-1 flex min-w-0 flex-col gap-1.5 rounded-lg p-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      <span className="text-cuerpo font-medium break-words">{a.nombre}</span>
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-etiqueta font-normal text-muted-foreground">
        <span className="font-mono text-foreground">{a.codigo}</span>· {a.categoria.nombre} · <span className="min-w-0 break-words">{a.ubicacion.ruta}</span>
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <EstadoActivoBadge estado={a.estado} />
        {esAdmin && a.precio_compra && <span className="text-cuerpo font-medium tabular-nums">{formatCOP(a.precio_compra)}</span>}
      </span>
    </Link>
  )
}

/**
 * Subtítulo con el total (spec 021, R15). Mientras carga conserva la misma forma y el
 * mismo alto: la cifra cede su sitio a una barra tenue, sin el total de otra consulta.
 * Lo visible queda oculto al lector, que oye «Cargando el total» (C3, menor d).
 */
function Subtitulo({ total, filtrando }: { total: number | undefined; filtrando: boolean }) {
  const resto = `${filtrando ? 'encontrados' : 'registrados'} · una fila por unidad física`
  if (total !== undefined) return <span>{`${formatEntero(total)} ${resto}`}</span>
  return (
    <span>
      <span aria-hidden="true">
        <span className="inline-block h-[0.85em] w-7 rounded-sm bg-muted-foreground/20 align-[-0.05em] motion-safe:animate-pulse" /> {resto}
      </span>
      <span className="sr-only">Cargando el total</span>
    </span>
  )
}

function useRetrasado(valor: string, ms = 300) {
  const [retrasado, setRetrasado] = useState(valor)
  useEffect(() => {
    const reloj = setTimeout(() => setRetrasado(valor), ms)
    return () => clearTimeout(reloj)
  }, [valor, ms])
  return retrasado
}

export default function Activos() {
  const esAdmin = useRol() === 'admin'
  const movil = useIsMobile()
  const [params, setParams] = useSearchParams()
  // La pestaña sale de la URL (no de un estado inicial) para que atrás y adelante coincidan.
  const pestaña = pestañaDe(params.get('estado'))
  const ubicacion = params.get('ubicacion') ?? ''
  const categoria = params.get('categoria') ?? ''
  const orden = campoOrden(params.get('orden'))
  const dir = dirOrden(params.get('dir'))
  const [texto, setTexto] = useState('')
  const [pagina, setPagina] = useState(1)
  // El activo en edición se conserva al cerrar (H3): `editarAbierto` decide si se ve.
  const [editando, setEditando] = useState<Activo | null>(null)
  const [editarAbierto, setEditarAbierto] = useState(false)
  const ubicaciones = useUbicaciones()
  const categorias = useCategorias()
  const q = useRetrasado(texto.trim())
  // Spec 021 R14: el texto se retrasa 300 ms. Si al teclear se pone página 1 en el acto,
  // se pide la página 1 de la consulta vieja (y, si está en caché, se pinta). Mientras q
  // no cambia, se conserva la página; al cambiar q, esa consulta nueva sale en página 1.
  // Es estado derivado: la q de la página se ajusta durante el render (como `antes` en
  // EditarActivo), así React repite el render antes de pintar y nunca pide la página 1
  // de la q vieja ni la página 2 de la nueva.
  const [qDeLaPagina, setQDeLaPagina] = useState(q)
  if (qDeLaPagina !== q) {
    setQDeLaPagina(q)
    setPagina(1)
  }
  const paginaConsulta = qDeLaPagina !== q ? 1 : pagina
  // Sin placeholder: al cambiar la clave, si no está en caché, no se pintan las filas anteriores.
  const busqueda = useBuscarActivos(
    {
      q: q || undefined,
      estado: pestaña === 'todos' ? undefined : pestaña,
      ubicacion_id: ubicacion || undefined,
      categoria_id: categoria || undefined,
      pagina: paginaConsulta,
      ...(orden ? { orden, dir: dir ?? 'asc' } : {}),
    },
    true,
    { conservarAnterior: false },
  )

  // Al escribir la URL, el estado sale de la pestaña actual para no dejar uno viejo.
  // El orden por defecto no escribe orden ni dir. La búsqueda y la página no van en la URL.
  function escribir(cambios: Partial<Record<'orden' | 'dir' | 'categoria' | 'ubicacion' | 'estado', string | null>>) {
    setParams(
      (prev) => {
        const siguiente = new URLSearchParams(prev)
        for (const [clave, valor] of Object.entries(cambios)) {
          if (valor) siguiente.set(clave, valor)
          else siguiente.delete(clave)
        }
        if (!('estado' in cambios)) {
          const tab = pestañaDe(prev.get('estado'))
          if (tab === 'todos') siguiente.delete('estado')
          else siguiente.set('estado', tab)
        }
        return siguiente
      },
      { replace: true },
    )
    setPagina(1)
  }

  // Spec 015, T4 (R1): el archivo lleva los mismos filtros que la lista (sin la página)
  // y, si hay orden, el mismo orden. Lo arma el servidor, que también decide quién puede.
  const exportar = useExportarActivos()
  function exportarLista() {
    exportar.mutate(
      {
        q: q || undefined,
        estado: pestaña === 'todos' ? undefined : pestaña,
        ubicacion_id: ubicacion || undefined,
        categoria_id: categoria || undefined,
        ...(orden ? { orden, dir: dir ?? 'asc' } : {}),
      },
      {
        onSuccess: (archivo) => void entregarConAviso(archivo),
        onError: (error) => toast.error(`No se pudo exportar: ${mensajeDeError(error)}`),
      },
    )
  }

  // Spec 015, T4 (R2): doble clic o Enter en la fila abre la ficha. Lo que nace en un
  // enlace, un botón o el menú de acciones (portal) no la abre: lo resuelve TablaDatos.
  const navigate = useNavigate()

  function limpiar() {
    setTexto('')
    setPagina(1)
    setParams(new URLSearchParams(), { replace: true })
  }

  function cambiarOrden(siguiente: OrdenTabla) {
    const campo = campoOrden(siguiente.columna)
    if (!campo) return
    escribir({ orden: campo, dir: siguiente.direccion })
  }

  function elegirOrdenMovil(seleccion: string[]) {
    const valor = seleccion[0]
    if (!valor || valor === 'recientes') escribir({ orden: null, dir: null })
    else {
      const [campo, direccion] = valor.split(':')
      const conocido = campoOrden(campo)
      if (conocido) escribir({ orden: conocido, dir: direccion === 'desc' ? 'desc' : 'asc' })
    }
  }

  const datos = busqueda.data
  // H1: una página mayor que 1 sin filas pero con total (p. ej. se guardó la única fila y
  // dejó de coincidir) salta a la última página según el total. Estado derivado, como `q`.
  // Solo hacia atrás: el servidor cuenta y lee en sentencias separadas, así que una página
  // vacía puede seguir siendo la última según el total; reponerla sería un bucle de render.
  if (datos && datos.activos.length === 0 && datos.total > 0 && datos.pagina > 1 && datos.pagina === paginaConsulta) {
    const ultima = Math.max(1, Math.ceil(datos.total / datos.por_pagina))
    if (ultima < datos.pagina) setPagina(ultima)
  }
  const activos = datos?.activos ?? []
  const desde = datos && datos.total > 0 ? (datos.pagina - 1) * datos.por_pagina + 1 : 0
  const hasta = datos ? desde + activos.length - (activos.length > 0 ? 1 : 0) : 0
  const hayMas = datos ? datos.pagina * datos.por_pagina < datos.total : false
  // El conteo del encabezado trata la pestaña como filtro. El vacío de «Nada coincide»
  // no: un orden distinto, solo, no lo dispara (spec 021).
  const filtrando = q !== '' || pestaña !== 'todos' || ubicacion !== '' || categoria !== ''
  const hayCoincidenciaVacia = q !== '' || ubicacion !== '' || categoria !== ''
  const hayFiltrosActivos = filtrando || Boolean(orden)
  const ordenTabla: OrdenTabla | undefined = orden ? { columna: orden, direccion: dir ?? 'asc' } : undefined
  // Un orden que el rol no tiene entre sus opciones (el contador con ?orden=precio) marca
  // «Más recientes»; la lista sigue mostrando el 400 del servidor.
  const opcionesOrden = esAdmin ? [...OPCIONES_ORDEN, ...OPCIONES_ORDEN_PRECIO] : OPCIONES_ORDEN
  const ordenPedido = orden ? `${orden}:${dir ?? 'asc'}` : 'recientes'
  const valorOrden = opcionesOrden.some((o) => o.valor === ordenPedido) ? ordenPedido : 'recientes'

  const columnas: ColumnaTabla<Activo>[] = [
    { id: 'codigo', encabezado: 'Código', tipo: 'codigo', ordenable: true, celda: (a) => a.codigo },
    {
      id: 'nombre',
      encabezado: 'Nombre',
      ordenable: true,
      principal: true,
      clase: 'min-w-48 whitespace-normal',
      celda: (a) => (
        <Link
          to={ficha(a)}
          className="rounded-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {a.nombre}
        </Link>
      ),
    },
    {
      id: 'categoria',
      encabezado: 'Categoría',
      filtro: (
        <Filtro
          apariencia="encabezado"
          etiqueta="Categoría"
          unica
          opciones={(categorias.data ?? []).map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
          seleccion={categoria ? [categoria] : []}
          onSeleccionChange={(seleccion) => escribir({ categoria: seleccion[0] ?? null })}
        />
      ),
      celda: (a) => a.categoria.nombre,
    },
    {
      id: 'ubicacion',
      encabezado: 'Ubicación',
      clase: 'min-w-40 whitespace-normal text-muted-foreground',
      filtro: (
        <LocationPicker
          apariencia="encabezado"
          ubicaciones={ubicaciones.data ?? []}
          valor={ubicacion || undefined}
          cargando={ubicaciones.isPending}
          onChange={(id) => escribir({ ubicacion: id || null })}
          nombre="Filtrar por ubicación"
        />
      ),
      celda: (a) => a.ubicacion.ruta,
    },
    {
      id: 'estado',
      encabezado: 'Estado',
      filtro: (
        <Filtro
          apariencia="encabezado"
          etiqueta="Estado"
          unica
          opciones={OPCIONES_ESTADO}
          seleccion={pestaña === 'todos' ? [] : [pestaña]}
          onSeleccionChange={(seleccion) => escribir({ estado: seleccion[0] ?? null })}
        />
      ),
      celda: (a) => <EstadoActivoBadge estado={a.estado} />,
    },
    // El contador no tiene columna de precio: ni rótulo ni hueco (spec 020, R5).
    ...(esAdmin
      ? [{ id: 'precio', encabezado: 'Precio de compra', tipo: 'cifra', ordenable: true, celda: (a) => (a.precio_compra ? formatCOP(a.precio_compra) : '—') } satisfies ColumnaTabla<Activo>]
      : []),
  ]

  // En el teléfono no hay encabezados: categoría y ubicación viven en la barra.
  // En escritorio están en la columna, así que la barra no los repite.
  const filtros = movil ? (
    <>
      {/* Sin pie «Limpiar»: equivale a «Más recientes», que ya es una opción (C1, b). */}
      <Filtro
        etiqueta="Orden"
        unica
        sinLimpiar
        opciones={opcionesOrden}
        seleccion={[valorOrden]}
        onSeleccionChange={elegirOrdenMovil}
      />
      <Filtro
        etiqueta="Categoría"
        unica
        opciones={(categorias.data ?? []).map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
        seleccion={categoria ? [categoria] : []}
        onSeleccionChange={(seleccion) => escribir({ categoria: seleccion[0] ?? null })}
      />
      <div className="w-full">
        <LocationPicker
          id="filtro-ubicacion"
          ubicaciones={ubicaciones.data ?? []}
          valor={ubicacion || undefined}
          cargando={ubicaciones.isPending}
          onChange={(id) => escribir({ ubicacion: id || null })}
          etiqueta="Todas las ubicaciones"
          nombre="Filtrar por ubicación"
          className="h-control bg-card"
        />
      </div>
    </>
  ) : undefined

  const vacioCoincidencia = {
    titulo: 'Nada coincide',
    descripcion: 'Prueba con otro código, nombre, serial, estado, categoría o ubicación.',
    accion: (
      <Boton variante="secundario" icono={<FilterX />} onClick={limpiar}>
        Limpiar filtros
      </Boton>
    ),
  }
  const vacio =
    hayCoincidenciaVacia
      ? vacioCoincidencia
      : pestaña === 'activo'
        ? {
            titulo: 'No hay activos en uso',
            descripcion: 'Los que estén en reparación o dados de baja están en las otras pestañas.',
          }
        : pestaña === 'en_reparacion'
          ? {
              titulo: 'No hay activos en reparación',
              descripcion: 'Cuando uno pase a reparación, aparecerá aquí.',
            }
          : pestaña === 'dado_de_baja'
            ? {
                titulo: 'No hay activos dados de baja',
                descripcion: 'Los activos que des de baja aparecerán aquí.',
              }
            : {
                titulo: 'Aún no hay activos',
                descripcion: 'Escanea un sticker para crear el primero.',
                accion: (
                  <>
                    <Boton asChild variante="secundario">
                      <Link to={rutaApp('activos/nuevo')}>Registrar activo</Link>
                    </Boton>
                    <Boton asChild variante="secundario">
                      <Link to="/contar/escanear">Ir a escanear</Link>
                    </Boton>
                  </>
                ),
              }

  return (
    <div className="flex flex-col gap-6">
      <EncabezadoPagina
        titulo="Activos"
        descripcion={busqueda.isError && !datos ? 'Una fila por unidad física' : <Subtitulo total={datos?.total} filtrando={filtrando} />}
        claseAcciones="max-sm:w-full max-sm:[&>*]:flex-1"
        acciones={
          <>
            {esAdmin && (
              <Boton variante="secundario" icono={<Download />} cargando={exportar.isPending} textoCargando="Exportando…" onClick={exportarLista}>
                Exportar
              </Boton>
            )}
            <Boton asChild>
              <Link to={rutaApp('activos/nuevo')}>
                <Plus aria-hidden="true" />
                Registrar activo
              </Link>
            </Boton>
          </>
        }
      />
      <Pestanas
        etiqueta="Filtrar por estado"
        pestanas={PESTANAS}
        valor={pestaña}
        onValorChange={(v) => escribir({ estado: v === 'todos' ? null : v })}
        className="gap-4"
      >
        <TablaDatos<Activo>
          etiqueta="Activos"
          columnas={columnas}
          filas={busqueda.isPending || busqueda.isError ? undefined : activos}
          claveFila={(a) => a.id}
          cargando={busqueda.isPending}
          encabezadoFijo
          orden={ordenTabla}
          onOrdenChange={cambiarOrden}
          error={
            busqueda.isError
              ? { titulo: 'No se pudieron cargar los activos', descripcion: mensajeDeError(busqueda.error), onReintentar: () => void busqueda.refetch(), reintentando: busqueda.isFetching }
              : null
          }
          vacio={vacio}
          onAbrirFila={(a) => void navigate(ficha(a))}
          accionesFila={(a) => (
            <AccionesFila
              activo={a}
              esAdmin={esAdmin}
              onEditar={(activo) => {
                setEditando(activo)
                setEditarAbierto(true)
              }}
            />
          )}
          tarjeta={(a) => <TarjetaActivo activo={a} esAdmin={esAdmin} />}
          barra={{
            busqueda: {
              valor: texto,
              onCambio: (v) => setTexto(v),
              etiqueta: 'Buscar activos',
              placeholder: 'Código, nombre o serial',
              maxLength: 120,
            },
            filtros,
            // Sin resultados de una búsqueda, «Limpiar filtros» ya está en el vacío: no se repite.
            // En reparación y Dados de baja sí lo dejan en la barra aunque no haya filas:
            // si no, la tabla desaparece y no hay forma de volver a Todos.
            hayFiltros:
              (hayFiltrosActivos && activos.length > 0 && !busqueda.isPending) ||
              ((pestaña === 'en_reparacion' || pestaña === 'dado_de_baja') && !hayCoincidenciaVacia && !busqueda.isError),
            onLimpiar: limpiar,
          }}
          paginacion={
            datos
              ? {
                  desde,
                  hasta,
                  total: datos.total,
                  hayAnterior: paginaConsulta > 1,
                  haySiguiente: hayMas,
                  onAnterior: () => setPagina((p) => p - 1),
                  onSiguiente: () => setPagina((p) => p + 1),
                  ocupado: busqueda.isFetching,
                }
              : undefined
          }
        />
      </Pestanas>
      {editando && (
        <EditarActivo
          activo={editando}
          abierto={editarAbierto}
          onAbierto={setEditarAbierto}
          // H4: el diálogo se abre desde una opción del menú, que ya no existe al cerrar. Se
          // busca el ⋯ de esa fila (el de ahora, aunque la lista se haya vuelto a pedir); si
          // la fila ya no está en la página, Radix decide.
          onCloseAutoFocus={(evento) => {
            const boton = document.querySelector<HTMLElement>(`[${ACCIONES_DE}="${CSS.escape(editando.id)}"]`)
            if (!boton) return
            evento.preventDefault()
            boton.focus()
          }}
          rol={esAdmin ? 'admin' : 'contador'}
          desdeLista
        />
      )}
    </div>
  )
}
