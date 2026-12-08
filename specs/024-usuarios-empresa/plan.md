# Plan 024 — Usuarios de la empresa (regularización)

Describe lo que ya está en `develop`. T1–T6 no cambian código de producción: añaden pruebas, revisión y documentación. **El cambio C1 (sección final) sí cambia código y crea una migración** (T7–T10).

## Arquitectura (existente)

```
web/src/routes/admin/Usuarios.tsx ──► web/src/lib/usuarios.ts (useCambiarUsuario → api.cambiarUsuario)
        │ PUT /usuarios/{usuario_id} {rol, activa}
        ▼
backend/app/usuarios/routes.py  (@require_role("admin"); valida cuerpo exacto; mapa RECHAZOS)
        ▼
backend/app/usuarios/service.py (MembresiaRechazada → CambioRechazado | 503)
        ▼
backend/app/db.py::cambiar_membresia (tenant = el de la tenant_session, nunca del cliente)
        ▼
acceso.cambiar_membresia(...)  SECURITY DEFINER, dueña auth_owner, search_path fijo,
   lock_timeout 5s, candado exclusivo 'plataforma_membresia:<tenant>',
   comprueba actor admin activo → no propio → existe → idéntico → último admin →
   UPDATE membresia → revoca refresh (≤10 pasadas, fallo cerrado) → INSERT auditoría (0034)
```

- La regla vive en un solo punto: la función SQL. Flask solo valida forma y traduce códigos.
- El rol de aplicación no recibe `UPDATE` ni `INSERT` nuevos sobre tablas; solo `EXECUTE` de la función y `SELECT` de `membresia_auditoria`.
- Errores de la base → código estable (`42501 no_autorizado` → 403; `P0001 cambio_propio_no_permitido`/`ultimo_admin` → 409; `P0002 usuario_no_encontrado` → 404; `55P03 membresia_ocupada` → 503). Ningún mensaje, SQL ni parámetro de la base sale en la respuesta ni en logs.

## Tablas afectadas

| Tabla | Cambio | Migración |
|---|---|---|
| `membresia` | `GRANT UPDATE (rol, activa) TO auth_owner`; políticas `dueno_membresia_cambiar_leer` (`FOR SELECT`, tenant de la GUC) y `dueno_membresia_cambiar` (`FOR UPDATE`, tenant y usuario de la GUC) solo para `auth_owner` | 0033 |
| `refresh_token` | políticas `dueno_refresh_cambiar_leer` (`FOR SELECT`) y `dueno_refresh_cambiar_revocar` (`FOR UPDATE`, `revocado_en IS NULL` → `WITH CHECK (revocado_en = now())`), solo de la membresía de la GUC | 0033 |
| `membresia_auditoria` (nueva) | `id` uuid PK, `tenant_id` FK `tenant`, `actor_usuario_id`, `usuario_id`, `accion` (`rol_cambiado`\|`usuario_desactivado`\|`usuario_reactivado`), `rol_anterior`, `rol_nuevo` (`admin`\|`contador`\|NULL), `creado_en` `timestamptz DEFAULT now()`. CHECK: `rol_cambiado` exige roles distintos no nulos; las otras acciones, roles NULL; `actor_usuario_id <> usuario_id`. FK compuestas `(tenant_id, actor_usuario_id)` y `(tenant_id, usuario_id)` → `membresia (tenant_id, usuario_id)`. Índice `(tenant_id, creado_en DESC)`. RLS habilitada y forzada: `tenant_isolation` `FOR SELECT TO app` por `app.tenant_id`; `dueno_auditoria_insertar` `FOR INSERT TO auth_owner` por la GUC de la función. `GRANT SELECT` a la app; `GRANT INSERT` de seis columnas a `auth_owner`; `REVOKE ALL` a `PUBLIC` y roles de Supabase | 0034 |

GUC propias: `app.auth_membresia_tenant`, `app.auth_membresia_usuario` (la función vacía 14 GUC `app.auth_*` al entrar y al salir).

## Endpoints

| Método y ruta | Rol | Respuestas |
|---|---|---|
| `PUT /usuarios/{usuario_id}` | `admin` | `200 {id, rol, activa}`; `400 solicitud_invalida`; `401`; `403 prohibido` / `cambio_password_requerido`; `404 no_encontrado`; `409 cambio_propio_no_permitido` / `ultimo_admin`; `503` |
| `GET /usuarios` | `admin` | sin cambios en esta spec (ya existía; la web la relee tras el cambio) |

Contrato en `backend/openapi.yaml` y tipos en `web/src/lib/api/schema.d.ts` (ya presentes; `test_openapi.py` los fija).

## Permisos

- Servidor: `@require_role("admin")` (rol de `membresia` en cada petición) y, dentro de la función, admin **activo** de `p_tenant` y distinto de `p_usuario`.
- Base: `EXECUTE` solo el rol de aplicación; dueña `auth_owner` (inerte, sin LOGIN ni BYPASSRLS); migrador con membresía transitoria `WITH INHERIT FALSE, SET TRUE` que se revoca al final (C5/C8).
- Web: las acciones no aparecen en la fila propia; es presentación, no seguridad.

## Migraciones

- `0033_usuarios_cambiar_membresia` y `0034_membresia_auditoria` ya están en `develop`. Head publicado al escribir C1: `0034` (la spec 026 tiene una `0035` sin publicar en el árbol).
- Q3 no exige migración (T4). C1 crea una migración nueva (número: el siguiente libre al implementar T8) y edita solo el `downgrade()` de 0034 (T7). Ver «Cambio C1».
- Producción: no se asume su revisión; la comprueba el humano (spec 018, A3 y paso 2.1.2).

## Estrategia de pruebas

- **Backend SQL (T1, nuevo `backend/tests/test_cambiar_membresia_sql.py`):** llamadas directas a `acceso.cambiar_membresia` con el rol de aplicación sobre la base temporal de `acceso_db` (fixtures `temporary_acceso_db`, `TENANT_A/B`, `ADMIN_A`, `CAMBIANTE_A`, `CONTADOR_A/B`): aislamiento por `p_tenant`/`p_actor`, GUC vaciadas, candado real ocupado y carrera de degradación mutua con dos conexiones.
- **Migraciones (T2, `backend/tests/test_migrations.py`):** mismo patrón que 0027–0032 (`up_down_up_touches_only_its_objects`, `failed_statement_does_not_leak_the_sql`, `without_auth_owner_fails_with_a_clear_message`, downgrade que conserva datos).
- **API (T3, `backend/tests/test_usuarios_cambio_api.py`):** `404` por id inexistente, `503` sin auditoría, logs sin datos personales (`caplog`), y confirmar `cambio_password_requerido`.
- **Web (T5):** navegador real a 375 y 1440 px (skill `browser-qa`), sin cambios de código salvo hallazgo.
- Comandos: `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q <archivo>`, `uv run ruff check .`, `uv run ruff format --check .`; `cd web && npm test -- Usuarios`.

## Riesgos

Los de `spec.md` (R1–R5). Además: las pruebas de concurrencia (T1) pueden ser intermitentes; usar dos conexiones con `NullPool`, esperas acotadas y sin `sleep` fijos largos.

## Alternativas que el diseño existente evita (inferidas de los docstrings de 0033 y 0034; T4 las confirma)

- **`UPDATE` directo de `membresia` desde la app con RLS:** descartada porque daría al rol de aplicación un privilegio de escritura sobre roles; el código deja la regla y el candado en una función acotada («La aplicación no recibe ningún `UPDATE` ni `INSERT` nuevo sobre tablas»).
- **Reutilizar `acceso.plataforma_cambiar_estado_membresia` / `plataforma_cambiar_usuario`:** son de `plataforma_owner` y de la identidad `desarrollador`; mezclar identidades rompería la separación de la 017 (`docs/02`).
- **Auditar en `plataforma_auditoria`:** es solo de la consola y no lleva `tenant_id` como filtro; por eso 0034 crea una tabla de empresa con RLS.

---

## Cambio C1 — H1 (estado esperado), H2 (guarda del `downgrade` de 0034), H6 (transitorios a `503`), H4 y H7

Requisitos 18–25 y criterios A25–A34 de `spec.md` («Cambios de alcance»). Tareas T7–T10.

### Arquitectura

```
Usuarios.tsx ── cambio(persona, valores) ──► useCambiarUsuario
        │ PUT /usuarios/{id} {rol, activa, rol_esperado, activa_esperada}   (esperado = lo que muestra la fila)
        ▼
routes.py  claves exactas (4) y valores; RECHAZOS + estado_cambiado → 409
        ▼
service.py membresia_ocupada | transitorio (40P01, 40001) → ServiceUnavailableError (503)
        ▼
db.py::cambiar_membresia  con session.begin_nested() (H4); _MEMBRESIA_ERRORES + ('P0001','estado_cambiado')
        ▼
acceso.cambiar_membresia(p_tenant, p_actor, p_usuario, p_rol, p_activa, p_rol_esperado, p_activa_esperada)
   candado → actor admin activo → no propio → existe → idéntico a lo pedido (200, sin escribir)
   → vigente ≠ esperado: P0001 estado_cambiado → último admin → UPDATE → revoca → auditoría
```

- El orden «idéntico antes que esperado» es deliberado: un reintento tras perder la respuesta (ya aplicado) da `200` y no `409`; si otra persona ya dejó el estado pedido, el resultado es el que se quería y no se escribe nada.
- La comparación va **bajo el candado** y sobre la fila leída en la misma sentencia que hoy (`SELECT m.id, m.rol, m.activa`), así no hay ventana entre comparar y escribir.
- Mensaje del `409` (en `RECHAZOS`, sin datos de la persona): «Alguien cambió el rol o el estado de esta persona mientras tanto. Revisa la lista actualizada y vuelve a intentarlo.»

### Tablas afectadas

Ninguna cambia de esquema. `membresia`, `refresh_token` y `membresia_auditoria` igual que en 0033/0034. Solo cambia la función (firma y cuerpo) y su ACL.

### Endpoints

| Método y ruta | Rol | Cambio |
|---|---|---|
| `PUT /usuarios/{usuario_id}` | `admin` | Cuerpo: `{rol, activa, rol_esperado, activa_esperada}`, las cuatro obligatorias, `additionalProperties: false`, `rol*` en `{admin, contador}`, `activa*` booleanos. Nuevo `409 estado_cambiado`. El cuerpo de dos claves da `400` (sin transición). `503` cubre también `40P01`/`40001`. |

`backend/openapi.yaml` (T8) y `web/src/lib/api/schema.d.ts` regenerado con `npm run api:types` (T10, para no romper el `typecheck` de la web antes de cambiar la llamada).

### Permisos

Sin cambios de rol ni de privilegios: `@require_role("admin")`; la función sigue siendo `SECURITY DEFINER` de `auth_owner` con `EXECUTE` solo para el rol de aplicación. Al cambiar la firma, `CREATE FUNCTION` crea un objeto nuevo con `EXECUTE` a `PUBLIC` por defecto: la migración **debe** hacer `REVOKE ALL ON FUNCTION … FROM PUBLIC` (y de `anon`, `authenticated`, `service_role` si existen) y `GRANT EXECUTE … TO <app>`, como 0033. `CREATE OR REPLACE` no sirve para añadir argumentos (crearía una sobrecarga): se crea la de siete y se borra la de cinco en la misma transacción.

### Migraciones

**Migración nueva `NNNN_membresia_estado_esperado`** (T8). Número: **la siguiente libre (0035 o 0036 según lo que esté publicado en `develop`), con `down_revision` = el head real**. Antes de crearla: `git fetch`, `git log origin/develop --oneline -- backend/migrations/versions/` y `cd backend && uv run alembic heads`; si en el árbol hay una migración sin publicar de otra spec (hoy `0035_limite_tasa_invitar.py`, spec 026) que revise el mismo head, se para y se avisa al coordinator para fijar el orden (nunca dos heads).

- **Cuerpo:** se carga 0034 por ruta (como 0034 carga 0033) y se construye la función de 0034 con dos parámetros más y el bloque de estado esperado tras el bloque «idéntico»:
  `IF v_rol <> p_rol_esperado OR v_activa <> p_activa_esperada THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'estado_cambiado'; END IF;`
  Todo lo demás idéntico: `STRICT`, `SECURITY DEFINER`, `SET search_path = pg_catalog, pg_temp`, `SET lock_timeout = '5s'`, candado `plataforma_membresia:<tenant>`, `_CLEAR` de las 14 GUC al entrar y en cada salida normal, `EXCEPTION WHEN lock_not_available`. Una prueba fija que quitar el bloque y los dos parámetros da exactamente el cuerpo de 0034.
- **`upgrade`:** `GRANT CREATE ON SCHEMA acceso TO auth_owner` → membresía transitoria del migrador (`_transient_membership`, C5/C8) → `SET LOCAL ROLE auth_owner` → `CREATE FUNCTION` (siete argumentos) → `DROP FUNCTION acceso.cambiar_membresia(uuid, uuid, uuid, text, boolean)` → `RESET ROLE` → ACL (`REVOKE ALL … FROM PUBLIC` y roles de Supabase; `GRANT EXECUTE … TO <app>`) → `REVOKE CREATE` → cierre de la membresía transitoria → `_require_no_leftovers`. Sentencias sin parámetros y fallo sin SQL (patrón `_execute` de 0034).
- **`downgrade`:** inverso: crear la de cinco argumentos con el cuerpo exacto de 0034, su ACL, y borrar la de siete. No toca `membresia_auditoria` ni datos.
- **Editar 0034 (T7, H2):** solo `downgrade()`. Antes de cualquier sentencia: `ALTER TABLE membresia_auditoria NO FORCE ROW LEVEL SECURITY` (el migrador es su dueño: sin `FORCE` la RLS no le aplica) y `SELECT EXISTS (SELECT 1 FROM membresia_auditoria)`; si hay filas y `os.environ.get("DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA") != "si"`, `RuntimeError` en español sin datos («El downgrade de 0034 borraría el historial de membresia_auditoria. Si es intencional, define DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA=si.»). La excepción revierte la transacción de Alembic y con ella el `NO FORCE`. Si el `ALTER` falla (el migrador no es el dueño), se niega igual (falla cerrada). El `upgrade()` de 0034 no cambia.
- **H7 (T7):** docstring de 0033 líneas 35-36: el residual «sin auditoría propia» lo cierra 0034. Solo texto; sin efecto en ninguna base.
- **Producción:** si está en 0034 (o en 0032, R3), aplicar con respaldo previo (`docs/09` §7–§8, spec 018), migrar y después desplegar (R6, R7). Lo hace el humano.

### Estrategia de pruebas (pruebas primero en cada tarea)

- **T7 (`test_migrations.py`):** con filas insertadas por la función y sin la variable → `RuntimeError` con el mensaje, `alembic_version` sigue en 0034, la tabla y `relforcerowsecurity` intactos y sin SQL en el error; con `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA=si` (`monkeypatch.setenv`) → baja; tabla vacía → baja sin la variable; con otro valor (`1`, `SI`, `true`) → se niega; prueba que fija el `upgrade()` de 0034 (lista de sentencias) sin cambios. Las pruebas existentes que bajan por debajo de 0034 con filas fijan la variable de forma explícita.
- **T8 (`test_cambiar_membresia_sql.py`, `test_migrations.py`, `test_catalog_rls.py` y los que fijan la firma, `test_usuarios_cambio_api.py`, `test_openapi.py`):** se adapta el ayudante de llamada de T1 a siete argumentos (las 43 pruebas siguen); nuevas: `estado_cambiado` por SQL y por API (A25–A27), carrera H1 con dos conexiones (A desactiva y confirma; B con esperado viejo → `P0001 estado_cambiado`), sin auditoría ni revocación; migración: up/down/up solo de la función, cuerpo = 0034 + bloque, ACL exacta, sin la de cinco, sentencia fallida sin SQL, sin `auth_owner`, 14 GUC; catálogo con la firma nueva; contrato `409` y cuerpo de cuatro claves.
- **T9:** `40P01`/`40001` con `monkeypatch` que lanza `DBAPIError` con ese `sqlstate` → `503` genérico, sin SQLSTATE en cuerpo ni en `caplog`; transacción sana y `app.tenant_id` igual tras rechazo y tras éxito (`select current_setting('app.tenant_id')` en la misma `tenant_session`); endurecimiento de T1 (A33).
- **T10 (`Usuarios.test.tsx`):** el `PUT` lleva el estado de la fila como esperado (rol, desactivar desde el diálogo, reactivar); con `409 estado_cambiado` se muestra el mensaje del servidor y se invalida/relee la lista.
- Comandos: los comunes de `tasks.md`.

### Riesgos

R6–R10 de `spec.md`. Además: T8 es la tarea más grande (migración + Flask + contrato + adaptar las pruebas de T1); si pasa de un día, se para tras la migración y sus pruebas verdes y se avisa (no se publica a medias: la API y la función van en el mismo commit para que `develop` no llame a una función inexistente).

### Alternativas descartadas

- **`If-Match` con `row_version` en `membresia`, `412`/`428`:** es el patrón de los activos, pero exige columna nueva en una tabla de auth que también escriben las funciones de la consola (0027, 0031), con disparador o cambios en esas funciones de `plataforma_owner`, y un `ETag` por fila en una lista. Más superficie de auth para el mismo efecto.
- **`If-Match` con un `ETag` derivado de `(rol, activa)`:** evita la columna, pero es el mismo dato que el cuerpo con otro transporte, obliga a construir y analizar una cabecera y a inventar su formato; `409` con campos explícitos es más legible en `openapi.yaml`.
- **Aceptar el cuerpo de dos claves de forma transitoria:** deja H1 abierto y exige otra migración para retirarlo.
- **Comparar el esperado antes del «idéntico»:** un reintento legítimo tras perder la respuesta daría `409`.
- **Renombrar la tabla en el `downgrade` de 0034:** deja un objeto con RLS, `GRANT` y FK fuera de Alembic.
- **Poner la guarda en la migración nueva:** no protege nada; el `DROP TABLE` está en `0034.downgrade()`.
- **H3 en la misma migración:** reemplazar cinco funciones `acceso.*` sin defecto observable (T1 (f)); se hace cuando una migración toque cada una.
