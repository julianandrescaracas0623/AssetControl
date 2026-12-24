import { CircleAlert, Info, PackageSearch } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { FichaConteo, FotoConteo, MarcaVisto } from '@/components/app/FichaConteo'
import { MenuCuenta } from '@/components/app/MenuCuenta'
import { NetworkStatus } from '@/components/app/NetworkStatus'
import { Boton, Campo, Estado, ID_CONTENIDO, Progreso, SaltarContenido, Tecla } from '@/components/kit'
import { useDensidad } from '@/hooks/use-densidad'
import { normalizarCodigo } from '@/lib/activos'
import { rutaLugar } from '@/lib/conteo'
import { formatEntero } from '@/lib/format'
import { type ActivoDeLugar, coincide, detalleVisible, nombreVisible, situacion, textoGuardar } from '@/lib/lugar'
import { rutaApp, rutaSesion } from '@/lib/rutas'
import { useRol } from '@/lib/sesion'
import { fechaCorte, porcentaje, useDetalleSesion } from '@/lib/sesiones'
import { cn } from '@/lib/utils'

import type { EstadoLugar } from './Lugar'

// Contar por lugar en el computador (spec 027): lugares a la izquierda, lo que debería
// haber en el centro y la ficha del activo elegido a la derecha. Un clic marca y elige.
//
// Lector USB (tipo teclado): escribe en el campo y termina con Enter. Tras un clic el foco
// queda en una tarjeta y ese Enter la desmarcaría; por eso cualquier tecla de texto fuera
// de un campo va al campo, y el Enter del lector llega allí. Un código de este lugar se
// marca (método «escaneo»); uno de otro lugar o desconocido abre «Verificar», donde se
// confirma aparte.

const DIALOGOS = '[role=dialog], [role=alertdialog], [aria-modal=true], [role=menu], [role=listbox]'
const MAX_CAPTURA = 120

function Lugares({ lugar }: { lugar: EstadoLugar }) {
  const detalle = useDetalleSesion(lugar.sesion.id)
  const filas = detalle.data?.avance.por_ubicacion ?? []
  if (detalle.isError) {
    return <Estado.Error titulo="No se pudieron cargar los lugares." onReintentar={() => void detalle.refetch()} reintentando={detalle.isRefetching} />
  }
  if (!detalle.data) return <Estado.Cargando etiqueta="Cargando los lugares" filas={6} />
  return (
    <ul className="flex flex-col gap-0.5">
      {filas.map((f) => {
        const actual = f.ubicacion.id === lugar.id
        const faltan = f.pendientes === 0 ? 'Listo' : f.pendientes === 1 ? 'Falta 1' : `Faltan ${formatEntero(f.pendientes)}`
        return (
          <li key={f.ubicacion.id}>
            <Link
              to={rutaLugar(f.ubicacion.id)}
              aria-current={actual ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring',
                actual && 'bg-brand-soft font-semibold text-brand-strong hover:bg-brand-soft',
              )}
            >
              <span className="min-w-0 break-words">{f.ubicacion.ruta}</span>
              <span className={cn('shrink-0 text-etiqueta font-normal tabular-nums', f.pendientes === 0 ? 'text-success' : 'text-muted-foreground')}>{faltan}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

function Tarjeta({ activo, lugar, elegido, onElegir }: { activo: ActivoDeLugar; lugar: EstadoLugar; elegido: boolean; onElegir: () => void }) {
  const marca = lugar.marcas[activo.id]
  const s = situacion(activo, marca, lugar.id, lugar.ubicaciones)
  return (
    <button
      type="button"
      aria-pressed={s.visto}
      aria-current={elegido || undefined}
      disabled={lugar.enviando}
      onClick={() => {
        onElegir()
        // Lo ya guardado no se desmarca: el clic solo muestra su ficha.
        if (!activo.verificacion || marca) lugar.marcar(activo.id, marca ? null : {})
      }}
      className={cn(
        'flex min-h-21 w-full items-center gap-3 rounded-xl border bg-card p-2.5 pr-3 text-left shadow-xs hover:border-input focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        elegido && 'border-brand ring-1 ring-brand hover:border-brand',
      )}
    >
      <FotoConteo fotoId={activo.foto_id} className="size-16 rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-cuerpo leading-snug font-medium">{nombreVisible(activo)}</span>
        <span className="block font-mono text-xs">{activo.codigo}</span>
        <span className={cn('block truncate text-xs text-muted-foreground', s.novedad && 'text-warning')}>{s.novedad ? s.texto : detalleVisible(activo)}</span>
      </span>
      <MarcaVisto visto={s.visto} novedad={s.novedad} className="size-7" />
    </button>
  )
}

export function LugarEscritorio({ lugar }: { lugar: EstadoLugar }) {
  useDensidad('conteo')
  const navigate = useNavigate()
  const admin = useRol() === 'admin'
  const detalle = useDetalleSesion(lugar.sesion.id)
  const avance = detalle.data?.avance
  // Lo marcado aún no cuenta en el avance: la cabecera dice solo lo guardado (ADR-002).
  const pct = avance ? porcentaje(avance.verificados, avance.total) : 0

  const campo = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState('')
  const [mensaje, setMensaje] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null)
  const [elegido, setElegido] = useState<string | null>(null)
  const activo = lugar.activos.find((a) => a.id === elegido)
  const visibles = lugar.activos.filter((a) => coincide(a, texto))

  useEffect(() => campo.current?.focus(), [])
  useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.key.length !== 1 || e.key === ' ') return
      const destino = e.target instanceof Element ? e.target : null
      if (destino?.closest('input, textarea, select, [contenteditable]') || document.querySelector(DIALOGOS)) return
      e.preventDefault()
      setMensaje(null)
      setTexto((previo) => (previo + e.key).slice(0, MAX_CAPTURA))
      campo.current?.focus()
    }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [])

  function capturar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!texto.trim() || lugar.enviando) return
    const codigo = normalizarCodigo(texto)
    const exacto = lugar.activos.find((a) => a.codigo === codigo)
    const encontrado = exacto ?? (visibles.length === 1 ? visibles[0] : undefined)
    if (encontrado) {
      const nombre = `${nombreVisible(encontrado)} (${encontrado.codigo})`
      setElegido(encontrado.id)
      setTexto('')
      if (encontrado.verificacion || lugar.marcas[encontrado.id]) return setMensaje({ tono: 'ok', texto: `${nombre} ya estaba visto` })
      lugar.marcar(encontrado.id, { metodo: exacto ? 'escaneo' : 'lista' })
      return setMensaje({ tono: 'ok', texto: `${nombre} marcado` })
    }
    if (visibles.length > 1) return setMensaje({ tono: 'error', texto: `${visibles.length} activos coinciden: haz clic en el que ves` })
    // Un texto con números es un código; una palabra que no coincide es una búsqueda.
    if (codigo && /\d/.test(codigo)) return navigate(`/contar/activo/${encodeURIComponent(codigo)}`, { state: { volver: rutaLugar(lugar.id) } })
    setMensaje({ tono: 'error', texto: 'Nada coincide en este lugar' })
  }

  return (
    <div data-densidad="conteo" className="flex min-h-svh flex-1 flex-col bg-page">
      <SaltarContenido />
      <header className="sticky top-0 z-20 flex h-18 items-center gap-5 border-b bg-card px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate text-titulo-seccion">{lugar.sesion.nombre}</p>
          <p className="truncate text-etiqueta font-normal text-muted-foreground">Sesión abierta · corte {fechaCorte(lugar.sesion.fecha_corte)}</p>
        </div>
        {avance && (
          <div className="flex w-56 shrink-0 flex-col gap-1.5">
            <span className="flex justify-between text-etiqueta font-normal">
              <span className="text-muted-foreground tabular-nums">
                <b className="font-semibold text-foreground">{formatEntero(avance.verificados)}</b> de {formatEntero(avance.total)} guardados
              </span>
              <span className="font-semibold tabular-nums">{pct.toLocaleString('es-CO')} %</span>
            </span>
            <Progreso valor={pct} etiqueta="Avance del conteo" tamano="fino" />
          </div>
        )}
        <NetworkStatus estado={lugar.enviando ? 'enviando' : 'en_linea'} />
        <Boton asChild variante="secundario">
          <Link to={admin ? rutaSesion(lugar.sesion.id) : rutaApp()}>Salir del conteo</Link>
        </Boton>
        <MenuCuenta />
      </header>
      <div className="grid flex-1 grid-cols-[232px_minmax(0,1fr)_320px] items-stretch xl:grid-cols-[256px_minmax(0,1fr)_360px]">
        <nav aria-label="Lugares" className="border-r bg-card px-3 py-5">
          <div className="sticky top-23 flex max-h-[calc(100svh-7rem)] flex-col gap-2 overflow-y-auto">
            <h2 className="px-3 text-etiqueta font-semibold">Lugares</h2>
            <Lugares lugar={lugar} />
          </div>
        </nav>
        <main id={ID_CONTENIDO} tabIndex={-1} className="flex min-w-0 flex-col gap-4 p-6 outline-none">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-titulo-pagina">{lugar.ruta}</h1>
              <p className="text-cuerpo text-muted-foreground tabular-nums">
                {formatEntero(lugar.vistos)} de {formatEntero(lugar.activos.length)} vistos. Haz clic en lo que veas.
              </p>
            </div>
            <form onSubmit={capturar} className="w-full max-w-xs">
              <Campo
                ref={campo}
                id="captura-lugar"
                etiqueta="Código, nombre o serial"
                sufijo={<Tecla className="mr-3">Enter</Tecla>}
                autoComplete="off"
                spellCheck={false}
                value={texto}
                maxLength={MAX_CAPTURA}
                onChange={(e) => {
                  setTexto(e.target.value)
                  setMensaje(null)
                }}
              />
            </form>
          </div>
          {/* Siempre montada: así el lector de pantalla anuncia cada lectura. */}
          <p
            role="status"
            data-captura="mensaje"
            className={cn('-mt-1 flex min-h-5 items-center justify-end gap-1.5 text-etiqueta font-normal', mensaje?.tono === 'error' ? 'text-destructive' : 'text-success')}
          >
            {mensaje?.tono === 'error' && <CircleAlert className="size-4" aria-hidden="true" />}
            {mensaje?.texto}
          </p>
          {lugar.aviso}
          {lugar.activos.length === 0 ? (
            <Estado.Vacio icono={<PackageSearch />} titulo="No hay activos registrados aquí" descripcion="Si ves uno, escanea su sticker para registrarlo o decir que está en este lugar." />
          ) : visibles.length === 0 ? (
            <Estado.Vacio
              icono={<PackageSearch />}
              titulo="Nada coincide en este lugar"
              descripcion="Con un código completo, Enter lo busca en toda la empresa."
              accion={
                <Boton variante="secundario" onClick={() => setTexto('')}>
                  Ver todos
                </Boton>
              }
            />
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-2.5">
              {visibles.map((a) => (
                <li key={a.id} className="flex">
                  <Tarjeta activo={a} lugar={lugar} elegido={a.id === elegido} onElegir={() => {
                      setElegido(a.id)
                      setMensaje(null)
                    }} />
                </li>
              ))}
            </ul>
          )}
        </main>
        <aside aria-label="Ficha del activo" className="border-l bg-card">
          <div className="sticky top-18 flex h-[calc(100svh-4.5rem)] flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto">
              {activo ? (
                <FichaConteo
                  key={activo.id}
                  conTitulo
                  activo={activo}
                  marca={lugar.marcas[activo.id]}
                  lugarId={lugar.id}
                  ubicaciones={lugar.ubicaciones}
                  onMarcar={(datos) => lugar.marcar(activo.id, datos)}
                />
              ) : (
                <p className="flex items-start gap-2 p-5 text-cuerpo text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  Elige un activo para ver su foto y sus datos, o para reportar un daño.
                </p>
              )}
            </div>
            <div className="border-t p-4">
              <Boton tamano="accion" anchoCompleto disabled={lugar.porGuardar === 0} cargando={lugar.enviando} textoCargando="Guardando…" onClick={() => {
                  setMensaje(null)
                  lugar.guardar()
                }}>
                {textoGuardar(lugar.porGuardar)}
              </Boton>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
