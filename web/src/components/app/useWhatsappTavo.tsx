import { MessageCircle } from 'lucide-react'
import { useState } from 'react'

import { DialogoWhatsapp } from '@/components/app/WhatsappTavo'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useVinculoWhatsapp } from '@/lib/whatsapp'

// Spec 035: la opción «Tavo en WhatsApp» de los menús de cuenta. Solo aparece si la empresa
// tiene el canal; el diálogo va fuera del menú para no cerrarse con él.
export function useWhatsappTavo() {
  const [abierto, setAbierto] = useState(false)
  const disponible = useVinculoWhatsapp().data?.disponible === true
  const item = disponible ? (
    <DropdownMenuItem className="min-h-control px-2.5" onSelect={() => setAbierto(true)}>
      <MessageCircle />
      Tavo en WhatsApp
    </DropdownMenuItem>
  ) : null
  const dialogo = disponible ? <DialogoWhatsapp abierto={abierto} onAbiertoChange={setAbierto} /> : null
  return { item, dialogo }
}

