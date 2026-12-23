import { CameraOff, RefreshCw, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'

import { CountShell } from '@/components/app/CountShell'
import { Aviso, Boton, Campo, EncabezadoPagina, useIrAlPrimerError } from '@/components/kit'
import { useSimulacion } from '@/lib/simulacion'
import { normalizarCodigo } from '@/lib/activos'
import { useCabeceraConteo } from '@/lib/conteo'

// Entrada manual del código (docs/08 §7.1, CU-VER-05). Con ?estado=error se
// ve como cámara denegada. Mismo camino que un escaneo: existe → verificar;
// no existe → alta.
// Spec 016, T5: el código es el campo protagonista del kit (56 px, mono, centrado) y
// «Buscar» la acción principal de la barra.
// Spec 022, T2 (D5): «Buscar» con un error lleva al código (`useIrAlPrimerError` del kit):
// lo desplaza fuera de la barra fija y le pone el foco; escribir no lo mueve.

export default function Escribir() {
  const { estado } = useSimulacion()
  const navigate = useNavigate()
  const cabecera = useCabeceraConteo()
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const formulario = useRef<HTMLFormElement>(null)
  const [intento, setIntento] = useState(0)
  useIrAlPrimerError(formulario, intento)
  const marcar = (mensaje: string) => {
    setError(mensaje)
    setIntento((n) => n + 1)
  }

  function buscar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!codigo.trim()) return marcar('Escribe el código del sticker')
    // Spec 004: el código se normaliza como en el servidor y la ficha lo resuelve.
    const c = normalizarCodigo(codigo)
    if (!c) return marcar('Ese texto no es un código: usa letras sin tilde, números o - . / _, sin espacios')
    navigate(`/contar/activo/${encodeURIComponent(c)}`)
  }

  return (
    <CountShell
      titulo={cabecera.titulo}
      subtitulo={cabecera.subtitulo}
      volver="/contar/escanear"
      estadoRed="en_linea"
      principal={
        <Boton type="submit" form="buscar-codigo" tamano="accion">
          Buscar
        </Boton>
      }
    >
      <EncabezadoPagina titulo="Escribir código" />
      {estado === 'error' && (
        <Aviso
          tono="aviso"
          icono={<CameraOff aria-hidden="true" />}
          titulo="Sin acceso a la cámara"
          accion={
            <Boton asChild variante="secundario">
              <Link to="/contar/escanear">
                <RefreshCw />
                Reintentar cámara
              </Link>
            </Boton>
          }
        >
          Actívala en los permisos del navegador, o escribe el código del sticker.
        </Aviso>
      )}
      <form id="buscar-codigo" ref={formulario} onSubmit={buscar} noValidate>
        <Campo
          id="codigo"
          tipo="codigo"
          grande
          etiqueta="Código del sticker"
          ayuda="Está impreso debajo de las barras del sticker."
          error={error || undefined}
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value)
            setError('')
          }}
          autoComplete="off"
          enterKeyHint="search"
          // Spec 022 C1, T11 (req. 29, H2): la pantalla existe para teclear el código, así
          // que lo enfoca al abrir (en el teléfono abre el teclado), y el teclado sale en
          // mayúsculas como el código del alta (FormularioAlta); además sin autocorrector.
          // `autoFocus` actúa una sola vez al montar: no compite con useIrAlPrimerError
          // (solo con intento > 0) ni roba el foco después.
          autoFocus
          autoCapitalize="characters"
          autoCorrect="off"
        />
      </form>
      <Boton
        variante="fantasma"
        icono={<Search />}
        className="self-center text-brand-strong"
        onClick={() => toast('Buscar por nombre o serial llega con la spec 004')}
      >
        Buscar por nombre o serial
      </Boton>
    </CountShell>
  )
}
