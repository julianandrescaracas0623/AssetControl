# Tasks 024 — Usuarios de la empresa (regularización)

Diez tareas, cada una ≤ 1 día. T1–T6: solo pruebas, revisión y documentación (no cambian código de producción ni migraciones). **T7–T10 (cambio C1, `spec.md` «Cambios de alcance»): sí cambian código y crean una migración**; G1–G3 del cambio pendientes de aprobación. Si una prueba nueva falla contra el código existente, se para, se anota aquí el hallazgo y la corrección se documenta con `/sdd-change` antes de implementarla.

Verificación común backend: `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q <archivo>`, `uv run ruff check .` y `uv run ruff format --check .`. Web: `cd web && npm test -- Usuarios`, `npm run lint`, `npm run typecheck`.

**Estado:** G1–G3 aprobadas por el humano el 2026-12-07 (Q1, Q2). Q1: «Confirmarlo tal cual» (entra al MVP cambiar rol y desactivar/reactivar a otras personas, sin cambiarse a sí mismo, con auditoría). Q2: «No por ahora» (sin lectura de `membresia_auditoria`; mejora futura).

**Orden de ejecución (vigente desde C1, 2026-12-07):**
1. ~~T4~~ (hecha: hallazgos abajo) y ~~T1~~ (53d5b4b).
2. **T2** — pruebas de 0033/0034 tal como están (antes de editar 0034 en T7).
3. **T7** — H2: guarda del `downgrade` de 0034 (+ H7).
4. **T8** — H1: migración nueva, API y contrato (backend completo en un commit).
5. **T9** — H6 + H4 + endurecimiento de pruebas de la revisión de T1.
6. **T10** — H1 en la web (justo después de T8; `main` no se integra entre T8 y T10, R9).
7. **T3** — pruebas de API faltantes, ya con el cuerpo de cuatro claves.
8. **T5** — navegador real (incluye el `409 estado_cambiado` con dos pestañas).
9. **T6** — documentación (cierre, incluye C1).

Todas en serie: T2, T7, T8 y T9 tocan áreas de `security-reviewer` y no se agrupan. `backend/tests/test_migrations.py` y `test_rate_limits.py` están modificados en el árbol por la spec 026 (otra sesión): `git add` solo con rutas y cambios propios; si chocan, avisar al coordinator.

## T1 — Pruebas SQL de `acceso.cambiar_membresia`: tenant, actor, GUC, candado y último admin (A6, A9, A14, A17, A19)

- **Resultado:** archivo de pruebas ejecutable que llama a la función con el rol de aplicación y fija:
  - (a) `p_tenant = TENANT_B` con `p_actor = ADMIN_A` → `42501 no_autorizado`, sin cambio en `membresia` de B ni filas de auditoría;
  - (b) `p_actor` contador de A, admin desactivado de A o UUID inexistente → `42501`, sin cambios;
  - (c) tras éxito y tras cada rechazo controlado, las 14 GUC `app.auth_*` (incluidas `app.auth_membresia_tenant` y `app.auth_membresia_usuario`) quedan vacías en la transacción;
  - (d) con el candado `plataforma_membresia:<TENANT_A>` tomado en exclusivo por otra conexión, la llamada da `55P03 membresia_ocupada` sin cambios ni auditoría (y por la API, `503` sin auditoría);
  - (e) carrera: `ADMIN_A` y `CAMBIANTE_A` (ambos admin) se degradan mutuamente en dos conexiones concurrentes → una gana y la otra recibe `42501`; al final queda al menos un admin activo y una sola fila `rol_cambiado`.
- **Archivos probables:** `backend/tests/test_cambiar_membresia_sql.py` (nuevo), `backend/tests/acceso_db.py` (solo si falta un ayudante de conexión de la app, sin cambiar semilla).
- **Verificación:** `PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_cambiar_membresia_sql.py tests/test_usuarios_cambio_api.py` verde; `ruff check` y `ruff format --check` limpios.
- **Dependencia:** T4.
- **Agente y revisión:** implementer; reviewer + security-reviewer (aislamiento por tenant, GUC/RLS, candado).
- **Publicada en `develop` (53d5b4b).** Las observaciones de la revisión de seguridad de T1 (`statement_timeout` en ayudantes del candado, `app.tenant_id` tras éxito, refresh de otras membresías, `P0002` exacto) pasan a T9. Al cambiar la firma de la función, T8 adapta el ayudante de llamada de este archivo.
- **Hecho (2026-12-07):** `backend/tests/test_cambiar_membresia_sql.py` (nuevo, 43 pruebas; base temporal propia de `acceso_db`, sin cambiar la semilla ni `acceso_db.py`). Cubre (a) `p_tenant = B` con actor de A (también con `app.tenant_id = B`) → `42501`; persona de A con `p_tenant = B` → `42501` (actor ADMIN_A) o `P0002` (actor ADMIN_B), nunca un cambio; (b) actor contador, admin desactivado, UUID inexistente y admin de B → `42501`; (c) las 14 GUC vacías tras éxito y «sin cambios» (con y sin GUC de B fijadas antes) y sin cambios tras cada rechazo y tras `55P03` (leídas tras `ROLLBACK TO SAVEPOINT`); (d) candado real tomado por otra conexión → `55P03 membresia_ocupada` tras ~5 s sin cambios ni auditoría, por la API `503` sin auditoría ni eco del código, y el candado de B no bloquea a A; (e) carrera ordenada (el segundo espera el candado, comprobado en `pg_locks`, y recibe `42501`), carrera simultánea con barrera (uno gana) y carrera por la app con `tenant_session` real (`read committed` en las dos), siempre ≥ 1 admin activo y una sola fila `rol_cambiado`; (f) H3: con `app.auth_membresia_tenant`/`_usuario` de B fijadas, `buscar_login`, `validar_invitacion`, `aceptar_invitacion`, `solicitar_recuperacion`, `restablecer_contrasena` y `cambiar_password_propio` dan la misma salida que sin ellas y no cambian `membresia` ni `refresh_token` de B. **Ninguna prueba falla contra el código actual: sin hallazgos, sin `xfail`.** Nota de la prueba: una GUC nunca definida se lee `NULL` y tras `ROLLBACK TO SAVEPOINT` queda `''`; se tratan igual (vacía). Pruebas: `pytest -q tests/test_cambiar_membresia_sql.py tests/test_usuarios_cambio_api.py` 71 pasan; `-k "membresia or usuarios"` 218 pasan; `ruff check .` limpio; `ruff format --check` limpio en el archivo nuevo (el global marca `test_migrations.py` y `test_rate_limits.py`, modificados en el árbol por otro trabajo en curso, no por T1).

## T2 — Pruebas de las migraciones 0033 y 0034 al patrón de 0027–0032 (A21, A22)

- **Resultado:** en `test_migrations.py`: `test_0033_up_down_up_touches_only_its_objects` (solo la función, las cuatro políticas y el `GRANT UPDATE (rol, activa)`), `test_0033_downgrade_keeps_the_changed_roles_and_activations`, `test_0033_failed_statement_does_not_leak_the_sql`, `test_0033_without_auth_owner_fails_with_a_clear_message`, `test_0033_body_clears_every_auth_guc` (las 14), y para 0034 `failed_statement_does_not_leak_the_sql` y `without_auth_owner_fails_with_a_clear_message`. No se toca el `downgrade` de 0034 en ninguna base con datos reales.
- **Archivos probables:** `backend/tests/test_migrations.py`.
- **Verificación:** `PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_migrations.py -k "0033 or 0034"` verde; ruff limpio.
- **Dependencia:** T4; se ejecuta después de T1 (no se agrupan porque tocan áreas de `security-reviewer`).
- **Agente y revisión:** implementer; reviewer + security-reviewer (privilegios del migrador, C5/C8, dueño `auth_owner`).
- **Hecho (2026-12-07, sin commit, pendiente de revisión):** **cambio de archivo respecto de lo previsto:** las pruebas van en `backend/tests/test_migraciones_usuarios_024.py` (nuevo), no en `test_migrations.py`, porque ese archivo tiene cambios sin publicar de la spec 026 en el árbol compartido; se importan sus ayudantes y fixtures (`migrate_env`, `_empresas_state`, `_public_state`, `_load_migration`, `_FakeOp`, `alembic_config`). Todas migran a revisiones explícitas (0032/0033/0034), nunca a `head`: pasan con o sin la 0035 de la 026. 10 pruebas: `test_0033_up_down_up_touches_only_its_objects` (solo la función, las cuatro políticas `{auth_owner}` y `UPDATE (rol, activa)`; además fija dueño `auth_owner`, `SECURITY DEFINER`, `STRICT`, `lock_timeout=5s`, `search_path`, ACL solo app + dueño, sin `PUBLIC`; sin residuos C5/C8), `test_0033_downgrade_keeps_the_changed_roles_and_activations` (cambios hechos por la función como la app, incluido el refresh revocado), `test_0033_failed_statement_does_not_leak_the_sql`, `test_0033_without_auth_owner_fails_with_a_clear_message` (upgrade y downgrade), `test_0033_body_clears_every_auth_guc` (las 14 = las 12 de 0026 + 2; `_CLEAR` tres veces en 0033 y 0034: al entrar y antes de cada salida normal), `test_0034_failed_statement_does_not_leak_the_sql`, `test_0034_without_auth_owner_fails_with_a_clear_message` (upgrade y downgrade; el nombre se cambia en `_m33`, que es donde 0034 lo comprueba) y `test_0034_downgrade_today_drops_the_audit_rows` (solo base temporal: con dos filas de auditoría el downgrade baja y la tabla desaparece; **documenta R4/H2 y T7 debe cambiarla**: fijar `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA=si` o esperar el `RuntimeError`). **Ninguna falla contra el código actual; sin hallazgos nuevos.** Pruebas: `pytest -q tests/test_migraciones_usuarios_024.py` 10 pasan (tres corridas); con `tests/test_migrations.py -k "0033 or 0034 or 024"` 19 pasan; `ruff check` y `ruff format --check` limpios en el archivo nuevo.

## T3 — Pruebas de API faltantes (A4, A7, A18)

- **Resultado:** en `test_usuarios_cambio_api.py`: `usuario_id` inexistente → `404 no_encontrado` sin auditoría; con `caplog` en `DEBUG`, ninguna respuesta (200, 400, 404, 409, 503) deja en logs el cuerpo, el nombre ni el correo de la persona afectada; confirmar que el recorrido de `url_map` de `test_cambio_password.py` incluye `usuarios.cambiar` (si no, prueba explícita de `403 cambio_password_requerido` para `PUT /usuarios/{id}`).
- **Archivos probables:** `backend/tests/test_usuarios_cambio_api.py`; `backend/tests/test_cambio_password.py` solo si hace falta la prueba explícita.
- **Verificación:** `PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_usuarios_cambio_api.py tests/test_cambio_password.py` verde; ruff limpio.
- **Ajuste C1:** se ejecuta después de T10; los cuerpos llevan las cuatro claves y la prueba de `caplog` incluye también `409 estado_cambiado`.
- **Dependencia:** T4; T8 (cuerpo nuevo).
- **Agente y revisión:** implementer; reviewer + security-reviewer (logs y datos personales).

## T4 — Auditoría de seguridad del código existente (A24, Q3)

- **Resultado:** informe del `security-reviewer` (solo lectura) sobre `backend/app/usuarios/`, `backend/app/db.py::cambiar_membresia`, `backend/migrations/versions/0033_usuarios_cambiar_membresia.py`, `0034_membresia_auditoria.py`, `backend/openapi.yaml` (`/usuarios/{usuario_id}`) y `web/src/lib/usuarios.ts`, contra los req. 1–17 de `spec.md` y con las pruebas existentes (tabla de criterios de `spec.md`); sus hallazgos orientan T1–T3, cuyas pruebas revisa después el `security-reviewer` en cada tarea. Responde Q3 (¿exigir `p_tenant = app.tenant_id` dentro de la función?), confirma las «alternativas evitadas» de `plan.md` y registra el commit de origen con `git log --diff-filter=A --format="%h %ad %s" -- backend/migrations/versions/0033_usuarios_cambiar_membresia.py backend/migrations/versions/0034_membresia_auditoria.py backend/app/usuarios/routes.py`. Veredicto: APROBADO / CAMBIOS REQUERIDOS / BLOQUEANTE. Los hallazgos se anotan en una tabla al final de este archivo; los que exijan código o migración pasan a `/sdd-change`.
- **Archivos probables:** ninguno de código; esta `tasks.md` (sección de hallazgos, la escribe el coordinator o el planner con el informe).
- **Verificación:** informe entregado con veredicto y cada req. 1–17 marcado; Q3 respondida.
- **Dependencia:** ninguna (primera tarea del orden de ejecución).
- **Agente y revisión:** security-reviewer; el coordinator decide con el humano lo que salga.

## T5 — Verificación de `/app/usuarios` en navegador real a 375 y 1440 px (A23)

- **Resultado:** con la base local y `flask sembrar-contador` (docs/10 §7c), recorrido como admin: «Pasar a contador» / «Hacer administrador», «Desactivar» con confirmación, «Reactivar», fila propia sin acciones, y mensajes `409` del servidor (p. ej. forzando el propio cambio por API). Capturas a 375 y 1440 px; notas de lo que difiere de `docs/08` (hoy la fila «Usuarios» de la tabla de estados dice `[PENDIENTE]` y §8 no describe estas acciones) para que T6 las pase a `docs/08`. Sin cambios de código; si aparece un defecto visual, se anota y se abre tarea aparte.
- **Archivos probables:** ninguno de código; notas en esta `tasks.md`.
- **Verificación:** capturas a 375 y 1440 px adjuntas en las notas; `npm test -- Usuarios` verde (sin cambios).
- **Ajuste C1 (A34):** además, con dos pestañas de dos admins (o la misma sesión en dos pestañas): en la primera desactivar a una persona; en la segunda, sin recargar, pulsar «Pasar a contador» sobre ella → aviso con el mensaje de `409 estado_cambiado`, lista releída y la persona sigue desactivada. Captura del aviso a 375 y 1440 px.
- **Dependencia:** T10 (web con estado esperado); se ejecuta después de T3 por el orden de ejecución.
- **Agente y revisión:** designer (skill `browser-qa`); reviewer.

## T6 — Documentación (cierre)

- **Resultado:**
  - `docs/03-modelo-datos.md`: tabla `membresia_auditoria` (columnas, CHECK, FK compuestas, índice, RLS, inmutable); en `membresia`, que `auth_owner` puede `UPDATE (rol, activa)` solo vía `acceso.cambiar_membresia`; las cuatro políticas `dueno_*_cambiar*`.
  - `docs/02-arquitectura.md`: en «Autenticación y autorización», el cambio de rol y activación por el admin de la empresa (función, candado compartido, revocación de refresh, efecto en la siguiente petición, `409 cambio_propio_no_permitido`/`ultimo_admin`, `503`). **C1:** concurrencia optimista por estado esperado (`rol_esperado`/`activa_esperada`, `409 estado_cambiado`, orden «idéntico antes que esperado») junto a la de los activos (`If-Match`/`412`) y por qué difieren; `40P01`/`40001` → `503`; Q3 como riesgo residual aceptado (solo la app tiene `EXECUTE`, tenant del JWT verificado, actor de `current_user()`; quien ejecute SQL como la app ya puede falsificar `app.tenant_id`); H5 (la regla de último admin depende de `READ COMMITTED`); H8 (cambios desde la consola en `plataforma_auditoria`, no en `membresia_auditoria`).
  - `docs/09-despliegue.md` línea ~119: head = la migración de C1 (número real de T8). Nota de despliegue de C1: respaldo previo, migrar y después desplegar; entre ambos `PUT /usuarios/{id}` da `500` (R6). Mención de `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA` en la sección de revertir.
  - `docs/08-diseno-visual.md`: acciones de la pantalla Usuarios de la empresa y fila de estados, con las notas de T5 (incluido el aviso de `409 estado_cambiado`).
  - `docs/05-preguntas-abiertas.md`: P17 resuelta por el humano el 2026-12-07 (Q1 «Confirmarlo tal cual»: el admin de la empresa cambia el rol y desactiva o reactiva a otras personas, sin cambiarse a sí mismo, con auditoría; Q2 «No por ahora»: sin vista de la auditoría).
  - `docs/07`: CU-ACC-05 sin `[PENDIENTE]` (entra al MVP tal como está implementado) y el caso de uso de cambiar rol.
  - `docs/01-alcance-mvp.md`, si corresponde: en «Usuarios y acceso», que el admin cambia el rol y desactiva o reactiva a otras personas de su empresa; la vista del historial de auditoría queda fuera (mejora futura).
  - `docs/03-modelo-datos.md` (C1): firma de siete argumentos de `acceso.cambiar_membresia`.
  - `MEMORY.md`: head real tras C1 y «siguientes desde» el número siguiente (corrige «siguientes desde 0033»), spec 024 en la sección 1, H3 como deuda.
- **Archivos probables:** `docs/02-arquitectura.md`, `docs/03-modelo-datos.md`, `docs/05-preguntas-abiertas.md`, `docs/07`, `docs/08-diseno-visual.md`, `docs/09-despliegue.md`, `docs/01-alcance-mvp.md` si corresponde; `MEMORY.md`.
- **Verificación:** `grep` de `0032` en `docs/09` sin la frase «migra hasta la última (0032»; `membresia_auditoria` presente en `docs/03`; `estado_cambiado` presente en `docs/02`; el reviewer comprueba que `docs/03` coincide con 0033/0034 y la migración de C1, y `docs/08` con el código de `Usuarios.tsx`.
- **Dependencia:** T1–T5 y T7–T10 (última del orden de ejecución; T5 para `docs/08`).
- **Agente y revisión:** implementer (modo docs); reviewer. Sin `docs/adr/`.

## Cambio C1 — tareas T7–T10

Requisitos 18–25 y criterios A25–A34 de `spec.md`; diseño en `plan.md` («Cambio C1»). Pruebas primero en cada una: se escriben, se ven fallar por la razón esperada y después se implementa. Revisión obligatoria: `reviewer` + `security-reviewer` (auth, SQL, migración) en T7, T8 y T9; `reviewer` en T10 (y `security-reviewer` si cambia algo más que el cuerpo y el aviso).

## T7 — H2: el `downgrade` de 0034 se niega a borrar la auditoría con filas (+ H7) (A30)

- **Resultado:** `0034_membresia_auditoria.downgrade()` comprueba, antes de cualquier otra sentencia y como dueño de la tabla sin `FORCE` (dentro de la transacción), si `membresia_auditoria` tiene filas; si las tiene y `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA` no vale exactamente `si`, lanza `RuntimeError` en español sin datos y sin SQL; si el `ALTER … NO FORCE` falla, se niega igual. `upgrade()` de 0034 intacto. H7: docstring de 0033 (líneas 35-36) dice que 0034 cierra el residual de auditoría. Pruebas de `plan.md` «Estrategia de pruebas, T7»; las existentes que bajan por debajo de 0034 con filas fijan la variable.
- **Archivos probables:** `backend/migrations/versions/0034_membresia_auditoria.py` (solo `downgrade()` y su docstring), `backend/migrations/versions/0033_usuarios_cambiar_membresia.py` (solo docstring), `backend/tests/test_migrations.py`.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_migrations.py -k "0033 or 0034"` verde; `uv run ruff check .` y `uv run ruff format --check .` limpios en los archivos tocados. Comprobar que el `upgrade()` de 0034 no cambia: `git diff develop -- backend/migrations/versions/0034_membresia_auditoria.py` solo muestra `downgrade()` y el docstring.
- **Dependencia:** T2 (para no editar `test_migrations.py` en paralelo).
- **Agente y revisión:** implementer; reviewer + security-reviewer (migración, RLS forzada, falla cerrada).
- **Hecho (2026-12-08, sin commit, pendiente de revisión):** `0034.downgrade()` llama a `_require_history_consent(conn)` justo después de `_roles(conn)` (que solo lee el catálogo; así un entorno mal configurado sigue dando su mensaje de rol) y antes de cualquier sentencia que cambie algo: `ALTER TABLE public.membresia_auditoria NO FORCE ROW LEVEL SECURITY` + `select exists`; si falla, `RuntimeError` «no pudo comprobar… no se borra nada»; con filas y `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA` distinto de `si` exacto, `RuntimeError` con el texto de `plan.md`; ambos sin SQL, datos ni nombres de rol, `__cause__` vacío. `upgrade()` intacto (huella SHA-256 de su lista de sentencias fijada en la prueba, calculada antes del cambio). H7: docstring de 0033 remite a 0034. **Pruebas (en `backend/tests/test_migraciones_usuarios_024.py`, no en `test_migrations.py`, por la 026):** `test_0034_downgrade_today_drops_the_audit_rows` sustituida por `…_refuses_while_the_audit_has_rows` (sin variable, `1`, `SI`, `true`, `sí`, ` si`: sigue en 0034, tabla, 2 filas, RLS forzada y función intactas), `…_with_consent_drops_the_audit`, `…_without_rows_needs_no_consent`, `…_refuses_if_it_cannot_check_the_rows` (tabla ausente o no consultable: falla cerrada, con consentimiento y sin él), `…_refuses_if_the_role_does_not_own_the_table` (tabla presente con dos filas y rol no dueño con `SELECT`: se niega también con `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA=si`, el consentimiento no salta la verificación; mensaje de «no pudo comprobar», sin nombre de rol, `__cause__` y `__context__` vacíos, y tras revertir siguen las 2 filas y la RLS forzada; revisión de `reviewer` con ajuste trivial), `…_guard_sees_the_rows_as_an_owner_without_bypassrls` (R10: en local el migrador es superusuario y la RLS no le aplica; la prueba cambia el dueño a un rol sin BYPASSRLS dentro de una transacción revertida; con FORCE no ve filas, la guarda sí; mutación sin `NO FORCE` → falla), `test_0034_upgrade_statements_do_not_change`, `test_0034_up_down_up_audit_table_permissions` (app solo SELECT, `auth_owner` solo INSERT de las 6 columnas, sin PUBLIC ni roles de Supabase, RLS habilitada y forzada, solo `tenant_isolation` y `dueno_auditoria_insertar`), y guardas de 0033 con `temp_roles` (upgrade y downgrade): app miembro de `auth_owner`, `auth_owner` LOGIN/BYPASSRLS, app SUPERUSER/BYPASSRLS, app = `auth_owner`/migrador, migrador miembro (C8, como 0004: `require_no_leftover_privileges` directo, es una comprobación final). **Todas las guardas de 0033 ya existían: ningún hallazgo.** Antes del cambio: 7 fallaban (6 «DID NOT RAISE», 1 sin `_require_history_consent`). Después: `pytest -q tests/test_migraciones_usuarios_024.py tests/test_migrations.py -k "0033 or 0034 or 024"` 46 pasan (dos corridas, tras el ajuste del reviewer); mutación (ALTER de `_require_history_consent` anulado): fallan las pruebas `…_does_not_own_the_table` y `…_sees_the_rows_as_an_owner_without_bypassrls` («DID NOT RAISE»), y el archivo de migración se restauró idéntico; `tests/test_migrations.py` + el archivo 024 completos: 208 pasan; ruff check y format limpios.

## T8 — H1: estado esperado en la función, la API y el contrato (A25–A29)

- **Resultado:**
  - Migración nueva `NNNN_membresia_estado_esperado`: **número = el siguiente libre (0035 o 0036 según lo publicado en `develop`), `down_revision` = el head real**. Antes de crearla: `git fetch`, `git log origin/develop --oneline -- backend/migrations/versions/` y `uv run alembic heads`; si hay en el árbol una migración sin publicar de otra spec (hoy `0035_limite_tasa_invitar.py`, spec 026) que revise el mismo head, **parar y avisar al coordinator**. Crea `acceso.cambiar_membresia` de siete argumentos (cuerpo de 0034 + bloque `P0001 estado_cambiado` tras el «idéntico»), borra la de cinco, ACL exacta (`REVOKE` de `PUBLIC` y roles de Supabase, `EXECUTE` solo la app), dueña `auth_owner`, `search_path`, `lock_timeout`, 14 GUC; `downgrade` restaura la de 0034 con su ACL (`plan.md`).
  - `backend/app/db.py`: parámetros `rol_esperado`/`activa_esperada`, `("P0001", "estado_cambiado")` en `_MEMBRESIA_ERRORES`.
  - `backend/app/usuarios/service.py` y `routes.py`: claves exactas `{rol, activa, rol_esperado, activa_esperada}` con validación de valores; `estado_cambiado` → `409` con el mensaje de `plan.md`; docstrings.
  - `backend/openapi.yaml`: cuerpo de cuatro claves obligatorias, `additionalProperties: false`, `409 estado_cambiado`.
  - Pruebas: adaptar el ayudante de `test_cambiar_membresia_sql.py` (T1) a la firma nueva sin perder ninguna de las 43; nuevas de SQL (A25 carrera con dos conexiones, A26), migración y catálogo (A28), API (A25–A27 por HTTP: `409` sin cambios, sin auditoría y sin revocar; `400` con dos claves y con cada valor inválido nuevo), contrato (A29). Actualizar las pruebas existentes de `test_usuarios_cambio_api.py` al cuerpo nuevo.
- **Archivos probables:** `backend/migrations/versions/NNNN_membresia_estado_esperado.py` (nuevo), `backend/app/db.py`, `backend/app/usuarios/routes.py`, `backend/app/usuarios/service.py`, `backend/openapi.yaml`, `backend/tests/test_cambiar_membresia_sql.py`, `backend/tests/test_migrations.py`, `backend/tests/test_catalog_rls.py`, `backend/tests/test_usuarios_cambio_api.py`, `backend/tests/test_openapi.py`; según dónde se fije la firma de la función: `backend/tests/test_c8_supabase.py`, `backend/tests/test_auth_tables_isolation.py`.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_cambiar_membresia_sql.py tests/test_usuarios_cambio_api.py tests/test_migrations.py tests/test_catalog_rls.py tests/test_openapi.py` verde, después `-k "membresia or usuarios"` y la suite completa (comparada con la de referencia de `MEMORY.md`); `uv run alembic heads` muestra un solo head; `ruff check` y `ruff format --check` limpios.
- **Dependencia:** T7. Migración, API y contrato van en **un solo commit** (si la función cambia sin la API, `develop` llama a una función inexistente). Si pasa de un día, parar tras la migración con sus pruebas verdes y avisar; no publicar a medias.
- **Agente y revisión:** implementer; reviewer + security-reviewer (función `SECURITY DEFINER`, ACL de la firma nueva, candado, auditoría, aislamiento por tenant).

## T9 — H6 y H4: transitorios a `503`, transacción sana tras un rechazo; pruebas de la revisión de T1 (A31–A33)

- **Resultado:**
  - `db.cambiar_membresia` ejecuta la función en `session.begin_nested()` (H4) y corrige el docstring de `MembresiaRechazada`; `40P01` y `40001` se elevan como un código transitorio que `service.cambiar` convierte en `ServiceUnavailableError` (`503` genérico), igual que `_SQLSTATE_TRANSITORIOS` de la consola, sin leer ni propagar el mensaje.
  - Pruebas: `503` con `monkeypatch` de `DBAPIError` con `sqlstate` `40P01` y `40001`, sin SQLSTATE ni mensaje en el cuerpo ni en `caplog`, sin auditoría (A31); tras `403`, `404`, `409` y `503` y tras un éxito, la misma `tenant_session` ejecuta otra consulta y `current_setting('app.tenant_id')` es el de la sesión (A32); en `test_cambiar_membresia_sql.py`: `SET LOCAL statement_timeout` en los ayudantes que esperan el candado, un cambio válido sobre una persona de A no revoca refresh de otras membresías de A ni de B, y prueba propia de persona de otra empresa con `P0002` (`usuario_no_encontrado`) exacto (A33).
- **Archivos probables:** `backend/app/db.py`, `backend/app/usuarios/service.py`, `backend/tests/test_usuarios_cambio_api.py`, `backend/tests/test_cambiar_membresia_sql.py`.
- **Verificación:** `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_cambiar_membresia_sql.py tests/test_usuarios_cambio_api.py tests/test_openapi.py` verde; `ruff check` y `ruff format --check` limpios.
- **Dependencia:** T8.
- **Agente y revisión:** implementer; reviewer + security-reviewer (manejo de errores de la base, transacción de la `tenant_session`, logs).

## T10 — H1 en la web: enviar el estado esperado y avisar del `409` (A34)

- **Resultado:** `npm run api:types` regenera `schema.d.ts`; `api.cambiarUsuario` y `useCambiarUsuario` envían `rol_esperado` y `activa_esperada`; `Usuarios.tsx` pasa como esperado el rol y la activación de la fila (o de la persona guardada en el diálogo de «Desactivar»); ante `409 estado_cambiado` el aviso muestra el mensaje del servidor y la lista se relee (`onSettled` ya invalida `CLAVE_USUARIOS`: la prueba lo fija). Sin cambios visuales: mismos botones, mismo aviso. Pruebas primero en `Usuarios.test.tsx`: cuerpo con el esperado en las tres acciones; `409` → mensaje y relectura.
- **Archivos probables:** `web/src/lib/api/schema.d.ts`, `web/src/lib/api/cliente.ts`, `web/src/lib/usuarios.ts`, `web/src/routes/admin/Usuarios.tsx`, `web/src/routes/admin/Usuarios.test.tsx`.
- **Verificación:** `cd web && npm test -- Usuarios`, `npm run lint`, `npm run typecheck` verdes; la verificación en navegador es T5.
- **Dependencia:** T8 (contrato). Inmediatamente después de T8/T9 (R9).
- **Agente y revisión:** **implementer** (no hay cambio visual: cambia el cuerpo de la petición y el texto lo da el servidor). Si al hacerlo hace falta tocar la presentación del aviso o de la fila, pasa al **designer**. Revisión: reviewer.

## Hallazgos

### Auditoría T4 del `security-reviewer` (2026-12-07)

| # | Gravedad | Hallazgo | Dónde | Destino |
|---|---|---|---|---|
| H1 | Media | Actualización perdida: `PUT /usuarios/{id}` manda `{rol, activa}` completos tomados de la lista en caché; si A desactiva a X y B (lista vieja) pulsa «Pasar a contador», X queda reactivado. | `web/src/routes/admin/Usuarios.tsx:203`, `backend/app/usuarios/routes.py:85-98`, función en `0034_membresia_auditoria.py:132-140` | **C1** (humano 2026-12-07) → T8, T10 |
| H2 | Media | El `downgrade` de 0034 hace `DROP TABLE membresia_auditoria` sin guarda (constitución §6). | `0034_membresia_auditoria.py:297` | **C1** (humano 2026-12-07) → T7 |
| H3 | Media-baja | Las funciones `acceso.*` anteriores (0016, 0018, 0023, 0024, 0026) no vacían las dos GUC nuevas `app.auth_membresia_tenant/_usuario`; probado sin fuga en T1 (f). | 0016, 0018, 0023, 0024, 0026 | Deuda: ampliar su vaciado cuando una migración toque cada función |
| H4 | Baja | El docstring de `MembresiaRechazada` dice que `tenant_session` revierte, pero hace `COMMIT` sobre una transacción abortada; usar `begin_nested()`. | `backend/app/db.py:808-811` | C1 (por cercanía) → T9 |
| H5 | Baja | La regla del último admin depende de `READ COMMITTED` (fijado en T1). | función `acceso.cambiar_membresia` | Documentar en `docs/02` → T6 |
| H6 | Baja | `40P01`/`40001` salen como `500`; la consola los da como `503`. | `backend/app/db.py:868`, `_MEMBRESIA_ERRORES` (798-804) | **C1** (humano 2026-12-07) → T9 |
| H7 | Info | Docstring de 0033 desactualizado («sin auditoría propia»). | `0033_usuarios_cambiar_membresia.py:35-36` | C1 (solo texto) → T7 |
| H8 | Info | Los cambios desde la consola se auditan en `plataforma_auditoria`, no en `membresia_auditoria`. | consola 017 | Documentar en `docs/02`/`docs/03` → T6 |

### Q3 (respuesta de T4)

No hace falta endurecer la función con `p_tenant = app.tenant_id`: solo el rol de aplicación tiene `EXECUTE`; Flask pasa el tenant del JWT verificado y el actor de `current_user()`; quien pudiera ejecutar SQL como la app ya podría falsificar `app.tenant_id`, así que la comprobación no añade una barrera real. Riesgo residual aceptado; se escribe en `docs/02` en T6.
