import { Check, CircleCheck, RefreshCw } from 'lucide-react'
import { type ChangeEvent, type KeyboardEvent, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'

import { FotoConteo } from '@/components/app/FichaConteo'
import { Boton, Buscador, Campo, Casilla, EncabezadoPagina, Estado, Panel, Pestanas } from '@/components/kit'
import type { Activo } from '@/lib/activos'
import { mensajeDeError } from '@/lib/api/cliente'
import { useEditarActivo, vigenteDe } from '@/lib/cambiosActivo'
import { normalizarBusqueda } from '@/lib/catalogo'
import { formatEntero, NO_APLICA } from '@/lib/format'
import { nombreVisible } from '@/lib/lugar'
import { hoyEnColombia } from '@/lib/mantenimientos'
import { admiteNoAplica, AYUDA, CAMPO, type Escribible, type Falta, FALTAS, leer, ROTULO, usePorCompletar } from '@/lib/porCompletar'
import { rutaActivo } from '@/lib/rutas'
import { cn } from '@/lib/utils'

// Bandeja «Por completar» (spec 029, solo admin): los datos que faltan, uno tras otro sin
// abrir cada ficha. Enter guarda y pasa al siguiente. Elegir varios les pone el mismo valor
// (seis sillas iguales, todo lo comprado en 2022). Lo guardado queda a la vista con su
// chulo hasta actualizar la lista: así nada se mueve mientras se escribe.

type Avance = { tipo: 'guardando' } | { tipo: 'guardado'; texto: string } | { tipo: 'error'; mensaje: string }
const A_LA_VEZ = 4

function Fila({
  activo,
  falta,
  escrito,
  avance,
  elegido,
  onEscribir,
  onGuardar,
  onElegir,
}: {
  activo: Activo
  falta: Falta
  escrito: string
  avance: Avance | undefined
  elegido: boolean
  onEscribir: (texto: string) => void
  onGuardar: (texto: string) => void
  onElegir: (v: boolean) => void
}) {
  const nombre = nombreVisible(activo)
  const guardado = avance?.tipo === 'guardado'
  const error = avance?.tipo === 'error' ? avance.mensaje : undefined

  function alTeclear(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (!escrito.trim()) return
    // El siguiente que aún se puede escribir; el foco se mueve ya, sin esperar la respuesta.
    const celdas = [...document.querySelectorAll<HTMLInputElement>('[data-celda] input')]
    const siguiente = celdas[celdas.indexOf(e.currentTarget) + 1]
    onGuardar(escrito)
    if (!('error' in leer(falta as Escribible, escrito))) siguiente?.focus()
  }

  return (
    // En el teléfono, rejilla: lo de la derecha baja alineado con el nombre (última columna).
    <li
      className={cn(
        'grid items-center gap-x-3 gap-y-2 py-2.5 pr-4 pl-2 md:flex md:flex-nowrap',
        falta === 'foto' ? 'grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-[auto_auto_minmax(0,1fr)]',
      )}
    >
      {falta !== 'foto' && <Casilla etiqueta={`Elegir ${nombre} ${activo.codigo}`} marcada={elegido} deshabilitada={guardado} onMarcadaChange={onElegir} />}
      <FotoConteo fotoId={activo.foto?.id ?? null} className="size-10 rounded-lg md:size-14" />
      <div className="min-w-0 md:flex-1 md:basis-40">
        <Link to={rutaActivo(activo.codigo)} className="block text-cuerpo font-medium break-words hover:underline focus-visible:outline-2 focus-visible:outline-ring">
          {nombre}
        </Link>
        <p className="text-etiqueta font-normal break-words text-muted-foreground md:truncate">
          <span className="font-mono text-foreground">{activo.codigo}</span> · {activo.ubicacion.ruta} · {activo.categoria.nombre}
        </p>
      </div>
      {falta === 'foto' ? (
        <Boton asChild variante="secundario" className="col-[-2/-1] justify-self-start md:col-auto">
          <Link to={rutaActivo(activo.codigo)}>Abrir ficha</Link>
        </Boton>
      ) : guardado ? (
        <p className="col-[-2/-1] flex min-h-control items-center gap-1.5 text-cuerpo font-medium text-success tabular-nums md:col-auto">
          <Check className="size-4" aria-hidden="true" />
          {avance.texto}
        </p>
      ) : (
        <div className="col-[-2/-1] flex flex-wrap items-start gap-separacion md:col-auto md:w-auto md:flex-nowrap [&>[data-slot=button]]:flex-1 md:[&>[data-slot=button]]:flex-none">
          {admiteNoAplica(falta) && (
            <Boton variante="fantasma" className="shrink-0 px-2.5 md:w-36" disabled={avance?.tipo === 'guardando'} onClick={() => onGuardar(NO_APLICA)}>
              {NO_APLICA}
            </Boton>
          )}
          <div data-celda="" className="order-first min-w-0 basis-full md:order-none md:w-52 md:basis-auto">
            <Campo
              etiquetaOculta
              id={`dato-${activo.id}`}
              etiqueta={`${ROTULO[falta]} de ${nombre} ${activo.codigo}`}
              {...CAMPO[falta as Escribible]}
              max={falta === 'fecha' ? hoyEnColombia() : undefined}
              value={escrito}
              maxLength={120}
              autoComplete="off"
              readOnly={avance?.tipo === 'guardando'}
              error={error}
              onChange={(e: ChangeEvent<HTMLInputElement>) => onEscribir(e.target.value)}
              onKeyDown={alTeclear}
            />
          </div>
          <Boton variante="secundario" className="shrink-0 md:w-32" disabled={!escrito.trim()} cargando={avance?.tipo === 'guardando'} onClick={() => onGuardar(escrito)}>
            Guardar
          </Boton>
        </div>
      )}
    </li>
  )
}

function Bandeja({ falta, activos, total, onGuardado, onActualizar, actualizando }: { falta: Falta; activos: Activo[]; total: number; onGuardado: () => void; onActualizar: () => void; actualizando: boolean }) {
  const editar = useEditarActivo()
  const [escritos, setEscritos] = useState<Record<string, string>>({})
  const [avances, setAvances] = useState<Record<string, Avance>>({})
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState('')
  const [comun, setComun] = useState('')
  const [errorComun, setErrorComun] = useState('')
  const [aplicando, setAplicando] = useState(false)
  const enCurso = useRef(new Set<string>())

  const q = normalizarBusqueda(filtro)
  const visibles = activos.filter((a) => normalizarBusqueda(`${a.codigo} ${a.nombre} ${a.subtipo ?? ''} ${a.ubicacion.ruta} ${a.categoria.nombre}`).includes(q))
  const guardado = (id: string) => avances[id]?.tipo === 'guardado'
  const elegibles = visibles.filter((a) => !guardado(a.id))
  const marcados = elegibles.filter((a) => elegidos.has(a.id))
  const hechos = activos.filter((a) => guardado(a.id)).length
  const avanzar = (id: string, avance: Avance) => setAvances((x) => ({ ...x, [id]: avance }))

  async function guardar(activo: Activo, escrito: string): Promise<boolean> {
    // Dos Enter seguidos no guardan dos veces.
    if (falta === 'foto' || enCurso.current.has(activo.id)) return false
    const lectura = leer(falta, escrito)
    if ('error' in lectura) {
      avanzar(activo.id, { tipo: 'error', mensaje: lectura.error })
      return false
    }
    enCurso.current.add(activo.id)
    avanzar(activo.id, { tipo: 'guardando' })
    try {
      await editar.mutateAsync({ activo, cuerpo: lectura.cuerpo })
      avanzar(activo.id, { tipo: 'guardado', texto: lectura.texto })
      onGuardado()
      return true
    } catch (error) {
      avanzar(activo.id, { tipo: 'error', mensaje: vigenteDe(error) ? 'Alguien lo cambió. Actualiza la lista y vuelve a intentarlo.' : mensajeDeError(error) })
      return false
    } finally {
      enCurso.current.delete(activo.id)
    }
  }

  async function aplicar(escrito: string) {
    const lectura = leer(falta as Escribible, escrito)
    if ('error' in lectura) return setErrorComun(lectura.error)
    setAplicando(true)
    const cola = [...marcados]
    let bien = 0
    // De a cuatro: cada uno es una petición y su evento en el historial.
    await Promise.all(
      Array.from({ length: A_LA_VEZ }, async () => {
        for (let a = cola.shift(); a; a = cola.shift()) if (await guardar(a, escrito)) bien += 1
      }),
    )
    setAplicando(false)
    setElegidos(new Set())
    setComun('')
    const fallidos = marcados.length - bien
    if (fallidos > 0) toast.error(`Se guardaron ${bien}; ${fallidos} no. Míralos en la lista.`)
    else toast.success(`Listo: ${lectura.texto} en ${formatEntero(bien)} ${bien === 1 ? 'activo' : 'activos'}`)
  }

  if (activos.length === 0) {
    return <Estado.Vacio icono={<CircleCheck />} titulo="No falta ninguno" descripcion={`Todos los activos tienen ${ROTULO[falta].toLowerCase()}.`} />
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-3xl text-cuerpo text-muted-foreground">{AYUDA[falta]}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Buscador etiqueta="Buscar en esta lista" valor={filtro} onCambio={setFiltro} placeholder="Silla, Box 1…" className="w-full" />
        {hechos > 0 && (
          <Boton variante="secundario" icono={<RefreshCw />} cargando={actualizando} onClick={onActualizar}>
            {hechos === 1 ? 'Quitar el guardado' : `Quitar los ${formatEntero(hechos)} guardados`}
          </Boton>
        )}
      </div>
      <Panel relleno={false} className="overflow-visible">
        {falta !== 'foto' && elegibles.length > 0 && (
          <div className="flex flex-wrap items-start gap-separacion border-b py-2 pr-4 pl-2 md:sticky md:top-14 md:z-10 md:rounded-t-xl md:bg-card">
            <Casilla
              etiqueta={marcados.length > 0 ? `${formatEntero(marcados.length)} elegidos` : 'Elegir todos'}
              etiquetaVisible
              marcada={marcados.length === 0 ? false : marcados.length === elegibles.length ? true : 'indeterminate'}
              deshabilitada={aplicando}
              onMarcadaChange={(v) => setElegidos(v ? new Set(elegibles.map((a) => a.id)) : new Set())}
              className="ml-2"
            />
            {marcados.length > 0 && (
              <form
                className="flex flex-1 basis-full flex-wrap items-start justify-end gap-separacion md:basis-auto md:flex-nowrap [&>[data-slot=button]]:flex-1 md:[&>[data-slot=button]]:flex-none"
                onSubmit={(e) => {
                  e.preventDefault()
                  void aplicar(comun)
                }}
              >
                {admiteNoAplica(falta) && (
                  <Boton variante="fantasma" className="shrink-0 px-2.5 md:w-36" disabled={aplicando} onClick={() => void aplicar(NO_APLICA)}>
                    {NO_APLICA} a todos
                  </Boton>
                )}
                <Campo
                  id="valor-comun"
                  etiquetaOculta
                  etiqueta={`${ROTULO[falta]} para los elegidos`}
                  {...CAMPO[falta as Escribible]}
                  max={falta === 'fecha' ? hoyEnColombia() : undefined}
                  value={comun}
                  maxLength={120}
                  autoComplete="off"
                  error={errorComun || undefined}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    setComun(e.target.value)
                    setErrorComun('')
                  }}
                  className="order-first min-w-0 basis-full md:order-none md:w-52 md:basis-auto"
                />
                <Boton type="submit" cargando={aplicando} textoCargando="Guardando…" disabled={!comun.trim()} className="shrink-0 md:w-32">
                  Poner a {formatEntero(marcados.length)}
                </Boton>
              </form>
            )}
          </div>
        )}
        {visibles.length === 0 ? (
          <p className="p-6 text-center text-cuerpo text-muted-foreground">Nada coincide con «{filtro.trim()}».</p>
        ) : (
          <ul className={cn('divide-y', aplicando && 'opacity-70')}>
            {visibles.map((a) => (
              <Fila
                key={a.id}
                activo={a}
                falta={falta}
                escrito={escritos[a.id] ?? ''}
                avance={avances[a.id]}
                elegido={elegidos.has(a.id) && !guardado(a.id)}
                onEscribir={(t) => {
                  setEscritos((x) => ({ ...x, [a.id]: t }))
                  if (avances[a.id]?.tipo === 'error') setAvances((x) => Object.fromEntries(Object.entries(x).filter(([id]) => id !== a.id)))
                }}
                onGuardar={(t) => void guardar(a, t)}
                onElegir={(v) =>
                  setElegidos((x) => {
                    const nuevos = new Set(x)
                    if (v) nuevos.add(a.id)
                    else nuevos.delete(a.id)
                    return nuevos
                  })
                }
              />
            ))}
          </ul>
        )}
      </Panel>
      {total > activos.length && (
        <p className="text-etiqueta font-normal text-muted-foreground">
          Se muestran los primeros {formatEntero(activos.length)} de {formatEntero(total)}. Al quitar los guardados aparecen los que siguen.
        </p>
      )}
    </div>
  )
}

function Contenido({ falta, onCambiar }: { falta: Falta; onCambiar: (f: Falta) => void }) {
  const consulta = usePorCompletar(falta)
  const [guardados, setGuardados] = useState(0)
  const conteos = consulta.data?.conteos
  return (
    <Pestanas
      etiqueta="Dato que falta"
      pestanas={FALTAS.map((f) => ({ valor: f, etiqueta: ROTULO[f], conteo: conteos ? conteos[f] - (f === falta ? guardados : 0) : undefined }))}
      valor={falta}
      onValorChange={(v) => onCambiar(v as Falta)}
    >
      {consulta.isPending ? (
        <Estado.Cargando etiqueta="Cargando lo que falta" filas={6} />
      ) : consulta.isError ? (
        <Estado.Error descripcion={mensajeDeError(consulta.error)} onReintentar={() => void consulta.refetch()} reintentando={consulta.isFetching} />
      ) : (
        // Una lista nueva empieza de cero (key): lo guardado ya no está en ella.
        <Bandeja
          key={consulta.dataUpdatedAt}
          falta={falta}
          activos={consulta.data.activos}
          total={consulta.data.conteos[falta]}
          onGuardado={() => setGuardados((n) => n + 1)}
          onActualizar={() => void consulta.refetch().then(() => setGuardados(0))}
          actualizando={consulta.isFetching}
        />
      )}
    </Pestanas>
  )
}

export default function PorCompletar() {
  const [params, setParams] = useSearchParams()
  const falta = FALTAS.find((f) => f === params.get('falta')) ?? 'precio'
  return (
    <div className="flex flex-col gap-6">
      <EncabezadoPagina titulo="Por completar" descripcion="Activos a los que les falta un dato. Complétalos aquí, sin abrir cada ficha." />
      <Contenido key={falta} falta={falta} onCambiar={(f) => setParams({ falta: f }, { replace: true })} />
    </div>
  )
}
