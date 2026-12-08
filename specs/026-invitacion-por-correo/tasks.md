# Tasks 026 — Invitación por correo

Seis tareas, cada una ≤ 1 día, tests primero (vistos en rojo antes del cambio).

Verificación común backend: `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q <archivos>`, `uv run ruff check .` y `uv run ruff format --check .`. Web: `cd web && npm test -- <filtro>`, `npm run lint`, `npm run typecheck`.

**Estado:** **G1–G3 aprobadas por el humano el 2026-12-07**, con todas las recomendaciones: Q1 decidida (sin logo, solo el nombre de la empresa), Q2 decidida (ADR-006 aceptado; T6 lo copia a `docs/adr/` con autorización explícita del humano), Q3 decidida (textos de `docs/01:13` y T5 de `docs/05` confirmados); D1–D5 confirmadas. La migración de T2 queda cubierta por la regla de autonomía (con `reviewer` y `security-reviewer`). Sin dependencias nuevas.

**Orden de ejecución:** T2 puede empezar ya. T1 y T3 van **después del commit de 025 T1**. T4 va **después de 025 T2 y de 024 T5**. T6 va **después de 025 T4 y de 024 T6**. La 024 tiene G1–G3 **pendientes del humano** (Q1/Q2 de su spec): mientras no se aprueben, 026 T4 y T6 pueden quedar bloqueadas por ella; T1–T3 no dependen de la 024.

## Dependencias con otras specs (orden para evitar choques)

| Spec | Choque | Regla |
|---|---|---|
| **025** texto-empresa | T1 de la 025 cambia el docstring de `backend/app/correo/plantillas.py:4`, `openapi.yaml` (descripciones) y regenera `schema.d.ts`; T2 cambia `Usuarios.tsx:386` (marcador) y añade la guarda `web/src/test/textoEmpresa.test.ts`; T4 toca `docs/07` y `docs/08`. | **026 T1 empieza después del commit de 025 T1**; **026 T3 después de 025 T1** (mismo `openapi.yaml`/`schema.d.ts`); **026 T4 después de 025 T2** (mismo `Usuarios.tsx` y guarda web activa); **026 T6 después de 025 T4**. Si la 025 no está aprobada al empezar, el `coordinator` decide el orden con el humano; la 026 nunca reintroduce «clínica». |
| **024** usuarios-empresa | T5 de la 024 verifica `/app/usuarios` en navegador (sin código); T6 edita `docs/01:13`, `docs/05` (P17), `docs/07` (CU-ACC-05), `docs/08` (Usuarios) y `docs/09` (head de migraciones). Si un hallazgo de la 024 abre `/sdd-change` con la migración `0035`, choca con el número de 026 T2. | 026 T4 **después de 024 T5** (las capturas de la 024 son del estado previo). 026 T2 toma el **siguiente número libre** al empezar y lo anota abajo. 026 T6 **después de 024 T6** (misma viñeta de `docs/01:13` y misma sección de `docs/08`); se edita sobre el texto que deje la 024. |
| **022** alta rápida | Sin código pendiente en los archivos de la 026 (T16–T19 ya en `develop`); solo comparte `docs/07` y `docs/08`, ya actualizados por su T19. | Sin orden especial. |

## T1 — Plantilla y envío del correo de invitación

- **Resultado:**
  - Pruebas primero: en `backend/tests/test_correo.py` (o `test_correo_invitacion.py` nuevo) — A1 (asunto, texto plano y HTML con empresa, quien invita, rol en palabras D4, «Vence en 72 horas y solo sirve una vez.», «Aceptar invitación», enlace `{URL_PUBLICA}/invitacion#<token>`, nota D3; escapado de `<script>`, `"`, `&`; sin `<img`, `url(`, `@import` ni otra URL que el enlace; destinatario o token inválidos lanzan sin repetir el valor); **A2**: salida de `componer_recuperacion` y `componer_aviso_restablecimiento` (con y sin token) idéntica a la previa (capturar la salida antes del refactor con `Message-ID` fijado); `Correo.enviar_invitacion` usa el mismo cupo, nunca lanza y su log solo lleva tipo y `request_id`.
  - Cambios: `enlace_invitacion`, `componer_invitacion`, parámetro de vigencia en `_BOTON` (plan §2), docstring del módulo; `_INVITACION` y `Correo.enviar_invitacion` en `correo/__init__.py`.
- **Archivos probables:** `backend/app/correo/plantillas.py`, `backend/app/correo/__init__.py`, `backend/tests/test_correo.py` (o `test_correo_invitacion.py`).
- **Verificación:** `pytest -q tests/test_correo.py` (y el nuevo) verde; `tests/test_recuperacion_endpoints.py`, `tests/test_recuperacion_logs.py` y `tests/test_plataforma_usuario_aviso.py` sin cambios y verdes; ruff limpio; la guarda `tests/test_texto_empresa.py` de la 025 (si ya existe) verde.
- **Dependencia:** commit de 025 T1 (docstring de `plantillas.py`).
- **Agente y revisión:** implementer; reviewer + security-reviewer (correo, logs, escapado, cabeceras).
- **Notas (implementer, 2026-12-07, sin commit, pendiente de reviewer y security-reviewer):**
  - Pruebas en `backend/tests/test_correo_invitacion.py` (nuevo, 37 casos); vistas en rojo antes del cambio (`ImportError` de `componer_invitacion`; después 5 fallos solo del envío hasta añadir `enviar_invitacion`). `test_correo.py` sin cambios.
  - **A2:** huella SHA-256 del mensaje completo (cabeceras, texto y HTML) con `Message-ID`, límite MIME y token fijos, capturada sobre efac1b9 **antes** de tocar `_BOTON`, para recuperación, aviso con enlace y aviso sin enlace; sale idéntica tras el cambio.
  - `_BOTON` recibe `{vigencia}`; 014 y 017 pasan `_VIGENCIA_RECUPERACION` («Vence en 30 minutos…»), la invitación `_VIGENCIA_INVITACION` («Vence en 72 horas…»).
  - `componer_invitacion(..., *, empresa, invita, rol)` recibe el **código** del rol (`admin`/`contador`) y lo pasa a palabras (D4); un rol desconocido, o empresa/quien invita vacíos o con CR/LF/controles, lanzan `DatoNoValido` («Dato del correo de invitación no válido.», sin repetir el valor). Esta validación no está en el plan: es defensa contra cabeceras (el asunto lleva la empresa).
  - Desviación menor: un token mal formado lanza el `TokenNoValido` existente, cuyo mensaje dice «Token de recuperación no válido.» también para la invitación (no repite el valor; no se cambió para no tocar la 014).
  - Verificación (2026-12-08): `test_correo_invitacion.py`, `test_correo.py`, `test_recuperacion_endpoints.py`, `test_recuperacion_logs.py`, `test_plataforma_usuario_aviso.py` y `test_texto_empresa.py`: 272 pasan, 1 omitida (permisos POSIX en Windows). Suite backend completa: 4136 pasan, 9 omitidas, 3 fallos preexistentes ajenos (`test_revisar_conexiones` TLS y dos `test_huella_coincide_con_la_plantilla_local`). `uv run ruff check .` y `uv run ruff format --check .` limpios (229 archivos).
  - Revisión (2026-12-08): reviewer APROBADO CON AJUSTES TRIVIALES (pytest.raises(DatoNoValido) en :154 y :274); security-reviewer APROBADO. Deuda: `TokenNoValido` dice «Token de recuperación no válido.» también en la invitación (no se ve fuera del hilo de envío; no se cambia para no tocar la 014).

## T2 — Límite de invitaciones: migración del `CHECK`, configuración y `limit_invite`

- **Resultado:**
  - Pruebas primero: `test_migrations.py` (A7, patrón de las pruebas de `0025`: up/down/up solo toca el `CHECK`, `downgrade` borra solo los dos ámbitos, sentencia fallida sin SQL, mensaje claro si no puede borrar); `test_catalog_rls.py` (el `CHECK` incluye `invitar_creador` e `invitar_empresa`); `test_config.py` (tres variables con valores por defecto de D2 y rangos); `test_rate_limits.py` (claves HMAC con contexto propio; contador de A no afecta a B; `429` genérico con `Retry-After` = ventana de invitaciones; `503` al fallar; las demás funciones `limit_*` siguen con la ventana global).
  - Cambios: migración `00NN_limite_tasa_invitar` (siguiente número libre, hoy `0035`), `RateLimits`/`RATE_LIMIT_VARS`, `limit_invite(tenant_id, usuario_id)` y ventana opcional en `_enforce`, `.env.example` (tres variables comentadas, sin valores reales).
- **Archivos probables:** `backend/migrations/versions/00NN_limite_tasa_invitar.py` (nuevo), `backend/app/config.py`, `backend/app/auth/limits.py`, `backend/tests/test_migrations.py`, `backend/tests/test_catalog_rls.py`, `backend/tests/test_config.py`, `backend/tests/test_rate_limits.py`, `.env.example`.
- **Verificación:** `uv run alembic upgrade head && uv run alembic downgrade -1 && uv run alembic upgrade head` en la base local; `pytest -q tests/test_migrations.py -k limite_tasa_invitar tests/test_catalog_rls.py tests/test_config.py tests/test_rate_limits.py` verde; ruff limpio. No se migra ninguna base remota (lo hace el humano con `migrar.yml`).
- **Dependencia:** ninguna (puede ir antes que T1; no se agrupa con T1 porque las dos son áreas de `security-reviewer`).
- **Agente y revisión:** implementer; reviewer + security-reviewer (migración, límites, claves).

## T3 — `POST /invitaciones`: límite, campo `correo` y envío tras el `COMMIT`

- **Resultado:**
  - Pruebas primero en `backend/tests/test_invitaciones_correo.py` (nuevo) y `test_invitaciones_crear.py`: A3 (buzón `carpeta` en `tmp_path`: `.eml` con el destinatario, `enviando`; apagado → `desactivado` sin archivo; dirección no simple → `no_entregable` sin archivo); **A4** (correo con cuenta en la misma empresa, en otra y sin cuenta: mismo código, claves y `correo`, envío programado en los tres; un doble de `usuario`/`buscar_login` que falle si la ruta lo consulta); **A5** (fallo forzado del `COMMIT` → `5xx` y cero envíos); A6 por la API (tercera invitación con umbral 2 → `429` sin fila ni correo; `503` al fallar el contador); A8 (`caplog` `DEBUG` sin correo, token, enlace, clave, nombre de empresa ni de quien invita, también con envío fallido y sin cupo); el contenido del `.eml` lleva el nombre de la empresa (ficha o, sin ficha, `tenant.nombre`) y el de quien invita; contador `403` y `401` sin cambios. `test_openapi.py` y `test_roles.py` (A9). `test_no_secrets_in_logs.py` suma crear invitación.
  - Cambios: `invitaciones/routes.py` (orden del plan §1), `invitaciones/correo.py` (nuevo: `programar`, patrón de `aviso.py`), `openapi.yaml` (`correo` en `InvitacionCreada`, `429` y `503`), `cd web && npm run api:types`.
- **Archivos probables:** `backend/app/invitaciones/routes.py`, `backend/app/invitaciones/correo.py` (nuevo), `backend/app/invitaciones/service.py` (solo si hace falta un ayudante), `backend/openapi.yaml`, `web/src/lib/api/schema.d.ts`, `backend/tests/test_invitaciones_correo.py` (nuevo), `backend/tests/test_invitaciones_crear.py`, `backend/tests/test_openapi.py`, `backend/tests/test_no_secrets_in_logs.py`.
- **Verificación:** `pytest -q tests/test_invitaciones_correo.py tests/test_invitaciones_crear.py tests/test_invitaciones_aceptar.py tests/test_openapi.py tests/test_roles.py tests/test_no_secrets_in_logs.py` verde; suite backend completa sin regresiones frente a `MEMORY.md`; ruff limpio; `cd web && npm run typecheck` limpio (el `schema.d.ts` regenerado puede romper `Usuarios.tsx` si el tipo exige `correo`: se arregla con el mínimo en T3 y la pantalla en T4).
- **Dependencia:** T1, T2; commit de 025 T1 (`openapi.yaml`/`schema.d.ts`).
- **Agente y revisión:** implementer; reviewer + security-reviewer (auth, invitaciones, oráculo, logs, correo).
- **Condiciones del security-reviewer (T2) para T3:**
  - `limit_invite(identity.tenant_id, identity.usuario_id)` con `uuid.UUID` del token autenticado, nunca del cuerpo ni de la URL; prueba de que un cuerpo con ids de otro tenant no cambia la clave contada (opcional: anotar `uuid.UUID` y `isinstance` en `limits.py`).
  - Orden: autenticación → rol `admin` en servidor (contador 403 sin contar) → validar cuerpo → `limit_invite` → `INSERT`; 401/403 no suman; 429/503 no dejan fila ni envían correo.
  - Contador en transacción propia confirmada (`contar_intentos`, req. 11), nunca dentro de `tenant_session`; sin `give_back` si falla el `INSERT`/`COMMIT`.
  - `Cache-Control: no-store` en 201, 429 y 503 de `POST /invitaciones` (pendiente de T2).
  - Ni respuestas 429/503 ni logs llevan `tenant_id`, `usuario_id`, correo ni claves; sumarlo a `test_no_secrets_in_logs.py`.
  - `docker-compose.yml:68-71`: pasar las tres `RATE_LIMIT_INVITAR_*` con `${VAR:-}` (precedente `RATE_LIMIT_PLAT_*` de la 017), sin valores literales.
  - Aislamiento: el admin A agota el cupo de su empresa; el admin B de otra empresa crea su invitación con 201 en `TENANT_B` y A no la ve.
- **Condiciones del security-reviewer y del reviewer (T1) para T3:**
  - `empresa` sale de la base (ficha `empresa` o, sin ficha, `tenant.nombre`) del tenant del token; `invita` es el `usuario.nombre` de la identidad autenticada; nunca del cuerpo ni de la URL. Prueba: un cuerpo con `empresa`/`nombre` inyectados no cambia el `.eml`.
  - `limit_invite` antes del `INSERT` y de programar el envío; un 429/503 no llama a `enviar_invitacion`.
  - Alinear la plantilla con H-3: en `plantillas.py` (~:206), rechazar con `DatoNoValido` lo que `normalize_display_name` no acepte; pruebas con `"A\x85B"`, `"A B"`, `"A‮B"`.
  - Si un nombre guardado no es válido para la plantilla, el correo no sale y la respuesta igual dice `enviando`: decidir si se valida antes del `COMMIT` o se acepta y documenta.
  - **Decidido: A, humano, 2026-12-08** (cupo compartido `MAX_CONCURRENCIA = 4` con la recuperación; una ráfaga de invitaciones con SMTP lento puede hacer descartar recuperaciones de otros tenants): (a) reservar hilos para la recuperación (semáforo propio de invitación de 2–3 dentro del de 4), recomendado; o (b) aceptar el riesgo y documentarlo. En ambos casos, prueba de que el descarte solo registra tipo, `request_id` y `descartados`.
  - Aislamiento: el `.eml` de una invitación de `TENANT_A` no contiene el nombre de la empresa ni del admin de `TENANT_B`.
- **Notas (implementer, 2026-12-08, sin commit, pendiente de reviewer y security-reviewer):**
  - Pruebas primero: `tests/test_invitaciones_correo.py` (nuevo, 17 casos; 13 en rojo antes del cambio de la ruta), 16 casos nuevos en `test_correo_invitacion.py` (en rojo los de H-3 y el del cupo reservado), `test_roles.py` (401/403 no cuentan), `test_rate_limit_config.py` (las tres `RATE_LIMIT_INVITAR_*` en `SETTINGS`: en rojo la de `docker-compose.yml`), `test_openapi.py` (`/invitaciones` en `LIMITED` para 429/503; `correo` en el 201), `test_invitaciones_crear.py` (`correo` en las claves; `desactivado` sin `CORREO_MODO`), `test_no_secrets_in_logs.py` (flujo con correo en `carpeta`, 429 y 503 al invitar; escrito después del cambio de la ruta).
  - Ruta: autenticación → rol (`require_role`) → cuerpo → `limit_invite(user.tenant_id, user.usuario_id)` → `INSERT` → `invitaciones/correo.py::programar` (patrón de `aviso.py`: `after_this_request` solo con 201 y `call_on_close`). `programar` no lee `usuario`; la empresa sale de `empresa_service.obtener(session)` o `current_user().tenant_nombre`, quien invita de `current_user().nombre`.
  - **Cupo (opción A):** `MAX_INVITACIONES = 2` dentro de `MAX_CONCURRENCIA = 4` (constante y parámetro del constructor, como `MAX_CONCURRENCIA`; no por entorno). Con 2 quedan 2 hilos para recuperación y aviso, y dos invitaciones pueden salir a la vez con SMTP lento. La invitación toma primero su cupo y luego el global; sin uno u otro se descarta con el mismo log y el mismo `descartados`. Con un cupo global de 1 (solo pruebas) la reserva queda en 1. Recuperación y aviso sin cambios (huellas A2 verdes).
  - Nombre guardado fuera de H-3: **se acepta y se documenta** (no se valida antes del `COMMIT`): todas las escrituras de `usuario.nombre`, `tenant.nombre` y `empresa.nombre` ya pasan `normalize_display_name`; solo un dato anterior a H-3 podría fallar. Respuesta `enviando`, sin correo, log solo `tipo=DatoNoValido` y `request_id` (prueba `test_stored_name_outside_the_rule_answers_enviando_but_sends_nothing`).
  - H-3 en `plantillas.py::_nombre`: rechaza lo que `normalize_display_name` no acepta y usa su valor normalizado. La condición dice `"A B"`, pero en el archivo es un espacio ASCII (nombre válido); se probaron U+2028, U+2029 y U+200B como intención probable, además de `"A\x85B"` y `"A‮B"`.
  - `Cache-Control: no-store` en 201/429/503: ya lo pone `app.auth.http` para todo `/invitaciones`; lo fijan las pruebas. `typecheck` web limpio sin tocar `Usuarios.tsx`.
  - Verificación (2026-12-08): lista de T3 + `test_correo_invitacion.py`, `test_correo.py`, `test_rate_limits.py`, `test_rate_limit_config.py`: 718 pasan, 1 omitida, 2 fallos de la 024 C1 en curso (otra sesión: `/usuarios` en `test_openapi.py`). Suite completa: 4298 pasan, 9 omitidas, 8 fallos + 1 error: 3 preexistentes, 3 de la 024 C1 en curso (`test_openapi.py` ×2, `test_usuarios_cambio_api.py::test_h1_…`), `test_activos_parecidos.py::test_no_role_receives_a_price` ×2 (intermitente: un UUID aleatorio contenía «4321») y el error de `test_xlsx_sondas.py` (pasan aislados: 171). `ruff check` y `ruff format --check` limpios; `npm run typecheck` limpio.
  - Revisión (2026-12-08): reviewer APROBADO CON AJUSTES TRIVIALES (escapes Unicode en pruebas); security-reviewer APROBADO.

## T4 — Pantalla «Invitar» y su resultado en `/app/usuarios`

- **Resultado:**
  - Pruebas primero en `web/src/routes/admin/Usuarios.test.tsx`: los tres estados de `correo` (texto de req. 13 y D1, «Copiar enlace» presente y funcional en los tres); `429` → mensaje de límite y formulario conservado; descripción del diálogo neutra (no promete el correo). Guarda de la 025 (`textoEmpresa.test.ts`) en verde.
  - Cambios: `Resultado` y `DialogoInvitar` de `Usuarios.tsx` (plan §7); mapeo del `429` si `cliente.ts` no lo trae.
  - Capturas en navegador real (skill `browser-qa`) del diálogo y de los tres resultados a 375 y 1440 px, con la base local y `CORREO_MODO=carpeta` (y apagado para `desactivado`). Notas de diseño para `docs/08` abajo.
- **Archivos probables:** `web/src/routes/admin/Usuarios.tsx`, `web/src/routes/admin/Usuarios.test.tsx`, `web/src/lib/api/cliente.ts` (solo si hace falta).
- **Verificación:** `npm test -- Usuarios textoEmpresa` verde; `npm test` completo sin regresiones; lint y typecheck limpios; capturas adjuntas en las notas.
- **Dependencia:** T3; 025 T2 y 024 T5 hechas.
- **Agente y revisión:** designer; reviewer (y security-reviewer solo si cambia cómo se maneja el enlace o el token en la web; hoy no cambia).
- **Condiciones del security-reviewer (T3) para T4:**
  - La UI no muestra nada distinto según exista o no la cuenta invitada.
  - Usa solo los tres valores de `correo`.
  - Con `enviando`, muestra el texto de D1 y siempre «Copiar enlace».
  - El token nunca va a `console`, a la URL de la pantalla ni a analítica.

## T5 — Correo visto en navegador y recorrido completo local

- **Resultado:** con la base local, `CORREO_MODO=carpeta` y `URL_PUBLICA` local: invitar desde `/app/usuarios`, abrir el `.eml` del buzón, renderizar su parte HTML en el navegador a 375 y 1440 px (capturas), revisar jerarquía y texto (el designer puede ajustar redacción y estilos en línea de `componer_invitacion` sin cambiar el contenido obligatorio del req. 6, con sus pruebas de T1 actualizadas antes), abrir el enlace, aceptar y entrar. Anotar diferencias con `docs/08` (sección del correo de recuperación) para T6. Sin datos reales.
- **Archivos probables:** `backend/app/correo/plantillas.py` y su prueba solo si hay ajustes de texto o estilo; notas en esta `tasks.md`.
- **Verificación:** capturas del correo a 375 y 1440 px y del recorrido adjuntas; `pytest -q tests/test_correo.py` verde (A2 sigue verde si se tocó el marco).
- **Dependencia:** T4.
- **Agente y revisión:** designer (skill `browser-qa`); reviewer; security-reviewer si cambia `plantillas.py`.
- **Condiciones del security-reviewer (T3) para T5:** el `.eml` visto en navegador no carga recursos externos; su único enlace es `URL_PUBLICA/invitacion#…`; el nombre de la empresa va escapado.

## T6 — Documentación (cierre)

- **Resultado:** aplicar la tabla «Cambios a la documentación» de `spec.md` **con el texto aprobado por el humano el 2026-12-07** (Q2, Q3): `docs/01:13`, `docs/05` (T5 y fila P39), `docs/02:63`, `docs/03` (`limite_tasa`, `usuario.email`), `docs/07` CU-ACC-02, `docs/08` (estados de Usuarios `:728`, sección «Correo de invitación», notas del designer de T4 y T5), `docs/09` (`RATE_LIMIT_INVITAR_*`, `CORREO_MODO` activa también las invitaciones, SPF/DKIM). **ADR:** Q2 aprobada y escritura en `docs/adr/` autorizada de forma explícita por el humano (2026-12-07): copiar `adr-borrador.md` a `docs/adr/ADR-006-correo-global-un-correo-por-empresa.md` (sin la nota de borrador, estado «Aceptado») y sumar la fila al índice `docs/adr/README.md`. Al cerrar, el `coordinator` actualiza `MEMORY.md` (spec 026, head de migraciones, H-2 decidido).
- **Archivos probables:** `docs/01-alcance-mvp.md`, `docs/02-arquitectura.md`, `docs/03-modelo-datos.md`, `docs/05-preguntas-abiertas.md`, `docs/07-casos-de-uso-y-modulos.md`, `docs/08-diseno-visual.md`, `docs/09-despliegue.md`, (autorizado) `docs/adr/ADR-006-…md` y `docs/adr/README.md`; esta `tasks.md`.
- **Verificación:** `rg -n "siguen sin correo" docs/05-preguntas-abiertas.md` solo dentro de la nota histórica de T5; `rg -n -i "cl[ií]nica" docs/08-diseno-visual.md` sin resultados nuevos; el reviewer compara cada texto citado en `docs/08` con `Usuarios.tsx` y `plantillas.py`, y `docs/03` con la migración de T2.
- **Dependencia:** T1–T5; 024 T6 y 025 T4 hechas (mismos párrafos).
- **Agente y revisión:** implementer (modo docs); reviewer.
- **Nota para T6 (de T2):** la ventana fija alineada a medianoche UTC permite hasta el doble del umbral cerca del cambio de día (igual que los demás límites de `limite_tasa`); documentarlo en `docs/09` o `docs/03`.
- **Nota para T6 (arreglo del CI, 2026-12-07):** Al copiar el texto de `spec.md:113` a `docs/01:13`, restaurar el enlace `[ADR-006](adr/ADR-006-correo-global-un-correo-por-empresa.md)` (relativo a `docs/`).
- **Para documentar (revisiones de T3):**
  - Riesgo residual R1.
  - Un nombre anterior a H-3 no se envía y se detecta por el log «Correo de invitación no enviado … tipo=DatoNoValido».
  - Cupo reservado `MAX_INVITACIONES = 2` de `MAX_CONCURRENCIA = 4`.
  - O1: `limit_invite` abre una segunda conexión del pool mientras `tenant_session` sigue abierta (mismo patrón que `limit_platform_action`). Ajustar el docstring de `contar_intentos` en `app/db.py:556` o documentarlo (pendiente: el código de `app/db.py` no se toca en esta tarea).
  - Las tres `RATE_LIMIT_INVITAR_*` y sus rangos (`RATE_LIMIT_INVITAR_CREADOR` 1–10000, `RATE_LIMIT_INVITAR_EMPRESA` 1–10000, `RATE_LIMIT_INVITAR_WINDOW_SECONDS` 60–86400) en `docs/09`.

## Pendiente del humano

- ~~G1–G3, Q1–Q3 y D1–D5~~: **hecho (humano, 2026-12-07)**. G1–G3 aprobadas; Q1 sin logo (mejora futura por `/sdd-change`), Q2 ADR-006 aceptado y copia a `docs/adr/` autorizada en T6, Q3 textos confirmados; D1–D5 confirmadas.
- G1–G3 de la 024 (Q1/Q2 de su spec): bloquean 026 T4 y T6 hasta que se aprueben.
- Tras pasar a `main`: un envío real por SMTP a una cuenta de Gmail y otra de Outlook (bandeja de entrada, no spam; SPF/DKIM/DMARC del remitente; botón y enlace funcionan en el teléfono). R4.
- Si `RATE_LIMIT_INVITAR_*` necesita otros valores en producción, fijarlos en Coolify.

## Notas de las tareas

(Cada tarea anota aquí el número de migración usado, las capturas, las notas de diseño para `docs/08` y los hallazgos de las revisiones.)

### T2 (2026-12-07, sin commit, pendiente de reviewer y security-reviewer)

- **Migración:** `0035_limite_tasa_invitar` (revisa `0034_membresia_auditoria`; era el siguiente número libre al crearla). Head resultante: `0035_limite_tasa_invitar`. **Siguientes desde 0036.** Patrón de `0025`: nombre del `CHECK` leído del catálogo, `ALTER` sin parámetros y fallo sin SQL, `downgrade` borra solo `invitar_creador`/`invitar_empresa` y, si no puede (RLS de la purga sin superusuario), falla con «no puede revertirse … flask purgar-limite-tasa».
- **Configuración:** `RateLimits.invitar_creador = 30`, `invitar_empresa = 60`, `invitar_window_seconds = 86400` (D2); `RATE_LIMIT_INVITAR_CREADOR` (1–10000), `RATE_LIMIT_INVITAR_EMPRESA` (1–10000), `RATE_LIMIT_INVITAR_WINDOW_SECONDS` (60–86400).
- **`limit_invite(tenant_id, usuario_id)`:** claves `invite_creator_key`/`invite_tenant_key` (HMAC con `derive_key` y contextos propios `limite-tasa-invitar-creador`/`limite-tasa-invitar-empresa`); `_enforce` admite una ventana opcional (por defecto la global) y `_check` recibe la ventana para el `Retry-After`. Las demás `limit_*` no cambian. Aún no se llama desde ninguna ruta (T3).
- **Pruebas tocadas fuera de la lista probable:** `tests/test_plataforma_catalogo.py::test_limite_tasa_accepts_the_platform_login_scopes` (contaba 12 ámbitos y miraba los 4 últimos; ahora mira las posiciones 8–11 y los 2 nuevos al final) y `tests/test_recuperacion_tabla.py::test_limite_tasa_scope_check_is_a_single_named_constraint` (compara el `CHECK` entero; suma los 2 ámbitos nuevos).
- **Suite backend (2026-12-07):** 4088 pasan, 9 omitidas, 3 fallos preexistentes ajenos (`test_revisar_conexiones` TLS y los dos `test_huella_coincide_con_la_plantilla_local`).
- **Pendiente del humano — `.env.example`:** la regla de permisos de la sesión impide leer `.env.*`; no se tocó. Añadir, comentadas: `# RATE_LIMIT_INVITAR_CREADOR=30`, `# RATE_LIMIT_INVITAR_EMPRESA=60`, `# RATE_LIMIT_INVITAR_WINDOW_SECONDS=86400`.
- **Desviación a decidir:** `docker-compose.yml` pasa cada `RATE_LIMIT_*` a la API (`${VAR:-}`), pero el plan no lo nombra; no se tocó, así que en `docker compose` local las tres variables nuevas no llegan a la API (usa los valores por defecto). Coolify las pasa por su entorno. Si se quiere la misma regla, es una línea por variable en `docker-compose.yml` y sumarlas a `SETTINGS` de `tests/test_rate_limit_config.py`.
- **Revisión (2026-12-07):** reviewer APROBADO CON AJUSTES TRIVIALES; security-reviewer APROBADO. Ajustes aplicados en modo commit: prueba `test_recover_limit_keeps_the_global_window` (`test_rate_limits.py`) y estas notas; condiciones para T3 en su sección.
