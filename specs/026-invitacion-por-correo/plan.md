# Plan 026 — Invitación por correo

## 1. Arquitectura

Sin piezas nuevas: monolito Flask + web React (ADR-001, 002). Se reutiliza:

- **Correo (spec 014):** `backend/app/correo/` — `CorreoConfig` (`carpeta` | `smtp`, `URL_PUBLICA`), `Correo._programar` (hilo `daemon` acotado por `BoundedSemaphore`, sin colas ni reintentos, nunca lanza, logs solo con tipo y `request_id`), marco HTML `_MARCO`/`_TITULO`/`_PARRAFO`/`_BOTON` de `plantillas.py`.
- **Envío tras el `COMMIT` (spec 017, C1d):** el patrón de `backend/app/plataforma/modulos/usuarios/aviso.py` — `after_this_request` que solo actúa con el código de éxito, y `response.call_on_close` para que el arranque del hilo no entre en la latencia. Destino con `app.auth.recuperacion.destino_de` (normaliza y exige dirección simple).
- **Límite de tasa (spec 002, T10; 017, O1):** `app.auth.limits` (`_enforce`, HMAC con `derive_key` y contexto propio por ámbito, transacción propia confirmada, `429` genérico, `503` si no puede contar) y `limite_tasa` con el `CHECK` de ámbitos (patrón de la migración `0025_limite_tasa_plataforma`).

Flujo de `POST /invitaciones` (solo `admin`, `require_role` abre la `tenant_session`):

1. Validar el cuerpo (como hoy) → `400`.
2. **Nuevo:** `limits.limit_invite(tenant_id, usuario_id)` → `429`/`503` antes del `INSERT`.
3. `service.create_invitation(...)` (como hoy).
4. **Nuevo:** decidir `correo` con datos que no dependen de la existencia de cuenta: `desactivado` si `not correo_activo(app)`; `no_entregable` si `destino_de(email) is None`; si no, `enviando` y se registra el envío diferido (`invitaciones/correo.py::programar`), que captura empresa, quien invita, rol, destino, token y `request_id` y, en `after_this_request` con `status_code == 201`, añade `call_on_close(enviar)`. `enviar` llama a `get_correo(app).enviar_invitacion(...)` dentro de `try/except` (solo el tipo al log).
5. Responder `201` con `correo`.

El `COMMIT` lo hace `require_role` al volver la vista y antes de `process_response`, así que `after_this_request` corre tras el `COMMIT` (mismo supuesto que `aviso.py` con `require_desarrollador`); **T3 lo fija con una prueba** de fallo de `COMMIT` → `5xx` y cero envíos (A5). Si la prueba muestra lo contrario, la tarea se detiene y se informa.

Nombre de la empresa: `empresa.service.obtener(session)`; si no hay ficha, `current_user().tenant_nombre` (equivale a `vista`). Quien invita: `current_user().nombre`. Ambos ya pasaron la regla de nombres visibles (`app.nombres`, ≤ 120 caracteres, sin `Cf`/bidi).

## 2. Plantilla (`backend/app/correo/plantillas.py`)

- `enlace_invitacion(url_publica, token)` → `{url}/invitacion#{token}`, con la misma validación `_TOKEN` (el token de invitación es `secrets.token_urlsafe(32)`, igual que el de recuperación).
- `componer_invitacion(remitente, destino, url_publica, token, *, empresa, invita, rol)`:
  - Asunto: `Invitación a {empresa} en AssetControl` (cabecera la codifica `EmailMessage`; `empresa` ya sin CR/LF por la regla de nombres; se comprueba en prueba).
  - Texto plano: «Hola:\n\n{invita} te invitó a {empresa} en AssetControl como {rol}.\nAbre este enlace para crear tu cuenta: solo escribes tu nombre y una contraseña.\n\n{enlace}\n\nVence en 72 horas y solo sirve una vez.\n\n{nota D3}\n\nSi no esperabas esta invitación, ignora este mensaje.\n\nAssetControl\n».
  - HTML: `_TITULO` «Te invitaron a {empresa}», `_PARRAFO` con quien invita y el rol, botón «Aceptar invitación», línea de vigencia, enlace de respaldo, `_PARRAFO_FINAL` con la nota D3, pie «Si no esperabas esta invitación, ignora este mensaje.». Todo dato variable con `html.escape`.
  - Textos finales: los ajusta el `designer` en T5 sin cambiar el contenido obligatorio del req. 6.
- **Refactor mínimo de `_BOTON`:** hoy fija «Vence en 30 minutos y solo sirve una vez.». Se pasa la línea de vigencia como parámetro (`{vigencia}`); 014 y 017 pasan la cadena actual. A2 exige salida idéntica para recuperación y aviso (con y sin enlace).
- El docstring del módulo deja de decir «sin datos de la empresa ni de la persona» para el correo de invitación (que sí lleva empresa y quien invita, nunca datos de negocio). **Coordinación con la 025 T1**, que cambia la línea 4 de ese docstring («clínica» → «empresa»): ver tasks.md.

`backend/app/correo/__init__.py`: `_INVITACION = _Tipo("de invitación", "correo-invitacion")` y `Correo.enviar_invitacion(destino, token, *, empresa, invita, rol, request_id=None)` por `_programar` (mismo cupo `MAX_CONCURRENCIA`).

## 3. Tablas afectadas y migración

- **`limite_tasa`:** solo el `CHECK` `limite_tasa_ambito_check` suma `invitar_creador` e `invitar_empresa`. Sin tablas, columnas, `GRANT` ni políticas nuevas. Migración `00NN_limite_tasa_invitar` (siguiente libre; hoy el head es `0034_membresia_auditoria`, así que **0035** salvo que la 024 abra antes su `0035`: el implementer toma el número libre al empezar T2 y lo anota). Mismo patrón que `0025`: nombre del `CHECK` leído del catálogo, `downgrade` borra solo los contadores de los dos ámbitos y restaura el `CHECK` anterior, y falla claro si la RLS de la purga no deja borrar.
- **`invitacion`, `usuario`, `empresa`, `tenant`:** sin cambios de esquema. `invitacion` se escribe como hoy; `empresa`/`tenant` solo se leen en la `tenant_session`.

## 4. Endpoints y contrato (`backend/openapi.yaml`)

- `POST /invitaciones`: sin cambio en el cuerpo de entrada. `201` → `InvitacionCreada` suma `correo` (`required`, `enum: [enviando, desactivado, no_entregable]`, con descripción: depende solo de la configuración y de la forma de la dirección; `enviando` no garantiza la entrega). Se añaden `429` (`DemasiadasSolicitudes`) y `503` (`ServicioNoDisponible`) a sus respuestas.
- `web`: `npm run api:types` regenera `web/src/lib/api/schema.d.ts`; `web/src/lib/api/cliente.ts` usa el tipo regenerado.
- Sin endpoints nuevos.

## 5. Permisos

- Igual que hoy: solo `admin` (`require_role("admin")`); contador `403` antes del cuerpo; sin sesión `401`; con `debe_cambiar_password`, `403 cambio_password_requerido` (comprobación central de la 017).
- El límite usa el `usuario_id` y el `tenant_id` del token validado contra `membresia`, nunca del cuerpo.
- `limite_tasa`: la app solo usa sus funciones de contar; ningún `GRANT` nuevo.

## 6. Configuración

`RateLimits` suma `invitar_creador = 30`, `invitar_empresa = 60`, `invitar_window_seconds = 86400` (D2), en `RATE_LIMIT_VARS` como `RATE_LIMIT_INVITAR_CREADOR` (1–10000), `RATE_LIMIT_INVITAR_EMPRESA` (1–10000), `RATE_LIMIT_INVITAR_WINDOW_SECONDS` (60–86400). `limit_invite` usa su ventana propia en `contar_intentos` y en `TooManyRequestsError(Retry-After)`; se añade a `_enforce` un parámetro de ventana (por defecto la global, sin cambiar las demás llamadas). `.env.example`: las tres variables comentadas, sin valores reales.

## 7. Web (`web/src/routes/admin/Usuarios.tsx`)

- `Resultado` recibe `correo` y muestra los tres estados de req. 13 y D1; el enlace y «Copiar enlace» siempre visibles (en `enviando`, en un bloque secundario «¿No le llegó? Copia el enlace»; decisión de jerarquía del designer).
- `DialogoInvitar`: descripción neutra que no prometa el correo cuando puede estar apagado (p. ej. «Le llegará un correo con el enlace si el envío está activo; también podrás copiarlo.»; texto final del designer). Mensaje del `429` en el error del formulario, sin vaciar los campos.
- Sin dependencias nuevas. Kit propio (`web/src/components/kit/`).

## 8. Estrategia de pruebas (tests primero en cada tarea)

| Capa | Archivo | Qué fija |
|---|---|---|
| Plantilla | `backend/tests/test_correo.py` (o `test_correo_invitacion.py` nuevo) | A1, A2; escapado; sin recursos externos; token solo tras `#`; destinatario/token inválidos sin repetir el valor |
| Envío | `test_correo.py` | `enviar_invitacion` usa el cupo, nunca lanza, log solo tipo y `request_id` |
| Límite | `backend/tests/test_rate_limits.py`, `test_config.py` | contadores por creador y empresa aislados entre empresas; `429` genérico con `Retry-After` propio; `503` al fallar; rangos de configuración |
| Migración | `backend/tests/test_migrations.py`, `test_catalog_rls.py` | A7; el `CHECK` incluye los dos ámbitos |
| Ruta | `backend/tests/test_invitaciones_crear.py`, `test_invitaciones_correo.py` (nuevo) | A3–A6, A8; buzón `carpeta` en `tmp_path`; `Correo.esperar()` para sincronizar; contador `403` y `401` siguen igual |
| Contrato | `backend/tests/test_openapi.py`, `test_roles.py` | A9 |
| Logs | `backend/tests/test_no_secrets_in_logs.py` | A8 (DEBUG) |
| Web | `web/src/routes/admin/Usuarios.test.tsx`, guarda `web/src/test/textoEmpresa.test.ts` (025) | A10 |
| Navegador | skill `browser-qa` | A11, 375 y 1440 px |

Datos de prueba sintéticos (`@ejemplo.com`, empresas ficticias); nunca datos de la clínica.

## 9. Riesgos (técnicos)

- Orden `COMMIT` / `after_this_request` (§1): fijado por A5.
- Refactor de `_BOTON` cambia correos vigentes: fijado por A2.
- `Retry-After` de 24 h puede confundir: la web no lo muestra como cuenta atrás, solo «intenta más tarde».
- Un `.eml` por prueba en el buzón: usar `tmp_path` y `CORREO_CARPETA`; no escribir en `backend/.buzon` desde las pruebas.

## 10. Alternativa descartada

- **Enviar dentro de la petición (síncrono) y devolver al admin si el SMTP aceptó.** Daría un estado real del envío, pero suma hasta 45 s de SMTP a la petición, mantiene la transacción o exige otra, y un tiempo de respuesta distinto según el servidor de destino; además se aparta del patrón de la 014/017. Se descarta: envío en segundo plano y «Copiar enlace» como respaldo.
- **Rechazar la invitación si el correo ya tiene cuenta.** Evitaría correos inútiles, pero crea el oráculo de existencia de cuenta que la spec prohíbe (Q16, H-2).
- **Tope de invitaciones pendientes contando filas de `invitacion`.** Exige leer `invitacion` en cada alta y no limita a quien invita y deja vencer; el contador en `limite_tasa` reutiliza lo que ya existe y cubre la condición 10.
