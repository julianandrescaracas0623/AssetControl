# 08. Diseño visual del MVP

> Documento de diseño, no es spec ni código. Si choca con [01-alcance-mvp.md](01-alcance-mvp.md), [02-arquitectura.md](02-arquitectura.md), [03-modelo-datos.md](03-modelo-datos.md), [07-casos-de-uso-y-modulos.md](07-casos-de-uso-y-modulos.md) o un ADR, mandan ellos. Solo Tailwind CSS + shadcn/ui ([ADR-001](adr/ADR-001-stack.md)); sin otra librería de componentes. Toda dependencia npm nueva (las que arrastra un componente de shadcn/ui, una fuente, una librería de tablas o de íconos) se declara en la spec que la añada y la aprueba el humano antes (AGENTS.md: dependencias nuevas, preguntar antes). Lo no decidido va como `[PENDIENTE]`.

**Dirección (decidida por el humano, 2026-11-11)**: AssetControl es un sistema de gestión de activos y debe verse **profesional**. Estilo **SaaS moderno y sobrio**, inspirado (no copiado) en paneles como los de Stripe, Linear o Vercel: barra lateral, encabezado con buscador, tarjetas de indicadores, tablas limpias con filtros, mucho espacio en blanco y tipografía cuidada. Base neutra (grises tipo zinc/slate de shadcn), **un acento contenido** y estados semánticos discretos. La marca es la del producto, no la de la empresa, **en la app**; en los informes exportados (Excel y PDF) van el nombre, los datos y el logo de la empresa congelados al cierre (spec 013, decisión del humano 2026-11-16). Los colores viven como variables de tema (Tailwind/shadcn) para cambiarlos sin tocar pantallas.

**Diseño aprobado (decisión del humano, 2026-11-13)**: el humano aprobó la propuesta visual **"Grafito y Cobalto"** como el diseño que se usará. Vive en el lienzo de diseño [AssetControl — Diseño de la aplicación](https://claude.ai/artifact/JL51wegLrd1sJ2W7heqvMe) (sistema visual, 14 pantallas de administración y 10 de conteo a 375 px) y es la referencia para la spec de sistema de diseño y app shell (sección 11). Decide: base zinc, acento cobalto `#2B50E0`, botón principal neutro oscuro (opción A; el humano la cambió el 2026-11-30 a cobalto, ver 2.1), fuente Geist / Geist Mono (dependencia pendiente de aprobar en esa spec) y la entrada **Registrar activo** en administración (4.1, 4.3, 7.7). El lienzo es una maqueta: no reemplaza la verificación en navegador real a 375 y 1440 px con componentes reales (sección 11, paso 3). Si choca con este documento, manda este documento hasta que se actualice.

**Implementado en la web (spec 001b, 2026-11-14)**: tema, fuente, componentes de shadcn/ui, `AdminShell`, `CountShell`, buscador global y maquetas con datos ficticios de Inicio, Activos, Registrar activo, Informe y el flujo de conteo (`specs/001b-sistema-de-diseno/tasks.md`). Rutas de las maquetas: `/admin`, `/admin/activos`, `/admin/activos/nuevo`, `/admin/activos/:codigo`, `/admin/sesiones/:id/informe`, `/contar`, `/contar/escanear`, `/contar/escribir`, `/contar/activo/:codigo`, `/contar/verificado/:codigo`, `/contar/no-confirmado/:codigo`, `/contar/nuevo?codigo=`, `/contar/pendientes`; galería en `/dev/componentes`; estado simulado con `?estado=`. Desde la spec 002b las maquetas exigen sesión real (`/login`) y el rol sale de ella (ya no hay `?rol=`). Verificación: 48 combinaciones de ruta y ancho (375 y 1440 px) sin scroll horizontal ni infracciones WCAG 2.1 AA de axe-core, contraste incluido.

## 1. Principios visuales

1. **Profesional y sobrio**: la interfaz transmite control y precisión. Jerarquía por tipografía, espacio y peso, no por color ni decoración. Bordes finos antes que sombras; nada de degradados, ilustraciones ni íconos decorativos.
2. **El dato es el protagonista**: cifras alineadas (`tabular-nums`), tablas legibles, etiquetas cortas. El color solo significa algo: acento = acción o selección; verde/rojo/ámbar = estado.
3. **Un lenguaje, dos modos**: administración (responsive: celular y computador; densa en computador, app shell con barra lateral) y conteo (móvil primero, grande, una mano) comparten tipografía, color, radios, íconos y componentes. Cambia la densidad, no el estilo. **Toda la aplicación se usa y se ve bien en el celular y en el computador** (decisión del humano, 2026-11-11).
4. **Cero digitación innecesaria** (constitución 7): cada pantalla de captura ofrece primero escanear, elegir, autocompletar o copiar; el teclado es el último recurso. En administración, filtros y acciones por fila evitan reescribir datos.
5. **Una mano en conteo**: en `/contar/**` la acción principal vive fija en la zona del pulgar y los objetivos miden ≥ 44 px. Claridad bajo apuro: una acción principal por pantalla; el resultado se ve de inmediato.
6. **El servidor manda** (constitución 3): la UI nunca muestra una cifra como definitiva si no viene del servidor; "No se pudo confirmar" se ve distinto de "Guardado". Las tarjetas de indicadores y las gráficas muestran lo que devuelve el servidor, no lo recalculan.
7. **El precio es del admin** (P13): el diseño del contador no deja huecos, columnas vacías ni "•••" donde iría un precio; simplemente no existe.

## 2. Tokens

### 2.1 Color (claro)

Variables CSS de shadcn (`--background`, `--primary`, etc.) en un único archivo de tema; base neutra **zinc** (decidido 2026-11-13, diseño aprobado). Contrastes calculados con la fórmula WCAG sobre blanco al aprobar el diseño; falta medirlos en la web real con herramienta (meta abajo).

| Rol | Variable shadcn | Hex | Uso |
|---|---|---|---|
| Fondo de página | `--page` (propio; spec 016) | `#F6F6F7` | Fondo de la página, detrás de tarjetas y tablas (`bg-page`) |
| Fondo | `--background` | `#FFFFFF` | Área de contenido |
| Fondo lateral | `--sidebar` (y `--sidebar-*`) | `#FFFFFF` (spec 016; antes `#FAFAFA`) | Barra lateral, blanca; ítem activo con `--brand-soft` y barra de acento cobalto (4.1) |
| Superficie | `--card` / `--popover` | `#FFFFFF` | Tarjetas, sheets, diálogos, menús |
| Texto | `--foreground` | `#09090B` | Texto principal y cifras |
| Texto secundario | `--muted-foreground` | `#52525B` | Ayudas, metadatos, encabezados de tabla |
| Superficie suave | `--muted` / `--accent` | `#F4F4F5` | Hover de fila, ítem activo del menú, chips neutros |
| Botón principal | `--primary` | `#2B50E0` (cobalto; hover `--primary-hover` `#2443C4`) | Acción principal (una por pantalla) |
| Texto sobre principal | `--primary-foreground` | `#FFFFFF` | Etiqueta del botón principal |
| Tinta | `--ink` (propio; spec 016) / `--ink-foreground` | `#18181B` / `#FFFFFF` | Botón «fuerte» (`Boton variante="fuerte"`) y barras de las gráficas (`bg-ink`) |
| Acento de marca (cobalto) | `--brand` (propio) | `#2B50E0` (6,3 : 1); suave `#EEF1FD`, borde `#C9D3FA`, fuerte `#2443C4` | Foco, enlaces, selección, barra de avance |
| Éxito | `--success` (propio) | `#15803D` | Encontrado, guardado |
| Error | `--destructive` | `#B91C1C` | Fallo, no encontrado, baja |
| Aviso | `--warning` (propio) | `#B45309` | Discrepancia, "No se pudo confirmar", dañado |
| Borde | `--border` | `#E4E4E7` | Separadores, contorno de tarjetas y tablas |
| Borde de control | `--input` | `#8A8A93` (3,4 : 1) | Contorno de campos y casillas |
| Anillo de foco | `--ring` | `#2B50E0` | Foco visible (2 px + 2 px de separación) |

- **Botón principal** (decidido por el humano el 2026-11-30: **cobalto**): `--primary` `#2B50E0` con texto `#FFFFFF` (`--primary-foreground`), como en el código desde la spec 016 (D2). Sustituye la «opción A» del 2026-11-13 (principal en neutro oscuro `#18181B`). El neutro oscuro queda solo en la **Tinta** (`--ink` `#18181B`): la variante `fuerte` de `Boton`, las barras de las gráficas y otros elementos que no son la acción principal. El cobalto de marca (`--brand`) sigue en foco, enlaces, selección y avance.
- **Estados discretos**: en badges y avisos se usa fondo muy suave (≈ 5–10 % del color) con texto e ícono del color sólido; el color sólido de fondo se reserva para la banda "Verificado" y la acción destructiva confirmada. Nunca van solos: siempre ícono + texto.
- **Tono información** (spec 016, D7): cobalto suave, con la misma receta que los estados (fondo suave + borde + ícono + texto) en `Insignia`, `Aviso` y `Estado`. Lo usan, entre otros, los avisos del informe sobre los datos de la empresa («Sesión cerrada antes de guardar los datos de la empresa») y la insignia «Tiempo real» del valor actual.
- El borde de control pasó de `#A1A1AA` (2,6 : 1, no cumplía) a `#8A8A93` (3,4 : 1). El borde decorativo `--border` no tiene que cumplir 3:1 porque no delimita controles.
- **Modo oscuro** `[PENDIENTE]`: el estilo SaaS suele incluirlo y las variables ya permiten añadir `.dark` sin tocar pantallas; no entra al MVP salvo decisión humana.
- **Meta de contraste**: WCAG AA, 4.5:1 en texto normal y 3:1 en texto grande y bordes de controles. Se mide con herramienta (inspector de contraste de Chrome DevTools o Lighthouse) cada par de la tabla y el resultado se anota en el PR. Hoy es una meta, no un hecho.

### 2.2 Forma, sombra, espaciado

| Token | Valor | Nota |
|---|---|---|
| Radio base `--radius` | `0.625rem` (10 px; spec 016, antes `0.5rem`) | Botones y campos `rounded-lg`; tarjetas, sheets y diálogos `rounded-xl` |
| Bordes y sombras | Tarjetas y tablas con borde de 1 px y `shadow-xs`; `shadow-lg` solo en sheet, diálogo y menú | Sin sombras de color |
| Espaciado base | 4 px (escala Tailwind); bloques `gap-4` (16 px) por debajo de `md`, `gap-6` (24 px) desde `md`; márgenes de página 24–32 px desde `md` | Mucho blanco, nunca aire vacío sin propósito |
| Ancho de contenido admin | Fluido con máximo **1320 px** (D2 de la spec 001b, 2026-11-13) | Tablas a ancho completo del área |
| Objetivo táctil (densidad) | Control `--control-h` **44 px** y fila `--fila-h` 52 px en `/contar/**` y en `/app/**` por debajo de `md` (el mínimo táctil es 44 px); botón principal de conteo `--accion-h` 48 px y secundario 44 px; con mouse y ≥ 1024 px, el conteo mide 36 y 40 px (spec 027) | `/app/**` desde `md`: control 36 px y fila 44 px (`data-densidad="admin"`); el conteo conserva la densidad de pulgar también en computador (`data-densidad="conteo"`) (spec 016) |
| Separación entre objetivos | ≥ 8 px (`--separacion-objetivo`) | Evita toques erróneos |

- **Foco de los botones** (spec 016, T10): contorno de 2 px en `--ring` con 2 px de separación transparente (`outline`, no el anillo de sombra de shadcn, que pintaba la separación de blanco sobre `--page`).
- **Foco suave del panel «Verificación»** del conteo de escritorio (spec 016, T10): recibe el foco tras cada lectura, así que su foco es un borde `--ring` con un anillo tenue de 3 px (25 %) en lugar del anillo grueso.

### 2.3 Tipografía

- **Base**: pila del sistema, sin descargar nada: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`. Cifras con `tabular-nums`; códigos con `font-mono` del sistema.
- **Fuente de producto** (elegida 2026-11-13 en el diseño aprobado: **Geist** y **Geist Mono** para códigos; la dependencia sigue pendiente de aprobar en la spec de sistema de diseño): el estilo SaaS gana mucho con una sola familia cuidada. Opciones evaluadas: **Inter** o **Geist**, variable y **autoalojada** (servida desde la propia web, no desde un CDN de terceros, para no filtrar visitas ni depender de red externa). Es una **dependencia nueva** (paquete npm de la fuente o archivos en el repo, con su licencia) que el humano debe aprobar; hasta entonces se usa la pila del sistema y nada se rompe al cambiarla, porque la familia vive en una variable de tema.

| Uso | Móvil (`/contar`, y `/admin` por debajo de `md`) | Computador (`/admin` desde `md`) |
|---|---|---|
| Cuerpo | 16 px mínimo (evita zoom automático en iOS) | 14 px |
| Etiqueta / metadato / encabezado de tabla | 14 px mínimo | 12–13 px, `font-medium`, `--muted-foreground` |
| Título de página | 18–20 px semibold | 24 px semibold, `tracking-tight` |
| Nombre de activo (ficha) | 22 px semibold | 18 px semibold |
| Código (sticker) | 18 px `font-mono` | 13–14 px `font-mono` |
| Cifra de indicador o informe | 28 px semibold, `tabular-nums` | 30 px semibold, `tabular-nums` |

**Escala nombrada en tokens** (spec 016; `--fs-*`/`--lh-*` en `index.css`, expuestos a Tailwind como `text-*`; la fuente no cambia, Geist / Geist Mono):

| Token | Móvil | Escritorio (desde `md`) | Peso |
|---|---|---|---|
| `text-titulo-pagina` | 20 px | 24 px, `tracking-tight` | 600 |
| `text-titulo-seccion` | 16 px | 16 px | 600 |
| `text-cuerpo` | 16 px | 14 px | 400 |
| `text-etiqueta` | 14 px | 13 px | 500 |
| `text-cifra` | 28 px | 30 px | 600 |
| `text-codigo` | 18 px | 13 px | 500 |

Dinero: `$ 1.234.567,00` en `es-CO` (`Intl.NumberFormat`), siempre con la etiqueta "COP" en informes y exportaciones. El formateo es solo de presentación; las cifras vienen del servidor.

### 2.4 Íconos

Un solo juego de íconos de trazo fino en los dos modos, tamaño: admin desde `md`, 16 px; admin por debajo de `md`, `[PENDIENTE]`; conteo, 20–24 px; siempre acompañando texto (salvo botones de ícono con `aria-label` y tooltip). La opción natural con shadcn/ui es **`lucide-react`**: varios componentes de shadcn la importan por sí mismos. Es una **dependencia a aprobar**; no se da por instalada.

## 3. Componentes

### 3.1 shadcn/ui (se añaden con `npx shadcn@latest add`, sin reescribirlos)

Copiar un componente de shadcn/ui no es "cero dependencias": muchos instalan paquetes npm o arrastran otros componentes. La lista exacta se confirma con la salida de `npx shadcn@latest add` en la tarea que lo añada, se declara en su spec y la aprueba el humano antes.

| Componente | Dónde | Dependencia propia (a confirmar al añadir) |
|---|---|---|
| `sidebar` | App shell de admin: barra lateral colapsable | Sí; arrastra otros componentes (p. ej. `sheet`, `tooltip`, `separator`) y posiblemente íconos |
| `breadcrumb` | Migas de pan del encabezado de admin | Posiblemente íconos |
| `button` | Todo. Variantes `default` (una por pantalla), `outline`, `ghost`, `destructive` | Sí, Radix |
| `input`, `label`, `textarea` | Alta, login, invitación, nota, búsqueda | `label`: Radix |
| `select` | Categoría, estado físico, filtros cortos | Sí, Radix |
| `command` + `popover` | Buscador global, ubicación jerárquica, autocompletado, "copiar de un parecido", filtros de opciones | `command`: `cmdk`; `popover`: Radix |
| `card` | Indicadores, ficha, bloques de informe | — |
| `table` | Base de las tablas de datos (ver 4.3) | — |
| `badge` | Estado del activo, de la sesión, rol | — |
| `dropdown-menu` | Menú de usuario, acciones por fila | Sí, Radix |
| `sheet` | Inferior en conteo; panel lateral de edición en admin | Sí, Radix |
| `dialog` / `alert-dialog` | Crear/editar en admin desde `md`; acciones irreversibles | Sí, Radix |
| `tabs` | Informe: resumen / por categoría / por ubicación | Sí, Radix |
| `tooltip`, `separator`, `avatar` | Barra lateral colapsada, encabezado, menú de usuario | Sí, Radix |
| `sonner` (toast) | Éxito breve y errores no bloqueantes | `sonner` |
| `skeleton`, `alert` | Estados cargando; errores persistentes en pantalla | — |
| `chart` | Inicio de admin: valor por categoría, valor por ubicación y evolución entre conteos (CU-DSH-03, 04) | Sí: según la documentación de shadcn/ui se apoya en `recharts`. **Dependencia nueva**: a confirmar al añadir y a aprobar por el humano en la spec 010 |
| `form` + `checkbox` + `collapsible` | Formularios validados; selección de filas; opcionales colapsados | `form`: `react-hook-form`, `zod`, `@hookform/resolvers`; resto Radix |

**Bloques de referencia**: shadcn/ui publica bloques de ejemplo (paneles tipo dashboard, variantes de barra lateral, pantallas de inicio de sesión). Sirven como **punto de partida** para el app shell, el Inicio y el login; se eligen y adaptan en la spec de sistema de diseño (sección 11), sin fijar aquí nombres de bloques que no se hayan confirmado.

### 3.2 Propios (compuestos con los anteriores)

| Componente | Responsabilidad |
|---|---|
| `AppShell` (antes `AdminShell`, spec 020) | Marco compartido por los dos roles: barra lateral con menú filtrado por rol + encabezado (migas, buscador, usuario) + área de contenido (ver 4.1) |
| `CountShell` | Encabezado compacto (sesión, sala, estado de red) + contenido + barra de acción fija abajo (ver 5). El subtítulo (`subtitulo`) es texto o enlace (`{ texto, etiqueta, a }`; spec 022, T18): con sala, la ruta de la sala como texto (se corta con «…» si no cabe); sin sala y con sesión abierta, el enlace «Sin sala» (ver 7.1); sin sesión abierta, sin subtítulo |
| `Cifra` (kit; antes `StatCard`, borrado en la spec 016) | Indicador: rótulo, cifra del servidor, contexto ("de 200", "hace 5 min"), enlace al detalle |
| `TablaDatos` (kit; antes `DataTable`) | Tabla de datos con búsqueda, filtros, orden, paginación y acciones por fila (ver 4.3) |
| `ScannerView` | Visor de cámara (`BarcodeDetector` nativo o ZXing sobre `getUserMedia`, spec 023), marco de lectura = región que se lee (7.1), estados: pidiendo permiso, activo, poca luz, reflejo, pistas, denegado, sin cámara. **Siempre** incluye "Escribir código" |
| `AssetCard` | Nombre, código, categoría, ubicación esperada, estado. Precio **solo si el rol es admin** y el dato viene del servidor |
| `NetworkStatus` | Chip de envío: enviando, guardado, "No se pudo confirmar" + `Reintentar`; "Sin conexión" si el navegador lo reporta. Conserva el UUID pendiente |
| `ThreeFiguresCard` | Tres cifras (encontrado, no encontrado, total registrado) con fecha de corte y sesión; rótulo "Informe congelado". Desde la spec 016 es un envoltorio de `CifrasCongeladas` del kit |
| `LiveValueCard` | Valor en tiempo real, rotulado "Valor actual (no es el informe)"; nunca comparte tarjeta con `ThreeFiguresCard` (R7). Desde la spec 016 es un envoltorio de `Cifra` con `fuente="en_vivo"`: insignia «Tiempo real» (tono información) y «No es el informe» en el contexto |
| `LocationPicker` | Combobox jerárquico sede > sala > box con "última usada" arriba |
| `PendingList` | Activos sin verificar de la sesión, por ubicación |
| `BreakdownChart` | Gráfica de barras de valor por categoría o por ubicación (sobre `chart`); rótulo obligatorio de su fuente: "Valor actual (no es el informe)" o "Último informe cerrado · corte dd/mm/aaaa". Nunca mezcla las dos fuentes. Solo admin |
| `EvolutionChart` | Evolución entre conteos (sobre `chart`): valor registrado y % encontrado por sesión cerrada, con filtro por categoría; lee el desglose congelado del servidor. Solo admin |

**Kit propio** (spec 016; `web/src/components/kit/`, construido sobre `components/ui/` de shadcn sin reescribirlo; las pantallas importan del kit). `StatCard`, `EmptyState`, `ConEstado` y `CampoFormulario` quedaron borrados.

| Componente | Responsabilidad |
|---|---|
| `Boton` | Variantes `principal`, `secundario` (contorno), `fuerte` (`--ink`), `fantasma` y `peligro`; `cargando` (deshabilita, `aria-busy`, «…ando»), ícono, tamaño `accion` (48 px; 40 px en computador) y ancho completo |
| `Campo` | Etiqueta, ayuda, error y control (texto, selección, área); con `ayudaFija` la ayuda (p. ej. la política de contraseña) sigue a la vista junto al error (T10) |
| `Panel` | Superficie blanca con borde y `shadow-xs`; título con ícono, `plegable` (con `montarCerrado`, spec 022) y `pieFijo` |
| `EncabezadoPagina` | Título, descripción, migas y acciones de la página |
| `ListaDatos` | Filas rótulo/valor |
| `Insignia`, `Aviso`, `Estado` | Estados semánticos con la misma receta (2.1); `Estado` trae cargando (con `Esqueleto`), vacío y error |
| `Cifra`, `CifrasCongeladas` | Indicador y valor en vivo; tres cifras del informe congelado (R7) |
| `TablaDatos` | Ver 4.3 |
| `Dialogo`, `Confirmar` | Diálogo (centrado, lateral o inferior según el ancho) y confirmación; ver 3.3 |
| `BarraAccion` | Barra de acción fija abajo, con área segura (5) |
| `Pestanas` | Pestañas subrayadas (Pendientes, cola del conteo de escritorio, Activos, Discrepancias, Informe, Valor); si no caben, un degradado en el borde avisa que hay más (T10) |
| `Filtro` | Filtro de opciones con conteo (4.3) |
| `Progreso` | Barra de avance con su valor accesible (`aria-valuenow`) |
| `Tecla` | Atajo de teclado; tono `sobrePrincipal` dentro del botón principal |
| `MarcoImagen` | Caja fija de imagen, variantes `foto`, `logo` y `logoCabecera` (6.4) |
| `Menu` | Menú `⋯` de acciones por fila |
| `Casilla`, `Interruptor` | Selección de filas; mostrar u ocultar (p. ej. ubicaciones inactivas) |
| `SaltarContenido` | Enlace «Saltar al contenido» (4.1) |
| `Fecha`, `Notificaciones` | Selector de fecha; región de avisos de sonner (8) |

`Navegacion` no se creó: la receta del menú lateral vive en `AppShell` (y la repite `PlataformaShell`, 4.5).

### 3.3 Sheet, panel o diálogo

| Situación | Componente |
|---|---|
| Móvil, acción rápida tras escanear (verificar, ubicación, "otra ubicación") | **Sheet inferior** |
| Móvil, formulario corto (alta por escaneo) | Pantalla completa; botón principal fijo abajo |
| Admin desde `md`, crear o editar corto (ubicación, invitación) | Diálogo |
| Admin y contador desde `md`, editar un activo desde la tabla de Activos | **Diálogo centrado** sobre la lista (`Dialogo` del kit con `forma="auto"`, el mismo formulario que la ficha); al cerrarlo la lista conserva página, pestaña, búsqueda, filtros y orden. Por debajo de `md`, **hoja inferior**. Spec 021, C2; aprobado por el humano el 2026-11-29 (antes decía «sheet lateral derecho») |
| Admin por debajo de `md`, crear o editar | **Sheet inferior o pantalla completa, como en conteo** (D4 de la spec 001b, 2026-11-13) |
| Confirmación destructiva o irreversible (cerrar sesión, dar de baja) | `alert-dialog` en ambos modos, con el efecto explícito |
| Error que bloquea el flujo (sesión cerrada) | `alert` en pantalla, no toast |

Botones y confirmaciones (spec 016):

- **Cancelar** de los diálogos y de `Confirmar` es **secundario** (antes `ghost`); en `Confirmar` el foco empieza en «Cancelar» y vuelve a quien lo tenía.
- **Dar de baja** es un `Dialogo` con el motivo y la acción con la variante de **peligro**.
- **Cerrar una sesión de conteo** es un `Dialogo` que explicita el efecto, con el botón de **peligro**; el desfase de discrepancias («Aplicar de todos modos») usa `Confirmar`.
- **Conflicto `412` al editar** (T10): una sola acción principal, la del pie del formulario; «Guardar mis cambios» y «Descartar los míos» del aviso son secundarios.
- **Centrado también en el teléfono** (spec 017, T15b): `Dialogo` admite `centradoEnTelefono` (con `forma` `centrado` o `auto`) para que no pase a hoja inferior por debajo de `md`; a 375 px el cuadro deja 16 px de margen por lado, mide como máximo el alto de la pantalla menos 32 px, desplaza el cuerpo por dentro y deja el pie fijo abajo. Sin la opción, la tabla de arriba no cambia. Anchos del centrado: `normal` 448 px y `ancho` 576 px.

### 3.4 Ajustes de componentes del kit (spec 020, T7, 2026-11-26)

- **Pestañas** (`Pestanas`, en Activos, Discrepancias e Informe): el foco es un **contorno cobalto de 2 px por dentro** de la pestaña, no un anillo por fuera (el carril desplazable lo recortaba). Excepción a la regla general de foco de la sección 9.
- **Aviso** (`Aviso`): un botón que es enlace dentro de la acción del aviso («Ver el activo», «Volver al conteo») va **sin subrayado** y se ve como botón secundario.
- **Enlace dentro del texto** del detalle de sesión («Ver todas las ubicaciones»): se ve como enlace (cobalto oscuro y subrayado), no como texto en negrita; en el teléfono mide 44 px de alto. El título «Pendientes por verificar en …» reparte sus líneas para no dejar una palabra huérfana a 375 px.
- **Resumen del alta**: si falta el código, el «—» va en la fuente normal, como las demás filas (no en monoespaciada).

## 4. Layout del marco compartido (`/app/**`, antes `/admin/**`; responsive: celular y computador)

Desde la spec 020 (P38, decisión del humano del 2026-11-25) el marco de esta sección es **único para los dos roles** (`AppShell`) y vive en `/app/**`; `/admin/**` queda como alias que redirige a `/app/**` conservando subruta y query. Donde esta sección y la 6.2 dicen «admin» o `/admin`, se lee `/app` con el menú del rol correspondiente.

### 4.1 App shell

- **Barra lateral** (componente `sidebar`), colapsable a solo íconos (con tooltip) y recordando el estado. Arriba: "AssetControl" en texto (sin logotipo hasta T9). Grupos del **admin**: **General** (Inicio), **Inventario** (Activos, Registrar activo, Ubicaciones, Categorías), **Conteo** (Sesiones, Discrepancias, con entrada propia en el menú; spec 020), **Finanzas** (Valor actual), **Ajustes** (Usuarios). Abajo: "Ir a contar" (abre `/contar`) y la empresa activa (tenant) como texto: su nombre y, debajo, «Empresa activa».
- **Menú del contador** (spec 020, R4): Inicio, Contar (abre `/contar/escanear`), Activos, Registrar activo, Sesiones y Discrepancias. Cada entrada declara sus roles y el menú se filtra con el rol de la sesión.
- **Encabezado** (altura ~56 px, borde inferior): botón para colapsar la barra, **migas de pan** (`Sesiones / Conteo nov 2026 / Informe`), **buscador global** al centro o a la derecha, y **menú de usuario** (avatar con iniciales, nombre, rol, "Cerrar sesión").
- **Buscador global**: abre un `command` (también con `Ctrl/⌘ K`) que busca activos por código o nombre y salta a su ficha; alcance más allá de activos `[PENDIENTE]` (recomendación MVP: solo activos y navegación a pantallas). La búsqueda la resuelve el servidor, filtrada por tenant.
- **Área de contenido**: título de página + descripción corta a la izquierda, acciones de página a la derecha (una principal); debajo, tarjetas y tablas.
- **Por debajo de `md`**: la barra lateral se convierte en un menú tipo `sheet` que se abre desde el encabezado (componente `sheet` ya previsto en 3.1; sin dependencias nuevas). Reglas completas del modo celular en 4.4.
- **Barra lateral blanca** (spec 016, D8): el ítem activo lleva fondo `--brand-soft`, texto cobalto fuerte, peso semibold y una barra de acento cobalto de 3 px a la izquierda, además de `aria-current` (nunca solo el color). El contenido va sobre `--page`.
- **«Saltar al contenido»** (spec 016, T10): primer enlace de los dos marcos (`AppShell` y `CountShell`, y también de la consola, 4.5); lleva al área de contenido.
- **Logo en la cabecera** (spec 016, D13 b): la variante `logoCabecera` de `MarcoImagen` mide 32 px de alto y como máximo 120 px de ancho; hoy ninguna cabecera de la web la usa.
- El contador ve el marco con su menú en `/app/**` (spec 020, P38). Las pantallas exclusivas del admin (Usuarios, Empresa, Ubicaciones, Categorías, Valor e Informe) no aparecen en su menú; si las abre, la web lo lleva a `/app` o a "Sin permiso" y el servidor responde 403 (ocultar el menú no es seguridad).
- **En el computador**, `/contar` del contador redirige a `/app`, salvo el espacio de conteo (`/contar/escanear`, `/contar/escribir`, `/contar/activo/:codigo`), que se muestra sin redirigir; `/contar/nuevo` lleva a `/app/activos/nuevo` con su query y `/contar/pendientes` al detalle de la sesión filtrado por la sala (`?ubicacion=`), y el historial del conteo lleva a la ficha del activo. En el teléfono `/contar/**` no cambia.

### 4.2 Inicio / Resumen (`/admin`)

**Entra al MVP** (decisión del humano, 2026-11-11): módulo M11, CU-DSH-01..04 de [07](07-casos-de-uso-y-modulos.md), spec 010.

- **Tarjetas de indicadores** (`StatCard`), en una o dos filas: **Activos hoy** (conteo en tiempo real de los activos `activo` o `en_reparacion`, sin los `dado_de_baja`, P15/R7; puede indicar aparte cuántos están en reparación; no es `total_registrado`, que es la cifra congelada del informe; nombre por defecto revisable, 2026-11-11), **Valor actual** (mismo criterio de estados que Activos hoy; rótulo "No es el informe", enlace a `/admin/valor`), **Avance del conteo abierto** (% verificado, barra de avance en acento y enlace a pendientes por ubicación; sin sesión abierta: "Sin sesión abierta" + [Abrir sesión]), **Discrepancias** sin resolver (enlace a la lista), **Dañados o en reparación** (rotula su fuente: estado vigente + estado físico de la sesión indicada, P26; enlace a la tabla de Activos filtrada).
- **Último informe cerrado**: `ThreeFiguresCard` con las tres cifras, fecha de corte y rótulo "Informe congelado"; enlace al informe. Va separada de la tarjeta de valor actual (R7).
- **Gráficas** (`BreakdownChart`): valor por categoría y valor por ubicación, cada una con su fuente rotulada ("Valor actual" o "Último informe cerrado"; fuente por defecto `[PENDIENTE]` P23).
- **Evolución entre conteos** (`EvolutionChart`): valor registrado y % encontrado por sesión cerrada, con selector de categoría; solo sesiones cerradas de tipo conteo, leídas del desglose congelado. Cuántas sesiones por defecto: `[PENDIENTE]` P22.
- **Actividad reciente**: tabla compacta de los últimos eventos (fecha, usuario, evento, activo) con enlace a "Ver todo" `[PENDIENTE: pantalla de actividad global o solo historial por activo]`.
- **Con el kit** (spec 016, T7): «Activos hoy» y las demás cifras son `Cifra`; el avance del conteo usa `Progreso`; las gráficas de barras tienen la superficie de `Panel` y la barra en `bg-ink`; en la actividad reciente la fila entera es el objetivo táctil del enlace.

### 4.2.1 Inicio del contador (sin precios)

Dónde vive (P25 cambiada por P38, 2026-11-25): **en el computador**, en `/app`, dentro del marco compartido (4.1), en dos columnas (spec 015 R8); **en el teléfono**, en `/contar` a 375 px (boceto de abajo). Mismo contenido en los dos, sin precios (P25, decidida el 2026-11-15): tarjeta de **Activos hoy** (total en tiempo real), **Avance del conteo abierto** (% verificado y pendientes por ubicación) y **Actividad reciente** sin precios (sin eventos `precio_cambiado` ni montos). Valor actual, discrepancias, dañados, último informe, gráficas y evolución **no existen** para él: no se ocultan con un hueco ni con "•••", y el servidor no envía esos datos (P13).

```
┌─────────────────────────┐
│ AssetControl           ●│
├─────────────────────────┤
│ ┌──────────┐┌──────────┐│
│ │Activos   ││Conteo nov││
│ │200       ││60 %      ││
│ └──────────┘└──────────┘│
│ Pendientes por ubicación│
│ Sala 2          8  ›    │
│ Bodega         12  ›    │
│ Actividad reciente      │
│ 10:42 Verificado Autocl.│
│ 10:40 Activo creado Sil.│
├─────────────────────────┤
│ ▓[      Escanear     ]▓ │
└─────────────────────────┘
```

### 4.3 Tablas de datos

Patrón para Activos, Ubicaciones (vista lista), Sesiones, Discrepancias, Usuarios:

- **Barra de herramientas**: búsqueda por texto, filtros como botones `outline` con conteo de seleccionados (p. ej. Categoría, Ubicación, Estado), "Limpiar filtros"; a la derecha la acción principal. En Activos la principal es **"Registrar activo"** y "Exportar" queda como secundaria (decisión del humano, 2026-11-13).
- **Tabla**: encabezados en 12–13 px `--muted-foreground`, filas de ~44 px, hover suave, cifras alineadas a la derecha con `tabular-nums`, códigos en `font-mono`, estados como `badge`. Orden al hacer clic en el encabezado.
- **Acciones por fila**: menú `⋯` (`dropdown-menu`) con Ver, Editar, Mover, Historial, Dar de baja (destructiva, al final y con `alert-dialog`).
- **Paginación** al pie: "1–25 de 200", tamaño de página y anterior/siguiente. En **Activos** (spec 021, 2026-11-29) la paginación, el orden y el filtro los resuelve el servidor: 25 filas, anterior/siguiente, orden por Código, Nombre y Precio de compra (esta columna solo admin) y filtros de búsqueda, estado, categoría y ubicación. En las demás pantallas de esta sección, si van en cliente o en servidor sigue `[PENDIENTE]`; el contrato de la API se fija en la spec de cada módulo.
- **Filtros en el encabezado (Activos, spec 021, C1):** desde `md`, Categoría, Ubicación y Estado se filtran desde el encabezado de su columna (icono de filtro del mismo tamaño que la flecha de orden; tenue sin filtro, título oscuro con filtro) y la barra queda solo con la búsqueda y «Limpiar filtros». En el teléfono, sin encabezados, la barra lleva «Orden», Categoría y Ubicación, y el estado va en las pestañas. El resto de tablas de esta sección sigue con los filtros en la barra.
- **Estados**: esqueleto de filas, vacío con acción y error con reintento (sección 8). Por defecto, `TablaDatos` sustituye la tabla entera (encabezados incluidos) por el estado. Con la opción **`encabezadoFijo`** (falsa por defecto; spec 021, C3, solo la usa Activos), desde `md` los encabezados, con su orden y sus filtros, siguen visibles y montados mientras carga, sin filas y con error: el esqueleto (filas fantasma ocultas al lector y «Cargando activos» en `role="status"`), el vacío o el error van dentro del cuerpo de la tabla. Las demás tablas siguen sustituyendo la tabla por el estado; por debajo de `md` las tarjetas no cambian.
- **`TablaDatos`** (kit, spec 016): búsqueda y filtros en su barra, orden accesible (`aria-sort`), paginación «‹ Anterior» / «Siguiente ›» (en vez de chevrons), fila clicable y doble clic o Enter para abrirla (`onAbrirFila`, con la pista `ayudaAbrirFila`; spec 017, T15b), `nombrarFilas`, columnas con `encabezadoOculto`, foco devuelto a quien abrió y, por debajo de `md`, vista de tarjetas. Por debajo de `md` las celdas llevan 8 px de relleno lateral (12 px desde `md`); la fila de total (`pie`) hereda la clase de cada columna (T10).
- **Tablas de informe y de valor**: fila de total en el pie, opaca (`bg-muted`), y en el teléfono desplazamiento horizontal con la primera columna fija.
- **Activos** lleva las pestañas subrayadas (`Pestanas`) encima de la `TablaDatos`.
- **Piezas del kit para tablas (spec 021):**
  - Utilidad **`sombra-desplazamiento`** (`index.css`): sombra arriba y abajo en una lista que se desplaza, para que se note que hay más.
  - **`Filtro`**: prop `sinLimpiar` (quita el pie «Limpiar»; la usa el menú «Orden», que ya tiene «Más recientes»); «Limpiar» con el icono `FilterX`, como «Limpiar filtros» de la barra; lista de hasta 23 rem, limitada al alto disponible del panel; `collisionPadding` de 8 px. Con `apariencia="encabezado"` (el título de la columna es el disparador), elegir una opción o «Limpiar» cierra el panel y devuelve el foco al disparador.
  - **`LocationPicker`** con `apariencia="encabezado"`: mientras cargan las ubicaciones, el combobox sigue llamándose «Ubicación» y lleva la descripción «Cargando ubicaciones…» (`aria-describedby`).
  - **Subtítulo de carga** del encabezado de página: mientras carga, la cifra cede su sitio a una barra tenue del mismo alto (sin el total de otra consulta) y el lector oye «Cargando el total».
- El patrón "data table" de shadcn/ui se apoya en **`@tanstack/react-table`**: es una **dependencia a aprobar**, no se da por instalada. Alternativa sin ella: `table` simple con orden y filtro propios (aceptable para pocas columnas).
- **Por debajo de `md`**: lista de tarjetas o scroll horizontal con columnas prioritarias, según 4.4.

### 4.4 Responsive: celular y computador

Decisión del humano (2026-11-11): toda la aplicación, también `/admin/**`, se usa y se ve bien en el celular y en el computador. Se conserva el mismo estilo SaaS sobrio; cambia la disposición, no el lenguaje visual. `/contar/**` sigue siendo móvil primero (sección 5).

- **Breakpoint**: `md` de Tailwind. Desde `md`, el layout de 4.1–4.3 tal cual; por debajo, las reglas de esta sección.
- **Navegación**: la barra lateral se convierte en un menú tipo `sheet` abierto desde un botón del encabezado; mismos grupos y entradas. El buscador global se mantiene (ícono que abre el `command`).
- **Tablas de datos**: pasan a **lista de tarjetas** (una tarjeta por fila, con los datos clave y el menú `⋯`) o a **scroll horizontal con columnas prioritarias** fijas a la izquierda. Criterio por pantalla:

| Pantalla | Criterio por debajo de `md` |
|---|---|
| Activos | **Lista de tarjetas** (nombre, código, categoría, ubicación, estado, conteo, precio y menú `⋯`), spec 001b |
| Ubicaciones (vista lista) | `[PENDIENTE]` |
| Sesiones | `[PENDIENTE]` |
| Discrepancias | `[PENDIENTE]` |
| Usuarios | `[PENDIENTE]` |
| Informe (pestañas por categoría, por ubicación, no encontrados) | **Scroll horizontal dentro de la tabla con la primera columna fija**, spec 001b |
| Actividad reciente del Inicio | **Lista** (evento, hora, activo, código, usuario y detalle), spec 001b |

- **Formularios**: una sola columna; campos de 16 px mínimo (evita el zoom automático de iOS); objetivos táctiles de 44 px (`min-h-11`) y ≥ 8 px entre ellos.
- **Inicio**: tarjetas de indicadores en una o dos columnas; **gráficas del dashboard apiladas** (una debajo de otra, a ancho completo), cada una con su rótulo de fuente y su "Ver como tabla".
- **Pantallas con el kit** (spec 016):
  - **Barra de acción** `BarraAccion`, pegada abajo (`sticky`), con el área segura del teléfono.
  - **Informe**: «Exportar PDF» es la principal y «Exportar Excel» la secundaria; «Ir a Empresa» (aviso de datos de la empresa incompletos) es secundario.
  - **Registrar activo**: pasos numerados en círculos `--brand-soft`.
  - **Sesiones**: la sesión abierta va en una tarjeta «En curso» con `Progreso`; las cerradas, en `TablaDatos`.
  - **Discrepancias**: las acciones del lote van en la barra de la tabla («Aplicar» principal, «Descartar» secundario); en la fila, Aplicar y Descartar son secundarios; «Seleccionar todas» se ve también en el teléfono.
  - **Ubicaciones**: tarjetas por sede (árbol sede > sala > box) con el menú `⋯` del kit por fila. **Empresa**: dos `Panel`.
  - **Estados vacíos**: si el encabezado de la página ya tiene la acción principal, la acción del vacío es secundaria.
- **Verificación visual**: cada pantalla, de admin y de conteo, se revisa en navegador real a **375 px** y a **1440 px** (skill `browser-qa`) antes de mostrarse (sección 11).

### 4.5 Consola de plataforma (`/plataforma/**`, spec 017)

Consola de los desarrolladores de AssetControl, separada de la app de una empresa (rutas en 6.3, estados en 8). Mismo lenguaje visual y la densidad del admin (36 px desde `md`, 48 px por debajo).

- **Marca** (decisión del humano, 2026-11-30): el texto **«AssetControl Dev»**, sin insignia ni color nuevo; distingue la consola del acceso de una empresa. En el acceso se compone de «AssetControl» de `MarcoAcceso` más el rótulo « Dev» (`MarcaPlataforma`, pasado como `marca`); en el marco (`PlataformaShell`), junto al logo, a 1440 px en la barra lateral y a 375 px en el encabezado.
- **Acceso** (`/plataforma/entrar`): el mismo `MarcoAcceso` que el login de la empresa, con la marca «AssetControl Dev»; título «Iniciar sesión»; «Correo» y «Contraseña» (oculta, `current-password`); botón principal «Entrar» («Entrando…»). Sin «¿Olvidaste tu contraseña?» (la restablece el operador por CLI) ni invitación. Errores en un aviso arriba con el foco: «Correo o contraseña incorrectos.», «Demasiados intentos, espera … e intenta de nuevo.». El login lee los valores del formulario al enviar (no guarda la contraseña en estado) y, tras un error, borra la contraseña y conserva el correo.
- **Marco a 1440 px** (`PlataformaShell`): barra lateral blanca de 256 px (no el `sidebar` de shadcn; no se colapsa) con la marca arriba, el rótulo «Módulos» y un ítem por módulo con el mismo estado activo que `AppShell` (4.1); abajo, tarjeta con iniciales, nombre y correo del desarrollador y «Cerrar sesión». Sin encabezado superior ni buscador. Contenido sobre `--page`, con máximo de 1320 px, como en `/app/**`.
- **Marco a 375 px**: encabezado de 56 px con el logo y la marca y «Menú» (fantasma con ícono) a la derecha; «Menú» abre una hoja inferior (`Dialogo`) con los módulos y la cuenta; elegir un módulo la cierra.
- **Sesión en el cliente**: el token de acceso vive solo en memoria (sin `localStorage` ni `sessionStorage`) y la consola tiene su propio cliente de consultas, separado del de la empresa. «Cerrar sesión» vacía la caché; si falla en el servidor, la sesión queda abierta y lo avisa.
- **Empresas** (`/plataforma/empresas`): `EncabezadoPagina` «Empresas» («Las empresas que usan AssetControl. Aquí ves su estado y cuántos usuarios tienen; nunca sus datos de negocio.») con la principal «Nueva empresa» (a 375 px, a ancho completo). `TablaDatos` con el buscador «Buscar por nombre» (filtra al escribir, en la web) y el `Filtro` único «Estado» (Activas, Desactivadas, Todas, con conteos). Columnas: Empresa, Estado (`Insignia` éxito «Activa» o neutra con ícono de apagado «Desactivada»), Creada (fecha media es-CO), Usuarios activos y Admins activos (cifras a la derecha), Logo («Sí» o «Sin logo» atenuado) y `⋯`. Sin admins activos, junto al nombre, `Insignia` de aviso «Sin admin activo». A 375 px, tarjetas.
  - **Menú `⋯`**: «Editar» (lápiz), «Ver usuarios» (a `/plataforma/usuarios?empresa=<id>`, solo si el módulo Usuarios está habilitado) y, tras un separador, «Desactivar» (peligro) o «Reactivar». El doble clic o Enter sobre la fila también abre «Editar» (pista `title` «Doble clic para editar», solo en escritorio), incluso con la empresa desactivada; el doble clic sobre el menú o sus opciones no abre la fila.
  - **Confirmar**: «¿Desactivar <empresa>?» («Los usuarios de **<empresa>** no podrán entrar. No se borra nada. Puedes reactivarla cuando quieras.», «Sí, desactivar» en peligro) o «¿Reactivar <empresa>?» («Los usuarios activos de **<empresa>** podrán volver a entrar con su correo y contraseña.», «Sí, reactivar» principal). Resultado en un toast.
- **Nueva empresa** (`/plataforma/empresas/nueva`; formulario único, decisión del humano 2026-11-21): columna centrada de 768 px como máximo, migas «Empresas › Nueva empresa» y «La empresa, su logo si lo tienes y su primer admin, en un solo paso.». Tres `Panel`, en este orden: «Datos de la empresa» (ícono de edificio; Nombre o razón social\* y Dirección\* a lo ancho, NIT, Teléfono y Correo de la empresa en dos columnas desde `sm`), «Logo (opcional)» (ícono de imagen; «Sale arriba a la izquierda en los informes. Si no lo tienes ahora, se sube después desde Editar empresa o lo sube su admin.») y «Primer admin» (ícono de persona; Nombre\*, Correo\*, Contraseña\* y Confirmar contraseña\*, con mostrar/ocultar y la política a la vista; las contraseñas se leen al enviar y se vacían al responder el servidor). Bajo las contraseñas, un `Aviso` informativo con ícono de llave: «El admin deberá cambiar esta contraseña al entrar.» / «No se vuelve a mostrar. Si se pierde, define otra desde Usuarios.». Acciones «Cancelar» y «Crear empresa» (principal, ícono +, «Creando empresa…» durante las dos llamadas); a 375 px apiladas a lo ancho, la principal arriba.
  - **Bloque de logo** (compartido con Editar empresa): `MarcoImagen` `logo` con la vista previa o «Sin logo»; a la derecha desde `sm` (debajo en el teléfono), «Horizontal, de 160 × 64 px. PNG, JPG o WebP de hasta 2 MB. Si es más grande o de otra proporción, se encoge a esa medida sin deformarse.», el nombre del archivo, «Elegir imagen» / «Elegir otra imagen» (secundario) y «Quitar imagen» (fantasma) cuando hay archivo. Un archivo que no es PNG/JPG/WebP: «Ese archivo no es una imagen PNG, JPG o WebP. Elige otro.». Si tras reducirlo pasa de 2 MB, se dice en el bloque, con el foco en «Elegir otra imagen», y no se crea nada.
  - **Éxito**: `Panel` centrado «Empresa lista» (check en círculo verde suave), «<empresa> ya está activa y con su logo / sin logo por ahora. Entrega al admin su correo (<correo>)…» y el aviso de cambio en negrita; «Volver a empresas» (principal) y «Crear otra empresa» (secundario).
  - **Fallo parcial del logo**: el formulario se sustituye (no se reenvía) por un `Aviso` de advertencia con el foco, «Empresa creada; el logo no se pudo subir», el motivo y que la empresa y su admin ya existen; acciones «Editar empresa» (abre el diálogo con el mismo archivo elegido) y «Volver a empresas» (principal). Debajo, `Panel` «Datos para el admin». Si el logo se sube desde el diálogo, al cerrarlo la pantalla pasa a «Empresa lista».
  - **`409 empresa_existente`**: se trata como creada por un envío anterior, se sube el logo si se eligió y el resultado lleva el `Aviso` «Esta empresa ya se había creado» («(el correo es el del primer envío)»).
- **Editar empresa** (diálogo centrado también en el teléfono, 576 px como máximo; 3.3): título «Editar empresa» y el nombre como descripción. Cargando: esqueleto de cinco filas; error: «No se pudieron cargar los datos de la empresa» con «Reintentar»; `409 empresa_sin_datos`: aviso informativo «Esta empresa aún no tiene sus datos. Los completa su admin desde su pantalla Empresa; después podrás editarlos aquí.», sin formulario ni pie.
  - Los cinco campos del alta, precargados, con la nota «Salen en los próximos informes de la empresa. Los informes ya cerrados conservan los datos que tenían.». Pie: «Cancelar» y «Guardar cambios» (principal, «Guardando…»), deshabilitado sin cambios. Errores en su campo (también el `422`); los generales (`503`, `429`, sin conexión, `404`) en un `Aviso` arriba, sin cerrar el diálogo. Al guardar: toast «Cambios guardados en <nombre>» y se cierra (si hay un logo elegido sin subir, se queda abierto).
  - **Bloque «Logo»** bajo la ficha: `Insignia` «Tiene logo» (éxito) o «Sin logo» (neutra); la consola no lee el archivo vigente. El bloque de logo del alta más el botón **fuerte** «Reemplazar logo» o «Subir logo» («Subiendo logo…»), deshabilitado hasta elegir archivo; es fuerte, no secundario, para no competir con «Guardar cambios» ni confundirse con «Elegir imagen». Éxito: toast «Logo de <empresa> reemplazado/subido». Fallos en un `Aviso` dentro del bloque: `413` y `415`/`422` con «Elegir otra imagen»; `503 logos_no_disponibles`, `503`, `429` y sin conexión con «Reintentar» (mismo `logo_id`).
- **Usuarios** (`/plataforma/usuarios`): `EncabezadoPagina` «Usuarios» («Quién tiene acceso a cada empresa. Puedes corregir el nombre o el rol de alguien, definirle una contraseña temporal o desactivarlo sin borrar nada; los nuevos usuarios los invita el admin de la empresa.»). Selector «Empresa» (máximo 448 px; las desactivadas con «(desactivada)»); la empresa elegida queda en la URL (`?empresa=<id>`). Línea de resumen «<empresa> · N usuarios · M activos». `TablaDatos` con Nombre, Correo, Rol (Admin/Contador) y Estado (`Insignia` «Activo» o «Desactivado» y, si aplica, la de aviso con llave «Cambio de contraseña pendiente»). No muestra fecha de alta (no existe en el modelo).
  - **Acciones por fila**: tres botones secundarios visibles, sin menú `⋯`: «Editar» (lápiz), «Restablecer contraseña» (llave) y «Desactivar»/«Reactivar»; nombres accesibles «Editar a <nombre>», «Restablecer la contraseña de <nombre>». A 1440 px, en línea a la derecha; a 375 px, «Editar» y «Desactivar» en dos columnas y «Restablecer contraseña» debajo a lo ancho, todos de 48 px. El doble clic o Enter sobre la fila abre Editar solo si «Editar» está habilitado.
  - **Empresa desactivada o aún desconocida**: `Aviso` «Esta empresa está desactivada» / «Sus usuarios no pueden entrar. Para editar, restablecer la contraseña, desactivar o reactivar a alguien, primero reactiva la empresa en Empresas.» con «Ir a Empresas»; los botones quedan deshabilitados y descritos por ese aviso, y la fila no se abre.
  - **Confirmar** desactivar («¿Desactivar a <nombre>?», «Sí, desactivar» en peligro) o reactivar («¿Reactivar a <nombre>?», «Sí, reactivar» principal); éxito en un toast. Rechazos en un `Aviso` de error sobre la tabla (último admin activo, empresa desactivada, usuario que ya no aparece, `429` con la espera, `503`/sin conexión con «Reintentar»).
- **Editar usuario** (diálogo centrado también en el teléfono, 448 px como máximo): título «Editar usuario», descripción «<nombre> · <empresa>». «Correo» deshabilitado («El correo no se cambia desde la consola: es con el que la persona entra.»), «Nombre\*» (cambia también en otras empresas) y «Rol\*» (Admin o Contador, con la ayuda de que cambiar el rol cierra su sesión abierta). Membresía desactivada: aviso informativo «Acceso desactivado». Pie «Cancelar» y «Guardar cambios», deshabilitado sin cambios. Cambiar el rol pide `Confirmar`, no de peligro («¿Hacer admin a <nombre>?» / «¿Cambiar a <nombre> a contador?», «Sí, cambiar el rol»); cambiar solo el nombre, no. Rechazos dentro del diálogo, arriba, con el foco (`409 ultimo_admin`, `409 empresa_inactiva`, `404`, `429`, `503`/sin conexión con «Reintentar»; `422` en su campo). Éxito: toast «Cambios guardados para <nombre>» o «<nombre> ahora es <rol> en <empresa>».
- **Restablecer contraseña** (mismo diálogo centrado de 448 px): título «Restablecer contraseña», descripción «<nombre> · <empresa>». Antes de los campos, `Aviso` informativo con llave «Entrégala por tu propio medio» / «<nombre> deberá cambiarla al entrar y perderá su sesión abierta. No se vuelve a mostrar.». «Contraseña temporal\*» y «Confirmar contraseña\*» (`CampoContrasena`, ocultas por defecto, `new-password`, máximo 128) con la política «Entre 10 y 128 caracteres. Evita contraseñas comunes.». Sin «Copiar» ni generador. Pie «Cancelar» y «Definir contraseña» (principal, llave, «Definiendo…»). `Confirmar`, no de peligro: «¿Definir una contraseña temporal para <nombre>?», que avisa que se cierran todas sus sesiones, también en otras empresas; «Sí, definir la contraseña».
  - **Seguridad visible**: los campos se vacían tras cualquier respuesta, al cancelar o cerrar, y «Mostrar» vuelve a oculto; tras un error, «Por seguridad, los dos campos se vaciaron. Escribe la contraseña de nuevo en los dos.». La contraseña no va en toast, avisos ni regiones vivas. Sin reintento automático (no es idempotente): con `429`/`503` el botón muestra la cuenta atrás («Espera 30 s»); sin conexión: «No sabemos si la contraseña cambió…».
  - **Éxito**: se cierra, toast «Contraseña temporal definida» («Entrégasela a <nombre> por tu propio medio. Deberá cambiarla al entrar.») y la fila muestra «Cambio de contraseña pendiente».
- **Actividad** (`/plataforma/actividad`): `EncabezadoPagina` «Actividad» («Lo que se hizo en la consola y con los comandos del operador, de lo más reciente a lo más antiguo. Solo lectura; fechas y horas de Colombia.»). `TablaDatos` con `Filtro` único «Empresa», `Filtro` único «Acción» y «Desde» / «Hasta» con `Fecha` (sin días futuros; uno limita al otro); «Limpiar filtros». Columnas: Acción, Fecha (hora de Colombia), Resultado (`Insignia` «Hecho» o «Rechazado»; hoy solo «Hecho»), Quién (nombre u «Operador» con ícono de terminal) y Empresa («—» si no aplica). A 375 px, tarjeta compacta. Debajo, «N registros cargados» y «Cargar más» (secundario), o «N registros · no hay más».
  - **Acciones**: Inicio de sesión, Empresa creada, Empresa editada, Empresa desactivada, Empresa reactivada, Logo subido, Logo reemplazado, Usuario desactivado, Usuario reactivado, Usuario editado, Contraseña temporal definida, Desarrollador creado, Contraseña de desarrollador restablecida, Desarrollador desactivado, Desarrollador reactivado.

## 5. Layout de conteo (`/contar/**`, móvil, 375 px)

Mismo lenguaje visual que admin (tipografía, color, radios, íconos, badges), con densidad de una mano:

- **Encabezado compacto** (blanco, borde inferior; spec 016, T10): retroceso a la izquierda (y atajo al inicio del conteo si «Volver» lleva a otra pantalla), con objetivos de 48 px; a su lado, en dos líneas alineadas a la izquierda, el título y debajo la sala junto a `NetworkStatus` (chip "En línea", "Enviando…", "No confirmado", una `Insignia` del kit). Sin menús en la esquina superior.
- **Contenido**: tarjeta con borde, sin sombra; datos en filas rótulo/valor; badges de estado iguales a los de admin.
- **Barra de acción fija abajo**: fondo `--background`, borde superior, respeta el área segura del teléfono; contiene la acción principal a ancho completo y, si hace falta, una secundaria `outline` encima. En el alta (`/contar/nuevo` y `/app/activos/nuevo` por debajo de `md`; spec 022, T8), la barra se vuelve invisible mientras el teclado está en pantalla, sin perder su lugar (7.3).
- La barra es la `BarraAccion` del kit dentro de un `<footer>`: principal de 48 px y secundaria de 44 px (spec 027).
- **Campo del código** («Escribir código»): 56 px de alto y 24 px de letra. La hoja «¿Dónde lo encontraste?» ofrece opciones de 48 px.
- **Mensajes de pantalla completa** del conteo (p. ej. la sesión cerrada): panel tonal (fondo suave y borde de aviso o de error).
- **Contar por lugar** (spec 027): en el teléfono, filas con foto, nombre, código y marca, y una sola acción «Guardar N vistos»; la foto abre la ficha en una hoja. En el computador, lugares a la izquierda, tarjetas al centro y ficha a la derecha.
- **Conteo de escritorio**: densidad de 36 px, cabecera de 72 px y la cola con pestañas subrayadas.
- **Alta en el teléfono**: paneles por bloque y «Más datos» plegable (7.3).
- Sheets inferiores para elegir y confirmar; nada de diálogos centrados en móvil salvo `alert-dialog`.
- **En computador** (desde `md`): columna centrada con ancho máximo de **480 px** (D5 de la spec 001b); mismo layout de una mano, verificado también a 1440 px.

## 6. Inventario de pantallas

Rutas **propuestas** (`[PENDIENTE]` de fijar en las specs 002–010). "Precios" indica si la pantalla cambia según el rol.

### 6.1 Conteo (`/contar/**`, móvil primero; ambos roles)

| Ruta | Pantalla | CU | Precios |
|---|---|---|---|
| `/login`, `/invitacion/:token` | Iniciar sesión; aceptar invitación | ACC-01, 03 | — |
| `/cambiar-contrasena` | «Cambia tu contraseña» (spec 017, T4): obligatoria mientras la cuenta tenga `debe_cambiar_password` (cualquier ruta con sesión lleva aquí y, al guardar, sigue a donde iba) o voluntaria. Ver abajo | — | — |
| `/contar` | Inicio del contador en el teléfono (4.2.1): sesión abierta, avance, pendientes por ubicación, actividad reciente, botón "Escanear". En el computador redirige a `/app` (P38) | SES-02, DSH-01, 02 | **Sin ningún precio para el contador** |
| `/contar/escanear` | Escáner + "Escribir código" + cámara denegada | CAT-01, VER-05 | — |
| `/contar/activo/:codigo` | Ficha / verificar con un toque; ubicación distinta; daño | VER-01..03 | **Admin ve precio de referencia; contador no** |
| `/contar/nuevo?codigo=` | Alta por escaneo: código, copiar de un parecido (nombre y categoría), nombre, precio, categoría, ubicación; «Más datos» plegado con marca, modelo y serial en «No aplica» y subtipo que sigue al nombre; «Guardar activo» fijo abajo (spec 022, 7.3) | CAT-02, 03 | **El contador escribe el precio y después no lo ve** |
| `/contar/pendientes` | Activos sin verificar de la sesión, con una pestaña por ubicación (empieza en la de la sala de trabajo). Mejora futura sin decidir (spec 022, H8): cambiar las pestañas por un selector con los conteos cuando hay muchas salas | VER-04, SES-02 | — |
| `/contar/activo/:codigo/historial` | Línea de tiempo del activo | HIS-01 | **Contador no ve eventos ni valores de precio** |
| (estado en todas) | "No se pudo confirmar / Reintentar"; "La sesión se cerró" | VER-06, SES-04 | — |

**Pantallas de acceso y de sistema** (`MarcoAcceso`: iniciar sesión, invitación, recuperar, nueva y cambiar contraseña, la entrada de Plataforma y los mensajes de sistema): título, descripción e ícono **centrados**, sin excepción (decisión del humano, 2026-11-25). Los campos y botones del formulario conservan su alineación. Un solo marco para el acceso y los mensajes de sistema (spec 016): marca arriba y una superficie de 400 px como máximo (a 375 px ocupa el ancho con 16 px de margen); mientras se comprueba la sesión, «Comprobando la sesión»; al entrar, «Entrando…».

**«Cambia tu contraseña»** (`/cambiar-contrasena`, spec 017, T4), en `MarcoAcceso`, fuera de los marcos de la app:

- Con la marca `debe_cambiar_password`: ícono de llave (tono neutro) y «Antes de seguir, cambia la contraseña que te entregaron por una que solo tú conozcas.». Sin la marca (cambio voluntario): sin ícono y «Escribe la actual y la nueva. Al guardarla se cierran tus otras sesiones abiertas.».
- Campos: «Contraseña actual» (`autocomplete="current-password"`, foco inicial), «Contraseña nueva» (mostrar/ocultar y la política a la vista) y «Confirma la contraseña nueva» (mostrar/ocultar). Un campo `username` con el correo para que el gestor de contraseñas asocie la nueva: oculto a la vista pero no con `hidden` (`sr-only`, `tabIndex=-1`, `aria-hidden`, `readOnly`).
- Botón principal «Guardar contraseña» a ancho completo («Guardando…»); debajo, separado por una línea, «Cerrar sesión» como enlace discreto.
- Errores en el campo que falla, con el foco en él: actual errónea («La contraseña actual no es correcta.»), política o nueva igual a la actual (campo nueva), confirmación distinta (campo confirmación); demasiados intentos y servicio caído, en un aviso arriba.

### 6.2 Marco compartido (`/app/**`, antes `/admin/**`; responsive: celular y computador; menú por rol)

Desde la spec 020 (P38) estas rutas viven en `/app/**`; `/admin/**` es alias que redirige conservando la query. La columna "Rol" indica quién la abre; las exclusivas del admin responden 403 al contador en el servidor.

| Ruta | Pantalla | CU | Rol | Precios |
|---|---|---|---|---|
| `/app` | Inicio / Resumen (4.2) del admin: indicadores, último informe, gráficas, evolución, actividad. Para el contador, su Inicio (4.2.1) | DSH-01..04 (reúne SES-02, INF-01, INF-02, DIS-01, HIS-01) | Ambos | Contador sin ningún precio |
| `/app/activos` | Tabla de datos con búsqueda, estado y ubicación; ficha. Admin: editar, mover, estado, baja, exportar. Contador: consulta y corrige los siete datos descriptivos (P36) | CAT-04..08 | Ambos | Admin ve todo; contador sin columna ni campo de precio |
| `/app/activos/nuevo` | Registrar activo desde el computador, la **misma pantalla para los dos roles** (spec 020, 7.7): código del sticker (escanear con la cámara o escribir y confirmar), copiar de un parecido (nombre y categoría, ambos roles), nombre, precio, categoría y ubicación obligatorios, «Más datos» con marca, modelo y serial en «No aplica» y subtipo que sigue al nombre; "Varias unidades iguales" solo para el admin. Por debajo de `md`, las acciones en la barra fija abajo, como en el conteo (spec 022) | CAT-01..03 | Ambos | Admin escribe y ve el precio; el contador lo escribe y después no lo ve |
| `/app/ubicaciones` | Árbol sede > sala > box; crear, editar, desactivar | UBI-01..03 | Solo admin | — |
| `/app/categorias` | Lista cerrada de categorías | CAT-09 | Solo admin | — |
| `/app/sesiones` | Lista; detalle con avance (y `?ubicacion=` para los pendientes de una sala). Admin: abrir y cerrar. Contador: solo lectura, sin enlace al informe (P37) | SES-01..03, HIS-02 | Ambos | Sin cifras de valor para el contador |
| `/app/sesiones/:id/discrepancias` | Esperada vs. encontrada. Admin: aplicar y descartar. Contador: solo lectura, sin casillas ni acciones (P37) | DIS-01, 02 | Ambos | — |
| `/app/sesiones/:id/informe` | Tres cifras, por categoría y ubicación, lista de no encontrados con marca "en reparación", exportar PDF/Excel | INF-01, 03 | Solo admin | Solo admin |
| `/app/valor` | Valor en tiempo real (separado del informe) | INF-02 | Solo admin | Solo admin |
| `/app/usuarios` | Usuarios e invitaciones (enlace de un solo uso, se muestra una vez) | ACC-02, 05 | Solo admin | — |
| `/app/activos/:id/historial` | Línea de tiempo completa con antes/después | HIS-01 | Ambos | Admin ve todo; contador sin eventos ni valores de precio |

El admin también puede usar `/contar/**` (con precio de referencia donde corresponda).

### 6.3 Consola de plataforma (`/plataforma/**`; solo desarrolladores, spec 017)

Marco propio (4.5), fuera de los de la empresa, con la marca «AssetControl Dev». Todas sus páginas llevan `<meta name="robots" content="noindex, nofollow">`.

| Ruta | Pantalla | CU |
|---|---|---|
| `/plataforma/entrar` | Iniciar sesión de la consola (`MarcoAcceso`) | CU-01 |
| `/plataforma/empresas` | Lista de empresas; Editar empresa (diálogo); desactivar y reactivar | CU-05, 06, 12 |
| `/plataforma/empresas/nueva` | Alta en formulario único: empresa, logo y primer admin | CU-03, 04 |
| `/plataforma/usuarios?empresa=<id>` | Usuarios de una empresa; Editar usuario y Restablecer contraseña (diálogos); desactivar y reactivar | CU-07, 13, 14 |
| `/plataforma/actividad` | Auditoría de la consola, solo lectura | CU-08 |

### 6.4 Fotos y logo (spec 016, D13)

Solo presentación: no cambia el límite de subida ni el procesamiento del servidor. Las medidas viven en un solo lugar (`MarcoImagen` y `medidasImagen.ts` del kit).

- **Logo de empresa** (Ajustes → Empresa y consola): caja fija de 160 × 64 px, `object-contain`, fondo neutro (`bg-muted`).
- **Logo en cabecera**: 32 px de alto y como máximo 120 px de ancho (4.1); hoy sin uso.
- **Foto de la ficha de activo y del conteo**: en el teléfono, ancho completo y 200 px de alto; `object-cover`; al tocarla se amplía en un `Dialogo`.

## 7. Wireframes (texto)

Convención: `[ Botón ]` = objetivo ≥ 44 px; `( )` = campo; `▓` = acción principal; `●` = chip de estado de red. Cifras y nombres ficticios. Los wireframes de admin (e)–(g) se dibujan a 1440 px; a 375 px siguen las reglas de 4.4 y se validan con capturas en la spec de sistema de diseño.

### 7.1 (a) Escáner, entrada manual y cámara denegada (375 px)

```
Cámara activa                     Poca luz (cámara con linterna)
┌─────────────────────────┐      ┌─────────────────────────┐
│ ←  Conteo nov · Sala 2 ●│      │ ←  Conteo nov · Sala 2 ●│
├─────────────────────────┤      ├─────────────────────────┤
│ ┌─────────────────────┐ │      │ ┌─────────────────────┐ │
│ │░(● Cámara activa)░░░│ │      │ │░(● Cámara activa)░░░│ │
│ │░░░░░░░░░░░░░░░░░░░░░│ │      │ │░░░░░░░░░░░░░░░░░░░░░│ │
│ │┌                   ┐│ │      │ │┌                   ┐│ │
│ │ ─── ▌▌▐▌▐▐▌▌▐▌ ───  │ │      │ │ ───            ───  │ │
│ │└                   ┘│ │      │ │└                   ┘│ │
│ │░░░Apunta al sticker░│ │      │ │░░░░(⚠ Poca luz)░░░░░│ │
│ │░░░░░░░░░░░░░░░░░░░░░│ │      │ │░Enciende la linterna│ │
│ └─────────────────────┘ │      │ └─────────────────────┘ │
│            [ Linterna ] │      │ ▓[ Encender linterna ]▓ │
├─────────────────────────┤      ├─────────────────────────┤
│ [   Escribir código   ] │      │ [   Escribir código   ] │
└─────────────────────────┘      └─────────────────────────┘

Cámara denegada
┌─────────────────────────┐
│ ←  Conteo nov · Sala 2 ●│
├─────────────────────────┤
│ ┌─────────────────────┐ │
│ │ ⚠ Sin acceso a la   │ │
│ │   cámara. Actívala  │ │
│ │   en el navegador.  │ │
│ └─────────────────────┘ │
│ [ Reintentar cámara ]   │
│ Código del sticker      │
│ (_____________________) │
├─────────────────────────┤
│ ▓[       Buscar      ]▓ │
└─────────────────────────┘
```

`░` = zona del video fuera de la región que se lee (atenuada).

- Con cámara la acción es **apuntar** (lee sola); "Escribir código" queda en la barra inferior como secundaria `outline`, siempre visible.
- Denegada: el campo pasa a principal y se enfoca solo; `inputmode` `[PENDIENTE: según P9]`.
- Lectura repetida del mismo código en < 1 s = una sola consulta (CU-CAT-01). "Linterna" solo si el navegador la expone.
- Se teclea: nada con cámara; solo el código si falla.
- **«Escribir código»** (`/contar/escribir`; spec 022, T11): al abrir, el foco está en el campo del código, con o sin la cámara denegada (`?estado=error`); en el teléfono abre el teclado en mayúsculas y sin autocorrector (`autocapitalize="characters"`, `autocorrect="off"`, sin corrector ortográfico). Lo propio de esta pantalla (`Escribir.tsx:93-95`) es el foco inicial (`autoFocus`), las mayúsculas (`autoCapitalize="characters"`) y el autocorrector apagado (`autoCorrect="off"`); el corrector ortográfico ya viene apagado en `Campo tipo="codigo"` (`spellCheck={false}`, `Campo.tsx:224`).
- **«No encontramos ese código»** (resultado de escanear o escribir un código que no existe; `/contar/activo/:codigo`): antes de ofrecer crear pide los códigos parecidos al servidor (`GET /activos/codigos-parecidos`). Con parecidos la pantalla pregunta «¿Es alguno de estos?»; sin ellos, queda como antes. Ver 7.3.
- **Cabecera sin sala** (spec 022, T18, H7): los bocetos muestran el caso con sala («Conteo nov · Sala 2»). Sin sala de trabajo y con sesión abierta, en lugar de la sala la segunda línea del encabezado lleva el enlace **«Sin sala»**, junto al estado de red, que lleva a `/contar` (Inicio del conteo, donde está «Estás contando en»). Es el primer enlace de texto de una cabecera del conteo: cobalto y subrayado, 24 px de alto (como el estado de red), no se encoge ni se corta a 375 px, con el área táctil ampliada a 44 px de alto sin mover el encabezado y el foco del kit. Su nombre accesible es «Sin sala, elegir sala» (contiene el texto visible, WCAG 2.5.3). Con sala, la ruta como texto, como antes; sin sesión abierta, sin subtítulo. Sale igual en Escanear, Escribir, Pendientes y Verificar; la cabecera mide lo mismo con o sin sala. El texto «Elige dónde estás contando» ya no va en la cabecera (sigue en el error del selector de Verificar, 7.2).
- **«Escanear» no se bloquea sin sala**: se puede escanear primero y elegir la sala después, en Verificar (7.2).

```
Sin sala (sesión abierta)
┌─────────────────────────┐
│ ←  Conteo nov           │
│    Sin sala  ● En línea │  ← «Sin sala»: enlace a /contar
├─────────────────────────┤
```

Cambios de la spec 023, T6 (2026-12-05; `web/src/components/app/Escaner.tsx`):

1. **El marco es la región que se lee.** Ya no es un recuadro fijo centrado: es la franja que el lector analiza (ancho completo del visor y el 40 % central del alto del video, con el recorte de `object-cover`; función `marcoEnCaja` de `web/src/lib/regionLectura.ts`, la misma región que usa el bucle), con cuatro esquinas y una línea guía horizontal en cobalto claro (`brand-border`) en el centro. Lo de arriba y lo de abajo del marco se atenúa (`bg-ink/70`). El marco se recalcula al llegar las medidas del video, al girar el teléfono o al cambiar el tamaño del visor.
2. **Avisos dentro del visor.** «Poca luz», «Reflejo: inclina el sticker» y las pistas van debajo del marco, en una píldora (`bg-ink/85`), anunciadas con `role="status"`: borde e icono de advertencia (`warning-border`, triángulo) para «Poca luz» y «Reflejo»; borde neutro e icono de información para las pistas. Mientras hay aviso sustituyen a «Apunta al sticker / Se lee solo, sin tocar nada». Las cuatro pistas: «Acerca el sticker», «Aleja un poco el sticker», «Inclínalo para evitar el reflejo» y «Mantén el teléfono quieto». No tapan «Escribir código» ni «Reintentar la cámara».
3. **Segunda línea bajo «Poca luz»:** «Enciende la linterna» si la cámara tiene linterna y está apagada; «Acércate a una luz» si no la tiene. Con la linterna encendida no aparece.
4. **Linterna destacada.** Con «Poca luz», linterna disponible y apagada, el botón de linterna pasa de secundario a la derecha («Linterna») a principal cobalto de ancho completo con «Encender linterna». Encendida dice «Apagar linterna» (secundario). Nunca se enciende sola: siempre es un toque de la persona. Solo aparece si la cámara expone la linterna.
5. **Toque para enfocar.** Tocar o hacer clic en el visor con la cámara activa pide enfocar en ese punto (si la cámara no lo soporta, no da error ni aviso) y muestra un anillo durante 800 ms (sin animación con `prefers-reduced-motion`). Sin equivalente de teclado (opcional; el enfoque continuo sigue activo).
6. **Insignia y «Verificados hoy».** La insignia «Cámara activa» («Abriendo la cámara…» mientras arranca) queda sobre la franja atenuada de arriba. «Verificados hoy» del boceto anterior no existe en `Escaner` ni en otra pantalla y no se añadió; se quita del boceto.

### 7.2 (b) Sticker encontrado: verificar con un toque (375 px)

```
Contador (sin precio)             Admin (con precio de referencia)
┌─────────────────────────┐      ┌─────────────────────────┐
│ ←  Conteo nov · Sala 2 ●│      │ ←  Conteo nov · Sala 2 ●│
├─────────────────────────┤      ├─────────────────────────┤
│ Autoclave 18 L          │      │ Autoclave 18 L          │
│ 000123 · [Biomédicos]   │      │ 000123 · [Biomédicos]   │
│ ┌─────────────────────┐ │      │ ┌─────────────────────┐ │
│ │ Esperada  Sala 2>Box1│ │      │ │ Esperada  Sala 2>Box1│ │
│ │ Encontrada Sala 2  ✓ │ │      │ │ Encontrada Sala 2  ✓ │ │
│ │ Estado    [Ok]       │ │      │ │ Estado    [Ok]       │ │
│ └─────────────────────┘ │      │ │ Precio ref. $4.200.000│ │
│ [ Cambiar ubicación ]   │      │ └─────────────────────┘ │
│ [ Marcar dañado ]       │      │ [ Cambiar ubicación ]   │
├─────────────────────────┤      ├─────────────────────────┤
│ ▓[     Confirmar     ]▓ │      │ ▓[     Confirmar     ]▓ │
└─────────────────────────┘      └─────────────────────────┘
```

- Acción principal: **Confirmar**, fija abajo, ancho completo. Ubicación = la de la sala de trabajo; estado = `ok` por defecto.
- **Sin sala elegida** (spec 022, T12): la tarjeta muestra el selector «¿Dónde estás contando?» con la ayuda «Elígela una vez: queda para los siguientes activos.», unida al selector con `aria-describedby`. «Confirmar» está **activo**: al tocarlo no envía y aplica «Ir al primer error» (8) sobre el selector, que queda con `aria-invalid` y el error «Elige dónde estás contando para confirmar» (unido con `aria-describedby` en lugar de la ayuda), desplazado fuera de la barra fija y con el foco. Elegir la sala quita el error sin enviar. Mientras envía, «Confirmar» muestra «Confirmando…» y no admite doble toque. «Está en otra ubicación» sigue deshabilitado sin sala. Un dado de baja no cambia. En el conteo de escritorio «Confirmar» sigue deshabilitado sin sala (deuda de la spec 022).
- Confirmar genera el UUID en el cliente; el botón pasa a "Confirmando…" y no admite doble toque; el chip `●` muestra "Enviando…".
- **Orden de Verificar** (spec 022, T17, H5): tarjeta del activo; avisos («No se guardó», «Ya verificado») si los hay; «Encontrada en» (con sala) o el selector «¿Dónde estás contando?» (sin sala); «Estado físico»; nota; **foto del activo**; «Ver historial del activo». La foto va después de lo que se decide en cada activo, para que «Estado físico» y la nota queden sobre la barra fija a 375 px (con sala, «Estado físico» sube de 473 a 327 px); la foto se alcanza desplazando. Con un activo dado de baja la foto sigue bajo la tarjeta, antes del aviso «Dado de baja» y sin editar; sin sesión abierta (solo consulta) también va bajo la tarjeta. Los bocetos de arriba no dibujan la foto.
- Éxito: banda verde "Verificado" + vuelta al escáner en ≤ 1 s. Vibración/sonido `[PENDIENTE]`.
- **Avance de la sala en «Verificado»** (spec 022, T17, H6): la fila «N de M verificados» sale del detalle de la sesión **releído** después de guardar; nunca se pinta la cifra anterior a la verificación ni se le suma uno en la web (la cifra es del servidor). Mientras llega, un hueco del mismo alto con la ruta de la sala, «Actualizando el avance…» y una barra `Esqueleto`, para que el botón de foto no salte; al llegar se pinta la fila una sola vez. Si la relectura falla, no hay fila ni hueco. El hueco puede reaparecer un instante si hay otra relectura mientras la pantalla sigue abierta (p. ej. al reconectar o al volver el foco con la vuelta detenida por la foto).
- Ubicación distinta: sheet inferior con `LocationPicker`; se guarda como observación (CU-VER-02): "Se registra como diferencia; no mueve el activo".
- **Mejora futura, sin decidir** (spec 022, H4): un botón «Estoy en <ubicación esperada>» cuando no hay sala. Es una regla nueva (dónde queda encontrado un activo sin elegir sala) y la decide el humano; hoy la sala solo se elige en el selector.
- Ya verificado: aviso "Ya verificado a las 10:42. Si confirmas de nuevo, se guarda otra verificación y cuenta la más reciente" (solo `INSERT`; cuenta la de mayor `seq`).

### 7.3 (c) Sticker NO encontrado: alta por escaneo (375 px)

**Antes del alta: «No encontramos ese código» y «¿Es alguno de estos?»** (`/contar/activo/:codigo`; spec 022, T14):

```
Con parecidos                     Sin parecidos (o la consulta falla)
┌─────────────────────────┐      ┌─────────────────────────┐
│ ←  Conteo nov · Sala 2 ●│      │ ←  Conteo nov · Sala 2 ●│
├─────────────────────────┤      ├─────────────────────────┤
│ ¿Es alguno de estos?    │      │ ⌕ No encontramos ese    │
│ El sticker 123 no está  │      │   código                │
│ registrado en esta      │      │ El sticker 123 no está  │
│ empresa. Si es uno de   │      │ registrado en esta      │
│ estos, tócalo para      │      │ empresa. Si es un activo│
│ abrirlo; si no, créalo  │      │ nuevo, regístralo.      │
│ como nuevo.             │      │                         │
│ ┌─────────────────────┐ │      │                         │
│ │ 0123 Silla        › │ │      │                         │
│ │ Sede > Sala 2       │ │      │                         │
│ ├─────────────────────┤ │      │                         │
│ │ 000123 Autoclave  › │ │      │                         │
│ │ Sede > Sala 1       │ │      │                         │
│ │ [Dado de baja]      │ │      │                         │
│ └─────────────────────┘ │      │                         │
├─────────────────────────┤      ├─────────────────────────┤
│     Escribir otro       │      │ [    Escribir otro    ] │
│ [Crear con este código] │      │▓[Crear con este código]▓│
└─────────────────────────┘      └─────────────────────────┘
```

- Si el código no existe, la pantalla pide los parecidos al servidor y, mientras llegan, sigue en «Buscando el código» (esqueleto, sin barra de acción): no ofrece crear todavía.
- **Con parecidos**: el título (h1) pasa a ser «¿Es alguno de estos?», **sin** el ícono de «No encontramos ese código», para que la lista quede a la vista sobre la barra (a 375 × 667 caben tres filas sin desplazar). Texto: «El sticker <código> no está registrado en esta empresa. Si es uno de estos, tócalo para abrirlo; si no, créalo como nuevo.», con el código tal como se escribió. Debajo, una lista (`aria-label` «Códigos parecidos») de **hasta 5** filas enlazadas, en el orden del servidor: código en Geist Mono y nombre en la primera línea (el nombre baja de línea y se corta con puntos suspensivos si no cabe; un código largo parte en varias líneas), la ruta de la ubicación atenuada debajo y la insignia «Dado de baja» del kit (`EstadoActivoBadge`) si aplica; «En reparación» no se marca. Flecha a la derecha; alto mínimo de fila del kit. Sin precio para ningún rol. Tocar una fila abre `/contar/activo/<código>` (verificación o consulta, como un escaneo).
- **Barra sin cobalto con parecidos**: «Crear activo con este código» (abreviado en el boceto) ocupa el lugar de la acción (56 px) con la variante `secundario`, y «Escribir otro» va encima como `fantasma`. Orden visual y de Tab: filas → «Escribir otro» → «Crear». Es una **excepción justificada** a «una acción principal cobalto por pantalla» (1, principio 5): aquí la acción principal son las filas, en el contenido, y un botón cobalto en la barra empujaría a crear un duplicado de un activo que ya existe.
- **Sin parecidos, o si la consulta falla** (`500`, red o `400 codigo_invalido`): vuelve la pantalla de antes, con el ícono y el título «No encontramos ese código», «Crear activo con este código» **cobalto** como principal y «Escribir otro» `secundario`. El fallo no muestra error ni reintento y no bloquea crear.
- Los parecidos son una sugerencia del servidor, no una regla: el mismo código sin ceros a la izquierda o un código que termina en lo escrito; nunca por serial ni por nombre. La regla de ceros solo vale si lo escrito son solo dígitos `0-9` y no es solo ceros (spec 022, cambio C2, req. 34): «123» sugiere «000123» y «000123» sugiere «123»; «0A1» no sugiere «A1» (con letras solo vale «termina en»), y «A1» sí sugiere «0A1» porque termina en «A1». No cambian el código escrito ni impiden crear: «123» y «000123» siguen siendo códigos distintos.
- No cambia tokens, tipografía ni componentes del kit (`CodigoNoEncontrado` admite `titulo` e `icono` opcionales). Solo esta pantalla del teléfono muestra parecidos: el conteo de escritorio (`Escritorio.tsx`, que sustituye esta ruta con ratón desde 1024 px) y el campo del código de las altas (`/contar/nuevo`, `/app/activos/nuevo`) no los muestran todavía (deuda de la spec 022).

**Alta por escaneo** (`/contar/nuevo`):

```
┌─────────────────────────┐
│ ←  Nuevo activo        ●│
├─────────────────────────┤
│ Código  000457 (fijo)   │
│ ( Copiar de un parecido ⌄)│  ← después del código; copia nombre y categoría
│ Nombre                  │
│ (Silla ergonómica…    ) │  ← autocompleta
│ Precio (COP)            │
│ ($ __________________ ) │  ← numérico
│ Categoría [Mobiliario ⌄]│
│ Ubicación [Sala 2     ⌄]│  ← última usada
│ ▸ Más datos (marca,     │
│   modelo, subtipo,      │
│   serial, fecha)        │  ← marca, modelo, serial: [No aplica]
├─────────────────────────┤
│ [Guardar y registrar otro]│
│ ▓[   Guardar activo  ]▓ │  ← fija abajo; invisible con el teclado
└─────────────────────────┘
```

- Prellenados: código (inmutable), categoría y ubicación (última usada o de la sesión).
- "Copiar de un parecido" (spec 022, D3) va después del código y antes de Nombre, en el orden visual y en el del teclado, en las dos altas. Rellena **solo** nombre y categoría, editables, para los dos roles; no toca marca, modelo, serial, fecha, precio ni ubicación, y los dos roles escriben el precio (CU-CAT-03). Disparador «Busca por nombre o código» y, tras copiar, «<nombre> · <código>»; encabezado y ayuda «Copia nombre y categoría». La búsqueda empieza en 2 caracteres («Escribe al menos 2 letras del nombre o del código»), muestra «Buscando…» sin resultados de la búsqueda anterior, «Sin activos con ese nombre o código» o «No se pudo buscar. Intenta de nuevo.». Filas de dos líneas: nombre y código (Geist Mono); debajo, categoría y ruta atenuadas; sin precio. Ya no hay aviso «Se copia de…» ni «Quitar la copia».
- «No aplica» (spec 022, D1): marca, modelo y serial llevan junto al campo un botón «No aplica» (`aria-pressed`, nombre «Marca: no aplica»), encendido si y solo si el campo está vacío: escribir lo apaga, vaciar lo enciende, tocarlo apagado vacía el campo y tocarlo encendido pone el foco en el campo. Se envía `NULL`, nunca el texto. Las sugerencias de marca y modelo no ofrecen «No aplica». En escritorio, «Más datos» va a 2 columnas para que quepan el campo y su botón.
- Subtipo (D2): empieza igual al nombre y lo sigue mientras no se edite; ayuda «Empieza igual al nombre; añade el detalle.».
- «Guardar y registrar otro» (D4) conserva **solo** categoría y ubicación, con `id` nuevo; marca, modelo y serial vuelven a «No aplica». Sin la marca «se conserva»; la nota dice «Conserva categoría y ubicación. Lo demás vuelve a empezar.».
- Código por entrada manual: confirmar el código antes de guardar. Validación junto al campo y en el servidor. Al guardar con un error, la pantalla va al primer campo con error (8, «Ir al primer error»).
- Teléfono (D7): Enter pasa al siguiente campo del recorrido (código → Nombre → Precio → Categoría si está vacía → Ubicación si está vacía; dentro de «Más datos», cada campo al siguiente) y **nunca guarda**; en el último cierra el teclado. Cada campo de texto declara `enterkeyhint` (`next` o `done`). El precio conserva `inputmode="decimal"`. En escritorio el teclado de la spec 015 no cambia (Enter guarda, Ctrl+Enter guarda y registra otro).
- Barra fija (D7): «Guardar activo» y «Guardar y registrar otro» van en la barra de acción fija abajo en las dos altas (`/contar/nuevo` y `/app/activos/nuevo` por debajo de `md`), a cualquier altura de desplazamiento; el último campo se desplaza por encima de ella. Con el teclado en pantalla la barra se vuelve **invisible** (conserva su lugar; `visualViewport`, umbral 150 px) y vuelve al cerrarlo; sin `visualViewport` nunca se oculta.
- Éxito: "Activo creado" + "Verificarlo ahora" (si hay sesión) / "Escanear otro", y el `toast` del alta (8). Meta: < 30 s (C4).
- **En el computador** (spec 020) esta alta no se usa: `/contar/nuevo` redirige a `/app/activos/nuevo`, la misma pantalla para los dos roles (7.7, "Registrar activo unificado").

### 7.4 (d) "No se pudo confirmar / Reintentar" (375 px)

```
┌─────────────────────────┐
│ ←  Conteo nov · Sala 2 ●│  ← chip "No confirmado" (ámbar)
├─────────────────────────┤
│ ┌─────────────────────┐ │
│ │ ⚠ No se pudo        │ │  ← fondo ámbar suave, borde ámbar
│ │   confirmar         │ │
│ │ Autoclave 18 L      │ │
│ │ No sabemos si quedó │ │
│ │ guardado. Reintentar│ │
│ │ no lo duplica.      │ │
│ └─────────────────────┘ │
├─────────────────────────┤
│ [ Descartar y seguir ]  │
│ ▓[     Reintentar    ]▓ │
└─────────────────────────┘
```

- **Reintentar** reenvía con el mismo UUID; el servidor nunca duplica. La verificación no cuenta en el avance hasta confirmarse.
- "Descartar y seguir" pide confirmación: no se guardó (sin cola offline, ADR-002); cerrar la pestaña la pierde.
- `409 sesion_cerrada`: se reemplaza por `alert` rojo "La sesión se cerró; esta verificación no se guardó", **sin** Reintentar (CU-SES-04).

### 7.5 (e) Informe de sesión (1440 px, solo admin)

```
┌────────────┬─────────────────────────────────────────────────────────┐
│AssetControl│ ☰  Sesiones / Conteo nov 2026 / Informe   (Buscar ⌘K) (A)│
│            ├─────────────────────────────────────────────────────────┤
│ Inicio     │ Informe de sesión         [Exportar Excel] ▓[Exportar PDF]│
│ Activos    │ [Informe congelado] Corte 11/11/2026 · Cerrada 17:40     │
│ Ubicaciones│ ┌───────────────┐ ┌───────────────┐ ┌────────────────┐ │
│ Categorías │ │ Encontrado    │ │ No encontrado │ │Total registrado│ │
│ Sesiones ◂ │ │$90.000.000,00 │ │$10.000.000,00 │ │$100.000.000,00 │ │
│ Valor      │ │180 unidades   │ │20 unidades    │ │200 unidades    │ │
│ Usuarios   │ └───────────────┘ └───────────────┘ └────────────────┘ │
│            │ [Resumen] [Por categoría] [Por ubicación] [No encontr.] │
│ Ir a contar│ Categoría      Encontrado  No encontrado  Total reg.    │
│            │ Mobiliario          $ …            $ …          $ …    │
└────────────┴─────────────────────────────────────────────────────────┘
```

- Acción principal: **Exportar** (PDF y Excel con las mismas cifras que la pantalla, en COP).
- Las tres cifras y las pestañas por categoría y por ubicación son del servidor, congeladas al cerrar (R4, R9); la pantalla no recalcula.
- Pestaña **No encontrados**: tabla de la lista congelada al cierre (código, nombre, categoría, ubicación, precio), leída de `sesion_no_encontrado` (R9a); los que estaban en reparación al cierre llevan la insignia "En reparación" para no confundirlos con un faltante. La marca y la lista vienen del servidor y no se reconstruyen con el estado actual. Solo admin: la lista trae precios y el servidor no la entrega al contador (P13). La exportación incluye la misma lista. Total = encontrado + no encontrado se verifica en pruebas, no en la UI.
- "Ver valor actual" lleva a `/admin/valor`, otra pantalla con otro rótulo (R7). Sesión abierta: estado vacío; vista previa "no definitiva" `[PENDIENTE]`.

### 7.6 (f) Inicio / Resumen de admin (1440 px)

```
┌────────────┬─────────────────────────────────────────────────────────┐
│AssetControl│ ☰  Inicio                          (Buscar activo ⌘K) (A)│
│            ├─────────────────────────────────────────────────────────┤
│ Inicio   ◂ │ Resumen                                ▓[Abrir sesión]  │
│ Activos    │ ┌─────────┐┌────────────┐┌──────────┐┌────────┐┌────────┐│
│ Ubicaciones│ │Activos  ││Valor actual││Conteo nov││Discrep.││Dañados ││
│ Categorías │ │200      ││$100.000.000││120 de 200││3       ││4       ││
│ Sesiones   │ │hoy      ││No es inform││███▒▒ 60 %││sin res.││o en rep││
│ Valor      │ └─────────┘└────────────┘└──────────┘└────────┘└────────┘│
│ Usuarios   │ ┌ Último informe cerrado · Informe congelado · corte 12/05 ┐│
│            │ │ Encontrado $90.000.000 · No enc. $10.000.000 · Total $100.000.000 │
│            │ └──────────────────────────────────────────────────────────┘│
│            │ Valor por categoría        Evolución entre conteos [Todas ⌄]│
│            │ Valor actual (no es inf.)  Valor registrado y % encontrado │
│            │ Biomédicos ██████████ 48 M  100M ┤      ●───●            │
│            │ Mobiliario ████▌      21 M       ┤ ●───●       ── valor   │
│            │ CPU        ███▌       18 M  100% ┤ ○───○───○───○ ·· %     │
│            │ Electrón.  ██▌        13 M       └─may25─nov25─may26─nov26│
│            │ (Valor por ubicación: misma forma, debajo)                │
│            │ Actividad reciente                         Ver todo →  │
│            │ Fecha        Usuario    Evento            Activo        │
│            │ 11/11 10:42  Contador 1 Verificado        Autoclave 18 L│
│            │ 11/11 10:40  Contador 1 Activo creado     Silla ergon.  │
│ Ir a contar│ 11/11 09:15  Admin      Sesión abierta    —             │
└────────────┴─────────────────────────────────────────────────────────┘
```

- Acción principal: **Abrir sesión** solo si no hay una abierta; si la hay, la principal es "Ver sesión".
- Cada tarjeta enlaza a su detalle; las cifras vienen del servidor con la hora de consulta. La tarjeta "Valor actual" no se confunde con el informe (R7): va en su propia tarjeta, y el último informe en otra con el rótulo "Informe congelado".
- **Valor por categoría** (y **por ubicación**, misma forma): barras horizontales ordenadas de mayor a menor, cifras en COP abreviadas en la barra y completas en el tooltip; el rótulo de la fuente es obligatorio ("Valor actual" o "Último informe cerrado", P23). Nunca mezcla fuentes.
- **Evolución entre conteos**: un punto por sesión cerrada de tipo conteo (eje: fecha de corte); serie de valor registrado y serie de % encontrado (lo calcula el servidor, en unidades por defecto; precisión `[PENDIENTE]` P24, recomendación un decimal), con selector de categoría. Lee el desglose congelado; cada punto lleva al informe de su sesión. Sin sesiones cerradas: "Aún no hay conteos cerrados".
- Las gráficas no son el único canal: cada una tiene un enlace "Ver como tabla" o tooltip con la cifra exacta (accesibilidad, sección 9). Fechas y montos del ejemplo son ficticios.

### 7.7 (g) Tabla de Activos de admin (1440 px)

```
┌────────────┬─────────────────────────────────────────────────────────┐
│AssetControl│ ☰  Inventario / Activos            (Buscar activo ⌘K) (A)│
│            ├─────────────────────────────────────────────────────────┤
│ Inicio     │ Activos                                  ▓[Exportar]    │
│ Activos  ◂ │ Todos | Activos | En reparación | Dados de baja          │
│ Ubicaciones│ (Buscar código, nombre o serial)  [⨯ Limpiar filtros]   │
│ Categorías │ Código↕ Nombre↕   Categoría⏷ Ubicación⏷ Estado⏷ Precio de compra↕│
│ Sesiones   │ 000123  Autoclave 18 L Biomédicos Sala2>Box1 [Activo]  4.200.000 ⋯│
│ Valor      │ 000124  Silla ergonóm. Mobiliario Sala 2     [Activo]    350.000 ⋯│
│ Usuarios   │ 000131  Compresor      Biomédicos Bodega   [En repar.] 2.900.000 ⋯│
│            │ …                                                       │
│ Ir a contar│ 1–25 de 200                       [‹ Anterior][Siguiente ›]│
└────────────┴─────────────────────────────────────────────────────────┘
```

- `↕` marca un encabezado ordenable y `⏷` el icono de filtro del encabezado (spec 021). La página es fija de 25 filas, sin selector de tamaño.
- `⋯` abre Ver, Editar (diálogo centrado sobre la lista; spec 021, C2), Mover, Historial y Dar de baja (con `alert-dialog`). Precio alineado a la derecha, `tabular-nums`, en COP.
- **Registrar activo** (decisión del humano, 2026-11-13): entrada propia en la barra lateral y acción principal de la tabla. Sigue R8: no hay alta sin código de sticker (se escanea o se escribe y se confirma, porque es inmutable). Obligatorios: nombre, precio, categoría y ubicación; solo se teclean nombre y precio. El vacío ofrece [Registrar activo] y [Ir a escanear]. Edición concurrente: `412` con aviso (sección 8).
- **Orden y filtros** (spec 021, 2026-11-29): el orden por defecto es el más reciente primero y no se anuncia con un texto. En escritorio se ordena al pulsar Código, Nombre o Precio de compra (solo admin): el primer clic es de menor a mayor y el segundo al revés. Categoría, Ubicación y Estado no se ordenan: cada una filtra desde su encabezado, con un icono de filtro del mismo tamaño que la flecha (Categoría y Estado con el `Filtro` del kit de una sola opción y su «Limpiar»; Ubicación con el `LocationPicker` y su buscador, y «Todas las ubicaciones» para quitarla). El nombre accesible empieza por el título de la columna y añade el valor elegido («Categoría, Mobiliario»). El filtro de Estado y las pestañas son la misma fuente (`estado` en la URL). La barra de escritorio queda solo con la búsqueda y «Limpiar filtros», que lleva icono. No se muestra el texto «Orden: más recientes primero». Por debajo de `md` la lista son tarjetas: la barra lleva «Orden», Categoría y Ubicación, porque no hay encabezados, y el estado va en las pestañas. «Orden» ofrece Más recientes, Código menor a mayor y mayor a menor, Nombre A–Z y Z–A y, solo admin, Precio menor a mayor y mayor a menor; no lleva el pie «Limpiar». La URL lleva `orden`, `dir`, `categoria`, `ubicacion` y `estado`; cambiar cualquiera vuelve a la página 1. Al cambiar de consulta se muestra el esqueleto y no las filas de la consulta anterior; la búsqueda espera 300 ms.
- **Encabezado fijo** (spec 021, C3, aprobado por el humano el 2026-11-29): desde `md`, los encabezados de Activos, con su orden y sus filtros, siguen a la vista y montados mientras carga, sin filas y con error (`encabezadoFijo` de `TablaDatos`, 4.3). El esqueleto, el vacío y el error van dentro del cuerpo de la tabla. Con «Nada coincide», cada filtro de columna se cambia o se quita desde su encabezado. Al elegir en un filtro del encabezado, el foco vuelve a su disparador.
- **Editar sobre la lista** (spec 021, C2, aprobado por el humano el 2026-11-29): «Editar», en el `⋯` de la fila y de la tarjeta, para el admin y el contador (este sin precio y solo con los siete descriptivos), abre el formulario sobre la lista sin cambiar de ruta: diálogo centrado desde `md` y hoja inferior por debajo de `md` (3.3). Al guardar avisa «Se actualizó <nombre>» y la fila se refresca desde el servidor. Un error al guardar se avisa **una sola vez**: dentro del formulario («No se guardó», con «Reintentar» si es de red o 5xx), conservando lo escrito; el aviso flotante «No se actualizó: …» solo sale si el formulario ya se cerró. Un `412` con el formulario abierto muestra «Alguien cambió este activo mientras editabas» con «Guardar mis cambios» y «Descartar los míos»; si el formulario ya se cerró, sale el aviso «No se guardó: alguien cambió este activo». Al cerrar, la lista conserva página, pestaña, búsqueda, filtros y orden, y el foco vuelve al `⋯` que lo abrió. Un dado de baja no ofrece «Editar». Las reglas de CU-CAT-05 (campos por rol, `If-Match`, `412`, P13) no cambian.
- **«No aplica» al mostrar** (spec 022, T7): en la ficha (sección «Identificación»), Serial, Marca y Modelo vacíos dicen «No aplica», para los dos roles; Subtipo y Fecha vacíos siguen con «—»; el serial va en fuente de código solo con un valor real. En «Editar», los tres campos vacíos muestran «No aplica» como `placeholder` (sin el botón del alta) y el subtipo no sigue al nombre. El Excel de la lista pone «No aplica» en Serial, Marca y Modelo; el informe de sesión no cambia.
- **Vacíos de la lista** (spec 021): sin búsqueda, ubicación ni categoría, la pestaña Activos dice «No hay activos en uso» y no ofrece «Limpiar filtros». En reparación y Dados de baja dicen «No hay activos en reparación» y «No hay activos dados de baja», y dejan «Limpiar filtros» activo en la barra para volver a Todos. Todos, con el catálogo vacío, conserva «Aún no hay activos». Con búsqueda, ubicación o categoría y cero filas: «Nada coincide» y «Limpiar filtros».
- **Activos del contador** (spec 020, T4; el filtro de categoría llega con la spec 021): la misma tabla sin columna de precio, sin "Exportar", sin ordenar por precio y sin acciones de mover, estado o baja; la ficha y «Editar» de la lista permiten corregir los siete datos descriptivos (P36). Pedir el orden por precio lo rechaza el servidor, y el error sale sin precio. En un dado de baja, su menú solo tiene «Ver ficha».
- **Registrar activo unificado** (spec 020, T5, textos aprobados por el humano el 2026-11-26): en el computador `/app/activos/nuevo` es la misma pantalla para los dos roles, y `/contar/nuevo` redirige ahí con su query (`?codigo=` del sticker no encontrado llega cargado); en el teléfono sigue el alta del conteo (7.3).
  - **Código**: llega cargado pero es editable, con la confirmación «Revisé que coincide con el sticker: no se puede cambiar después» (en el computador no hay código fijo).
  - **Ubicación por defecto, ambos roles**: la sala donde se está contando, si se eligió una en esa pestaña, con la ayuda «Viene de la sala donde estás contando.».
  - **Contador**: la ayuda del precio dice «Después de guardar, solo lo verán los administradores.» (el admin conserva «Solo lo ven los administradores.»); el resumen no tiene fila de precio y lleva la nota «El precio no se muestra aquí; después de guardar, solo lo ven los administradores.»; al copiar de un parecido ve siempre Nombre, Precio y Categoría y escribe el precio, como el admin (spec 022, 7.3); no ve el interruptor «Varias unidades iguales» (dejaría su precio a la vista tras guardar).
  - **Copiar de un parecido** (spec 022, T5): sale de la columna derecha y va primero en «Datos del activo», a todo el ancho y en todos los tamaños, para los dos roles (7.3).
  - **Desde el conteo** («Crear activo con este código»): el pie muestra «Volver al conteo» en lugar de «Cancelar», y «Activo creado» lo ofrece junto a «Registrar otro» y «Ver el activo».

## 8. Estados y mensajes

Tono: breve, directo, sin tecnicismos ni culpa al usuario. Tuteo.

| Pantalla | Cargando | Vacío (con acción) | Error (con reintento) | Éxito visible |
|---|---|---|---|---|
| Escáner | "Abriendo cámara…" | — | "No pudimos leer el código. Acércate o escríbelo." [Escribir código] · "Sin acceso a la cámara" [Reintentar cámara] | Ficha del activo; vibración/sonido `[PENDIENTE]` |
| Ficha / verificar | Esqueleto de tarjeta ("Buscando el código", también mientras llegan los códigos parecidos) | Con códigos parecidos: "¿Es alguno de estos?" con hasta 5 filas que abren cada activo, [Escribir otro] y [Crear activo con este código] sin cobalto (7.3) · Sin parecidos o si su consulta falla: "No encontramos ese código." [Crear activo con este código] [Escribir otro] · Sin sala: "Elige dónde estás contando para confirmar" junto al selector, al tocar [Confirmar] (7.2) | "No se pudo confirmar" [Reintentar] · "La sesión se cerró; esta verificación no se guardó" | "Verificado" (banda verde, 1 s) |
| Alta por escaneo (las dos altas; spec 022, D6) | "Guardando…" | — | `toast` "No se guardó: <mensaje>" con [Reintentar] (reenvía el intento que falló: mismo `id`, cuerpo, opciones y foto) y la X si es de red o 5xx, sin cerrarse solo; un error de un campo lleva además a ese campo · Advertencia persistente "Ya se había guardado tu primer intento: <nombre> · <código>. No se guardaron tus cambios en: <campos>." (más "El código de un activo no se puede cambiar." si cambió el código) con [Ver activo] · "No se pudo comprobar si el primer intento se guardó." [Reintentar] · "Escribe el precio" (junto al campo, sin `toast`) · "Ese código ya existe" [Abrir activo] · Foto: `toast` "La foto de <nombre> · <código> no se subió. <motivo>" con [Reintentar] (mismo `id` de foto), persistente | `toast` "Activo creado: <nombre> · <código>" (sin precio), más "El formulario está listo para el siguiente sticker." tras «Guardar y registrar otro» o «Varias unidades» · `toast` "Foto guardada: …" · "Activo creado" [Escanear otro] |
| Pendientes | Esqueleto de lista | "No quedan activos por verificar" | "No se pudo cargar" [Reintentar] | — |
| Inicio de conteo | Esqueleto | "No hay una sesión abierta. Pídele al administrador que abra una." | "No se pudo cargar" [Reintentar] | — |
| Inicio admin | Esqueleto de tarjetas, gráficas y filas | "Aún no hay activos ni sesiones." [Ir a escanear] · Evolución: "Aún no hay conteos cerrados" · Último informe: "Todavía no hay un informe cerrado" | "No se pudo cargar" [Reintentar] (por tarjeta o gráfica, sin tumbar la página) | — |
| Historial | Esqueleto de línea de tiempo | "Este activo aún no tiene movimientos" | "No se pudo cargar" [Reintentar] | — |
| Activos (admin y contador; spec 021) | Esqueleto de filas («Cargando activos»); al cambiar de consulta no se dejan las filas anteriores; desde `md`, dentro del cuerpo de la tabla con los encabezados a la vista (C3); el subtítulo cambia la cifra por una barra tenue y el lector oye «Cargando el total» | Todos, catálogo vacío: "Aún no hay activos. Escanea un sticker para crear el primero." [Registrar activo] [Ir a escanear] · Pestaña Activos: "No hay activos en uso." (sin "Limpiar filtros") · En reparación: "No hay activos en reparación." [Limpiar filtros] · Dados de baja: "No hay activos dados de baja." [Limpiar filtros] · Con búsqueda, ubicación o categoría: "Nada coincide. Prueba con otro código, nombre, serial, estado, categoría o ubicación." [Limpiar filtros] | "No se pudieron cargar los activos" [Reintentar] · `412`: "Alguien cambió este activo. Recargamos; revisa tus cambios" · `412` del contador causado solo por un dato que no edita (p. ej. el precio): "Cambió un dato que no editas aquí. Tus datos siguen aquí." (sin nombrar el campo; spec 020, T4) · Editar desde la lista (C2): el error se avisa una vez, dentro del formulario ("No se guardó" con el mensaje y [Reintentar] si es de red o 5xx); el toast "No se actualizó: …" solo si el formulario ya se cerró; `412` con el formulario cerrado: "No se guardó: alguien cambió este activo" | Ficha: "Cambios guardados" (toast) · Lista: "Se actualizó <nombre>" (toast, sin precio) · Sin cambios: "Sin cambios que guardar" |
| Ubicaciones | Esqueleto de árbol | "Crea la primera sede." [Crear ubicación] | "No se pudo guardar" [Reintentar] | "Ubicación creada" |
| Sesiones | Esqueleto de filas | "No hay sesiones. Abre la primera." [Abrir sesión] | "No se pudo cargar" [Reintentar] | "Sesión abierta" |
| Sesiones (contador, solo lectura; spec 020, T6) | Esqueleto de filas | Sin sesiones: "Cuando el administrador abra la primera sesión, aparecerá aquí." · Sin sesión abierta: "Cuando el administrador abra una, el botón «Contar» aparece aquí y en su detalle. Mientras tanto puedes consultar y registrar activos." · Sesión cerrada: "El … por …. Ya no se puede seguir contando en ella." (sin "Ver informe"; el nombre de una cerrada abre su detalle, no el informe) | "No se pudo cargar" [Reintentar] | — |
| Detalle de sesión con `?ubicacion=` (ambos roles; spec 020, T6) | Esqueleto de filas | Título "Pendientes por verificar en {ubicación}" y enlace "Ver todas las ubicaciones" | "No se pudo cargar" [Reintentar] | — |
| Cerrar sesión | "Cerrando…" | — | "No se pudo cerrar" [Reintentar] | "Sesión cerrada. Informe listo." [Ver informe] |
| Discrepancias | Esqueleto de filas | "Sin diferencias de ubicación" | "No se pudo aplicar" [Reintentar] · "El activo ya se movió. ¿Aplicar de todos modos?" | "Ubicación actualizada" |
| Discrepancias (contador, solo lectura; spec 020, T6) | Esqueleto de filas | Descripción "… El administrador decide si se mueven o se quedan donde están." · Pestañas Por resolver, Resueltas y **Todas** (esta última solo del contador; el admin conserva dos pestañas, asimetría consciente) · Vacío en Todas: "No hay diferencias en esta sesión" · Columnas "Está ahora en" y "Resolvió"; sin casillas ni acciones | "No se pudo cargar" [Reintentar] | — |
| Informe | Esqueleto de tarjetas | "El informe se genera al cerrar la sesión." [Ir a la sesión] | "No se pudo cargar el informe" [Reintentar] | "Archivo descargado" |
| Valor en tiempo real | Esqueleto | "Sin activos registrados" | "No se pudo cargar" [Reintentar] | "Valor actual al [hora]. No es el informe de una sesión." |
| Usuarios / invitaciones | Esqueleto | "Aún no has invitado a nadie." [Invitar] | "No se pudo crear la invitación" [Reintentar] | "Enlace creado. Cópialo ahora: no se vuelve a mostrar." |
| Buscador global | "Buscando…" | "Sin resultados para «…»" | "No se pudo buscar" [Reintentar] | Salta a la ficha |
| Login / invitación | "Comprobando la sesión" (pantalla de carga) · "Entrando…" | — | "Correo o contraseña incorrectos" (genérico) · "Enlace vencido o ya usado. Pide uno nuevo." | Redirección según rol |
| Sin permiso | — | — | "No tienes permiso para ver esto." [Volver] | — |
| Cambiar contraseña (spec 017, T4) | "Guardando…" | — | En el campo: "La contraseña actual no es correcta." · política o nueva igual a la actual · confirmación distinta; en un aviso arriba: demasiados intentos, servicio caído | Sigue a donde iba la persona |
| Consola: acceso y marco (spec 017, T8) | "Comprobando la sesión" · "Entrando…" | Sin módulos: "Sin módulos disponibles" · Módulo no habilitado: título "No disponible" y "Este módulo no está habilitado" [Volver al inicio de la consola] | Sin conexión (`SinConexion`) · Consola apagada: pantalla completa "No disponible" (ícono de prohibido) "La consola de plataforma no está habilitada en este servidor. Si debería estarlo, pide al operador que la active y vuelve a intentar." [Reintentar] · "No se pudieron cargar los módulos" [Reintentar] · "No se pudo abrir el módulo" [Recargar] · "Correo o contraseña incorrectos." · "Demasiados intentos, espera … e intenta de nuevo." | Entra al marco de la consola |
| Consola: Empresas (spec 017, T9, T14) | Esqueleto de la tabla · "Creando empresa…" | "Aún no hay empresas. Crea la primera." ("Cada empresa se crea con su primer admin.") [Nueva empresa] · Sin resultados: "No hay empresas con ese nombre" [Limpiar filtros] · Filtro de estado sin filas: "No hay empresas activas/desactivadas" [Ver todas] | "No se pudieron cargar las empresas" [Reintentar] · Alta: "Empresa creada; el logo no se pudo subir" [Editar empresa] [Volver a empresas] · "Esta empresa ya se había creado" | "Empresa lista" · toast "<empresa> desactivada/reactivada" · "Cambios guardados en <nombre>" · "Logo de <empresa> reemplazado/subido" |
| Consola: Usuarios (spec 017, T10, T15, T16) | "Cargando usuarios" · "Guardando…" · "Definiendo…" | Sin empresa elegida: "Elige una empresa" · Sin empresas: "Aún no hay empresas" [Ir a Empresas] · "Esta empresa aún no tiene usuarios" · "No encontramos esa empresa" | "No se pudieron cargar los usuarios" [Reintentar] · último admin, empresa desactivada, usuario que ya no aparece, `429` con la espera, `503`/sin conexión [Reintentar] (en Restablecer contraseña, sin reintento automático) | toast con el cambio · "Contraseña temporal definida" |
| Consola: Actividad (spec 017, T10) | "Cargando la actividad" | "Aún no hay actividad" · Con filtros: "No hay actividad con estos filtros" [Limpiar filtros] | "No se pudo cargar la actividad" [Reintentar] · Al cargar más: "No se pudieron cargar más registros" [Reintentar], sin perder lo cargado | "N registros · no hay más" |

**Avisos del alta con `toast`** (spec 022, D6, T6):

- El resultado de guardar (creado, «No se guardó», foto) se avisa con el `toast` de sonner (`Notificaciones` del kit), en la pantalla «Activo creado» y en segundo plano. Las altas ya no muestran el `Aviso` en línea «No se guardó».
- En el teléfono los avisos de `/app/**` van **arriba al centro**, como en `/contar/**`; en escritorio, los de `/app/**` siguen abajo a la derecha. A 375 px se ven enteros y no tapan «Guardar activo» de forma permanente.
- Un error con «Reintentar» o una foto fallida no se cierran solos; un error sin «Reintentar» dura 8 s; los de éxito, 4 s (por defecto de sonner). Cada intento abre un aviso propio y cierra el del intento anterior.
- **«Reintentar» reenvía el intento** (spec 022, T10, req. 24–28): tras un fallo de red o 5xx, «Reintentar» del aviso manda el mismo cuerpo con el mismo `id`, las opciones con que se envió («Guardar activo», «Guardar y registrar otro» o «Varias unidades iguales») y la foto de ese momento, sin leer el formulario; un doble toque hace un solo envío. Si el usuario cambia el formulario después del fallo (un campo del cuerpo, «coincide con el sticker», «Varias unidades iguales» o la foto), el aviso con «Reintentar» se cierra y el siguiente «Guardar» envía lo nuevo con el mismo `id`. Cambiar el foco o desplazarse no lo cierra.
- **Advertencia «Ya se había guardado tu primer intento»** (req. 26 y 27): si ese siguiente envío descubre que el primer intento sí se guardó y lo nuevo difiere, la pantalla sigue como un éxito con lo **guardado** y muestra un `toast` de advertencia que no se cierra solo: «Ya se había guardado tu primer intento: <nombre> · <código>. No se guardaron tus cambios en: <campos>.», con los rótulos («Nombre», «Precio», «Categoría», «Ubicación», «Marca», «Modelo», «Serial», «Subtipo», «Fecha de compra», «Código») y ningún valor; el precio se nombra sin cifra para los dos roles. Si cambió el código, añade «El código de un activo no se puede cambiar.». Su acción, «Ver activo», abre la ficha del activo guardado para corregirlo con «Editar». Puede nombrar de más (unión de diferencias de varios intentos fallidos): se prefiere a perder un cambio en silencio. Como todo aviso persistente, en el teléfono tapa la cabecera de `/app` hasta cerrarlo (deuda T6 (c)).
- Un mismo resultado no se anuncia dos veces: solo anuncia la región de sonner («Avisos», con el botón «Cerrar aviso»); `AvisoRegistrado`, «Activo creado», el estado de la foto y «Ese código ya está registrado» se ven sin anunciarse. «Subiendo la foto…» sí se anuncia. `Aviso` y `EstadoFoto` aceptan `anunciar={false}`.

**Ir al primer error** (spec 022, D5; pieza del kit `primerError.ts`, `useIrAlPrimerError`):

- Al intentar guardar con un obligatorio vacío o inválido, o con un error de un campo devuelto por el servidor, la pantalla va al **primer** campo con error en el orden visual: lo desplaza sin que lo tapen la cabecera ni la barra fija (los campos inválidos llevan `scroll-margin` de 5rem arriba y 11rem abajo), pone el foco al terminar el desplazamiento (`scrollend`, o 700 ms si el navegador no lo emite) y abre «Más datos» si estaba plegado (`Panel` con `montarCerrado`). Con `prefers-reduced-motion`, el desplazamiento es inmediato.
- Mientras se escribe el foco no salta; un `focusin` o `pointerdown` dentro del formulario cancela el foco pendiente.
- Vale para las dos altas, los formularios de la empresa y de acceso (Editar activo, Mover, Dar de baja, Reactivar, Abrir sesión, Empresa, Nueva y Cambiar contraseña), «Escribir el código» del conteo (`routes/contar/Escribir.tsx`), «Confirmar» de Verificar sin sala (`routes/contar/Verificar.tsx`, lleva al selector «¿Dónde estás contando?»; spec 022, T12) y los de la consola `/plataforma` (Nueva y Editar empresa, Editar usuario, Restablecer contraseña). Los que validan los vacíos con el navegador (`required` sin `noValidate`: Login, Categorías, Ubicaciones, Invitar, Aceptar invitación, Recuperar, Entrar de la consola) ya cumplen; los errores de campo del servidor, donde los hay, usan la pieza.
- En Dar de baja y Reactivar, el aviso «Con «Otro», escribe una nota» sale bajo la Nota.

## 9. Accesibilidad y móvil

- **Foco**: anillo visible (`--ring`, 2 px) en todo control; en las pestañas, contorno cobalto de 2 px por dentro para que el carril desplazable no lo recorte (3.4, spec 020); orden de tabulación = orden visual; tras confirmar una verificación el foco vuelve al visor o a "Escanear otro". En admin, la barra lateral y el buscador son operables con teclado.
- **Toque**: ≥ 44 × 44 px en `/contar/**` y en `/admin/**` por debajo de `md`, ≥ 8 px entre objetivos; acción principal a ancho completo. Sin gestos como única vía.
- **Una mano**: acciones principales y sheets en el tercio inferior; navegación superior solo de retroceso.
- **Poca luz**: "Linterna" si el navegador lo permite; "Poca luz" cuando la luminancia media de la región leída queda bajo 55/255 durante 1 s (spec 023, valor inicial a ajustar en la prueba con teléfonos reales; ver 7.1), y el botón de linterna se destaca sin encenderse solo; siempre queda "Escribir código".
- **Sol directo**: texto principal en `--foreground` casi negro, 16 px o más, sin gris claro para datos críticos; la acción principal es un botón sólido, no de contorno.
- **Color no es el único canal**: ícono + texto en éxito, error y aviso.
- **Lectores de pantalla**: resultados de verificación en `aria-live="polite"`; errores con `aria-describedby`; botones de ícono con `aria-label`; tablas con encabezados reales y orden anunciado (`aria-sort`).
- **Formularios**: `inputmode`, `autocomplete` y `enterkeyhint` adecuados; 16 px mínimo en campos móviles; etiquetas visibles.
- **Movimiento**: transiciones cortas (colapsar barra, abrir sheet); respetar `prefers-reduced-motion`.
- **Verificación**: Playwright para el flujo de conteo; capturas en navegador real a 375 px y 1440 px de cada pantalla, de admin y de conteo (skill `browser-qa`); teléfonos reales de P4; contraste medido con herramienta.

## 10. Qué NO se diseña ahora y decisiones pendientes

| Tema | Motivo |
|---|---|
| Conteo offline, cola persistente, Service Worker | Fuera de alcance (ADR-002) |
| Impresión o generación de etiquetas | Fuera de alcance; el `codigo` lo trae el sticker |
| Pantalla de importación del Excel | No se construye ahora (P10) |
| Fotos de activos y verificaciones | `[PENDIENTE]` (P18; recomendación: diferir) |
| App nativa, notificaciones push | Fuera de alcance (ADR-001) |
| Pantalla de alta de tenant | Se crea por script (03) |

### Decisiones `[PENDIENTE]` de diseño

1. ~~Base neutra y hex definitivos~~: decidido 2026-11-13 (zinc + cobalto, sección 2.1). Falta medir contraste en la web real.
2. ~~Botón principal~~: decidido 2026-11-13, neutro oscuro (opción A). Decidido por el humano el 2026-11-30: cobalto `#2B50E0` (2.1); el neutro oscuro queda en la variante `fuerte` (`--ink`).
3. Fuente de producto: Geist / Geist Mono elegida en el diseño aprobado (2026-11-13); falta aprobar la dependencia (autoalojada) en la spec de sistema de diseño.
4. Modo oscuro: dentro o fuera del MVP.
5. Dependencias: `lucide-react` (ya instalada en la fundación), `react-router`, `cmdk`, `sonner` y las fuentes Geist **aprobadas en la spec 001b (D1)**. Siguen pendientes `@tanstack/react-table` (tablas, con la primera pantalla con datos) y `recharts` (gráficos del Inicio, spec 010).
6. Alcance del buscador global (recomendación: activos y navegación).
7. ~~Paginación, orden y filtro de Activos~~: en el servidor (spec 021, 2026-11-29): 25 filas, anterior/siguiente, orden por Código, Nombre y Precio de compra (solo admin), filtros de búsqueda, estado, categoría y ubicación. En el resto de tablas de la sección 4.3 sigue abierto si van en cliente o en servidor.
8. "Actividad reciente": ¿pantalla de actividad global o solo historial por activo? ~~Discrepancias: ¿entrada propia en la barra lateral?~~ Sí, entrada propia para los dos roles (spec 020, 4.1).
9. ~~Acción principal de la tabla de Activos~~: "Registrar activo" (2026-11-13). Pendiente: ancho máximo del contenido (el lienzo usa ~1320 px).
10. Admin por debajo de `md` (resuelto el 2026-11-11: responsive, sección 4.4): falta el criterio por pantalla (tarjetas o scroll horizontal con columnas prioritarias) y el patrón de crear o editar.
11. Vibración y sonido al verificar, y si el usuario puede apagarlos.
12. Rutas definitivas (sección 6) y `inputmode` del campo de código (P9).
13. Nombre y logo del producto (T9); hasta entonces, texto "AssetControl". El lienzo trae un logo provisional de barras, no aprobado como marca.
14. ~~Contador: ¿ve discrepancias de su conteo? (CU-DIS-01), ¿sesiones pasadas? (CU-HIS-02), ¿qué ve en su Inicio? (P25)~~: resuelta (2026-11-25): ve sesiones y discrepancias en solo lectura y sin cifras de valor (P37); su Inicio, en P25 y P38. ~~¿Puede editar el precio al duplicar sin verlo? (CU-CAT-03, P13)~~: resuelta (spec 022, 2026-11-29): «Copiar de un parecido» ya no copia el precio; el contador lo escribe, como el admin, y después no lo ve.
15. Vista previa "no definitiva" del informe con sesión abierta; "buscado y no hallado" frente a "sin verificar" (P16); umbral de "Poca luz" (valor inicial fijado en la spec 023: media < 55/255 durante 1 s; se calibra en la prueba con teléfonos reales, A9).
16. ~~Nombre y número de la spec de sistema de diseño y app shell~~: `specs/001b-sistema-de-diseno/` (decisión del humano, 2026-11-13), implementada el 2026-11-14.
17. Inicio de admin: fuente por defecto de las gráficas por categoría y ubicación (P23), cuántos conteos muestra la evolución (P22) y base del % encontrado (P24).
18. ~~`/contar/**` en computador~~: columna de 480 px (D5). Pendiente: tamaño de íconos de admin por debajo de `md` (la spec 001b usa 16 px dentro de objetivos de 44 px).

## 11. Siguientes pasos

1. **No más prototipos hechos a mano.** El diseño se valida sobre la web real, con los componentes reales. Excepción ya hecha: el lienzo de diseño aprobado el 2026-11-13 (ver el encabezado) es la referencia visual; no se hacen más maquetas, se construye.
2. **Spec corta de "sistema de diseño y app shell"** — **hecha: `specs/001b-sistema-de-diseno/` (2026-11-14)**, **después de T8** de [specs/001-fundacion-tecnica](../specs/001-fundacion-tecnica/tasks.md). Monta el shell real (`AdminShell` y `CountShell`) con componentes de shadcn/ui, el tema de la sección 2 y **datos ficticios**, sin backend de negocio: Inicio, tabla de Activos, informe y las pantallas (a)–(d) de conteo como maquetas navegables. Declara para aprobación todas sus dependencias (las que arrastre `npx shadcn@latest add`, `lucide-react`, `@tanstack/react-table`, la fuente si se aprueba y `recharts` solo si la maqueta del Inicio incluye gráficas; si no, las gráficas llegan con la spec 010). T8 sigue limitada a su criterio (esqueleto, tema base y un componente); cualquier ajuste a T8 pasa por el planner y el humano.
3. **Revisión antes de mostrar**: cada pantalla, de admin y de conteo, se revisa con capturas en navegador real a **375 px** y a **1440 px** (skill `browser-qa`), con contraste medido y estados (cargando, vacío, error, éxito) recorridos, **antes** de presentarla al humano.
4. **Aprobación humana con las capturas**: el humano aprueba o pide cambios sobre las capturas; con eso se fijan los hex, la fuente y los `[PENDIENTE]` que afecten a las specs 004 y 006 (escáner y verificación). Las pantallas reales con datos llegan en las specs 002–010.
