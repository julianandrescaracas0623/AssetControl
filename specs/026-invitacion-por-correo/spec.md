# Spec 026 — Invitación por correo

**Origen:** decisiones del humano del 2026-12-07: (1) la invitación llega por correo a la dirección que fija el admin; (2) mensaje personalizado de forma automática (opción A), sin texto libre del admin; (3) H-2, opción A: el correo sigue siendo global, «una persona, un correo por empresa», y se revisa antes de incorporar un segundo cliente.

**Estado:** G1–G3 **aprobadas por el humano el 2026-12-07, con todas las recomendaciones.** La spec cambia el alcance vigente (`docs/01-alcance-mvp.md:13`, «invitación por enlace de un solo uso») y una decisión registrada (T5 de `docs/05-preguntas-abiertas.md:30`: «las invitaciones siguen sin correo»), y añade ADR-006 (`adr-borrador.md`, aceptado); por eso la aprobó el humano y no el `coordinator`. Q1–Q3 decididas y D1–D5 confirmadas (abajo).

**Derivación.** `docs/01` (usuarios y acceso, invitar es del admin), `docs/02` (invitaciones con hash, correo de la 014 y aviso de la 017), `docs/03` (`usuario.email` único, `invitacion`, `limite_tasa`). Reutiliza el módulo de correo de la spec 014 (`backend/app/correo/`) y el patrón de envío tras el `COMMIT` del aviso de la 017 (C1d). No contradice ADR-001 a 004 ni `docs/constitution.md`: sin colas ni reintentos (ADR-002), el servidor decide tenant, rol y destinatario (constitución 3 y 4), sin datos reales en logs (6), y quita digitación (7: el admin ya no copia y pega el enlace en otro canal).

## Problema

Hoy el admin crea la invitación y recibe un enlace que debe copiar y mandar por WhatsApp u otro canal (T5). Es un paso manual, el enlace viaja por canales que no controla la empresa y el invitado recibe un enlace suelto sin saber de qué empresa ni quién lo invita. El sistema ya envía correos (recuperación de contraseña, spec 014; aviso de contraseña temporal, spec 017 C1d), así que puede enviar también la invitación.

## Usuarios

- **Admin de la empresa:** invita (correo y rol, como hoy) y, si el correo está activo, la invitación sale sola al correo de la persona. Sigue viendo y pudiendo copiar el enlace.
- **Invitado:** recibe un correo que dice qué empresa lo invita, quién, con qué rol y hasta cuándo, con un botón «Aceptar invitación».
- **Contador:** no invita (`403`, sin cambio).
- **Operador:** configura el correo (`CORREO_MODO` y demás, ya existentes) y, si quiere, los umbrales nuevos del límite de invitaciones.

## Alcance

### Incluye

- Correo de invitación (texto plano + HTML con el marco «Grafito y Cobalto» de la 014) con: nombre de la empresa, nombre de quien invita, rol, vigencia (72 h, Q7 de la 002) y botón «Aceptar invitación» con el enlace `{URL_PUBLICA}/invitacion#<token>`.
- Envío desde `POST /invitaciones`, **después del `COMMIT`** y al cerrar la respuesta, por el mismo hilo acotado de `Correo` (sin colas ni reintentos).
- Campo nuevo `correo` en la respuesta `201` (`enviando` | `desactivado` | `no_entregable`), que depende solo de la configuración y de la forma de la dirección, nunca de si el correo ya tiene cuenta.
- «Copiar enlace» se mantiene en la web como respaldo en los tres casos.
- Límite de invitaciones por creador y por empresa (condición 10 de T10 de la 002 y H2 de T8 de la 002, hoy **sin implementar**): dos ámbitos nuevos en `limite_tasa` con ventana propia.
- Pantalla `/app/usuarios` (diálogo «Invitar» y su resultado) con el estado del envío y el mensaje del `429`.
- Borrador de ADR (H-2, opción A) en `adr-borrador.md` y los cambios propuestos a `docs/01`, `docs/02`, `docs/03`, `docs/05`, `docs/07`, `docs/08` y `docs/09` (sección «Cambios propuestos a la documentación»), que se aplican en la tarea de documentación **tras G1–G3**.

### No incluye

- Texto libre del admin en el correo (decisión 2 del humano).
- Logo de la empresa en el correo (Q1 decidida, 2026-12-07: sin logo, solo el nombre de la empresa; el logo es mejora futura por `/sdd-change` aparte).
- Reenviar o regenerar una invitación con un botón o endpoint nuevo, listar o revocar invitaciones pendientes. Lo que ya existe sigue igual: el admin puede invitar de nuevo al mismo correo (varias pendientes por correo están permitidas, contrato de T8 de la 002) y la nueva invitación sale por correo como cualquier otra; la anterior sigue vigente hasta vencer (H1 de la 002, opción A).
- Correo en las invitaciones del operador (`flask create-tenant`, `flask sembrar-contador`) y en la consola `/plataforma` (que no invita).
- Cambiar la aceptación (`/invitaciones/validar`, `/invitaciones/aceptar`, pantalla `/invitacion`), su mensaje de error ni la regla Q16.
- Correo por tenant, varias membresías activas por persona o selector de empresa al entrar (alternativas B y C del borrador de ADR).
- Saber si el correo **llegó**: el envío es en segundo plano y no se informa al admin después de responder.

## Requisitos (EARS)

1. Cuando un admin crea una invitación válida y el correo está activo (`correo_activo`) y la dirección es entregable (dirección simple, `recuperacion.destino_de`), el sistema debe programar, después del `COMMIT` y al cerrar la respuesta, un correo de invitación a esa dirección y responder `201` con `correo: "enviando"`.
2. Cuando el correo está apagado (`CORREO_MODO` vacío), el sistema debe crear la invitación como hoy, no programar ningún envío y responder `201` con `correo: "desactivado"`.
3. Cuando el correo está activo pero la dirección no es entregable (pasa `normalize_invitation_email` pero no `es_direccion_simple`, p. ej. caracteres no ASCII), el sistema debe crear la invitación, no programar envío y responder `201` con `correo: "no_entregable"`.
4. El sistema debe responder exactamente igual (código, cuerpo salvo `id`/`expira_en`/token, cabeceras) y programar el mismo envío cuando el correo invitado ya tiene cuenta (en esta u otra empresa) que cuando no la tiene; no debe consultar `usuario` para decidir (sin oráculo de existencia de cuenta).
5. Cuando el `COMMIT` de la invitación falla o la respuesta no es `201`, el sistema no debe programar ningún correo.
6. El correo debe llevar: asunto «Invitación a {empresa} en AssetControl»; nombre de la empresa (`empresa.nombre`; si la empresa no tiene ficha, `tenant.nombre`, como `empresa.service.vista`); nombre de quien invita (`usuario.nombre` del admin autenticado); el rol en palabras («administrador» o «contador»); «Vence en 72 horas y solo sirve una vez.»; botón «Aceptar invitación»; el enlace de respaldo en texto; y una nota fija igual para todos sobre la regla de un correo por empresa (D3). Nada escrito a mano por el admin.
7. El enlace del correo debe ser `{URL_PUBLICA}/invitacion#<token>`: el token solo en el fragmento (Q13), validado con la misma forma que el de recuperación.
8. El correo HTML debe escapar todo dato variable (empresa, quien invita) y no debe cargar imágenes (tampoco el logo de la empresa, Q1), fuentes ni recursos externos (mismo criterio que la plantilla de la 014).
9. Cuando el envío falla, no hay cupo en el hilo o el servidor SMTP rechaza, el sistema no debe cambiar la respuesta ya dada ni borrar la invitación; solo registra el tipo del fallo y el `request_id`.
10. El sistema no debe registrar en logs el token, el enlace, la clave, el correo del invitado, el nombre de la empresa ni el de quien invita, ni el mensaje de una excepción de envío, en ningún nivel (`DEBUG` incluido).
11. Cuando un admin pide crear una invitación, el sistema debe sumar el intento en los contadores `invitar_creador` (HMAC del `usuario_id` del admin) e `invitar_empresa` (HMAC del `tenant_id`) en una transacción propia confirmada, después de validar el cuerpo y antes del `INSERT`; si alguno supera su umbral, debe responder `429` genérico sin crear la invitación ni enviar correo; si no puede contar, `503` (falla cerrado). Cuentan todas las peticiones válidas, con el correo activo o apagado.
12. Los umbrales y la ventana del límite de invitaciones deben ser configurables (`RATE_LIMIT_INVITAR_CREADOR`, `RATE_LIMIT_INVITAR_EMPRESA`, `RATE_LIMIT_INVITAR_WINDOW_SECONDS`), con los valores de referencia de D2 y la misma validación de rangos que los demás `RATE_LIMIT_*`.
13. Cuando la web recibe `201`, debe mostrar el resultado según `correo`: `enviando` → «Le enviamos la invitación a {correo}.» y el enlace con «Copiar enlace» como respaldo; `desactivado` → el resultado de hoy (copiar y enviar por un canal privado); `no_entregable` → aviso de que no se pudo enviar a esa dirección y el enlace para copiarlo. En los tres casos «Copiar enlace» sigue disponible.
14. Cuando la web recibe `429` al invitar, debe mostrar un mensaje en español que diga que se alcanzó el límite de invitaciones y que se intente más tarde, sin perder lo escrito en el formulario.
15. Todo texto nuevo (correo y web) debe decir «empresa», nunca «clínica».

## Criterios de aceptación

- A1. Pruebas de plantilla: asunto, texto plano y HTML del correo de invitación contienen empresa, quien invita, rol, «Vence en 72 horas y solo sirve una vez.», «Aceptar invitación» y el enlace con el token solo tras `#`; un nombre con `<script>`/`"`/`&` sale escapado en el HTML; sin `<img`, `url(`, `@import` ni `http` fuera del enlace; destinatario o token mal formados lanzan sin repetir el valor.
- A2. Las plantillas de la 014 y de la 017 (C1d) producen **exactamente** la misma salida que antes de la refactorización del bloque del botón (prueba de igualdad contra la salida previa).
- A3. `POST /invitaciones` con correo en modo `carpeta` deja un `.eml` en el buzón con el destinatario correcto y responde `correo: "enviando"`; con el correo apagado, `desactivado` y sin archivo; con dirección no simple, `no_entregable` y sin archivo.
- A4. Sin oráculo: el mismo `POST` con un correo que ya tiene cuenta en la misma empresa, en otra empresa y sin cuenta da el mismo código, las mismas claves y el mismo `correo`, y el envío se programa en los tres; la prueba falla si la ruta consulta `usuario`.
- A5. Con un fallo forzado del `COMMIT` (o una respuesta distinta de `201`) no se programa ningún envío.
- A6. Límite: con umbral 2, la tercera invitación del mismo admin da `429` sin fila en `invitacion` y sin correo; el contador del admin A no afecta al admin B de otra empresa; el de empresa suma a todos sus admins; contar que falla da `503`; el `429` tiene el cuerpo genérico de siempre y `Retry-After` igual a la ventana de invitaciones.
- A7. Migración del `CHECK` de `limite_tasa.ambito`: up/down/up toca solo el `CHECK`, el `downgrade` borra solo los contadores de los dos ámbitos nuevos y falla con mensaje claro si no puede, sentencia fallida sin SQL en el mensaje (patrón de las pruebas de 0025).
- A8. `caplog` en `DEBUG` sobre crear (con éxito, `429`, `503`, envío fallido y sin cupo) no contiene el correo del invitado, el token, el enlace, la clave, el nombre de la empresa ni el de quien invita.
- A9. Contrato: `backend/openapi.yaml` declara `correo` (enum) en `InvitacionCreada` y `429`/`503` en `POST /invitaciones`; `test_openapi.py` pasa; `npm run api:types` regenera `schema.d.ts`.
- A10. Web: pruebas de `Usuarios.test.tsx` para los tres valores de `correo` (texto y «Copiar enlace» presente), para el `429` (mensaje y formulario conservado) y para que ningún texto nuevo diga «clínica» (guarda de la 025 en verde).
- A11. Capturas en navegador real del diálogo y del resultado a 375 y 1440 px (los tres estados), y del correo HTML abierto desde el buzón local a 375 y 1440 px; recorrido completo local: invitar → `.eml` → abrir el enlace → aceptar → entrar.
- A12. Suites completas sin regresiones frente a la referencia de `MEMORY.md`; `ruff check`, `ruff format --check`, `npm run lint` y `npm run typecheck` limpios.
- A13. `security-reviewer` APROBADO en T1, T2 y T3 (y en T4/T5 si tocan el manejo del enlace o `plantillas.py`); `reviewer` comprueba que la documentación (T6) coincide con el código.

## Reglas de dominio

- `usuario.email` sigue siendo **único y global** (`docs/03:48`); una persona usa **un correo por empresa** (H-2, opción A; `adr-borrador.md`). Invitar a un correo que ya tiene cuenta crea la invitación y envía el correo igual; al aceptarla, el invitado ve «enlace no válido» (Q16 de la 002, sin cambio).
- Tenant, rol, destinatario y vigencia los fija el servidor: el tenant es el de la sesión, el destinatario el `email` ya normalizado de la invitación, la vigencia 72 h calculada por la base (Q7). Nada del cuerpo los cambia.
- La invitación se crea aunque el correo no salga; el correo nunca cambia la respuesta ni borra la invitación.
- El token solo existe en claro en la respuesta `201` y en el correo; la base guarda su hash (I1).
- Sin colas, reintentos ni tareas programadas (ADR-002).

## Riesgos

- **R1. Relevo de spam o phishing.** Un admin (o una cuenta de admin robada) puede mandar correos desde el dominio de AssetControl a cualquier dirección, con el nombre de la empresa y su propio nombre, que él controla. Mitigación: límite por creador y por empresa (req. 11), contenido fijo sin texto libre, nombres ya normalizados (regla de nombres visibles H-3: sin `Cf`, bidi ni invisibles; tope de longitud) y escapados, enlace solo a `URL_PUBLICA`. Riesgo residual: el nombre de empresa o de quien invita puede llevar un texto engañoso; se acepta para el piloto.
- **R2. Más exposición de H-2.** Antes el enlace solo lo veía quien lo recibía por WhatsApp; ahora el dueño de un correo con cuenta en otra empresa recibe una invitación que no podrá aceptar. Mitigación: nota fija del req. 6 / D3 y revisión del ADR antes del segundo cliente.
- **R3. Correo que no llega** (SMTP caído, cupo lleno, spam). El admin ve «Le enviamos la invitación» pero no sabe si llegó. Mitigación: «Copiar enlace» siempre visible y el texto de D1 que lo dice.
- **R4. Entregabilidad** (SPF/DKIM/DMARC del remitente). Es de despliegue, no de código; lo comprueba el humano con un envío real (pendiente del humano en tasks.md).
- **R5. Choque con 024 y 025** en `Usuarios.tsx`, `correo/plantillas.py`, `openapi.yaml`, `schema.d.ts`, `docs/01`, `docs/05`, `docs/07`, `docs/08` y en el número de migración. Orden en `tasks.md` («Dependencias con otras specs»).
- **R6. El bloque del botón de la plantilla fija «Vence en 30 minutos».** Al parametrizarlo se puede cambiar sin querer el correo de la 014 o de la 017. Mitigación: A2.

## Decisiones del planner (confirmadas por el humano el 2026-12-07, G1)

- **D1. Fallo del envío.** La invitación queda creada y la respuesta no cambia; la web siempre muestra el enlace con «Copiar enlace». Con `enviando`, el texto de apoyo dice: «Si no le llega en unos minutos, copia el enlace y envíaselo por un canal privado.» (Se deriva de R64 de la 017 y R1/R8 de la 014: el correo nunca cambia la respuesta.)
- **D2. Límite de invitaciones (valores de referencia, ajustables por configuración, como Q10 de la 002):** 30 por admin y 60 por empresa en una ventana de 24 h (`86400` s). Pensado para que una empresa de ~30 personas pueda invitar a todas en un día. Solo cuenta crear invitaciones (no validar ni aceptar, que ya tienen su límite).
- **D3. Nota fija sobre H-2 en el correo:** «Si este correo ya tiene una cuenta de AssetControl en otra empresa, no podrás aceptar esta invitación: pide que te inviten con otro correo.» Es igual para todos los destinatarios, así que no revela nada.
- **D4. Rol en el correo:** «administrador» / «contador» en la frase («… te invitó a {empresa} como contador»); en la web se mantiene `etiquetaRol` («Admin» / «Contador»).
- **D5. `correo: "no_entregable"`** en lugar de rechazar con `400` las direcciones que la invitación admite pero el correo no: no cambia qué invitaciones se pueden crear.

## Preguntas abiertas

- **Q1 [DECIDIDO] (humano, 2026-12-07): sin logo**, solo el nombre de la empresa (opción a); el logo queda como mejora futura por `/sdd-change` aparte. Contexto de la pregunta: ¿logo de la empresa en el correo? Ponerlo no exige dependencia nueva (imagen incrustada `cid:` con la biblioteca estándar), pero sí: rompe el criterio vigente de la plantilla de la 014 («sin imágenes, fuentes ni recursos externos»), leer el logo del almacenamiento (carpeta o S3) en el hilo de envío, un tope de tamaño, y varios clientes muestran las imágenes incrustadas como adjunto o las bloquean. La alternativa con imagen remota (URL pública del logo) exige exponer el logo sin sesión: no se propone. **Recomendación: (a) sin logo en esta spec**, solo el nombre de la empresa; si se quiere, (b) logo incrustado `cid:` PNG/JPEG con tope de tamaño, en una tarea aparte por `/sdd-change`.
- **Q2 [DECIDIDO] (humano, 2026-12-07): ADR-006 aceptado**; T6 lo copia a `docs/adr/` con la autorización explícita del humano dada con esta aprobación. Contexto de la pregunta: ¿se acepta el borrador `adr-borrador.md` (ADR-006, «Correo de usuario global: una persona, un correo por empresa») y se copia a `docs/adr/`?** Número: ADR-005 está reservado por la spec 017 («Identidad de plataforma…», pendiente del humano y sin escribir: `docs/02:65`, `docs/05:67`, `specs/017-consola-plataforma/tasks.md:342`); por eso se propone **ADR-006**. **Recomendación: aceptar el borrador y que lo copie el implementer en T6 con la autorización explícita del humano** (o lo copia el humano).
- **Q3 [DECIDIDO] (humano, 2026-12-07): textos confirmados** tal como están en la tabla de abajo (`docs/01:13` y T5 de `docs/05`). Contexto de la pregunta: texto nuevo de T5 en `docs/05` y de «Usuarios y acceso» en `docs/01`.

Sin preguntas abiertas pendientes.

## Cambios a la documentación (aprobados por el humano el 2026-12-07; se aplican en T6)

| Documento | Hoy | Propuesto |
|---|---|---|
| `docs/01:13` | «cuentas, invitación por enlace de un solo uso y dos roles» | «cuentas, invitación por enlace de un solo uso **que llega por correo a la persona invitada cuando el correo está configurado (decisión del 2026-12-07, spec 026; el admin también puede copiar el enlace)** y dos roles». Añadir al final de la viñeta: «**Un correo por empresa (2026-12-07, ADR-006 (`docs/adr/ADR-006-correo-global-un-correo-por-empresa.md`)):** el correo de una cuenta es único en todo AssetControl; quien ya tiene cuenta en una empresa necesita otro correo para otra. Se revisa antes de incorporar un segundo cliente.» |
| `docs/05:30` (T5) | «Invitaciones: enlace de un solo uso compartido por WhatsApp, sin proveedor de correo. \| Sí para el MVP. Nota (2026-11-19): las invitaciones siguen sin correo; …» | Recomendación: «Enlace de un solo uso enviado por correo (SMTP de la 014) a la dirección que fija el admin, con mensaje automático (empresa, quien invita, rol, vigencia); "Copiar enlace" como respaldo y único camino con el correo apagado.» Estado: «**Decidido (humano, 2026-12-07, spec 026)**: cambia la nota del 2026-11-19 ("las invitaciones siguen sin correo"). Sin texto libre del admin. Logo: Q1 de la 026.» |
| `docs/05` sección D (nueva fila **P39**) | — | «P39 \| ¿Correo de usuario global o por empresa? (H-2 de la 002; D1/D2 de la 014; D6 de la 017) \| 002, 014, 017, 026 \| Global, un correo por empresa \| **Decidida (humano, 2026-12-07), opción A:** `usuario.email` sigue único y global; una persona, un correo por empresa; invitar a un correo con cuenta envía igual el correo y la aceptación da "enlace no válido" (Q16). Se revisa antes de incorporar un segundo cliente. [ADR-006].» |
| `docs/02:63` | «Invitaciones: enlace de un solo uso con expiración; se guarda solo su hash.» | Añadir: «Con el correo activo, `POST /invitaciones` envía el enlace (`{URL_PUBLICA}/invitacion#<token>`) a la persona después del `COMMIT`, por el hilo acotado de la 014, sin colas ni reintentos; el envío nunca cambia la respuesta ni depende de si el correo tiene cuenta. Límite por admin y por empresa (`invitar_creador`, `invitar_empresa`).» |
| `docs/03:55` y nota `limite_tasa` | lista de ámbitos sin los de invitar | Añadir `invitar_creador` e `invitar_empresa` (spec 026, migración `00NN_limite_tasa_invitar`) con ventana propia. En `usuario` (`:48`): «`email` único global: una persona, un correo por empresa (ADR-006).» |
| `docs/07` CU-ACC-02 (`:49-51`) | «muestra el enlace una sola vez. 3. El admin lo comparte (WhatsApp, T5).» | «2. El sistema crea la invitación, la envía por correo a la persona si el correo está activo y muestra el enlace una sola vez. 3. Si el correo está apagado o no se pudo enviar, el admin copia el enlace y lo comparte por un canal privado.» Alternos: «límite de invitaciones → 429». |
| `docs/08` | `:728` «Enlace creado. Cópialo ahora: no se vuelve a mostrar.» y la sección de Usuarios | Textos de los tres estados de D1/req. 13, el del `429` y una sección «Correo de invitación» junto a la del correo de recuperación (con las notas del designer de T4 y T5). |
| `docs/09` | variables de correo y de límites | `RATE_LIMIT_INVITAR_*` con sus valores de referencia; que `CORREO_MODO` también activa el correo de invitación; comprobación de SPF/DKIM del remitente (R4). |
