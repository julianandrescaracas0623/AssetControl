# Plan 024 — Usuarios de la empresa (regularización)

Describe lo que ya está en `develop`. No hay código de producción nuevo en esta spec: las tareas añaden pruebas, revisión y documentación. Si una prueba nueva falla, la corrección se documenta antes con `/sdd-change` (puede exigir migración `0035`).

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

- `0033_usuarios_cambiar_membresia` y `0034_membresia_auditoria` ya están en `develop`. **Head del repositorio: `0034`. Siguiente número libre: `0035`.**
- Esta spec no crea migraciones. Si T4 exige endurecer la función (Q3), será `0035` dentro de un `/sdd-change`.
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
