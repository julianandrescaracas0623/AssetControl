# Plan 025 — Texto «empresa» en lugar de «clínica»

## 1. Inventario y clasificación (planner, 2026-12-07)

Búsqueda: `Grep "[Cc]l[ií]nica|CL[IÍ]NICA"` en `backend/` y `web/` (sin `node_modules`). Leyenda: **C** = se cambia; **N** = no se cambia.

### 1.1 `web/src` — 128 menciones en 46 archivos: 59 C, 69 N

**C — texto visible (25):**

| Archivo:línea | Hoy | Queda |
|---|---|---|
| `components/app/AppShell.tsx:173` | «Clínica activa» | «Empresa activa» |
| `components/app/DatosFicticios.tsx:14` | «…no son de tu clínica» | «…no son de tu empresa» |
| `routes/RecuperarContrasena.tsx:20` | `nombre@clinica.com` | `nombre@empresa.com` |
| `routes/admin/Categorias.tsx:179` | «Lista cerrada de tu clínica…» | «…de tu empresa…» |
| `routes/admin/FichaActivo.tsx:287` | «…no existe en esta clínica.» | «…en esta empresa.» |
| `routes/admin/RegistrarActivo.tsx:259` | «Lista cerrada de la clínica.» | «…de la empresa.» |
| `routes/admin/RequiereAdmin.tsx:17` | «…administradores de la clínica.» | «…de la empresa.» |
| `routes/admin/RequiereAdmin.tsx:21` | «…al administrador de la clínica.» | «…de la empresa.» |
| `routes/admin/Ubicaciones.tsx:210` | «…boxes de tu clínica…» | «…de tu empresa…» |
| `routes/admin/Usuarios.tsx:386` | marcador `nombre@clinica.com` | `nombre@empresa.com` |
| `routes/contar/Escritorio.tsx:466` | «en la clínica · la búsqueda…» | «en la empresa · …» |
| `routes/contar/Escritorio.tsx:859` | «…no está registrado en esta clínica…» | «…en esta empresa…» |
| `routes/contar/Historial.tsx:51` | ídem | ídem |
| `routes/contar/Verificar.tsx:584` | ídem | ídem |
| `routes/contar/Verificar.tsx:606` | ídem | ídem |
| `routes/dev/Componentes.tsx:227` | «Lista cerrada de la clínica.» | «…de la empresa.» |
| `routes/plataforma/modulos/empresas/EditarEmpresa.tsx:226` | «…informes de la clínica…» | «…de la empresa…» |
| `…/empresas/EditarEmpresa.tsx:308` | «…informes de la clínica.» | «…de la empresa.» |
| `…/empresas/Empresas.tsx:103` | «Cada empresa es una clínica con su primer admin.» | «Cada empresa se crea con su primer admin.» (D1) |
| `…/empresas/Empresas.tsx:158` | «Las clínicas que usan AssetControl…» | «Las empresas que usan…» |
| `…/empresas/NuevaEmpresa.tsx:235` | «…informes de la clínica…» | «…de la empresa…» |
| `…/empresas/NuevaEmpresa.tsx:459` | «La clínica, su logo…» | «La empresa, su logo…» |
| `…/empresas/api.ts:107` | `nombre@clinica.com` | `nombre@empresa.com` |
| `…/usuarios/Usuarios.tsx:292` | «…aplicación de la clínica.» | «…de la empresa.» |
| `…/usuarios/Usuarios.tsx:308` | «…el admin de la clínica.» | «…de la empresa.» |

**C — comentarios del código (18):** `AppShell.tsx:154`, `FormularioAlta.tsx:194`, `lib/api/plataforma.ts:6`, `lib/sesion.ts:18, 24, 38, 45, 99`, `router.tsx:49`, `admin/Categorias.tsx:19`, `admin/Sesiones.tsx:32`, `mocks/datos-ficticios.ts:1` («ninguna empresa real»), `plataforma/MarcaPlataforma.tsx:3`, `plataforma/RaizPlataforma.tsx:7, 9`, `plataforma/sesion.ts:10, 11, 140`.

**C — descripciones generadas (3):** `lib/api/schema.d.ts:593, 1173, 2989` (salen de `openapi.yaml`; se regeneran con `npm run api:types`, no a mano).

**C — pruebas (13):** aserción `contar/Escritorio.test.tsx:313`; comentario `Escritorio.test.tsx:897`; títulos `AppShell.test.tsx:308`, `lib/sesion.test.tsx:164 (comentario), 192, 209, 217, 230, 266, 274`, `plataforma/plataforma.test.tsx:435, 446`, `vite-config.node.test.ts:35`.

**N — identificadores (3):** variable `clinica` en `AppShell.tsx:99, 169, 172`.

**N — datos ficticios o sintéticos (65):** `mocks/datos-ficticios.ts:2, 7` («Clínica Demo»; `CLINICA` además es un export sin uso), `lib/api/cliente.test.ts:31`, `lib/empresa.test.ts:7, 35, 52, 54`, `lib/sesion.test.tsx:166, 231` («Otra Clínica»), `kit/MarcoImagen.test.tsx:29, 32` (alt que pasa la propia prueba), `admin/Empresa.test.tsx` (8), `admin/Informe.test.tsx` (2), `admin/gestionKit.test.tsx` (2), `plataforma/…/empresas.test.tsx` (25), `…/editarUsuario.test.tsx` (6), `…/restablecerContrasena.test.tsx` (3), `…/usuarios.test.tsx` (6), `test/catalogo.ts:112`, `test/sesion.ts:19`.

**N — explicación intencional (1):** `routes/acceso.test.tsx:95` («…no solo para clínicas»): explica justamente este cambio.

### 1.2 `backend/app` — 12 menciones en 6 archivos: 8 C, 4 N

| Archivo:línea | Clase | Motivo |
|---|---|---|
| `sembrar.py:39` `_ADMIN_GENERICO` | C | Mensaje de la CLI (salida visible) → «…en una sola empresa.» |
| `cli.py:439`, `cli.py:458` (docstrings de comandos) | C | Salen en `flask --help` |
| `cli.py:30`, `cli.py:34` (docstring del módulo) | C | Describen el comando («en la empresa del admin», «en esa empresa») |
| `activos/exportar.py:67` (docstring) | C | «sin datos de la empresa»; solo comentario, no toca el informe |
| `catalogo/__init__.py:1` (docstring) | C | «Catálogo de la empresa» |
| `correo/plantillas.py:4` (docstring) | C | «sin datos de la empresa ni de la persona»; el texto de los correos no cambia |
| `cli.py:31` («ni usa datos de la clínica») | N | Datos reales del primer cliente |
| `sembrar.py:6` («Nunca el Excel de la clínica») | N | Excel real del primer cliente |
| `auth/credentials.py:114, 115` (`clinica123`, `clinica1234`) | N | Lista de contraseñas débiles; dato técnico (D3) |

### 1.3 `backend/openapi.yaml` — 5 menciones: 5 C

Líneas 549, 1252, 2476, 2612, 2613: solo en `description`/`summary`. Ninguna clave, ruta, `operationId`, `enum` ni código de error contiene la palabra.

### 1.4 Resto del backend — N

- `backend/migrations/versions/0005_limite_tasa.py:7`: migración histórica, no se edita.
- `backend/tests/**` (~150 menciones): valores sintéticos («Clínica sintética A8», «Clínica Ficticia de Prueba S.A.S.»), identificadores (`Clinica`, `ClinicaExp`, `ClinicaOtra`, `usuario_de_clinica`), docstrings sobre datos reales del primer cliente y la guarda `test_correo.py:361` (`"clínica" not in cuerpo`), que se queda.

### 1.5 `web/e2e` — 17 menciones: N

Datos (`Clínica E2E`, `Clínica Plataforma E2E`), identificador `entrarClinica` y comentarios sobre datos reales. Ninguna prueba e2e afirma un texto que esta spec cambie.

### 1.6 `docs/` — 52 menciones en 12 archivos

- C: `docs/08-diseno-visual.md` (15: líneas 5, 205, 304, 306, 307, 310, 311, 314, 320, 322, 397, 528, 529, 547, 751), `docs/07-casos-de-uso-y-modulos.md:11` («Responsable de la empresa») y `:79` («códigos parecidos de la empresa»).
- N: `docs/07:231` (piloto del primer cliente), `docs/00`, `docs/03` (vigente; habla de datos de un tenant y de la lista pendiente con el primer cliente), `docs/04`, `docs/05` (preguntas para el primer cliente), `docs/06`, `docs/09`, `docs/10` (D4), `docs/constitution.md`, `docs/adr/` (sin decisión humana).

### 1.7 Contratos

Ningún cambio toca un contrato: no hay códigos de error, claves JSON, nombres de hoja del Excel, nombres de archivo ni plantillas con huella que contengan «clínica». Si al implementar aparece uno, la tarea se detiene y se informa al `coordinator`.

## 2. Arquitectura

Sin cambios. Sustitución de literales en el sitio donde viven (no hay i18n en el MVP). Las guardas son pruebas que leen archivos fuente:

- **Backend** `backend/tests/test_texto_empresa.py`: recorre `backend/app/**/*.py` y `backend/openapi.yaml`, busca `cl[ií]nica` sin distinguir mayúsculas, y compara contra una lista permitida explícita de `(archivo, texto de la línea)`: `auth/credentials.py` (2), `cli.py:31`, `sembrar.py:6`. Además: `CliRunner` con `--help` de `sembrar-demo` y `sembrar-contador` sin «clínica» y con «empresa»; y el mensaje de `SembrarError` con admin inexistente («una sola empresa»), por el camino que ya usa `test_cli_sembrar.py`.
- **Web** `web/src/test/textoEmpresa.node.test.ts`: lee con `node:fs` (como `vite-config.node.test.ts`) todos los `web/src/**/*.{ts,tsx}` que no sean `*.test.*` ni estén en `src/test/`, y exige cero coincidencias de `/cl[ií]nica/i` salvo la lista permitida: `components/app/AppShell.tsx` solo como identificador `\bclinica\b` y `mocks/datos-ficticios.ts` líneas con `Clínica Demo`/`CLINICA`. En T2 excluye `src/routes/plataforma/**` y `src/lib/api/plataforma.ts`; T3 quita esa exclusión.

## 3. Tablas, endpoints, permisos, migraciones

Ninguno. No hay migración, cambio de esquema, de rol ni de endpoint. `openapi.yaml` cambia solo descripciones.

## 4. Revisiones

| Tarea | reviewer | security-reviewer | domain-guardian |
|---|---|---|---|
| T1 backend | Sí | No, si el diff de `correo/plantillas.py` es solo el docstring y no se toca `auth/credentials.py` | No, si el diff de `activos/exportar.py` es solo el docstring (el reviewer lo comprueba; si cambia otra cosa, entra) |
| T2 web admin/contar | Sí | No (`lib/sesion.ts` y `lib/api/plataforma.ts`: solo comentarios) | No |
| T3 consola | Sí | No (`plataforma/sesion.ts`, `RaizPlataforma.tsx`: solo comentarios) | No |
| T4 docs | Sí (coincidencia docs ↔ código) | No | No |

## 5. Estrategia de pruebas

- Pruebas primero en cada tarea: aserciones del texto nuevo (en rojo) y guarda (en rojo), luego el cambio.
- Pruebas por texto visible: se agregan donde falte (la mayoría de los textos cambiados no tiene aserción hoy; solo `Escritorio.test.tsx:313`). Mínimo una aserción por archivo de pantalla cambiado.
- Prueba de sensibilidad de la guarda: introducir a mano «clínica» en un archivo, ver la guarda en rojo, revertir; anotarlo en las notas de la tarea.
- Navegador real (skill `browser-qa`) para A6.
- Suites completas al final de T1 (backend) y T3 (web).

## 6. Riesgos

Ver `spec.md` (R1–R4). Adicional: `schema.d.ts` regenerado podría cambiar más que comentarios si `openapi.yaml` y el generador estaban desalineados; si el diff toca tipos, T1 se detiene e informa.

## 7. Alternativa descartada

- **Diccionario central de textos / i18n** (p. ej. un módulo `textos.ts` o una librería de traducción): resolvería futuras renombraciones de golpe, pero es una pieza nueva sin necesidad concreta en el MVP (constitución §1) y obligaría a tocar cientos de líneas que no dicen «clínica». Descartada.
- **Renombrar también identificadores** (`clinica`, `Clinica`, `ClinicaExp`, `entrarClinica`): ruido en el diff de decenas de pruebas sin efecto para ninguna persona. Descartada.
