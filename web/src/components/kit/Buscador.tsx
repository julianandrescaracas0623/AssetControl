import { Search } from 'lucide-react'

import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

// Buscador de una lista o tabla: lupa, sin etiqueta visible (el lector la recibe por
// `aria-label`). El mismo en la barra de TablaDatos y en las bandejas.

export type BuscadorProps = {
  etiqueta: string
  valor: string
  onCambio: (valor: string) => void
  placeholder?: string
  maxLength?: number
  className?: string
}

export function Buscador({ etiqueta, valor, onCambio, placeholder, maxLength = 120, className }: BuscadorProps) {
  return (
    <div data-kit="buscador" className={cn('relative min-w-0 md:w-72', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        type="search"
        aria-label={etiqueta}
        placeholder={placeholder}
        value={valor}
        maxLength={maxLength}
        autoComplete="off"
        onChange={(e) => onCambio(e.target.value)}
        className="h-control bg-card pl-9"
      />
    </div>
  )
}
