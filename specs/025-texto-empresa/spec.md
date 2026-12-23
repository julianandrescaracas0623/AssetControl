# Spec 025 — Texto «empresa» en lugar de «clínica»

**Origen:** pedido del humano (2026-12-07): «todo lo que diga clínica debe cambiarse a empresa». Alcance acotado por el `coordinator` el mismo día. `docs/01-alcance-mvp.md` ya define el producto como una aplicación «para empresas» de cualquier sector; la interfaz quedó con restos del primer cliente (Biotecnologia Dental). Ya se hizo en parte: `/login` e `/invitacion` dicen «administrador de tu empresa» (853850b, 08c89f8; `acceso.test.tsx:95`).

**Estado:** G1–G3 aprobadas por el `coordinator` (regla de autonomía, 2026-12-07; ver `tasks.md`). Spec cerrada el 2026-12-07: T1 dfb520d, T2 b10b3ad, T3 d51eb23 y T4 publicadas en develop; reviewer APROBADO en las cuatro. Sin preguntas abiertas de producto, dominio ni precios (ver «Preguntas abiertas»).

## Problema

AssetControl es para empresas de cualquier sector (`docs/01`), pero pantallas, la consola `/plataforma`, la ayuda de la CLI, un mensaje de la CLI y las descripciones del contrato `openapi.yaml` siguen diciendo «clínica». Un cliente que no es una clínica lee un producto ajeno a él, y el vocabulario del código y de `docs/08` queda mezclado.

## Usuarios

- `admin` y `contador` de cada empresa (app web `/admin/**`, `/contar/**`, acceso y recuperación de contraseña).
- `desarrollador` de la consola `/plataforma/**`.
- Quien opera la CLI local (`flask sembrar-demo`, `flask sembrar-contador`) y quien lee el contrato `backend/openapi.yaml`.

## Alcance

### Incluye

- Todo texto visible para una persona que diga «clínica»: pantallas web, consola `/plataforma`, ejemplos de correo en marcadores y mensajes de error (`nombre@clinica.com`), mensajes y ayuda (`--help`) de la CLI, descripciones de `backend/openapi.yaml` y su reflejo generado en `web/src/lib/api/schema.d.ts`.
- Comentarios y títulos de pruebas del código de `web/src` y `backend/app` que usan «clínica» como sinónimo de tenant/empresa.
- Las pruebas que fijan el texto viejo y una prueba de guarda (backend y web) que falla si vuelve a aparecer «clínica» fuera de la lista permitida.
- `docs/08-diseno-visual.md` y `docs/07-casos-de-uso-y-modulos.md` donde citan textos de interfaz o usan «clínica» como sinónimo de empresa.
- Concordancia: «tu clínica» → «tu empresa», «la clínica» → «la empresa», «esta clínica» → «esta empresa», «una clínica» → «una empresa», «clínicas» → «empresas», «Clínica activa» → «Empresa activa».

### No incluye

- Valores de datos ficticios o sintéticos («Clínica Demo», «Clínica sintética A8», «Clínica E2E S.A.S.», correos `@clinica.test`): son datos, no rótulos.
- Identificadores técnicos (variable `clinica` de `AppShell.tsx`, `CLINICA` de `mocks/datos-ficticios.ts`, clases `Clinica`/`ClinicaExp` de las pruebas, `entrarClinica` de e2e, ids de parámetros `usuario_de_clinica`), claves JSON, códigos de error, columnas, rutas, nombres de hojas o archivos. Ninguno de estos cambia (no hay ninguno que contenga la palabra en un contrato; ver plan §1).
- La lista de contraseñas débiles de `backend/app/auth/credentials.py` (`clinica123`, `clinica1234`): es un dato técnico de seguridad, no un texto.
- Migraciones (`backend/migrations/versions/*`): son históricas y no se editan.
- Menciones que se refieren al **primer cliente** o a **sus datos reales** («nunca datos de la clínica», «el Excel de la clínica», piloto, preguntas para la clínica): `sembrar.py:6`, `cli.py:31`, docstrings de pruebas backend, `docs/03`, `docs/05`, `docs/09`, `docs/10`, `docs/00`, `docs/04`, `docs/06`, `docs/07:231`, `docs/adr/`, `docs/constitution.md`, specs anteriores y `Orquestacion/`.
- Comentarios de las pruebas backend (no son visibles y no afirman texto de interfaz).
- Cambiar el contenido de los correos (no contienen «clínica»; `test_correo.py:361` sigue como está).

## Requisitos (EARS)

1. Cuando una persona vea cualquier pantalla de `/admin/**`, `/contar/**`, acceso, recuperación de contraseña o `/dev`, el sistema debe mostrar «empresa» (con su concordancia) donde hoy dice «clínica».
2. Cuando el `admin` abra la app en escritorio, la tarjeta del pie del menú lateral debe decir «Empresa activa» bajo el nombre del tenant.
3. Cuando un código o sticker no exista, los avisos de `FichaActivo`, `Historial`, `Verificar` y `Escritorio` deben decir «no existe/no está registrado en esta empresa».
4. Cuando la búsqueda del conteo de escritorio combine resultados, el pie de la lista debe decir «en la empresa · la búsqueda general distingue tildes».
5. Cuando un campo pida un correo de ejemplo (marcador de Usuarios, error de Recuperar contraseña, error del alta de empresa en la consola), el ejemplo debe ser `nombre@empresa.com`.
6. Cuando el `desarrollador` use la consola `/plataforma`, los textos de Empresas, Nueva empresa, Editar empresa y Usuarios deben decir «empresa»/«empresas»; el vacío de Empresas debe decir «Cada empresa se crea con su primer admin.» (reemplaza la tautología «Cada empresa es una empresa…»).
7. Cuando `flask sembrar-demo` o `flask sembrar-contador` no encuentren un admin válido, el mensaje debe ser «No hay un administrador activo con ese correo en una sola empresa.».
8. Cuando se pida `flask --help`, `flask sembrar-demo --help` o `flask sembrar-contador --help`, la ayuda debe decir «empresa».
9. Cuando se lea `backend/openapi.yaml` o `web/src/lib/api/schema.d.ts`, las descripciones deben decir «empresa»; ninguna clave, ruta, `operationId` ni código de error debe cambiar.
10. Mientras exista el código, una prueba de guarda del backend y otra de la web deben fallar si aparece «clínica»/«clinica» (sin distinguir mayúsculas ni tilde) fuera de la lista permitida de cada una.
11. Cuando se lea `docs/08` o `docs/07`, los textos de interfaz citados deben coincidir con los del código.

## Criterios de aceptación

- A1. Las pruebas existentes que fijaban el texto viejo (`Escritorio.test.tsx:313`) afirman el nuevo y pasan.
- A2. Cada texto visible cambiado tiene una prueba que lo afirma (nueva o existente), escrita antes del cambio y vista en rojo.
- A3. `backend/tests/test_texto_empresa.py` pasa y falla si se reintroduce «clínica» en `backend/app/**/*.py` o `backend/openapi.yaml` fuera de la lista permitida (comprobado a mano una vez y anotado en la tarea).
- A4. `web/src/test/textoEmpresa.node.test.ts` pasa y falla si se reintroduce «clínica» en `web/src/**/*.{ts,tsx}` (sin pruebas ni `test/`) fuera de la lista permitida (comprobado una vez y anotado).
- A5. `npm run api:types` regenera `schema.d.ts` y el diff solo toca líneas de comentario `/** … */`.
- A6. Capturas en navegador real: pie del menú del admin a 1440 px («Empresa activa»), aviso de sticker no registrado en `/contar` a 375 px y vacío o encabezado de Empresas de la consola a 1440 y 375 px.
- A7. Suites completas sin regresiones respecto de la referencia de `MEMORY.md` (backend y web); `ruff check`, `ruff format --check`, `npm run lint` y `npm run typecheck` limpios.
- A8. `docs/08` y `docs/07` actualizados; el `reviewer` comprueba que coinciden con el código.

## Reglas de dominio

- No cambia ninguna regla de dominio, esquema, rol, precio ni contrato. Es un cambio de texto.
- Los datos de las pruebas son sintéticos y siguen siéndolo; no se introducen datos reales.

## Riesgos

- R1. Cambiar por error un valor de dato o un identificador (rompe pruebas o, peor, un contrato). Mitigación: lista de lo que no cambia (plan §1) y guardas con lista permitida explícita.
- R2. Una prueba e2e o de huella que fije un texto: revisado, ninguna fija los textos cambiados; las de huella del Excel no contienen la palabra.
- R3. Plantillas binarias (xlsx) no se pueden buscar con grep: en `backend/app` no hay ninguna; la plantilla local de diseño (`utils_xlsx_diseno.py`) solo tiene marcadores.
- R4. Concordancia mal hecha («esta empresa» vs «este empresa»): el `reviewer` lee cada línea del diff.

## Preguntas abiertas

Ninguna de producto, dominio ni precios. Decisiones de redacción tomadas en esta spec (el humano puede cambiarlas sin bloquear):

- D1. Vacío de Empresas en la consola: «Cada empresa se crea con su primer admin.» (req. 6).
- D2. Correo de ejemplo: `nombre@empresa.com` (req. 5).
- D3. No se agregan `empresa123`/`empresa1234` a la lista de contraseñas débiles: sería una regla de seguridad nueva; si el humano la quiere, va por `/sdd-change` con `security-reviewer`.
- D4. `docs/10-entorno-local.md` (guía de desarrollo, 7 menciones) queda fuera; si el humano quiere unificarla, es un `/feature` de documentación aparte.
