import { ChevronDown, FilterX, ListFilter } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'

import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { formatEntero } from '@/lib/format'
import { cn } from '@/lib/utils'

import { Boton } from './Boton'

// Spec 016, T3 (docs/08 §4.3): filtro de la barra de herramientas. Botón de contorno
// con el conteo de seleccionados (también en su nombre accesible); abre un panel con
// casillas (o radios si es de selección única) que se recorre con Tab y Espacio. Escape
// o un clic fuera lo cierran y el foco vuelve al botón (Radix). Quien lo usa decide
// dónde se filtra (cliente o servidor): aquí solo se elige.
// Spec 021, C1: la lista crece hasta 23 rem (siete filas de teléfono) sin salir de la
// pantalla y, si aun así se desplaza, una sombra lo avisa (`sombra-desplazamiento`).
// Spec 021, C3: en el encabezado, elegir (selección única) o «Limpiar» cierra el panel y
// Radix devuelve el foco al disparador. En la barra el panel sigue abierto, como siempre.
// Con el teclado, las flechas recorren y marcan los radios sin cerrar (se puede seguir
// eligiendo); Enter o Espacio sobre la opción cierran.

export type OpcionFiltro = {
  valor: string
  etiqueta: string
  /** Cantidad del servidor, si se conoce. */
  conteo?: number
}

export type FiltroProps = {
  etiqueta: string
  opciones: readonly OpcionFiltro[]
  seleccion: readonly string[]
  onSeleccionChange: (seleccion: string[]) => void
  /** Una sola opción a la vez (radios). */
  unica?: boolean
  className?: string
  /**
   * `encabezado`: el disparador es el título de la columna, con un icono de filtro
   * del mismo tamaño que la flecha de orden. `boton` es el de la barra.
   */
  apariencia?: 'boton' | 'encabezado'
  /**
   * Sin el pie «Limpiar». Solo para un filtro cuya «nada elegida» ya es una opción
   * (el menú «Orden»: «Más recientes»). Por defecto el pie sale con algo elegido.
   */
  sinLimpiar?: boolean
}

function seleccionados(n: number): string {
  return n === 1 ? '1 seleccionado' : `${formatEntero(n)} seleccionados`
}

export function Filtro({ etiqueta, opciones, seleccion, onSeleccionChange, unica = false, className, apariencia = 'boton', sinLimpiar = false }: FiltroProps) {
  const id = useId()
  const tituloId = `${id}-titulo`
  const elegida = unica ? opciones.find((o) => o.valor === seleccion[0]) : undefined
  const n = seleccion.length
  const conPie = n > 0 && !sinLimpiar
  const nombre = n === 0 ? etiqueta : unica && elegida ? `${etiqueta}, ${elegida.etiqueta}` : `${etiqueta}, ${seleccionados(n)}`
  const [abierto, setAbierto] = useState(false)
  const cerrarAlElegir = apariencia === 'encabezado'
  // El cambio de radio vino de una flecha (recorrer), no de un clic, Espacio o Enter.
  const porFlecha = useRef(false)

  function alternar(valor: string, marcado: boolean) {
    if (unica) {
      onSeleccionChange([valor])
      if (cerrarAlElegir && !porFlecha.current) setAbierto(false)
      porFlecha.current = false
      return
    }
    onSeleccionChange(marcado ? [...seleccion.filter((v) => v !== valor), valor] : seleccion.filter((v) => v !== valor))
  }

  function teclaRadio(e: KeyboardEvent<HTMLDivElement>) {
    porFlecha.current = e.key.startsWith('Arrow')
    // Enter no marca un radio, y Espacio sobre el ya marcado no lo cambia: los dos cierran.
    if (cerrarAlElegir && (e.key === 'Enter' || e.key === ' ') && e.target instanceof HTMLInputElement && e.target.checked) {
      e.preventDefault()
      setAbierto(false)
    }
  }

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger asChild>
        {apariencia === 'encabezado' ? (
          <button
            type="button"
            data-kit="filtro"
            data-activo={n > 0 ? 'true' : undefined}
            aria-label={nombre}
            className={cn(
              '-mx-1.5 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none',
              n > 0 && 'text-foreground',
              className,
            )}
          >
            <span className="truncate">{etiqueta}</span>
            <ListFilter aria-hidden="true" className={cn('size-3.5', n === 0 && 'opacity-60')} />
          </button>
        ) : (
          <Boton
            variante="secundario"
            data-kit="filtro"
            data-activo={n > 0 ? 'true' : undefined}
            aria-label={nombre}
            className={cn('gap-1.5 px-3', n > 0 && 'border-brand-border bg-brand-soft hover:bg-brand-soft/70', className)}
          >
            <span className="truncate">{etiqueta}</span>
            {n > 0 &&
              (unica && elegida ? (
                <span className="max-w-32 truncate sm:max-w-56 font-normal text-muted-foreground">· {elegida.etiqueta}</span>
              ) : (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs leading-none font-semibold text-primary-foreground tabular-nums">
                  {formatEntero(n)}
                </span>
              ))}
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
          </Boton>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="w-64 gap-0 p-0">
        <p id={tituloId} className="border-b px-3 py-2 text-etiqueta text-muted-foreground">
          {etiqueta}
        </p>
        <div
          role={unica ? 'radiogroup' : 'group'}
          aria-labelledby={tituloId}
          onKeyDown={unica ? teclaRadio : undefined}
          onPointerDown={() => (porFlecha.current = false)}
          className={cn(
            'sombra-desplazamiento flex flex-col overflow-y-auto overscroll-contain p-1',
            // El alto disponible menos el título (y el pie «Limpiar», si lo hay).
            conPie
              ? 'max-h-[min(23rem,calc(var(--radix-popover-content-available-height,23rem)-6rem))]'
              : 'max-h-[min(23rem,calc(var(--radix-popover-content-available-height,23rem)-3rem))]',
          )}
        >
          {opciones.map((o) => {
            const marcado = seleccion.includes(o.valor)
            const opcionId = `${id}-${o.valor}`
            return (
              <label
                key={o.valor}
                htmlFor={opcionId}
                className="flex min-h-control cursor-pointer items-center gap-3 rounded-lg px-2 text-cuerpo hover:bg-muted has-focus-visible:bg-muted"
              >
                {unica ? (
                  <input
                    type="radio"
                    id={opcionId}
                    name={id}
                    checked={marcado}
                    onChange={() => alternar(o.valor, true)}
                    className="size-4 shrink-0 accent-primary focus-visible:ring-0 focus-visible:outline-none"
                  />
                ) : (
                  <Checkbox id={opcionId} checked={marcado} onCheckedChange={(v) => alternar(o.valor, v === true)} />
                )}
                <span className="min-w-0 flex-1 truncate">{o.etiqueta}</span>
                {/* El espacio separa etiqueta y conteo en el nombre accesible: «Mobiliario (96)». */}
                {o.conteo !== undefined && ' '}
                {o.conteo !== undefined && (
                  <span className="text-etiqueta font-normal text-muted-foreground tabular-nums">
                    <span className="sr-only">(</span>
                    {formatEntero(o.conteo)}
                    <span className="sr-only">)</span>
                  </span>
                )}
              </label>
            )
          })}
        </div>
        {conPie && (
          <div className="flex justify-end border-t p-1">
            <Boton
              variante="fantasma"
              icono={<FilterX />}
              onClick={() => {
                onSeleccionChange([])
                // Sin esto el botón desaparece con el foco dentro y el foco cae en <body>.
                if (cerrarAlElegir) setAbierto(false)
              }}
            >
              Limpiar
            </Boton>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
