import { Camera, Check, Pin, TriangleAlert, Usb } from 'lucide-react'
import { type ReactNode, type RefObject, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'

import { CampoFoto } from '@/components/app/CampoFoto'
import { CopiarDeParecido } from '@/components/app/CopiarDeParecido'
import { Escaner } from '@/components/app/Escaner'
import { InputSugerido } from '@/components/app/InputSugerido'
import { Aviso, Boton, Dialogo, Fecha, Insignia, ListaDatos, MarcoCampo, Panel, Tecla } from '@/components/kit'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { type Activo, aPrecioCanonico, normalizarCodigo, useActivoPorCodigo } from '@/lib/activos'
import type { Categoria, Rol, Ubicacion } from '@/lib/api/cliente'
import { type AltaActivo, type CampoNoAplica, claseControlAlta, esVacio, pistaEnter, type RecorridoAlta } from '@/lib/altaActivo'
import { rutaDe } from '@/lib/catalogo'
import { formatCOP, NO_APLICA } from '@/lib/format'
import { cn } from '@/lib/utils'

// Piezas comunes de «Registrar activo» (spec 015, T10; R11; Q9 = A; maquetas t10-*): las
// usan el alta de administración y la del modo conteo. Teclado: el `Enter` del lector USB
// en el código pasa a Nombre (no guarda); `Enter` en los demás campos de texto guarda;
// `Ctrl+Enter` (o `Cmd+Enter`) es «Guardar y registrar otro». El estado y el envío siguen
// en `useAltaActivo` (UUID del cliente, idempotente); aquí no se decide nada de dominio.
// Spec 016, T6: presentación con el kit. Marco de campo del kit (etiqueta, ayuda y error
// con los mismos ids), controles sobre blanco con la altura de la densidad (48 px en el
// conteo y en admin < md, 36 px en admin ≥ md), paneles del kit en la columna derecha,
// avisos del kit y teclas del kit (la del botón principal sin relleno: Deuda T1 b).

// Spec 022, T4 (D1, D2, D4): marca, modelo y serial llevan «No aplica» (encendido si y solo
// si el campo está vacío; se envía null); el subtipo empieza igual al nombre; «Guardar y
// registrar otro» conserva solo categoría y ubicación (sin la marca «se conserva»).
// Spec 022, T5 (D3): «Copiar de un parecido» (`CampoCopiar`) copia solo nombre y categoría
// para los dos roles y va después del código y antes de Nombre; sin duplicado del servidor.
// Spec 022, T8 (D7): en la versión de teléfono, Enter pasa al siguiente campo y no guarda
// (`teclasDelAlta` con `recorrido`); cada campo de texto declara su `enterkeyhint`.

export const NOTA_REGISTRAR_OTRO = 'Conserva categoría y ubicación. Lo demás vuelve a empezar.'

/** Pasa a Nombre (salta «Copiar de un parecido»: el lector USB no copia). */
function siguienteDespuesDelCodigo() {
  document.getElementById('nombre')?.focus()
}

/** Atajo de teclado en un botón (solo visible en escritorio; no cambia el nombre accesible). */
export function TeclaBoton({ children, oscura = false }: { children: ReactNode; oscura?: boolean }) {
  return (
    <Tecla soloEscritorio tono={oscura ? 'sobrePrincipal' : 'normal'} className="ml-1">
      {children}
    </Tecla>
  )
}

/** Código normalizado después de una pausa al escribir (para avisar si ya existe). */
function useCodigoEnPausa(texto: string): string | null {
  const [codigo, setCodigo] = useState<string | null>(null)
  useEffect(() => {
    const reloj = setTimeout(() => setCodigo(normalizarCodigo(texto)), 400)
    return () => clearTimeout(reloj)
  }, [texto])
  return codigo
}

/** Código del sticker editable: lector USB, teclado o cámara a pedido. */
export function CampoCodigo({
  alta,
  rutaActivo,
  campoRef,
  className,
}: {
  alta: AltaActivo
  rutaActivo: (codigo: string) => string
  campoRef?: RefObject<HTMLInputElement | null>
  className?: string
}) {
  const { campos, errores } = alta
  const [escaneando, setEscaneando] = useState(false)
  const enPausa = useCodigoEnPausa(campos.codigo)
  // Solo vale si sigue siendo el código del campo (tras «registrar otro» el campo queda
  // vacío antes de que termine la pausa y el código anterior ya existe).
  const codigoEnPausa = enPausa && enPausa === normalizarCodigo(campos.codigo) ? enPausa : null
  const revision = useActivoPorCodigo(codigoEnPausa)
  const existente = alta.existente ?? (codigoEnPausa && revision.data ? { id: revision.data.id, codigo: revision.data.codigo, nombre: revision.data.nombre } : null)
  const errorCodigo = errores.codigo && !alta.existente ? errores.codigo : undefined

  return (
    <div className="flex flex-col gap-3">
      <MarcoCampo id="codigo" etiqueta="Código del sticker" obligatorio error={errorCodigo}>
        <Input
          ref={campoRef}
          id="codigo"
          value={campos.codigo}
          onChange={(e) => alta.cambiar('codigo', e.target.value)}
          onKeyDown={(e) => {
            // El lector USB termina cada lectura con Enter: pasa a Nombre, no guarda.
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
              e.preventDefault()
              e.stopPropagation()
              siguienteDespuesDelCodigo()
            }
          }}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          enterKeyHint="next"
          aria-invalid={Boolean(errorCodigo) || Boolean(existente)}
          aria-describedby={errorCodigo ? 'codigo-error' : 'codigo-estado'}
          className={cn(claseControlAlta(alta), 'font-mono text-lg tracking-wider uppercase md:text-base', className)}
        />
      </MarcoCampo>
      <p className="-mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-etiqueta font-normal text-muted-foreground">
        <span className="hidden items-center gap-1.5 md:flex">
          <Usb className="size-3.5 shrink-0 text-success" aria-hidden="true" />
          El cursor empieza aquí. El lector USB escribe el código y su Enter pasa a Nombre (no guarda).
        </span>
        <Boton variante="fantasma" icono={<Camera />} className="-ml-2 px-2 text-brand-strong" onClick={() => setEscaneando(true)}>
          Usar la cámara
        </Boton>
      </p>
      {/* Spec 022, T6 (req. 15): si el servidor rechazó el código, ya lo anuncia el aviso
          «No se guardó»; la región deja de ser viva para no decirlo dos veces. */}
      <div id="codigo-estado" className="flex flex-wrap items-center justify-between gap-3" aria-live={alta.existente ? 'off' : 'polite'}>
        {codigoEnPausa &&
          !revision.isPending &&
          (existente ? (
            <span className="flex flex-wrap items-center gap-2 text-etiqueta text-destructive">
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              Ese código ya existe: {existente.nombre}
              <Link
                to={rutaActivo(existente.codigo)}
                className="rounded-sm text-brand-strong underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                Abrir activo
              </Link>
            </span>
          ) : revision.data === null ? (
            <Insignia tono="exito" icono={<Check aria-hidden="true" />}>
              Código libre
            </Insignia>
          ) : null)}
        <Confirmacion alta={alta} texto="Revisé que coincide con el sticker: no se puede cambiar después" />
      </div>
      <Dialogo abierto={escaneando} onAbiertoChange={setEscaneando} forma="centrado" titulo="Escanear el sticker" descripcion="Apunta la cámara al código de barras; se lee solo.">
        {escaneando && (
          <Escaner
            className="min-h-[280px]"
            onLectura={(texto) => {
              // Una lectura que no cumple Q1 no toca el campo ni cierra el visor (como el
              // escáner del conteo): se avisa y la cámara sigue buscando.
              const codigo = normalizarCodigo(texto)
              if (!codigo) {
                toast.error(`Ese código no es de un sticker de inventario: ${texto.slice(0, 40)}`)
                return
              }
              alta.cambiar('codigo', codigo)
              setEscaneando(false)
              toast.success('Código leído: revisa que coincida con el sticker')
            }}
          />
        )}
      </Dialogo>
    </div>
  )
}

/** Casilla «coincide con el sticker» (el código no se puede cambiar después). */
export function Confirmacion({ alta, texto }: { alta: AltaActivo; texto: string }) {
  const { errores } = alta
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-control cursor-pointer items-center gap-2.5 text-cuerpo">
        <Checkbox
          checked={alta.confirmado}
          onCheckedChange={(v) => alta.setConfirmado(v === true)}
          aria-invalid={Boolean(errores.confirmado)}
          aria-describedby={errores.confirmado ? 'confirmado-error' : undefined}
          className="size-5 bg-card"
        />
        {texto}
      </label>
      {errores.confirmado && (
        <p id="confirmado-error" className="text-etiqueta font-normal text-destructive">
          {errores.confirmado}
        </p>
      )}
    </div>
  )
}

/** Categoría: lista cerrada de la empresa (cero digitación); resalta si se conservó. */
export function CampoCategoria({
  alta,
  categorias,
  cargando,
  ayuda,
}: {
  alta: AltaActivo
  categorias: Categoria[]
  cargando: boolean
  ayuda?: string
}) {
  const { campos, errores } = alta
  const describedBy = errores.categoria ? 'categoria-error' : ayuda ? 'categoria-ayuda' : undefined
  const sinCategorias = !cargando && categorias.length === 0
  return (
    <MarcoCampo id="categoria" etiqueta="Categoría" obligatorio error={errores.categoria} ayuda={ayuda}>
      <Select value={sinCategorias ? '' : campos.categoria} onValueChange={(v) => alta.cambiar('categoria', v)} disabled={cargando || sinCategorias}>
        <SelectTrigger
          id="categoria"
          aria-invalid={errores.categoria ? true : undefined}
          aria-describedby={describedBy}
          className={claseControlAlta(alta, 'categoria', 'w-full data-[size=default]:h-control')}
        >
          <SelectValue placeholder={cargando ? 'Cargando…' : sinCategorias ? 'No hay opciones' : 'Elige una categoría'} />
        </SelectTrigger>
        <SelectContent>
          {categorias.map((c) => (
            <SelectItem key={c.id} value={c.id} className="min-h-control md:min-h-8">
              {c.nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </MarcoCampo>
  )
}

/**
 * Spec 022, T4 (D1, req. 4): «No aplica» junto al campo. Encendido si y solo si el campo está
 * vacío: tocarlo apagado vacía el campo; tocarlo encendido pone el foco en el campo para
 * escribir. Un botón con `aria-pressed`, nombrado con el campo («Marca: no aplica») y unido
 * a él con `aria-controls`. Mide lo mismo que el control (h-control: 48 px en el teléfono).
 */
function NoAplica({ alta, campo, etiqueta }: { alta: AltaActivo; campo: CampoNoAplica; etiqueta: string }) {
  const encendido = esVacio(alta.campos[campo])
  return (
    <button
      type="button"
      aria-pressed={encendido}
      aria-controls={campo}
      aria-label={`${etiqueta}: ${NO_APLICA.toLowerCase()}`}
      onClick={() => (encendido ? document.getElementById(campo)?.focus() : alta.cambiar(campo, ''))}
      className={cn(
        'inline-flex h-control shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-medium whitespace-nowrap shadow-xs transition-colors motion-reduce:transition-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        encendido ? 'border-brand-border bg-brand-soft text-brand-strong' : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {encendido && <Check className="size-4" aria-hidden="true" />}
      {NO_APLICA}
    </button>
  )
}

/** Un campo con su «No aplica» a la derecha. */
function ConNoAplica({ alta, campo, etiqueta, children }: { alta: AltaActivo; campo: CampoNoAplica; etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2 [&>*:first-child]:min-w-0 [&>*:first-child]:flex-1">
      {children}
      <NoAplica alta={alta} campo={campo} etiqueta={etiqueta} />
    </div>
  )
}

/**
 * Serial, marca, modelo, subtipo y fecha. Abiertos (escritorio) o plegados (teléfono). Con
 * `recorrido` (versión de teléfono, spec 022 T8), cada campo de texto declara su
 * `enterkeyhint`: Enter pasa al siguiente y el serial, el último, cierra el teclado.
 */
export function MasDatos({ alta, plegable = false, recorrido }: { alta: AltaActivo; plegable?: boolean; recorrido?: RecorridoAlta }) {
  const { campos, errores } = alta
  const campos_ = (
    <>
      <MarcoCampo id="marca" etiqueta="Marca">
        <ConNoAplica alta={alta} campo="marca" etiqueta="Marca">
          <InputSugerido campo="marca" id="marca" enterKeyHint={pistaEnter('marca', recorrido)} value={campos.marca} onChange={(e) => alta.cambiar('marca', e.target.value)} maxLength={120} autoComplete="off" className={claseControlAlta(alta, 'marca')} />
        </ConNoAplica>
      </MarcoCampo>
      <MarcoCampo id="modelo" etiqueta="Modelo">
        <ConNoAplica alta={alta} campo="modelo" etiqueta="Modelo">
          <InputSugerido campo="modelo" id="modelo" enterKeyHint={pistaEnter('modelo', recorrido)} value={campos.modelo} onChange={(e) => alta.cambiar('modelo', e.target.value)} maxLength={120} autoComplete="off" className={claseControlAlta(alta, 'modelo')} />
        </ConNoAplica>
      </MarcoCampo>
      <MarcoCampo id="subtipo" etiqueta="Subtipo" ayuda="Empieza igual al nombre; añade el detalle.">
        <InputSugerido campo="subtipo" id="subtipo" enterKeyHint={pistaEnter('subtipo', recorrido)} value={campos.subtipo} onChange={(e) => alta.cambiar('subtipo', e.target.value)} maxLength={120} autoComplete="off" aria-describedby="subtipo-ayuda" className={claseControlAlta(alta, 'subtipo')} />
      </MarcoCampo>
      <MarcoCampo id="serial" etiqueta="Serial" ayuda="No tiene que ser único.">
        <ConNoAplica alta={alta} campo="serial" etiqueta="Serial">
          <Input id="serial" enterKeyHint={pistaEnter('serial', recorrido)} value={campos.serial} onChange={(e) => alta.cambiar('serial', e.target.value)} maxLength={120} autoComplete="off" aria-describedby="serial-ayuda" className={claseControlAlta(alta, 'serial', 'font-mono')} />
        </ConNoAplica>
      </MarcoCampo>
      <MarcoCampo id="fecha" etiqueta="Fecha de compra" error={errores.fecha}>
        <Fecha id="fecha" value={campos.fecha} onChange={(e) => alta.cambiar('fecha', e.target.value)} aria-invalid={Boolean(errores.fecha)} aria-describedby={errores.fecha ? 'fecha-error' : undefined} className={claseControlAlta(alta, 'fecha')} />
      </MarcoCampo>
    </>
  )

  if (plegable) {
    return (
      // montarCerrado (spec 022, T1): una fecha con error plegada se abre al guardar.
      <Panel plegable montarCerrado titulo="Más datos (opcional)">
        <div className="flex flex-col gap-4">{campos_}</div>
      </Panel>
    )
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3 md:p-4">
      <p className="flex items-center justify-between text-etiqueta text-foreground">
        Más datos <span className="font-normal text-muted-foreground">opcional</span>
      </p>
      {/* Dos columnas (antes tres): el campo y su «No aplica» caben sin apretarse. */}
      <div className="grid gap-4 md:grid-cols-2">{campos_}</div>
    </div>
  )
}

export const AYUDA_COPIAR = 'Copia nombre y categoría'

/**
 * «Copiar de un parecido» (spec 022, T5, D3): igual para los dos roles; solo nombre y
 * categoría (el precio no se copia para nadie). Va después del código y antes de Nombre.
 */
export function CampoCopiar({ alta, className, claseBoton }: { alta: AltaActivo; className?: string; claseBoton?: string }) {
  return (
    <CopiarDeParecido
      onCopiar={alta.copiar}
      copiado={alta.copiado}
      ayuda={AYUDA_COPIAR}
      claseContenedor={className}
      className={cn('h-control bg-card md:h-control', claseBoton)}
    />
  )
}

/** Foto opcional: arrastrar o elegir; se sube después de guardar. */
export function TarjetaFoto({ alta }: { alta: AltaActivo }) {
  return (
    <Panel>
      <CampoFoto
        zona
        etiqueta="Foto (opcional)"
        ayuda="Se sube después de guardar el activo, sin la ubicación del teléfono."
        archivo={alta.foto.archivo}
        onElegir={(f) => void alta.foto.elegir(f)}
        deshabilitado={alta.guardando}
      />
    </Panel>
  )
}

/** Resumen de lo que se va a guardar. El precio solo aparece para el admin (P13). */
export function Resumen({
  alta,
  rol,
  categorias,
  ubicaciones,
  children,
}: {
  alta: AltaActivo
  rol: Rol
  categorias: Categoria[]
  ubicaciones: Ubicacion[]
  children?: ReactNode
}) {
  const { campos } = alta
  const precio = aPrecioCanonico(campos.precio)
  const codigo = normalizarCodigo(campos.codigo)
  return (
    <Panel titulo="Resumen">
      <div className="flex flex-col gap-3">
        <ListaDatos
          className="-mt-2 [&>div]:min-h-0 [&>div]:py-2"
          datos={[
            // Spec 020, T7: el «—» sin código va en la fuente normal, como el resto.
            { rotulo: 'Código', valor: codigo ?? '—', tipo: codigo ? 'codigo' : 'texto' },
            { rotulo: 'Nombre', valor: <span className="block truncate">{campos.nombre.trim() || '—'}</span> },
            { rotulo: 'Categoría', valor: categorias.find((c) => c.id === campos.categoria)?.nombre || '—' },
            { rotulo: 'Ubicación', valor: <span className="block truncate">{(campos.ubicacion && rutaDe(ubicaciones, campos.ubicacion)) || '—'}</span> },
            // El contador no recibe el rótulo ni un hueco (P13).
            rol === 'admin' && { rotulo: 'Precio', valor: precio ? formatCOP(precio) : '—', tipo: 'cifra' },
          ]}
        />
        {children}
      </div>
    </Panel>
  )
}

/** Nota de lo que conserva «Guardar y registrar otro». */
export function NotaRegistrarOtro() {
  return (
    <div className="rounded-lg bg-muted px-3 py-2 text-etiqueta font-normal">
      <p className="flex items-center gap-1.5 font-medium">
        <Pin className="size-3.5" aria-hidden="true" />
        «Guardar y registrar otro»
      </p>
      <p className="text-muted-foreground">{NOTA_REGISTRAR_OTRO}</p>
    </div>
  )
}

/**
 * «Varias unidades iguales» (alta del admin, 015-T10): al guardar conserva todo menos
 * código y serial. Spec 016, T8: vive aquí (componente de dominio) para que la pantalla
 * no importe components/ui.
 */
export function VariasUnidades({ activo, onCambio }: { activo: boolean; onCambio: (v: boolean) => void }) {
  return (
    <label className="flex min-h-control cursor-pointer items-start justify-between gap-3 border-t pt-3">
      <span>
        <span className="block text-cuerpo font-medium">Varias unidades iguales</span>
        <span className="block text-etiqueta font-normal text-muted-foreground">Al guardar, conserva todo menos código y serial (también nombre y precio).</span>
      </span>
      <Switch checked={activo} onCheckedChange={onCambio} className="mt-0.5 shrink-0" />
    </label>
  )
}

/**
 * Aviso tras «Guardar y registrar otro»: el activo quedó y se sigue con el siguiente. Spec
 * 022, T6 (req. 15): queda a la vista como registro del último (con «Ver el activo»), pero no
 * se anuncia: el resultado ya lo dice el aviso flotante «Activo creado: …».
 */
export function AvisoRegistrado({ activo, rutaActivo }: { activo: Activo; rutaActivo: (codigo: string) => string }) {
  return (
    <Aviso
      tono="exito"
      titulo="Activo creado"
      anunciar={false}
      accion={
        <Boton asChild variante="secundario">
          <Link to={rutaActivo(activo.codigo)}>Ver el activo</Link>
        </Boton>
      }
    >
      <span>
        {activo.nombre} · <span className="font-mono">{activo.codigo}</span> en {activo.ubicacion.ruta}. Ahora escanea el siguiente sticker.
      </span>
    </Aviso>
  )
}
