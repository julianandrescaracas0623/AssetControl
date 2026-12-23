import { ChevronDown, Copy, LoaderCircle } from 'lucide-react'
import { useEffect, useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { type Activo, useBuscarActivos } from '@/lib/activos'
import { cn } from '@/lib/utils'

// "Copiar de un parecido" (CU-CAT-03; spec 022, T5, D3): busca en los activos reales y
// copia solo nombre y categoría (lo hace `useAltaActivo.copiar`). Lo usan las dos altas.
// Búsqueda (req. 9–10): por debajo de 2 caracteres no pide nada; desde 2, `GET /activos?q=`
// tras la pausa, sin otros filtros y sin `placeholderData` (`conservarAnterior: false`):
// mientras espera dice «Buscando…» y nunca deja filas de otra búsqueda, tampoco durante la
// pausa. Cada fila trae nombre, código, categoría y ruta; ninguna lleva precio (P13).

const MINIMO_BUSQUEDA = 2

function useRetrasado(valor: string, ms = 250): string {
  const [retrasado, setRetrasado] = useState(valor)
  useEffect(() => {
    const reloj = setTimeout(() => setRetrasado(valor), ms)
    return () => clearTimeout(reloj)
  }, [valor, ms])
  return retrasado
}

type Estado = 'corto' | 'buscando' | 'error' | 'vacio' | 'resultados'

export function CopiarDeParecido({
  onCopiar,
  copiado,
  ayuda,
  className,
  claseContenedor,
}: {
  onCopiar: (a: Activo) => void
  copiado?: Activo | null
  /** Qué copia (se une al disparador con `aria-describedby`). */
  ayuda?: string
  /** Clases del botón disparador. */
  className?: string
  /** Clases del bloque (etiqueta, disparador y ayuda), p. ej. su lugar en una rejilla. */
  claseContenedor?: string
}) {
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const escrito = texto.trim()
  const q = useRetrasado(escrito)
  const largo = q.length >= MINIMO_BUSQUEDA
  const busqueda = useBuscarActivos({ q }, abierto && largo, { conservarAnterior: false })
  const etiquetaId = useId()
  const ayudaId = useId()
  const activos = busqueda.data?.activos ?? []

  // En la pausa de escritura (`escrito` ≠ `q`) lo que hay en pantalla es de otra búsqueda.
  const estado: Estado =
    escrito.length < MINIMO_BUSQUEDA
      ? 'corto'
      : escrito !== q || busqueda.isPending
        ? 'buscando'
        : busqueda.isError
          ? 'error'
          : activos.length === 0
            ? 'vacio'
            : 'resultados'

  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', claseContenedor)}>
      <span id={etiquetaId} className="text-sm font-medium">
        Copiar de un parecido <span className="font-normal text-muted-foreground">(opcional)</span>
      </span>
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={abierto}
            aria-labelledby={etiquetaId}
            aria-describedby={ayuda ? ayudaId : undefined}
            className={cn('h-11 w-full justify-between border-input font-normal focus-visible:border-foreground focus-visible:ring-0 focus-visible:ring-offset-0 md:h-9', className)}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Copy className="text-muted-foreground" aria-hidden="true" />
              <span className={cn('truncate', !copiado && 'text-muted-foreground')}>{copiado ? `${copiado.nombre} · ${copiado.codigo}` : 'Busca por nombre o código'}</span>
            </span>
            <ChevronDown className="text-muted-foreground" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
          <Command label="Buscar activo parecido" shouldFilter={false}>
            <CommandInput placeholder="Nombre o código…" value={texto} onValueChange={setTexto} />
            <CommandList className="max-h-[min(50dvh,18rem)]">
              {estado !== 'resultados' && (
                <div role="status" className={cn('flex items-center justify-center gap-2 px-3 py-6 text-center text-sm', estado === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
                  {estado === 'buscando' && <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  {MENSAJE[estado]}
                </div>
              )}
              {estado === 'resultados' && (
                <CommandGroup heading="Copia nombre y categoría">
                  {activos.map((a) => (
                    <CommandItem
                      key={a.id}
                      value={a.id}
                      onSelect={() => {
                        setAbierto(false)
                        onCopiar(a)
                      }}
                      className="min-h-11 py-2 md:min-h-8 md:py-1.5"
                    >
                      {/* Dos líneas: nombre y código; categoría y ruta. La palomita del ítem queda fuera. */}
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate font-medium">{a.nombre}</span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">{a.codigo}</span>
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {a.categoria.nombre} · {a.ubicacion.ruta}
                        </span>
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {ayuda && (
        <p id={ayudaId} className="text-etiqueta font-normal text-muted-foreground">
          {ayuda}
        </p>
      )}
    </div>
  )
}

const MENSAJE: Record<Exclude<Estado, 'resultados'>, string> = {
  corto: 'Escribe al menos 2 letras del nombre o del código',
  buscando: 'Buscando…',
  error: 'No se pudo buscar. Intenta de nuevo.',
  vacio: 'Sin activos con ese nombre o código',
}
