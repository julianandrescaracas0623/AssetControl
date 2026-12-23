# Tasks 022 — Alta rápida en el teléfono

Nueve tareas, cada una de un día como máximo, con las pruebas primero. **Estado: G1–G3 aprobadas por el humano el 2026-11-29. T1–T9 HECHAS; código y docs de la spec completos; queda el cierre del humano. (T1–T3 y T6 aprobadas por el reviewer; T4 y T5 por el reviewer y el domain-guardian, el 2026-11-29; T7 por el reviewer, el domain-guardian y el security-reviewer, el 2026-11-30; T8 por el reviewer en segunda revisión, el 2026-11-30; T9 por el reviewer, el 2026-11-30.)** Las preguntas de `spec.md` están cerradas: P-022-1 = (a), en T4 (req. 6a); P-022-2 = (a), consecuencia aceptada en T5.

Verificación común de web: `cd web && npm test -- <archivos>`, `npm run lint` y `npm run typecheck`. Backend: `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q <archivo>` y `uv run ruff check .`.

Las tareas T1, T4, T5, T6 y T8 tocan los mismos archivos del alta (`altaActivo.ts`, `FormularioAlta.tsx`, `RegistrarActivo.tsx`, `contar/Alta.tsx`, `AltaActivo.test.tsx`). Van en ese orden, una a la vez.

Capturas: las tareas de UI las hace el designer en navegador real a 375 y 1440 px (skill `browser-qa`), con datos de prueba y la consola limpia, en `specs/022-alta-rapida-telefono/capturas/` con el prefijo de la tarea (`t1-`, `t4-`…). axe solo si ya está instalado; no se añade la dependencia.

## T1 — Kit: ir al primer error, aplicado al alta (req. 1–2) — HECHA (aprobada por el reviewer en segunda revisión, 2026-11-29)

> **Estado (2026-11-29):** HECHA y aprobada por el reviewer. Web: 103 archivos / 1578 pruebas, dos pasadas completas en verde; lint y typecheck limpios. Capturas `t1-*` en `specs/022-alta-rapida-telefono/capturas/`.
>
> **Decisiones:**
> - El foco va al terminar el desplazamiento (`scrollend`, o 700 ms si el navegador no lo emite).
> - `focusin` y `pointerdown` dentro del formulario cancelan el foco pendiente.
> - `Panel` gana la opción `montarCerrado` para poder abrirse desde fuera sin cambiar su comportamiento por defecto.
> - Los campos inválidos llevan `scroll-margin` de 5rem arriba y 11rem abajo, para que no los tapen la cabecera ni la barra.
>
> **Deuda de T1:**
> - (a) Ninguna prueba asegura que al desmontar se quitan los oyentes de `focusin` y `pointerdown` (`primerError.test.tsx:248`).
> - (b) `AltaActivo.test.tsx:715` sigue con el temporizador real de 700 ms armado mientras `waitFor` espera; si algún día falla al azar, usar temporizadores falsos.
> - (c) Cualquier `focusin` por código dentro del formulario durante el desplazamiento cancela el salto.
> - (d) El 404 de `GET /activos/por-codigo` deja un error en la consola con cada código libre.
> - (e) `/contar/nuevo` no comprueba al abrir si el código fijo ya existe.
> - (f) La rama de escritorio de `contar/Alta.tsx` es casi inalcanzable.
>
> **Pendiente del humano:** probar en un teléfono real con Chrome a 375 px (guardar con Nombre vacío) y en Safari iOS, que no tiene `scrollend` (espera de 700 ms).

- **Resultado:**
  - Una pieza del kit lleva al primer campo con error en el orden visual al intentar guardar: desplaza sin que lo tapen la cabecera ni la barra, pone el foco y abre «Más datos» si está plegado.
  - `Panel plegable` se puede abrir desde fuera, sin cambiar su comportamiento por defecto.
  - Las dos altas la usan con los errores de la web y con los del servidor por campo.
  - El `LocationPicker` del alta lleva `aria-invalid` y `aria-describedby` con error.
  - Escribir no mueve el foco.
  - Es lo primero ejecutable: al terminar, en el teléfono, guardar con Nombre vacío lleva a Nombre.
- **Archivos probables:** `web/src/components/kit/` (la pieza nueva y su prueba, `Panel.tsx`, `index.ts`), `web/src/lib/altaActivo.ts`, `web/src/routes/admin/RegistrarActivo.tsx`, `web/src/routes/contar/Alta.tsx`, `web/src/components/app/FormularioAlta.tsx`, `web/src/routes/AltaActivo.test.tsx`.
- **Criterio de terminado:**
  - Pruebas rojas y luego verdes:
    - la pieza: orden del DOM, panel plegado que se abre, sin errores no hace nada, movimiento reducido;
    - el alta: Nombre vacío → Nombre; casilla sin marcar antes que Nombre; fecha futura dentro de «Más datos» plegado; ubicación vacía → su disparador; `409 codigo_existente` → código; `400 precio_invalido` → precio; escribir en un campo con error no mueve el foco.
  - Las pruebas de `Panel` y de las dos altas siguen verdes.
  - Capturas a 375 px del error de Nombre y de la fecha en «Más datos», en `/app/activos/nuevo` y en `/contar/nuevo`.
- **Verificación:** `cd web && npm test -- AltaActivo altaEscritorioKit activosKit Panel`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** G1–G3 aprobadas.
- **Agente y revisión:** designer; reviewer.

## T2 — Ir al primer error en los formularios de la clínica y de acceso (req. 3) — HECHA (aprobada por el reviewer, 2026-11-29)

> **Estado (2026-11-29):** HECHA y aprobada por el reviewer. Web: 103 archivos / 1625 pruebas en verde en varias pasadas; una pasada falló solo D24 (`plataforma.test.tsx`, cerrar sesión), ajeno. Lint y typecheck limpios. Capturas `t2-*` en `specs/022-alta-rapida-telefono/capturas/`. El inventario final está al pie de esta tarea.

- **Resultado:**
  - El designer confirma el inventario de `plan.md` (todas las filas salvo «Consola») y lo completa en esta tarea.
  - Cada formulario con validación propia usa la pieza de T1.
  - Los que ya delegan en el navegador (`required` sin `noValidate`) y ya llevan al campo quedan anotados como «ya cumple», con una prueba.
- **Archivos probables:** `web/src/components/app/EditarActivo.tsx`, `web/src/components/app/AccionesActivo.tsx`, `web/src/routes/admin/Sesiones.tsx`, `Empresa.tsx`, `Usuarios.tsx`, `Categorias.tsx`, `Ubicaciones.tsx`, `web/src/routes/contar/Escribir.tsx`, `web/src/routes/Login.tsx`, `Invitacion.tsx`, `RecuperarContrasena.tsx`, `NuevaContrasena.tsx`, `CambiarContrasena.tsx`, y sus pruebas.
- **Criterio de terminado:**
  - Una prueba por formulario: guardar con el primer obligatorio vacío deja el foco en ese campo.
  - Siguen verdes las pruebas de la ficha y de la lista que usan `EditarActivo`: `FichaActivo.test.tsx`, `activosContador.test.tsx`, `activosKit.test.tsx` y `Activos.test.tsx`. También el 412 y los campos por rol.
  - El inventario final queda anotado al pie de esta tarea.
- **Verificación:** `cd web && npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** T1.
- **Agente y revisión:** designer; reviewer.

### Inventario final de T2

Formularios con la pieza:

| Formulario | Validación de la web | Error del servidor que lleva al campo |
|---|---|---|
| Editar activo | nombre, precio (admin), fecha futura | `precio_invalido` |
| Mover | nueva ubicación | `ubicacion_invalida` |
| Dar de baja / Reactivar | motivo; «Otro» sin nota va a la Nota | `motivo_invalido` → Motivo |
| Abrir sesión | nombre, fecha de corte | `solicitud_invalida` |
| Empresa | primer campo con error | `error.campo` |
| Escribir código del conteo | — | — |
| Nueva contraseña | no coinciden | `contrasena_*` |
| Cambiar contraseña | no coinciden / igual a la actual | `credenciales_invalidas`, `contrasenas_distintas`, `contrasena_*` |

Formularios cuyos vacíos valida el navegador (`required` sin `noValidate`), con una prueba «ya cumple»: Login (sin errores de campo del servidor), Categorías, Ubicaciones, Invitar, Aceptar invitación, Recuperar. Los errores de campo del servidor de esos formularios sí usan la pieza. Añadido al inventario respecto del plan: Reactivar. No se saltó ninguno.

Cambio visible: en Dar de baja y Reactivar, el aviso «Con «Otro», escribe una nota» sale ahora bajo la Nota (hook `useErrorMotivo`).

**Deuda de T2:**
- (a) `onNota` no borra el error de la Nota al escribir (`AccionesActivo.tsx:219` y `:270`). Ya pasaba antes.
- (b) `motivo_invalido` del servidor siempre va al Motivo, aunque el texto hable de la nota.
- (c) `web/src/test/primerError.ts:27-33`: `enfocado` falla si pasan los 700 ms reales antes de emitir `scrollend`. Además, `findLast` acepta un desplazamiento anterior del mismo campo.
- (d) `cambiarContrasena`, `restablecer` y `recuperar` emiten `scrollend` antes del `waitFor` de 1000 ms. El reloj de 700 ms puede rescatarlos en silencio.
- (e) Las pruebas «ya cumple» no comprueban el foco real del navegador (límite de jsdom).
- (f) En `CambiarContrasena.tsx:48-56`, el oyente `focus` con `once` sigue armado si se cancela el salto.
- (g) Sin prueba para una nota de más de 120 caracteres ni para el 400 `motivo_invalido`.
- (h) La pieza escucha `focusin`/`pointerdown` en `document` en los diálogos sin `<form>`; se podría acotar al contenedor. Va con la deuda (c) de T1.
- (i) `Escribir.tsx`: «Buscar por nombre o serial» solo muestra un aviso de la spec 004.
- (j) A 1440 px, `/contar/escribir` del contador no muestra el campo de código. Sin investigar.

**Pendiente del humano:** en teléfono real, revisar Editar activo, Mover, Dar de baja y Reactivar (hoja inferior con el teclado) y Escribir con la barra fija. Revisar Safari iOS sin `scrollend`.

## T3 — Ir al primer error en la consola `/plataforma` (req. 3) — HECHA (aprobada por el reviewer, 2026-11-29)

- **Resultado:** lo mismo que T2, en los formularios de la consola: `Entrar.tsx`, `NuevaEmpresa.tsx`, `EditarEmpresa.tsx` (`CamposFicha`), `EditarUsuario.tsx` y `RestablecerContrasena.tsx`. No cambia ni la sesión de la consola ni sus permisos.
- **Archivos probables:** `web/src/routes/plataforma/Entrar.tsx`, `web/src/routes/plataforma/modulos/empresas/NuevaEmpresa.tsx`, `EditarEmpresa.tsx`, `CamposFicha.tsx`, `web/src/routes/plataforma/modulos/usuarios/EditarUsuario.tsx`, `RestablecerContrasena.tsx`, y sus pruebas.
- **Criterio de terminado:**
  - Una prueba por formulario, como en T2.
  - Siguen verdes las pruebas de la consola, incluido el flaky conocido de `plataforma.test.tsx` (D24): si falla, se repite y se anota.
- **Verificación:** `cd web && npm test -- plataforma empresas usuarios`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** T1. Puede ir antes o después de T2, nunca a la vez que una tarea que toque los mismos archivos.
- **Agente y revisión:** designer; reviewer.

### Inventario final de T3

> **Estado (2026-11-29):** HECHA y aprobada por el reviewer. Web: 103 archivos / 1645 pruebas en verde; lint y typecheck limpios. Capturas `t3-*` en `specs/022-alta-rapida-telefono/capturas/`, con la API de la consola simulada (datos sintéticos).

| Formulario | Pieza o «ya cumple» | Validación de la web | Error del servidor que lleva al campo | Prueba |
|---|---|---|---|---|
| Entrar | ya cumple (`required` sin `noValidate`) | — | ninguno: los errores son genéricos y van al aviso; ningún campo queda marcado | `plataforma.test.tsx`, «Entrar: ir al primer error (022-T3)» |
| Nueva empresa | pieza | ficha, nombre y correo del admin, contraseñas | `email_en_uso` → correo del admin; 422 con `campo` | `empresas.test.tsx`, «consola, empresas: ir al primer error (022-T3)» |
| Editar empresa | pieza | ficha | 422 con `campo` | ídem, «editar empresa» |
| `CamposFicha` | sin cambios: sus `Campo` ya llevan `aria-invalid`; la pieza la usan quienes lo montan | — | — | orden visual (Dirección antes que NIT) en `empresas.test.tsx` |
| Editar usuario | pieza | nombre | 422 `nombre` o `rol` → su campo | `editarUsuario.test.tsx`, «Editar usuario: ir al primer error (022-T3)» |
| Restablecer contraseña | pieza | vacía, corta, larga, no coinciden | `contrasena_*`, `contrasenas_distintas` → su campo | `restablecerContrasena.test.tsx`, «Restablecer contraseña: ir al primer error (022-T3)» |

El aviso general (y el logo que no cabe en Nueva empresa) siguen recibiendo el foco como antes. No cambian textos, sesión, permisos ni lo que se vacía.

**Deuda de T3:**
- (a) Las pruebas de foco que ya había en `empresas.test.tsx` dependen del reloj real de 700 ms. Es la misma deuda (d) de T2.
- (b) Carrera de Radix: al cerrarse `Confirmar` en `EditarUsuario` y `RestablecerContrasena`, el foco vuelve al botón del pie, fuera del form. Es preexistente y sin efecto con red real. El arreglo sería `onCloseAutoFocus` en el kit, fuera de T3.
- (c) Las pruebas «escribir no mueve el foco» de `editarUsuario.test.tsx:452` y `restablecerContrasena.test.tsx:609` marcan un solo campo, así que no detectarían un efecto que dependa de `errores`. Solo lo detecta la de `NuevaEmpresa`.
- (d) El error del logo en `NuevaEmpresa.tsx:150-155` conserva su foco propio y `BloqueLogo` no pone `aria-invalid`, así que queda fuera de la pieza.
- (e) La burbuja de validación nativa de Entrar no se ve en una captura headless.

**Pendiente del humano:**
- En un teléfono real a 375 px: los diálogos Editar usuario y Restablecer contraseña con el teclado abierto, y Nueva empresa hasta «Primer admin».
- Safari iOS sin `scrollend`.
- Lector de pantalla real tras un 422.
- Un 422 real después de `Confirmar`, en el navegador.

## T4 — Campos del alta: «No aplica», subtipo, sugerencias y «Guardar y registrar otro» (req. 4–6a) — HECHA (aprobada por el reviewer y el domain-guardian, 2026-11-29)

- **Resultado:**
  - Marca, modelo y serial con «No aplica» encendido al abrir. El control está encendido si y solo si el campo está vacío, y se envía `null`.
  - El subtipo sigue al nombre mientras no se toque, con la ayuda nueva.
  - «Guardar y registrar otro» conserva solo categoría y ubicación, con `id` nuevo. Se quitan `SeConserva`, `CONSERVA_REGISTRAR_OTRO` y el `conserva` de `Etiqueta`, y la nota cambia.
  - «Varias unidades iguales» y «Registrar otro» siguen como dice el req. 6.
  - La constante `NO_APLICA` queda en `web/src/lib/`.
  - P-022-1 = (a), req. 6a: las sugerencias de marca y modelo no ofrecen «No aplica» (sin distinguir mayúsculas, tildes ni espacios), en el alta y en la edición. Filtro en `useSugerencias`, junto a `NO_APLICA` (`esNoAplica`). No toca `backend/` ni datos.
- **Archivos probables:** `web/src/lib/altaActivo.ts`, `web/src/components/app/FormularioAlta.tsx`, `web/src/lib/activos.ts` (`useSugerencias`), `web/src/lib/format.ts` (o donde vayan `NO_APLICA` y `esNoAplica`, con su prueba), `web/src/routes/admin/RegistrarActivo.tsx`, `web/src/routes/contar/Alta.tsx`, `web/src/routes/AltaActivo.test.tsx`, `web/src/components/app/resumenAlta.test.tsx`, la prueba de `EditarActivo` que cubra sus sugerencias.
- **Criterio de terminado:**
  - Pruebas rojas y luego verdes con los criterios «D1, D2, D4» de `spec.md`, incluido el del req. 6a.
  - `git diff --stat backend/` vacío en esta tarea.
  - Se reescriben a propósito las aserciones de lo que conservaba «registrar otro», sin borrarlas sin sustituto.
  - El contador no ve precio después de guardar.
  - Capturas a 375 y 1440 px: el alta recién abierta (los tres «No aplica»), Marca escrita, subtipo siguiendo al nombre, y el formulario tras «Guardar y registrar otro».
- **Verificación:** `cd web && npm test -- AltaActivo resumenAlta altaEscritorioKit activosKit EditarActivo format`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** T1.
- **Agente y revisión:** designer; reviewer + domain-guardian (`NULL` y no texto, P13, «registrar otro» sin arrastrar precio, `id` nuevo, el filtro de 6a solo en presentación y sin tocar datos). Sin security-reviewer: no toca SQL, auth ni roles.

### Inventario final de T4

> **Estado (2026-11-29):** HECHA y aprobada por el reviewer y el domain-guardian, sin bloqueantes. Web: 104 archivos / 1671 pruebas en verde; lint y typecheck limpios. `backend/` sin cambios.

**Archivos:**
- `web/src/lib/format.ts` y `format.test.ts` (`NO_APLICA`, `esNoAplica`)
- `web/src/lib/activos.ts` (`select: sinNoAplica` en `useSugerencias`)
- `web/src/lib/altaActivo.ts` (`subtipoTocado`, `esVacio`, sin `CONSERVA_REGISTRAR_OTRO`)
- `web/src/components/app/FormularioAlta.tsx` (`NoAplica`/`ConNoAplica`, sin `SeConserva`/`Etiqueta`)
- `web/src/routes/admin/RegistrarActivo.tsx`
- `web/src/routes/contar/Alta.tsx`
- `web/src/routes/AltaActivo.test.tsx` (5 aserciones reescritas y bloque «campos del alta (022-T4)»)
- `web/src/components/app/EditarActivo.test.tsx` (nuevo)

**Para docs/08 (humano):**
- botón «No aplica» con `aria-pressed` junto a Marca, Modelo y Serial
- «Más datos» del alta en escritorio a 2 columnas
- desaparece la marca «se conserva»; solo categoría y ubicación quedan resaltadas
- ayuda nueva del subtipo «Empieza igual al nombre; añade el detalle.»

**Deuda de T4:**
- (a) `copiar()` aún copia marca, modelo, subtipo y, para el admin, precio. El texto de `TarjetaCopiar` (`FormularioAlta.tsx:327`) ya no es exacto. Con el subtipo tocado, `copiar` lo pisa. Lo resuelve T5.
- (b) `slice(0,120)` corta en unidades UTF-16 (`altaActivo.ts:182`). No se alcanza por `maxLength`.
- (c) Falta prueba del tope de 120 del subtipo derivado.
- (d) Falta prueba de «Varias unidades» con el subtipo sin tocar.
- (e) Ninguna prueba lee la caché de TanStack para confirmar que guarda las sugerencias sin filtrar.
- (f) Un «No aplica» escrito a mano en marca, modelo o serial se guarda como texto, no como NULL. La spec no lo pide. Es una pregunta abierta para el humano y, si quiere, va por `/sdd-change`.
- (g) axe no está instalado.

**Pendiente del humano:**
- lector de pantalla real («Marca: no aplica, presionado»)
- teléfono real a 375 px con el teclado abierto

## T5 — «Copiar de un parecido»: nombre y categoría, búsqueda y lugar (req. 7–11) — HECHA (aprobada por el reviewer y el domain-guardian, 2026-11-29)

- **Resultado:**
  - `copiar` rellena solo nombre y categoría, para los dos roles, sin tocar la ubicación.
  - Se quitan `duplicando`, la rama `copiar_de` de `validar` y el `Aviso` «Se copia de…». Los dos roles escriben el precio.
  - El buscador:
    - pide desde 2 caracteres, con `conservarAnterior: false`;
    - muestra «Buscando…» y nunca resultados viejos;
    - cada fila trae nombre, código, categoría y ruta, sin precio.
  - A 375 px va después del código y antes de Nombre en las dos altas. Textos: «Copia nombre y categoría».
  - El backend no se toca.
- **Archivos probables:** `web/src/lib/altaActivo.ts`, `web/src/components/app/CopiarDeParecido.tsx` (y una prueba nueva, `CopiarDeParecido.test.tsx`), `web/src/components/app/FormularioAlta.tsx` (`TarjetaCopiar`, `MasDatos` sin `soloSerial`), `web/src/routes/admin/RegistrarActivo.tsx`, `web/src/routes/contar/Alta.tsx`, `web/src/routes/AltaActivo.test.tsx`.
- **Criterio de terminado:**
  - Pruebas rojas y luego verdes con los criterios «D3» de `spec.md`.
  - Las aserciones de `copiar_de` (`AltaActivo.test.tsx:124` y `:633`) pasan a comprobar que no está.
  - Backend: `test_activos_api.py` sigue verde sin tocarlo.
  - Capturas a 375 px del buscador con «Escribe al menos 2 letras…», con «Buscando…» y con resultados, en las dos altas, admin y contador; a 1440 px, la ubicación que eligió el designer.
- **Verificación:** `cd web && npm test -- AltaActivo CopiarDeParecido altaEscritorioKit activosKit resumenAlta`, `npm run lint`, `npm run typecheck`; `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_activos_api.py`.
- **Dependencia:** T4. P-022-2 = (a): se acepta que las altas nuevas no lleven `copiado_de` ni muestren «Duplicado de un activo parecido»; `web/src/lib/eventos.ts` no cambia y las altas viejas lo siguen mostrando.
- **Agente y revisión:** designer; reviewer + domain-guardian (el contador escribe el precio y no lo vuelve a ver; nada de precio en el buscador; el servidor valida un alta normal; `copiar_de` intacto en el backend).

### Inventario final de T5

> **Estado (2026-11-29):** HECHA y aprobada por el reviewer y el domain-guardian, sin bloqueantes. Web: 105 archivos / 1690 pruebas en verde; lint y typecheck limpios. `backend/` sin cambios.

**Archivos:**
- `web/src/lib/altaActivo.ts` (`copiar()` solo nombre y categoría; sin `duplicando`, sin `copiar_de` en `validar`, sin `quitarCopia` ni `rol`)
- `web/src/components/app/CopiarDeParecido.tsx` y `CopiarDeParecido.test.tsx` (nuevo, 19 pruebas)
- `web/src/components/app/FormularioAlta.tsx` (`CampoCopiar`, `MasDatos` sin `soloSerial`)
- `web/src/routes/admin/RegistrarActivo.tsx`
- `web/src/routes/contar/Alta.tsx`
- Pruebas reescritas: `web/src/routes/AltaActivo.test.tsx`, `web/src/routes/contar/altaEscritorioKit.test.tsx`, `web/src/routes/contar/maquetas.test.tsx`, `web/src/routes/FotosActivo.test.tsx`, `web/src/components/app/resumenAlta.test.tsx`

**Decisión de lugar:** el buscador va primero en «Datos del activo», a todo el ancho y en todos los tamaños, permitido por el req. 11.

**Para docs/08 (humano, §7.3 y la tabla del alta):**
- el buscador sale de la columna derecha
- disparador «Busca por nombre o código» y, tras copiar, «<nombre> · <código>»
- filas de dos líneas: nombre y código en Geist Mono; debajo, categoría y ruta atenuadas
- encabezado «Copia nombre y categoría»
- desaparecen el aviso «Se copia de…» y «Quitar la copia»
- el contador ve siempre Nombre, Precio y Categoría

**Deuda de T5:**
- (a) `copiar_de`/`DuplicarActivoBody` siguen en backend, `api.crearActivo` y el mock `web/src/test/catalogo.ts`; `CuerpoAlta` (`web/src/lib/activos.ts:12`) sigue admitiendo `DuplicarActivoBody`. Reducirlo a `CrearActivoBody` haría cumplir el req. 8 en el compilador.
- (b) La marca de copiado del disparador solo se limpia con «registrar otro» u «Otro», y `siguienteUnidad` la conserva (`altaActivo.ts:~283`).
- (c) La copia no se anuncia en `aria-live` aparte; el `role="status"` de `CopiarDeParecido.tsx:95` se monta y desmonta, y algunos lectores podrían no anunciarlo.
- (d) El texto del buscador se conserva al reabrir y tras «registrar otro» (`CopiarDeParecido.tsx:47`).
- (e) Falta probar que varias teclas en 250 ms den una sola petición (`CopiarDeParecido.test.tsx:175`).
- (f) Falta probar copiar y luego reintentar tras un error de red (mismo `id`, sin `copiar_de`).
- (g) Falta probar copiar con «Varias unidades» del admin.
- (h) axe no está instalado.

**Pendiente del humano:**
- teléfono real a 375 px con el teclado abierto (que la lista del buscador no quede tapada) y el orden del Tab en un navegador real
- lector de pantalla real

## T6 — Avisos con `toast` (req. 12–15) — HECHA (aprobada por el reviewer, 2026-11-29)

- **Resultado:**
  - `toast` al crear, al fallar (con «Reintentar» y el mismo `id`) y con la foto (éxito y fallo, con «Reintentar» y el mismo `id` de foto), en la pantalla «Activo creado» y en segundo plano.
  - Visibles a 375 px sin chocar con la barra de acciones.
  - Sin doble anuncio. El designer decide si quedan el `Aviso` en línea y `AvisoRegistrado`.
- **Archivos probables:** `web/src/lib/altaActivo.ts`, `web/src/components/app/FormularioAlta.tsx` (`AvisoRegistrado`), `web/src/routes/admin/RegistrarActivo.tsx`, `web/src/routes/contar/Alta.tsx`, `web/src/components/app/AppShell.tsx` (solo la posición o el margen de `Notificaciones` en el teléfono), `web/src/components/kit/Notificaciones.tsx` (si hace falta una prop), `web/src/routes/AltaActivo.test.tsx`, `web/src/routes/FotosActivo.test.tsx`.
- **Criterio de terminado:**
  - Pruebas rojas y luego verdes con los criterios «D6» de `spec.md`.
  - Sigue verde la prueba del fallo de foto en segundo plano con «Reintentar».
  - El texto de los avisos del contador no lleva precio.
  - Capturas a 375 px de los avisos de éxito, de error y de foto, en las dos altas, con la barra a la vista; y a 1440 px del aviso de éxito.
- **Verificación:** `cd web && npm test -- AltaActivo FotosActivo Notificaciones altaEscritorioKit`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** T5.
- **Agente y revisión:** designer; reviewer.

### Inventario final de T6

> **Estado (2026-11-29):** HECHA y aprobada por el reviewer, sin bloqueantes. Web: 105 archivos / 1707 pruebas en verde; lint y typecheck limpios. `backend/` sin cambios.

**Archivos** (todos en `web/src`):
- `lib/altaActivo.ts`: avisos de éxito y error, «Reintentar», `subirFoto` en lugar de `fotoEnSegundoPlano`/`foto.enviar`, `fotoCreado`, sin `errorGeneral`.
- `components/kit/Notificaciones.tsx`: `posicionMovil`, región «Avisos», «Cerrar aviso».
- `components/app/AppShell.tsx`: `posicionMovil="top-center"`.
- `components/kit/Aviso.tsx` y `components/app/CampoFoto.tsx`: `anunciar`.
- `components/app/FormularioAlta.tsx`: `AvisoRegistrado` sin role vivo; `#codigo-estado` en `off` tras un 409.
- `routes/admin/RegistrarActivo.tsx` y `routes/contar/Alta.tsx`: sin `Aviso` en línea «No se guardó».
- Pruebas: `AltaActivo`, `FotosActivo`, `Notificaciones` y `altaEscritorioKit`.

**Decisiones del designer:**
- Se quita el `Aviso` en línea «No se guardó».
- `AvisoRegistrado`, «Activo creado», el estado de la foto y «Ese código ya está registrado» se quedan sin anunciarse.
- «Subiendo la foto…» sí se anuncia.
- Solo la región de sonner anuncia.
- En el teléfono los avisos de /app van arriba al centro, como en /contar.
- Un error con «Reintentar» o una foto fallida no se cierran solos; los demás duran 8 s.
- Cada intento abre un aviso con id propio, porque sonner no vuelve a mostrar un id ya cerrado.

**Para docs/08 (humano):**
1. Los avisos de /app en el teléfono van arriba al centro.
2. Textos de los avisos del alta: «Activo creado: <nombre> · <código>», más «El formulario está listo para el siguiente sticker.» tras «registrar otro» o «Varias unidades»; «No se guardó: <mensaje>» con «Reintentar» y la X si es de red o 5xx; «Foto guardada: …»; «La foto de … no se subió. <motivo>», persistente.
3. Las altas ya no muestran el `Aviso` en línea «No se guardó».
4. `Aviso` y `EstadoFoto` aceptan `anunciar={false}`.
5. La región se llama «Avisos» y el botón «Cerrar aviso».

**Deuda de T6:**
- (a) **RESUELTA en T10 (Cambio C1, 2026-11-30): «Reintentar» reenvía el cuerpo del intento que falló.** Antes: «Reintentar» del alta (`altaActivo.ts:211` y `235`) revalida y envía el formulario tal como está, no el cuerpo del intento que falló. Siempre usa el mismo id, así que no duplica; era igual con el botón en línea de antes. Efectos:
  - Si el primer POST sí llegó y el usuario cambió nombre o precio sin tocar el código, el servidor devuelve lo guardado y la edición se pierde sin aviso.
  - Si cambió el código, todos los reintentos fallan con «Ese identificador ya se usó para otro activo.» hasta salir de la pantalla.
  - Falta decidir si reenvía el cuerpo original.
- (b) **RESUELTA en T10 (Cambio C1, 2026-11-30).** `RegistrarActivo.tsx:117-121`: `ultimoEnvio` conserva el `alCrear` del primer intento. Si se cambia «Varias unidades» entre el fallo y «Reintentar», se aplica el comportamiento anterior.
- (c) `AppShell.tsx:393`: en el teléfono, un aviso persistente tapa el menú y el avatar de la cabecera de /app hasta que se cierra. La X de sonner mide unos 20 px.
- (d) `altaActivo.ts:92`: el `Map` `avisosDeFoto` guarda una entrada por cada foto fallida que nunca se reintentó.
- (e) `altaActivo.ts:316`: `reintentarFoto`/`subirFoto` no tienen guarda `enVuelo`; alcanza con la idempotencia del servidor.
- (f) `useFotoPendiente.enviar` y su estado ya no se usan en el alta.
- (g) Faltan pruebas de:
  - «Reintentar» después de editar;
  - aviso de foto persistente con temporizadores simulados;
  - 404 y `solicitud_invalida` sin «Reintentar»;
  - doble toque a «Reintentar».
- (h) Al salir de la pantalla se cierra el aviso de error del alta; los de foto siguen, a propósito.
- (i) axe no está instalado.

**Pendiente del humano:**
- Probar en un teléfono real: iOS con el teclado abierto y el aviso arriba, y otras pantallas de /app con avisos arriba.
- Probar con un lector de pantalla real: el anuncio de sonner y el cambio de `aria-live` a `off`.

## T7 — «No aplica» al mostrar: ficha, edición y Excel de la lista (req. 16–18) — HECHA (aprobada por el reviewer, el domain-guardian y el security-reviewer, 2026-11-30)

- **Resultado:**
  - En la ficha, «No aplica» en Serial, Marca y Modelo vacíos, para los dos roles; Subtipo sigue con «—».
  - En `EditarActivo`, `placeholder` «No aplica» en los tres, sin espejo del subtipo.
  - En `backend/app/activos/exportar.py`, «No aplica» en las celdas de Serial, Marca y Modelo con `NULL` o solo espacios; Subtipo y Fecha siguen vacías.
  - El informe de sesión (`backend/app/conteo/exportar.py`) no se toca.
- **Archivos probables:** `backend/app/activos/exportar.py`, `backend/tests/test_activos_exportar.py`, `web/src/routes/admin/FichaActivo.tsx`, `web/src/routes/admin/FichaActivo.test.tsx`, `web/src/components/app/EditarActivo.tsx`, `web/src/routes/admin/activosContador.test.tsx`.
- **Criterio de terminado:**
  - Pruebas rojas y luego verdes con los criterios «D1 al mostrar» de `spec.md`.
  - El contador en exportar sigue en `403`. Cabeceras, tope de 5.000 y texto del `413` sin cambios.
  - Siguen verdes, sin tocarlas, las pruebas de exportación del informe; los fallos preexistentes de huella siguen como estaban.
  - ruff limpio.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_activos_exportar.py` y la suite de exportación del informe (`pytest -q -k "exportar or xlsx"`), `uv run ruff check .`; `cd web && npm test -- FichaActivo activosContador activosKit EditarActivo`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** T4 (la constante `NO_APLICA`).
- **Agente y revisión:** implementer (toca backend y el Excel); reviewer + domain-guardian («No aplica» solo en presentación, `NULL` en la base, informe congelado intacto) + security-reviewer (exportación: rol, tenant y que la celda nueva no abra una fórmula ni filtre datos).

### Inventario final de T7

> **Estado (2026-11-30):** HECHA y aprobada por el reviewer, el domain-guardian y el security-reviewer, sin bloqueantes.

**Archivos:**
- `backend/app/activos/exportar.py`: `NO_APLICA`; `_o_no_aplica` solo en Serial, Marca y Modelo.
- `backend/tests/test_activos_exportar.py`: 3 pruebas nuevas y 4 ajustadas por el req. 16; la de huella admite tipo `s` solo en la columna F, con igualdad exacta.
- `web/src/routes/admin/FichaActivo.tsx` (`siHayTexto`; Serial en fuente de código solo con valor real; Subtipo de solo espacios → «—») y `FichaActivo.test.tsx`.
- `web/src/components/app/EditarActivo.tsx`: `placeholder` «No aplica» en Serial, Marca y Modelo.
- `web/src/routes/admin/activosContador.test.tsx`.

**Capturas** `t7-*` (ignoradas por git): las fichas de admin a 375 y 1440 px, la del contador a 375 px y la edición a 375 px.

**Deuda de T7:**
- (a) En la edición, el `placeholder` del Serial se ve en monoespaciada porque el campo lo es; Marca y Modelo, en normal. Si se quiere uniforme, `placeholder:font-sans`; lo decide el designer.
- (b) **PREGUNTA ABIERTA AL HUMANO**, la misma que T4 (f): un «No aplica» escrito a mano en alta o edición se guarda como texto. Se ve igual que `NULL`, pero en la base es distinto. Convertirlo a `NULL` en el servidor (`_texto_opcional`) sería una regla nueva, vía `/sdd-change`.
- (c) Cuando la plantilla A tenga texto en F8, quitar la excepción de la columna F en la prueba de huella (`test_activos_exportar.py:958`).
- (d) La protección contra fórmulas depende de `write_string` y `strings_to_formulas=False`, sin prefijo de escape. Basta en xlsx; hay que revisarla si un día se exporta a CSV.
- (e) Falta probarla en Excel real.
- (f) axe no está instalado.

**Pendiente del humano:** abrir el Excel de la lista en Excel real y ver la ficha en un teléfono real.

## T8 — Comodidad en el teléfono, medición y revisión del conteo (req. 19–23) — HECHA (aprobada por el reviewer en segunda revisión, 2026-11-30)

> **Estado (2026-11-30):** HECHA y aprobada por el reviewer en segunda revisión, sin bloqueantes. Web: 106 archivos / 1749 pruebas en verde; lint y typecheck limpios. `backend/` sin cambios. El inventario final está al pie de esta tarea.

- **Resultado:**
  - En la versión de teléfono de las dos altas, Enter pasa al siguiente campo del recorrido y no guarda; en el último, cierra el teclado. Cada campo de texto lleva `enterkeyhint`.
  - En escritorio, el teclado de la spec 015 no cambia.
  - El precio conserva `inputMode="decimal"`.
  - «Guardar activo» queda fijo abajo en `/app/activos/nuevo` a 375 px, como en `/contar/nuevo`, con el comportamiento con teclado que elija el designer.
  - El designer mide un alta propia a 375 px en navegador y la anota.
  - El designer recorre `/contar/**` a 375 px y anota abajo los hallazgos (pantalla, problema, propuesta de `/sdd-change`, captura), sin cambiar código del conteo fuera del alta.
- **Archivos probables:** `web/src/lib/altaActivo.ts` (`teclasDelAlta`), `web/src/components/app/FormularioAlta.tsx`, `web/src/routes/admin/RegistrarActivo.tsx`, `web/src/routes/contar/Alta.tsx`, `web/src/components/kit/Panel.tsx` (solo si el pie fijo se resuelve en el kit), `web/src/routes/AltaActivo.test.tsx`, `web/src/routes/contar/altaEscritorioKit.test.tsx`. Capturas del conteo en `specs/022-alta-rapida-telefono/capturas/conteo/`.
- **Criterio de terminado:**
  - Pruebas rojas y luego verdes con los criterios «D7» de `spec.md`.
  - Siguen verdes las pruebas de teclado de escritorio (`altaEscritorioKit.test.tsx`, `activosKit.test.tsx`).
  - Capturas a 375 × 667 px con «Guardar activo» a la vista arriba, en medio y al final del formulario, en las dos altas.
  - La lista de hallazgos del conteo queda en esta tarea.
- **Verificación:** `cd web && npm test -- AltaActivo altaEscritorioKit activosKit Panel`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** T6.
- **Agente y revisión:** designer; reviewer.
- **Pendiente del humano (cierre de la spec):**
  - medir 5 altas seguidas con «Guardar y registrar otro» en un teléfono real (req. 22) y anotar aquí la mediana; de paso, comprobar que el precio abre el teclado numérico (req. 19);
  - probar la barra fija con el teclado abierto en iPhone y en Android;
  - decidir qué hallazgos del conteo pasan a `/sdd-change`.

### Medición del designer (req. 22)

> Referencia, no la medición C4: C4 la hace el humano en un teléfono real y se anota en «Pendiente del humano». Chromium (Playwright) a 375 px, API simulada con 150 ms por petición, desde el código en el campo hasta el toast «Activo creado», con categoría y ubicación conservadas, 5 altas seguidas con «Guardar y registrar otro» (2026-11-30).

| Escenario | Alta | Rango (5 altas) | Mediana |
|---|---|---|---|
| Sin pausas | `/app/activos/nuevo` | 0,7–0,9 s | 0,8 s |
| Sin pausas | `/contar/nuevo` | 0,7–0,9 s | 0,8 s |
| Persona lenta simulada (300 ms por tecla, 800 ms antes de cada toque) | `/app/activos/nuevo` | 9,8–11,5 s | 10,8 s |
| Persona lenta simulada (300 ms por tecla, 800 ms antes de cada toque) | `/contar/nuevo` | 9,8–11,4 s | 10,7 s |

En los dos escenarios queda por debajo de la meta de 30 s; el tiempo lo pone quien teclea, no la pantalla.

**Deuda de T8:**
- (a) La prop `pieFijo` de `Panel` ya no se usa en ningún sitio: decidir si se retira.
- (b) Falta probar en un teléfono real: `visualViewport`, Gboard con composición y el `enterkeyhint` real.
- (c) Enter en Precio pone el foco en Categoría sin abrir la lista; abrirla requeriría un `Select` controlado.
- (d) axe no está instalado.
- (e) La medición del req. 22 se hizo en un navegador simulado.
- (f) Safari confirma el IME con un keydown de Enter con `isComposing=false` (keyCode 229): podría pasar de campo al confirmar una composición.
- (g) En Android con `interactive-widget=resizes-content` la barra nunca se oculta; hoy `index.html` no lo declara.
- (h) `invisible` saca la barra del orden de Tab y del árbol de accesibilidad mientras el teclado está abierto: falta probarlo con TalkBack o VoiceOver.
- (i) `pistaEnter` (`altaActivo.ts:441`) devuelve `done` para un campo que no está en el recorrido.
- (j) Ninguna prueba automática comprueba que la barra ocupa menos de un tercio de la pantalla.

### Hallazgos de la revisión del conteo (T8, req. 23)

> Recorrido a 375 × 667 en Chromium (Playwright), rol contador, sesión abierta, API simulada con datos sintéticos (2026-11-30). Capturas en `capturas/conteo/` (ignoradas por git). Cada uno es una propuesta de `/sdd-change`. **Estado (2026-12-06):** H1–H3 hechos (C1, T11–T14). H5, H6 y H7 hechos (cambio C2: T17 738808a, T18 a7a4c30; docs en T19). H4 y H8: mejoras futuras (ver «Mejoras futuras» al final).

| # | Pantalla | Problema (usuario con poca paciencia) | Propuesta de `/sdd-change` | Captura |
|---|---|---|---|---|
| H1 | Escribir | Un código incompleto («123» en vez de «000123») da «No encontramos ese código» y la acción principal es «Crear activo con este código». Quien tiene prisa toca la principal y registra un duplicado con otro código. | Antes de ofrecer crear, buscar códigos que terminen en lo escrito o que coincidan sin ceros a la izquierda y mostrar «¿Es 000123 · Silla ergonómica?». Si hay parecidos, «Crear» pasa a secundaria. Toca la regla de códigos: con domain-guardian. | `c-03b-escribir-123.png`, `c-03c-escribir-enter.png` |
| H2 | Escribir | El campo no recibe el foco al abrir: un toque más antes de teclear. Tampoco lleva `autocapitalize="characters"`, como el código del alta. | Foco en el campo al abrir (la pantalla existe para teclear) y `autocapitalize="characters"`. | `c-03-escribir.png` |
| H3 | Verificar | Sin sala elegida, «Confirmar» está deshabilitado y la barra no dice por qué; la explicación queda más arriba, junto al selector. | Dejar «Confirmar» activo y, al tocarlo sin sala, llevar al selector con su error (pieza de ir al primer error, T1), o poner en la barra una nota «Elige dónde estás contando para confirmar». | `c-04-verificar.png` |
| H4 | Verificar | La sala se puede elegir con un toque solo desde el selector. En el caso más común (el activo está donde se espera), ofrecer la ubicación esperada ahorraría abrir la lista. | Un botón «Estoy en Consultorio 1 › Box 2» con la ubicación esperada cuando no hay sala. Es una regla nueva (dónde queda encontrado): la decide el humano. | `c-04-verificar.png` |
| H5 | Verificar | El bloque de foto (≈ 130 px) va antes de «Encontrada en» y «Estado físico»: lo que se decide en cada activo queda casi bajo la barra. | Bajar la foto después de «Estado físico» o mostrarla como una fila compacta con miniatura. | `c-04a-verificar-con-sala.png` |
| H6 | Verificado | Justo tras verificar, el avance de la sala dice «0 de 1 verificados» (el activo que se acaba de verificar no cuenta todavía). Se vio con la API simulada: hay que confirmarlo con la API real. | Si se repite con la API real, actualizar el avance de la sala con la verificación recién guardada (o esperar su recarga antes de pintarlo). | `c-04b-verificado.png` |
| H7 | Inicio y cabecera | Sin sala, la cabecera del conteo dice «Elige dónde estás cont…» (cortado a 375 px) y «Escanear» sigue activo: se escanea primero y la sala se pide después, en Verificar. | Texto corto que quepa («Sin sala») y que sea un enlace al selector; o «Escanear» que pida la sala antes de abrir la cámara. | `c-01-inicio.png`, `c-03-escribir.png` |
| H8 | Pendientes | Las pestañas de ubicación se desplazan a lo ancho y la segunda queda cortada («Consultorio 1 › Box 2 · 1» con desvanecido); con muchas salas, encontrar la propia cuesta. | Empezar en la pestaña de la sala de trabajo (ya lo hace) y llevarla a la vista; o cambiar las pestañas por un selector con los conteos. | `c-05-pendientes.png` |

Sin hallazgo: Historial (una pantalla de consulta con «Volver a escanear»); «Verificado», que vuelve solo a Escanear a los 1,5 s; Escanear sin cámara, que explica el fallo y ofrece «Escribir código» como principal. El recorrido escribir y verificar un código conocido con la sala ya elegida son 3 toques y 6 teclas (0,6 s sin pausas humanas).

### Inventario final de T8

- **Archivos:**
  - `web/src/hooks/use-teclado-abierto.ts` y `.test.ts` (nuevos).
  - `web/src/lib/altaActivo.ts` (`RecorridoAlta`, `recorridoDelTelefono`, `pistaEnter`, `recorrido` en `teclasDelAlta`; todo Enter en el teléfono con `preventDefault`).
  - `web/src/components/app/FormularioAlta.tsx`.
  - `web/src/routes/admin/RegistrarActivo.tsx` (`BarraAccion` en el teléfono, pie del panel solo en md o más).
  - `web/src/routes/contar/Alta.tsx`.
  - `web/src/components/app/CountShell.tsx` (`barraInvisible`).
  - `web/src/routes/AltaActivo.test.tsx`.
  - `web/src/routes/admin/activosKit.test.tsx` (se reescribió a propósito la prueba de la spec 016 T8 sobre `max-md:sticky`).
- **Decisión del designer:** la barra se oculta con `invisible` mientras el teclado está abierto (`visualViewport`, umbral 150 px), conserva su lugar y nunca se oculta sin `visualViewport`.
- **Menor del reviewer:** la prueba de Ctrl+Enter en el teléfono, en `AltaActivo.test.tsx:~1354`, usa el formulario incompleto y ya sobra, porque la de la línea ~1446 lo cubre con el formulario completo.
- **Para docs/08 (humano):**
  - §6.2 y §7.3: en `/app/activos/nuevo`, por debajo de md, las acciones van en `BarraAccion` pegada abajo, como en el conteo.
  - Nuevo patrón: la barra se vuelve invisible con el teclado en pantalla.
  - §7.3: en el teléfono, Enter lleva al siguiente campo, con `enterkeyhint` next/done, y nunca guarda. En escritorio no cambia.

## T9 — Docs (después de T1–T8) — HECHA (aprobada por el reviewer, 2026-11-30)

- **Resultado:**
  - **`docs/03-modelo-datos.md:105`:** `subtipo` pasa a ser el detalle del nombre: texto libre con autocompletado que, en el alta, empieza igual al nombre (spec 022, D2). Los activos anteriores conservan su valor. En `:104`, una nota: marca, modelo y serial vacíos se muestran «No aplica» en la ficha y en el Excel de la lista; en la base son `NULL`.
  - **`docs/05-preguntas-abiertas.md`, P8:** se llena la columna *Decisión*: lista cerrada de categorías (sin cambio) y `subtipo` como detalle del nombre (2026-11-29, spec 022). P-022-1 = (a) y P-022-2 = (a), decididas por el humano el 2026-11-29, en la sección que corresponda.
  - **`docs/07-casos-de-uso-y-modulos.md`:**
    - CU-CAT-02: los opcionales y «No aplica», y el subtipo que sigue al nombre.
    - CU-CAT-03: «Copiar de un parecido» copia nombre y categoría para los dos roles; la ubicación no cambia; los dos escriben el precio; no se copian marca, modelo, subtipo, serial ni precio. Se quita de docs/07 la marca de pregunta abierta sobre el precio del contador al duplicar, que queda sin objeto. Se anota que `POST /activos` con `copiar_de` existe en la API sin pantalla que lo use, y que no hay «Duplicar» en la ficha.
    - CU-CAT-04: las sugerencias de subtipo, las de marca y modelo sin «No aplica» (req. 6a) y la búsqueda de «Copiar» desde 2 caracteres.
    - CU-CAT-05: en la edición no hay espejo y vacío se muestra «No aplica».
    - CU-CAT-01 no cambia.
  - **`docs/08-diseno-visual.md`:**
    - §7.3: el esquema (copiar después del código, «No aplica», barra fija) y los puntos de las líneas 362-365; se sustituye la línea 363.
    - Las filas de `/contar/nuevo` (§6.1, línea 258) y de `/app/activos/nuevo` (§6.2, línea 273).
    - La decisión 14 de §10 (línea 551): resuelta, el contador escribe el precio.
    - §8: avisos con `toast` y la pieza de ir al primer error. Lo que el designer haya cambiado del diseño aprobado.
- **No hace:** no edita `docs/adr/`. No toca `docs/01-alcance-mvp.md`: «duplicar activo para equipos parecidos» (línea 17) sigue siendo cierto. No escribe `MEMORY.md` como si la spec estuviera cerrada: eso lo hace el coordinator al cierre.
- **Archivos probables:** `docs/03-modelo-datos.md`, `docs/05-preguntas-abiertas.md`, `docs/07-casos-de-uso-y-modulos.md`, `docs/08-diseno-visual.md`.
- **Criterio de terminado:** el reviewer comprueba:
  - que cada cambio dice lo que ya está en el código y en `spec.md`;
  - que CU-CAT-05 conserva sus reglas (campos por rol, `If-Match`, 412, P13);
  - que no quedan textos que digan que «Copiar» trae precio, marca, modelo o subtipo, ni que «registrar otro» conserva marca, modelo y subtipo;
  - que el diff no toca `docs/adr/`.
- **Verificación:** lectura del diff de los cuatro documentos contra `spec.md`. Además, una búsqueda que no encuentre restos: `rg -n "Copia nombre, categoría, marca|rellena categoría, nombre, marca|Ej. Video, Computador" docs`. No hay comando de pruebas: no hay código.
- **Dependencia:** T1–T8.
- **Agente y revisión:** implementer; reviewer.

### Inventario final de T9

- **Documentos tocados:** `docs/03-modelo-datos.md`, `docs/05-preguntas-abiertas.md`, `docs/07-casos-de-uso-y-modulos.md` y `docs/08-diseno-visual.md`. Sin cambios en `docs/adr/` ni en `docs/01-alcance-mvp.md`.
- **Fuera de lo pedido, aceptado por el reviewer:** una nota en P13 de `docs/05`: «Copiar de un parecido» ya no copia el precio, así que el pendiente del precio del contador al duplicar queda sin objeto en la web (`copiar_de` sigue en la API sin pantalla); sigue sin decidir el filtro de «altas recientes».
- **Menores del reviewer aplicados (3):**
  1. `docs/08` §8, avisos: «un error sin «Reintentar» dura 8 s; los de éxito, 4 s (por defecto de sonner)», en lugar de «los demás duran 8 s» (`DURA_ERROR` en `web/src/lib/altaActivo.ts`).
  2. `docs/08` §8, avisos: «Cada intento abre un aviso propio y cierra el del intento anterior» (`cerrarAvisoError` y `toast.dismiss(previo)` en `altaActivo.ts`).
  3. `docs/08` §8, «Ir al primer error»: se añade «Escribir el código» del conteo (`routes/contar/Escribir.tsx`), comprobado con búsqueda.
- **No comprobado contra el código (la spec no lo toca):** «Activo creado» / «Verificarlo ahora» de §7.3 y «Ese código ya existe [Abrir activo]» de §8 de `docs/08`.

## Deuda conocida al escribir la spec

- `POST /activos` con `copiar_de` (`datos_de_duplicado`) queda sin quien lo llame en la web. Hay que decidir en otra spec si se usa (por ejemplo, un «Duplicar» en la ficha, como describe CU-CAT-03) o se retira con su contrato.
- `web/src/test/catalogo.ts` sigue atendiendo `copiar_de` en el mock.
- Las sugerencias de subtipo mezclan valores viejos y nuevos hasta que el catálogo se renueve.

## Cambio C1 — «Reintentar» con el intento que falló y hallazgos H1–H3 (2026-11-30)

> **Estado:** escrito por el planner el 2026-11-30. G1–G3 del cambio aprobadas por el humano el 2026-11-30; T10–T13 HECHAS; sigue T14. Requisitos 24–33 en `spec.md`; diseño en `plan.md`, sección «Cambio C1». Una tarea por frente. Las tareas suben de 9 a 15: el tope de 10 vale por entrega y este cambio trae 6 (como el Cambio C1 de la spec 017, T12–T16).
>
> **Orden sugerido:** T10, T11 y T12 no dependen entre sí ni de T13. T14 espera a T13. T15 al final.

### T10 — «Reintentar» reenvía el intento que falló (req. 24–28) — HECHA (aprobada por el reviewer y el domain-guardian, 2026-11-30)

> **Estado (2026-11-30):** HECHA y aprobada por el reviewer (la tarea y el ajuste del req. 27) y por el domain-guardian; su observación sobre el `404` la decidió el humano («No reiniciar el alta»). Web: 106 archivos / 1770 pruebas en verde; lint y typecheck limpios. `backend/` sin cambios. El inventario final está al pie de esta tarea.

- **Resultado:**
  - «Reintentar» reenvía el cuerpo, las opciones (`alCrear`) y la foto del intento que falló, con el mismo `id`, sin leer el formulario.
  - Cambiar el formulario tras el fallo cierra el aviso; el siguiente «Guardar» envía lo nuevo con el mismo `id`.
  - `200` con cambios: camino de éxito con lo guardado y advertencia persistente con los rótulos de los campos no guardados, sin cifras.
  - `400 solicitud_invalida` con otro código: `GET /activos/{id}` y advertencia, error de validación con el mismo `id` (`404`) o aviso de comprobación con «Reintentar».
  - Cierra la pregunta T6 (a) y la deuda T6 (b) y (g) («Reintentar» después de editar y doble toque).
- **Archivos probables:** `web/src/lib/altaActivo.ts`, `web/src/lib/activos.ts` (`useCrearActivo` con `creado`), `web/src/lib/api/cliente.ts` (`crearActivo` con el estado), `web/src/routes/admin/RegistrarActivo.tsx` («Varias unidades» avisa del cambio), `web/src/routes/contar/Alta.tsx` (solo si hace falta pasar la ruta de «Ver activo»), `web/src/test/catalogo.ts` (simular «llegó pero se perdió la respuesta», `200` por `id` repetido, `400` con otro código, `GET /activos/{id}`), `web/src/routes/AltaActivo.test.tsx`.
- **Pruebas primero (fallan antes del cambio):**
  - Fallo de red, cambiar el Nombre y tocar «Reintentar» del aviso: hoy el segundo `POST` lleva el nombre nuevo; la prueba exige el cuerpo idéntico al primero (o, con el req. 25, que el aviso ya no esté).
  - Cambiar un campo tras el fallo: hoy el aviso sigue; la prueba exige que se cierre.
  - `200` con cambios: hoy no hay advertencia y «Activo creado» llega sin aviso; la prueba exige la advertencia con «Nombre» y «Precio» y ninguna cifra, para el admin y el contador.
  - `400 solicitud_invalida` tras cambiar el código: hoy se repite el error sin fin; la prueba exige el `GET /activos/{id}` y la advertencia con «Código», y con `404` el mismo `id` en el siguiente «Guardar».
- **Ajuste del req. 27 (decisión del humano, 2026-11-30, `/sdd-change` sobre el req. 27):** «No reiniciar el alta». El domain-guardian encontró que la web no distingue el `400` de «Ese identificador ya se usó para otro activo.» de un `400` de validación de `datos_de_alta` (los dos son `solicitud_invalida`): si el primer `POST` venció en el cliente pero seguía en el servidor, un `400` de validación seguido de un `GET` `404` antes del COMMIT rotaba el `id` y podían quedar dos activos para una sola unidad física. Ahora, en el `404`, la web muestra el error como cualquier `400` de validación (con «Revisa los datos opcionales.»), sin «Reintentar», con el mismo `id` y conservando los cuerpos fallidos. El `id` solo cambia en `otro`, `registrarOtro` y `siguienteUnidad` (req. 28 sin excepción).
  - «Varias unidades» del intento aplicada en «Reintentar»; foto del intento subida en «Reintentar»; doble toque con un solo `POST`; reintento puro sin advertencia.
- **Criterio de terminado:** criterios «“Reintentar” (req. 24–28)» de `spec.md` en verde; siguen verdes las pruebas de T6 (`AltaActivo`, `FotosActivo`, `Notificaciones`, `altaEscritorioKit`) y `resumenAlta.test.tsx`.
- **Verificación:** `cd web && npm test -- AltaActivo FotosActivo Notificaciones altaEscritorioKit resumenAlta`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** ninguna (T1–T9 hechas).
- **Agente y revisión:** implementer (lógica del hook y del cliente; los textos están en la spec); reviewer + domain-guardian (idempotencia, `id` que no cambia, nada presentado como guardado que no se guardó, precio sin cifras).

**Inventario final de T10:**
- **Archivos:** `web/src/lib/altaActivo.ts`, `web/src/lib/api/cliente.ts`, `web/src/routes/admin/RegistrarActivo.tsx`, `web/src/test/catalogo.ts`, `web/src/routes/AltaActivo.test.tsx`.
- **Decisión del humano (req. 27, 2026-11-30):** «No reiniciar el alta». Con `404` en el `GET /activos/{id}` se muestra el error como cualquier `400` de validación, sin «Reintentar», con el mismo `id` y los cuerpos fallidos; el `id` solo cambia en `otro`, `registrarOtro` y `siguienteUnidad`.
- **Pendiente del humano:** en un teléfono real, perder la respuesta de un `POST` (cortar la red tras enviar) con los dos roles; «Ver activo» del contador a 375 px; comprobar en un navegador real que Radix y el autocompletado no cierren el aviso sin tocar nada.
- **Deuda:** la carrera del `404` solo está simulada; el doble toque se prueba sin aislar `enVuelo`; la advertencia puede avisar de más (unión de diferencias, req. 26; falla hacia lo seguro); el aviso persistente tapa la cabecera de /app en el teléfono (T6 c); T5 (a): `CuerpoAlta` aún admite `DuplicarActivoBody`.
- **Cierra:** la pregunta T6 (a) y la deuda T6 (b).

### T11 — H2: foco y mayúsculas en «Escribir código» (req. 29) — HECHA (aprobada por el reviewer, 2026-11-30)

> **Estado (2026-11-30):** HECHA por el designer y aprobada por el reviewer sin bloqueantes; su observación menor (el comentario de `Escribir.tsx` afirmaba de más sobre FormularioAlta) quedó corregida. Web: 106 archivos / 1773 pruebas en verde; lint y typecheck limpios. `backend/` sin cambios. El inventario final está al pie de esta tarea.

- **Resultado:** al abrir `/contar/escribir` el foco queda en el código, con `autocapitalize="characters"` y `autocorrect="off"`, también con `?estado=error`.
- **Archivos probables:** `web/src/routes/contar/Escribir.tsx`; `web/src/components/kit/Campo.tsx` solo si el designer lo pone por defecto en `tipo="codigo"`; `web/src/routes/contar/conteoKit.test.tsx` (o el archivo de pruebas que cubre `Escribir`).
- **Pruebas primero:** al montar, `document.activeElement` es `#codigo` (hoy es `body`); el campo tiene `autocapitalize="characters"` y `autocorrect="off"` (hoy no los tiene). Igual con `?estado=error`.
- **Criterio de terminado:** criterio H2 de `spec.md` en verde; captura a 375 px en navegador real con el teclado o el foco visible; si cambia `Campo`, las pruebas del kit siguen verdes.
- **Verificación:** `cd web && npm test -- conteoKit Campo`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** ninguna.
- **Agente y revisión:** designer; reviewer.

**Inventario final de T11:**
- **Archivos:** `web/src/routes/contar/Escribir.tsx`, `web/src/routes/contar/conteoKit.test.tsx`. `Campo` sin cambios.
- **Decisión del designer:** no poner `autoCapitalize` ni `autoCorrect` por defecto en `Campo` con `tipo="codigo"`, porque ese tipo lo usan también el Serial, el enlace de invitación y la búsqueda de escritorio; los atributos van solo en `Escribir`.
- **Pendiente del humano:** en iOS Safari y Android Chrome reales, que el teclado se abra al llegar desde «Escribir código» y desde la cámara denegada, y también tras recargar; que salga en mayúsculas y sin autocorrector; que VoiceOver o TalkBack anuncien el alert «Sin acceso a la cámara» con el foco ya en el campo.
- **Deuda:** valorar `aria-describedby` del campo hacia el aviso con `?estado=error`; `autoFocus` vuelve a actuar si `useEsEscritorio` cambia en caliente (se remonta el campo).
- **Para docs/08 §7.1 (lo recoge T15):** «al abrir, el foco está en el código; teclado en mayúsculas y sin autocorrector».

### T12 — H3: «Confirmar» sin sala lleva al selector (req. 30) — HECHA (aprobada por el reviewer, 2026-11-30)

> **Estado (2026-11-30):** HECHA por el designer y aprobada por el reviewer sin bloqueantes; sus tres ajustes de pruebas quedaron hechos (la prueba «con sala elegida» comprueba que no hay selector ni error; el dado de baja se marca antes de `render`; prueba nueva del envío en curso). Web: 106 archivos / 1779 pruebas en verde; lint y typecheck limpios. `backend/` sin cambios. El inventario final está al pie de esta tarea.

- **Resultado:** «Confirmar» activo sin sala; al tocarlo, sin `POST`, la pantalla lleva al selector «¿Dónde estás contando?» con su error (`useIrAlPrimerError`); elegir la sala quita el error.
- **Archivos probables:** `web/src/routes/contar/Verificar.tsx` (`Verificando`), `web/src/components/app/LocationPicker.tsx` (solo si falta pasar `aria-describedby`), `web/src/routes/contar/Verificar.test.tsx`, `web/src/routes/contar/conteoKit.test.tsx`.
- **Pruebas primero:** sin sala, «Confirmar» no está deshabilitado (hoy lo está); tocarlo no hace `POST`, deja el disparador con `aria-invalid="true"` y el foco, y llama a `scrollIntoView` (hoy no se puede tocar); elegir la sala quita el error y «Confirmar» envía con ella. Se ajustan a propósito las pruebas que esperaban el botón deshabilitado.
- **Criterio de terminado:** criterio H3 de `spec.md` en verde; con sala elegida y con un activo dado de baja, la pantalla no cambia; captura a 375 px del error junto al selector con la barra a la vista.
- **Verificación:** `cd web && npm test -- Verificar conteoKit primerError`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** ninguna.
- **Agente y revisión:** designer; reviewer.

**Inventario final de T12:**
- **Archivos:** `web/src/routes/contar/Verificar.tsx`, `web/src/routes/contar/Verificar.test.tsx`. `LocationPicker` y `conteoKit.test.tsx` sin cambios.
- **Pruebas:** se eliminó «sin sala elegida la pide antes de confirmar» (esperaba el botón deshabilitado); la cubren las nuevas del bloque «Confirmar sin sala lleva al selector (022-T12)»: sin sala no envía, marca y enfoca el selector (con desplazamiento suave y con movimiento reducido); elegir la sala quita el error y «Confirmar» envía con ella; sin error el selector solo lleva su ayuda; con sala elegida no hay selector ni error; mientras envía, «Confirmar» queda deshabilitado con «Confirmando…» y un doble toque hace un solo `POST`; un dado de baja sin sala no cambia.
- **Deuda (a):** el conteo de escritorio (`Escritorio.tsx:1160`) sigue con `disabled={!encontrada}`; teléfono y escritorio se comportan distinto. Si el humano los quiere iguales, hace falta un `/sdd-change`.
- **Deuda (b):** con las ubicaciones cargando, el foco no llega al selector; sin prueba.
- **Deuda (c):** sin `:focus-visible` tras un toque; el borde rojo sí marca el campo.
- **Deuda (d):** al elegir la sala, el foco cae en el `body`. Ya pasaba antes.
- **Pendiente del humano:** en iOS Safari y Android Chrome reales, que el desplazamiento no deje el selector bajo la barra fija; que VoiceOver o TalkBack lean el error.
- **Para docs/08 §7.2 (lo recoge T15):** «sin sala, «Confirmar» está activo y lleva al selector con el error «Elige dónde estás contando para confirmar»; la ayuda queda unida al selector con aria-describedby».

### T13 — H1 backend: `GET /activos/codigos-parecidos` (req. 31, 33) — HECHA (aprobada por el reviewer, el domain-guardian y el security-reviewer, 2026-11-30)

> **Estado (2026-11-30):** HECHA por el implementer; aprobada sin bloqueantes por el reviewer, el domain-guardian y el security-reviewer; las pruebas que pidieron quedaron añadidas. Backend: suite completa 3989 pasan, 9 omitidas y los 3 fallos preexistentes conocidos (`test_revisar_conexiones` TLS y los dos `test_huella_coincide_con_la_plantilla_local`); `test_activos_parecidos.py` 32 pruebas; ruff check y format limpios. Web: solo tipos regenerados, sin cambios de suite; typecheck limpio. El inventario final está al pie de esta tarea.

- **Resultado:** ruta de solo lectura, filtrada por tenant, hasta 5 parecidos por las reglas de ceros y de sufijo, en el orden de la spec, sin precio para ningún rol, sin serial ni nombre. Contrato en `backend/openapi.yaml` como en `plan.md`.
- **Archivos probables:** `backend/app/activos/service.py`, `backend/app/activos/routes.py`, `backend/openapi.yaml`, `backend/tests/test_activos_parecidos.py` (nuevo) o `backend/tests/test_activos_busqueda.py`; la prueba de contrato de rutas contra `openapi.yaml`, si existe; `web/src/lib/api/` (tipos regenerados con `npm run api:types`).
- **Pruebas primero:** hoy la ruta no existe (`404`/`405`), así que todas fallan: reglas y orden («0123», «000123», «A-0123» para `codigo=123`; ni «1234» ni «X123Y»); `codigo=000123` encuentra «123»; `codigo=000` sin regla de ceros; tope de 5; `_` literal (`codigo=_1` encuentra «A_1» y no «AB1»); serial «123» y nombre «Silla 123» no aparecen; `400 codigo_invalido`; `401`; aislamiento entre dos tenants para admin y contador; ninguna fila con `precio_compra`.
- **Criterio de terminado:** criterios H1 de backend de `spec.md` en verde; sin SQL de texto (ORM en la `tenant_session`); sin migración.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_activos_parecidos.py tests/test_activos_api.py tests/test_activos_busqueda.py`, `uv run ruff check .`, `uv run ruff format --check .`; `cd web && npm run api:types && npm run typecheck`.
- **Dependencia:** ninguna.
- **Agente y revisión:** implementer; reviewer + domain-guardian (sugerencia y no regla, sin serial, código sin normalizar más) + security-reviewer (endpoint y SQL nuevos: tenant, rol, sin precio, escape del `_`).

**Inventario final de T13:**
- **Archivos:** `backend/app/activos/service.py` (`codigos_parecidos`, ORM en la `tenant_session`), `backend/app/activos/routes.py`, `backend/openapi.yaml` (`GET /activos/codigos-parecidos`, esquema `CodigosParecidos`, `200`/`400 codigo_invalido`/`401`), `backend/tests/test_activos_parecidos.py` (nuevo), `backend/tests/test_openapi.py`, `backend/tests/test_roles.py` (catálogo: admin y contador), `web/src/lib/api/schema.d.ts` (regenerado). Sin migración ni dependencias.
- **Pruebas añadidas por los revisores:** el grupo de ceros va antes del largo (`codigo=314` → «0000000314», «B314»; falla si se quita `grupo` del `order_by`, comprobado y restaurado); el tope de 5 corta entre los dos grupos (`codigo=88`); req. 33 con nombre propio (tras ver los parecidos de «642», con «000642», crear «642» da 201 y cada código resuelve a su activo); ubicaciones de B con los mismos nombres que A no cruzan por el JOIN ni por el padre; un token de plataforma (legítimo e imitando a un admin) da 401.
- **403 `cambio_password_requerido`:** no se declara por ruta; `/activos/por-codigo` y `/activos/sugerencias` tampoco lo hacen. Lo cubre la descripción general de `openapi.yaml` (comprobación central para todo endpoint con `bearerAuth`).
- **Deuda:** (a) collation: el orden alfabético dentro de cada grupo depende de la de la base; `collate("C")` lo fijaría (es de presentación). (b) Sin índice para «termina en»: escaneo por tenant, aceptable con una clínica. (c) Sin límite de tasa propio, igual que `GET /activos`.
- **Duda de dominio para el humano:** la regla de ceros también empareja «0A1» con «A1». Cumple la letra del req. 31; si solo debe valer para códigos numéricos, `/sdd-change`.
- **Resuelta (2026-12-06):** el humano decidió que la regla de ceros vale solo con códigos numéricos. Cambio C2, req. 34, tarea T16.

### T14 — H1 web: «¿Es alguno de estos?» antes de crear (req. 32, 33)

- **Resultado:** cuando el código no existe, la pantalla espera los parecidos; con parecidos, filas tocables que abren el activo y «Crear activo con este código» como acción secundaria; sin parecidos o con error, la pantalla de hoy.
- **Archivos probables:** `web/src/routes/contar/Verificar.tsx` (`PantallaVerificar`), `web/src/lib/activos.ts` (`useCodigosParecidos`), `web/src/lib/api/cliente.ts` (`codigosParecidos`), `web/src/test/catalogo.ts` (mock de la ruta), `web/src/routes/contar/Verificar.test.tsx`.
- **Pruebas primero:** con «000123» en el mock, `/contar/activo/123` muestra «¿Es alguno de estos?» y la fila «000123» (hoy muestra solo «Crear» como principal); tocarla navega a `/contar/activo/000123`; «Crear activo con este código» existe y no tiene la variante principal; mientras cargan los parecidos no aparece «Crear»; sin parecidos y con error de la consulta, la pantalla de hoy; para el contador, el DOM no tiene precio.
- **Criterio de terminado:** criterios H1 de web de `spec.md` en verde; capturas a 375 px con parecidos (uno de ellos dado de baja) y sin ellos, en navegador real, con la barra a la vista.
- **Verificación:** `cd web && npm test -- Verificar conteoKit maquetas`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** T13.
- **Agente y revisión:** designer; reviewer + domain-guardian («Crear» sigue disponible y nada bloquea; sin serial; sin precio).

> **Estado (2026-12-05):** hecha por el designer; **en develop (b8b7827)**, con revisión del reviewer y del domain-guardian aprobada.

**Inventario de T14 (pendiente de revisión):**
- **Archivos:** `web/src/routes/contar/Verificar.tsx` (`ListaParecidos`, rama «no existe» de `PantallaVerificar`), `web/src/components/app/MensajeConteo.tsx` (`CodigoNoEncontrado`: `titulo` opcional e `icono` opcional), `web/src/lib/activos.ts` (`useCodigosParecidos`, tipo `CodigoParecido`), `web/src/lib/api/cliente.ts` (`api.codigosParecidos`), `web/src/test/catalogo.ts` (doble de `GET /api/activos/codigos-parecidos`), `web/src/routes/contar/Verificar.test.tsx` (14 pruebas nuevas). Sin dependencias, sin backend, sin `docs/`.
- **Pruebas primero:** las 11 pruebas que dependen del cambio fallaron antes de implementarlo (las de «sin parecidos», «consulta en error» y «un código existente no pide parecidos» ya pasaban: son la pantalla de hoy).
- **Decisiones de diseño (req. 32 dejaba al designer la principal y «Escribir otro»):**
  - Con parecidos **no hay botón cobalto**: lo principal son las filas, en el contenido. En la barra, «Crear activo con este código» ocupa el lugar de la acción (56 px) con la variante `secundario` y «Escribir otro» pasa a `fantasma` encima. Orden visual y de Tab: filas → «Escribir otro» → «Crear».
  - El título de la página (h1) pasa a ser «¿Es alguno de estos?», sin el ícono de «No encontramos ese código», para que la lista quede a la vista sobre la barra (a 375 × 667, tres parecidos caben sin desplazar). Texto: «El sticker <código> no está registrado en esta clínica. Si es uno de estos, tócalo para abrirlo; si no, créalo como nuevo.» El código escrito se muestra tal cual.
  - Fila (enlace, alto mínimo de fila, flecha a la derecha): código en Geist Mono y nombre en la primera línea (si no caben, el nombre baja a otra línea y se corta con puntos suspensivos; un código largo parte en varias líneas), ruta de la ubicación atenuada debajo, y la insignia «Dado de baja» del kit (`EstadoActivoBadge`) cuando aplica. «En reparación» no se marca (la spec solo pide «Dado de baja»). Lista con `aria-label` «Códigos parecidos».
  - Carga: el mismo `Estado.Cargando` «Buscando el código», sin barra de acción, hasta que llegan los parecidos.
  - Sin parecidos o con la consulta en error (`500`, red o `400 codigo_invalido`): la pantalla anterior sin cambios, sin aviso de error y sin reintento (`retry: false`).
  - Clave de consulta `['activos', 'parecidos', <código>]`: como los demás hooks de `activos.ts`, no lleva el tenant en la clave (la caché se vacía al cambiar de persona o clínica en `lib/sesion.ts`); se invalida con el resto de `CLAVE_ACTIVOS` al crear.
- **Navegador real (Chromium de Playwright, API simulada con datos sintéticos, arnés fuera del repo y borrado):** capturas `t14-*` en `capturas/` (ignoradas por git): `t14-375-parecidos`, `t14-375-parecidos-cinco` (+ `-final`, con el desplazamiento al final), `t14-375-sin-parecidos`, `t14-375-consulta-en-error`, `t14-375-buscando`, `t14-375-parecidos-foco-fila`, `t14-375-parecidos-admin`, `t14-320-parecidos-cinco` (+ `-final`), `t14-768-tactil-parecidos`, `t14-1440-tactil-parecidos`, `t14-1440-tactil-sin-parecidos`. Medido: sin desborde horizontal a 320, 375, 768 y 1440 px; filas de 64 a 144 px de alto; botones de la barra de 48 y 56 px; al final del desplazamiento la última fila termina 17 px por encima de la barra. Consola: solo el `404` esperado de `por-codigo` (y el `500` provocado en el caso de error).
- **Escritorio:** a 1440 px con ratón (`(min-width: 1024px) and (pointer: fine)`) esta ruta la sustituye el conteo de escritorio (`Escritorio.tsx`), que **no** muestra parecidos (deuda del cambio, sin tocar). Las capturas a 768 y 1440 px son con puntero táctil, donde sí se ve esta pantalla.
- **No verificado:** lector de pantalla real (VoiceOver, TalkBack), teléfono real (iOS Safari, Android Chrome), axe (no está instalado), ni contra el backend real (solo el doble; la ruta real tiene sus pruebas en T13).
- **Para docs/08 (lo recoge T15):** §7.3 «Sticker NO encontrado» (y la mención de §7.1): «si el código no existe y hay códigos parecidos, la pantalla pregunta «¿Es alguno de estos?» (sin ícono) con una lista de hasta 5 filas enlazadas: código en Geist Mono y nombre, ruta de la ubicación atenuada e insignia «Dado de baja» si aplica; sin precio. En la barra no hay botón cobalto: «Crear activo con este código» va en `secundario` de 56 px y «Escribir otro» en `fantasma` encima. Sin parecidos o si la consulta falla, la pantalla de antes («Crear» cobalto, «Escribir otro» `secundario`)». Es una excepción a «una acción principal cobalto por pantalla»: aquí la acción principal son las filas. No cambia tokens, tipografía ni componentes del kit.
- **Deuda:** (a) el doble ordena por código de unidad UTF-16; el servidor, por la collation de la base (deuda (a) de T13). (b) Con códigos de un carácter las 5 filas pueden no incluir el parecido real (riesgo aceptado en `spec.md`). (c) El conteo de escritorio y las altas siguen sin parecidos (deuda del cambio).

### T15 — Docs del cambio (después de T10–T14)

- **Resultado:**
  - **`docs/07-casos-de-uso-y-modulos.md`:** CU-CAT-01, paso 3b (no existe → primero «¿Es alguno de estos?» con códigos parecidos; «Crear» secundaria si los hay); CU-VER-05, paso 3 (igual); CU-VER-01 (sin sala, «Confirmar» lleva al selector); CU-CAT-02, alternos (fallo de red: «Reintentar» reenvía el intento; cambio tras el fallo; advertencia si ya se había guardado).
  - **`docs/08-diseno-visual.md`:** §7.1 (Escribir con foco y mayúsculas; «No encontramos ese código» con parecidos), §7.2 (Verificar: «Confirmar» activo que lleva al selector; añadir Verificar a la lista de «Ir al primer error» de §8) y §8, avisos (advertencia persistente del req. 26 con «Ver activo»; «Reintentar» reenvía el intento).
  - `docs/03` no cambia (sin esquema). `docs/02` solo si enumera los endpoints de activos.
- **No hace:** no edita `docs/adr/` ni `docs/01-alcance-mvp.md`; no escribe `MEMORY.md` como si el cambio estuviera cerrado.
- **Archivos probables:** `docs/07-casos-de-uso-y-modulos.md`, `docs/08-diseno-visual.md`.
- **Criterio de terminado:** el reviewer comprueba que cada texto dice lo que hace el código y la spec; que no queda «Crear activo con este código» como única salida en CU-CAT-01 ni en CU-VER-05; que ningún texto dice que «123» y «000123» son el mismo código; que el diff no toca `docs/adr/`.
- **Verificación:** lectura del diff contra `spec.md`; `rg -n "codigos-parecidos|¿Es alguno de estos\?" docs` encuentra las entradas nuevas. Sin comando de pruebas: no hay código.
- **Dependencia:** T10–T14.
- **Agente y revisión:** implementer; reviewer.

> **Estado (2026-12-05):** hecha por el implementer, **sin commit**; pendiente de la revisión del reviewer. El cambio C1 **no** queda cerrado: sigue «Pendiente del humano (C1)» y la duda «0A1»/«A1» de T13.

**Inventario de T15 (pendiente de revisión):**
- **Ajustes del reviewer aplicados (2026-12-05, modo commit):** la errata de «Guardando…» en docs/08 §7.2 se corrigió a «Confirmando…» (el código usa `textoCargando="Confirmando…"` en `Verificar.tsx:313` y `Escritorio.tsx:1160`); y la frase de `Campo tipo="codigo"` en §7.1 se precisó (`spellCheck={false}` ya viene en `Campo.tsx:224`).
- **Archivos:** `docs/07-casos-de-uso-y-modulos.md`, `docs/08-diseno-visual.md`, este `tasks.md`. `docs/02` no enumera los endpoints de activos (solo cita `PATCH /activos/{id}` de pasada): no cambia. `docs/03`, `docs/01-alcance-mvp.md` y `docs/adr/` sin cambios. Sin enlaces markdown nuevos.
- **docs/07:** CU-CAT-01 paso 3b (parecidos antes de crear, «Buscando el código» mientras llegan, «Crear» secundaria con parecidos y principal sin ellos o si la consulta falla) y sus reglas (sugerencia del servidor, solo por código, sin serial ni nombre, «123» y «000123» distintos; escritorio y altas sin parecidos, deuda); CU-VER-05 (foco y mayúsculas al abrir; paso 3 igual que CU-CAT-01; alterno de código incompleto); CU-VER-01 alterno sin sala («Confirmar» lleva al selector con «Elige dónde estás contando para confirmar»; en escritorio sigue deshabilitado, deuda (a) de T12); CU-CAT-02 alternos (req. 24–28).
- **docs/08:** §7.1 (dos viñetas: «Escribir código» con foco, mayúsculas y sin autocorrector; «No encontramos ese código» con parecidos); §7.2 (viñeta «Sin sala elegida»); §7.3 (bloque nuevo «Antes del alta» con boceto de las dos variantes y la excepción justificada a «una acción principal cobalto por pantalla»; el boceto abrevia «Crear activo con este código»); §8 (fila «Ficha / verificar», fila del alta, viñetas «Reintentar» reenvía el intento y advertencia persistente con «Ver activo»; Verificar añadido a «Ir al primer error»).
- **Comprobado contra el código:** `routes/contar/Verificar.tsx` (`PantallaVerificar`, `ListaParecidos`, `Verificando`), `routes/contar/Escribir.tsx`, `lib/altaActivo.ts` (textos de la advertencia y de «No se pudo comprobar…», rótulos), `Escritorio.tsx:1160` (`disabled={!encontrada}`); ninguna de las altas ni `Escritorio.tsx` usa `useCodigosParecidos`.
- **Observación sin tocar:** §7.2 dice que «Confirmar» pasa a «Guardando…»; el código muestra «Confirmando…» (la viñeta nueva lo dice bien). Corregirlo queda para quien lo decida.
- **Pruebas:** ninguna prueba lee `docs/`; sin código, sin comando de pruebas.

### Pendiente del humano (C1)

- Aprobar G1–G3 del cambio.
- En un teléfono real: «Escribir código» abre el teclado en mayúsculas (iOS y Android); la advertencia persistente del req. 26 se ve y se cierra; «¿Es alguno de estos?» con un sticker real incompleto.
- Lector de pantalla real en «Confirmar» sin sala y en la advertencia.

### Deuda conocida del cambio C1

- Parecidos en el campo del código de las altas (`/contar/nuevo`, `/app/activos/nuevo`) y en el conteo de escritorio (`routes/contar/Escritorio.tsx`): fuera de este cambio.
- H5, H6 y H7: pasan al cambio C2 (T17 y T18). H4 y H8 siguen como propuestas en «Hallazgos de la revisión del conteo» (ver «Mejoras futuras» al final).
- El sufijo no usa índice (ver «Riesgos del cambio» en `spec.md`).
- Deuda T6 (c), (d), (e), (f), (h) e (i): sin cambio.

## Cambio C2 — Regla de ceros solo numérica y hallazgos H5–H7 (2026-12-06, `/sdd-change`)

Cuatro tareas, cada una de un día como máximo, con las pruebas primero. Requisitos 34–37 en `spec.md`; diseño en `plan.md`, «Cambio C2». T16, T17 y T18 son independientes entre sí; T19 va al final. T17 y T18 no se agrupan con T16 (dominio y SQL). T17 agrupa H5 y H6 porque cumplen el criterio de `/feature` (mismo archivo de pantalla, `Verificar.tsx` y su prueba, sin dominio ni esquema). T18 queda aparte: toca el shell y varias pantallas (más de 3 archivos).

### T16 — Regla de ceros solo para códigos numéricos (req. 34)

- **Resultado:** `GET /activos/codigos-parecidos` aplica «sin ceros a la izquierda» solo si el texto son solo dígitos `0-9`; con cualquier otro carácter vale solo «termina en». El doble de la web sigue la misma regla.
- **Archivos probables:** `backend/app/activos/service.py` (`codigos_parecidos`), `backend/tests/test_activos_parecidos.py`, `backend/openapi.yaml` (descripciones de `GET /activos/codigos-parecidos`, ~847 y ~859; sin cambio de esquema), `web/src/test/catalogo.ts` (doble, ~320-334), `web/src/routes/contar/Verificar.test.tsx` (casos contra el doble). Sin migración ni dependencias; `schema.d.ts` solo se regenera si cambian los comentarios del contrato (`npm run api:types`).
- **Pruebas primero:** con «000123», «0123», «0A1», «A1» y «A-0123»: `codigo=123` → «0123», «000123», «A-0123» (no «0A1» ni «A1»); `codigo=0A1` → solo «0A1» (hoy devuelve también «A1»: la prueba falla); `codigo=A1` → «A1», «0A1» (por sufijo, el más corto primero); con «123» guardado, `codigo=000123` lo encuentra; `codigo=000` sin regla de ceros; las pruebas de T13 siguen verdes (orden por grupo, tope de 5, `_` literal, sin serial ni nombre, `400`/`401`, ninguna clave `precio_compra`); aislamiento: un «000123» o «0A1» del tenant B no aparece para el tenant A, admin ni contador. En la web, el mismo caso `0A1`/`A1` contra el doble.
- **Criterio de terminado:** criterios de backend y de doble del cambio C2 en verde; sin SQL de texto; consulta en la `tenant_session`; el orden y los demás criterios de T13 intactos.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_activos_parecidos.py tests/test_openapi.py tests/test_roles.py`, `uv run ruff check .`, `uv run ruff format --check .`; `cd web && npm test -- Verificar`, `npm run typecheck`.
- **Dependencia:** ninguna.
- **Agente y revisión:** implementer; reviewer + **security-reviewer (obligatorio: cambia una consulta SQL sobre `activo`; confirma tenant, rol y ausencia de precio)**. `domain-guardian` no aplica: la regla ya era una sugerencia (req. 33) y el cambio solo la acota; es opcional si el reviewer ve duda sobre código/serial.
- **Resultado (2026-12-06, implementer, sin commit; pendiente de reviewer y security-reviewer):** `codigos_parecidos` calcula `sin_ceros` solo si el texto normalizado son solo `0-9` (comparación explícita, no `str.isdigit`, que acepta dígitos Unicode); si no, solo «termina en». Misma consulta, misma `tenant_session`, sin SQL de texto. Pruebas primero: 9 nuevas en `test_activos_parecidos.py` (datos A: «0A1», «A1», «135», «000135»; B: «0A1»); antes del cambio fallaban 2 (`codigo=0A1` devolvía «A1» y «0A1», admin y contador), después 43/43. «Con 123 guardado, 000123 lo encuentra» se probó con el par «135»/«000135» (añadir «123» a A cambiaría las pruebas de T13 con `codigo=123`). Doble `web/src/test/catalogo.ts` con la misma regla y caso nuevo en `Verificar.test.tsx` (falló antes, pasa después). `openapi.yaml` (summary y descripción del 200) y `schema.d.ts` regenerado (solo comentarios). Verificación: backend `test_activo*.py` + `test_openapi.py` + `test_roles.py` 503 pasan; ruff check y format --check limpios; web `npm test` 113 archivos / 1992 pasan, 62 omitidas; lint y typecheck limpios.

### T17 — Verificar: foto después de «Estado físico» (H5) y avance sin cifras viejas (H6) (req. 35, 36)

- **Resultado:** (H5) en Verificar, con el activo sin dar de baja, el bloque de foto va después de «Estado físico» y su nota; (H6) «Verificado» no muestra el avance anterior a la verificación guardada.
- **Archivos probables:** `web/src/routes/contar/Verificar.tsx`, `web/src/routes/contar/Verificar.test.tsx`; si H6 se corrige en el hook, `web/src/lib/sesiones.ts` (`useVerificar`) o `useDetalleSesion` (máximo 3 archivos; si crece, se parte en dos tareas).
- **Pruebas primero:** (H5) el orden del DOM: `FotoActivo` después de «Estado físico» con y sin sala; con dado de baja, sin cambio. (H6) primero **confirmar el error**: con el detalle en caché («0 de 1») y la relectura diferida, tras guardar la pantalla muestra «0 de 1» (la prueba falla); luego pasa con: no muestra «0 de 1» y muestra «1 de 1» al llegar la relectura; con la relectura en error no hay fila. Además, **con la API real** (backend local, datos sintéticos) el designer anota si la ventana se ve y cuánto dura; si con la API real no se reproduce de ningún modo, lo informa al coordinator antes de cambiar nada y se queda solo con la parte de la prueba que lo cubre.
- **Criterio de terminado:** criterios H5 y H6 de `spec.md` en verde; capturas a 375 px en navegador real (Verificar con y sin sala, con la barra a la vista; «Verificado» con el avance correcto) y a 1440 px con puntero táctil; sin desborde horizontal; consola limpia; el `designer` anota en esta tarea lo que cambia respecto de `docs/08` (§7.2).
- **Verificación:** `cd web && npm test -- Verificar conteoKit maquetas`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** ninguna.
- **Agente y revisión:** designer; reviewer. No aplican `security-reviewer` ni `domain-guardian` (sin SQL, auth, roles, precios ni regla nueva).
- **Resultado (2026-12-06, designer, sin commit; pendiente del reviewer):** dos archivos, `web/src/routes/contar/Verificar.tsx` y `Verificar.test.tsx` (`sesiones.ts` sin tocar).
  - **H5:** `FotoActivo` va después de «Estado físico» y la nota, antes de «Ver historial del activo»; con un dado de baja sigue bajo la tarjeta, antes del aviso y sin editar. Sin componente nuevo. A 375 × 667 con sala: «Estado físico» sube de 473 a 327 px y la nota de 573 a 427 px (antes la nota quedaba bajo la barra, que empieza en ~530 px con «Está en otra ubicación»); la foto empieza en 491 px y se alcanza desplazando. Sin sala: «Estado físico» en 369 px y nota en 469 px.
  - **H6 confirmado con la API real** (base `assetcontrol_e2e`, datos sintéticos, navegación dentro de la SPA desde el Inicio para que el detalle esté en caché): antes del cambio «Verificado» mostró «0 de 1 verificados» ~44 ms en red local y ~740 ms con la relectura retrasada 700 ms (y «1 de 3» antes de «2 de 3» a 1440 px). Si se entra con recarga (`goto`), no hay caché y no se ve. Arreglo en `Guardado`: la fila solo se pinta con `detalle.isSuccess && !detalle.isFetching`; mientras relee hay un hueco del mismo alto (ruta de la ubicación, «Actualizando el avance…» y una barra `Esqueleto`, `data-avance="releyendo"`) para que el botón de foto no salte; con la relectura en error no hay fila ni hueco. Sin actualización optimista. Después del cambio: hueco y luego «1 de 1», nunca «0 de 1».
  - **Pruebas primero:** 6 nuevas (3 de H5: con sala, sin sala, dado de baja; 3 de H6: relectura lenta, relectura en error, sin caché). Antes del cambio fallaban 4 (las dos de orden y las dos de H6 con caché). `npm test -- Verificar conteoKit maquetas` 85 pasan; `npm test` 113 archivos / 1998 pasan, 62 omitidas (dos pasadas; en una primera pasada, con el arnés temporal aún en `e2e/`, falló 1 prueba que no se identificó ni se repitió); lint y typecheck limpios.
  - **Navegador real** (Chromium de Playwright contra la API real de e2e; arnés temporal borrado): capturas `t17-*` en `capturas/` (ignoradas por git): `t17-375-verificar-sin-sala`, `t17-375-verificar-con-sala` (+ `-completa`), `t17-375-verificado`, `t17-375-verificado-releyendo-antes` / `-despues`, `t17-375-verificado-lento-final`, `t17-1440-tactil-verificar-sin-sala`, `t17-1440-tactil-verificar-con-sala`, `t17-1440-tactil-verificado`. Sin desborde horizontal a 375 ni a 1440 px; «Confirmar» y «Escanear siguiente» de 56 px. Consola: solo el `401` de `POST /auth/refresh` al abrir la invitación sin sesión (ya existía).
  - **Cambia respecto de `docs/08` (para T19):** §7.2: (1) orden de Verificar: tarjeta del activo, «Encontrada en» o selector de sala, «Estado físico», nota, **foto del activo**, historial; con dado de baja la foto sigue bajo la tarjeta. (2) «Verificado»: la fila de avance de la sala sale del detalle releído tras guardar; mientras llega, «Actualizando el avance…» en un hueco del mismo alto; si la relectura falla, no hay fila. (3) La tabla de hallazgos (H5 y H6) pasa a hecha. Sin cambios de paleta, tipografía ni componentes del kit.
  - **Dudas y residual:** (a) si una relectura del detalle iniciada antes de guardar sigue en vuelo sin observador activo, TanStack no la cancela y su respuesta podría ser anterior a la verificación; no se vio y exige salir del Inicio y confirmar antes de que responda. (b) Una relectura posterior con la pantalla detenida por la foto (p. ej. al reconectar) vuelve a mostrar el hueco un momento. (c) El conteo de escritorio (`Escritorio.tsx`) no se tocó.

### T18 — Cabecera sin sala: «Sin sala» como enlace al selector (H7) (req. 37)

- **Resultado:** sin sala, el subtítulo de la cabecera del conteo dice «Sin sala», cabe a 375 px y lleva al selector.
- **Archivos probables:** `web/src/lib/conteo.ts` (`useCabeceraConteo`), el shell de las pantallas del teléfono (el componente que recibe `subtitulo`; el designer lo localiza), `web/src/routes/contar/Escanear.tsx`, `Escribir.tsx`, `Pendientes.tsx`, `Verificar.tsx` solo si hace falta, y sus pruebas (`conteoKit.test.tsx`, `Verificar.test.tsx`).
- **Pruebas primero:** sin sala, el subtítulo es un enlace «Sin sala» con nombre accesible «Sin sala, elegir sala» (las pruebas lo buscan con `{name: /Sin sala/}`) y apunta a `/contar`; con sala, el texto de hoy; sin sesión abierta, sin subtítulo; «Escanear» sigue activo sin sala.
- **Criterio de terminado:** criterio H7 de `spec.md`; captura a 375 px de `/contar/escanear`, `/contar/escribir` y `/contar/pendientes` sin sala (texto sin cortar) y con sala; consola limpia; el `designer` anota lo que cambia respecto de `docs/08`.
- **Verificación:** `cd web && npm test -- conteoKit Verificar maquetas`, `npm test`, `npm run lint`, `npm run typecheck`.
- **Dependencia:** ninguna (en la práctica, después de T17 si ambos tocan `Verificar.tsx`).
- **Agente y revisión:** designer; reviewer. Sin `security-reviewer` ni `domain-guardian`.
- **Resultado (2026-12-06, designer, sin commit; pendiente del reviewer):** cuatro archivos: `web/src/lib/conteo.ts`, `web/src/components/app/CountShell.tsx`, `web/src/components/app/CountShell.test.tsx` y `web/src/routes/contar/conteoKit.test.tsx`. `Escanear.tsx`, `Escribir.tsx`, `Pendientes.tsx` y `Verificar.tsx` **no se tocaron**: pasan `cabecera.subtitulo` tal cual y el tipo nuevo llega solo.
  - **Cambio:** `CountShell` acepta `subtitulo?: string | SubtituloEnlace` (`{ texto, etiqueta, a }`). Con texto, el párrafo de siempre (se corta con «…» si no cabe). Con enlace, un `Link` de 24 px de alto (como el estado de red), cobalto y subrayado, que no se encoge ni se corta, con el área táctil ampliada a 44 px de alto por un `::after` (sin mover el encabezado) y el foco del kit (anillo con separación). `useCabeceraConteo` devuelve, sin sala y con sesión, `{ texto: 'Sin sala', etiqueta: 'Elegir sala', a: '/contar' }`; con sala, la ruta de la sala; sin sesión, `undefined`. El texto «Elige dónde estás contando» ya no sale en la cabecera (sigue en el error del selector de Verificar, «… para confirmar»).
  - **Destino:** `/contar` (Inicio). Comprobado a 375 × 667: tras tocar el enlace, el selector «Estás contando en» queda a la vista (y = 311 px) sin desplazar; a 1440 × 900, en y = 321 px. No se propone otro destino. El enlace sale también en Verificar (misma cabecera): tocarlo deja la pantalla sin confirmar, igual que «Volver» e «Inicio del conteo», que ya estaban a su lado; en Verificar la sala se puede elegir en la misma pantalla.
  - **Pruebas primero:** 3 en `CountShell.test.tsx` y 13 en `conteoKit.test.tsx` (sin sala en Escanear, Escribir, Pendientes y Verificar; con sala en las cuatro; sin sesión en las tres primeras; el enlace abre el Inicio con el selector; «Escanear» activo sin sala: abre la cámara y lee). Contra el código anterior fallaban 6 (el enlace en el shell, en las cuatro pantallas y la navegación); las de «con sala», «sin sesión» y «Escanear activo» ya pasaban (no cambian). `npm test -- CountShell conteoKit Verificar maquetas` 114 pasan; `npm test` 113 archivos / 2014 pasan, 62 omitidas; lint y typecheck limpios.
  - **Navegador real** (Chromium de Playwright, cámara simulada, API real de e2e con datos sintéticos; arnés temporal borrado): capturas `t18-375-*` y `t18-1440-*` (1440 con puntero táctil; con puntero fino esas rutas llevan al escritorio, que no usa esta cabecera) en `capturas/`: `inicio-sin-sala`, `escanear|escribir|pendientes|verificar-sin-sala`, `escribir-sin-sala-foco`, `inicio-tras-enlace`, `escanear|escribir|pendientes|verificar-con-sala`, cada una con su recorte `-cabecera`. A 375 px «Sin sala» mide 52 × 24 px (área táctil 68 × 44), entero, junto a «En línea»; sin desborde horizontal a 375 ni a 1440 px; cabecera de 57 px en todos los casos (no cambia de alto con o sin sala). Consola y red sin errores ni avisos.
  - **Cambia respecto de `docs/08` (para T19):** (1) §5 / fila `CountShell` (~133) y §7.1: la segunda línea del encabezado es «sala · estado de red»; sin sala de trabajo y con sesión abierta, en lugar de la sala va el enlace **«Sin sala»** (cobalto, subrayado, nombre accesible «Elegir sala») que lleva a `/contar`, donde está «Estás contando en»; sin sesión abierta no hay subtítulo. Los wireframes de 7.1 muestran solo el caso con sala («Conteo nov · Sala 2»): falta el caso sin sala. (2) «Escanear» no se bloquea sin sala: se puede escanear primero y elegir la sala en Verificar (7.2), como hasta ahora. (3) La fila H7 de la tabla de hallazgos pasa a hecha. Sin cambios de paleta, tipografía ni componentes del kit; es el primer enlace de texto subrayado en una cabecera del conteo.
  - **Dudas y residual:** (a) el texto visible («Sin sala») no forma parte del nombre accesible («Elegir sala»), como pide el req. 37; WCAG 2.5.3 (etiqueta en el nombre) recomienda que el nombre contenga el texto visible, y quien use control por voz diría «Sin sala». Alternativa de un cambio: nombre «Sin sala. Elegir sala» (pide ajustar el req. 37 y las pruebas). (b) Con sala, una ruta larga se sigue cortando a 375 px («Consultorios del segun…»), como antes; fuera de H7. (c) El conteo de escritorio (`Escritorio.tsx`) no usa esta cabecera y no se tocó. (d) Falta verlo en el teléfono real (ya anotado en «Cierre de la spec 022»).

- **Ajuste C2-a (2026-12-06, planner; T18 reabierta solo para esto):** el reviewer halló el defecto de la duda (a) (WCAG 2.5.3, nivel A). Decisión: el nombre accesible pasa a **«Sin sala, elegir sala»** (contiene el texto visible; mismo propósito). Se ajustan el req. 37 y su criterio H7 de `spec.md` («Ajuste C2-a») y las pruebas de T18: el enlace se busca con nombre que incluya «Sin sala» (`{name: /Sin sala/}`), en `CountShell.test.tsx` y `conteoKit.test.tsx`. Código: solo la `etiqueta` de `useCabeceraConteo` en `web/src/lib/conteo.ts` (y lo que de ella dependa en `CountShell.tsx`). Verificación: `cd web && npm test -- CountShell conteoKit Verificar maquetas`, `npm run lint`, `npm run typecheck`. Para la T19: `docs/08` §7.1 (y la fila `CountShell`, §5) debe decir «Sin sala, elegir sala», no «Elegir sala».
  - **Resultado del ajuste C2-a (2026-12-06, designer, sin commit; pendiente del reviewer):** mismos cuatro archivos de T18, sin archivos nuevos. `web/src/lib/conteo.ts`: `SIN_SALA.etiqueta` pasa de «Elegir sala» a **«Sin sala, elegir sala»** (única línea de código que cambia). `web/src/components/app/CountShell.tsx`: solo el comentario del tipo `SubtituloEnlace` (la `etiqueta` debe contener el `texto` visible); el componente no cambia. Texto visible, destino (`/contar`), clases y medidas: iguales.
    - **Pruebas primero:** `CountShell.test.tsx` y `conteoKit.test.tsx` buscan el enlace con `{ name: /Sin sala/ }` (también las negativas de «con sala» y «sin sesión») y comprueban `aria-label` = «Sin sala, elegir sala»; en las cuatro pantallas, además, que hay un solo enlace con «Sin sala» en toda la pantalla. Con la etiqueta antigua fallaban 5 de `conteoKit` (las cuatro pantallas sin sala y la navegación al selector); la de `CountShell` no fallaba porque pasa su propia `etiqueta` por props (el componente no fija el nombre). Con la nueva: `npx vitest run CountShell conteoKit Verificar maquetas` 4 archivos / 114 pasan; `npm test` 113 archivos / 2014 pasan, 62 omitidas; `npm run lint` y `npm run typecheck` limpios.
    - **Navegador real** (Chromium de Playwright a 375 × 667, táctil; Vite local con la API **simulada** por intercepción de `/api/**` y datos sintéticos, porque el PostgreSQL local (Docker) estaba apagado y la pila de e2e no arrancó; arnés temporal borrado): en `/contar/escribir` y `/contar/escanear` el árbol de accesibilidad da `link "Sin sala, elegir sala"` con texto «Sin sala»; un solo enlace con ese nombre en la pantalla (los demás: «Saltar al contenido», «Volver», «Inicio del conteo», «Escribir código»); ninguno llamado «Elegir sala». «Sin sala» mide 52 × 24 px, entero, junto a «En línea» (borde derecho en 252 px de 375); sin desborde horizontal; cabecera de 57 px, como antes. Tocar el enlace lleva a `/contar` con «Estás contando en» a la vista. Consola sin errores ni avisos. Capturas: `capturas/t18-c2a-375-escribir-sin-sala.png` y `t18-c2a-375-escribir-sin-sala-cabecera.png`. No se repitió a 1440 px (cambio de atributo; las de T18 siguen valiendo).
    - **Dudas:** (a) la duda (a) de T18 queda resuelta. (b) `CountShell` no exige que la `etiqueta` contenga el `texto` (queda como comentario del tipo y lo cubre la prueba de `conteoKit`); hoy hay un solo uso. (c) «Inicio del conteo» (icono) y «Sin sala, elegir sala» llevan los dos a `/contar` en Escribir, Pendientes y Verificar, con nombres distintos; ya era así en T18. (d) Sigue faltando oírlo con lector de pantalla y control por voz en teléfono real (cierre de la spec).

### T19 — Docs del cambio C2 (después de T16–T18)

- **Resultado:** `docs/07` y `docs/08` dicen lo que hace el código: parecidos de ceros solo para códigos numéricos («000123» y «123» sí; «0A1» no se empareja con «A1» por ceros pero «A1» sí encuentra «0A1» por «termina en»); foto de Verificar después de «Estado físico»; avance de «Verificado» sin cifras viejas; «Sin sala» como enlace, más lo que anoten el designer en T17 y T18. Mejoras futuras (H4, H8, parecidos en altas y escritorio) quedan nombradas como tales.
- **Archivos probables:** `docs/07-casos-de-uso-y-modulos.md`, `docs/08-diseno-visual.md` (§7.1, §7.2, §7.3 y la mención de parecidos ~537), este `tasks.md` (inventario).
- **Criterio de terminado:** el reviewer comprueba que cada texto coincide con el código y `spec.md`; que ningún texto dice que «123» y «000123» son el mismo código; que el diff no toca `docs/adr/`.
- **Verificación:** lectura del diff contra `spec.md`; `rg -n "ceros|Sin sala" docs` encuentra las entradas. Sin comando de pruebas.
- **Dependencia:** T16, T17, T18.
- **Agente y revisión:** implementer; reviewer.
- **Estado (2026-12-06):** hecha; reviewer APROBADO sin ajustes triviales; commit y push a `develop` en modo commit.
- **Resultado (2026-12-06, implementer):** dos documentos y este `tasks.md`; `docs/adr/`, `docs/01`, `docs/02` y `docs/03` sin cambios; sin código.
  - **`docs/07-casos-de-uso-y-modulos.md`:** CU-CAT-01, reglas: la regla de ceros solo con dígitos `0-9` y no solo ceros («123» ↔ «000123»; «0A1» no sugiere «A1»; «A1» sugiere «0A1» por «termina en»); se conserva «123» y «000123» siguen siendo códigos distintos. CU-VER-01: paso 6 (foto después de dónde y cómo está; avance de «Verificado» sin la cifra anterior) y alterno sin sala («Sin sala» enlace a `/contar`; «Escanear» no se bloquea).
  - **`docs/08-diseno-visual.md`:** §3.2 fila `CountShell` (subtítulo texto o enlace; casos con sala, sin sala y sin sesión); §6.1 fila `/contar/pendientes` (pestañas por ubicación y H8 como mejora futura); §7.1 dos viñetas (cabecera sin sala con el enlace «Sin sala», nombre accesible «Sin sala, elegir sala», cobalto subrayado, 24 px con área táctil de 44 px, primer enlace de texto en una cabecera del conteo; «Escanear» no se bloquea) y mini boceto del encabezado sin sala; §7.2 viñetas «Orden de Verificar» (H5), «Avance de la sala en «Verificado»» (H6, con el hueco «Actualizando el avance…» que puede reaparecer en otra relectura) y H4 como mejora futura; §7.3 viñeta de la regla de ceros solo numérica.
  - **Comprobado contra el código:** `backend/app/activos/service.py:153-160` (`solo_digitos` con `0-9`), `web/src/lib/conteo.ts:66,77` (`SIN_SALA`, subtítulo `undefined` sin sesión), `web/src/components/app/CountShell.tsx:89-100` (`h-6`, `text-primary` = `#2B50E0`, `underline`, `after:` para el área táctil), `web/src/routes/contar/Verificar.tsx:97-164` (`Guardado`, `isFetching`, `data-avance="releyendo"`) y `:341-417` (orden; foto bajo la tarjeta con dado de baja y en `SoloConsulta`).
  - **No hay tabla de hallazgos en `docs/08`:** H5–H7 se marcan hechos en la nota de estado de «Hallazgos de la revisión del conteo» de este `tasks.md`; H4 y H8 quedan nombrados como mejora futura en `docs/08` §7.2 y §6.1.
  - **Pruebas:** ninguna prueba lee `docs/` (búsqueda de `docs/` en `web/src` y `backend/tests`); `npm test` 113 archivos / 2014 pasan, 62 omitidas; `npm run lint` limpio. `rg -n "ceros|Sin sala" docs` encuentra las entradas nuevas.

### Mejoras futuras (fuera de la 022, decididas el 2026-12-06)

- **H4, botón «Estoy en <ubicación esperada>».** Motivo: regla nueva de dominio (dónde queda encontrado un activo sin elegir sala); la decide el humano. Pendiente.
- **H8, pestañas de Pendientes → selector con conteos.** Motivo: mejora de UX sin decisión; las pestañas funcionan con pocas salas. Pendiente.
- **Parecidos en las altas (`/contar/nuevo`, `/app/activos/nuevo`) y en el conteo de escritorio (`Escritorio.tsx`).** Motivo: decisión del humano; el escritorio y las altas siguen sin consultar `codigos-parecidos`.

### Pendiente de decisión (no incluidas en T16–T19)

- (a) ¿Igualar «Confirmar» del conteo de escritorio (`Escritorio.tsx:1160`) al del teléfono (deuda (a) de T12)? **[PENDIENTE]**
- (b) T4 (f) = T7 (b): ¿un «No aplica» tecleado se convierte a NULL en `_texto_opcional`? **[PENDIENTE]**
- H1–H8 restantes que no figuran arriba: sin cambio.

### Cierre de la spec 022

- **No se marca cerrada.** El cierre sigue exigiendo «Pendiente del humano (C1)»: pruebas en teléfono real (iOS Safari y Android Chrome) y lector de pantalla (VoiceOver, TalkBack), más aprobar los cambios C1 y C2 y, tras T18, ver «Sin sala» y la foto reordenada en el teléfono real.

### Estado y prioridad (traído de MEMORY.md, 2026-11-30)

- **Commits en `develop`:** T1 97936a4, T2 1cdd3aa, T3 33fe162, T4 07fb519, T5 b481fcd, T6 3eb4a5e, T7 cb66bb0, T8 87ee65b, T9 95274e8; C1: T10 21dbb09, T11 61dd661, T12 90a8280, T13 fa56926. CI 5/5 en verde en T8 y T9. Web tras T12: 106 archivos / 1779 pruebas.
- **Retomada (2026-12-05):** T14 en `develop` (b8b7827); T15 hecha, pendiente de revisión.
- **(Histórico) En pausa antes de la T14 (decisión del humano, 2026-11-30):** la T13 se terminó y se subió (fa56926); el siguiente bloque es producción (respaldo con ensayo de restauración, límites de Supabase Free, cierre de la 018 y TOTP de la consola). La 022 se retoma en la T14.
- **Cambios sin commit de la T13:** resuelto el 2026-11-30; eran de la T13 y se subieron en fa56926.
