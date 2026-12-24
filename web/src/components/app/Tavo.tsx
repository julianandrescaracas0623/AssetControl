import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

// Tavo, el asistente (spec 033): el marco del lector de códigos con una cara. Los ojos son
// barras, como las del logo. Es decorativo: lo que pasa siempre se dice también en texto.
// `vivo`: parpadea, mira a los lados, el marco respira, cada tanto escanea y hace un gesto,
// aunque nadie le hable. Con «reducir movimiento» se queda quieto.

export type GestoTavo = 'hola' | 'busca' | 'listo' | 'duda' | 'guino' | 'atento'

const ESQUINAS = ['M7 20v-7a6 6 0 0 1 6-6h7', 'M44 7h7a6 6 0 0 1 6 6v7', 'M57 44v7a6 6 0 0 1-6 6h-7', 'M20 57h-7a6 6 0 0 1-6-6v-7']

function Ojo({ x, y, alto }: { x: number; y: number; alto: number }) {
  return <rect x={x - 2.2} y={y - alto / 2} width={4.4} height={alto} rx={2.2} fill="currentColor" />
}
function Trazo({ d, ancho = 2.9 }: { d: string; ancho?: number }) {
  return <path d={d} fill="none" stroke="currentColor" strokeWidth={ancho} strokeLinecap="round" strokeLinejoin="round" />
}

const SONRISA = <Trazo d="M26.8 40q5.2 5.2 10.4 0" />

function Cara({ gesto }: { gesto: GestoTavo }): { ojos: React.ReactNode; boca: React.ReactNode } {
  switch (gesto) {
    case 'hola':
      return { ojos: <><Ojo x={24} y={30} alto={10.5} /><Ojo x={40} y={30} alto={10.5} /></>, boca: SONRISA }
    case 'guino':
      return { ojos: <><Ojo x={24} y={30} alto={10.5} /><Trazo d="M36.2 31q3.8 3 7.6 0" ancho={3.2} /></>, boca: SONRISA }
    case 'atento':
      // Mira hacia abajo, al campo donde la persona escribe.
      return { ojos: <><Ojo x={25.5} y={33} alto={9} /><Ojo x={41.5} y={33} alto={9} /></>, boca: <Trazo d="M28.5 42q3.5 2.6 7 0" /> }
    case 'busca':
      return { ojos: <><Ojo x={26.5} y={29} alto={10.5} /><Ojo x={42.5} y={29} alto={6.5} /></>, boca: <Trazo d="M31 41.5h5.7" /> }
    case 'listo':
      return {
        ojos: <><Trazo d="M20.2 32q3.8-6.7 7.6 0" ancho={3.2} /><Trazo d="M36.2 32q3.8-6.7 7.6 0" ancho={3.2} /></>,
        boca: <path d="M25.8 38h12.4a6.2 6.2 0 0 1-12.4 0z" fill="currentColor" />,
      }
    case 'duda':
      return {
        ojos: <><Ojo x={24} y={31} alto={6.7} /><Ojo x={40} y={31} alto={6.7} /><Trazo d="M20.2 23.4l6.7-1.9" ancho={2.5} /></>,
        boca: <Trazo d="M27.2 42q2.4-3.3 4.8 0t4.8 0" />,
      }
  }
}

const quieto = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Sin conversación, cada 9 a 16 s hace un gesto corto (guiño o sonrisa) y vuelve. */
function useGestoVivo(base: GestoTavo, vivo: boolean): GestoTavo {
  const [momento, setMomento] = useState<GestoTavo | null>(null)
  useEffect(() => {
    if (!vivo || base !== 'hola' || quieto()) return
    let reloj: ReturnType<typeof setTimeout>
    const siguiente = () => {
      reloj = setTimeout(() => {
        setMomento(Math.random() < 0.5 ? 'guino' : 'listo')
        reloj = setTimeout(() => {
          setMomento(null)
          siguiente()
        }, 1100)
      }, 9000 + Math.random() * 7000)
    }
    siguiente()
    return () => clearTimeout(reloj)
  }, [base, vivo])
  return vivo && base === 'hola' && momento ? momento : base
}

export function Tavo({ gesto = 'hola', vivo = false, className }: { gesto?: GestoTavo; vivo?: boolean; className?: string }) {
  const visto = useGestoVivo(gesto, vivo)
  const { ojos, boca } = Cara({ gesto: visto })
  // Mientras escribe la persona, la mirada se queda en el campo; parpadear sí.
  const animar = vivo && visto !== 'busca'
  const mira = animar && visto !== 'atento'
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" data-gesto={visto} data-vivo={vivo || undefined} className={cn('size-7 shrink-0 overflow-visible text-foreground', className)}>
      <g className={cn('origin-center', vivo && 'motion-safe:animate-tavo-marco')} style={{ transformBox: 'view-box' }}>
        {ESQUINAS.map((d) => (
          <path key={d} d={d} fill="none" strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" className="stroke-brand" />
        ))}
      </g>
      <circle cx={32} cy={32} r={19.5} className="fill-brand-soft" />
      <g className={cn(mira && 'motion-safe:animate-tavo-mirada')}>
        <g className={cn(animar && (visto === 'hola' || visto === 'atento') && 'motion-safe:animate-tavo-parpadeo')} style={{ transformBox: 'view-box', transformOrigin: '32px 30px' }}>
          {ojos}
        </g>
        {boca}
      </g>
      {visto === 'busca' && <path d="M4 32h56" strokeWidth={2.4} strokeLinecap="round" className="stroke-destructive motion-safe:animate-escaner" />}
      {vivo && visto !== 'busca' && <path d="M4 32h56" strokeWidth={2.4} strokeLinecap="round" className="stroke-destructive opacity-0 motion-safe:animate-tavo-barrido" />}
    </svg>
  )
}
