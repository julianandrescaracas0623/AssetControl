# Plan 021 — Lista de activos: filtros, orden y espera

**Estado:** G1–G3 aprobadas el 2026-11-29 (mismas condiciones que `spec.md`). Sin migraciones y sin dependencias nuevas. Cambio C1 (2026-11-29, humano), solo web: ver «Web › Cambio C1». Cambio C2 (2026-11-29, humano), solo web: «Editar» sobre la lista; ver «Web › Cambio C2». Cambio C3 (2026-11-29, humano), solo web: encabezado fijo en escritorio; ver «Web › Cambio C3».

Parte de `spec.md`. El servidor sigue siendo la autoridad del filtro, del orden y del precio. La web solo refleja la URL y no reordena la página en el cliente.

## Arquitectura

### Base de datos

Ningún cambio. No hay migración, ni índice nuevo, ni `pg_trgm`. La reversa es revertir el código: no hay esquema que deshacer. `precio_compra` sigue `NUMERIC(14,2)` y el orden por precio lo compara así, no como texto ni como `float`.

### Backend

Hoy `buscar()` (`backend/app/activos/service.py`) filtra con `_filtro(q, estado, ubicacion_id)`, cuenta con `COUNT(*)` sobre esa consulta, pide 25 filas con `_orden` (`creado_en DESC`, `id`) y, por cada una, llama a `vista()`, que hace `session.get` de la categoría, de la ubicación y, si es box, de la sala padre.

T1 sustituye solo el armado de la **página**:

- El `COUNT(*)` se queda, sobre el mismo filtro, sin los joins de presentación (así no se multiplican filas).
- La página es **una** consulta con `JOIN` a `categoria`, `JOIN` a `ubicacion` y `LEFT JOIN` al padre del box, `LIMIT 25 OFFSET`. La ruta se arma en esa fila: si es box y hay padre, «{sala} › {box}»; si no, el nombre de la ubicación. El separador y el texto son los de `_ruta`.
- Esa consulta no llama a `vista()` ni a `session.get` por activo. Un constructor de fila aparte produce el mismo diccionario que `vista()` (mismas claves, `precio_compra` solo si `con_precio`).
- `vista()` —ficha, altas, cambios, historial— no se toca.

Criterio de la prueba, no de un número mágico de toda la petición HTTP: entre una página de 1 fila y una de 25, no aparecen `SELECT` nuevos de `activo`, `categoria` o `ubicacion`. Son el `COUNT` y la página. Los `SET` de la sesión de tenant no cuentan. Un listener de SQLAlchemy durante `buscar()` basta.

T2 extiende el contrato, sin cambiar la forma del `200`:

- `_filtro` acepta `categoria_id`. UUID con el `_uuid` que ya existe; si no es UUID, `ErrorActivo` (`400 solicitud_invalida`). El filtro es igualdad exacta sobre `activo.categoria_id`. No se busca por nombre de categoría. Un UUID sin filas de este tenant es página vacía (`200`), no `404`.
- `_orden(filtro, orden, dir)`:
  - `orden` ausente: `creado_en DESC`, `id ASC`, y `dir` se ignora.
  - `codigo`: `activo.codigo` en la `dir`, luego `id ASC`.
  - `nombre`: `lower(nombre)` en la `dir`, luego `id ASC`. Sin `unaccent` y sin otro criterio de tildes.
  - `precio`: `precio_compra` en la `dir`, luego `id ASC`.
  - `orden` presente y fuera de `codigo|nombre|precio`, o presente y vacío: `400`.
  - `orden` presente y `dir` ausente: `asc`. `orden` presente y `dir` distinta de `asc|desc`: `400`.
- El contador con `orden=precio` recibe `400` **antes** de consultar, y el cuerpo del error no lleva precio. El admin sí ordena por precio. `con_precio` sigue siendo `_es_admin()`.
- `buscar_todos` (el Excel) usa el mismo `_filtro` y el mismo `_orden`, sin paginar y con el tope de 5.000 que ya tiene. No se reescribe `exportar.py`: puede seguir leyendo categoría y ruta por fila. El mensaje del `413` no se cambia.
- Rutas: `GET /activos` (`@require_auth`) lee `categoria_id`, `orden` y `dir`. `GET /activos/exportar` (`@require_role("admin")`) lee los mismos. OpenAPI a mano; los parámetros nuevos son opcionales.

`POR_PAGINA` sigue en 25. La validación de `pagina`, `q` y `estado` no cambia.

### Web

La pantalla es `web/src/routes/admin/Activos.tsx`. El corte de teléfono y escritorio es el de la lista hoy: `useIsMobile` (`md`, 768 px). Por debajo, tarjetas; desde `md`, tabla.

- `TablaDatos` ya pinta `aria-sort`, `ArrowUpDown` tenue si la columna no está elegida, y `ArrowUp` / `ArrowDown` con texto oscuro si lo está. El primer clic ya pide `asc` cuando la columna no está activa. Activos marca `ordenable` solo en `codigo`, `nombre` y, si es admin, `precio`. Categoría, Ubicación y Estado no llevan `ordenable`.
- Precio es `tipo: 'cifra'` (a la derecha). La flecha queda del lado del número: a la derecha del rótulo, en el borde de la columna. Si el `flex-row-reverse` actual la deja a la izquierda del rótulo, se corrige en `TablaDatos` sin cambiar `aria-sort` ni el ciclo asc/desc. No se añade el texto «Orden: más recientes primero» ni otro rótulo de orden en escritorio.
- Categoría: `Filtro` con `unica`, opciones de `useCategorias()` (los dos roles ya leen `GET /categorias`), sin conteos. Ubicación: el `LocationPicker` de hoy, no el `Filtro`. **Desde C1**, en escritorio los dos van en el encabezado de su columna (ver «Cambio C1»). En el teléfono siguen en la barra.
- URL con `useSearchParams`: `orden`, `dir`, `categoria` (el UUID; al API se manda como `categoria_id`), `ubicacion` (ya existe; al API, `ubicacion_id`) y `estado` (la pestaña; Todos lo omite). Al escribir cualquiera, `estado` se toma de la pestaña actual. El orden por defecto no escribe `orden` ni `dir`. La búsqueda no va en la URL. La página sigue en estado local y vuelve a 1 al cambiar búsqueda, pestaña, ubicación, categoría u orden.
- Limpiar: borra el texto, quita `orden`, `dir`, `categoria`, `ubicacion` y `estado`, y deja la pestaña en Todos.
- Por debajo de `md`, el botón «Orden» vive en la barra (también cuando no hay filas), con una opción marcada. «Más recientes» limpia `orden` y `dir`. Las dos opciones de precio no se montan si el rol no es admin.
- Exportar manda los mismos filtros y el mismo `orden`/`dir` que la consulta visible (la búsqueda ya con debounce), sin `pagina`. Si el orden es el de siempre, no manda `orden` ni `dir`.
- Espera: `useBuscarActivos` deja de usar `placeholderData` en esta pantalla. Al cambiar la clave (búsqueda ya enviada, estado, ubicación, categoría, orden o página), si esa clave no está en caché, `TablaDatos` muestra el esqueleto y el lector oye «Cargando activos» (ya lo arma con la etiqueta «Activos»). No se pintan las filas de la clave anterior. Durante los 300 ms del debounce el texto todavía no cambia la clave: sigue el resultado vigente. Una clave que ya se cargó puede mostrarse desde la caché.
- El hook es compartido (`Escritorio.tsx`, `GlobalSearch.tsx`, `CopiarDeParecido.tsx`). Esos tres conservan el comportamiento actual. La forma es un parámetro explícito: la lista pide no conservar la consulta anterior; el valor por defecto de los otros llamadores no cambia. No se rediseñan esas pantallas.

`web/src/lib/api/cliente.ts`: `buscarActivos` hoy tipa la consulta a mano; se le añaden `categoria_id?`, `orden?` y `dir?`, opcionales, para que los llamadores de hoy sigan compilando. `exportarActivos` ya arma la query desde el tipo de OpenAPI (`FiltrosExportacion`): al regenerar tipos, la categoría y el orden viajan solos si la pantalla los pone.

### Cambio C1 (2026-11-29, aprobado por el humano): filtros en el encabezado y arreglos

Solo web. Este es el estado que quedó en el código y que C1 adopta:

- `ColumnaTabla.filtro` (`TablaDatos`): el control de filtro va en el encabezado, en el mismo sitio que la flecha de orden. Si la columna tiene `filtro`, `TablaDatos` no pinta el título aparte: lo pinta el propio control.
- `Filtro` con `apariencia="encabezado"`: el disparador es el título de la columna más `ListFilter` (`size-3.5`, tenue sin selección). El nombre accesible es el de siempre: «Categoría» o «Categoría, <opción>». Se usa en Categoría y en Estado (`OPCIONES_ESTADO`: Activos, En reparación, Dados de baja).
- `LocationPicker` con `apariencia="encabezado"`: el título «Ubicación» va fuera del `combobox`, para que la columna conserve su nombre. El disparador es un botón fantasma con `ListFilter`, cuyo nombre es «Ubicación» o «Ubicación, <ruta>». Con una ubicación elegida, el panel ofrece «Todas las ubicaciones».
- `Activos.tsx`: en escritorio, `barra.filtros` es `undefined` y la barra queda con la búsqueda y «Limpiar filtros». En el teléfono (`useIsMobile`), `barra.filtros` lleva «Orden», el `Filtro` de categoría y el `LocationPicker`, como en T3.
- Estado: la pestaña y el filtro del encabezado leen `pestañaDe(params.get('estado'))` y escriben con `escribir({ estado })`. Son una sola fuente en la URL.

Arreglos que hace T5 (el designer elige la forma, dentro de `web/`):

- **a / b. Menú «Orden».** El pie «Limpiar» del `Filtro` se quita **solo** en «Orden». Por ejemplo, con una prop opcional del kit cuyo valor por defecto no cambie el comportamiento actual. Categoría y Estado lo conservan: es su única forma de quitar el filtro. Una vez sin pie, las siete opciones del admin no quedan tapadas a 375 px. Si no caben en el alto del panel (`max-h-72` con filas de `--control-h` = 3rem en el teléfono), el desplazamiento tiene que notarse. Se comprueba con una captura.
- **c. Subtítulo.** `EncabezadoPagina.descripcion` deja de alternar entre las dos formas cuando `datos` es `undefined`. No se reintroduce `placeholderData` (req. 14).
- **d. Lint.** Hoy `paginaConsulta` se calcula leyendo `qConsultada.current` en el render, y un `useEffect` llama a `setPagina` (`Activos.tsx` 161–166). La alternativa que cumple las dos reglas es guardar la `q` de la página como estado y ajustarla durante el render, con el patrón de «estado derivado de una prop» que ya usa `EditarActivo` (`antes`/`setAntes`). También sirve llevar la página dentro de una clave que incluya `q`. No vale suprimir las reglas. Hay que conservar: (1) mientras `q` no cambia, la página se mantiene; (2) cuando cambia la `q` enviada, la consulta sale en página 1 sin pedir antes la página 1 de la `q` vieja.

Alternativa descartada en C1: dejar los filtros en la barra de 1440 px (el diseño de T3) o duplicarlos en barra y encabezado. El humano adoptó el diseño de encabezado, y duplicar los controles abre dos caminos para el mismo filtro.

### Cambio C2 (2026-11-29, aprobado por el humano): «Editar» sobre la lista

Solo web. Este es el estado que quedó en el código y que C2 adopta (req. 16):

- `Activos.tsx`: `opcionesDe` arma el menú `⋯`. «Editar» es una opción con `alElegir` que guarda el activo de la fila en el estado local `editando`. Ya no es un enlace a la ficha con `?accion=editar`. Un `dado_de_baja` no ofrece «Editar»: el contador ve «Ver ficha» y el admin, «Ver ficha» y «Reactivar». Mientras `editando` no es `null`, se monta `<EditarActivo activo={editando} abierto rol={esAdmin ? 'admin' : 'contador'} desdeLista />`. Cerrar pone `editando` en `null`. `editando` no se guarda en la URL y no toca `pagina`, así que la lista conserva la página, la pestaña, la búsqueda, el orden y los filtros.
- `TablaDatos` pinta `accionesFila` al lado de la tarjeta en el teléfono. Por eso «Editar» también está en el `⋯` de la tarjeta.
- `EditarActivo.tsx`: la prop `desdeLista` (por defecto `false`) solo cambia los avisos. El éxito dice «Se actualizó <nombre guardado>» en vez de «Cambios guardados». En un error que no es 412, pasa `alFallar`, que avisa «No se actualizó: <mensaje>» solo si el formulario ya se cerró; con el formulario abierto el error se ve una sola vez, en «No se guardó» (H3, decidido en T5). Un 412 con el formulario cerrado avisa «No se guardó: alguien cambió este activo». El formulario, los campos por rol (`conPrecio = rol === 'admin'`) y el manejo del 412 son los de la ficha. `Dialogo forma="auto"` se ve centrado desde `md` y como hoja inferior por debajo.
- `cambiosActivo.ts`: `useEdicionActivo(activo, alGuardar, rol, alFallar?)`. `alFallar` es opcional y se llama en los errores que no son 412: sin `ErrorApi`, `precio_invalido`, 404 de categoría y el resto. En un 412 hace `return` antes de llamarlo. `cuerpoDeEdicion` limita el cuerpo con `CAMPOS_POR_ROL`: el contador nunca envía `precio_compra`. `useCambio` manda `If-Match` con la `row_version` y, tanto en el éxito como con el vigente de un 412, llama a `guardarEnCache`. Esa función fusiona el activo en las claves `codigo` e `id` e **invalida** `['activos', 'buscar']` y el historial. La fila de la lista se refresca con esa invalidación, no con un `setQueryData` sobre la página.
- La fila de la lista trae `row_version` y, solo al admin, `precio_compra` (armado de la fila de T1, `service.py`). Con eso basta para el `If-Match` y para rellenar el formulario sin pedir la ficha.

Lo que hace T5 en C2 (el designer elige la forma, dentro de `web/`): las pruebas de H7, el foco al cerrar (H4), decidir el doble aviso de error (H3) y la página fuera de rango tras guardar (H1), el comentario de cabecera (H8) y las capturas. No cambia el contrato, ni los campos por rol, ni el manejo del 412.

Alternativa descartada en C2: dejar «Editar» como enlace a la ficha con `?accion=editar` (spec 005, T8). Saca a la persona de la lista y le hace perder de vista la página y los filtros al volver atrás. El humano adoptó la edición sobre la lista. También se descartó un formulario propio de la lista: duplicaría las reglas de rol y del 412, y `EditarActivo` ya las tiene.

### Cambio C3 (2026-11-29, aprobado por el humano): encabezado fijo en escritorio

Solo web (req. 17). Cómo está hoy `TablaDatos.tsx`: arma `cuerpo` con una cadena de `if`. Con `error`, es un `<div>` con `EstadoError`; con `cargando` o `filas === undefined`, `EstadoCargando` (6 filas de esqueleto, `role="status"`); con cero filas, `EstadoVacio`; si no, `<Tabla>` (o `<Tarjetas>` en el teléfono). Los tres primeros sustituyen a `<Tabla>` entera, y con ella a `<TableHeader>` y a los `filtro` de `ColumnaTabla`. Al cambiar de filtro, el disparador se desmonta: el `Popover` del `Filtro` o del `LocationPicker` se cierra y el foco cae en `BODY`.

**Decisión: una opción de `TablaDatos` que solo usa Activos, no un cambio general.** El designer elige el nombre; por ejemplo, `encabezadoFijo?: boolean`, falso por defecto. Con la opción puesta y desde `md`:

- `TablaDatos` pinta siempre `<Tabla>`, con el mismo árbol de componentes en los cuatro estados, para que React no vuelva a montar `<TableHeader>`. Lo que cambia es el contenido de `<TableBody>`:
  - **Carga:** filas fantasma con celdas de esqueleto, ocultas al lector, y una sola región `role="status"` con «Cargando activos» (por ejemplo, en una fila con una celda de `colSpan` igual al número de columnas, o un `sr-only` dentro de la tabla). No se pintan filas de la consulta anterior.
  - **Vacío y error:** una fila con una celda de `colSpan` total que contiene `EstadoVacio` o `EstadoError` con sus acciones, como hoy.
  - `aria-busy` en la tabla mientras carga, si no rompe el anuncio de `role="status"`.
- `pie` no se pinta sin filas, como hoy. La paginación sigue la regla de hoy (`total > 0` y sin error).
- Por debajo de `md` la opción no hace nada: las tarjetas siguen igual y sin encabezado.
- Sin la opción, `TablaDatos` hace exactamente lo de hoy.

`Activos.tsx` pasa la opción. La columna de precio sigue montándose solo para el admin, así que el error del contador con `?orden=precio` no muestra precio en el encabezado.

Por qué una opción y no un cambio general: hoy exigen «no hay `table`» al cargar o sin filas las pruebas de `TablaDatos.test.tsx` (cargando y «Nada coincide»), `Categorias.test.tsx`, `gestionKit.test.tsx`, `actividad.test.tsx`, `empresas.test.tsx` y `usuarios.test.tsx` de `/plataforma`, y `Activos.test.tsx`. Un cambio general también cambiaría la vista de Categorías, Sesiones, Discrepancias, Informe, Valor, Usuarios y las tres tablas de `/plataforma`, que no están en esta spec ni se han verificado en navegador con encabezado fijo. La opción deja esas pantallas igual y sus pruebas en verde sin tocarlas. Si después se quiere el encabezado fijo en otra pantalla, basta con pasarle la opción en su propia spec o `/feature`.

**Foco.** Con el disparador montado, el `Popover` de Radix devuelve el foco al disparador al cerrarse. Si el `Filtro` o el `LocationPicker` cierran el panel de una forma que no lo devuelve (por ejemplo, al elegir con `onSelect` y cerrar a mano), el designer lo devuelve en el componente, sin `setTimeout` frágiles.

**Menores del reviewer de C1, en la misma tarea:**

- **a)** `Filtro.tsx`: el botón «Limpiar» del panel pasa de `ListFilter` a `FilterX`, el mismo icono que «Limpiar filtros» de la barra. El disparador del encabezado sigue con `ListFilter`.
- **b)** Los cambios de C1 en `Filtro` (alto de la lista, `sombra-desplazamiento`, `collisionPadding`) también llegan a los `Filtro` de `/plataforma` (Actividad y Empresas). No se cambian allí: se comprueba con una captura a 1440 px de uno de esos paneles abierto. Si se ve mal, se para y se informa al coordinator antes de tocar `/plataforma`.
- **c)** El comentario de cabecera de `Activos.tsx` (líneas 24–28, spec 016) se actualiza: en escritorio, la búsqueda va en la barra y la ubicación en el encabezado; en el teléfono, en la barra.
- **d)** `Subtitulo` de `Activos.tsx`: el `sr-only` «Contando» hace que el lector oiga «Contando registrados · una fila por unidad física». Mientras carga, el lector oye un texto natural que elige el designer (por ejemplo, «Cargando el total»); lo visible conserva su forma y su alto (req. 15).
- **e)** *(Hecho en T6: nombre «Ubicación» y descripción «Cargando ubicaciones…» con `aria-describedby`.)* Mientras cargan las ubicaciones, el combobox de Ubicación del encabezado está deshabilitado y su nombre es «Ubicación, Cargando ubicaciones…». Si el designer lo arregla sin esfuerzo dentro de T6 (por ejemplo, nombre «Ubicación» y el «Cargando ubicaciones…» como descripción), lo hace con su prueba. Si no, queda como deuda en `tasks.md`.

Alternativa descartada en C3: cambiar `TablaDatos` para todas las pantallas. Quedaría más uniforme, pero toca todas las demás tablas del kit, fuera de esta spec, obliga a reescribir pruebas ajenas que hoy están en verde y no se ha visto en navegador. También se descartó dejar la tabla como está y solo devolver el foco a mano al disparador nuevo: el panel se seguiría cerrando, el error y «Nada coincide» seguirían sin encabezados, y no resuelve lo que el humano aprobó.

## Tablas afectadas

El esquema de ninguna se modifica. Se leen `activo`, `categoria` y `ubicacion` (y el padre de la ubicación). Con C2, la lista también escribe en `activo` y `activo_evento`, pero por la edición de siempre (`PATCH /activos/{id}`, spec 005 y 020), sin escritura nueva. `tenant_id` y RLS sin cambios: el filtro de tenant no se escribe a mano en el endpoint.

## Endpoints y permisos

| Endpoint | Rol | Cambio |
|---|---|---|
| `GET /activos` | admin y contador | Misma respuesta. Query nueva: `categoria_id`, `orden`, `dir`. Contador + `orden=precio` → `400`. |
| `GET /activos/exportar` | solo admin | Mismos filtros, ahora con `categoria_id`, y el mismo `orden`/`dir`. Contador sigue en `403`. |
| `GET /activos/{id}` y el resto de la ficha | sin cambio | Siguen por `vista()`. |
| `PATCH /activos/{id}` (editar) | admin y contador | Sin cambio en el servidor. Desde C2, también lo llama la lista, con `If-Match` = `row_version` de la fila. `EDITABLES_POR_ROL` sigue rechazando con `400` lo que el contador no edita. |

Errores de esta spec: `400 solicitud_invalida` con el mensaje que ya tiene `ErrorActivo` («La solicitud no es válida.»). No se inventa un código nuevo.

## Migraciones

Ninguna. Nada que revertir en la base.

## Estrategia de pruebas

Tests primero, una tarea a la vez.

- **T1.** En `backend/tests/test_activos_busqueda.py`, una prueba que compara los `SELECT` de `activo` / `categoria` / `ubicacion` de una página corta y de una de 25, y falla si crecen por fila. Otra que la ruta de un box en la lista es «Sala › Box» y que las claves del JSON siguen siendo las de hoy, con precio solo para el admin. La paginación existente (más reciente primero, página 2 sin ids repetidos) no se afloja. `vista()` no se edita: las pruebas de ficha que ya pasan son la red de que no cambió.
- **T2.** En el mismo archivo y en `backend/tests/test_activos_exportar.py`: orden por código, por `lower(nombre)` y por precio (0 primero en `asc`, empate roto por `id`, página 2 sin repetir ni saltar); `dir` suelto ignorado; `400` por `orden` o `dir` inválidos; contador `orden=precio` en `400` sin claves de precio; admin `orden=precio` en `200`; `categoria_id` en la lista y en el Excel, UUID inválido en `400`, otro tenant en vacío; el archivo igual a la lista en filas y orden, recorriendo páginas; contador en exportar `403`; el `413` con el texto de siempre. OpenAPI y `npm run api:types`.
- **T3.** `Activos.test.tsx` (y `TablaDatos` si se mueve la flecha del precio): encabezados, URL, página 1, limpiar, vacíos por pestaña, «Nada coincide» con la frase nueva, esqueleto al cambiar de consulta sin filas viejas, debounce, botón «Orden» por debajo de `md`, contador sin precio. El designer, al implementar, verifica en navegador a 375 y 1440 px y deja capturas en `specs/021-lista-activos-filtros-orden/capturas/`. axe solo si ya está instalado; no se añade la dependencia.
- **T5 (C1 y C2).** C1: ver los criterios de C1 en `spec.md`. C2, en `Activos.test.tsx`: el contador sin el campo de precio y sin precio en el DOM, con el cuerpo del `PATCH` sin `precio_compra` y con `If-Match`; el 412 con el formulario abierto, sin «No se actualizó» y reenviando con la versión nueva; un error que no es 412 con «No se guardó» dentro del formulario y, solo con el formulario cerrado, «No se actualizó: …»; la URL y la página intactas al cerrar; la fila refrescada tras guardar; el teléfono con «Editar» en la tarjeta y la hoja inferior; el dado de baja del contador. Las pruebas de la ficha (`FichaActivo.test.tsx`, `activosContador.test.tsx`, `activosKit.test.tsx`) siguen verdes porque comparten `useEdicionActivo`. Capturas del formulario sobre la lista a 375 y 1440 px, admin y contador.
- **T6 (C3).** En `TablaDatos.test.tsx`, con la opción puesta y a 1440 px: encabezados presentes al cargar, sin filas y con error; esqueleto con `role="status"`; vacío y error dentro de la tabla; el mismo nodo de `<thead>` antes y después de cargar; sin la opción, las pruebas de hoy («no hay `table`» al cargar y con «Nada coincide») siguen verdes sin tocarlas; a 375 px, tarjetas sin encabezado. En `Activos.test.tsx`: encabezado con carga, con «Nada coincide» y con el error del contador; la prueba del req. 14 cambia de «no hay `table`» a «no hay filas de datos de la consulta anterior»; el foco vuelve al disparador de Categoría, Estado y Ubicación con la respuesta colgada. En `Filtro.test.tsx`: «Limpiar» con `FilterX` si se prueba el icono. `npm test` completo, para confirmar que las demás pantallas siguen igual. Capturas a 1440 px de la carga y de «Nada coincide» con encabezado y un filtro puesto, y de un `Filtro` de `/plataforma` abierto.
- Cada endpoint tocado: prueba de rol y de otro tenant. C2 no toca endpoints: el aislamiento y el rol del `PATCH` ya los prueban las specs 005 y 020.

Comandos: los de `tasks.md`.

## Riesgos

Los de `spec.md`. El que más se parece a un arreglo a medias: optimizar `vista()` o el Excel «de paso». No entra. Tampoco un índice «ya que estamos».

## Alternativa descartada

Ordenar y filtrar la página en el navegador: la página trae 25 filas, el total miente y el Excel se apartaría de la pantalla. También se descartó un cursor o un índice trigram en esta entrega (decisión del humano), un `Filtro` para la ubicación (las salas pueden ser muchas; el `LocationPicker` ya busca) y dejar `placeholderData` en Activos (la lista anterior se ve como si ya fuera el resultado). No se cambia `vista()` para la ficha: ahí es un solo activo, y el costo está en la página.
