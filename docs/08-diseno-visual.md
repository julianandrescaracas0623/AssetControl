# 08. Diseño visual del MVP

> Documento de diseño, no es spec ni código. Si choca con [01-alcance-mvp.md](01-alcance-mvp.md), [02-arquitectura.md](02-arquitectura.md), [03-modelo-datos.md](03-modelo-datos.md), [07-casos-de-uso-y-modulos.md](07-casos-de-uso-y-modulos.md) o un ADR, mandan ellos. Solo Tailwind CSS + shadcn/ui ([ADR-001](adr/ADR-001-stack.md)); sin otra librería de componentes. Toda dependencia npm nueva (las que arrastra un componente de shadcn/ui, una fuente, una librería de tablas o de íconos) se declara en la spec que la añada y la aprueba el humano antes (AGENTS.md: dependencias nuevas, preguntar antes). Lo no decidido va como `[PENDIENTE]`.

**Dirección (decidida por el humano, 2026-11-11)**: AssetControl es un sistema de gestión de activos y debe verse **profesional**. Estilo **SaaS moderno y sobrio**, inspirado (no copiado) en paneles como los de Stripe, Linear o Vercel: barra lateral, encabezado con buscador, tarjetas de indicadores, tablas limpias con filtros, mucho espacio en blanco y tipografía cuidada. Base neutra (grises tipo zinc/slate de shadcn), **un acento contenido** y estados semánticos discretos. La marca es la del producto, no la de la clínica, **en la app**; en los informes exportados (Excel y PDF) van el nombre, los datos y el logo de la empresa congelados al cierre (spec 013, decisión del humano 2026-11-16). Los colores viven como variables de tema (Tailwind/shadcn) para cambiarlos sin tocar pantallas.

**Diseño aprobado (decisión del humano, 2026-11-13)**: el humano aprobó la propuesta visual **"Grafito y Cobalto"** como el diseño que se usará. Vive en el lienzo de diseño [AssetControl — Diseño de la aplicación](https://claude.ai/artifact/JL51wegLrd1sJ2W7heqvMe) (sistema visual, 14 pantallas de administración y 10 de conteo a 375 px) y es la referencia para la spec de sistema de diseño y app shell (sección 11). Decide: base zinc, acento cobalto `#2B50E0`, botón principal neutro oscuro (opción A), fuente Geist / Geist Mono (dependencia pendiente de aprobar en esa spec) y la entrada **Registrar activo** en administración (4.1, 4.3, 7.7). El lienzo es una maqueta: no reemplaza la verificación en navegador real a 375 y 1440 px con componentes reales (sección 11, paso 3). Si choca con este documento, manda este documento hasta que se actualice.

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
| Fondo | `--background` | `#FFFFFF` | Área de contenido |
| Fondo lateral | `--sidebar` (y `--sidebar-*`) | `#FAFAFA` | Barra lateral de admin |
| Superficie | `--card` / `--popover` | `#FFFFFF` | Tarjetas, sheets, diálogos, menús |
| Texto | `--foreground` | `#09090B` | Texto principal y cifras |
| Texto secundario | `--muted-foreground` | `#52525B` | Ayudas, metadatos, encabezados de tabla |
| Superficie suave | `--muted` / `--accent` | `#F4F4F5` | Hover de fila, ítem activo del menú, chips neutros |
| Botón principal | `--primary` | `#18181B` | Acción principal (una por pantalla) |
| Texto sobre principal | `--primary-foreground` | `#FAFAFA` | Etiqueta del botón principal |
| Acento de marca (cobalto) | `--brand` (propio) | `#2B50E0` (6,3 : 1); suave `#EEF1FD`, borde `#C9D3FA`, fuerte `#2443C4` | Foco, enlaces, selección, barra de avance |
| Éxito | `--success` (propio) | `#15803D` | Encontrado, guardado |
| Error | `--destructive` | `#B91C1C` | Fallo, no encontrado, baja |
| Aviso | `--warning` (propio) | `#B45309` | Discrepancia, "No se pudo confirmar", dañado |
| Borde | `--border` | `#E4E4E7` | Separadores, contorno de tarjetas y tablas |
| Borde de control | `--input` | `#8A8A93` (3,4 : 1) | Contorno de campos y casillas |
| Anillo de foco | `--ring` | `#2B50E0` | Foco visible (2 px + 2 px de separación) |

- **Botón principal** (decidido 2026-11-13: **opción A**): opción A neutro oscuro `#18181B`, como en el tema por defecto de shadcn, y el acento solo en foco, enlaces, selección y avance; opción B, el botón principal en el acento. A es más sobria y resiste mejor el sol directo.
- **Estados discretos**: en badges y avisos se usa fondo muy suave (≈ 5–10 % del color) con texto e ícono del color sólido; el color sólido de fondo se reserva para la banda "Verificado" y la acción destructiva confirmada. Nunca van solos: siempre ícono + texto.
- El borde de control pasó de `#A1A1AA` (2,6 : 1, no cumplía) a `#8A8A93` (3,4 : 1). El borde decorativo `--border` no tiene que cumplir 3:1 porque no delimita controles.
- **Modo oscuro** `[PENDIENTE]`: el estilo SaaS suele incluirlo y las variables ya permiten añadir `.dark` sin tocar pantallas; no entra al MVP salvo decisión humana.
- **Meta de contraste**: WCAG AA, 4.5:1 en texto normal y 3:1 en texto grande y bordes de controles. Se mide con herramienta (inspector de contraste de Chrome DevTools o Lighthouse) cada par de la tabla y el resultado se anota en el PR. Hoy es una meta, no un hecho.

### 2.2 Forma, sombra, espaciado

| Token | Valor | Nota |
|---|---|---|
| Radio base `--radius` | `0.5rem` (8 px) | Botones y campos `rounded-md`; tarjetas, sheets y diálogos `rounded-xl` |
| Bordes y sombras | Tarjetas y tablas con borde de 1 px, sin sombra o `shadow-xs`; `shadow-lg` solo en sheet, diálogo y menú | Sin sombras de color |
| Espaciado base | 4 px (escala Tailwind); bloques `gap-4` (16 px) por debajo de `md`, `gap-6` (24 px) desde `md`; márgenes de página 24–32 px desde `md` | Mucho blanco, nunca aire vacío sin propósito |
| Ancho de contenido admin | Fluido con máximo **1320 px** (D2 de la spec 001b, 2026-11-13) | Tablas a ancho completo del área |
| Objetivo táctil | `min-h-11` (44 px) en `/contar/**` y en `/admin/**` por debajo de `md`; botón principal `h-12`–`h-14` en conteo | Admin desde `md`: `h-8`/`h-9` |
| Separación entre objetivos | ≥ 8 px | Evita toques erróneos |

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
| `CountShell` | Encabezado compacto (sesión, sala, estado de red) + contenido + barra de acción fija abajo (ver 5) |
| `StatCard` | Indicador: rótulo, cifra del servidor, contexto ("de 200", "hace 5 min"), enlace al detalle |
| `DataTable` | Tabla de datos con búsqueda, filtros, orden, paginación y acciones por fila (ver 4.3) |
| `ScannerView` | Visor de cámara (ZXing sobre `getUserMedia`), marco de lectura, estados: pidiendo permiso, activo, poca luz, denegado, sin cámara. **Siempre** incluye "Escribir código" |
| `AssetCard` | Nombre, código, categoría, ubicación esperada, estado. Precio **solo si el rol es admin** y el dato viene del servidor |
| `NetworkStatus` | Chip de envío: enviando, guardado, "No se pudo confirmar" + `Reintentar`; "Sin conexión" si el navegador lo reporta. Conserva el UUID pendiente |
| `ThreeFiguresCard` | Tres cifras (encontrado, no encontrado, total registrado) con fecha de corte y sesión; rótulo "Informe congelado" |
| `LiveValueCard` | Valor en tiempo real, rotulado "Valor actual (no es el informe)"; nunca comparte tarjeta con `ThreeFiguresCard` (R7) |
| `LocationPicker` | Combobox jerárquico sede > sala > box con "última usada" arriba |
| `PendingList` | Activos sin verificar de la sesión, por ubicación |
| `BreakdownChart` | Gráfica de barras de valor por categoría o por ubicación (sobre `chart`); rótulo obligatorio de su fuente: "Valor actual (no es el informe)" o "Último informe cerrado · corte dd/mm/aaaa". Nunca mezcla las dos fuentes. Solo admin |
| `EvolutionChart` | Evolución entre conteos (sobre `chart`): valor registrado y % encontrado por sesión cerrada, con filtro por categoría; lee el desglose congelado del servidor. Solo admin |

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

### 3.4 Ajustes de componentes del kit (spec 020, T7, 2026-11-26)

- **Pestañas** (`Pestanas`, en Activos, Discrepancias e Informe): el foco es un **contorno cobalto de 2 px por dentro** de la pestaña, no un anillo por fuera (el carril desplazable lo recortaba). Excepción a la regla general de foco de la sección 9.
- **Aviso** (`Aviso`): un botón que es enlace dentro de la acción del aviso («Ver el activo», «Volver al conteo») va **sin subrayado** y se ve como botón secundario.
- **Enlace dentro del texto** del detalle de sesión («Ver todas las ubicaciones»): se ve como enlace (cobalto oscuro y subrayado), no como texto en negrita; en el teléfono mide 44 px de alto. El título «Pendientes por verificar en …» reparte sus líneas para no dejar una palabra huérfana a 375 px.
- **Resumen del alta**: si falta el código, el «—» va en la fuente normal, como las demás filas (no en monoespaciada).

## 4. Layout del marco compartido (`/app/**`, antes `/admin/**`; responsive: celular y computador)

Desde la spec 020 (P38, decisión del humano del 2026-11-25) el marco de esta sección es **único para los dos roles** (`AppShell`) y vive en `/app/**`; `/admin/**` queda como alias que redirige a `/app/**` conservando subruta y query. Donde esta sección y la 6.2 dicen «admin» o `/admin`, se lee `/app` con el menú del rol correspondiente.

### 4.1 App shell

- **Barra lateral** (componente `sidebar`), colapsable a solo íconos (con tooltip) y recordando el estado. Arriba: "AssetControl" en texto (sin logotipo hasta T9). Grupos del **admin**: **General** (Inicio), **Inventario** (Activos, Registrar activo, Ubicaciones, Categorías), **Conteo** (Sesiones, Discrepancias, con entrada propia en el menú; spec 020), **Finanzas** (Valor actual), **Ajustes** (Usuarios). Abajo: "Ir a contar" (abre `/contar`) y la clínica activa (tenant) como texto.
- **Menú del contador** (spec 020, R4): Inicio, Contar (abre `/contar/escanear`), Activos, Registrar activo, Sesiones y Discrepancias. Cada entrada declara sus roles y el menú se filtra con el rol de la sesión.
- **Encabezado** (altura ~56 px, borde inferior): botón para colapsar la barra, **migas de pan** (`Sesiones / Conteo nov 2026 / Informe`), **buscador global** al centro o a la derecha, y **menú de usuario** (avatar con iniciales, nombre, rol, "Cerrar sesión").
- **Buscador global**: abre un `command` (también con `Ctrl/⌘ K`) que busca activos por código o nombre y salta a su ficha; alcance más allá de activos `[PENDIENTE]` (recomendación MVP: solo activos y navegación a pantallas). La búsqueda la resuelve el servidor, filtrada por tenant.
- **Área de contenido**: título de página + descripción corta a la izquierda, acciones de página a la derecha (una principal); debajo, tarjetas y tablas.
- **Por debajo de `md`**: la barra lateral se convierte en un menú tipo `sheet` que se abre desde el encabezado (componente `sheet` ya previsto en 3.1; sin dependencias nuevas). Reglas completas del modo celular en 4.4.
- El contador ve el marco con su menú en `/app/**` (spec 020, P38). Las pantallas exclusivas del admin (Usuarios, Empresa, Ubicaciones, Categorías, Valor e Informe) no aparecen en su menú; si las abre, la web lo lleva a `/app` o a "Sin permiso" y el servidor responde 403 (ocultar el menú no es seguridad).
- **En el computador**, `/contar` del contador redirige a `/app`, salvo el espacio de conteo (`/contar/escanear`, `/contar/escribir`, `/contar/activo/:codigo`), que se muestra sin redirigir; `/contar/nuevo` lleva a `/app/activos/nuevo` con su query y `/contar/pendientes` al detalle de la sesión filtrado por la sala (`?ubicacion=`), y el historial del conteo lleva a la ficha del activo. En el teléfono `/contar/**` no cambia.

### 4.2 Inicio / Resumen (`/admin`)

**Entra al MVP** (decisión del humano, 2026-11-11): módulo M11, CU-DSH-01..04 de [07](07-casos-de-uso-y-modulos.md), spec 010.

- **Tarjetas de indicadores** (`StatCard`), en una o dos filas: **Activos hoy** (conteo en tiempo real de los activos `activo` o `en_reparacion`, sin los `dado_de_baja`, P15/R7; puede indicar aparte cuántos están en reparación; no es `total_registrado`, que es la cifra congelada del informe; nombre por defecto revisable, 2026-11-11), **Valor actual** (mismo criterio de estados que Activos hoy; rótulo "No es el informe", enlace a `/admin/valor`), **Avance del conteo abierto** (% verificado, barra de avance en acento y enlace a pendientes por ubicación; sin sesión abierta: "Sin sesión abierta" + [Abrir sesión]), **Discrepancias** sin resolver (enlace a la lista), **Dañados o en reparación** (rotula su fuente: estado vigente + estado físico de la sesión indicada, P26; enlace a la tabla de Activos filtrada).
- **Último informe cerrado**: `ThreeFiguresCard` con las tres cifras, fecha de corte y rótulo "Informe congelado"; enlace al informe. Va separada de la tarjeta de valor actual (R7).
- **Gráficas** (`BreakdownChart`): valor por categoría y valor por ubicación, cada una con su fuente rotulada ("Valor actual" o "Último informe cerrado"; fuente por defecto `[PENDIENTE]` P23).
- **Evolución entre conteos** (`EvolutionChart`): valor registrado y % encontrado por sesión cerrada, con selector de categoría; solo sesiones cerradas de tipo conteo, leídas del desglose congelado. Cuántas sesiones por defecto: `[PENDIENTE]` P22.
- **Actividad reciente**: tabla compacta de los últimos eventos (fecha, usuario, evento, activo) con enlace a "Ver todo" `[PENDIENTE: pantalla de actividad global o solo historial por activo]`.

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
- **Verificación visual**: cada pantalla, de admin y de conteo, se revisa en navegador real a **375 px** y a **1440 px** (skill `browser-qa`) antes de mostrarse (sección 11).

## 5. Layout de conteo (`/contar/**`, móvil, 375 px)

Mismo lenguaje visual que admin (tipografía, color, radios, íconos, badges), con densidad de una mano:

- **Encabezado compacto** (~48 px, borde inferior): retroceso a la izquierda; al centro sesión y sala ("Conteo nov 2026 · Sala 2"); a la derecha `NetworkStatus` (chip "En línea", "Enviando…", "No confirmado"). Sin menús en la esquina superior.
- **Contenido**: tarjeta con borde, sin sombra; datos en filas rótulo/valor; badges de estado iguales a los de admin.
- **Barra de acción fija abajo**: fondo `--background`, borde superior, respeta el área segura del teléfono; contiene la acción principal a ancho completo y, si hace falta, una secundaria `outline` encima. En el alta (`/contar/nuevo` y `/app/activos/nuevo` por debajo de `md`; spec 022, T8), la barra se vuelve invisible mientras el teclado está en pantalla, sin perder su lugar (7.3).
- Sheets inferiores para elegir y confirmar; nada de diálogos centrados en móvil salvo `alert-dialog`.
- **En computador** (desde `md`): columna centrada con ancho máximo de **480 px** (D5 de la spec 001b); mismo layout de una mano, verificado también a 1440 px.

## 6. Inventario de pantallas

Rutas **propuestas** (`[PENDIENTE]` de fijar en las specs 002–010). "Precios" indica si la pantalla cambia según el rol.

### 6.1 Conteo (`/contar/**`, móvil primero; ambos roles)

| Ruta | Pantalla | CU | Precios |
|---|---|---|---|
| `/login`, `/invitacion/:token` | Iniciar sesión; aceptar invitación | ACC-01, 03 | — |
| `/contar` | Inicio del contador en el teléfono (4.2.1): sesión abierta, avance, pendientes por ubicación, actividad reciente, botón "Escanear". En el computador redirige a `/app` (P38) | SES-02, DSH-01, 02 | **Sin ningún precio para el contador** |
| `/contar/escanear` | Escáner + "Escribir código" + cámara denegada | CAT-01, VER-05 | — |
| `/contar/activo/:codigo` | Ficha / verificar con un toque; ubicación distinta; daño | VER-01..03 | **Admin ve precio de referencia; contador no** |
| `/contar/nuevo?codigo=` | Alta por escaneo: código, copiar de un parecido (nombre y categoría), nombre, precio, categoría, ubicación; «Más datos» plegado con marca, modelo y serial en «No aplica» y subtipo que sigue al nombre; «Guardar activo» fijo abajo (spec 022, 7.3) | CAT-02, 03 | **El contador escribe el precio y después no lo ve** |
| `/contar/pendientes` | Activos sin verificar de la sesión | VER-04, SES-02 | — |
| `/contar/activo/:codigo/historial` | Línea de tiempo del activo | HIS-01 | **Contador no ve eventos ni valores de precio** |
| (estado en todas) | "No se pudo confirmar / Reintentar"; "La sesión se cerró" | VER-06, SES-04 | — |

**Pantallas de acceso y de sistema** (`MarcoAcceso`: iniciar sesión, invitación, recuperar, nueva y cambiar contraseña, la entrada de Plataforma y los mensajes de sistema): título, descripción e ícono **centrados**, sin excepción (decisión del humano, 2026-11-25). Los campos y botones del formulario conservan su alineación.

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

## 7. Wireframes (texto)

Convención: `[ Botón ]` = objetivo ≥ 44 px; `( )` = campo; `▓` = acción principal; `●` = chip de estado de red. Cifras y nombres ficticios. Los wireframes de admin (e)–(g) se dibujan a 1440 px; a 375 px siguen las reglas de 4.4 y se validan con capturas en la spec de sistema de diseño.

### 7.1 (a) Escáner, entrada manual y cámara denegada (375 px)

```
Cámara activa                     Cámara denegada
┌─────────────────────────┐      ┌─────────────────────────┐
│ ←  Conteo nov · Sala 2 ●│      │ ←  Conteo nov · Sala 2 ●│
├─────────────────────────┤      ├─────────────────────────┤
│ ┌─────────────────────┐ │      │ ┌─────────────────────┐ │
│ │   ┌─────────────┐   │ │      │ │ ⚠ Sin acceso a la   │ │
│ │   │ ▌▌▐▌▐▐▌▌▐▌  │   │ │      │ │   cámara. Actívala  │ │
│ │   └─────────────┘   │ │      │ │   en el navegador.  │ │
│ │  Apunta al sticker  │ │      │ └─────────────────────┘ │
│ └─────────────────────┘ │      │ [ Reintentar cámara ]   │
│ Verificados hoy  12     │      │ Código del sticker      │
│ Poca luz   [ Linterna ] │      │ (_____________________) │
├─────────────────────────┤      ├─────────────────────────┤
│ [   Escribir código   ] │      │ ▓[       Buscar      ]▓ │
└─────────────────────────┘      └─────────────────────────┘
```

- Con cámara la acción es **apuntar** (lee sola); "Escribir código" queda en la barra inferior como secundaria `outline`, siempre visible.
- Denegada: el campo pasa a principal y se enfoca solo; `inputmode` `[PENDIENTE: según P9]`.
- Lectura repetida del mismo código en < 1 s = una sola consulta (CU-CAT-01). "Linterna" solo si el navegador la expone.
- Se teclea: nada con cámara; solo el código si falla.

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
- Confirmar genera el UUID en el cliente; el botón pasa a "Guardando…" y no admite doble toque; el chip `●` muestra "Enviando…".
- Éxito: banda verde "Verificado" + vuelta al escáner en ≤ 1 s. Vibración/sonido `[PENDIENTE]`.
- Ubicación distinta: sheet inferior con `LocationPicker`; se guarda como observación (CU-VER-02): "Se registra como diferencia; no mueve el activo".
- Ya verificado: aviso "Ya verificado a las 10:42. Si confirmas de nuevo, se guarda otra verificación y cuenta la más reciente" (solo `INSERT`; cuenta la de mayor `seq`).

### 7.3 (c) Sticker NO encontrado: alta por escaneo (375 px)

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
| Ficha / verificar | Esqueleto de tarjeta | "No encontramos ese código." [Crear activo] [Escribir otro] | "No se pudo confirmar" [Reintentar] · "La sesión se cerró; esta verificación no se guardó" | "Verificado" (banda verde, 1 s) |
| Alta por escaneo (las dos altas; spec 022, D6) | "Guardando…" | — | `toast` "No se guardó: <mensaje>" con [Reintentar] (mismo `id`) y la X si es de red o 5xx, sin cerrarse solo; un error de un campo lleva además a ese campo · "Escribe el precio" (junto al campo, sin `toast`) · "Ese código ya existe" [Abrir activo] · Foto: `toast` "La foto de <nombre> · <código> no se subió. <motivo>" con [Reintentar] (mismo `id` de foto), persistente | `toast` "Activo creado: <nombre> · <código>" (sin precio), más "El formulario está listo para el siguiente sticker." tras «Guardar y registrar otro» o «Varias unidades» · `toast` "Foto guardada: …" · "Activo creado" [Escanear otro] |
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
| Login / invitación | "Entrando…" | — | "Correo o contraseña incorrectos" (genérico) · "Enlace vencido o ya usado. Pide uno nuevo." | Redirección según rol |
| Sin permiso | — | — | "No tienes permiso para ver esto." [Volver] | — |

**Avisos del alta con `toast`** (spec 022, D6, T6):

- El resultado de guardar (creado, «No se guardó», foto) se avisa con el `toast` de sonner (`Notificaciones` del kit), en la pantalla «Activo creado» y en segundo plano. Las altas ya no muestran el `Aviso` en línea «No se guardó».
- En el teléfono los avisos de `/app/**` van **arriba al centro**, como en `/contar/**`; en escritorio, los de `/app/**` siguen abajo a la derecha. A 375 px se ven enteros y no tapan «Guardar activo» de forma permanente.
- Un error con «Reintentar» o una foto fallida no se cierran solos; un error sin «Reintentar» dura 8 s; los de éxito, 4 s (por defecto de sonner). Cada intento abre un aviso propio y cierra el del intento anterior.
- Un mismo resultado no se anuncia dos veces: solo anuncia la región de sonner («Avisos», con el botón «Cerrar aviso»); `AvisoRegistrado`, «Activo creado», el estado de la foto y «Ese código ya está registrado» se ven sin anunciarse. «Subiendo la foto…» sí se anuncia. `Aviso` y `EstadoFoto` aceptan `anunciar={false}`.

**Ir al primer error** (spec 022, D5; pieza del kit `primerError.ts`, `useIrAlPrimerError`):

- Al intentar guardar con un obligatorio vacío o inválido, o con un error de un campo devuelto por el servidor, la pantalla va al **primer** campo con error en el orden visual: lo desplaza sin que lo tapen la cabecera ni la barra fija (los campos inválidos llevan `scroll-margin` de 5rem arriba y 11rem abajo), pone el foco al terminar el desplazamiento (`scrollend`, o 700 ms si el navegador no lo emite) y abre «Más datos» si estaba plegado (`Panel` con `montarCerrado`). Con `prefers-reduced-motion`, el desplazamiento es inmediato.
- Mientras se escribe el foco no salta; un `focusin` o `pointerdown` dentro del formulario cancela el foco pendiente.
- Vale para las dos altas, los formularios de la clínica y de acceso (Editar activo, Mover, Dar de baja, Reactivar, Abrir sesión, Empresa, Nueva y Cambiar contraseña), «Escribir el código» del conteo (`routes/contar/Escribir.tsx`) y los de la consola `/plataforma` (Nueva y Editar empresa, Editar usuario, Restablecer contraseña). Los que validan los vacíos con el navegador (`required` sin `noValidate`: Login, Categorías, Ubicaciones, Invitar, Aceptar invitación, Recuperar, Entrar de la consola) ya cumplen; los errores de campo del servidor, donde los hay, usan la pieza.
- En Dar de baja y Reactivar, el aviso «Con «Otro», escribe una nota» sale bajo la Nota.

## 9. Accesibilidad y móvil

- **Foco**: anillo visible (`--ring`, 2 px) en todo control; en las pestañas, contorno cobalto de 2 px por dentro para que el carril desplazable no lo recorte (3.4, spec 020); orden de tabulación = orden visual; tras confirmar una verificación el foco vuelve al visor o a "Escanear otro". En admin, la barra lateral y el buscador son operables con teclado.
- **Toque**: ≥ 44 × 44 px en `/contar/**` y en `/admin/**` por debajo de `md`, ≥ 8 px entre objetivos; acción principal a ancho completo. Sin gestos como única vía.
- **Una mano**: acciones principales y sheets en el tercio inferior; navegación superior solo de retroceso.
- **Poca luz**: "Linterna" si el navegador lo permite; "Poca luz" tras ~3 s sin lectura `[PENDIENTE: umbral]`; siempre queda "Escribir código".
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
2. ~~Botón principal~~: decidido 2026-11-13, neutro oscuro (opción A).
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
15. Vista previa "no definitiva" del informe con sesión abierta; "buscado y no hallado" frente a "sin verificar" (P16); umbral de "Poca luz".
16. ~~Nombre y número de la spec de sistema de diseño y app shell~~: `specs/001b-sistema-de-diseno/` (decisión del humano, 2026-11-13), implementada el 2026-11-14.
17. Inicio de admin: fuente por defecto de las gráficas por categoría y ubicación (P23), cuántos conteos muestra la evolución (P22) y base del % encontrado (P24).
18. ~~`/contar/**` en computador~~: columna de 480 px (D5). Pendiente: tamaño de íconos de admin por debajo de `md` (la spec 001b usa 16 px dentro de objetivos de 44 px).

## 11. Siguientes pasos

1. **No más prototipos hechos a mano.** El diseño se valida sobre la web real, con los componentes reales. Excepción ya hecha: el lienzo de diseño aprobado el 2026-11-13 (ver el encabezado) es la referencia visual; no se hacen más maquetas, se construye.
2. **Spec corta de "sistema de diseño y app shell"** — **hecha: `specs/001b-sistema-de-diseno/` (2026-11-14)**, **después de T8** de [specs/001-fundacion-tecnica](../specs/001-fundacion-tecnica/tasks.md). Monta el shell real (`AdminShell` y `CountShell`) con componentes de shadcn/ui, el tema de la sección 2 y **datos ficticios**, sin backend de negocio: Inicio, tabla de Activos, informe y las pantallas (a)–(d) de conteo como maquetas navegables. Declara para aprobación todas sus dependencias (las que arrastre `npx shadcn@latest add`, `lucide-react`, `@tanstack/react-table`, la fuente si se aprueba y `recharts` solo si la maqueta del Inicio incluye gráficas; si no, las gráficas llegan con la spec 010). T8 sigue limitada a su criterio (esqueleto, tema base y un componente); cualquier ajuste a T8 pasa por el planner y el humano.
3. **Revisión antes de mostrar**: cada pantalla, de admin y de conteo, se revisa con capturas en navegador real a **375 px** y a **1440 px** (skill `browser-qa`), con contraste medido y estados (cargando, vacío, error, éxito) recorridos, **antes** de presentarla al humano.
4. **Aprobación humana con las capturas**: el humano aprueba o pide cambios sobre las capturas; con eso se fijan los hex, la fuente y los `[PENDIENTE]` que afecten a las specs 004 y 006 (escáner y verificación). Las pantallas reales con datos llegan en las specs 002–010.
