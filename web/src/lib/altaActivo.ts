import { useQueryClient } from '@tanstack/react-query'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { type Activo, aPrecioCanonico, CLAVE_ACTIVOS, type CuerpoAlta, normalizarCodigo, useCrearActivo } from '@/lib/activos'
import { api, ErrorApi, mensajeDeError } from '@/lib/api/cliente'
import { type EstadoSubida, useFotoPendiente } from '@/lib/fotos'
import { useApiAutenticada } from '@/lib/sesion'
import { cn } from '@/lib/utils'

// Estado y envío del formulario de alta (spec 004, T6; R3, R4, R6, Q3): lo comparten el
// alta del modo conteo y la de administración, cada una con su diseño.
// - El `id` del activo se genera al abrir el formulario y se reutiliza en cada
//   reintento: reenviar nunca duplica (R4). Cambia solo al empezar otro activo.
// - Copiar de un parecido (spec 022, T5, D3): para los dos roles rellena solo nombre y
//   categoría, editables. No toca ubicación, marca, modelo, serial, fecha ni precio (los dos
//   roles escriben el precio). El subtipo sigue al nombre copiado si no se tocó. El alta es
//   normal (`CrearActivoBody`, sin `copiar_de`); `copiado` solo dice qué se copió.
// - Foto opcional (spec 012, R1, R2): se sube después de crear el activo, aparte. Con la
//   pantalla de «Activo creado», su estado se ve ahí con «Reintentar»; si el formulario
//   sigue con otro activo («Guardar y registrar otro», varias unidades), sube en segundo
//   plano y avisa con un mensaje (también con «Reintentar», mismo `id`).
// - Spec 015, T10; spec 022, T4 (D4): «Guardar y registrar otro» (`registrarOtro`) conserva
//   solo categoría y ubicación y empieza lo demás de cero (el precio nunca se arrastra).
//   `ubicacionPorDefecto` (la sala de trabajo del conteo) llena la ubicación mientras no se
//   elija otra.
// - Spec 022, T4 (D1): «No aplica» de marca, modelo y serial no es un estado aparte: está
//   encendido si y solo si el campo está vacío, y el cuerpo manda `null` (nunca el texto).
// - Spec 022, T4 (D2): mientras no se toca, el subtipo se deriva del nombre al pintar (no se
//   guarda una copia). Tocarlo lo suelta hasta que el formulario empieza otro activo
//   («registrar otro», «Registrar otro»); «Varias unidades iguales» lo deja como está.
// - Spec 022, T1 (D5): `intento` sube con cada intento de guardar que deja errores por campo
//   (de la web o del servidor). Las pantallas lo pasan a `useIrAlPrimerError` del kit; como
//   no depende de `errores`, escribir no mueve el foco.
// - Spec 022, T6 (D6, req. 12–15): los resultados se avisan con `toast` (la región de avisos
//   la montan AppShell y Maqueta). Alta creada: «Activo creado: <nombre> · <código>» (sin
//   precio, para ningún rol). Alta que falla: «No se guardó: <mensaje>»; si es de red o 5xx,
//   con «Reintentar», que vuelve a guardar con el mismo `id` (y las mismas opciones). Lo que
//   la web detecta antes de enviar no avisa: basta con ir al campo (T1). Foto (en «Activo
//   creado» y en segundo plano): «Foto guardada: …» o «La foto de … no se subió. <motivo>»,
//   persistente y con «Reintentar» (mismo `id` de foto). Cada subida guarda su archivo y su
//   `id`, así que el aviso puede reintentar aunque el formulario ya siga con otro activo.

export type CampoAlta =
  | 'codigo'
  | 'nombre'
  | 'precio'
  | 'categoria'
  | 'ubicacion'
  | 'serial'
  | 'marca'
  | 'modelo'
  | 'subtipo'
  | 'fecha'
export type ErroresAlta = Partial<Record<CampoAlta | 'confirmado', string>>
export type ActivoResumen = { id: string; codigo: string; nombre: string }

/** Campos con el control «No aplica» (spec 022, D1). */
export type CampoNoAplica = 'marca' | 'modelo' | 'serial'

/** Spec 022, D1: «No aplica» encendido si y solo si el campo está vacío (se envía null). */
export const esVacio = (texto: string) => texto.trim() === ''

const VACIO: Record<CampoAlta, string> = {
  codigo: '',
  nombre: '',
  precio: '',
  categoria: '',
  ubicacion: '',
  serial: '',
  marca: '',
  modelo: '',
  subtipo: '',
  fecha: '',
}

const opcional = (texto: string) => texto.trim() || null

/** Lo que dura a la vista un aviso de error del alta sin «Reintentar» (ms). */
const DURA_ERROR = 8000

type OpcionesEnvio = { confirmarCodigo?: boolean; alCrear?: (activo: Activo) => void }
type EstadoFotoCreado = { estado: EstadoSubida; error: string | null }
const SIN_FOTO: EstadoFotoCreado = { estado: 'sin_foto', error: null }
type IdAviso = string | number

/**
 * Aviso de fallo vigente de cada foto (por `id` de foto). Cada intento cierra el anterior y
 * abre uno nuevo con su propio id: sonner no revive un aviso que se está cerrando (el que
 * se cierra al tocar «Reintentar»), así que reusar el id escondería el resultado.
 */
const avisosDeFoto = new Map<string, IdAviso>()

function cerrarAvisoError(aviso: { current: IdAviso | null }) {
  if (aviso.current !== null) toast.dismiss(aviso.current)
  aviso.current = null
}

/** Errores del servidor que señalan un campo del formulario (req. 2). */
const CAMPO_DEL_ERROR: Partial<Record<string, CampoAlta>> = {
  codigo_existente: 'codigo',
  codigo_invalido: 'codigo',
  precio_invalido: 'precio',
  ubicacion_invalida: 'ubicacion',
}

export function useAltaActivo({
  codigoInicial = '',
  ubicacionInicial = '',
  ubicacionPorDefecto,
}: {
  codigoInicial?: string
  ubicacionInicial?: string
  /** Ubicación sugerida (la sala de trabajo) mientras no se elija una. */
  ubicacionPorDefecto?: string
}) {
  const crear = useCrearActivo()
  const foto = useFotoPendiente()
  const conToken = useApiAutenticada()
  const cliente = useQueryClient()
  const id = useRef(crypto.randomUUID())
  const [crudos, setCampos] = useState({ ...VACIO, codigo: codigoInicial, ubicacion: ubicacionInicial })
  const [subtipoTocado, setSubtipoTocado] = useState(false)
  const campos = {
    ...crudos,
    ubicacion: crudos.ubicacion || ubicacionPorDefecto || '',
    subtipo: subtipoTocado ? crudos.subtipo : crudos.nombre,
  }
  // Campos que conservó «registrar otro» (se resaltan hasta que se cambian) y una ronda que
  // sube cada vez que el formulario queda listo para el siguiente sticker (para el foco).
  // Se guardan los candidatos; se resaltan solo los que tienen valor en el estado actual
  // (los callbacks de guardado corren tras la respuesta y no leen `campos` del clic).
  const [candidatos, setConservados] = useState<ReadonlySet<CampoAlta>>(new Set())
  const conservados: ReadonlySet<CampoAlta> = new Set([...candidatos].filter((c) => campos[c]))
  const [ronda, setRonda] = useState(0)
  const [confirmado, setConfirmado] = useState(false)
  const [copiado, setCopiado] = useState<Activo | null>(null)
  const [errores, setErrores] = useState<ErroresAlta>({})
  const [intento, setIntento] = useState(0)
  const [creado, setCreado] = useState<Activo | null>(null)
  const [existente, setExistente] = useState<ActivoResumen | null>(null)
  // Foto del activo de «Activo creado»: su estado en la pantalla y lo necesario para
  // reintentarla (mismo archivo y mismo `id`).
  const [fotoCreado, setFotoCreado] = useState<EstadoFotoCreado>(SIN_FOTO)
  const fotoDelCreado = useRef<{ activo: Activo; archivo: Blob; fotoId: string } | null>(null)
  const idCreado = useRef<string | null>(null)
  // Aviso de error del alta: uno por formulario (cada intento cierra el anterior; id nuevo,
  // ver `avisosDeFoto`) y su «Reintentar», que llama al `enviar` del último render con las
  // opciones del intento.
  const avisoError = useRef<IdAviso | null>(null)
  const ultimoEnvio = useRef<OpcionesEnvio>({})
  const reintentar = useRef(() => {})
  // Guarda síncrona: `isPending` llega en el siguiente render; esto evita un segundo envío
  // en el mismo instante (Enter sostenido, envío implícito del formulario).
  const enVuelo = useRef(false)

  function cambiar(campo: CampoAlta, valor: string) {
    setCampos((actual) => ({ ...actual, [campo]: valor }))
    if (campo === 'subtipo') setSubtipoTocado(true)
    if (campo === 'codigo') setExistente(null)
    if (candidatos.has(campo)) setConservados((actual) => new Set([...actual].filter((c) => c !== campo)))
  }

  /**
   * Spec 022, D3: solo nombre y categoría. El precio del parecido no se lee nunca (tampoco
   * para el admin), así que no hay precio que filtrar por rol. El subtipo no se escribe:
   * si no se tocó, se deriva del nombre al pintar; si se tocó, se respeta.
   */
  function copiar(activo: Activo) {
    setCopiado(activo)
    setCampos((actual) => ({ ...actual, nombre: activo.nombre, categoria: activo.categoria.id }))
    // La categoría ya no es la que conservó «registrar otro»: deja de resaltarse.
    if (candidatos.has('categoria')) setConservados((actual) => new Set([...actual].filter((c) => c !== 'categoria')))
  }

  function validar(confirmarCodigo: boolean): { errores: ErroresAlta; cuerpo?: CuerpoAlta } {
    const e: ErroresAlta = {}
    const codigo = normalizarCodigo(campos.codigo)
    if (!campos.codigo.trim()) e.codigo = 'Escanea o escribe el código del sticker'
    else if (!codigo) e.codigo = 'El código usa letras sin tilde, números o - . / _, sin espacios (máximo 40)'
    else if (confirmarCodigo && !confirmado) e.confirmado = 'Confirma que el código coincide con el sticker'
    if (!campos.ubicacion) e.ubicacion = 'Elige la ubicación'
    const precio = aPrecioCanonico(campos.precio)
    if (!campos.nombre.trim()) e.nombre = 'Escribe el nombre'
    if (!campos.precio.trim()) e.precio = 'Escribe el precio'
    else if (!precio) e.precio = 'Escribe el precio en pesos, por ejemplo 389.900'
    if (!campos.categoria) e.categoria = 'Elige la categoría'
    if (campos.fecha && campos.fecha > new Date().toISOString().slice(0, 10)) e.fecha = 'La fecha no puede ser futura'
    if (Object.keys(e).length > 0) return { errores: e }
    return {
      errores: e,
      cuerpo: {
        id: id.current,
        codigo: codigo!,
        nombre: campos.nombre.trim(),
        precio_compra: precio!,
        categoria_id: campos.categoria,
        ubicacion_id: campos.ubicacion,
        serial: opcional(campos.serial),
        marca: opcional(campos.marca),
        modelo: opcional(campos.modelo),
        subtipo: opcional(campos.subtipo)?.slice(0, 120) ?? null,
        fecha_compra: campos.fecha || null,
      },
    }
  }

  // «Reintentar» del aviso usa siempre el `enviar` vigente (lee los campos de ahora, con el
  // mismo `id`). Al salir de la pantalla, el aviso de error se cierra: ya no hay formulario.
  useEffect(() => {
    reintentar.current = () => enviar(ultimoEnvio.current)
  })
  useEffect(() => () => cerrarAvisoError(avisoError), [])

  function avisarError(mensaje: string, reintentable: boolean) {
    cerrarAvisoError(avisoError)
    avisoError.current = toast.error(`No se guardó: ${mensaje}`, {
      // Con «Reintentar» queda hasta que se use o se cierre; sin él, un rato para leerlo.
      duration: reintentable ? Infinity : DURA_ERROR,
      closeButton: reintentable,
      action: reintentable ? { label: 'Reintentar', onClick: () => reintentar.current() } : undefined,
    })
  }

  function enviar(opciones: OpcionesEnvio = {}) {
    if (enVuelo.current) return
    const { confirmarCodigo = true, alCrear } = opciones
    const { errores: e, cuerpo } = validar(confirmarCodigo)
    setErrores(e)
    if (!cuerpo) {
      // Error que la web detecta antes de enviar (req. 13): sin aviso; T1 lleva al campo.
      setIntento((n) => n + 1)
      return
    }
    ultimoEnvio.current = opciones
    cerrarAvisoError(avisoError)
    const archivo = foto.archivo
    enVuelo.current = true
    crear.mutate(cuerpo, {
      onSettled: () => {
        enVuelo.current = false
      },
      onSuccess: ({ activo }) => {
        const titulo = `Activo creado: ${activo.nombre} · ${activo.codigo}`
        if (alCrear) {
          toast.success(titulo, { description: 'El formulario está listo para el siguiente sticker.' })
          alCrear(activo)
          if (archivo) void subirFoto(activo, archivo, crypto.randomUUID())
          return
        }
        toast.success(titulo)
        idCreado.current = activo.id
        setCreado(activo)
        if (archivo) {
          const pendiente = { activo, archivo, fotoId: crypto.randomUUID() }
          fotoDelCreado.current = pendiente
          void subirFoto(pendiente.activo, pendiente.archivo, pendiente.fotoId)
        }
      },
      onError: (error) => {
        if (!(error instanceof ErrorApi)) {
          avisarError('Ocurrió un error inesperado. Intenta de nuevo.', true)
          return
        }
        const campo = CAMPO_DEL_ERROR[error.code]
        if (campo) {
          if (error.code === 'codigo_existente') {
            const cuerpoError = error.cuerpo as { activo?: ActivoResumen } | undefined
            setExistente(cuerpoError?.activo ?? null)
          }
          setErrores({ [campo]: error.message })
          setIntento((n) => n + 1)
          avisarError(error.message, false)
        } else if (error.status === 404) {
          avisarError('La categoría o la ubicación ya no existe. Vuelve a elegirlas.', false)
        } else if (error.code === 'solicitud_invalida') {
          avisarError(`${error.message} Revisa los datos opcionales.`, false)
        } else {
          avisarError(error.message, error.status === 0 || error.status >= 500)
        }
      },
    })
  }

  /**
   * Sube la foto de un activo recién creado y avisa el resultado. Si es el de «Activo
   * creado», también pinta su estado en la pantalla. El aviso de fallo no se cierra solo y
   * su «Reintentar» usa el mismo archivo y el mismo `id` de foto (no duplica), aunque el
   * formulario ya siga con otro activo.
   */
  async function subirFoto(activo: Activo, archivo: Blob, fotoId: string) {
    const enPantalla = () => idCreado.current === activo.id
    const cual = `${activo.nombre} · ${activo.codigo}`
    const previo = avisosDeFoto.get(fotoId)
    if (previo !== undefined) toast.dismiss(previo)
    avisosDeFoto.delete(fotoId)
    if (enPantalla()) setFotoCreado({ estado: 'subiendo', error: null })
    try {
      await conToken((t) => api.subirFotoActivo(t, activo.id, { id: fotoId, archivo }))
      void cliente.invalidateQueries({ queryKey: CLAVE_ACTIVOS })
      if (enPantalla()) setFotoCreado({ estado: 'subida', error: null })
      toast.success(`Foto guardada: ${cual}`)
    } catch (error) {
      const motivo = mensajeDeError(error)
      if (enPantalla()) setFotoCreado({ estado: 'error', error: motivo })
      const aviso = toast.error(`La foto de ${cual} no se subió. ${motivo}`, {
        duration: Infinity,
        closeButton: true,
        action: { label: 'Reintentar', onClick: () => void subirFoto(activo, archivo, fotoId) },
      })
      avisosDeFoto.set(fotoId, aviso)
    }
  }

  /** Reintenta la foto del activo recién creado (mismo `id`: no duplica). */
  function reintentarFoto() {
    const pendiente = fotoDelCreado.current
    if (pendiente) void subirFoto(pendiente.activo, pendiente.archivo, pendiente.fotoId)
  }

  function otro({ conservarUbicacion = true }: { conservarUbicacion?: boolean } = {}) {
    id.current = crypto.randomUUID()
    foto.limpiar()
    // Si la foto de «Activo creado» falló, sigue en su aviso (con su «Reintentar»).
    idCreado.current = null
    fotoDelCreado.current = null
    setFotoCreado(SIN_FOTO)
    setCampos((actual) => ({ ...VACIO, ubicacion: conservarUbicacion ? actual.ubicacion || ubicacionPorDefecto || '' : '' }))
    setSubtipoTocado(false)
    setConservados(new Set())
    setRonda((r) => r + 1)
    setConfirmado(false)
    setCopiado(null)
    setErrores({})
    setCreado(null)
    setExistente(null)
    crear.reset()
  }

  /**
   * «Guardar y registrar otro» (spec 022, D4): nuevo `id`; conserva solo categoría y
   * ubicación. Código, nombre, precio, fecha, foto y la copia quedan vacíos; marca, modelo y
   * serial vuelven a «No aplica» y el subtipo vuelve a seguir al nombre. Lo conservado sale
   * del estado actual (se llama tras la respuesta del servidor).
   */
  function registrarOtro() {
    id.current = crypto.randomUUID()
    foto.limpiar()
    setCampos((actual) => ({ ...VACIO, categoria: actual.categoria, ubicacion: actual.ubicacion || ubicacionPorDefecto || '' }))
    setSubtipoTocado(false)
    setConservados(new Set(['categoria', 'ubicacion']))
    setConfirmado(false)
    setCopiado(null)
    setErrores({})
    setCreado(null)
    setExistente(null)
    setRonda((r) => r + 1)
    crear.reset()
  }

  /**
   * Otra unidad igual: conserva los datos y limpia código y serial, que vuelve a «No aplica»
   * (nuevo `id`). El subtipo sigue como estaba: copiado del nombre o tocado.
   */
  function siguienteUnidad() {
    id.current = crypto.randomUUID()
    foto.limpiar()
    setCampos((actual) => ({ ...actual, ubicacion: actual.ubicacion || ubicacionPorDefecto || '', codigo: '', serial: '' }))
    setRonda((r) => r + 1)
    setConfirmado(false)
    setErrores({})
    setExistente(null)
    crear.reset()
  }

  return {
    foto,
    fotoCreado,
    reintentarFoto,
    siguienteUnidad,
    registrarOtro,
    conservados,
    ronda,
    campos,
    cambiar,
    confirmado,
    setConfirmado,
    copiado,
    copiar,
    errores,
    intento,
    enviar,
    guardando: crear.isPending,
    creado,
    existente,
    otro,
  }
}

export type AltaActivo = ReturnType<typeof useAltaActivo>

/** Resalta la categoría o la ubicación que conservó «Guardar y registrar otro» hasta que se cambia. */
export const claseConservado = (alta: Pick<AltaActivo, 'conservados'>, campo: CampoAlta) => (alta.conservados.has(campo) ? 'border-brand-border bg-brand-soft' : undefined)

/**
 * Spec 016, T6: clases de un control de una línea del alta. La altura de la densidad
 * (h-control), 16 px en el teléfono y, sobre blanco, salvo que esté resaltado como
 * conservado (fondo cobalto suave): nunca los dos fondos a la vez.
 */
export function claseControlAlta(alta: Pick<AltaActivo, 'conservados'>, campo?: CampoAlta, extra?: string) {
  return cn('h-control px-3 text-base shadow-xs md:text-sm', (campo && claseConservado(alta, campo)) || 'bg-card', extra)
}

// Spec 015, T10: teclas del formulario de alta (lo usan las dos pantallas).
const NO_TEXTO = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color', 'image'])

/**
 * Spec 022, T8 (D7, req. 20): recorrido de Enter en la versión de teléfono, por ids del DOM.
 * Dos tramos: el principal (código → Nombre → Precio → Categoría y Ubicación, solo si están
 * vacías) y «Más datos» (Marca → Modelo → Subtipo → Serial; la fecha es un calendario, no
 * abre teclado). Enter en el último campo de un tramo cierra el teclado.
 */
export type RecorridoAlta = ReadonlyArray<ReadonlyArray<CampoAlta>>

const MAS_DATOS: ReadonlyArray<CampoAlta> = ['marca', 'modelo', 'subtipo', 'serial']

export function recorridoDelTelefono(campos: Pick<Record<CampoAlta, string>, 'categoria' | 'ubicacion'>): RecorridoAlta {
  const principal: CampoAlta[] = ['codigo', 'nombre', 'precio']
  if (!campos.categoria) principal.push('categoria')
  if (!campos.ubicacion) principal.push('ubicacion')
  return [principal, MAS_DATOS]
}

/**
 * `enterkeyhint` de un campo de texto en el teléfono: `next` si Enter pasa a otro campo,
 * `done` si es el último de su tramo. Fuera del teléfono, nada (Enter guarda: spec 015).
 */
export function pistaEnter(campo: CampoAlta, recorrido: RecorridoAlta | undefined): 'next' | 'done' | undefined {
  if (!recorrido) return undefined
  const tramo = recorrido.find((t) => t.includes(campo))
  if (!tramo) return 'done'
  return tramo.indexOf(campo) < tramo.length - 1 ? 'next' : 'done'
}

/** Pasa al siguiente campo del recorrido que exista en el formulario; si no hay, quita el foco. */
function pasarAlSiguiente(formulario: HTMLFormElement, destino: HTMLElement, recorrido: RecorridoAlta) {
  const tramo = recorrido.find((t) => t.includes(destino.id as CampoAlta)) ?? []
  for (const campo of tramo.slice(tramo.indexOf(destino.id as CampoAlta) + 1)) {
    const siguiente = document.getElementById(campo)
    if (siguiente && formulario.contains(siguiente) && !siguiente.hasAttribute('disabled')) {
      siguiente.focus()
      return
    }
  }
  // Último campo: sin foco en un campo de texto, el teléfono baja el teclado.
  destino.blur()
}

/**
 * Teclas del formulario de alta. Solo actúa sobre lo que está dentro del formulario en el
 * DOM: las listas y diálogos de los selectores (portales) quedan fuera.
 *
 * Con `recorrido` (versión de teléfono, spec 022 T8), Enter en un campo de texto pasa al
 * siguiente del recorrido y nunca guarda (con ningún modificador ni por el envío implícito
 * del formulario); se guarda con el botón de la barra. Sin él, lo de la spec 015.
 */
export function teclasDelAlta(
  e: KeyboardEvent<HTMLFormElement>,
  {
    guardar,
    guardarYOtro,
    ocupado,
    recorrido,
  }: { guardar: () => void; guardarYOtro: () => void; ocupado: boolean; recorrido?: RecorridoAlta },
) {
  if (recorrido) {
    if (e.key !== 'Enter') return
    const destino = e.target
    if (!(destino instanceof HTMLInputElement) || NO_TEXTO.has(destino.type) || !e.currentTarget.contains(destino)) return
    // Req. 20: Enter NUNCA guarda, con o sin modificadores (también una tableta con teclado
    // Bluetooth): siempre sin envío implícito. Con modificadores, durante una composición
    // (IME) o con la tecla sostenida, tampoco se pasa de campo.
    e.preventDefault()
    if (e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || e.repeat || e.nativeEvent.isComposing) return
    pasarAlSiguiente(e.currentTarget, destino, recorrido)
    return
  }
  if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.altKey || e.shiftKey) return
  if (e.repeat) {
    // Tecla sostenida: no guarda y tampoco deja el envío implícito del formulario.
    e.preventDefault()
    return
  }
  const destino = e.target instanceof HTMLElement ? e.target : null
  if (!destino || !e.currentTarget.contains(destino)) return
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault()
    if (!ocupado) guardarYOtro()
    return
  }
  if (!(destino instanceof HTMLInputElement) || NO_TEXTO.has(destino.type)) return
  e.preventDefault()
  if (!ocupado) guardar()
}
