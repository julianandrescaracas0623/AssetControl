# Tasks 025 — Texto «empresa» en lugar de «clínica»

Cuatro tareas, cada una ≤ 1 día. La lista exacta de líneas que cambian y las que no está en `plan.md` §1; ninguna tarea cambia una línea marcada **N** ni un identificador, clave, código de error o migración. Si aparece un contrato con la palabra, la tarea se detiene y se informa al `coordinator`.

Verificación común backend: `cd backend && PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q <archivos>`, `uv run ruff check .` y `uv run ruff format --check .`. Web: `cd web && npm test -- <filtro>`, `npm run lint`, `npm run typecheck`.

**Estado:** G1–G3 aprobadas por el `coordinator` por la regla de autonomía de `AGENTS.md` (2026-12-07, a pedido del humano). Cumple la regla: (a) se deriva de `docs/01` (producto «para empresas») y del pedido del humano; (b) no contradice ADR ni constitución (no toca `docs/adr/`); (c) sin preguntas abiertas de producto, dominio ni precios (D1–D4 de `spec.md` son decisiones de redacción ya tomadas). Sin migraciones, esquema, auth, roles ni dependencias.

## T1 — Backend: mensaje y ayuda de la CLI, docstrings, `openapi.yaml` y guarda

- **Resultado:**
  - Pruebas primero (en rojo): `backend/tests/test_texto_empresa.py` con (a) guarda sobre `backend/app/**/*.py` y `backend/openapi.yaml` con lista permitida exacta (`auth/credentials.py` ×2, `cli.py` «ni usa datos de la clínica», `sembrar.py` «Nunca el Excel de la clínica»); (b) `flask sembrar-demo --help` y `flask sembrar-contador --help` (vía `CliRunner`) dicen «empresa» y no «clínica»; (c) `SembrarError` con admin inexistente dice «No hay un administrador activo con ese correo en una sola empresa.» (mismo camino que `test_cli_sembrar.py`, sin base real de la clínica).
  - Cambios: `sembrar.py:39`; `cli.py:30, 34, 439, 458`; docstrings de `activos/exportar.py:67`, `catalogo/__init__.py:1`, `correo/plantillas.py:4`; descripciones de `openapi.yaml:549, 1252, 2476, 2612, 2613`; `cd web && npm run api:types` para regenerar `web/src/lib/api/schema.d.ts` (el diff solo debe tocar comentarios `/** … */`; si toca tipos, parar e informar).
  - Sensibilidad de la guarda comprobada a mano (introducir «clínica», ver rojo, revertir) y anotada abajo.
- **Archivos probables:** `backend/tests/test_texto_empresa.py` (nuevo), `backend/app/sembrar.py`, `backend/app/cli.py`, `backend/app/activos/exportar.py`, `backend/app/catalogo/__init__.py`, `backend/app/correo/plantillas.py`, `backend/openapi.yaml`, `web/src/lib/api/schema.d.ts`.
- **Verificación:** `PGHOSTADDR=127.0.0.1 uv run --env-file ../.env pytest -q tests/test_texto_empresa.py tests/test_cli_sembrar.py tests/test_correo.py` verde; suite backend completa sin regresiones frente a la referencia de `MEMORY.md`; `ruff check` y `ruff format --check` limpios; `cd web && npm run typecheck` limpio; `git diff --stat` sin archivos fuera de la lista.
- **Dependencia:** ninguna.
- **Agente y revisión:** implementer; reviewer (comprueba que en `exportar.py` y `plantillas.py` solo cambió el docstring; si cambió otra cosa, entran `domain-guardian` y `security-reviewer`). No se toca `auth/credentials.py`.

## T2 — Web admin, contar y piezas compartidas, con guarda web

- **Resultado:**
  - Pruebas primero (en rojo): aserciones del texto nuevo en las pruebas de cada pantalla cambiada (crear aserción si no existe): pie del menú «Empresa activa» (`AppShell.test.tsx`), `RequiereAdmin` (los dos textos), `FichaActivo` y `Historial` («…en esta empresa.»), `Verificar` (los dos avisos), `Escritorio` (`:313` pasa a «en la empresa · …» y el aviso de sticker), descripciones de `Categorias` y `Ubicaciones`, marcador de `Usuarios` y error de `RecuperarContrasena` (`nombre@empresa.com`), ayuda de categoría de `RegistrarActivo`, `DatosFicticios`. Guarda `web/src/test/textoEmpresa.test.ts` (plan §2) que en esta tarea excluye `src/routes/plataforma/**` y `src/lib/api/plataforma.ts`.
  - Cambios: los 16 textos visibles de `plan.md` §1.1 fuera de `plataforma/` (incluye `dev/Componentes.tsx:227`); comentarios `AppShell.tsx:154`, `FormularioAlta.tsx:194`, `lib/sesion.ts:18, 24, 38, 45, 99`, `router.tsx:49`, `Categorias.tsx:19`, `Sesiones.tsx:32`, `mocks/datos-ficticios.ts:1`; títulos y comentarios de pruebas `AppShell.test.tsx:308`, `lib/sesion.test.tsx:164, 192, 209, 217, 230, 266, 274`, `Escritorio.test.tsx:897`, `vite-config.node.test.ts:35`. La variable `clinica` de `AppShell.tsx` no se renombra.
  - Capturas en navegador real (skill `browser-qa`): pie del menú del admin a 1440 px y aviso «no está registrado en esta empresa» en `/contar` a 375 px. Notas de diseño para T4 si algo difiere de `docs/08`.
- **Archivos probables:** los de `plan.md` §1.1 fuera de `plataforma/`, sus pruebas y `web/src/test/textoEmpresa.test.ts` (nuevo).
- **Verificación:** `cd web && npm test -- textoEmpresa AppShell RequiereAdmin FichaActivo Historial Verificar Escritorio Categorias Ubicaciones Usuarios RecuperarContrasena RegistrarActivo DatosFicticios sesion vite-config` verde; `npm test` completo sin regresiones; `npm run lint` y `npm run typecheck` limpios; sensibilidad de la guarda anotada.
- **Dependencia:** T1 (la guarda debe ver `schema.d.ts` ya regenerado).
- **Agente y revisión:** designer; reviewer. `lib/sesion.ts` y `lib/api/plataforma.ts` solo cambian comentarios (si cambia código, entra `security-reviewer`).

## T3 — Consola `/plataforma`

- **Resultado:**
  - Pruebas primero (en rojo): aserciones en `empresas.test.tsx` (encabezado «Las empresas que usan AssetControl…», vacío «Cada empresa se crea con su primer admin.», descripción de Nueva empresa «La empresa, su logo…», nota de informes de Nueva/Editar empresa, error `nombre@empresa.com`) y en `usuarios.test.tsx` (descripción de la página y vacío «…aplicación de la empresa.»). La guarda de T2 deja de excluir `plataforma/` y `lib/api/plataforma.ts`.
  - Cambios: los 9 textos visibles de `plan.md` §1.1 bajo `routes/plataforma/`; comentarios `MarcaPlataforma.tsx:3`, `RaizPlataforma.tsx:7, 9`, `plataforma/sesion.ts:10, 11, 140`, `lib/api/plataforma.ts:6`; títulos `plataforma.test.tsx:435, 446`. Datos de prueba (`Clínica Nueva`, `@clinica.test`) no cambian.
  - Capturas en navegador real: Empresas (vacío o encabezado) a 1440 y 375 px.
- **Archivos probables:** `web/src/routes/plataforma/modulos/empresas/{Empresas,NuevaEmpresa,EditarEmpresa}.tsx`, `…/empresas/api.ts`, `…/usuarios/Usuarios.tsx`, `…/MarcaPlataforma.tsx`, `…/RaizPlataforma.tsx`, `…/plataforma/sesion.ts`, `web/src/lib/api/plataforma.ts`, `empresas.test.tsx`, `usuarios.test.tsx`, `plataforma.test.tsx`, `web/src/test/textoEmpresa.test.ts`.
- **Verificación:** `cd web && npm test -- textoEmpresa empresas usuarios plataforma` verde; `npm test` completo sin regresiones; lint y typecheck limpios; el grep manual `rg -n -i "cl[ií]nica" web/src -g "!**/*.test.*" -g "!src/test/**"` solo lista lo permitido (identificador `clinica` de `AppShell.tsx` y `mocks/datos-ficticios.ts:2, 7`).
- **Dependencia:** T2.
- **Agente y revisión:** designer; reviewer. `plataforma/sesion.ts` y `RaizPlataforma.tsx` solo comentarios (si cambia código, entra `security-reviewer`).

## T4 — Documentación: `docs/08` y `docs/07` (cierre)

- **Resultado:** `docs/08-diseno-visual.md` líneas 5, 205, 304, 306, 307, 310, 311, 314, 320, 322, 397, 528–529 (maqueta ASCII, sin desalinear el recuadro), 547 y 751 con «empresa» y los textos exactos de T2–T3 (incluida D1 y «Empresa activa»), más las notas de diseño que el designer haya dejado en T2–T3; `docs/07-casos-de-uso-y-modulos.md:11` («Responsable de la empresa») y `:79`. No se tocan `docs/07:231`, `docs/00`, `03`, `04`, `05`, `06`, `09`, `10` ni `docs/adr/`. Al cerrar, el `coordinator` actualiza `MEMORY.md` (quita de «Generales» la línea «Siguen con "tu clínica" Categorias.tsx:179, Ubicaciones.tsx:210 y DatosFicticios.tsx:14»).
- **Archivos probables:** `docs/08-diseno-visual.md`, `docs/07-casos-de-uso-y-modulos.md`, esta `tasks.md` (notas).
- **Verificación:** `rg -n -i "cl[ií]nica" docs/08-diseno-visual.md` sin resultados; `rg -n -i "cl[ií]nica" docs/07-casos-de-uso-y-modulos.md` solo la línea del piloto; el reviewer compara cada texto citado con el código de T2–T3.
- **Dependencia:** T1, T2, T3.
- **Agente y revisión:** implementer; reviewer.

## Notas de las tareas

(Cada tarea anota aquí la comprobación de sensibilidad de su guarda, las capturas y las notas de diseño para `docs/08`.)

### T1 — Resultado (implementer, 2026-12-07; sin commit, pendiente del reviewer)

- Pruebas primero: `backend/tests/test_texto_empresa.py` (6 pruebas) vista en rojo antes del cambio: 5 fallaron (guarda con 13 líneas sobrantes; `--help` de los dos comandos; `SembrarError` de los dos comandos), 1 pasó (lista permitida sin entradas obsoletas). La guarda compara `(archivo, línea)` exactos y además falla si una entrada permitida deja de existir. No recorre `backend/migrations/` (0005 queda fuera por alcance, no por lista).
- Cambios: `sembrar.py:39`, `cli.py:30, 34, 439, 458`, docstrings de `activos/exportar.py:67`, `catalogo/__init__.py:1`, `correo/plantillas.py:4`; `openapi.yaml:549, 1252, 2476, 2612, 2613`. En `exportar.py` y `plantillas.py` solo cambió el docstring.
- Decisión de redacción: `openapi.yaml:2476` decía «la pantalla Empresa de la clínica»; la sustitución literal daba «la pantalla Empresa de la empresa», así que quedó «la pantalla Empresa del admin».
- `npm run api:types`: el diff de `web/src/lib/api/schema.d.ts` toca solo 3 comentarios (`/** … */`, líneas de `Abrir una sesión…`, `Editar la ficha…` y `Lista cerrada…`); ningún tipo. La descripción del `securityScheme` (2612–2613) no se refleja en `schema.d.ts`.
- Sensibilidad: se puso «clínica» de nuevo en `catalogo/__init__.py:1`, la guarda falló (`1 failed`), se revirtió y volvió a pasar.
- Pruebas: `pytest -q tests/test_texto_empresa.py tests/test_openapi.py tests/test_cli_sembrar.py tests/test_correo.py tests/test_activos_exportar.py` → 282 passed, 1 skipped; `ruff check` limpio; `ruff format --check` (225 archivos) limpio; `npm run typecheck` limpio. Suite backend completa: 4006 passed, 9 skipped, 3 failed (los mismos 3 preexistentes y ajenos de la referencia de `MEMORY.md`: `test_revisar_conexiones` TLS y dos `test_xlsx_diseno_utilidad::test_huella_coincide_con_la_plantilla_local`).
