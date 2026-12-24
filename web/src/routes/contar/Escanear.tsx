import { Check, Info, Keyboard, ListChecks, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'

import { CountShell } from '@/components/app/CountShell'
import { Escaner } from '@/components/app/Escaner'
import { Aviso, Boton, Panel } from '@/components/kit'
import { normalizarCodigo } from '@/lib/activos'
import { rutaLugar, useCabeceraConteo, useSalaDeTrabajo } from '@/lib/conteo'
import { formatEntero } from '@/lib/format'
import { type ActivoDeLugar, detalleVisible, type Marca, nombreVisible, useEnviarVistos, useLugar } from '@/lib/lugar'
import { useSesionAbierta } from '@/lib/sesiones'
import { cn } from '@/lib/utils'

// Escáner (docs/08 §7.1; spec 004, T8). "Escribir código" siempre está a la mano.
// Spec 027: escaneo continuo. Leer el sticker de un activo que está registrado en el lugar
// donde se cuenta lo guarda como visto, sin abrir nada: la cámara sigue. Lo que necesita
// una decisión abre «Verificar» como siempre: un activo de otro lugar, uno dado de baja,
// uno que no existe (alta), o cuando no hay sesión, lugar elegido o lista cargada.
// Un envío sin respuesta queda a la vista con «Reintentar» y el mismo id (R2); no hay cola
// automática (ADR-002).

type Lectura = { activo: ActivoDeLugar; marca: Marca; estado: 'enviando' | 'guardado' | 'ya_visto' | 'fallo'; motivo?: string }

const TEXTO: Record<Lectura['estado'], string> = { enviando: 'Guardando…', guardado: 'Visto', ya_visto: 'Ya estaba visto', fallo: 'No se guardó' }

function Banda({ lectura }: { lectura: Lectura }) {
  const verde = lectura.estado === 'guardado'
  return (
    <div
      role="status"
      data-lectura={lectura.estado}
      className={cn('flex min-h-18 items-center gap-3 rounded-xl border px-4 py-2.5', verde ? 'border-success bg-success text-primary-foreground' : 'bg-card')}
    >
      {verde ? <Check className="size-6 shrink-0" strokeWidth={3} aria-hidden="true" /> : <Info className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <span className="min-w-0">
        <span className="block text-base font-semibold break-words">{nombreVisible(lectura.activo)}</span>
        <span className={cn('block truncate text-etiqueta font-normal', !verde && 'text-muted-foreground')}>
          {TEXTO[lectura.estado]} · <span className="font-mono">{lectura.activo.codigo}</span> · {detalleVisible(lectura.activo)}
        </span>
      </span>
    </div>
  )
}

export default function Escanear() {
  const navigate = useNavigate()
  const cabecera = useCabeceraConteo()
  const sesion = useSesionAbierta()
  const { sala } = useSalaDeTrabajo()
  const lugar = useLugar(sesion.data?.id, sala)
  const enviar = useEnviarVistos(sesion.data?.id, sala)
  // Una por activo, la última primero.
  const [lecturas, setLecturas] = useState<Lectura[]>([])
  const vigentes = useRef<Lectura[]>([])
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])

  const anotar = useCallback((lectura: Lectura, { alFrente = true } = {}) => {
    const antes = vigentes.current
    const nuevas = alFrente
      ? [lectura, ...antes.filter((l) => l.activo.id !== lectura.activo.id)]
      : antes.map((l) => (l.activo.id === lectura.activo.id ? lectura : l))
    vigentes.current = nuevas
    setLecturas(nuevas)
  }, [])

  const guardar = useCallback(
    async (activo: ActivoDeLugar, marca: Marca) => {
      anotar({ activo, marca, estado: 'enviando' })
      const { guardados, rechazados, fallo } = await enviar({ [activo.id]: marca })
      if (!montado.current) {
        // La persona ya salió de la pantalla: que no se pierda en silencio.
        if (guardados.length === 0) toast.error(`No se guardó ${nombreVisible(activo)} (${activo.codigo}). Vuelve a contarlo.`)
        return
      }
      if (guardados.length > 0) return anotar({ activo, marca, estado: 'guardado' }, { alFrente: false })
      const motivo =
        rechazados.length > 0
          ? 'El activo ya no está vigente.'
          : fallo === 'sesion_cerrada'
            ? 'El administrador cerró la sesión.'
            : fallo && typeof fallo === 'object'
              ? fallo.mensaje
              : 'No hubo respuesta. Reintentar no duplica.'
      anotar({ activo, marca, estado: 'fallo', motivo }, { alFrente: false })
    },
    [anotar, enviar],
  )

  const activos = lugar.data?.activos
  const alLeer = useCallback(
    (texto: string) => {
      const codigo = normalizarCodigo(texto)
      if (!codigo) {
        toast.error(`Ese código no es de un sticker de inventario: ${texto.slice(0, 40)}`)
        return
      }
      const activo = activos?.find((a) => a.codigo === codigo)
      if (!activo) {
        navigate(`/contar/activo/${encodeURIComponent(codigo)}`)
        return
      }
      const previa = vigentes.current.find((l) => l.activo.id === activo.id)
      // La cámara sigue apuntando al mismo sticker: no es otra lectura.
      if (previa && vigentes.current[0] === previa) return
      if (previa?.estado === 'enviando' || previa?.estado === 'fallo') return anotar(previa)
      const marca: Marca = { id: crypto.randomUUID(), metodo: 'escaneo', estado: 'ok', nota: '' }
      if (previa || activo.verificacion) return anotar({ activo, marca, estado: 'ya_visto' })
      void guardar(activo, marca)
    },
    [activos, anotar, guardar, navigate],
  )

  const continuo = Boolean(activos)
  const vistos = activos?.filter((a) => a.verificacion).length ?? 0
  const fallidas = lecturas.filter((l) => l.estado === 'fallo')
  const [ultima, ...anteriores] = lecturas.filter((l) => l.estado !== 'fallo')

  return (
    <CountShell
      titulo={continuo ? lugar.data!.ubicacion.ruta : cabecera.titulo}
      subtitulo={continuo ? `${formatEntero(vistos)} de ${formatEntero(activos!.length)} vistos` : cabecera.subtitulo}
      volver="/contar"
      estadoRed={lecturas.some((l) => l.estado === 'enviando') ? 'enviando' : 'en_linea'}
      secundaria={
        continuo && sala ? (
          <Boton asChild variante="secundario">
            <Link to={rutaLugar(sala)}>
              <ListChecks />
              Ver la lista del lugar
            </Link>
          </Boton>
        ) : undefined
      }
      principal={
        <Boton asChild variante="secundario" tamano="accion">
          <Link to="/contar/escribir">
            <Keyboard />
            Escribir código
          </Link>
        </Boton>
      }
    >
      <h1 className="sr-only">Escanear</h1>
      <Escaner onLectura={alLeer} className={continuo ? 'min-h-[260px]' : undefined} />
      {fallidas.map((l) => (
        <Aviso
          key={l.activo.id}
          tono="aviso"
          titulo={`No se guardó ${nombreVisible(l.activo)} (${l.activo.codigo})`}
          accion={
            <Boton variante="secundario" icono={<RefreshCw />} onClick={() => void guardar(l.activo, l.marca)}>
              Reintentar
            </Boton>
          }
        >
          {l.motivo}
        </Aviso>
      ))}
      {ultima && <Banda lectura={ultima} />}
      {anteriores.length > 0 && (
        <section aria-label="Leídos antes" className="flex flex-col gap-2">
          <h2 className="text-etiqueta font-semibold">Leídos antes</h2>
          <Panel relleno={false}>
            <ul className="divide-y">
              {anteriores.slice(0, 5).map((l) => (
                <li key={l.activo.id} className="flex min-h-control items-center justify-between gap-3 px-4 py-2 text-cuerpo">
                  <span className="min-w-0 truncate">{nombreVisible(l.activo)}</span>
                  <span className="shrink-0 font-mono text-etiqueta font-normal text-muted-foreground">{l.activo.codigo}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      )}
    </CountShell>
  )
}
