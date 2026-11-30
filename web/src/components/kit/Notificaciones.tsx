import type { ComponentProps } from 'react'

import { Toaster } from '@/components/ui/sonner'
import { useIsMobile } from '@/hooks/use-mobile'

// Spec 016, T4 (R2, R7): región de avisos flotantes (toasts) de cada modo. Los shells la
// montan una vez: administración abajo a la derecha (lejos del contenido que se edita) y
// conteo arriba al centro (la barra de acción ocupa la zona del pulgar). Los avisos se
// lanzan con `toast` de sonner; aquí solo vive su superficie (popover, D4).
// Spec 022, T6 (req. 15): `posicionMovil` cambia solo el teléfono (< md). En el teléfono la
// barra de acciones fija y el teclado ocupan el borde de abajo: arriba al centro el aviso se
// ve entero y no tapa «Guardar activo». La región y el botón de cerrar se nombran en español.

type Posicion = NonNullable<ComponentProps<typeof Toaster>['position']>

export type NotificacionesProps = {
  posicion?: Posicion
  /** Posición en el teléfono (< md); por defecto, la misma que `posicion`. */
  posicionMovil?: Posicion
}

export function Notificaciones({ posicion = 'bottom-right', posicionMovil }: NotificacionesProps) {
  const movil = useIsMobile()
  return (
    <div data-kit="notificaciones" className="contents">
      {/* toastOptions reemplaza el de ui/sonner: se repite su clase (cn-toast). */}
      <Toaster
        position={movil && posicionMovil ? posicionMovil : posicion}
        containerAriaLabel="Avisos"
        toastOptions={{ classNames: { toast: 'cn-toast' }, closeButtonAriaLabel: 'Cerrar aviso' }}
      />
    </div>
  )
}
