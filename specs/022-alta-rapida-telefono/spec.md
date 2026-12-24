# Spec 022 — Alta rápida en el teléfono

**Estado:** G1–G3 aprobadas por el humano el 2026-11-29. T1–T9 HECHAS (código y docs completos, 95274e8); Cambio C1 (T10–T15) aprobado por el humano el 2026-11-30; T10–T15 hechas. Cambio C2 (T16–T19) decidido por el humano el 2026-12-06 (ver al final); **la spec no se cierra**: sigue exigiendo C1 del humano (teléfono real y lector de pantalla).

La spec cambia comportamiento ya documentado: el significado de `subtipo` (docs/03, P8 de docs/05), lo que copia «Copiar de un parecido» (CU-CAT-03, docs/08 §7.3) y lo que conserva «Guardar y registrar otro» (spec 015, Q9 = A). Por eso las compuertas las aprobó el humano y no el coordinator. Las dos preguntas de producto y dominio (P-022-1 y P-022-2) las cerró el humano el 2026-11-29 (ver «Decisiones del humano»). Sin migraciones y sin dependencias nuevas. El único cambio de backend es el texto «No aplica» en el Excel de la lista de activos.

**Origen.** El humano registró activos desde el teléfono en producción el 2026-11-28. Cada alta le llevó varios minutos, y la meta C4 (docs/01, criterio 4; docs/08 §7.3) es menos de 30 s. Las decisiones D1–D7 las cerró el humano el 2026-11-29 y esta spec no las reabre. D4 la propuso el coordinator y el humano la aceptó con las demás.

## Problema

1. **Opcionales.** Marca, modelo y serial no aplican a muchos activos (una silla, un bote de basura). El usuario escribía «No aplica» a mano en cada uno. Además, usaba el subtipo como un nombre más detallado («Silla ergonómica giratoria negra»), que no es lo que hoy dice docs/03:105 («Ej. Video, Computador, Fuente»).
2. **«Copiar de un parecido».** Hoy copia nombre, categoría, marca, modelo, subtipo y precio (`altaActivo.ts`, `copiar`, 103-116). Marca, modelo, serial y precio cambian entre unidades, así que lo copiado hay que borrarlo. Además, la búsqueda (`CopiarDeParecido.tsx`) es imprecisa: no exige un mínimo de letras y, con `placeholderData`, deja a la vista los resultados de la búsqueda anterior. En el teléfono queda abajo, junto al serial, porque la columna derecha baja bajo el formulario. El contador, al copiar, entra en un modo «duplicar» (`copiar_de`) en el que no ve nombre ni categoría.
3. **«Guardar y registrar otro».** Conserva categoría, ubicación, marca, modelo y subtipo (`CONSERVA_REGISTRAR_OTRO`, `altaActivo.ts:42`). Marca, modelo y subtipo casi nunca se repiten, y hay que borrarlos a mano. Tampoco hay un aviso claro de éxito, de error o del estado de la foto: el `Aviso` en línea queda arriba del formulario, fuera de la vista en el teléfono.
4. **Obligatorio vacío.** Al guardar con un obligatorio vacío, el error se pinta junto al campo, pero la pantalla no se mueve: en el teléfono, el error queda fuera de la vista y nada lleva hasta él. Pasa en cualquier formulario.
5. **Comodidad.** En `/app/activos/nuevo` a 375 px, «Guardar activo» no queda abajo: el pie pegajoso (`Panel pieFijo`, `max-md:sticky max-md:bottom-0`) aparece entre el título del paso 2 y el precio. Enter guarda en vez de pasar al campo siguiente. El recorrido del conteo no se ha revisado con la vara del «usuario con poca paciencia».

## Usuarios

- **Admin y contador**, en el teléfono, dando de alta activos uno tras otro, con el sticker en la mano. Los dos escriben el precio. El contador no lo ve después (P13).
- **Admin**, en el computador: la misma alta (`/app/activos/nuevo`) con las mismas reglas. El teclado de escritorio de la spec 015 (Enter guarda, Ctrl+Enter guarda y registra otro) no cambia.
- **Cualquier usuario** de un formulario con obligatorios (D5).

## Alcance

### Incluye

- **D1. «No aplica».** Marca, modelo y serial llevan en el alta un control «No aplica», encendido por defecto, que se apaga al escribir. Se guarda `NULL`, como hoy con el campo vacío. No hay migración. La ficha y el Excel de la lista de activos muestran «No aplica» donde marca, modelo o serial son `NULL`. Un dato vacío y uno no aplicable se ven igual: el humano lo aceptó. Las sugerencias de marca y modelo dejan de ofrecer «No aplica» (P-022-1 = a, req. 6a).
- **D2. Subtipo = detalle del nombre.** En el alta, el subtipo sigue al nombre mientras el usuario no lo toque. El usuario puede completarlo («Silla» → «Silla ergonómica negra»). En la edición no hay espejo. Los activos existentes no se migran.
- **D3. «Copiar de un parecido» copia nombre y categoría**, para admin y contador. No copia marca, modelo, subtipo (sale del nombre por D2), serial ni precio. La ubicación no cambia. Los dos roles escriben el precio. El alta deja de enviar `copiar_de`. El backend (`datos_de_duplicado`, `POST /activos` con `copiar_de`) no cambia.
- **D3. Búsqueda de «Copiar».** Desde 2 caracteres, sin resultados de otra búsqueda, con «Buscando…» y filas con nombre, código, categoría y ubicación. A 375 px el buscador va justo después del código, antes de Nombre, como en el esquema de docs/08 §7.3.
- **D4. «Guardar y registrar otro» conserva solo categoría y ubicación.** Lo demás vuelve a «No aplica» o queda vacío. Se quitan `SeConserva` y `CONSERVA_REGISTRAR_OTRO`.
- **D5. Ir al primer error.** Al guardar, la pantalla va al primer campo con error en el orden visual: desplaza, pone el foco y abre «Más datos» si estaba cerrado. Es una pieza del kit. Va primero en el alta y después en los demás formularios con obligatorios (inventario en `plan.md`).
- **D6. Avisos** con el `toast` de sonner, que ya está montado (`Notificaciones` del kit en `AppShell.tsx:392` y en `Maqueta.tsx:14`, que envuelve `/contar/**`). Se avisa al crear, al fallar y con la foto, con «Reintentar» si falla. A 375 px el aviso se ve.
- **D7. Comodidad en el teléfono.** El precio abre el teclado numérico. Los campos de texto tienen `enterkeyhint` y Enter pasa al campo siguiente. «Guardar activo» va fijo abajo. Se mide un alta real en menos de 30 s. El designer revisa el recorrido del conteo (`/contar/**`). Lo que encuentre entra por `/sdd-change`, no de paso.
- Las dos pantallas de alta: `/app/activos/nuevo` (`RegistrarActivo.tsx`, los dos roles; en el teléfono la usa quien entra desde Activos) y `/contar/nuevo` (`Alta.tsx`, el alta del conteo en el teléfono). Las dos comparten `useAltaActivo` y `FormularioAlta.tsx`.

### No incluye

- Migraciones, cambios de esquema, columnas nuevas o un valor centinela «No aplica» en la base.
- Limpiar, corregir o migrar los «No aplica» que el humano ya escribió a mano en producción: se quedan como están (P-022-1 = a). No se toca ningún dato.
- Filtrar «No aplica» en el servidor (`GET /activos/sugerencias` no cambia) o filtrar otras variantes («N/A», «NA», «Ninguno»): la decisión del humano solo nombra «No aplica».
- Cambiar `datos_de_duplicado`, la ruta `POST /activos` con `copiar_de`, `DuplicarActivoBody` o sus pruebas.
- Cambiar el informe congelado de la sesión (`sesion_detalle`, Excel y PDF de las specs 009, 013 y 019). Ver el requisito 17.
- Espejo del subtipo en la edición; el control «No aplica» en la edición.
- Migrar o reescribir el `subtipo` de los activos existentes.
- Cambiar el teclado de escritorio de la spec 015 (Enter guarda; Ctrl+Enter, guardar y registrar otro; Enter del lector USB pasa a Nombre).
- Cambios en `/contar/**` fuera del alta: los hallazgos de la revisión del designer entran por `/sdd-change`.
- Cambiar «Varias unidades iguales» (solo admin): sigue conservando todo menos código y serial.
- Dependencias nuevas. Sonner ya está instalado y montado.
- `docs/adr/`.

## Requisitos (EARS)

### Ir al primer error (D5)

1. Cuando el usuario guarda el alta y un campo es obligatorio y está vacío o no es válido, la web debe llevarlo al **primer** campo con error en el orden visual del formulario:
   - lo desplaza hasta dejarlo a la vista, sin que lo tapen la cabecera ni la barra de acciones fija;
   - pone el foco en su control (campo de texto, selector de categoría, selector de ubicación o la casilla «coincide con el sticker»);
   - si el campo está dentro de «Más datos» plegado, lo abre antes;
   - el mensaje de error sigue junto al campo, unido a su control con `aria-describedby`;
   - con `prefers-reduced-motion`, el desplazamiento es inmediato.
2. Cuando el servidor rechaza el alta por un campo (`codigo_existente`, `codigo_invalido`, `precio_invalido`, `ubicacion_invalida`), la web debe ir a ese campo como en el requisito 1.
3. Cuando el usuario guarda cualquier otro formulario de la web con obligatorios (el inventario de `plan.md`) con uno vacío o no válido, la web debe hacer lo mismo que en el requisito 1, con la misma pieza del kit. Mientras el usuario escribe, el foco no salta: solo se mueve al intentar guardar.

### Campos del alta (D1, D2, D4)

4. Cuando se abre el alta, marca, modelo y serial deben mostrar «No aplica» encendido. El control está encendido **si y solo si** el campo está vacío:
   - al escribir en el campo, se apaga;
   - al vaciar el campo, se vuelve a encender;
   - tocar «No aplica» apagado vacía el campo y lo enciende;
   - tocar «No aplica» encendido pone el foco en el campo para escribir;
   - con «No aplica» encendido, el alta envía `null` en ese campo (no el texto «No aplica»);
   - el control tiene nombre accesible y estado (`aria-pressed`), y el lector sabe a qué campo pertenece («Marca: no aplica»).
5. Mientras el usuario no haya escrito en el subtipo, el alta debe mantener el subtipo igual al nombre al escribir el nombre, al copiar de un parecido y al limpiar el formulario. Cuando el usuario escribe en el subtipo, deja de seguir al nombre hasta que el formulario empieza otro activo («Guardar y registrar otro», «Registrar otro»). Si el usuario vacía el subtipo que ya tocó, se envía `null`. El subtipo se envía recortado y con el mismo tope de 120 caracteres que el nombre.
6. Cuando el usuario elige «Guardar y registrar otro» y el alta se crea, la web debe conservar **solo** la categoría y la ubicación. Código, nombre, precio, subtipo (que vuelve a seguir al nombre), fecha, foto y la copia quedan vacíos. Marca, modelo y serial vuelven a «No aplica». Hay un `id` nuevo (R4 de la spec 004). La marca «se conserva» (`SeConserva`) y `CONSERVA_REGISTRAR_OTRO` desaparecen. El texto que explica qué se conserva dice «categoría y ubicación».
   - «Varias unidades iguales» (solo admin) no cambia: conserva todo menos código y serial, y el serial vuelve a «No aplica».
   - «Registrar otro», desde la pantalla «Activo creado», no cambia: conserva la ubicación. Marca, modelo y serial vuelven a «No aplica» y el subtipo vuelve a seguir al nombre.

6a. Cuando la web recibe las sugerencias de marca o de modelo (`GET /activos/sugerencias` con `campo=marca` o `campo=modelo`), debe descartar antes de mostrarlas las que, normalizadas, sean «no aplica», en todos los formularios que usan esas sugerencias (el alta y la edición, CU-CAT-04 y CU-CAT-05):
   - la normalización ignora mayúsculas y minúsculas, tildes y diacríticos, espacios en los extremos y espacios repetidos entre palabras: «No aplica», «no aplica», «NO APLICA», «No Aplicá» y « no  aplica » se descartan;
   - solo se descarta el valor completo: «No aplica a garantía» o «Aplica» se siguen sugiriendo;
   - el serial no tiene sugerencias (`CampoSugerido` = nombre, marca, modelo, subtipo), así que no hay nada que filtrar en él; el nombre y el subtipo no se filtran;
   - es un filtro de presentación en la web: el servidor, la base y los activos que ya tienen el texto «No aplica» no cambian; su ficha y el Excel siguen mostrando el texto guardado.

### «Copiar de un parecido» (D3)

7. Cuando el admin o el contador eligen un activo en «Copiar de un parecido», la web debe rellenar **solo** el nombre y la categoría con los del activo elegido, en campos que se pueden editar:
   - no toca marca, modelo, serial, fecha, precio ni ubicación;
   - el subtipo sigue al nombre copiado si el usuario no lo ha tocado (req. 5);
   - el precio queda como estaba, y el admin y el contador lo escriben (CU-CAT-02);
   - el disparador muestra qué se copió («<nombre> · <código>»).
8. Cuando se guarda un alta en la que se copió de un parecido, la web debe enviar el mismo cuerpo que un alta sin copia (`CrearActivoBody`: `id`, `codigo`, `nombre`, `precio_compra`, `categoria_id`, `ubicacion_id` y los opcionales), sin `copiar_de`, para los dos roles. El servidor valida igual que cualquier alta. El evento `creado` registra quién dio de alta el activo, como siempre.
9. Mientras el texto de búsqueda de «Copiar de un parecido» tenga menos de 2 caracteres (sin contar espacios en los extremos), la web no debe pedir nada al servidor y debe mostrar «Escribe al menos 2 letras del nombre o del código».
10. Cuando la búsqueda tiene 2 caracteres o más, la web debe pedir `GET /activos?q=` (primera página, sin otros filtros) después de la pausa de escritura:
    - mientras llega la respuesta, muestra «Buscando…» (`role="status"`) y no los resultados de otra búsqueda (sin `placeholderData`: `conservarAnterior: false`);
    - cada fila muestra nombre, código, categoría y ubicación (la ruta «Sala › Box»);
    - sin resultados, muestra «Sin activos con ese nombre o código»; con error, «No se pudo buscar. Intenta de nuevo.»;
    - ninguna fila ni ningún texto lleva precio.
11. Por debajo de `lg` (cuando la columna derecha baja bajo el formulario), «Copiar de un parecido» debe ir justo después del código del sticker y antes de Nombre, en el orden visual y en el del teclado, en `/app/activos/nuevo` y en `/contar/nuevo`. Desde `lg`, el designer decide si sigue arriba en la columna derecha (a la vista sin desplazar) o pasa debajo del código. Su texto de ayuda dice qué copia: «Copia nombre y categoría».

### Avisos (D6)

12. Cuando el alta se crea («Guardar activo», «Guardar y registrar otro» o «Varias unidades iguales»), la web debe mostrar un `toast` de éxito «Activo creado: <nombre> · <código>», sin precio. Con «Guardar y registrar otro», el aviso deja claro que el formulario ya está listo para el siguiente sticker.
13. Cuando el alta falla, la web debe mostrar un `toast` de error «No se guardó: <mensaje>». Si el fallo es de red o 5xx, el aviso ofrece «Reintentar», que reenvía con el mismo `id` (no duplica). Los errores de un campo que devuelve el servidor, además, llevan a ese campo (req. 2). Un error que detecta la web antes de enviar (req. 1) no lanza aviso: basta con llevar al campo.
14. Cuando se sube la foto de un alta, la web debe avisar con un `toast` si la foto se guardó («Foto guardada: <nombre> · <código>») y si falló («La foto de <nombre> · <código> no se subió. <motivo>»), con «Reintentar» que reenvía con el mismo `id` de foto (no duplica). Esto vale en la pantalla «Activo creado» y en segundo plano (`fotoEnSegundoPlano`). El aviso de fallo no se cierra solo.
15. A 375 px, los avisos deben verse enteros: no quedan tapados por la barra de acciones fija ni por el teclado, y no tapan «Guardar activo» de forma permanente. Un mismo resultado no se anuncia dos veces al lector: si el designer conserva el `Aviso` en línea (`AvisoRegistrado` o el `Aviso` «No se guardó»), no lleva una segunda región `aria-live` con el mismo texto.

### «No aplica» al mostrar (D1)

16. Cuando un activo tiene `marca`, `modelo` o `serial` en `NULL` (o solo con espacios), la web y el Excel deben mostrar «No aplica» en ese dato:
    - en la ficha (`FichaActivo.tsx`, sección «Identificación»), para el admin y para el contador; el subtipo y la fecha vacíos siguen con «—»;
    - en el Excel de la lista de activos (`GET /activos/exportar`, solo admin), en las columnas Serial, Marca y Modelo; Subtipo y Fecha de compra vacías siguen como celda vacía;
    - la lista de Activos (`Activos.tsx`) no tiene columnas de marca, modelo ni serial: no cambia;
    - el historial del activo (eventos) no cambia: un cambio de `NULL` a un valor se sigue mostrando como hoy.
17. El informe congelado de la sesión no debe cambiar: el Excel del informe (hojas «Todos los activos», «Por ubicación» y «Por categoría») sigue mostrando Marca y Serial de `sesion_detalle` como celda vacía cuando son `NULL`. El PDF no muestra marca ni serial. Motivo en «Reglas de dominio».

### Edición (D1, D2)

18. Cuando el admin o el contador editan un activo (ficha o lista, CU-CAT-05), cambiar el nombre no debe cambiar el subtipo. Marca, modelo y serial siguen siendo campos de texto sin el control «No aplica». Vacíos, muestran «No aplica» como texto de ejemplo (`placeholder`) y se guardan como `NULL`, como hoy. Los campos por rol, `If-Match` y el 412 no cambian.

### Comodidad en el teléfono (D7)

19. Cuando el usuario toca el campo de precio en el teléfono, la web debe abrir el teclado numérico. Hoy `Campo tipo="dinero"` ya pone `inputMode="decimal"`, que se conserva porque permite la coma de los centavos. El humano lo comprueba en un teléfono real junto con la medición del req. 22.
20. En la versión de teléfono de cada alta (la que ya decide cada pantalla: `useIsMobile` en `/app/activos/nuevo`, `!useEsEscritorio` en `/contar/nuevo`), Enter en un campo de texto debe pasar al siguiente campo del recorrido y **no guardar**:
    - el recorrido es código → Nombre → Precio → Categoría (si está vacía) → Ubicación (si está vacía);
    - dentro de «Más datos», cada campo pasa al siguiente;
    - en el último campo, Enter cierra el teclado;
    - cada campo de texto declara `enterkeyhint`: `next`, o `done` en el último;
    - Enter del lector USB en el código sigue pasando a Nombre.
21. En el teléfono, «Guardar activo» debe quedar fijo abajo de la pantalla mientras se llena el formulario, en las dos altas:
    - a cualquier altura de desplazamiento, sin quedar en medio del formulario;
    - el último campo se puede desplazar por encima de la barra;
    - con el teclado abierto, la barra no tapa el campo con foco: queda encima del teclado o se oculta mientras está abierto (lo decide el designer);
    - «Guardar y registrar otro» queda a mano, sin que la barra ocupe más de un tercio del alto de la pantalla a 375 × 667 px.
22. La spec debe medir el criterio C4: un alta en el teléfono, desde que el código del sticker queda en el campo hasta el aviso «Activo creado», tecleando solo nombre y precio y con la categoría y la ubicación conservadas, debe tomar menos de 30 s. El humano mide 5 altas seguidas con «Guardar y registrar otro» en un teléfono real en producción o en pruebas. La mediana queda anotada en `tasks.md`.
23. El designer revisa el recorrido de `/contar/**` a 375 px (Inicio, Escanear, Escribir, Verificar, Pendientes, Historial) con la vara del usuario con poca paciencia. Cada hallazgo queda en `tasks.md` como propuesta de `/sdd-change`, con pantalla, problema, propuesta y captura. Ninguno se implementa en esta spec.

## Criterios de aceptación

### D5

- Alta, a 375 px y a 1440 px, en las dos pantallas: guardar con Nombre vacío lleva el foco al campo Nombre y llama a `scrollIntoView` sobre él. Con el código sin confirmar y el Nombre vacío, el foco va a la casilla «coincide con el sticker», que está antes en el orden visual. Con todo bien salvo una fecha futura dentro de «Más datos» plegado, el panel se abre (`aria-expanded="true"`) y el foco queda en la fecha. Con la ubicación vacía, el foco va al disparador de Ubicación.
- Un `409 codigo_existente` del servidor deja el foco en el código. Un `400 precio_invalido` lo deja en el precio.
- Escribir en un campo con error no mueve el foco a otro campo.
- La pieza del kit tiene su prueba propia: orden del DOM, panel plegado, sin campos con error no hace nada, desplazamiento inmediato con `prefers-reduced-motion`.
- Cada formulario del inventario de `plan.md` tiene una prueba: guardar con su primer obligatorio vacío deja el foco en ese campo. Si un formulario del inventario ya delega la validación en el navegador (`required` sin `noValidate`) y el navegador ya lleva al campo, se anota como «ya cumple», con la prueba que lo muestra, en lugar de cambiarlo.

### D1, D2, D4

- Al abrir el alta, marca, modelo y serial muestran «No aplica» encendido (`aria-pressed="true"`). Escribir «Samsung» en Marca lo apaga. Vaciar el campo lo vuelve a encender. El cuerpo del `POST /activos` con los tres encendidos lleva `marca: null`, `modelo: null` y `serial: null`, nunca el texto «No aplica».
- Escribir «Silla» en Nombre deja el subtipo en «Silla». Escribir « ergonómica» al final del subtipo y después cambiar el nombre a «Sillón» deja el subtipo en «Silla ergonómica». El cuerpo lleva `subtipo: "Silla ergonómica"`. Sin tocar el subtipo, el cuerpo lleva `subtipo` igual al nombre.
- Tras «Guardar y registrar otro» que crea el activo: categoría y ubicación siguen; código, nombre, precio, subtipo, fecha y foto están vacíos; marca, modelo y serial muestran «No aplica» encendido; el siguiente `POST` lleva otro `id`. No aparece el texto «se conserva». La nota dice que se conservan categoría y ubicación.
- «Varias unidades iguales» (admin) conserva nombre, precio, categoría, ubicación, marca, modelo, subtipo y fecha, y vacía código y serial (serial en «No aplica»).
- Contador: en ningún paso aparece el precio después de guardar (P13). Las pruebas de `resumenAlta.test.tsx` siguen verdes.
- Req. 6a: con el servidor (mock) devolviendo para marca `["No aplica", "NO APLICA", " no  aplicá ", "Samsung", "No aplica a garantía"]`, la lista de sugerencias de Marca muestra solo «Samsung» y «No aplica a garantía»; lo mismo en Modelo; vale en el alta y en `EditarActivo`. Con `campo=nombre` o `campo=subtipo`, un valor «No aplica» sí se muestra. Ninguna petición nueva al servidor y ningún cambio en `backend/`.

### D3

- Admin y contador: elegir un parecido rellena Nombre y Categoría, que se pueden editar. Marca, modelo, serial, fecha, precio y ubicación quedan como estaban. El campo Precio sigue a la vista, vacío, también para el contador.
- El `POST /activos` tras copiar, para los dos roles, no tiene la clave `copiar_de`. Tiene `nombre`, `categoria_id` y `precio_compra`.
- Con 1 carácter no sale ninguna petición `GET /activos` y se ve «Escribe al menos 2 letras del nombre o del código». Con 2 o más, sale una petición tras la pausa. Mientras llega, «Buscando…» y ninguna fila de la búsqueda anterior. Cada fila muestra nombre, código, categoría y ubicación. Para el contador, el DOM del buscador no contiene precio.
- A 375 px, en `/app/activos/nuevo` y en `/contar/nuevo`, el buscador está después del código y antes de Nombre: en el DOM y con Tab.
- Backend: `backend/tests/test_activos_api.py` (duplicado con `copiar_de`) sigue verde sin tocarlo.

### D6

- Crear con éxito muestra el `toast` «Activo creado: <nombre> · <código>». Para el contador, sin precio.
- Un fallo de red al crear muestra «No se guardó: …» con «Reintentar». Reintentar reenvía el mismo `id`.
- Foto en segundo plano que falla: `toast` persistente con «Reintentar», mismo `id` de foto (la prueba que ya existe sigue verde). Foto que se guarda: `toast` «Foto guardada: …».
- Capturas a 375 px con el aviso de éxito, el de error y el de la foto, en `/app/activos/nuevo` y en `/contar/nuevo`, en navegador real, con la barra de acciones a la vista.

### D1 al mostrar

- Ficha de un activo con marca, modelo y serial `NULL`: las tres filas dicen «No aplica», para el admin y el contador. Subtipo `NULL`: «—».
- Excel de la lista de activos: un activo con los tres `NULL` trae «No aplica» en Serial, Marca y Modelo. Con valores, trae los valores. Subtipo y fecha vacíos siguen como celda vacía. El contador sigue en `403`. Sin fórmulas y sin fila de total. El tope de 5.000 y el texto del `413` no cambian.
- El Excel del informe de una sesión cerrada se descarga igual que antes de la spec: las pruebas de `test_xlsx_diseno*` y de exportación del informe siguen verdes sin tocarlas. Los fallos preexistentes de huella de plantilla local (MEMORY) siguen como estaban.

### D7

- En las dos altas, versión de teléfono: Enter en Nombre pasa a Precio y no hace `POST`. Enter en Precio pasa a Categoría si está vacía. Cada campo de texto tiene `enterkeyhint`. En escritorio, las pruebas de teclado de la spec 015 siguen verdes (Enter guarda, Ctrl+Enter guarda y registra otro).
- El campo Precio tiene `inputmode="decimal"`.
- A 375 × 667 px, en `/app/activos/nuevo` y en `/contar/nuevo`, «Guardar activo» se ve abajo en la parte de arriba, en la de en medio y al final del formulario. Hay capturas de las tres.
- Medición del humano (req. 22): mediana de 5 altas menor que 30 s, anotada en `tasks.md`. La spec no se cierra sin esa medición o sin la decisión expresa del humano de cerrarla sin ella.
- Revisión del conteo (req. 23): la lista de hallazgos está en `tasks.md`, cada uno con captura a 375 px.

### Comunes

- `npm test`, `npm run lint` y `npm run typecheck` limpios en `web`. En la tarea del Excel: `pytest` de los archivos tocados y `ruff` limpios.
- Capturas en navegador real a 375 y 1440 px (skill `browser-qa`), con la consola limpia, en `specs/022-alta-rapida-telefono/capturas/`. Capturas con datos de prueba, nunca con datos de la clínica. axe solo si ya está instalado; no se añade la dependencia.

## Reglas de dominio

- **Precio (P13).** El contador escribe el precio en el alta y después no lo ve: ni en el resumen, ni en «Activo creado», ni en los avisos. «Copiar» ya no lo trae para nadie, así que no hay precio en el buscador ni en lo copiado. Dinero en COP, `Decimal` en el servidor, nunca `float`. `precio_compra` sigue siendo obligatorio y ≥ 0.
- **«No aplica» es `NULL`.** No se guarda el texto. El servidor ya convierte un texto vacío o de espacios en `NULL` (`_texto_opcional`). Un dato no capturado y uno que no aplica se ven igual; el humano lo aceptó.
- **El `serial` no es único** y no se usa para deduplicar. «No aplica» no es un serial: no se busca ni se agrupa por él.
- **Subtipo.** Pasa a ser el detalle del nombre: texto libre con autocompletado, que en el alta empieza igual al nombre. La categoría sigue siendo la lista cerrada (P8). Los activos existentes conservan el subtipo que tenían: las sugerencias de subtipo mezclarán por un tiempo los valores viejos («Video», «Computador») con los nuevos.
- **Copiar no es duplicar.** Con D3, «Copiar de un parecido» solo prellena dos campos del formulario. El alta es un alta normal (`CrearActivoBody`), validada entera por el servidor. El evento `creado` de las altas nuevas ya no lleva `copiado_de`, y el historial dice «Registrado con el sticker» en vez de «Duplicado de un activo parecido». Es una consecuencia aceptada por el humano (P-022-2 = a, 2026-11-29). Las altas viejas que ya llevan `copiado_de` siguen mostrando «Duplicado de un activo parecido»: `web/src/lib/eventos.ts` no cambia. El duplicado del servidor (`copiar_de`, `datos_de_duplicado`) sigue existiendo y probado, pero ninguna pantalla lo usa (ver «Riesgos»).
- **Informe congelado (ADR-003).** `sesion_detalle` congeló marca y serial al cierre. En las sesiones cerradas antes de esta spec, un `NULL` quiere decir «no se capturó», no «no aplica». Mostrar «No aplica» ahí cambiaría el sentido de un documento ya entregado. Además, volver a descargar el informe de una sesión cerrada daría otro archivo. Por eso el informe queda fuera (req. 17). Es decisión del humano (2026-11-29), no una precisión revertible dentro de esta spec: cambiarla exige `/sdd-change`, y solo para la presentación, sin tocar `sesion_detalle`.
- **Idempotencia.** Cada alta lleva el UUID del cliente. «Reintentar» reenvía el mismo `id`; «Guardar y registrar otro» genera uno nuevo. La foto reintenta con su mismo `id`.
- **Roles en el servidor.** Nada de esta spec cambia un permiso. El Excel sigue siendo solo admin (`403` al contador).

## Riesgos

- **El espejo del subtipo duplica el nombre.** Cada alta nueva tendrá un subtipo al menos igual al nombre. Es lo que pidió el humano (D2). La búsqueda no usa el subtipo, así que no ensucia resultados.
- **«No aplica» escrito a mano sigue en la base.** Con P-022-1 = (a), los activos de producción con el texto «No aplica» se quedan así. La web no lo sugiere (req. 6a), pero `GET /activos/sugerencias` lo sigue devolviendo y ocupa uno de los puestos de su tope: puede salir una sugerencia menos de las que caben. La búsqueda por texto sigue encontrando esos activos si se busca «no aplica». Se acepta.
- **`copiar_de` sin quien lo llame.** El coordinator pidió confirmar que «Duplicar» del conteo (`web/src/routes/contar/Verificar*`) usa `datos_de_duplicado`. **No es así:** en `web/src` el único que envía `copiar_de` es el alta del contador (`altaActivo.ts:134`). `Verificar.tsx` solo enlaza a `/contar/nuevo?codigo=`. No hay un botón «Duplicar» en la ficha, aunque CU-CAT-03 lo describa. Con D3, `POST /activos` con `copiar_de` queda sin quien lo llame en la web. Se conserva tal cual (D3), con sus pruebas, y queda como deuda: decidir en otra spec si se usa (un «Duplicar» en la ficha) o se retira. El mock `web/src/test/catalogo.ts` lo sigue atendiendo.
- **Pie fijo con el teclado abierto.** En iOS, un elemento `sticky` o `fixed` abajo se descoloca con el teclado abierto. Es la causa probable del «Guardar entre el título del paso 2 y el precio». La prueba en jsdom no lo ve: hacen falta navegador real a 375 px y un teléfono real (pendiente del humano).
- **Enter que deja de guardar en el teléfono.** Quien ya se acostumbró a guardar con Enter en el teléfono tendrá que tocar «Guardar». Es lo que pide D7. En escritorio no cambia.
- **El foco que salta.** Si la pieza de D5 se dispara al cambiar los errores y no solo al guardar, el foco saltaría mientras se escribe. El criterio de aceptación lo vigila.
- **Avisos dobles.** `toast` más `Aviso` en línea pueden anunciar lo mismo dos veces (req. 15).
- **`toast` tapado.** En `/app` los avisos salen abajo a la derecha (`AppShell`), justo donde está la barra fija en el teléfono. En `/contar` salen arriba, al centro (`Maqueta`). El designer ajusta la posición o el margen en el teléfono sin cambiar el escritorio.
- **«Más datos» no se abre desde fuera.** `Panel plegable` guarda su estado `abierto` dentro del componente. D5 necesita abrirlo desde la pieza del kit (ver `plan.md`). Sin eso, el foco iría a un campo oculto.
- **Pruebas viejas que esperan lo de antes.** `AltaActivo.test.tsx` comprueba `copiar_de` en el cuerpo (líneas 124 y 633) y lo que conserva «registrar otro». Esas pruebas cambian a propósito en T4 y T5. No se borran sin sustituirlas por la regla nueva.

## Preguntas abiertas

Ninguna. Las dos de producto y dominio las cerró el humano el 2026-11-29.

### Decisiones del humano (2026-11-29)

- **P-022-1 = (a). «No aplica» escrito a mano en producción.** Los activos reales con el texto «No aplica» en marca, modelo o serial se dejan como están: no se corrigen, no se migran y no se toca ningún dato. La web deja de sugerir «No aplica» en el autocompletado de marca y modelo (el serial no tiene sugerencias). Queda como req. 6a, en T4. Opciones descartadas: (b) que el admin los corrija a mano desde la ficha; (c) un comando que los pase a `NULL`.
- **P-022-2 = (a). Rastro de «copiado de» en el historial.** Se acepta perder «Duplicado de un activo parecido» en el historial de las altas nuevas: con D3 el alta no envía `copiar_de` y el evento `creado` no lleva `copiado_de`. Las altas viejas que lo llevan siguen mostrándolo (`web/src/lib/eventos.ts` no cambia). Opción descartada: (b) añadir `copiado_de` informativo a `CrearActivoBody`.
- **Informe congelado sin «No aplica».** El Excel y el PDF del informe de sesión no cambian (req. 17, «Reglas de dominio»). Es decisión, no precisión revertible: cambiarla exige `/sdd-change`.
- **«Copiar» no rellena la ubicación.** Antes, si la ubicación estaba vacía, «Copiar» ponía la del activo copiado. Con D3, copiar ya no la toca: si está vacía, sigue vacía (o con la sala de trabajo del conteo, que ya la llena) y es obligatoria como siempre (req. 7). Es decisión, no precisión revertible.
- **G1–G3 aprobadas** por el humano el 2026-11-29.

Precisiones, no preguntas:

- **Cita de CU-CAT-01.** La regla «el contador escribe el precio» está en CU-CAT-02 (alta), no en CU-CAT-01 (escanear). T9 actualiza CU-CAT-02, 03, 04 y 05. CU-CAT-01 no cambia.
- **Teclado numérico.** El precio ya tiene `inputMode="decimal"` (`Campo.tsx:130`), que abre el teclado numérico con separador. D7 se cumple conservándolo y con la comprobación del humano en un teléfono real.

## Cambio C1 — «Reintentar» con el intento que falló y hallazgos H1–H3 del conteo (2026-11-30)

**Estado:** escrito por el planner el 2026-11-30. G1–G3 del cambio aprobadas por el humano el 2026-11-30; T10–T13 HECHAS; sigue T14. Tareas T10–T15 en `tasks.md`; diseño en `plan.md`, sección «Cambio C1».

**Origen.** Decisión del humano del 2026-11-30 sobre dos pendientes de esta spec:

1. La pregunta abierta de T6 (a) y la deuda T6 (b) (`tasks.md`, «Deuda de T6»): «Reintentar» del alta reenvía el cuerpo del intento que falló, no el formulario tal como esté ahora, con el mismo `id`.
2. Los hallazgos H1, H2 y H3 de la revisión del conteo (T8, req. 23). H4 a H8 quedan fuera.

**Lo que hace hoy el servidor con un `id` repetido** (comprobado en `backend/app/activos/service.py`, `_existente` y `guardar`, y en `routes.py:114`):

- Mismo `id` y mismo código: devuelve el activo **ya guardado** con `200` (no `201`), sin mirar el resto del cuerpo. Un nombre, un precio o una marca distintos se ignoran sin error.
- Mismo `id` y otro código: `400 solicitud_invalida`, «Ese identificador ya se usó para otro activo.». La misma respuesta sale si el `id` choca con una fila de otro tenant (invisible por RLS), para no revelar nada.
- El contrato (`backend/openapi.yaml`, `POST /activos`) ya declara `200` y `201`. Hoy la web no los distingue (`api.crearActivo` devuelve solo el cuerpo).

**Cómo se busca un código hoy** (para H1):

- El código es texto de 1 a 40 caracteres `[A-Z0-9._/-]`, en mayúsculas, único por tenant e inmutable (docs/03:100 y :115). `normalizarCodigo` (web, `lib/activos.ts:18`) y `normalizar_codigo` (backend, `activos/dominio.py:14`) solo recortan y pasan a mayúsculas: no quitan ceros. «123» y «000123» son dos códigos distintos.
- `GET /activos/por-codigo` busca el código exacto. `GET /activos?q=` busca «contiene» en código, nombre **y serial**, paginado de 25. Ninguno sirve para H1 sin cambios: el primero no encuentra parecidos y el segundo mezcla el serial (que no sirve para deduplicar) y el nombre, y puede dejar el parecido en otra página. Hace falta un endpoint de lectura nuevo (`plan.md`).

### Alcance del cambio

**Incluye:**

- «Reintentar» del alta reenvía el intento guardado: cuerpo, opciones (`alCrear`) y foto del intento que falló (decisión 1, T6 (a) y (b)).
- Qué pasa si el formulario cambia después del fallo, incluido el caso en que el primer `POST` sí llegó (recomendación del humano, adoptada).
- H2: foco y mayúsculas en «Escribir código».
- H3: «Confirmar» activo sin sala, que lleva al selector con su error (pieza de T1).
- H1: «¿Es alguno de estos?» con códigos parecidos antes de ofrecer crear, con un endpoint de lectura nuevo.

**No incluye:**

- H4 a H8.
- Cambiar el formato del código, `normalizar_codigo`, `normalizarCodigo` ni la unicidad. Tratar «123» y «000123» como el mismo código.
- Avisar de parecidos en el campo del código de las altas (`/contar/nuevo`, `/app/activos/nuevo`) o en el conteo de escritorio (`routes/contar/Escritorio.tsx`). Quedan como deuda.
- Bloquear el alta cuando hay parecidos.
- Cambiar el servidor del alta (`datos_de_alta`, `guardar`, `_existente`) o sus códigos de error.
- «Está en otra ubicación» sin sala: sigue deshabilitado, como hoy.
- Migraciones, cambios de esquema y dependencias nuevas.
- `docs/adr/`.

### Requisitos (EARS) del cambio

#### «Reintentar» con el intento que falló (decisión 1)

24. Cuando el alta falla por red o con un 5xx, la web debe guardar ese **intento**: el cuerpo exacto que envió (con su `id`), las opciones con que se envió (`alCrear`: «Guardar activo», «Guardar y registrar otro» o «Varias unidades iguales») y la foto elegida en ese momento. «Reintentar» del aviso debe reenviar ese cuerpo con esas opciones y esa foto:
    - sin volver a validar ni leer el formulario actual;
    - con el mismo `id`, así que no duplica;
    - al crearse, sigue el camino de éxito de las opciones guardadas (deuda T6 (b): `ultimoEnvio` conserva el `alCrear` del intento, ahora a propósito y con prueba). Como cambiar «Varias unidades iguales» cierra el aviso (req. 25), «Reintentar» nunca aplica unas opciones viejas sobre un formulario distinto;
    - la guarda contra el doble envío (`enVuelo`) sigue valiendo para «Reintentar».
25. Cuando el usuario cambia el formulario después de un fallo con «Reintentar» (cualquier campo que va en el cuerpo, la casilla «coincide con el sticker», «Varias unidades iguales» o la foto), la web debe cerrar ese aviso y olvidar el intento guardado para «Reintentar». El siguiente «Guardar» valida y envía el formulario actual **con el mismo `id`**. Cambiar el foco o desplazarse no cuenta como cambio.
26. Cuando un envío con un `id` que ya falló antes por red o 5xx responde `200` (el servidor ya tenía un activo con ese `id` y ese código) y el cuerpo enviado difiere en algún campo de alguno de los cuerpos que fallaron con ese `id`, la web debe:
    - seguir el camino de éxito con el activo **que devolvió el servidor** (lo guardado), no con los valores del formulario;
    - mostrar un `toast` de advertencia que no se cierra solo: «Ya se había guardado tu primer intento: <nombre> · <código>. No se guardaron tus cambios en: <campos>.», donde <campos> son los rótulos de los campos que difieren («Nombre», «Precio», «Categoría», «Ubicación», «Marca», «Modelo», «Serial», «Subtipo», «Fecha de compra»), sin valores;
    - el precio se nombra («Precio») sin cifra, para los dos roles (P13): la comparación se hace entre cuerpos que envió la propia web, sin leer precio del servidor;
    - la advertencia ofrece «Ver activo», que abre la ficha del activo guardado, donde cada rol corrige con «Editar» los campos que puede editar (CU-CAT-05);
    - si el envío responde `200` y el cuerpo es igual al de los intentos que fallaron (un reintento puro), no hay advertencia: es el éxito normal.
    - La web distingue `201` de `200` por el estado HTTP que ya declara el contrato, no comparando campos de la respuesta.
27. Cuando un envío con un `id` que ya falló antes por red o 5xx responde `400 solicitud_invalida` y alguno de los intentos fallidos con ese `id` llevaba otro código, la web debe pedir `GET /activos/{id}`:
    - si responde el activo, el primer intento sí se guardó con el otro código: la web sigue el camino de éxito con ese activo y muestra la advertencia del req. 26, con «Código» entre los campos y la frase «El código de un activo no se puede cambiar.»;
    - si da 404: se muestra el error como cualquier 400 de validación (con su «Revisa los datos opcionales.»), sin «Reintentar», con el mismo `id` y conservando los cuerpos fallidos; nunca se rota el `id` por un 404 (decisión del humano, 2026-11-30: si el primer intento se guarda después, el siguiente «Guardar» llega al aviso del req. 26/27; si nunca llegó, crea con el mismo `id`);
    - si la consulta falla por red o 5xx, la web muestra «No se pudo comprobar si el primer intento se guardó.» con «Reintentar», que repite el envío con el mismo `id` y el mismo cuerpo.
28. La web no debe cambiar el `id` del alta mientras un intento con ese `id` pudo haber llegado al servidor. El `id` solo cambia en «Guardar y registrar otro», «Registrar otro» y «Varias unidades iguales» tras un éxito (en el código: `otro`, `registrarOtro` y `siguienteUnidad`; R4 de la spec 004).

#### H2 — «Escribir código» (`/contar/escribir`)

29. Cuando se abre «Escribir código», la web debe poner el foco en el campo del código (en el teléfono abre el teclado), también con la cámara denegada (`?estado=error`). El campo lleva `autocapitalize="characters"` y `autocorrect="off"` (el `spellCheck={false}` de `Campo tipo="codigo"` sigue). La validación, los mensajes y «Buscar» no cambian.

#### H3 — «Confirmar» sin sala en Verificar (`/contar/activo/:codigo`)

30. Cuando el usuario toca «Confirmar» sin haber elegido dónde está contando, la web no debe enviar la verificación y debe llevarlo al selector «¿Dónde estás contando?» con la pieza del kit de ir al primer error (`useIrAlPrimerError`, `kit/primerError.ts`, T1):
    - «Confirmar» deja de estar deshabilitado por falta de sala; mientras envía, sigue con «Confirmando…»;
    - el selector (`LocationPicker`) queda con `aria-invalid="true"` y el error «Elige dónde estás contando para confirmar» junto al campo, unido con `aria-describedby`;
    - la pantalla lo desplaza fuera de la barra fija y pone el foco en su disparador; con `prefers-reduced-motion`, sin animación;
    - elegir la sala quita el error; elegirla no mueve el foco a otro campo ni envía;
    - con un activo dado de baja, la pantalla no cambia.

#### H1 — Código incompleto en «No encontramos ese código» (`/contar/activo/:codigo`)

31. Cuando la web pide `GET /activos/codigos-parecidos?codigo=<texto>`, el servidor debe responder hasta 5 activos **de la clínica de quien pide** cuyo código se parece al texto normalizado (`normalizar_codigo`), por una de dos reglas:
    - **sin ceros a la izquierda:** el código sin ceros a la izquierda es igual al texto sin ceros a la izquierda («123» encuentra «000123» y «0123»; «000123» encuentra «123»). La regla no se aplica si el texto es solo ceros. **(Acotada por el cambio C2, req. 34: solo se aplica si el texto son solo dígitos.)**
    - **termina en lo escrito:** el código termina en el texto («123» encuentra «A-0123» y «000123»).
    - Orden: primero los de la primera regla, después los de la segunda; dentro de cada grupo, el código más corto primero y después en orden alfabético. Sin repetidos.
    - Cada fila lleva `id`, `codigo`, `nombre`, `estado` y `ubicacion` (`id` y `ruta`). **Ninguna lleva precio, para ningún rol** (P13). No se busca por serial ni por nombre.
    - Incluye activos de cualquier estado, también `dado_de_baja`.
    - Texto que no es un código: `400 codigo_invalido`. Sin sesión: `401`. Lo piden el admin y el contador.
32. Cuando el código escaneado o escrito no existe en la clínica, la pantalla «No encontramos ese código» debe pedir los parecidos (req. 31) antes de ofrecer crear:
    - mientras llegan, sigue el estado de carga «Buscando el código»; «Crear activo con este código» no se muestra todavía;
    - **con parecidos:** la pantalla pregunta «¿Es alguno de estos?» y muestra una fila tocable por parecido, con el código (monoespaciado), el nombre y la ruta de la ubicación, y «Dado de baja» si lo está. Tocarla abre ese activo (`/contar/activo/<codigo>`: verificación o consulta, como un escaneo). Las filas van antes que crear, en el orden visual y en el de Tab. «Crear activo con este código» sigue disponible, pero **no** es la acción principal (variante secundaria o fantasma); el designer decide cuál es la principal y dónde va «Escribir otro»;
    - **sin parecidos, o si la consulta falla:** la pantalla queda como hoy, con «Crear activo con este código» como principal. Un fallo de la consulta no bloquea crear ni muestra un error aparte;
    - ningún texto ni fila lleva precio.
33. Un parecido es una **sugerencia**, no una regla: no cambia el código escrito, no bloquea crear, no cambia la unicidad ni el formato del código, y crear con «123» cuando existe «000123» sigue siendo válido. El serial no se usa para buscar parecidos ni para deduplicar.

### Criterios de aceptación del cambio

**«Reintentar» (req. 24–28):**

- Fallo de red al crear; el usuario no toca nada; «Reintentar»: el segundo `POST` lleva el mismo `id` y un cuerpo idéntico al primero.
- Fallo de red; el usuario cambia el Nombre: el aviso con «Reintentar» se cierra (desaparece del DOM). «Guardar» envía el nombre nuevo con el mismo `id`.
- Fallo de red con «Varias unidades iguales» encendido; sin tocar nada, «Reintentar» crea y aplica `siguienteUnidad` (el comportamiento del intento). Fallo con «Varias» apagado y después se enciende: el aviso se cierra.
- Fallo de red con una foto elegida; «Reintentar» crea y sube esa foto aunque el formulario ya no la tenga en pantalla. Cambiar la foto tras el fallo cierra el aviso.
- Mock: el primer `POST` llega al servidor pero la web recibe un fallo de red; el usuario cambia nombre y precio; «Guardar» recibe `200` con lo guardado. La web muestra «Activo creado» con el nombre **guardado** y la advertencia persistente con «Nombre» y «Precio», sin ninguna cifra. Para el contador, el DOM no tiene precio.
- Mismo caso sin cambios (reintento puro con `200`): éxito normal, sin advertencia.
- Mock: el primer `POST` llega pero falla en la web; el usuario cambia el código; «Guardar» recibe `400 solicitud_invalida`; `GET /activos/{id}` devuelve el activo: advertencia con «Código» y «El código de un activo no se puede cambiar.». Con `GET` en `404`: error con «Revisa los datos opcionales.», sin «Reintentar», y el siguiente `POST` lleva el mismo `id` (decisión del humano, 2026-11-30).
- Doble toque a «Reintentar»: un solo `POST`.

**H2 (req. 29):** al montar «Escribir código», `document.activeElement` es el campo `#codigo`, que tiene `autocapitalize="characters"` y `autocorrect="off"`. Igual con `?estado=error`.

**H3 (req. 30):** sin sala, «Confirmar» no está deshabilitado; tocarlo no hace `POST` de verificación, deja el disparador del selector con `aria-invalid="true"` y el foco, y llama a `scrollIntoView` sobre él. Elegir la sala quita el error; «Confirmar» envía con esa sala. Con sala elegida, el comportamiento de hoy no cambia (las pruebas de `Verificar.test.tsx` y `conteoKit.test.tsx` siguen verdes o se ajustan a propósito donde comprobaban el botón deshabilitado).

**H1 (req. 31–33):**

- Backend: con «000123», «0123», «A-0123», «1234» y «X123Y» en el tenant A, `codigo=123` devuelve en este orden «0123», «000123», «A-0123» (el código más corto primero dentro de cada grupo; «0123» y «000123» por la primera regla) y no devuelve «1234» ni «X123Y». `codigo=000123` con «123» guardado lo devuelve. `codigo=000` no aplica la regla de ceros. Más de 5 coincidencias: 5.
- Aislamiento: un «000123» del tenant B no aparece para el tenant A, ni para el admin ni para el contador.
- Ninguna fila tiene la clave `precio_compra`, para el admin ni para el contador.
- Un activo con serial «123» y código «ZZZ» no aparece. Un activo llamado «Silla 123» con código «ZZZ» no aparece.
- `codigo=` con espacio interior o tilde: `400 codigo_invalido`. Sin token: `401`.
- Web: escribir «123» sin activo «123» y con «000123» en el mock muestra «¿Es alguno de estos?» con «000123 · <nombre>»; tocarla navega a `/contar/activo/000123`. «Crear activo con este código» está y no es la principal. Sin parecidos o con la consulta en error: la pantalla de hoy, con «Crear» principal.
- Capturas a 375 px de la pantalla con parecidos y sin ellos.

**Comunes:** `npm test`, `npm run lint`, `npm run typecheck`; en T13, `pytest` de los archivos tocados, `ruff check` y `ruff format --check`. Capturas en navegador real (skill `browser-qa`) con datos de prueba en las tareas de UI.

### Reglas de dominio del cambio

- **Idempotencia (R4 de la 004).** El `id` del alta no cambia mientras un intento pudo llegar, sin excepciones: el `404` del req. 27 tampoco lo rota (decisión del humano, 2026-11-30). Un `200` es lo guardado: la web nunca presenta como guardado lo que no se guardó.
- **Código inmutable.** Si el primer intento se guardó con un código equivocado, el activo existe con ese código. La web lo dice. Lo que haga después la clínica (dar de baja, registrar el código correcto) usa las operaciones que ya existen.
- **El código no se normaliza más.** «123» y «000123» siguen siendo códigos distintos. Los parecidos son una ayuda de presentación.
- **El serial no deduplica.** Los parecidos se buscan solo por código.
- **Precio (P13).** Ni los parecidos ni la advertencia del req. 26 llevan cifras de precio.
- **Tenant.** El endpoint de parecidos lee `activo` en la sesión del tenant (RLS y filtro central), como `GET /activos`.

### Riesgos del cambio

- **Detección por cuerpos de la web.** El req. 26 compara lo que envió la web, no lo guardado. Si fallaron dos intentos con cuerpos distintos, la lista de campos es la unión de diferencias: puede nombrar un campo que sí quedó como el usuario lo quería. Se prefiere avisar de más a perder un cambio en silencio.
- **Ruido con códigos cortos.** Con «1», la regla «termina en» encuentra muchos códigos y solo se muestran 5. «Crear» pasa a secundaria aunque el parecido real no esté entre los 5. Se acepta: con un código de un carácter, lo probable es que esté incompleto.
- **Sufijo sin índice.** «Termina en» recorre los códigos del tenant (sin índice). Con los volúmenes de una clínica (miles) basta. Si crece, se estudia un índice en otra spec.
- **Una consulta más al no encontrar.** Solo se hace cuando el código no existe. Un escaneo de un código nuevo y completo espera esa respuesta antes de ofrecer crear.
- **Advertencia persistente en la cabecera.** Como la deuda T6 (c), un `toast` que no se cierra solo tapa la cabecera de `/app` en el teléfono hasta cerrarlo.

### Preguntas abiertas del cambio

Ninguna de producto, dominio o precios. H1 no exige una regla nueva de dominio: los parecidos no cambian el código ni la unicidad (req. 33). Decisiones del planner dentro de lo que pidió el humano, revisables al aprobar el cambio:

- Req. 26: tras un `200` con cambios, se sigue el camino de éxito con lo guardado y se nombran los campos no guardados. Descartado: dejar al usuario en el formulario con sus cambios, porque el `id` ya está usado y cada «Guardar» volvería a devolver lo mismo.
- Req. 30 (H3): «Confirmar» activo que lleva al selector, en lugar de una nota en la barra. Motivos: reutiliza la pieza de T1 y cumple el req. 3 (mismo comportamiento que cualquier formulario con obligatorios); un botón deshabilitado no explica nada al lector de pantalla ni recibe el foco; y a 375 px la barra no tiene sitio para una nota sin crecer, y aun con la nota el usuario tendría que subir a buscar el selector.
- Req. 31: los parecidos incluyen activos dados de baja (marcados), porque un sticker de un activo dado de baja que reaparece también es «ese activo».

## Cambio C2 — Regla de ceros solo numérica y hallazgos H5–H7 del conteo (2026-12-06)

**Estado:** decidido por el humano el 2026-12-06 (`/sdd-change`); escrito por el planner. Tareas T16–T19 en `tasks.md`; diseño en `plan.md`, sección «Cambio C2». Sin migraciones, sin dependencias, sin cambio de esquema ni de contrato salvo el texto de la descripción de `GET /activos/codigos-parecidos`.

**Origen.** Decisiones del humano del 2026-12-06 sobre la duda de dominio de T13 y sobre los hallazgos H4–H8 de la revisión del conteo (T8, req. 23).

### Alcance del cambio

**Incluye:**

- Acotar la regla de ceros de los códigos parecidos a códigos numéricos (req. 34).
- H5: foto de Verificar fuera de lo que se decide en cada activo (req. 35).
- H6: avance de la sala correcto al instante en «Verificado» (req. 36).
- H7: cabecera del conteo sin sala, corta y enlazada al selector (req. 37).
- Docs del cambio (T19).

**No incluye (mejoras futuras documentadas, con motivo):**

- **H4, botón «Estoy en <ubicación esperada>».** Es una regla nueva de dominio (dónde queda encontrado un activo sin que la persona elija sala): la decide el humano. No hay decisión; queda como propuesta en la tabla «Hallazgos de la revisión del conteo».
- **H8, pestañas de Pendientes → selector con conteos.** Mejora de UX sin decisión del humano; con pocas salas las pestañas funcionan. Queda como propuesta.
- **Parecidos en las altas** (`/contar/nuevo`, `/app/activos/nuevo`) **y en el conteo de escritorio** (`Escritorio.tsx`). Decisión del humano del 2026-12-06: fuera de la 022. Hoy la rama «no existe» del escritorio y los campos de código de las altas no consultan `codigos-parecidos`.
- **Pendientes de decisión (no se implementan):** (a) igualar «Confirmar» del conteo de escritorio (`Escritorio.tsx:1160`, hoy `disabled={!encontrada}`) al del teléfono (deuda (a) de T12); (b) si un «No aplica» tecleado se convierte a NULL en `_texto_opcional` (T4 (f) = T7 (b)). El humano no los decidió el 2026-12-06.
- Cambiar `normalizar_codigo`, la unicidad o el formato del código; bloquear el alta con parecidos; migraciones; `docs/adr/`.

### Requisitos (EARS) del cambio

34. Cuando el servidor calcula los códigos parecidos (req. 31), la regla de «sin ceros a la izquierda» debe aplicarse solo si el texto normalizado está formado únicamente por dígitos `0-9` (y, como antes, no es solo ceros). Con un texto que tiene cualquier otro carácter, solo vale la regla «termina en lo escrito». Consecuencias, para fijarlas en pruebas:
    - «000123» y «123» siguen emparejándose en los dos sentidos.
    - El texto «0A1» ya **no** encuentra «A1» (la regla de ceros no aplica y «A1» no termina en «0A1»).
    - El texto «A1» sigue encontrando «0A1», pero **por la regla de «termina en»** (grupo 2, después de los de ceros), no por la de ceros; el orden entre grupos y dentro de cada grupo no cambia.
    - La regla «termina en lo escrito», el tope de 5, el filtro por tenant, el orden, la ausencia de precio, serial y nombre, y `400 codigo_invalido` no cambian. El doble de pruebas de la web (`web/src/test/catalogo.ts`) debe seguir la misma regla.
35. Cuando se muestra Verificar con un activo que no está dado de baja, la web debe poner el bloque de foto (`FotoActivo`) **después de «Estado físico»** (y de su nota si la hay), no entre la tarjeta del activo y «Encontrada en», de modo que lo que se decide en cada activo quede arriba. Con un activo dado de baja, la pantalla no cambia (no hay nada que decidir). Opción elegida, de menor riesgo: mover el bloque existente; se descarta la fila compacta con miniatura porque exige un componente y un diseño nuevos para una pantalla que ya tiene la foto editable.
36. Cuando la pantalla «Verificado» pinta el avance de la sala («N de M verificados»), la web no debe mostrar cifras anteriores a la verificación que se acaba de guardar. Hasta que el detalle de la sesión se haya releído después de guardar, no se pinta la fila de avance (o se pinta con la verificación recién guardada, a decisión del designer, siempre sin salto de diseño visible); al llegar el dato nuevo, se pinta una sola vez. Si la relectura falla, la fila no se muestra (no se pinta un dato viejo como actual).
37. Cuando no hay sala de trabajo, la cabecera del conteo (subtítulo de `useCabeceraConteo`) debe decir «Sin sala», corto para que quepa a 375 px, y ser un enlace al lugar donde se elige la sala (Inicio del conteo, `/contar`, que ya trae el selector; el designer comprueba el destino y puede proponer otro dentro de `/contar/**`). El nombre accesible del enlace debe ser «Sin sala, elegir sala»: contiene el texto visible «Sin sala» (WCAG 2.5.3, etiqueta en el nombre) para que quien usa control por voz pueda activarlo diciéndolo (ajuste del 2026-12-06, ver «Ajuste C2-a»). Con sala, el subtítulo no cambia. Con sesión cerrada o sin sesión, no hay subtítulo, como hoy. «Escanear» no cambia.

### Criterios de aceptación del cambio

- Backend, con «000123», «0123», «0A1», «A1» y «A-0123» en el tenant A: `codigo=123` devuelve «0123», «000123» (ceros) y «A-0123» (sufijo) en ese orden y no «0A1» ni «A1»; con «123» guardado (en otra prueba), `codigo=000123` lo encuentra; `codigo=A1` devuelve «A1» y «0A1» (los dos por «termina en», más corto primero) y no «A-0123»; `codigo=0A1` devuelve solo «0A1» y **no** «A1»; `codigo=000` sin regla de ceros. Aislamiento entre tenants y ninguna clave `precio_compra`, como en T13.
- Web (doble): los mismos casos de ceros y de `0A1`/`A1` contra `catalogo.ts`.
- H5: en Verificar, con sala o sin ella, el bloque de foto aparece después de «Estado físico» en el orden del DOM y de Tab; con activo dado de baja, la posición no cambia; capturas a 375 px (la barra fija no tapa «Estado físico» y «Confirmar» sigue a la vista).
- H6: con la caché del detalle con datos viejos («0 de 1»), tras guardar, la pantalla «Verificado» no muestra «0 de 1»: muestra «1 de 1» (o nada hasta tenerlo). Prueba con relectura lenta y con relectura en error.
- H7: sin sala, el subtítulo dice «Sin sala», es un enlace con nombre accesible «Sin sala, elegir sala» (contiene el texto visible; las pruebas lo buscan con `{name: /Sin sala/}`), y a 375 px no se corta; con sala, igual que hoy.
- Comunes: `npm test`, `npm run lint`, `npm run typecheck`; `pytest` de los archivos tocados, `ruff check` y `ruff format --check` en T16; capturas con navegador real a 375 y 1440 px de H5–H7.

### Reglas de dominio del cambio

- **El código no se normaliza más** y **un parecido es una sugerencia** (req. 33): el cambio solo reduce las sugerencias de ceros a los códigos numéricos; «123» y «000123» siguen siendo códigos distintos.
- **El serial no deduplica** y **P13 (sin precio)**: sin cambio.
- **Tenant:** T16 modifica una consulta SQL sobre `activo`; mantiene la sesión del tenant (RLS y `with_loader_criteria`) y su prueba de aislamiento.
- H5–H7 no introducen ninguna regla de negocio. H6 corrige presentación: el servidor ya cuenta la verificación guardada (la web la relee al guardar).

### Hallazgo al verificar H6 (planner, 2026-12-06)

Se leyó el código antes de pedir el arreglo. `useVerificar` invalida el detalle de la sesión en `onSuccess`, y `Guardado` (`Verificar.tsx:94-96`) pinta `useDetalleSesion(...)` en cuanto monta. Si el detalle estaba en caché (o inactivo: una consulta inactiva solo se marca vieja y no se relee hasta que alguien la monta), la primera pintura usa el dato **anterior** a la verificación y recién después llega la relectura. Es un error real de presentación (una ventana con «0 de 1» antes de «1 de 1»), no un artefacto del doble; con la API real dura lo que tarde la relectura, dentro de los 1,5 s antes de volver a la cámara. T17 lo reproduce primero con una prueba y lo mide con la API real.

### Ajuste C2-a — nombre accesible del enlace «Sin sala» (2026-12-06)

El reviewer de T18 halló que el nombre accesible «Elegir sala» no contiene el texto visible «Sin sala» (WCAG 2.5.3, Label in Name, nivel A): con control por voz, decir «Sin sala» no activa el enlace. Es un defecto de accesibilidad, no un cambio de producto ni de la intención del req. 37. El nombre pasa a «Sin sala, elegir sala»; mismo texto visible, mismo destino y mismo propósito. La T18 se reabre solo para este ajuste (ver `tasks.md`).

### Preguntas abiertas del cambio

Ninguna de producto, dominio ni precios para T16–T19. Quedan **[PENDIENTE] de decisión del humano** (fuera de este cambio, no bloquean T16–T19): (a) «Confirmar» del escritorio igual al del teléfono; (b) «No aplica» tecleado → NULL; (c) H4 y H8. Decisión del planner revisable: en req. 37 el enlace va a `/contar`; la regla del humano fue «que sea enlace al selector».
