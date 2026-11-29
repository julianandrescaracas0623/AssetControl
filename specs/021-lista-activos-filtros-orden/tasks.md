# Tasks 021 — Lista de activos: filtros, orden y espera

Seis tareas, cada una ≤ 1 día, tests primero. Estado: G1–G3 aprobadas el 2026-11-29 (mismas condiciones que `spec.md`). **T1, T2, T3, T5 y T6 HECHAS y aprobadas el 2026-11-29; T4 (docs) hecha el mismo día, a revisar por el reviewer. Nada tiene commit todavía: se comitea al cierre de la spec. Web: 1540 pruebas en verde; backend: 103 pruebas de activos en verde. Sin `[PENDIENTE]`: C2 resolvió el de «Editar» sobre la lista. La deuda y los pendientes del humano están al final.**

Verificación común: `uv run ruff check .` en `backend`, y `npm run lint` más `npm run typecheck` en `web` cuando la tarea toca la web. Backend: `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q <archivo>`.

## T1 — Backend: una consulta por página (req. 1) — HECHA (aprobada por reviewer, security-reviewer y domain-guardian, 2026-11-29; sin commit)

- **Resultado:** `buscar()` arma las 25 filas con un `JOIN` a categoría, ubicación y padre del box (ruta «Sala › Box», el mismo texto que `_ruta`) y un `COUNT(*)` aparte sobre el mismo filtro. Con 25 filas no hay un `SELECT` extra por activo. El JSON de la lista no cambia. `vista()` de la ficha no se modifica. El orden por defecto sigue siendo el más reciente primero.
- **Archivos probables:** `backend/app/activos/service.py` (`buscar`, el armado de la fila de la lista; no `vista()`), `backend/tests/test_activos_busqueda.py`.
- **Criterio de terminado:** pruebas rojas primero y luego verdes. Una página de 1 fila y una de 25 emiten los mismos `SELECT` de `activo`, `categoria` y `ubicacion` (el `COUNT` y la página, no uno por fila). La ruta de un box coincide con la de hoy. Precio solo en la respuesta del admin. La paginación ya existente sigue verde. ruff limpio.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_activos_busqueda.py` y `uv run ruff check .`.
- **Dependencia:** ninguna.
- **Agente y revisión:** implementer; reviewer + security-reviewer (SQL y tenant) + domain-guardian (la lista no gana ni pierde precio; la ficha no cambia).

## T2 — Backend: categoría, orden y el mismo Excel (req. 2–8) — HECHA (aprobada por reviewer, security-reviewer y domain-guardian, 2026-11-29; sin commit)

- **Verificado:** T1 + T2, 103 pruebas pytest en verde (`test_activos_busqueda.py` y `test_activos_exportar.py`).

- **Resultado:** `GET /activos` y `GET /activos/exportar` aceptan `categoria_id`, `orden` y `dir` como la spec. El contador con `orden=precio` recibe `400` sin precio en el cuerpo. Un orden fuera de la lista, o un `dir` inválido habiendo orden, es `400`. La página 2 no repite ni salta filas. El Excel trae los mismos filtros (incluida la categoría) y el mismo orden que la lista; sigue solo admin, tope 5.000, sin fila de total, y el texto del `413` no cambia. OpenAPI a mano y tipos regenerados. Los parámetros nuevos son opcionales: los llamadores actuales de `buscarActivos` siguen compilando.
- **Archivos probables:** `backend/app/activos/service.py` (`_filtro`, `_orden`, `buscar`, `buscar_todos`), `backend/app/activos/routes.py`, `backend/openapi.yaml`, `backend/tests/test_activos_busqueda.py`, `backend/tests/test_activos_exportar.py`, `web/src/lib/api/schema.d.ts` (generado), `web/src/lib/api/cliente.ts` (la consulta de `buscarActivos`).
- **Criterio de terminado:** pruebas rojas primero. Orden por código, por `lower(nombre)` y por precio (`0` primero en `asc`, desempate `id`). `dir` sin `orden` no cambia nada. `400` del contador con `orden=precio` y recorrido del JSON sin claves de precio. Categoría en la lista y en el archivo; UUID inválido en `400`; otro tenant invisible. Igualdad de filas y de orden entre el Excel y la lista. Contador en exportar: `403`. Contrato OpenAPI y `npm run api:types`. ruff limpio; `npm run typecheck` limpio con los parámetros opcionales.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_activos_busqueda.py tests/test_activos_exportar.py`, `uv run ruff check .`, y en `web`: `npm run api:types` y `npm run typecheck`.
- **Dependencia:** T1.
- **Agente y revisión:** implementer; reviewer + security-reviewer (rol, `orden=precio`, exportación, tenant) + domain-guardian (precio, `Decimal`, P13).

## T3 — Web: orden, categoría, vacíos y espera (req. 9–14) — HECHA (aprobada por reviewer y domain-guardian, 2026-11-29; verificada en navegador; lo de escritorio que reabrió C1 lo cerró T5; sin commit)

> **C1:** el diseño de escritorio de T3 (el `Filtro` de categoría y el `LocationPicker` en la barra de 1440 px) lo sustituye el req. 10 nuevo: filtros en el encabezado. El resto de T3 sigue vigente: orden, vacíos, espera, teléfono y contador sin precio. Lo que falta lo cierra T5. Las capturas de 1440 px que muestren la barra de T3 quedan como históricas y T5 las sustituye. Por el nombre, lo son probablemente `activos-1440-filtro-categoria.png`, `activos-1440-categoria-mobiliario.png`, `admin-1440-05-filtro-categoria-abierto.png` y `admin-1440-06-categoria-aplicada.png`; el designer lo confirma.

- **Resultado:** en escritorio, encabezados ordenables solo en Código, Nombre y Precio de compra (admin), con la flecha del kit y el precio a la derecha, flecha del lado del número, sin el texto «Orden: más recientes primero». Categoría con el `Filtro` del kit (`unica`); ubicación con `LocationPicker`. URL `orden`, `dir`, `categoria`, `ubicacion` y `estado` de la pestaña. Cambiar filtro u orden vuelve a la página 1. Limpiar quita orden, categoría, búsqueda y ubicación, y deja Todos. Vacíos de cada pestaña y «Nada coincide» con la frase que nombra la categoría. Al cambiar la consulta, esqueleto «Cargando activos» y no las filas anteriores; debounce de 300 ms. En teléfono, botón «Orden» con las opciones de la spec; el precio solo para el admin. El contador no ve precio ni exporta. `placeholderData` no se usa en esta lista; el conteo de escritorio, el buscador global y «Copiar de un parecido» quedan como están.
- **Archivos probables:** `web/src/routes/admin/Activos.tsx`, `web/src/routes/admin/Activos.test.tsx`, `web/src/lib/activos.ts` (`useBuscarActivos`), `web/src/lib/api/cliente.ts`, `web/src/components/kit/TablaDatos.tsx` (solo si la flecha del precio queda del lado equivocado), sus pruebas.
- **Criterio de terminado:** pruebas rojas primero en `Activos.test.tsx`. Escritorio: `aria-sort`, URL, página 1, limpiar, vacíos, esqueleto sin filas de la consulta anterior, debounce. Teléfono: botón «Orden» y opciones de precio solo con rol admin. Contador sin «precio» en el DOM. Lint y typecheck limpios.
- **Verificación:** `cd web && npm test -- Activos`, `npm run lint` y `npm run typecheck`. Si se toca el kit: `npm test -- TablaDatos`.
- **Capturas:** las hace el designer al implementar, en navegador real a 375 px y a 1440 px (skill `browser-qa`), consola limpia, y las guarda en `specs/021-lista-activos-filtros-orden/capturas/`. No forman parte de esta escritura de la spec. axe solo si ya está instalado; no se añade dependencia.
- **Dependencia:** T2.
- **Agente y revisión:** designer; después reviewer + domain-guardian (el contador no ve precio; los vacíos y el orden coinciden con la spec).

## Cambio C1 — Filtros en el encabezado y arreglos del designer (2026-11-29)

Lo aprobó el humano («Adoptarlo ya»). Requisitos 10 (nuevo), 11 (ampliado) y 15, y «Criterios de aceptación de C1» en `spec.md`; diseño en `plan.md` («Web › Cambio C1»). Solo web: sin backend, sin migración y sin dependencias nuevas. «Editar» sobre la lista quedó fuera de C1 y lo recoge C2.

## Cambio C2 — «Editar» sobre la lista (2026-11-29)

Lo aprobó el humano («Adoptarlo en la 021»). Está en el requisito 16, en «Criterios de aceptación de C2», en «Reglas de dominio» y en los hallazgos H1–H8 de `spec.md`. El diseño está en `plan.md` («Web › Cambio C2»). Solo web: usa el `PATCH /activos/{id}` de siempre, sin backend, sin roles nuevos, sin migración y sin dependencias nuevas. No se crea otra tarea: entra en T5.

## Cambio C3 — Encabezado fijo en escritorio (2026-11-29)

Lo aprobó el humano («Sí, encabezado fijo»). Lo encontraron el designer y el reviewer en la parte C1 de T5. Está en el requisito 17, en «Criterios de aceptación de C3» y en «Riesgos» de `spec.md`. El diseño, la decisión sobre `TablaDatos` (opción que solo usa Activos) y la alternativa descartada están en `plan.md` («Web › Cambio C3»). Solo web: sin backend, sin migración y sin dependencias nuevas. Lo implementa T6, junto con los menores a–e del reviewer de C1.

## T5 — Web: filtros en el encabezado, menú «Orden», subtítulo y lint (C1), y «Editar» sobre la lista (C2) — HECHA (C1 y C2 aprobadas por reviewer y domain-guardian, 2026-11-29; sin commit)

> **Estado (2026-11-29):** parte **C1 HECHA y aprobada por el reviewer**; 170 pruebas en verde en los archivos tocados; capturas `c1-*` en `specs/021-lista-activos-filtros-orden/capturas/`. Lo que el reviewer encontró en C1 lo recogió T6. Parte **C2 HECHA**, después de T6, y aprobada por el reviewer. El domain-guardian aprobó T5 y T6 juntas. H3 decidido: el error se avisa una sola vez, dentro del formulario; «No se actualizó: …» solo con el formulario ya cerrado, y un 412 con el formulario cerrado avisa «No se guardó: alguien cambió este activo». H1: si la página se queda sin filas tras guardar, salta a la última página según el total. H4: el foco vuelve al `⋯` que abrió el formulario. Sin commit.

- **Resultado:**
  - En escritorio, Categoría, Ubicación y Estado se filtran desde el encabezado, como describe el req. 10 nuevo. Ya está en el código: T5 lo cubre con pruebas y capturas y corrige lo que no cumpla.
  - La barra de 1440 px queda solo con la búsqueda y «Limpiar filtros». A 375 px sigue como en T3.
  - El filtro de Estado y las pestañas son una sola fuente (`estado` en la URL), con una prueba de ida y vuelta.
  - **a)** A 375 px, el menú «Orden» del admin no tapa «Precio mayor a menor», o el desplazamiento se nota.
  - **b)** «Orden» sin el pie «Limpiar». Categoría y Estado lo conservan.
  - **c)** El subtítulo queda estable mientras carga (req. 15).
  - **d)** `npm run lint` limpio en `Activos.tsx` (`react-hooks/refs` y `react-hooks/set-state-in-effect` en 162–165), sin perder el req. 14.
  - Queda registrado lo que ya está hecho: un orden de la URL fuera de las opciones del rol marca «Más recientes».
  - **C2 (req. 16).** «Editar», en el `⋯` de la fila o de la tarjeta, abre `EditarActivo` sobre la lista. Ya está en el código: T5 lo cubre con pruebas y capturas y corrige lo que no cumpla el req. 16. Resuelve también los hallazgos de `spec.md`:
    - H4: el foco vuelve al `⋯` de la fila al cerrar, si hoy se pierde.
    - H3: el designer decide si el error se avisa una o dos veces, siempre conservando lo escrito.
    - H1: la página fuera de rango tras guardar se arregla, o queda anotada como deuda en esta tarea.
    - H8: el comentario de cabecera de `Activos.tsx`.
    - No cambia los campos por rol, ni el `If-Match`, ni el manejo del 412.
- **Archivos probables:** `web/src/routes/admin/Activos.tsx`, `web/src/routes/admin/Activos.test.tsx`, `web/src/components/kit/Filtro.tsx` y `Filtro.test.tsx` (solo si el pie se quita con una prop del kit), `web/src/components/app/LocationPicker.tsx` (solo si el nombre accesible del encabezado no cumple el req. 10), `web/src/components/kit/TablaDatos.tsx` y `TablaDatos.test.tsx` (solo si hace falta para el encabezado). **(C2)** `web/src/components/app/EditarActivo.tsx` (`desdeLista`) y `web/src/lib/cambiosActivo.ts` (`alFallar`), solo si hace falta para cumplir el req. 16. Si cambian, siguen verdes `FichaActivo.test.tsx`, `activosContador.test.tsx` y `activosKit.test.tsx`. Capturas en `specs/021-lista-activos-filtros-orden/capturas/`.
- **Criterio de terminado:**
  - Primero, pruebas rojas en `Activos.test.tsx` (y en `Filtro.test.tsx` si cambia el kit), que luego pasan a verde:
    1. A 1440 px, encabezados `/^Categoría/`, `/^Ubicación/` y `/^Estado/` con su control, y la barra sin «Orden», sin el `Filtro` de categoría y sin el `LocationPicker`.
    2. Estado elegido en el encabezado → URL `estado` y pestaña seleccionada. Pestaña elegida → valor marcado en el encabezado. Quitar el estado → Todos y sin `estado`.
    3. Categoría y ubicación desde el encabezado ponen `?categoria=` y `?ubicacion=` y vuelven a la página 1.
    4. «Orden» abierto sin botón «Limpiar». Categoría y Estado sí lo tienen con un valor elegido.
    5. Subtítulo estable con la respuesta colgada.
    6. Siguen verdes las dos pruebas de debounce del req. 14 y las dos del orden fuera de las opciones del rol.
    7. **(C2) Contador sin precio.** «Editar» desde la lista abre el formulario sin el campo «Precio de compra». El DOM no contiene precio con el formulario abierto ni después del aviso «Se actualizó …». El cuerpo del `PATCH` no lleva `precio_compra` y lleva `If-Match` con la `row_version` de la fila.
    8. **(C2) 412.** El formulario sigue abierto con lo escrito y con «Alguien cambió este activo mientras editabas», y no sale «No se actualizó». «Guardar mis cambios» reenvía con la `row_version` del vigente. Con el contador, sin precio en el aviso.
    9. **(C2) Resto.** Un error que no es 412 conserva lo escrito y se avisa una vez: «No se guardó» dentro del formulario abierto, o «No se actualizó: …» si ya se cerró (H3). Al cerrar (guardado y «Cancelar») la URL (`estado`, `categoria`, `orden`) y la página 2 quedan igual. Tras guardar, la fila muestra el valor nuevo. Con el contador, el menú de un dado de baja solo tiene «Ver ficha». A 375 px, «Editar» está en el `⋯` de la tarjeta y el formulario es hoja inferior. Sigue verde «editar abre el formulario sobre la lista y avisa al guardar».
  - `npm test`, `npm run lint` y `npm run typecheck` limpios, sin `eslint-disable` para las dos reglas.
  - Capturas en navegador real (skill `browser-qa`), con la consola limpia, admin y contador:
    - 1440 px: lista, filtro de Categoría abierto, Ubicación abierta con búsqueda, Estado elegido con la pestaña a juego y subtítulo durante la carga.
    - 375 px: barra y menú «Orden» abierto del admin, con las siete opciones y sin «Limpiar».
    - **(C2)** El formulario «Editar activo» abierto sobre la lista a 375 px (hoja inferior) y a 1440 px (diálogo centrado), con admin y con contador: cuatro capturas como mínimo. En las del contador no se ve precio.
  - axe solo si ya está instalado; no se añade la dependencia.
- **Verificación:** `cd web && npm test -- Activos Filtro TablaDatos FichaActivo activosContador activosKit`, `npm test`, `npm run lint` y `npm run typecheck`. Capturas a 375 y 1440 px.
- **Dependencia:** T3 (hecha). T2 (hecha) para los parámetros de la API. **La parte C2 depende de T6**: no se empieza hasta que T6 esté aprobada por el reviewer, para no tocar `Activos.tsx` y `Activos.test.tsx` a la vez. Con C3, las pruebas nuevas de C2 cuentan con el encabezado fijo (por ejemplo, la fila refrescada tras guardar se busca en el cuerpo, no comprobando que la tabla desaparece).
- **Agente y revisión:** designer; después reviewer y domain-guardian (este último, junto con T6, al final y antes del commit).
  - Reviewer: la spec, el req. 10 nuevo, los criterios de C1 y de C2, y el lint sin supresiones.
  - Domain-guardian: el contador no ve precio en el encabezado, la barra, el menú «Orden», el error de `?orden=precio`, el formulario de edición ni sus avisos. El contador solo edita los siete descriptivos. El 412 conserva lo escrito. El filtro de estado no cambia qué cuenta como activo.
  - Sin security-reviewer: C1 y C2 no tocan el backend, los endpoints, los roles ni el SQL. C2 usa el `PATCH /activos/{id}` que ya revisaron las specs 005 y 020. Si T5 tuviera que cambiar algo del servidor, se para y se pide security-reviewer.
- **Deuda (fuera de C1, ya pasaba antes):** a 375 px, la pestaña «Dados de baja» queda cortada y no hay señal de que la fila de pestañas se desplaza. No entra en T5. Se resuelve en otra tarea o con `/feature`.

## T6 — Web: encabezado fijo en escritorio (C3) y menores del reviewer de C1 — HECHA (aprobada por reviewer y domain-guardian, 2026-11-29; sin commit)

- **Resultado:**
  - Desde `md`, Activos conserva los encabezados, con su orden y sus filtros, visibles y montados mientras carga, sin filas y con error (req. 17). Solo cambia el cuerpo: filas fantasma del esqueleto con «Cargando activos» (`role="status"`), el vacío o el error dentro de la tabla.
  - `TablaDatos` gana una opción, falsa por defecto, que solo pasa Activos (nombre a elección del designer, por ejemplo `encabezadoFijo`). Sin la opción, el kit hace lo de hoy y las demás pantallas no cambian. Por debajo de `md`, las tarjetas no cambian.
  - No hay filas de datos de otra consulta mientras carga (req. 14).
  - Al elegir en el filtro de Categoría, Estado o Ubicación del encabezado, el panel se cierra por la elección y el foco vuelve a su disparador, que no se desmonta.
  - Con «Nada coincide», cada filtro de columna se cambia o se quita desde su encabezado.
  - Menores del reviewer de C1:
    - **a)** «Limpiar» del panel del `Filtro` con `FilterX`, como la barra.
    - **b)** Captura a 1440 px de un `Filtro` abierto de `/plataforma` (Actividad o Empresas) para confirmar el alto de la lista, `sombra-desplazamiento` y `collisionPadding`. Si se ve mal, se para y se informa al coordinator; no se toca `/plataforma` en esta tarea.
    - **c)** Comentario de cabecera de `Activos.tsx` (24–28) al día: en escritorio la ubicación va en el encabezado, no en la barra.
    - **d)** Mientras carga, el lector no oye «Contando registrados · una fila por unidad física»: texto natural que elige el designer (por ejemplo, «Cargando el total»), sin cambiar la forma visible del subtítulo (req. 15).
    - **e)** Combobox de Ubicación del encabezado deshabilitado y con nombre «Ubicación, Cargando ubicaciones…» mientras cargan las ubicaciones: se arregla con su prueba solo si sale sin esfuerzo con C3; si no, se anota abajo como deuda.
- **Archivos probables:** `web/src/components/kit/TablaDatos.tsx` y `TablaDatos.test.tsx`; `web/src/routes/admin/Activos.tsx` y `Activos.test.tsx`; `web/src/components/kit/Filtro.tsx` y `Filtro.test.tsx` (icono, y foco si hace falta); `web/src/components/app/LocationPicker.tsx` (foco y, si entra, el menor e). Capturas en `specs/021-lista-activos-filtros-orden/capturas/` con prefijo `c3-`.
- **Criterio de terminado:**
  - Primero, pruebas rojas que luego pasan a verde:
    1. `TablaDatos.test.tsx`, con la opción y a 1440 px: encabezados presentes al cargar, sin filas y con error; esqueleto con `role="status"` y sin filas de datos; vacío y error dentro de la tabla; el mismo nodo de `<thead>` antes y después de cargar. A 375 px, tarjetas sin encabezado.
    2. `TablaDatos.test.tsx`, sin la opción: siguen verdes, sin tocarlas, «cargando: esqueleto anunciado con la etiqueta» y la de «Nada coincide» (las dos exigen que no haya `table`).
    3. `Activos.test.tsx`, encabezado con carga: con la respuesta colgada, `columnheader` `/^Categoría/`, `/^Ubicación/` y `/^Estado/` con su control, y «Cargando activos».
    4. `Activos.test.tsx`, req. 14: «al cambiar de página o de pestaña no deja las filas anteriores» cambia `queryByRole('table')` nulo por «no hay filas de datos de la consulta anterior mientras carga» (ni «Silla ergonómica» ni «Impresora multifuncional», y ninguna fila con celdas de datos).
    5. `Activos.test.tsx`, encabezado con vacío: «Nada coincide» con una categoría puesta conserva el encabezado «Categoría, <nombre>», y su «Limpiar» quita solo `categoria` de la URL.
    6. `Activos.test.tsx`, encabezado con error: el contador con `?orden=precio` ve el error dentro de la tabla, con encabezados, sin filas de datos y sin precio en el DOM (sustituye su aserción `queryByRole('table')` nula).
    7. `Activos.test.tsx`, foco: con la respuesta de la nueva consulta colgada, elegir en Categoría, en Estado y una ubicación en Ubicación deja `document.activeElement` en su disparador, no en `BODY`, y el disparador es el mismo nodo antes y después de soltar la respuesta.
    8. Menores a y d con su prueba (icono `FilterX` en «Limpiar»; el texto para el lector del subtítulo mientras carga, sin «Contando registrados»).
  - `npm test` completo en verde (las demás pantallas que usan `TablaDatos` siguen igual), `npm run lint` y `npm run typecheck` limpios, sin `eslint-disable` nuevos.
  - Capturas en navegador real a 1440 px (skill `browser-qa`), con la consola limpia: `c3-carga-encabezado` (la carga con los encabezados a la vista), `c3-nada-coincide-filtro` («Nada coincide» con los encabezados y un filtro de columna puesto) y `c3-plataforma-filtro` (menor b). axe solo si ya está instalado; no se añade la dependencia.
- **Verificación:** `cd web && npm test -- TablaDatos Activos Filtro LocationPicker`, `npm test`, `npm run lint` y `npm run typecheck`. Capturas a 1440 px.
- **Dependencia:** parte C1 de T5 (hecha y aprobada). Va antes de la parte C2 de T5.
- **Agente y revisión:** designer; después reviewer (req. 17, criterios de C3, la opción sin efecto en las demás pantallas, el req. 14 y los menores a–e). El domain-guardian la revisa junto con T5 al final, antes del commit: el contador sigue sin precio en el encabezado, el error y el vacío. Sin security-reviewer: no toca backend, endpoints, roles ni SQL.
- **Deuda:** el menor e entró (nombre «Ubicación» y descripción «Cargando ubicaciones…» con `aria-describedby`). La captura del menor b (`/plataforma`) queda para el humano. Lo demás, en «Deuda» al final.

## T4 — Cierre de docs (después de T1–T3, T5 y T6) — HECHA (2026-11-29; a revisar por el reviewer; sin commit)

- **Resultado:** `docs/08-diseno-visual.md` §4.3 deja de marcar como `[PENDIENTE]` la paginación, el orden y el filtro **de Activos**: los resuelve el servidor (25, anterior/siguiente, orden por Código, Nombre y Precio de compra solo admin, filtros de búsqueda, estado, categoría y ubicación). Las demás pantallas de esa sección siguen en `[PENDIENTE]`. §7.7 describe el filtro de categoría (C1: en escritorio, Categoría, Ubicación y Estado en el encabezado de su columna y la barra solo con búsqueda y «Limpiar filtros»; en el teléfono, «Orden», categoría y ubicación en la barra y el estado en las pestañas; el menú «Orden» sin pie «Limpiar»), los encabezados, la ausencia del texto «Orden: más recientes primero», el botón «Orden» del teléfono y los vacíos de esta spec, y quita la nota de la 020 que dejaba la categoría como mejora futura. **(C2)** §7.7 también recoge «Editar» sobre la lista: en el `⋯` de la fila y de la tarjeta, para el admin y el contador (sin precio), con el diálogo centrado desde `md` y la hoja inferior por debajo, los avisos «Se actualizó <nombre>» y «No se actualizó: …», la lista intacta al cerrar y sin «Editar» en un dado de baja. **(C3)** §7.7 recoge que, desde `md`, los encabezados de Activos (orden y filtros) siguen a la vista mientras carga, sin filas y con error, y que el esqueleto, el vacío y el error van dentro del cuerpo de la tabla; §4.3 anota que `TablaDatos` lo ofrece como opción y que las demás tablas siguen sustituyendo la tabla por el estado. Se corrige «Editar (sheet lateral)» de §7.7 y la fila de §3.3 «Admin desde `md`, editar un activo desde la tabla: sheet lateral derecho» (hallazgo H5). `docs/07` CU-CAT-05 cambia solo la precondición: «ficha o fila de la lista, con su `row_version`» (hallazgo H6). La fila «Activos» de §8 se actualiza con los mismos vacíos, para que no contradiga a §7.7. `docs/01-alcance-mvp.md` ajusta la línea de exportar la lista: los filtros vigentes pasan a ser búsqueda, estado, categoría y ubicación, con el mismo orden que la pantalla (spec 021, 2026-11-29); el resto de esa línea (solo admin, precio, sin fila de total, tope 5.000, no es un informe) se conserva.
- **No hace:** no edita `docs/adr/`. No escribe `MEMORY.md` como si la spec ya estuviera implementada: eso lo actualiza el coordinator al cerrar la implementación, en no más de 50 líneas.
- **Archivos probables:** `docs/08-diseno-visual.md`, `docs/01-alcance-mvp.md`, `docs/07-casos-de-uso-y-modulos.md` (solo la precondición de CU-CAT-05, C2).
- **Criterio de terminado:** el reviewer comprueba que §3.3, §4.3 (incluida la opción de encabezado fijo de C3), §7.7, §8, la línea de `docs/01` y la precondición de CU-CAT-05 dicen lo que esta spec ya implementó, que las reglas de CU-CAT-05 (campos por rol, `If-Match`, 412, P13) no cambian, y que el diff no toca `docs/adr/` ni adelanta `MEMORY.md`.
- **Verificación:** lectura del diff de esos tres documentos contra `spec.md`. Sin comando de pruebas: no hay código.
- **Dependencia:** T1, T2, T3, T5 y T6 (los docs describen el comportamiento ya en el código).
- **Agente y revisión:** implementer; reviewer.
- **Hecho:** `docs/08` §3.3 (editar desde la tabla: diálogo centrado desde `md`, hoja inferior por debajo; aprobado por el humano el 2026-11-29), §4.3 (paginación, orden y filtro de Activos en el servidor; filtros en el encabezado; `encabezadoFijo`; piezas del kit: `sombra-desplazamiento`, `Filtro` con `sinLimpiar`, `FilterX`, lista de hasta 23 rem, `collisionPadding` 8 y cierre con foco devuelto en `apariencia="encabezado"`, `LocationPicker` cargando, subtítulo con barra tenue), §7.7 (wireframe, orden y filtros, encabezado fijo, editar sobre la lista con H3, contador), §8 (fila Activos con carga, vacíos y avisos de edición) y §10.7; `docs/01` (exportar con categoría y el mismo orden); `docs/07` CU-CAT-05 (solo la precondición). Las reglas de CU-CAT-05 no cambian. `spec.md`, `plan.md` y `tasks.md`: `PATCH /activos/{id}` en lugar de `PUT`, H3 y menor e al día.

## Deuda (al cierre, 2026-11-29)

- A 375 px, la pestaña «Dados de baja» queda cortada y no hay señal de que la fila de pestañas se desplaza (ya pasaba antes de la 021).
- `Filtro` de barra (teléfono): «Limpiar» deja el foco en `BODY`, y las flechas aplican cada opción al pasar y lanzan una consulta por cada una.
- `ui/skeleton.tsx` anima sin respetar `prefers-reduced-motion`.
- Aviso de `HydrateFallback` en la consola de `/dev/componentes`.
- Con `apariencia="encabezado"`, Enter sobre un radio no marcado no cierra el panel; falta la prueba de Espacio.
- La región `status` tiene un `aria-label` igual a su contenido (redundante).
- La prueba del icono `FilterX` es frágil ante cambios de lucide (depende de su clase o su forma).
- H2: tras guardar, la fila vieja se ve un instante mientras llega el refresco.
- `key={ronda}` de `EditarActivo`: si se abre el activo B mientras A guarda, no sale el aviso de A.
- Reabrir el formulario antes de que llegue el refresco da un 412 contra el cambio propio, por la `row_version` vieja de la fila.
- Si la fila editada sale de la página al guardar, el foco cae en `body`.
- Con la página 2 vacía y `total=26` se ven a la vez «Aún no hay activos» y «26–26 de 26».
- La web convierte en silencio un `dir` desconocido de la URL en `asc` (el servidor respondería `400`).
- La descripción de `orden` en `backend/openapi.yaml` no menciona el `400` del contador con `orden=precio`.
- Pruebas de aislamiento recomendadas por el security-reviewer: el orden no cruza tenants; la ruta «Sala › Box» con un box de otro tenant; exportar con `ubicacion_id` de otro tenant.

## Pendientes del humano

- Captura a 1440 px de un `Filtro` real abierto en `/plataforma` (Actividad o Empresas): alto de la lista, `sombra-desplazamiento` y `collisionPadding` (menor b de T6).
- Captura del 412 con el formulario ya cerrado («No se guardó: alguien cambió este activo»).
- Probar con un lector de pantalla real (encabezados con filtro, «Cargando activos», «Cargando el total», el formulario sobre la lista).
- En la base local: `REVOKE root FROM assetcontrol_app;`.
- Borrar, si quiere, el tenant local «Clínica QA 021».
