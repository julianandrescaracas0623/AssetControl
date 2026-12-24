import { ArrowLeftRight, Check, ImageOff, TriangleAlert, Undo2 } from 'lucide-react'
import { useState } from 'react'

import { OtraUbicacion } from '@/components/app/OtraUbicacion'
import { Boton, Campo, Esqueleto, ListaDatos } from '@/components/kit'
import type { Ubicacion } from '@/lib/api/cliente'
import { rutaDe } from '@/lib/catalogo'
import { formatCOP } from '@/lib/format'
import { useImagenFoto } from '@/lib/fotos'
import { type ActivoDeLugar, dato, type Marca, nombreVisible, situacion } from '@/lib/lugar'
import { cn } from '@/lib/utils'

// Ficha del activo al contar por lugar (spec 027): lo que ayuda a reconocerlo (foto, marca,
// modelo, serial) y las novedades (daño, otro lugar, nota). En el teléfono va en una hoja;
// en el computador, en la columna derecha. El precio solo llega al admin (P13).

/** Foto del activo en su caja; sin foto, un ícono (nunca un hueco). */
export function FotoConteo({ fotoId, grande = false, className }: { fotoId: string | null; grande?: boolean; className?: string }) {
  const imagen = useImagenFoto(fotoId, grande ? 'completa' : 'mini')
  return (
    <span data-foto={grande ? 'grande' : 'mini'} className={cn('flex shrink-0 items-center justify-center overflow-hidden bg-muted text-muted-foreground', className)}>
      {imagen.url ? (
        <img src={imagen.url} alt="" className="size-full object-cover" />
      ) : imagen.cargando ? (
        <Esqueleto className="size-full rounded-none" />
      ) : (
        <ImageOff className={grande ? 'size-8' : 'size-5'} aria-hidden="true" />
      )}
    </span>
  )
}

export function FichaConteo({
  activo,
  marca,
  lugarId,
  ubicaciones,
  onMarcar,
  conTitulo = false,
  className,
}: {
  activo: ActivoDeLugar
  marca: Marca | undefined
  lugarId: string
  ubicaciones: Ubicacion[]
  onMarcar: (datos: Partial<Omit<Marca, 'id'>> | null) => void
  /** En la columna del computador; en la hoja, el título es el del diálogo. */
  conTitulo?: boolean
  className?: string
}) {
  const [eligiendo, setEligiendo] = useState(false)
  const s = situacion(activo, marca, lugarId, ubicaciones)
  const nota = marca?.nota ?? activo.verificacion?.nota ?? ''
  // Cambiar algo de un activo ya guardado parte de lo guardado: es otra verificación y
  // cuenta la última (R3).
  const guardado = activo.verificacion
  const encontrada = guardado && guardado.ubicacion_encontrada.id !== lugarId ? guardado.ubicacion_encontrada.id : undefined
  const cambiar = (datos: Partial<Omit<Marca, 'id'>>) =>
    onMarcar(marca || !guardado ? datos : { estado: guardado.estado_fisico, nota: guardado.nota ?? '', otra: encontrada, ...datos })

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <FotoConteo fotoId={activo.foto_id} grande className={cn('w-full', conTitulo ? 'h-44 xl:h-52' : 'h-40 rounded-xl')} />
      <div className={cn('flex flex-col gap-4', conTitulo && 'px-5 pb-5')}>
        {conTitulo && (
          <div>
            <h2 className="text-titulo-seccion">{nombreVisible(activo)}</h2>
            <p className="text-cuerpo text-muted-foreground">
              <span className="font-mono text-foreground">{activo.codigo}</span>
              {' · '}
              <span className={cn('font-medium', s.visto && (s.novedad ? 'text-warning' : 'text-success'))}>{s.texto}</span>
            </p>
          </div>
        )}
        <ListaDatos
          datos={[
            { rotulo: 'Categoría', valor: activo.categoria.nombre },
            { rotulo: 'Marca', valor: dato(activo.marca) },
            { rotulo: 'Modelo', valor: dato(activo.modelo) },
            { rotulo: 'Serial', valor: dato(activo.serial), tipo: 'codigo' },
            activo.estado === 'en_reparacion' && { rotulo: 'Estado', valor: 'En reparación' },
            activo.precio_compra !== undefined && { rotulo: 'Precio de compra', valor: formatCOP(activo.precio_compra), tipo: 'cifra' },
          ]}
        />
        <div className="grid grid-cols-2 gap-separacion">
          <Boton
            variante="secundario"
            icono={<TriangleAlert />}
            aria-pressed={s.danado}
            className={cn('px-2', s.danado && 'border-warning-border bg-warning-soft text-warning hover:bg-warning-soft')}
            onClick={() => cambiar({ estado: s.danado ? 'ok' : 'danado' })}
          >
            Está dañado
          </Boton>
          <Boton
            variante="secundario"
            icono={<ArrowLeftRight />}
            className={cn('px-2', s.otra && 'border-warning-border bg-warning-soft text-warning hover:bg-warning-soft')}
            onClick={() => setEligiendo(true)}
          >
            En otro lugar
          </Boton>
        </div>
        {s.otra && <p className="text-etiqueta font-normal text-muted-foreground">Visto en {s.otra}. No se mueve hasta que el administrador lo aplique.</p>}
        <Campo
          id={`nota-${activo.id}`}
          etiqueta={s.danado ? 'Nota (qué tiene)' : 'Nota (opcional)'}
          value={nota}
          maxLength={120}
          autoComplete="off"
          onChange={(e) => cambiar({ nota: e.target.value })}
        />
        {marca && conTitulo && (
          <Boton variante="fantasma" icono={<Undo2 />} onClick={() => onMarcar(null)}>
            Quitar lo marcado
          </Boton>
        )}
      </div>
      <OtraUbicacion
        abierto={eligiendo}
        onAbierto={setEligiendo}
        esperada={rutaDe(ubicaciones, lugarId)}
        ubicaciones={ubicaciones}
        actual={marca?.otra ?? encontrada ?? lugarId}
        onElegir={(id) => {
          cambiar({ otra: id === lugarId ? undefined : id })
          setEligiendo(false)
        }}
      />
    </div>
  )
}

/** El chulo de la fila: vacío, visto (verde) o con novedad (ámbar). Decorativo. */
export function MarcaVisto({ visto, novedad, className }: { visto: boolean; novedad: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-input bg-card text-primary-foreground',
        visto && (novedad ? 'border-warning bg-warning' : 'border-success bg-success'),
        className,
      )}
    >
      {visto && (novedad ? <TriangleAlert className="size-4" /> : <Check className="size-4.5" strokeWidth={3} />)}
    </span>
  )
}
