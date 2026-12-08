# Tasks 024 — Usuarios de la empresa (regularización)

Seis tareas, cada una ≤ 1 día. Solo pruebas, revisión y documentación: **ninguna tarea cambia código de producción ni migraciones**. Si una prueba nueva falla contra el código existente, se para, se anota aquí el hallazgo y la corrección se documenta con `/sdd-change` (puede ser la migración `0035`) antes de implementarla.

Verificación común backend: `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q <archivo>`, `uv run ruff check .` y `uv run ruff format --check .`. Web: `cd web && npm test -- Usuarios`, `npm run lint`, `npm run typecheck`.

**Estado:** G1–G3 aprobadas por el humano el 2026-12-07 (Q1, Q2). Q1: «Confirmarlo tal cual» (entra al MVP cambiar rol y desactivar/reactivar a otras personas, sin cambiarse a sí mismo, con auditoría). Q2: «No por ahora» (sin lectura de `membresia_auditoria`; mejora futura).

**Orden de ejecución:**
1. **T4** — auditoría del `security-reviewer` sobre el código y las pruebas existentes (solo lectura).
2. **T1, T2, T3** — pruebas (implementer; reviewer + security-reviewer), una tras otra.
3. **T5** — verificación en navegador (designer).
4. **T6** — documentación (cierre).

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
- **Hecho (2026-12-07, sin commit, pendiente de reviewer + security-reviewer):** `backend/tests/test_cambiar_membresia_sql.py` (nuevo, 43 pruebas; base temporal propia de `acceso_db`, sin cambiar la semilla ni `acceso_db.py`). Cubre (a) `p_tenant = B` con actor de A (también con `app.tenant_id = B`) → `42501`; persona de A con `p_tenant = B` → `42501` (actor ADMIN_A) o `P0002` (actor ADMIN_B), nunca un cambio; (b) actor contador, admin desactivado, UUID inexistente y admin de B → `42501`; (c) las 14 GUC vacías tras éxito y «sin cambios» (con y sin GUC de B fijadas antes) y sin cambios tras cada rechazo y tras `55P03` (leídas tras `ROLLBACK TO SAVEPOINT`); (d) candado real tomado por otra conexión → `55P03 membresia_ocupada` tras ~5 s sin cambios ni auditoría, por la API `503` sin auditoría ni eco del código, y el candado de B no bloquea a A; (e) carrera ordenada (el segundo espera el candado, comprobado en `pg_locks`, y recibe `42501`), carrera simultánea con barrera (uno gana) y carrera por la app con `tenant_session` real (`read committed` en las dos), siempre ≥ 1 admin activo y una sola fila `rol_cambiado`; (f) H3: con `app.auth_membresia_tenant`/`_usuario` de B fijadas, `buscar_login`, `validar_invitacion`, `aceptar_invitacion`, `solicitar_recuperacion`, `restablecer_contrasena` y `cambiar_password_propio` dan la misma salida que sin ellas y no cambian `membresia` ni `refresh_token` de B. **Ninguna prueba falla contra el código actual: sin hallazgos, sin `xfail`.** Nota de la prueba: una GUC nunca definida se lee `NULL` y tras `ROLLBACK TO SAVEPOINT` queda `''`; se tratan igual (vacía). Pruebas: `pytest -q tests/test_cambiar_membresia_sql.py tests/test_usuarios_cambio_api.py` 71 pasan; `-k "membresia or usuarios"` 218 pasan; `ruff check .` limpio; `ruff format --check` limpio en el archivo nuevo (el global marca `test_migrations.py` y `test_rate_limits.py`, modificados en el árbol por otro trabajo en curso, no por T1).

## T2 — Pruebas de las migraciones 0033 y 0034 al patrón de 0027–0032 (A21, A22)

- **Resultado:** en `test_migrations.py`: `test_0033_up_down_up_touches_only_its_objects` (solo la función, las cuatro políticas y el `GRANT UPDATE (rol, activa)`), `test_0033_downgrade_keeps_the_changed_roles_and_activations`, `test_0033_failed_statement_does_not_leak_the_sql`, `test_0033_without_auth_owner_fails_with_a_clear_message`, `test_0033_body_clears_every_auth_guc` (las 14), y para 0034 `failed_statement_does_not_leak_the_sql` y `without_auth_owner_fails_with_a_clear_message`. No se toca el `downgrade` de 0034 en ninguna base con datos reales.
- **Archivos probables:** `backend/tests/test_migrations.py`.
- **Verificación:** `PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_migrations.py -k "0033 or 0034"` verde; ruff limpio.
- **Dependencia:** T4; se ejecuta después de T1 (no se agrupan porque tocan áreas de `security-reviewer`).
- **Agente y revisión:** implementer; reviewer + security-reviewer (privilegios del migrador, C5/C8, dueño `auth_owner`).

## T3 — Pruebas de API faltantes (A4, A7, A18)

- **Resultado:** en `test_usuarios_cambio_api.py`: `usuario_id` inexistente → `404 no_encontrado` sin auditoría; con `caplog` en `DEBUG`, ninguna respuesta (200, 400, 404, 409, 503) deja en logs el cuerpo, el nombre ni el correo de la persona afectada; confirmar que el recorrido de `url_map` de `test_cambio_password.py` incluye `usuarios.cambiar` (si no, prueba explícita de `403 cambio_password_requerido` para `PUT /usuarios/{id}`).
- **Archivos probables:** `backend/tests/test_usuarios_cambio_api.py`; `backend/tests/test_cambio_password.py` solo si hace falta la prueba explícita.
- **Verificación:** `PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_usuarios_cambio_api.py tests/test_cambio_password.py` verde; ruff limpio.
- **Dependencia:** T4; se ejecuta después de T2.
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
- **Dependencia:** ninguna técnica; se ejecuta después de T3 por el orden de ejecución.
- **Agente y revisión:** designer (skill `browser-qa`); reviewer.

## T6 — Documentación (cierre)

- **Resultado:**
  - `docs/03-modelo-datos.md`: tabla `membresia_auditoria` (columnas, CHECK, FK compuestas, índice, RLS, inmutable); en `membresia`, que `auth_owner` puede `UPDATE (rol, activa)` solo vía `acceso.cambiar_membresia`; las cuatro políticas `dueno_*_cambiar*`.
  - `docs/02-arquitectura.md`: en «Autenticación y autorización», el cambio de rol y activación por el admin de la empresa (función, candado compartido, revocación de refresh, efecto en la siguiente petición, `409 cambio_propio_no_permitido`/`ultimo_admin`, `503`).
  - `docs/09-despliegue.md` línea ~119: head `0034_membresia_auditoria`.
  - `docs/08-diseno-visual.md`: acciones de la pantalla Usuarios de la empresa y fila de estados, con las notas de T5.
  - `docs/05-preguntas-abiertas.md`: P17 resuelta por el humano el 2026-12-07 (Q1 «Confirmarlo tal cual»: el admin de la empresa cambia el rol y desactiva o reactiva a otras personas, sin cambiarse a sí mismo, con auditoría; Q2 «No por ahora»: sin vista de la auditoría).
  - `docs/07`: CU-ACC-05 sin `[PENDIENTE]` (entra al MVP tal como está implementado) y el caso de uso de cambiar rol.
  - `docs/01-alcance-mvp.md`, si corresponde: en «Usuarios y acceso», que el admin cambia el rol y desactiva o reactiva a otras personas de su empresa; la vista del historial de auditoría queda fuera (mejora futura).
  - `MEMORY.md`: head `0034`, siguientes migraciones desde `0035` (corrige «siguientes desde 0033»), spec 024 en la sección 1.
- **Archivos probables:** `docs/02-arquitectura.md`, `docs/03-modelo-datos.md`, `docs/05-preguntas-abiertas.md`, `docs/07`, `docs/08-diseno-visual.md`, `docs/09-despliegue.md`, `docs/01-alcance-mvp.md` si corresponde; `MEMORY.md`.
- **Verificación:** `grep` de `0032` en `docs/09` sin la frase «migra hasta la última (0032»; `membresia_auditoria` presente en `docs/03`; el reviewer comprueba que `docs/03` coincide con 0033/0034 y `docs/08` con el código de `Usuarios.tsx`.
- **Dependencia:** T1–T5 (última del orden de ejecución; T5 para `docs/08`).
- **Agente y revisión:** implementer (modo docs); reviewer. Sin `docs/adr/`.

## Hallazgos

(Vacío. Se llena con T1–T5.)
