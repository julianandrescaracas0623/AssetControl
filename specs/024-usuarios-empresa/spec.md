# Spec 024 — Usuarios de la empresa: cambiar rol y activar o desactivar (regularización)

**Estado:** G1–G3 aprobadas por el humano el 2026-12-07 (Q1, Q2). Spec retroactiva (`/sdd-change` aprobado por el humano el 2026-12-07 para documentar): el código ya está en `develop`; esta spec describe lo implementado, lo contrasta con sus pruebas y convierte las brechas en tareas. T4 (auditoría) y T1 (53d5b4b) hechas. **Cambio C1** (sección «Cambios de alcance»; el humano aprobó el 2026-12-07 corregir H1, H2 y H6 de la auditoría T4): redactado, **G1–G3 del cambio pendientes de aprobación**; añade T7–T10 y es la primera parte de esta spec que cambia código y crea una migración. Orden de ejecución vigente en `tasks.md`.

**Origen.** Migraciones `0033_usuarios_cambiar_membresia` y `0034_membresia_auditoria` (fecha en el archivo: 2026-11-25), `backend/app/usuarios/`, `backend/app/db.py` (`cambiar_membresia`), `PUT /usuarios/{usuario_id}` en `backend/openapi.yaml`, `web/src/lib/usuarios.ts` y `web/src/routes/admin/Usuarios.tsx`. El reflog local no guarda el commit que lo creó: llegó a esta copia por un `pull origin develop` de avance rápido (`ad277ce → 693d69a`, ~2026-11-25). El commit exacto se registra en T4 con `git log --diff-filter=A -- backend/migrations/versions/0033_usuarios_cambiar_membresia.py`.

**Por qué una spec nueva y no un cambio de una existente.** La 002 lo excluye de forma explícita («No incluye: desactivar usuarios o membresías (CU-ACC-05)») y está cerrada; la 017 es la consola de plataforma (otra identidad, `plataforma_owner`, `acceso.plataforma_*`); la 015 no toca acceso. Reabrir cualquiera mezclaría alcances.

**Derivación del alcance.** `docs/01` («Usuarios y acceso»: el administrador gestiona usuarios; «Siguen solo del administrador: … usuarios») y `docs/02` (roles en servidor, RLS, funciones `acceso.*` de dueño `auth_owner`). No contradice ADR-001 a 004 ni `docs/constitution.md` (servidor como autoridad, roles en servidor, `tenant_id`, nada se borra: desactivar es lógico, auditoría solo `INSERT`). Desactivar personas desde la empresa (P17/CU-ACC-05) lo decidió el humano el 2026-12-07: ver Q1.

## Problema

El administrador de una empresa no podía corregir el rol de una persona (p. ej. un contador que debía ser admin) ni quitarle el acceso a quien deja la empresa: solo el desarrollador podía hacerlo desde `/plataforma` (spec 017). El cambio ya está implementado sin spec, y `AGENTS.md` exige que auth, roles y esquema vivan dentro de una spec aprobada.

## Usuarios

- **Admin de la empresa** (único actor): cambia el rol y activa o desactiva a las demás personas de su empresa.
- **Persona afectada** (admin o contador): pierde o recupera el acceso, o cambia de permisos, en su siguiente petición.
- **Contador:** no puede usar la acción (`403`).

## Alcance

### Incluye (ya implementado)

- `PUT /usuarios/{usuario_id}` con cuerpo exacto `{rol, activa}` (solo `admin`). **C1 lo cambia** a `{rol, activa, rol_esperado, activa_esperada}` (ver «Cambios de alcance»).
- Función `acceso.cambiar_membresia(p_tenant, p_actor, p_usuario, p_rol, p_activa)` (`0033`, reemplazada en `0034`): `SECURITY DEFINER`, dueña `auth_owner`, `EXECUTE` solo para el rol de aplicación, candado exclusivo por empresa `plataforma_membresia:<tenant>` (el mismo de 0027/0031), `lock_timeout` 5 s, revocación de refresh con fallo cerrado.
- Cuatro políticas RLS nuevas solo para `auth_owner` (`dueno_membresia_cambiar_leer`, `dueno_membresia_cambiar`, `dueno_refresh_cambiar_leer`, `dueno_refresh_cambiar_revocar`) y `GRANT UPDATE (rol, activa) ON membresia TO auth_owner`.
- Tabla `membresia_auditoria` (`0034`), inmutable, con RLS forzada.
- Web `/app/usuarios`: «Hacer administrador» / «Pasar a contador», «Desactivar» (con confirmación) y «Reactivar» en las filas de las demás personas.

### No incluye

- Pantalla o endpoint para **leer** `membresia_auditoria` (la app tiene `SELECT` pero ninguna ruta la expone): decidido en Q2; ver «Mejoras futuras».
- Editar nombre o correo, restablecer contraseñas, invitar (ya existe, 002) o vincular a otro tenant (P17, abierta).
- Cambiar el propio rol o desactivarse uno mismo.
- Cambios a la consola de plataforma (017).

## Requisitos (EARS)

1. Cuando un admin activo envía `PUT /usuarios/{usuario_id}` con `{rol, activa}` válidos para otra persona con membresía en su empresa, el sistema debe escribir `membresia.rol` y `membresia.activa` y responder `200 {id, rol, activa}`. *(C1: además con `rol_esperado` y `activa_esperada` iguales al estado vigente; ver req. 18.)*
2. Cuando el cuerpo no es un objeto con exactamente las claves `rol` y `activa`, `rol` no está en `{admin, contador}` o `activa` no es booleano, el sistema debe responder `400 solicitud_invalida` sin cambiar nada. *(C1: las claves exactas pasan a ser cuatro; ver req. 19.)*
3. Cuando quien llama no es admin activo según `membresia` leída en esa petición (no según el JWT), el sistema debe responder `403`; sin sesión, `401`; con `debe_cambiar_password`, `403 cambio_password_requerido`.
4. Cuando `usuario_id` no tiene membresía en la empresa de la sesión (otra empresa o inexistente), el sistema debe responder `404 no_encontrado` sin cambios ni auditoría.
5. Cuando el admin intenta cambiar su propio rol o desactivarse, el sistema debe responder `409 cambio_propio_no_permitido` sin cambios.
6. Cuando el cambio dejaría a la empresa sin ningún admin activo, el sistema debe responder `409 ultimo_admin` sin cambios. (Defensa en profundidad: con 3 y 5, hoy no es alcanzable.)
7. Cuando lo pedido coincide con el estado actual, el sistema debe responder `200` sin escribir, sin revocar y sin auditar.
8. Cuando se desactiva una membresía o cambia su rol, el sistema debe revocar en la misma transacción todas las familias de refresh vivas de esa membresía (hasta 10 pasadas); si quedan vivas, debe fallar cerrado con `503` sin cambiar nada.
9. Cuando una membresía queda desactivada o con otro rol, el sistema debe aplicar el nuevo acceso en la siguiente petición de esa persona aunque su JWT siga vigente (`401` si inactiva; `403` en rutas de admin si pasó a contador).
10. Cuando se reactiva una membresía, la persona debe poder volver a usar la aplicación con su sesión o entrando de nuevo.
11. Cuando el candado exclusivo de membresías de la empresa no se obtiene en 5 s, el sistema debe responder `503` sin cambiar nada.
12. Cuando un cambio se aplica, el sistema debe insertar en la misma transacción una fila de `membresia_auditoria` por cada aspecto cambiado: `rol_cambiado` (con `rol_anterior` y `rol_nuevo` distintos) y `usuario_desactivado` o `usuario_reactivado` (sin roles); solo ids de empresa, actor y persona, acción, roles y hora; nunca nombres, correos ni contraseñas.
13. El sistema debe mantener `membresia_auditoria` inmutable: la aplicación solo `SELECT` de su empresa; `auth_owner` solo `INSERT` de sus seis columnas, acotado por la GUC de tenant de la función; nadie `UPDATE`, `DELETE` ni `TRUNCATE`.
14. Cuando un cambio se rechaza (400, 403, 404, 409, 503), el sistema no debe dejar fila de auditoría.
15. El sistema no debe registrar en logs el cuerpo, el nombre ni el correo de la persona.
16. Cuando la función termina (con éxito o con error controlado), debe vaciar sus GUC `app.auth_membresia_tenant` y `app.auth_membresia_usuario` y las doce `app.auth_*` anteriores.
17. Cuando el admin abre `/app/usuarios`, la web debe ofrecer las acciones de rol y activación solo en las filas de las demás personas, pedir confirmación para desactivar, mostrar el mensaje del servidor si rechaza y releer la lista tras un cambio.

## Criterios de aceptación

Estado de cobertura con las pruebas existentes (`tests/` = `backend/tests/`). «BRECHA» = sin prueba que lo fije; se cierra en la tarea indicada.

| # | Criterio | Prueba existente | Estado |
|---|---|---|---|
| A1 | Admin cambia el rol de otra persona: `200` con el estado nuevo (req. 1) | `test_usuarios_cambio_api.py::test_admin_cambia_el_rol_y_responde_el_estado` | Cubierto |
| A2 | Cuerpo inválido `400` (req. 2) | `::test_cuerpo_invalido_da_400` (7 casos) | Cubierto |
| A3 | Rol en servidor: contador `403` sin cambios; sin sesión `401`; rol declarado (req. 3) | `::test_contador_recibe_403_y_no_cambia_nada`, `::test_sin_sesion_recibe_401`, `test_roles.py` (`usuarios.cambiar: {admin}`) | Cubierto |
| A4 | Con `debe_cambiar_password`, `403 cambio_password_requerido` (req. 3) | `test_cambio_password.py` recorre `url_map` | Cubierto si el recorrido incluye `usuarios.cambiar`: **verificar en T3** |
| A5 | Aislamiento por tenant en la API: persona de otra empresa `404`, sin cambios ni auditoría en ninguna empresa (req. 4, 14) | `::test_persona_de_otra_empresa_da_404_sin_cambios`, `::test_persona_de_otra_empresa_no_deja_filas` | Cubierto |
| A6 | Aislamiento en la función: llamada directa con `p_tenant` de otra empresa o `p_actor` que no es admin activo de ella da `42501` sin cambios (req. 3, 4) | — | **BRECHA → T1** |
| A7 | `usuario_id` inexistente `404` (req. 4) | — | **BRECHA → T3** |
| A8 | No auto-degradarse ni auto-desactivarse `409` (req. 5) | `::test_no_se_cambia_el_propio_rol_ni_se_desactiva_uno_mismo` | Cubierto |
| A9 | Nunca queda la empresa sin admin activo, también con dos admins que se degradan a la vez (req. 6) | — (la guardia `ultimo_admin` no es alcanzable por la API) | **BRECHA → T1** (carrera de degradación mutua) |
| A10 | Idéntico: `200` sin revocar ni auditar (req. 7) | `::test_sin_cambios_responde_200_sin_revocar`, `::test_cambio_que_no_hace_nada_no_escribe_auditoria` | Cubierto |
| A11 | Desactivar revoca refresh y corta el JWT vigente (req. 8, 9) | `::test_desactivar_revoca_refresh_y_el_acceso_vigente_cae` | Cubierto |
| A12 | Cambiar rol revoca refresh y aplica el rol en la siguiente petición (req. 8, 9) | `::test_cambio_de_rol_se_aplica_en_la_siguiente_peticion` | Cubierto |
| A13 | Reactivar devuelve el acceso (req. 10) | `::test_reactivar_devuelve_el_acceso` | Cubierto |
| A14 | Candado ocupado: `503` sin cambios ni auditoría (req. 11) | `test_openapi.py` (forma de la respuesta, con `monkeypatch`) | Parcial: **BRECHA → T1** (candado real tomado por otra transacción) |
| A15 | Auditoría de rol, desactivar, reactivar y doble fila (req. 12) | `::test_cambio_de_rol_queda_en_la_auditoria`, `::test_desactivar_queda_en_la_auditoria_sin_roles`, `::test_reactivar_queda_en_la_auditoria`, `::test_rol_y_activacion_en_una_peticion_dan_dos_filas` | Cubierto |
| A16 | Auditoría inmutable para la app y para `auth_owner`; aislada por empresa (req. 13) | `::test_la_app_no_puede_modificar_ni_borrar_la_auditoria`, `::test_auditoria_de_una_empresa_no_aparece_en_otra`, `test_auth_tables_isolation.py::test_owner_auditoria_solo_inserta_en_la_empresa_de_la_guc`, `test_catalog_rls.py::test_membresia_auditoria_is_immutable_for_every_role` | Cubierto |
| A17 | Rechazos sin auditoría (req. 14) | `::test_intento_rechazado_no_deja_filas` (400, 403, 409) | Parcial: falta `503` → **T1** |
| A18 | Sin datos personales en logs (req. 15) | — | **BRECHA → T3** |
| A19 | GUC vaciadas al terminar, con éxito y con error (req. 16) | `test_catalog_rls.py` fija las GUC y la huella del cuerpo; no hay prueba de comportamiento | **BRECHA → T1** |
| A20 | Catálogo: políticas, `GRANT` y dueño exactos (0033/0034) | `test_catalog_rls.py` (`EXPECTED_OWNER_COLUMNS`, políticas `dueno_*`, `cambiar_membresia`), `test_c8_supabase.py`, `test_auth_tables_isolation.py::test_owner_cannot_update_usuario_membresia_or_tenant` | Cubierto |
| A21 | Migración 0033: up/down/up toca solo sus objetos, el downgrade conserva roles y activaciones, la sentencia fallida no filtra SQL, sin `auth_owner` falla claro | — | **BRECHA → T2** |
| A22 | Migración 0034: cuerpo = 0033 + auditoría; downgrade restaura 0033 | `test_migrations.py::test_0034_body_is_exactly_0033_plus_the_audit_inserts`, `::test_downgrade_0034_restores_the_0033_body_and_drops_the_audit_table` | Cubierto; faltan sentencia fallida y sin `auth_owner` de 0034 → **T2** |
| A23 | Web: acciones solo sobre otras personas, confirmar desactivar, mensaje del servidor, relectura (req. 17) | `web/src/routes/admin/Usuarios.test.tsx` («cambiar rol y estado», 5 pruebas) | Cubierto en pruebas; **sin verificación en navegador** 375/1440 px → **T5** |
| A24 | Revisión de seguridad del código existente contra esta spec | — | **T4** |

## Reglas de dominio

- Roles de empresa: solo `admin` y `contador` (`docs/03`). El desarrollador de plataforma no es un rol de empresa.
- Desactivar es lógico (`membresia.activa = false`); nada se borra (constitución 6).
- Una empresa siempre conserva al menos un admin activo (misma regla que P31 para la consola).
- Nadie cambia su propio rol ni se desactiva a sí mismo.
- El rol y la activación vigentes se leen de `membresia` en cada petición; el JWT no manda.
- `membresia_auditoria` solo crece; su `downgrade` la borra (pérdida de historial): no se ejecuta en producción sin decisión humana. *(C1, H2: el `downgrade` de 0034 se niega si la tabla tiene filas, salvo variable de entorno explícita; ver req. 23.)*

## Riesgos

- **R1. Cambio de auth sin spec aprobada.** Mitigación: esta spec, T4 (`security-reviewer`) y la decisión humana de Q1 (2026-12-07).
- **R2. La función confía en `p_tenant` y `p_actor` que le pasa Flask.** El rol de aplicación tiene `EXECUTE` y podría llamarla con otra empresa si alguien inyectara SQL en la app; la función solo exige que `p_actor` sea admin activo de `p_tenant`. Es el mismo patrón que otras funciones `acceso.*`. T1 lo fija con pruebas. **Resuelto en T4 (Q3):** riesgo residual aceptado, sin endurecer la función; se documenta en `docs/02` (T6).
- **R3. Producción puede no estar en `0034`.** `docs/09` y `MEMORY.md` dicen `0032`; lo comprueba el humano (018, A3 y 2.1.2). No se asume. Con C1, la migración nueva se aplica en producción **con respaldo previo** (R7).
- **R4. `downgrade` de 0034 borra la auditoría.** Solo con decisión humana. C1 (H2) lo convierte en una guarda en código (req. 23).
- **R5. Candado compartido con login y refresh.** Un cambio de membresía espera hasta 5 s y puede dar `503`; lo mismo que la consola (0027/0031).

## Preguntas abiertas

- **Q1 — Decidida por el humano el 2026-12-07: «Confirmarlo tal cual».** Entra al MVP que el admin de la empresa cambie el rol de otra persona (`admin`/`contador`) y la desactive o reactive, como está implementado: sin poder cambiarse a sí mismo y con auditoría. Responde P17 de `docs/05` y CU-ACC-05 de `docs/07`; su actualización va en T6. (Pregunta original: ¿entra al MVP lo ya implementado? Opciones: confirmar tal cual, confirmar con cambios o retirarlo.)
- **Q2 — Decidida por el humano el 2026-12-07: «No por ahora».** `membresia_auditoria` no tiene pantalla ni endpoint de lectura; queda como registro en la base. Una vista de historial es mejora futura con su propia spec (ver «Mejoras futuras»). (Pregunta original: ¿alguien debe **ver** `membresia_auditoria`?)
- **Q3 — Resuelta por el `security-reviewer` en T4 (2026-12-07): no se endurece la función.** Solo el rol de aplicación tiene `EXECUTE`; Flask pasa el tenant del JWT ya verificado (el de la `tenant_session`) y el actor de `current_user()`; quien pudiera ejecutar SQL como la app ya podría fijar `app.tenant_id` a su gusto, así que exigir `p_tenant = app.tenant_id` no añade una barrera real. Riesgo residual aceptado; se escribe en `docs/02` en T6. (Pregunta original: ¿se exige además que `p_tenant` coincida con `app.tenant_id` dentro de la función?)
- Sin preguntas abiertas de producto, dominio ni precios en C1: las decisiones técnicas del cambio (estado esperado en el cuerpo, `400` sin periodo de transición, guarda del `downgrade` con variable de entorno) se justifican en «Cambios de alcance» y en `plan.md`.

## Cambios de alcance

### C1 — Correcciones de la auditoría T4: actualización perdida (H1), guarda del `downgrade` de 0034 (H2) y errores transitorios (H6)

**Origen y decisión.** Auditoría T4 del `security-reviewer` (hallazgos H1–H8 en `tasks.md`, sección «Hallazgos»). El humano aprobó el 2026-12-07 corregir H1, H2 y H6. Se añaden por cercanía, sin cambiar el comportamiento visible, H4 (misma función de `db.py`) y la corrección del docstring de H7. H3 queda como deuda (ver «Deuda que C1 no cierra»). Tareas: T7–T10 en `tasks.md`.

**Derivación.** No cambia el alcance de `docs/01` ni las reglas de dominio: corrige el comportamiento de lo ya aprobado (Q1) para que el servidor siga siendo la autoridad (constitución 3) cuando dos admins actúan a la vez, y protege el historial (constitución 6). No contradice ADR-001 a 004. Toca auth, SQL y migración: revisión de `reviewer` y `security-reviewer` obligatoria en T7–T9.

**Problema (H1).** La web envía `{rol, activa}` completos tomados de la lista en caché (`Usuarios.tsx:203`). Si el admin A desactiva a X y el admin B, con la lista vieja, pulsa «Pasar a contador», el cuerpo de B lleva `activa: true` y X queda reactivado sin que nadie lo haya pedido.

**Decisión de diseño H1: estado esperado en el cuerpo, `409 estado_cambiado`.** Se descarta el patrón `If-Match`/`412`/`428` de los activos (`docs/02`, «concurrencia optimista»; `backend/app/activos/cambios.py`) porque exige una columna `row_version` en `membresia`, que también escriben las funciones de la consola (`acceso.plataforma_*`, 0027 y 0031); habría que tocarlas o añadir un disparador, y `GET /usuarios` es una lista sin `ETag` por fila. El estado esperado compara exactamente los dos campos que la persona vio y no cambia el esquema de `membresia`. Al no ir en la cabecera `If-Match`, el rechazo es `409` (conflicto con el estado vigente), no `412`.

**Decisión de compatibilidad: sin transición; el cuerpo de dos claves da `400 solicitud_invalida`.** La única consumidora de `PUT /usuarios/{usuario_id}` es la web propia, que sale en el mismo despliegue manual que la API (`docs/09`: migrar y después desplegar). Aceptarlo de forma transitoria dejaría H1 abierto por la API y obligaría a una segunda migración y otra tarea para retirarlo. Efecto conocido: una pestaña abierta con la versión anterior recibe `400` hasta recargar; la web relee la lista tras cualquier respuesta.

**Decisión H2: negarse, no renombrar.** El `downgrade` de 0034 se niega si `membresia_auditoria` tiene filas, salvo que la variable de entorno `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA` valga exactamente `si`. Se descarta renombrar la tabla porque dejaría fuera del control de Alembic una tabla con RLS, `GRANT` a la app y FK a `membresia`, que rompería `up_down_up_touches_only_its_objects` y un nuevo `upgrade` de 0034. **Editar 0034 ya aplicada:** Alembic no vuelve a ejecutar el `upgrade` de una revisión aplicada ni compara el archivo; cambiar solo `downgrade()` no altera ninguna base que ya está en 0034 (tampoco producción) y solo actúa cuando alguien baja por debajo de 0034. La guarda **no puede ir en la migración nueva**: el `downgrade` de la nueva solo vuelve a 0034 y nunca borra la tabla; el `DROP TABLE` vive en `0034.downgrade()`. El `upgrade()` de 0034 no se toca (una prueba lo fija).

**Decisión H6.** `40P01` (interbloqueo) y `40001` (fallo de serialización) en `acceso.cambiar_membresia` dan el `503` genérico, igual que la consola (`_SQLSTATE_TRANSITORIOS` de `backend/app/plataforma/modulos/usuarios/service.py`, 0027) y el cambio de contraseña (`backend/app/auth/service.py`), sin SQLSTATE ni mensaje de la base en el cuerpo ni en logs.

**Decisión H4.** `db.cambiar_membresia` ejecuta la función dentro de `session.begin_nested()`: un rechazo revierte solo el `SAVEPOINT` y la transacción de la `tenant_session` sigue sana (hoy queda abortada y se hace `COMMIT` sobre ella). Se corrige el docstring de `MembresiaRechazada`.

#### Requisitos (EARS) del cambio

18. Cuando un admin activo envía `PUT /usuarios/{usuario_id}` con `{rol, activa, rol_esperado, activa_esperada}`, el sistema debe, **bajo el candado exclusivo de la empresa** y tras las comprobaciones de actor, cambio propio y existencia (req. 3–5), aplicar este orden: (a) si el estado vigente ya es `{rol, activa}`, responder `200` sin escribir, revocar ni auditar (req. 7; un reintento tras perder la respuesta no falla); (b) si no, y el estado vigente es distinto de `{rol_esperado, activa_esperada}`, responder `409 estado_cambiado` sin escribir, sin revocar y sin auditar; (c) si coincide, seguir con la regla de último admin, el cambio, la revocación y la auditoría (req. 6, 8, 12).
19. Cuando el cuerpo no es un objeto con exactamente las claves `rol`, `activa`, `rol_esperado` y `activa_esperada`, `rol` o `rol_esperado` no están en `{admin, contador}`, o `activa` o `activa_esperada` no son booleanos, el sistema debe responder `400 solicitud_invalida` sin cambiar nada. El cuerpo anterior de dos claves recibe `400` (sin transición).
20. Cuando el sistema responde `409 estado_cambiado`, el mensaje debe estar en español, sin nombre ni correo de la persona, y decir que otra persona la cambió mientras tanto y que se revise la lista actualizada (texto exacto en `plan.md`).
21. Cuando el admin pulsa una acción en `/app/usuarios`, la web debe enviar como `rol_esperado` y `activa_esperada` el rol y la activación que muestra esa fila (o la del diálogo de confirmación de «Desactivar»), y ante `409 estado_cambiado` debe mostrar el mensaje del servidor y releer la lista.
22. Cuando `acceso.cambiar_membresia` termina con `40P01` o `40001`, el sistema debe responder el `503` genérico, sin cambios, sin auditoría y sin el SQLSTATE ni el mensaje de la base en el cuerpo ni en logs.
23. Cuando se ejecuta el `downgrade` de 0034 y `membresia_auditoria` tiene al menos una fila, el sistema debe negarse antes de cualquier sentencia de borrado, con un mensaje en español sin datos de la tabla, salvo que `DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA=si`. La comprobación debe ver las filas aunque la tabla tenga RLS forzada y el migrador no tenga `BYPASSRLS` (falla cerrada: si no puede comprobarlo, se niega).
24. Cuando un rechazo controlado de la función (`403`, `404`, `409`, `503`) termina la llamada, la transacción de la petición no debe quedar abortada y `app.tenant_id` debe conservar el valor de la sesión; tras un éxito también.
25. La migración nueva debe dejar una sola `acceso.cambiar_membresia`, de siete argumentos, con: `SECURITY DEFINER`, `STRICT`, dueña `auth_owner`, `EXECUTE` solo para el rol de aplicación (`REVOKE` de `PUBLIC` y de los roles de Supabase), `SET search_path = pg_catalog, pg_temp`, `lock_timeout` 5 s, el mismo candado `plataforma_membresia:<tenant>` y el vaciado de las 14 GUC `app.auth_*` al entrar y al salir. La versión de cinco argumentos deja de existir. Su `downgrade` debe restaurar exactamente la función de 0034 con la misma ACL.

#### Criterios de aceptación del cambio

| # | Criterio | Tarea |
|---|---|---|
| A25 | Carrera H1 reproducida: A desactiva a X; B envía «Pasar a contador» con `activa_esperada: true` → `409 estado_cambiado`; X sigue desactivado y con su rol; ninguna fila nueva de auditoría; refresh de X sin cambios por esa llamada | T8 |
| A26 | Estado esperado distinto pero pedido = vigente → `200` sin escribir ni auditar | T8 |
| A27 | Cuerpo de dos claves y cada clave/valor inválido nuevo → `400` sin cambios ni auditoría | T8 |
| A28 | Catálogo: una sola `acceso.cambiar_membresia` (siete argumentos), dueño, ACL, `search_path`, `lock_timeout`, 14 GUC; la de cinco argumentos no existe; up/down/up toca solo la función; sentencia fallida sin SQL; sin `auth_owner` falla claro; `downgrade` = cuerpo y ACL de 0034 | T8 |
| A29 | Contrato `openapi.yaml`: cuerpo de cuatro claves obligatorias sin adicionales y `409` con `estado_cambiado`; `test_openapi.py` lo recorre | T8 |
| A30 | `downgrade` de 0034 con filas y sin la variable → se niega, sigue en 0034, tabla y RLS forzada intactas; con la variable o sin filas → baja como antes; `upgrade` de 0034 sin cambios | T7 |
| A31 | `40P01` y `40001` → `503` genérico sin SQLSTATE en el cuerpo ni en logs, sin auditoría | T9 |
| A32 | Tras rechazo y tras éxito: transacción sana (consulta siguiente funciona), `app.tenant_id` sin cambios | T9 |
| A33 | Pruebas endurecidas de la revisión de T1: `SET LOCAL statement_timeout` en los ayudantes del candado; un cambio válido no revoca refresh de otras membresías (de A y de B); `persona_de_otra_empresa` con `P0002` exacto | T9 |
| A34 | Web: envía el estado de la fila como esperado; ante `409 estado_cambiado` muestra el mensaje y relee la lista; verificado a 375 y 1440 px con dos pestañas | T10, T5 |

#### Riesgos del cambio

- **R6. Ventana entre migrar y desplegar.** Al migrar primero (`docs/09` §7), el código anterior llama a la función de cinco argumentos, que ya no existe: `PUT /usuarios/{id}` da `500` hasta desplegar la imagen nueva (minutos; acción poco frecuente). Al revés sería igual. Aceptado; el orden de `docs/09` no cambia.
- **R7. Producción.** Si producción ya está en 0034 (o en 0032, R3), la migración nueva se aplica con **respaldo previo** (`pg_dump` y procedimiento de la spec 018, `docs/09` §7–§8). Lo hace el humano.
- **R8. Número de migración en disputa.** Otra sesión tiene sin publicar `backend/migrations/versions/0035_limite_tasa_invitar.py` (spec 026), que también revisa 0034. La migración de C1 toma **la siguiente libre (0035 o 0036 según lo publicado en `develop`), encadenada al head real**; si al empezar T8 hay en el árbol una migración de otra spec sin publicar que revise el mismo head, se para y se avisa al coordinator (dos heads rompen `alembic upgrade head`).
- **R9. `develop` incoherente entre T8 y T10.** Tras T8 la API exige cuatro claves y la web vieja recibe `400` hasta T10. Ninguna prueba de e2e ejerce `PUT /usuarios` (`flujo.spec.ts` solo invita desde `/app/usuarios`); T10 va justo después de T8 y T9 y `main` no se integra entre T8 y T10.
- **R10. La guarda de H2 no ve filas bajo RLS forzada** si cuenta como un rol sin política: falsa seguridad. Req. 23 exige comprobarlo como dueño sin `FORCE` dentro de la transacción del `downgrade` (o negarse), con prueba que inserte filas por la función.

#### Deuda que C1 no cierra

- **H3:** las funciones `acceso.*` de 0016, 0018, 0023, 0024 y 0026 no vacían `app.auth_membresia_tenant/_usuario`. T1 (f) probó que no hay fuga. Reemplazar cinco funciones en esta migración multiplicaría el riesgo y la superficie de prueba sin un defecto observable; se amplía su vaciado cuando una migración futura toque cada una.
- **H5:** la regla de último admin depende de `READ COMMITTED` (fijado en T1); se documenta en `docs/02` (T6).
- **H8:** los cambios desde la consola se auditan en `plataforma_auditoria`, no en `membresia_auditoria`; se documenta en `docs/02` y `docs/03` (T6).

## Mejoras futuras

- **Vista del historial de `membresia_auditoria`** (Q2, humano 2026-12-07: «No por ahora»): pantalla o endpoint de lectura para el admin de la empresa. Fuera de esta spec; si se pide, va en una spec propia.
