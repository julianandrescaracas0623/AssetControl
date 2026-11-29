import { vi } from 'vitest'

// jsdom no implementa matchMedia; la barra lateral la usa para saber si está
// en celular (hooks/use-mobile.ts). `movil` simula un ancho menor que md.
// `escritorio` (spec 015, T8) simula ≥ 1024 px con puntero fino (hooks/use-escritorio.ts);
// por defecto es falso: las pruebas existentes siguen viendo el conteo del teléfono.
// `movimientoReducido` (spec 022, T1) responde solo a `prefers-reduced-motion`, aparte del
// ancho; por defecto es falso (desplazamiento suave), también en el teléfono.
export function simularAncho({
  movil,
  escritorio = false,
  movimientoReducido = false,
}: {
  movil: boolean
  escritorio?: boolean
  movimientoReducido?: boolean
}) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('prefers-reduced-motion')
        ? movimientoReducido
        : query.includes('pointer: fine')
          ? escritorio && !movil
          : movil,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
  vi.stubGlobal('innerWidth', movil ? 375 : 1440)
}

/** Computador con mouse: ≥ 1024 px y puntero fino. */
export const simularEscritorio = ({ movimientoReducido = false } = {}) =>
  simularAncho({ movil: false, escritorio: true, movimientoReducido })
