# Tasks 018 — Despliegue en VPS con Coolify

Diez tareas, cada una ≤ 1 día. «Humano» = cuentas, DNS, secretos, SSH o panel de Coolify (el implementer no accede). «Implementer» = código y docs con tests primero. Revisiones: `reviewer` y `security-reviewer` en T1 y T2 (cabeceras, apagado); `reviewer` en T9. Las tareas del humano se cierran con evidencia pegada (sin secretos).

## T1 — Cabeceras `no-referrer` y `no-store` en páginas sensibles (implementer, ejecutable)

- **Resultado:** `/restablecer`, `/invitacion`, `/cambiar-contrasena`, `/plataforma/**` y el *fallback* de `index.html` responden `Referrer-Policy: no-referrer` y `Cache-Control: no-store`; `/assets/*` y `/api/**` sin cambios. Pruebas escritas primero.
- **Archivos probables:** `backend/app/wsgi.py`, `backend/tests/test_wsgi_cabeceras.py` (o el archivo de pruebas de `wsgi` existente).
- **Verificación:** `cd backend && uv run pytest tests/test_wsgi_cabeceras.py -q && uv run pytest -q && uv run ruff check .`
- **Dependencia:** ninguna.
- **Cubre:** R1–R3, A1.
- **Estado:** HECHA (2026-11-27), con revisión del reviewer y del security-reviewer; falta repetir A3 en los entornos reales (humano). Riesgo conocido: riesgo R12 de la spec (`Origin: null`), seguimiento en T10 (hecho en T10, 2026-11-27).

## T2 — `worker_exit` con `Correo.esperar` (implementer)

- **Resultado:** `backend/gunicorn.conf.py` define `worker_exit` que espera los envíos de correo con un plazo menor que `graceful_timeout`; no falla sin correo configurado. Prueba con doble de `Correo`.
- **Archivos probables:** `backend/gunicorn.conf.py`, `backend/tests/test_gunicorn_conf.py`.
- **Verificación:** `cd backend && uv run pytest tests/test_gunicorn_conf.py -q && uv run ruff check .`
- **Dependencia:** ninguna (en paralelo con T1 solo si el implementer lo decide; una tarea a la vez).
- **Cubre:** R4, A2.
- **Estado:** HECHA (2026-11-27), con revisión del reviewer y del security-reviewer; falta (humano) el plazo de parada ≥ 25 s en Coolify en los dos entornos y una prueba de apagado real con un correo en curso contra un SMTP de pruebas.

## T3 — Cuentas y proyectos Supabase, y DNS (humano)

- **Resultado:** dos proyectos Supabase Free en São Paulo (`pruebas`, `produccion`), cada uno con API de datos apagada, bucket privado `fotos`, conexión S3 y llaves S3, y contraseña de `postgres` en el gestor; `SECRET_KEY` y `APP_DB_PASSWORD` distintos por entorno (docs/09 §2–§3). Registros DNS `A` de `pruebas.<dominio>`, `app.<dominio>` y del subdominio del panel de Coolify hacia <IP-del-VPS>.
- **Archivos probables:** ninguno (cuentas y paneles).
- **Verificación:** `nslookup pruebas.<dominio>` devuelve <IP-del-VPS> (ídem `app` y panel); en cada proyecto, *Data API* apagada y bucket `fotos` privado; evidencia anotada.
- **Dependencia:** P1 (nombre del dominio) respondida.
- **Cubre:** R5 (parte), A9 (parte).
- **Estado:** HECHA por el humano (confirmado el 2026-11-27).

## T4 — Endurecer el VPS (humano)

- **Resultado:** SSH solo con llaves y sin login de `root`, `fail2ban`, NTP sincronizado, reinicio hecho; dominio HTTPS para el panel de Coolify y `:8000` y `:8080` cerrados desde fuera; `renombrador-eps` sigue respondiendo. Pasos del plan, sección «Plan del VPS».
- **Archivos probables:** ninguno (servidor y panel de Coolify).
- **Verificación:** desde otra red: `curl -m 5 http://<IP-del-VPS>:8000` y `:8080` fallan; `ssh -o PubkeyAuthentication=no <usuario>@<IP-del-VPS>` rechazado; `ssh root@<IP-del-VPS>` rechazado; en el VPS `timedatectl` y `systemctl status fail2ban`; el panel abre por `https://<panel>.<dominio>`; `renombrador-eps` responde (A5, A6).
- **Dependencia:** T3 (DNS del panel); P9 respondida.
- **Cubre:** R8, R15, A5, A6.
- **Estado:** HECHA por el humano (confirmado el 2026-11-27).

## T5 — Preparar y migrar «pruebas» (humano)

- **Resultado:** el proyecto Supabase de pruebas tiene roles, migraciones hasta `head` y una empresa ficticia con su enlace de invitación (docs/09 §4). `MIGRATION_DATABASE_URL` solo en la ventana de PowerShell, cerrada al terminar.
- **Archivos probables:** ninguno.
- **Verificación:** `uv run alembic current` muestra `0032_plataforma_password_usuario (head)`; `preparar-roles` sin errores; verificación de que el servidor y Coolify no contienen `MIGRATION_DATABASE_URL`.
- **Dependencia:** T3; T1 y T2 ya en `develop` (la 0026 va antes del código nuevo).
- **Cubre:** R12, R13, R14.
- **Estado:** HECHA por el humano (confirmado el 2026-11-27).

## T6 — Aplicación «pruebas» en Coolify (humano)

- **Resultado:** aplicación `Dockerfile.prod` desde `develop`, dominio `pruebas.<dominio>`, puerto 8000, healthcheck `/api/ready`, variables y secretos del plan; `PLATAFORMA_HABILITADA` según P2 (con restricción por red si se activa); `CORREO_MODO` sin definir mientras P3 esté abierta.
- **Archivos probables:** ninguno (panel de Coolify).
- **Verificación:** `curl -s https://pruebas.<dominio>/api/ready` devuelve `{"status":"ok"}`; `http://` redirige a `https://`; `curl -sI https://pruebas.<dominio>/restablecer` (e `/invitacion`, `/cambiar-contrasena`, `/plataforma/entrar`, `/login`, una ruta con mayúsculas como `/RESTABLECER` y una ruta inexistente) muestra las cabeceras de T1; el registro de arranque no avisa `TRUSTED_PROXY_HOPS=0`.
- **Dependencia:** T1, T2, T4, T5.
- **Cubre:** R5, R6, R7, A3, A4.
- **Estado:** HECHA por el humano (confirmado el 2026-11-27); la comprobación de las cabeceras de T1 (A3) se repite al cerrar T1.

## T7 — Comprobaciones reales en «pruebas» (humano)

- **Resultado:** cookie de plataforma, tope del logo, IP de cliente en el límite de tasa y aislamiento de tokens comprobados y anotados; medición de memoria con ambos entornos y `renombrador-eps`. Si falla algo, se documenta y se convierte en cambio (`/sdd-change`), no se parchea a mano.
- **Archivos probables:** notas en este `tasks.md` (sin secretos).
- **Verificación:** flujo de `docs/09` §5.2 completo con datos ficticios (necesita P2 = sí en pruebas); en las herramientas del navegador la cookie de refresh sale con `Path=/api/plataforma/auth` y recargar conserva la sesión; subir un logo de 2 MB funciona y uno mayor de 2 MB + 64 KB responde `413`; tres logins fallidos desde dos redes se cuentan por IP distinta; `docker stats` o el panel de Coolify con memoria libre razonable (R4).
- **Dependencia:** T6.
- **Cubre:** R9, R10, R11, A7, A9, R4 (medida).
- **Estado:** HECHA por el humano (confirmado el 2026-11-27).

## T8 — Producción (humano)

- **Resultado:** proyecto Supabase de producción preparado y migrado (con respaldo previo), aplicación de Coolify en `main` con despliegue **manual** en `app.<dominio>`, variables y secretos propios; `/plataforma` apagada; primer `create-tenant` real solo cuando el humano decida el piloto.
- **Archivos probables:** ninguno.
- **Verificación:** `https://app.<dominio>/api/ready` 200; cabeceras de T1 en `https://app.<dominio>/restablecer`; `https://app.<dominio>/plataforma` y `/api/plataforma/auth/login` responden `404`; un token de «pruebas» no abre sesión en producción (A8, A9); el servidor y Coolify no tienen `MIGRATION_DATABASE_URL` (solo existe como secreto del entorno `production` de GitHub, para `migrar.yml`).
- **Dependencia:** T7 sin hallazgos abiertos; `main` con la CI en verde (la integración a `main` la hace el humano).
- **Cubre:** R5, R6, R7, R9, R12, R13, A4, A8, A9.
- **Estado:** HECHA por el humano (confirmado el 2026-11-27); la comprobación de las cabeceras de T1 (A3) se repite al cerrar T1.

## T9 — Respaldo, documentación y cierre (implementer + humano)

- **Resultado:** (humano) un `pg_dump` de cada proyecto guardado fuera del repo (docs/09 §8) y, según P7, ensayo de restauración en pruebas con datos ficticios; (implementer) `docs/09-despliegue.md` actualizado: sección 6 con los pasos de Coolify y el VPS, secciones 3 y 5 con región São Paulo y los dos entornos, 5.1 y 5.2 sin los pendientes ya resueltos (cabeceras, `worker_exit`, cookie, tope), sección 7 con «migrar desde la PC antes del despliegue manual», sección 11 con lo que no se hace en el VPS; si P6 resulta afirmativa por parte del humano, se anota la opción sin costos. `MEMORY.md` actualizado.
- **Archivos probables:** `docs/09-despliegue.md`, `MEMORY.md`, `specs/018-despliegue-vps/tasks.md`.
- **Verificación:** `git diff --stat docs/09-despliegue.md` solo toca ese archivo en `docs/`; búsqueda `Grep "Pendiente de la spec de despliegue" docs/` sin resultados; `pg_dump` genera archivos con tamaño > 0 (humano); revisión del `reviewer`.
- **Dependencia:** T8 (y T7 para las comprobaciones reales).
- **Cubre:** A10, A11, P7.
- **Estado:** documentación hecha (2026-11-27); falta del humano: pg_dump de cada proyecto y ensayo de restauración. Ensayo local hecho el 2026-11-30 (ver docs/09 §8); falta repetirlo en Supabase (humano).

## T10 — `referrerPolicy: 'strict-origin'` en el cliente de la API web (implementer)

> No confundir con la pregunta T10 de `docs/05` (elección de plataforma, P8).

- **Resultado:** los `fetch` de `web/src/lib/api/cliente.ts` envían `referrerPolicy: 'strict-origin'`, de modo que los POST del mismo origen llevan un `Origin` real aunque el documento tenga `Referrer-Policy: no-referrer`; refresh, logout, recuperar y restablecer (y los de la consola) dejan de responder 403 en navegadores sin `Sec-Fetch-Site` (riesgo R12). El servidor no cambia ni acepta `Origin: null`. Pruebas escritas primero.
- **Archivos probables:** `web/src/lib/api/cliente.ts` y su prueba.
- **Verificación:** `cd web && npm test && npm run lint && npm run typecheck`
- **Revisiones:** `reviewer` y `security-reviewer`.
- **Dependencia:** T1.
- **Cubre:** riesgo R12 de la sección «Riesgos» de la spec (no el requisito R12).
- **Estado:** HECHA (2026-11-27), con revisión del reviewer y del security-reviewer; falta (humano) comprobar en un navegador real, en pruebas, con DevTools, que el POST a `/api/auth/refresh` desde `/restablecer#…` y desde `/app/…` lleva `Origin` real y `Referer` solo con el origen, y que el logout devuelve 204.

## Pendiente del humano (fuera de las tareas)

- Registrar la decisión de T10 en `docs/05` y, si quiere, un ADR de plataforma (P8).
- TOTP para `/plataforma` antes de habilitarla en producción (P4) y proveedor SMTP con dominio verificado (P3): specs aparte.
- Contraseñas largas y únicas para el panel de Coolify y las cuentas de desarrollador.
- Plazo de parada del contenedor ≥ 25 s en Coolify (pruebas y producción); comprobar con `docker inspect` (StopTimeout).

## Estado y pendientes (traído de MEMORY.md, 2026-11-30)

- **Commits en `develop`:** T1 e5b63a6, T2 1e022d7, T10 127fb06 (la prueba de guarda también cuenta `window.`/`globalThis.`/`self.fetch(` fuera de `cliente.ts`/`health.ts`), docs de T9 3e57b16. T3–T8 hechas por el humano (2026-11-27; cookie y tope del logo comprobados). P10 = despliegue automático de pruebas desde `develop`; producción ← `main` a mano.
- **Producción ya tiene datos reales de la clínica** (confirmado por el humano el 2026-11-29; docs/04 y docs/07 en 859dbef). No ir al piloto sin cerrar la 018.
- **PR #35 (develop → main, head 041cc74, 2026-11-28):** CI 12/12 en verde, sin migraciones nuevas. Humano: fusionarlo sin borrar `develop`, desplegar producción a mano en Coolify (no hace falta migrar) y luego A3 (`curl -sI`) y R12 (DevTools) en producción.
- **PR #22 (chore/despliegue-coolify):** no fusionar; trae dominios reales; rescatado en ef88936 (compose + `FORWARDED_ALLOW_IPS` sin definir, decisión del humano). Humano: quitar los dominios de su descripción y cerrarlo; añadir a `.env.example` las cinco variables `RATE_LIMIT_RECOVER_IP`, `RATE_LIMIT_RECOVER_ACCOUNT`, `RATE_LIMIT_RESET_IP`, `CORREO_CARPETA` y `FORWARDED_ALLOW_IPS`.
- **Prueba de apagado real (T2, R13):** con un plazo de 10 s el SIGKILL corta la espera de 15 s de `Correo.esperar`; por eso el StopTimeout ≥ 25 s.
- Límites de Supabase Free documentados en docs/09 (2026-11-30); decisiones del humano: plan, pausa por inactividad, dónde ensayar la restauración.

## Cierre de la spec 018 (2026-12-06)

> Lista de comprobación para el humano, escrita por el planner. Sin secretos: `<URL-de-producción>` = `https://app.<dominio>`, `<URL-de-pruebas>` = `https://pruebas.<dominio>`, `<IP-del-VPS>`, `<ref>` y `<pooler>` son marcadores. Nada de esto se ejecutó contra producción. Cada «si falla» termina en: anota el síntoma sin secretos aquí y no sigas al paso siguiente; si hay que cambiar código o spec, es `/sdd-change`, no un parche a mano.

### 0. Aviso: el estado de los PR no se pudo comprobar

El planner no tenía shell: no se ejecutó `gh pr list`, `gh pr view` ni `git log`. Lo único verificado, leyendo `.git/` (solo lectura): `origin/main` = `d2da0e7`, `develop` = `origin/develop` = `2524ec4`; el registro de `origin/main` muestra que se actualizó por un `fetch: fast-forward` el 2026-11-30 (después de abrirse el PR #35, 2026-11-28), así que **puede que el PR #35 ya esté fusionado y que MEMORY.md/esta spec estén desactualizados**. Primera acción del humano, antes de seguir:

```powershell
cd C:\Users\VICTUS16\Proyectos\AssetControl
git fetch origin
gh pr list --state all --limit 15
gh pr view 35 --json state,mergedAt,mergeCommit,headRefOid,statusCheckRollup
gh pr view 36 --json state,title,headRefName,baseRefName
gh pr view 22 --json state,headRefName
git log --oneline origin/main..origin/develop | Measure-Object -Line   # commits de develop aún no en main
git log --oneline origin/develop..origin/main                          # commits de main que develop no tiene
```

- Si el #35 figura `MERGED`: salta el paso 2.2 y empieza en 2.3 con el commit de `origin/main`.
- Si sigue `OPEN`: sigue desde 2.1. Ojo, el head del #35 era `041cc74` y `develop` ya lleva más commits (spec 022, 023); decide en 2.1 si se despliega ese head o uno nuevo.

### 1. Ya hecho (con evidencia)

- T1 cabeceras (e5b63a6), T2 `worker_exit` (1e022d7), T10 `referrerPolicy` (127fb06), docs/09 de T9 (3e57b16): en `develop` con reviewer y security-reviewer.
- T3–T8 hechas por el humano, confirmadas el 2026-11-27: DNS, VPS endurecido (A5, A6), «pruebas» migrada y desplegada (A3 en pruebas, A4, A7, A9) y producción en `main` con `/plataforma` en 404 (A8). Evidencia en las tareas T3–T8 de arriba y en docs/09 §5.2 y §6.
- A1 y A2: pruebas automáticas de T1 y T2 en verde.
- A10: docs/09 actualizado (T9, 2026-11-27).
- Ensayo de respaldo y restauración **en local** (PostgreSQL 17.11 preparado como Supabase): 8ff829e y 9397f1b, documentado en docs/09 §8 (tres restauraciones encadenadas, 24 tablas idénticas).
- Prueba de apagado real: con 10 s el SIGKILL corta la espera de 15 s (justifica StopTimeout ≥ 25 s).
- Límites de Supabase Free documentados en docs/09 §3.1 (2026-11-30).
- Producción tiene datos reales desde 2026-11-29 (docs/04, docs/07).

### 2. Pasos del humano, en orden

**2.1 Antes de fusionar el PR #35: qué verificar**

1. CI de la rama en verde (`gh pr view 35 --json statusCheckRollup`): `backend`, `c8`, `imagen` y los trabajos web. Esperado: todos `SUCCESS`. Si falla: no fusionar; la corrección es una tarea nueva en `develop`.
2. **Migraciones: compara la base de producción con el repositorio.** El código tiene migraciones hasta `0034_membresia_auditoria` (`backend/migrations/versions/`); lo anotado en docs/09 §4 y MEMORY.md dice `0032`, y T9/PR #35 decían «sin migraciones nuevas». Esa afirmación se escribió antes de 0033 y 0034: **no la des por buena**.
   ```powershell
   # ventana nueva de PowerShell; MIGRATION_DATABASE_URL de PRODUCCIÓN solo en esta ventana
   cd C:\Users\VICTUS16\Proyectos\AssetControl\backend
   $env:MIGRATION_DATABASE_URL = "postgresql+psycopg://postgres.<ref>:<contraseña>@<pooler>:5432/postgres?sslmode=require"
   uv run alembic current
   git diff --stat <commit-de-main-actual> origin/develop -- backend/migrations/versions
   ```
   Esperado: `alembic current` = la última migración que ya trae `main`; si `develop` añade migraciones (0033, 0034 u otra), hay que aplicarlas **antes** del despliegue (docs/09 §7.2). Si no sabes cuál es el `<commit-de-main-actual>`, usa el que desplegó Coolify (panel → aplicación de producción → último despliegue).
3. **Respaldo previo de producción (obligatorio si hay migración; recomendado siempre por los datos reales):** docs/09 §8.1 tal cual (bloque PowerShell con `comprobar-respaldo.psql`, `pg_dump --format=custom --data-only --schema=public`). Esperado: `<nombre>.dump` con tamaño > 0, `-antes.txt` y `-despues.txt` sin diferencias (o repetir), `activo_invalido = 0`. Añade el respaldo de fotos y logos (§8.5: descarga del bucket `fotos` y comprobación `sin archivo: 0`). Guarda todo **fuera del repo** y cifrado si sale del equipo (§8.1, «Cifrado»). Si falla: no migres ni despliegues; revisa §8.1 (rol sin `BYPASSRLS`, pooler en modo sesión).
4. Que nadie esté contando: avisa a la clínica (ventana sin uso).

**2.2 Fusionar el PR #35 sin borrar `develop`**

1. En GitHub: botón de fusión del PR #35; **no marcar** «Delete branch» (y si GitHub ofrece borrarla tras fusionar, no aceptar). Comprobar: `git ls-remote --heads origin develop` devuelve una línea. Si `develop` desapareció: no la recrees a ciegas; detente y avisa (`git push origin <sha-de-develop>:refs/heads/develop` solo con el SHA anotado antes de fusionar, `2524ec4` o el vigente).
2. Esperar la CI de `main` (`gh run list --branch main --limit 3`). Esperado: verde. Si falla: no desplegar; una tarea nueva.
3. **Si había migraciones pendientes (2.1.2): migrar producción ahora**, con la ventana de PowerShell de 2.1: `uv run alembic upgrade head`, `uv run alembic current` (esperado: `0034_membresia_auditoria (head)` o la última del repositorio). Cierra la ventana al terminar. Si falla: no desplegar; restaurar solo según docs/09 §8.2–§8.3 y §10 (corregir hacia adelante primero).
4. Pendiente de la integración: el PR #36 (main→develop) se decide en la sección 3; no es requisito del despliegue.

**2.3 Despliegue manual de producción**

1. Coolify → aplicación de producción (`app.<dominio>`, rama `main`) → *Deploy*. Esperado: despliegue «Running», el contenedor viejo se detiene sin errores.
2. `curl -s <URL-de-producción>/api/ready` → `{"status":"ok"}`. Si falla: ver los registros del contenedor en Coolify (sin pegar secretos); si el error es de esquema, se migró mal (2.2.3); para volver atrás, docs/09 §10 (desplegar el commit anterior).
3. Entra como admin de la clínica, abre una sala y comprueba que la lista carga; en un teléfono, *Escanear* abre la cámara (docs/09 §7.2, punto 6). No crees datos reales de prueba.
4. `renombrador-eps` responde igual (A6): `curl -sI <URL-de-renombrador-eps>` → 200/302 como antes.

**2.4 StopTimeout ≥ 25 s en pruebas y en producción (R13)**

1. Coolify → cada aplicación (pruebas y producción) → ajuste del plazo de parada del contenedor (*stop grace period* / equivalente en *Advanced* o *Custom Docker Options*; el nombre exacto depende de Coolify 4.7.6: anota cuál usaste). Valor: 30 s sugerido (≥ 25). Redespliega para que aplique.
2. En el VPS (SSH): 
   ```bash
   docker ps --format '{{.Names}}' | grep -i <fragmento-del-nombre-de-la-app>
   docker inspect <nombre-del-contenedor> --format '{{.Config.StopTimeout}}'
   ```
   Esperado: un número ≥ 25 (repetir para pruebas y producción). Si sale `<no value>` o 10: el ajuste no se aplicó (falta redesplegar o Coolify no lo admite); si no lo admite, **la spec exige volver a decidir (R13)**: anótalo y avisa; no cierres la 018.
3. Opcional (recomendado una vez, solo en **pruebas** y con SMTP de pruebas, nunca en producción): `docker stop <contenedor>` con un correo en curso y comprobar en el registro que no aparece `Apagado: venció el plazo`.

**2.5 A3: cabeceras en producción (y repetir en pruebas)**

```bash
for ruta in /restablecer /invitacion /cambiar-contrasena /plataforma/entrar /login /RESTABLECER /ruta-que-no-existe; do
  echo "== $ruta"; curl -sI "<URL-de-producción>$ruta" | grep -iE '^(HTTP|referrer-policy|cache-control)'
done
curl -sI "<URL-de-producción>/api/ready" | grep -iE '^(HTTP|referrer-policy|cache-control)'
curl -sI "http://app.<dominio>/api/ready" | grep -iE '^(HTTP|location)'
curl -s -o /dev/null -w '%{http_code}\n' "<URL-de-producción>/plataforma" "<URL-de-producción>/api/plataforma/auth/login"
```

Esperado: en las siete rutas web, `Referrer-Policy: no-referrer` y `Cache-Control: no-store` (`/plataforma/entrar` en producción responde 404 de la app: aun así debe llevar las cabeceras o ser un 404 sin ellas; anota qué ves, A8 prima); en `/api/ready` **sin** `no-referrer`/`no-store` nuevos (sin cambios); `http://` responde 301/308 con `Location: https://…`; `/plataforma` y `/api/plataforma/auth/login` → `404`. Repite el primer bloque con `<URL-de-pruebas>` (esperado igual, `/plataforma/entrar` con 200). Si falta una cabecera: ver si Coolify/Traefik las pisa (no deben); si la ruta cae en una respuesta distinta, es un defecto de T1 → `/sdd-change`.

**2.6 R12: `Origin` real en un navegador (DevTools)**

1. Navegador de escritorio, ventana privada, `<URL-de-producción>/login` (o pruebas si prefieres no usar cuentas reales), DevTools → *Network*, marcar *Preserve log*.
2. Inicia sesión; recarga la página (dispara `POST /api/auth/refresh`). Abre esa petición → *Headers* → *Request Headers*.
   Esperado: `Origin: <URL-de-producción>` (nunca `null`), `Referer: <URL-de-producción>/` (solo el origen, sin ruta), respuesta `200`.
3. Cierra sesión: `POST /api/auth/logout` responde `204`.
4. Desde `/restablecer#…` solo se puede comprobar en pruebas con un enlace ficticio: abre `<URL-de-pruebas>/restablecer#x`, la barra no debe conservar el fragmento en peticiones; `Origin` del POST de `/api/auth/refresh` = origen real.
   Si ves `Origin: null` o 403: es R12 sin corregir (T10 no llegó a este despliegue); verifica que el commit desplegado incluye 127fb06 y redespliega; si persiste, `/sdd-change`.

**2.7 `pg_dump` y ensayo de restauración en Supabase (A11, P7)**

1. Producción: ya hecho el respaldo en 2.1.3; vuelve a hacerlo **después** del despliegue y compara (§8.1: «antes y después»). Esperado: `.dump` > 0 bytes, `activo_invalido = 0`.
2. Pruebas: el mismo bloque de §8.1 con el `<ref>` de pruebas (datos ficticios). Esperado igual.
3. Ensayo de restauración **con datos reales de producción**: no se hace en «pruebas» (docs/09 §8.2, §11; spec R14). Según la decisión D3 de abajo: (a) PostgreSQL local desechable preparado como Supabase (§8.4 punto 4; ya ensayado en local), o (b) tercer proyecto Supabase tras pausar «pruebas». Sigue §8.2 completo y la lista de comprobación del paso 4. Esperado: `Compare-Object` solo con las líneas de «Conexión»; `UPDATE` de `verificacion` con el rol de la aplicación: `permission denied`.
4. Con **datos ficticios** (spec P7 propone «pruebas»): se puede restaurar el `.dump` de «pruebas» en un proyecto nuevo y vacío, no en «pruebas» mismo (§8.2 exige un proyecto nuevo y vacío).
5. Anota en docs/09 §8.4 punto 7 la fecha y la revisión ensayadas (sin datos) y confirma los puntos 1, 2, 3 y 5 de §8.4 (versión de Postgres, `BYPASSRLS` del migrador, solo 25 tablas, certificado `verify-full`). Esa anotación en docs/09 la puede hacer un implementer (ver sección 4).
6. Borra lo restaurado con datos reales al terminar (`docker rm -f -v <contenedor>` o el proyecto temporal) y comprueba que no queda el `.dump` fuera de su carpeta de respaldo.

### 3. Decisiones del humano

| # | Pregunta concreta | Opciones | Recomendación |
|---|---|---|---|
| D1 | ¿Producción sigue en Supabase Free con datos reales o pasa a un plan de pago? (docs/09 §3.1, decisión a) | Free; plan de pago (no se pausa; precio en <pricing de Supabase>, no lo fija este documento) | Pagar al menos producción antes del piloto: Free no tiene respaldos ni PITR y se pausa (pierde disponibilidad en un conteo); si se queda en Free, el `pg_dump` pasa a ser innegociable y D2 es obligatoria. |
| D2 | Si sigue Free, ¿cómo se evita la pausa de 7 días? (decisión b; no hay nada implementado) | Entrar al panel/`/api/ready` a mano cada semana con recordatorio; pasar a pago (D1); programar la comprobación con un servicio externo (nueva dependencia: spec aparte) | Recordatorio semanal manual, pero sin confirmar qué cuenta como «actividad» no es garantía: otra razón para D1. |
| D3 | ¿Dónde se ensaya la restauración con datos reales? (decisión c) | PostgreSQL local desechable en Docker; tercer proyecto Supabase pausando «pruebas» | Local desechable: ya está ensayado el procedimiento, no toca los dos proyectos Free ni exige pausar «pruebas», y se borra con su volumen. |
| D4 | PR #36 (main→develop, abierto): ¿se fusiona o se cierra? | Fusionar si solo trae el commit de fusión del #35 y los cambios del humano (5c3f31e, 041cc74) que `develop` no tenga; cerrar si `develop` ya lo contiene | Comprueba con `git log --oneline origin/develop..origin/main`: si sale vacío, ciérralo; si hay commits, fusiónalo (sin `--force`, sin borrar ramas) antes de la próxima fusión develop→main para no divergir. |
| D5 | PR #22 (`chore/despliegue-coolify`): ¿se cierra? | Cerrar sin fusionar tras quitar los dominios reales de su descripción; dejarlo abierto | Quitar los dominios de la descripción y cerrarlo (ya rescatado en ef88936); no fusionar. Además, añadir a `.env.example` las cinco variables `RATE_LIMIT_RECOVER_IP`, `RATE_LIMIT_RECOVER_ACCOUNT`, `RATE_LIMIT_RESET_IP`, `CORREO_CARPETA` y `FORWARDED_ALLOW_IPS` (ver sección 4). |
| D6 | Dominio de plataforma: ¿`PLATAFORMA_HABILITADA` en producción? (relacionado con TOTP, P4, MEMORY sección 2 punto 4) | Seguir apagada (hoy); habilitar solo con TOTP y restricción por red | Seguir apagada hasta que exista TOTP; no es requisito para cerrar la 018. |
| D7 | P6: ¿los *snapshots* del VPS aportan algo? | Revisar el panel de Hostinger (sin asumir costo) | Solo protegen la configuración de Coolify, no los datos; no bloquea el cierre. |

### 4. Lo que un agente puede hacer ahora

- **Sí, dentro de la spec 018 (T9, parte del implementer):** anotar en docs/09 los resultados una vez el humano los dé (§8.4 punto 7 con fecha y revisión ensayada; sustituir la nota «head `0032`» de docs/09 §4 y la frase «sin migraciones nuevas» por el head real del repositorio; marcar §3.1 con las decisiones D1–D3), y añadir las cinco variables de D5 a `.env.example` (el plan lo pedía; requiere confirmar que no es un cambio de código fuera de la spec: es un archivo de ejemplo, sin valores reales). Cada uno es una tarea pequeña `/feature` (≤ 3 archivos), con revisión del `reviewer`; no se hace antes de que el humano entregue las evidencias.
- **No:** fusionar, desplegar, migrar, respaldar, tocar Coolify/Supabase/VPS, cerrar PR o leer secretos. Tampoco redactar ADR (decisión humana, `docs/05` P8).
- **Detectado, sin acción del agente:** MEMORY.md (sección 1) y docs/09 §4 dicen head `0032`, pero el repositorio tiene `0033` y `0034`. Hay que corregirlo cuando el humano confirme lo que tiene producción; hasta entonces no se asume.

### 5. Condición exacta para marcar la 018 cerrada

La spec se marca «cerrada» solo cuando el humano ha pegado (sin secretos) en este archivo evidencia de **todo** lo siguiente:

1. PR #35 fusionado, `develop` intacta (`git ls-remote --heads origin develop`), CI de `main` en verde y producción desplegada a mano con `/api/ready` 200 (2.2–2.3).
2. Si hubo migraciones, `alembic current` de producción = head del repositorio, con respaldo previo (2.1.3, 2.2.3).
3. `StopTimeout` ≥ 25 en los dos entornos (2.4), o decisión escrita del humano si Coolify no lo permite (R13).
4. A3 en producción y en pruebas (2.5) y R12 en navegador real (2.6), con los resultados esperados.
5. A11: un `pg_dump` de cada proyecto > 0 bytes, fuera del repo; y P7: ensayo de restauración con comprobación completa (2.7), con la fecha anotada en docs/09 §8.4.
6. D1–D5 respondidas y anotadas; PR #22 cerrado y #36 resuelto (D4–D5).
7. Estado de las preguntas P1–P9 de la spec: respondidas o diferidas por escrito (P3 y P4 pueden quedar diferidas: no bloquean mientras `CORREO_MODO` esté sin definir y `/plataforma` apagada en producción).

Después, el implementer actualiza MEMORY.md (sección 1 y 2) y el encabezado «Estado» de `spec.md` a «cerrada». Hasta entonces la 018 sigue abierta y **no se va al piloto** (docs/09 §5.2).
