# Plan 022 — Alta rápida en el teléfono

**Estado:** G1–G3 aprobadas por el humano el 2026-11-29. T1 HECHA y aprobada por el reviewer el 2026-11-29 (detalle en `tasks.md`); sigue T2. P-022-1 = (a) y P-022-2 = (a) (ver `spec.md`). Sin migraciones y sin dependencias nuevas. Casi todo es web. El único cambio de backend es el texto «No aplica» en el Excel de la lista de activos (`backend/app/activos/exportar.py`).

Parte de `spec.md`. El servidor sigue siendo la autoridad del alta: valida el cuerpo, convierte los opcionales vacíos en `NULL` (`_texto_opcional`) y decide quién ve el precio. La web solo cambia qué se prellena, qué se conserva, cómo se avisa y cómo se llega al error.

## Arquitectura

### Base de datos

Sin cambios. No hay migración, ni columna nueva, ni un valor centinela «No aplica». `marca`, `modelo`, `serial` y `subtipo` siguen siendo `text null` (docs/03:104-105). Los activos existentes no se tocan. No hay nada que revertir en la base.

### Backend

- **`POST /activos`**: sin cambios. La web deja de mandar `copiar_de`, y el alta pasa siempre por `datos_de_alta` (`service.py:288`). `datos_de_duplicado` (`service.py:317`), la rama `if "copiar_de" in body` de `routes.py:105`, `DuplicarActivoBody` de `openapi.yaml` y sus pruebas (`test_activos_api.py:360-421`, `test_activos_busqueda.py:225`, `test_openapi.py:792`) se quedan como están.
- **Hallazgo (D3):** el coordinator pidió confirmar que «Duplicar» del conteo (`web/src/routes/contar/Verificar*`) usa `datos_de_duplicado`. No lo usa. En `web/src` el único que envía `copiar_de` es `altaActivo.ts:134`: el alta del contador cuando copia de un parecido. `Verificar.tsx:472` solo enlaza a `/contar/nuevo?codigo=`. No hay un botón «Duplicar» en la ficha. Tras esta spec, `copiar_de` no tiene quien lo llame en la web. Queda como deuda en `tasks.md`.
- **`GET /activos`**: sin cambios. Con la spec 021, la página se arma con una sola consulta, así que la búsqueda de «Copiar» ya es rápida en el servidor. «Copiar» pide `q` y la primera página. Las filas ya traen `categoria.nombre` y `ubicacion.ruta`, y al contador no le llega `precio_compra`.
- **`GET /activos/exportar`** (T7): en `exportar.py`, las celdas de Serial, Marca y Modelo usan una función nueva (por ejemplo, `_o_no_aplica`) que devuelve `"No aplica"` cuando el valor es `None` o solo tiene espacios. Subtipo y Fecha de compra siguen con `_texto` (celda vacía). La constante del texto vive en ese módulo. Cabeceras, orden de columnas, tope de 5.000, `413`, rol y filtros no cambian. No se toca `backend/app/conteo/exportar.py` (el informe congelado, req. 17).
- **`GET /activos/sugerencias`**: sin cambios. P-022-1 = (a) se filtra en la web (req. 6a): no toca SQL, ni el contrato, ni los datos. Filtrar en el servidor sería igual de corto, pero cambiaría una consulta con `tenant_id`/RLS y pediría security-reviewer sin ganar nada.

### Web

#### Pieza del kit «ir al primer error» (T1, D5)

- Una función del kit en `web/src/components/kit/` (nombre a elección del designer, por ejemplo `irAlPrimerError(contenedor)`), exportada en `kit/index.ts`:
  1. Busca, en el orden del DOM dentro del formulario, el primer control con `aria-invalid="true"`.
  2. Si está dentro de un `Panel plegable` cerrado, lo abre antes. Hoy `Panel` guarda `abierto` dentro (`useState(abiertoInicial)`). Hay que darle una forma de abrirse desde fuera: estado controlado opcional (`abierto` / `onAbiertoChange`), o un atributo `data-plegado` más un evento que el `Panel` escucha. Lo elige el designer. Sin la opción, `Panel` hace lo de hoy.
  3. Desplaza con `scrollIntoView({ block: 'center' })` (`behavior: 'smooth'`, o `'auto'` con `prefers-reduced-motion`). Pone el foco con `focus({ preventScroll: true })`. Con cabecera pegajosa y barra fija, el control necesita `scroll-margin` para no quedar tapado. Puede ir como clase en `claseControlAlta` y en `Campo`, o como `scroll-padding` del contenedor.
- **Cuándo se llama:** después de que se pintan los errores de un **intento de guardar**: un contador de intentos que sube en `enviar` y en el `onError` del servidor, y un efecto que depende de ese contador, no de `errores`. Así, escribir no mueve el foco (req. 3).
- **Requisito para cada control:** que lleve `aria-invalid` cuando tiene error. Hoy lo llevan Nombre, código, la casilla de confirmación, el `SelectTrigger` de categoría y la fecha. El `LocationPicker` del alta solo cambia el borde (`errores.ubicacion && 'border-destructive'`). T1 le pasa `aria-invalid` y `aria-describedby`. El precio (`Campo tipo="dinero"`) ya los pone si recibe `error`.
- `useAltaActivo` expone el contador de intentos o llama a la pieza desde las dos pantallas. Lo decide el designer, siempre con una sola implementación para `/app/activos/nuevo` y `/contar/nuevo`.

#### Inventario de formularios con obligatorios (T2, T3)

Encontrado por búsqueda de `obligatorio`, `required` y `<form` en `web/src` (sin pruebas). El designer lo confirma al empezar T2 y anota lo que falte:

| Formulario | Archivo | Obligatorios | Hoy |
|---|---|---|---|
| Editar activo (ficha y lista) | `components/app/EditarActivo.tsx` | nombre, precio (admin), categoría | `noValidate`, errores propios |
| Mover / dar de baja | `components/app/AccionesActivo.tsx` | destino; motivo, y el detalle si el motivo es «otro» | diálogo, errores propios |
| Abrir sesión | `routes/admin/Sesiones.tsx` | dos campos `obligatorio` | `noValidate` |
| Empresa | `routes/admin/Empresa.tsx` | nombre, dirección | `noValidate` + `required` |
| Invitar usuario | `routes/admin/Usuarios.tsx` | a confirmar | sin `noValidate` |
| Categorías, Ubicaciones | `routes/admin/Categorias.tsx`, `Ubicaciones.tsx` | nombre | sin `noValidate` |
| Escribir código (conteo) | `routes/contar/Escribir.tsx` | código | `noValidate` |
| Acceso | `routes/Login.tsx`, `Invitacion.tsx`, `RecuperarContrasena.tsx`, `NuevaContrasena.tsx`, `CambiarContrasena.tsx` | correo, contraseñas | sin `noValidate` (el navegador valida `required`) |
| Consola | `routes/plataforma/Entrar.tsx`, `modulos/empresas/NuevaEmpresa.tsx`, `EditarEmpresa.tsx` (`CamposFicha`), `modulos/usuarios/EditarUsuario.tsx`, `RestablecerContrasena.tsx` | nombre, dirección, rol, contraseña | mezcla |

- **T2:** los formularios de la clínica y de acceso (todas las filas salvo «Consola»). **T3:** los de la consola `/plataforma`.
- Un formulario sin `noValidate`, en el que el navegador ya lleva al primer `required` vacío, se anota como «ya cumple» con una prueba (spec, criterio de D5), sin rehacerlo. Si tiene validación propia además de `required` (por ejemplo, contraseñas que no coinciden), sí usa la pieza.
- Los diálogos (`Dialogo` del kit) desplazan dentro de su propio cuerpo: la pieza usa el contenedor del formulario, no la ventana.

#### Campos del alta (T4, D1, D2, D4)

`web/src/lib/altaActivo.ts`:

- **«No aplica» (D1):** no hace falta estado nuevo. «Encendido» es `campos.marca.trim() === ''` (igual con modelo y serial). Tocar el control apagado llama a `cambiar(campo, '')`. Tocar el encendido enfoca el campo. El cuerpo ya manda `opcional(...)`, que da `null` con el campo vacío. Una constante `NO_APLICA = 'No aplica'` vive en `web/src/lib/` (por ejemplo, `lib/format.ts`). La usan T4 y T7.
- **Espejo del subtipo (D2):** una bandera `subtipoTocado` en el hook. Mientras está en `false`, `campos.subtipo` se deriva del nombre al pintar (como hoy `campos.ubicacion` se deriva de `ubicacionPorDefecto`): no se guarda una copia. `cambiar('subtipo', v)` la pone en `true`. `registrarOtro()` y `otro()` la vuelven a `false`. `siguienteUnidad()` la conserva. El cuerpo manda `opcional(subtipo derivado)`. `InputSugerido` del subtipo sigue sugiriendo.
- **«Guardar y registrar otro» (D4):** `registrarOtro()` arma `{ ...VACIO, categoria: actual.categoria, ubicacion: actual.ubicacion || ubicacionPorDefecto }`. Se borran `CONSERVA_REGISTRAR_OTRO`, `SeConserva` y el `conserva` de `Etiqueta` (`FormularioAlta.tsx:40-57`). `NOTA_REGISTRAR_OTRO` pasa a «Conserva categoría y ubicación. Lo demás vuelve a empezar.» El resaltado `conservados` / `claseConservado` para categoría y ubicación lo decide el designer: se queda solo para esos dos, o se quita.
- `MasDatos`: cada uno de marca, modelo y serial lleva su control «No aplica» junto a la etiqueta o dentro del campo (lo decide el designer), con `aria-pressed` y un nombre que nombra el campo. La ayuda del subtipo cambia de «Por ejemplo: computador, fuente, video.» a una que diga que es el detalle del nombre (por ejemplo, «Empieza igual al nombre; añade el detalle.»).
- **P-022-1 = (a), req. 6a:** `useSugerencias` (`web/src/lib/activos.ts`), con `campo` igual a `marca` o `modelo`, descarta los valores que, normalizados, sean `no aplica`. Normalizar = `normalize('NFD')`, quitar diacríticos (`\p{M}`), minúsculas, `trim` y espacios repetidos a uno. La función (por ejemplo, `esNoAplica(valor)`) vive junto a `NO_APLICA` y tiene su prueba. Va en el hook, con `select` de TanStack Query, y no en `InputSugerido`, para que valga igual en el alta y en `EditarActivo` sin repetirlo. Nombre y subtipo no se filtran. Es un filtro de presentación: no hay cambio en `backend/`.
- **P-022-2 = (a):** `web/src/lib/eventos.ts` no cambia. Las altas viejas con `copiado_de` siguen mostrando «Duplicado de un activo parecido»; las nuevas, «Registrado con el sticker».

#### «Copiar de un parecido» (T5, D3)

- `altaActivo.ts`:
  - `copiar(activo)` solo pone `nombre` y `categoria`. No toca la ubicación: se quita el `|| activo.ubicacion.id` de hoy.
  - Se quitan `duplicando` y la rama `copiar_de` de `validar`. `quitarCopia` deja de vaciar campos del contador: si el designer conserva «Quitar la copia», solo borra la marca de «copiado» y vacía nombre y categoría para los dos roles.
  - El mensaje del 404 deja de nombrar «el activo copiado».
- `CuerpoAlta` (`lib/activos.ts:11`) puede quedarse como unión: `useCrearActivo` sigue tipado para los dos cuerpos del contrato.
- `RegistrarActivo.tsx` y `contar/Alta.tsx`: desaparece el `Aviso` «Se copia de …» y el `soloSerial` de `MasDatos`. Los dos roles ven Nombre, Precio y Categoría siempre.
- `CopiarDeParecido.tsx`:
  - `useBuscarActivos({ q }, abierto && q.length >= 2, { conservarAnterior: false })`;
  - con menos de 2 caracteres, el texto de ayuda; con la consulta en vuelo (`isFetching` sin `data` de esa clave), «Buscando…»;
  - cada `CommandItem` con nombre, código, categoría y ruta (dos líneas en el teléfono, a elección del designer);
  - el encabezado del grupo y el texto de `TarjetaCopiar` dicen «Copia nombre y categoría» para los dos roles (hoy el texto del contador habla del precio).
  - La pausa (`useRetrasado`, 250 ms) se queda.
- **Lugar:** por debajo de `lg`, `CopiarDeParecido` sale de la columna derecha (`TarjetaCopiar` en el `aside`) y se pinta justo después del bloque del código. En `/contar/nuevo` (teléfono) ya está después del código: se comprueba y se deja. Desde `lg`, lo decide el designer (req. 11).

#### Avisos (T6, D6)

- `toast` de `sonner` (ya importado en `altaActivo.ts` y en `FormularioAlta.tsx`):
  - en `enviar`, `onSuccess` y `onError`;
  - en `foto.enviar` de la pantalla «Activo creado» (hoy solo pinta `EstadoFoto`);
  - en `fotoEnSegundoPlano`, que ya avisa el fallo con «Reintentar» y ahora también avisa el éxito.
- «Reintentar» del alta llama otra vez a `enviar` con el mismo `id.current`. No crea un `id` nuevo.
- **Posición en el teléfono:** `Notificaciones` acepta `posicion`. En `/app` es `bottom-right` y, a 375 px, choca con la barra fija. El designer elige una de dos: un margen inferior en el teléfono (sonner tiene `offset` / `mobileOffset`) o arriba, al centro, como `/contar`. Sin tocar el escritorio.
- El `Aviso` en línea (`AvisoRegistrado`, «No se guardó») se queda o se va según el designer, con la regla de no anunciar dos veces (req. 15).

#### «No aplica» al mostrar (T7, D1)

- `FichaActivo.tsx:326-330`: `siVacio: NO_APLICA` en Serial, Marca y Modelo; Subtipo sigue con `'—'`. `ListaDatos` ya maneja `siVacio`. El serial va con `tipo: 'codigo'` (monoespaciada): «No aplica» se ve en la fuente normal, como el «—» del código en la spec 020 T7.
- `EditarActivo.tsx`: `placeholder={NO_APLICA}` en serial, marca y modelo (req. 18). No hay espejo del subtipo.
- Backend: ver «Backend».

#### Comodidad en el teléfono (T8, D7)

- **Teclas:** `teclasDelAlta` gana un modo teléfono (el designer elige la forma, por ejemplo `{ telefono: true }`). En ese modo, Enter en un campo de texto busca el siguiente del recorrido del req. 20 y le pone el foco. En el último, quita el foco (`blur`) para cerrar el teclado. Nunca guarda. Ctrl+Enter no aplica en el teléfono. En escritorio, la función hace exactamente lo de hoy. `enterKeyHint` va en cada campo (`Campo` ya lo pasa en sus props; `InputSugerido` también, por `...props`).
- **Pie fijo:** en `RegistrarActivo.tsx` por debajo de `md`, el pie sale del `Panel` (que hoy lo pega con `max-md:sticky` dentro de un panel con `overflow-clip`) y pasa a una barra fija del viewport, como `BarraAccion` de `CountShell`. Se reserva su alto abajo, para que el último campo se pueda desplazar por encima. Con el teclado abierto: `visualViewport` para subirla, o se oculta mientras un campo de texto tiene el foco. Lo decide el designer, con capturas y prueba en teléfono real (pendiente del humano).
- **Precio:** `Campo tipo="dinero"` ya pone `inputMode="decimal"`. Se deja y se prueba.
- **Revisión del conteo:** el designer recorre `/contar/**` a 375 px y anota los hallazgos en `tasks.md` (T8), con capturas en `specs/022-alta-rapida-telefono/capturas/conteo/`. No cambia código del conteo fuera del alta.

## Tablas afectadas

Ninguna cambia de esquema. El alta inserta en `activo` y `activo_evento` como siempre, por `datos_de_alta`. Se lee `activo` con `categoria` y `ubicacion` en la búsqueda de «Copiar» y en el Excel. `tenant_id` y RLS sin cambios.

## Endpoints y permisos

| Endpoint | Rol | Cambio |
|---|---|---|
| `POST /activos` | admin y contador | Ninguno en el servidor. La web ya no manda `copiar_de`: los dos roles mandan `CrearActivoBody` con precio. |
| `POST /activos` con `copiar_de` | admin y contador | Ninguno. Queda sin quien lo llame en la web (deuda). |
| `GET /activos?q=` | admin y contador | Ninguno. «Copiar» lo pide desde 2 caracteres y sin `placeholderData`. |
| `GET /activos/exportar` | solo admin | «No aplica» en Serial, Marca y Modelo vacíos. El contador sigue en `403`. |
| `GET /activos/sugerencias` | admin y contador | Ninguno. |
| `PUT /activos/{id}/foto` (`api.subirFotoActivo`) | admin y contador | Ninguno. Solo cambia el aviso. |

## Migraciones

Ninguna.

## Dependencias

Ninguna nueva. `sonner` ya está en `web/package.json` y montado (`Notificaciones`).

## Estrategia de pruebas

Tests primero, una tarea a la vez. Las pruebas de UI con Vitest y Testing Library. En jsdom, `scrollIntoView` no existe: se simula y se comprueba la llamada.

- **T1:** prueba de la pieza del kit (orden del DOM, panel plegado que se abre, sin errores no hace nada, movimiento reducido). En `AltaActivo.test.tsx`: Nombre vacío → foco en Nombre; casilla sin marcar antes que Nombre; fecha futura en «Más datos» plegado; ubicación vacía → disparador de Ubicación; `409 codigo_existente` → código; escribir no mueve el foco. Las pruebas de `Panel` siguen verdes sin la opción nueva.
- **T2 / T3:** una prueba por formulario del inventario, en su archivo de pruebas de siempre: guardar con el primer obligatorio vacío deja el foco en él. «Ya cumple», con su prueba, donde el navegador ya lo hace.
- **T4:** «No aplica» (encendido al abrir, se apaga al escribir, se enciende al vaciar, `null` en el cuerpo, `aria-pressed`); espejo del subtipo (sigue, deja de seguir al tocarlo, vuelve tras «registrar otro», se conserva con «Varias unidades»); «Guardar y registrar otro» conserva solo categoría y ubicación, con `id` nuevo, sin «se conserva». Req. 6a: prueba de `esNoAplica` (mayúsculas, tildes, espacios, valor parcial que no se descarta) y prueba de las sugerencias de marca y modelo en el alta y en `EditarActivo` con el mock de `web/src/test/catalogo.ts`; nombre y subtipo sin filtro. Contador sin precio (`resumenAlta.test.tsx`). Se reescriben a propósito las pruebas de lo que conservaba antes.
- **T5:** `copiar` solo nombre y categoría, para los dos roles; el cuerpo sin `copiar_de` (sustituye las aserciones de `AltaActivo.test.tsx:124` y `:633`); menos de 2 caracteres sin petición; «Buscando…» sin filas viejas; filas con categoría y ruta; contador sin precio en el DOM; orden del DOM a 375 px. Backend: `test_activos_api.py` sigue verde sin tocarlo.
- **T6:** `toast` de éxito, de error con «Reintentar» (mismo `id`) y de la foto (éxito y fallo, mismo `id` de foto). Las pruebas existentes de `FotosActivo.test.tsx` siguen verdes. Sin doble anuncio.
- **T7:** `FichaActivo.test.tsx` con «No aplica» en los tres y «—» en subtipo, admin y contador. `backend/tests/test_activos_exportar.py`: «No aplica» en las tres columnas con `NULL` y con texto de espacios, valores reales intactos, subtipo y fecha vacíos, contador `403`. Las pruebas de exportación del informe (`conteo`) no se tocan y siguen verdes.
- **T8:** teclas en modo teléfono (Enter pasa y no guarda, `enterkeyhint`, último campo); escritorio de la spec 015 intacto (`altaEscritorioKit.test.tsx`, `activosKit.test.tsx`). Barra fija a 375 px con capturas en navegador real. Medición del humano.
- **Capturas:** las hace el designer en cada tarea de UI, a 375 y 1440 px (skill `browser-qa`), con datos de prueba y la consola limpia.

Comandos: los de `tasks.md`.

## Riesgos

Los de `spec.md`. Dos más de implementación:

- El efecto que pone el foco tras guardar puede competir con el foco que ya pone `RegistrarActivo` al cambiar `alta.ronda` (código tras «registrar otro»). Con errores manda el primer error. Sin errores, el código del siguiente activo.
- Derivar el subtipo al pintar, en lugar de copiarlo al estado, evita desfases entre nombre y subtipo. Pero `cambiar('subtipo', …)` tiene que partir del valor derivado, no del vacío del estado. Si no, el primer carácter escrito borraría el nombre del subtipo.

## Alternativas descartadas

- **Guardar «No aplica» como texto o con una columna booleana por campo.** Haría falta una migración, y el texto ensuciaría la búsqueda por serial y las sugerencias. El humano eligió `NULL` (D1).
- **Seguir copiando con `copiar_de` para el contador y limitar lo copiado en el servidor.** Habría que cambiar `datos_de_duplicado`, que D3 deja intacto, y el contador seguiría sin ver ni escribir el precio, cuando D3 le pide escribirlo.
- **Mostrar «No aplica» en el informe congelado.** Cambia el sentido de los `NULL` de sesiones ya cerradas y el archivo de una sesión cerrada al volver a descargarlo (`spec.md`, «Reglas de dominio»).
- **Ir al primer error con la validación nativa del navegador** (`required` sin `noValidate`). No cubre los selectores de Radix ni el `LocationPicker`, no abre «Más datos» y sus globos no siguen el diseño ni el idioma de los mensajes del kit. Se conserva solo donde ya funciona (formularios de acceso).
- **Un formulario propio para el teléfono.** Duplicaría reglas de rol, de precio y de idempotencia que ya están en `useAltaActivo`. Las dos pantallas siguen compartiendo el hook y `FormularioAlta.tsx`.
