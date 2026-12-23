import { cn } from '@/lib/utils'

// Tavo, el asistente (spec 033): el marco del lector de códigos con una cara. Los ojos son
// barras, como las del logo. Es decorativo: lo que pasa siempre se dice también en texto.

export type GestoTavo = 'hola' | 'busca' | 'listo' | 'duda'

const ESQUINAS = ['M7 20v-7a6 6 0 0 1 6-6h7', 'M44 7h7a6 6 0 0 1 6 6v7', 'M57 44v7a6 6 0 0 1-6 6h-7', 'M20 57h-7a6 6 0 0 1-6-6v-7']

function Ojo({ x, y, alto }: { x: number; y: number; alto: number }) {
  return <rect x={x - 2.2} y={y - alto / 2} width={4.4} height={alto} rx={2.2} fill="currentColor" />
}
function Trazo({ d, ancho = 2.9 }: { d: string; ancho?: number }) {
  return <path d={d} fill="none" stroke="currentColor" strokeWidth={ancho} strokeLinecap="round" strokeLinejoin="round" />
}

function Cara({ gesto }: { gesto: GestoTavo }) {
  switch (gesto) {
    case 'hola':
      return (
        <>
          <Ojo x={24} y={30} alto={10.5} />
          <Ojo x={40} y={30} alto={10.5} />
          <Trazo d="M26.8 40q5.2 5.2 10.4 0" />
        </>
      )
    case 'busca':
      return (
        <>
          <Ojo x={26.5} y={29} alto={10.5} />
          <Ojo x={42.5} y={29} alto={6.5} />
          <Trazo d="M31 41.5h5.7" />
        </>
      )
    case 'listo':
      return (
        <>
          <Trazo d="M20.2 32q3.8-6.7 7.6 0" ancho={3.2} />
          <Trazo d="M36.2 32q3.8-6.7 7.6 0" ancho={3.2} />
          <path d="M25.8 38h12.4a6.2 6.2 0 0 1-12.4 0z" fill="currentColor" />
        </>
      )
    case 'duda':
      return (
        <>
          <Ojo x={24} y={31} alto={6.7} />
          <Ojo x={40} y={31} alto={6.7} />
          <Trazo d="M20.2 23.4l6.7-1.9" ancho={2.5} />
          <Trazo d="M27.2 42q2.4-3.3 4.8 0t4.8 0" />
        </>
      )
  }
}

export function Tavo({ gesto = 'hola', className }: { gesto?: GestoTavo; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" data-gesto={gesto} className={cn('size-7 shrink-0 text-foreground', className)}>
      {ESQUINAS.map((d) => (
        <path key={d} d={d} fill="none" strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" className="stroke-brand" />
      ))}
      <circle cx={32} cy={32} r={19.5} className="fill-brand-soft" />
      <Cara gesto={gesto} />
      {gesto === 'busca' && <path d="M4 32h56" strokeWidth={2.4} strokeLinecap="round" className="stroke-destructive motion-safe:animate-escaner" />}
    </svg>
  )
}
