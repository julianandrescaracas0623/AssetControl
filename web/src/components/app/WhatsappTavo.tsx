import { Copy, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { Aviso, Boton, Dialogo } from '@/components/kit'
import { mensajeDeError } from '@/lib/api/cliente'
import { type CodigoWhatsapp, numeroLegible, useDesvincularWhatsapp, usePedirCodigoWhatsapp, useVinculoWhatsapp } from '@/lib/whatsapp'

// Spec 035: el diálogo para vincular el WhatsApp de quien está en sesión.

const fechaCorta = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' })

export function DialogoWhatsapp({ abierto, onAbiertoChange }: { abierto: boolean; onAbiertoChange: (abierto: boolean) => void }) {
  const [codigo, setCodigo] = useState<CodigoWhatsapp | null>(null)
  const vinculo = useVinculoWhatsapp({ esperandoCodigo: abierto && codigo !== null })
  const pedir = usePedirCodigoWhatsapp()
  const desvincular = useDesvincularWhatsapp()
  const datos = vinculo.data
  const vinculado = datos?.vinculado ?? null
  // Llegó el vínculo nuevo: el código ya se usó.
  const recienVinculado = codigo !== null && vinculado !== null && datos?.pendiente === false

  function cerrar(siguiente: boolean) {
    if (!siguiente) setCodigo(null)
    onAbiertoChange(siguiente)
  }

  const pedirCodigo = () => pedir.mutate(undefined, { onSuccess: setCodigo, onError: (e) => toast.error(mensajeDeError(e)) })

  return (
    <Dialogo
      abierto={abierto}
      onAbiertoChange={cerrar}
      titulo="Tavo en WhatsApp"
      descripcion="Pregúntale por el sistema, pídele reportes y confirma cambios con un botón, desde tu WhatsApp. Tavo tiene tus mismos permisos."
      pie={
        <Boton variante="secundario" onClick={() => cerrar(false)}>
          Cerrar
        </Boton>
      }
    >
      <div className="flex flex-col gap-4">
        {recienVinculado || (vinculado && !codigo) ? (
          <>
            <Aviso tono="exito" titulo={`Vinculado al número terminado en ${vinculado!.telefono_final}`}>
              {`Desde el ${fechaCorta.format(new Date(vinculado!.desde))}. Escríbele a Tavo al `}
              <span className="whitespace-nowrap">{numeroLegible(datos!.numero ?? '')}</span>.
            </Aviso>
            <div className="flex flex-wrap gap-2">
              <Boton variante="secundario" onClick={pedirCodigo} cargando={pedir.isPending} textoCargando="Pidiendo código…">
                Cambiar de número
              </Boton>
              <Boton variante="peligro" onClick={() => desvincular.mutate(undefined, { onSuccess: () => setCodigo(null), onError: (e) => toast.error(mensajeDeError(e)) })} cargando={desvincular.isPending} textoCargando="Desvinculando…">
                Desvincular
              </Boton>
            </div>
          </>
        ) : codigo ? (
          <>
            <p className="text-cuerpo">Envía este código a Tavo desde el WhatsApp que quieres vincular. Vence en 10 minutos y sirve una sola vez.</p>
            <p className="rounded-md border border-border bg-muted px-4 py-3 text-center font-mono text-xl font-semibold tracking-wider select-all" aria-label={`Código ${codigo.codigo.split('').join(' ')}`}>
              {codigo.codigo}
            </p>
            <div className="flex flex-wrap gap-2">
              <Boton asChild icono={<MessageCircle />}>
                <a href={codigo.enlace} target="_blank" rel="noreferrer">
                  Abrir WhatsApp
                </a>
              </Boton>
              <Boton variante="secundario" icono={<Copy />} onClick={() => void navigator.clipboard?.writeText(codigo.codigo).then(() => toast.success('Código copiado'))}>
                Copiar código
              </Boton>
            </div>
            <p className="text-etiqueta text-muted-foreground">
              Si WhatsApp no se abre, envía el código al <span className="whitespace-nowrap">{numeroLegible(datos?.numero ?? '')}</span>. Esta ventana se actualiza sola al vincularse.
            </p>
          </>
        ) : (
          <div>
            <Boton onClick={pedirCodigo} cargando={pedir.isPending} textoCargando="Pidiendo código…" icono={<MessageCircle />}>
              Vincular mi WhatsApp
            </Boton>
          </div>
        )}
        <p className="text-etiqueta text-muted-foreground">Los mensajes pasan por WhatsApp (Meta) y por el proveedor de la IA. No envíes datos de pacientes.</p>
      </div>
    </Dialogo>
  )
}
