# 09 — Despliegue

> **Spec 010b.** Guía para poner AssetControl en producción y mantenerlo. Decisiones de G1 (2026-11-15): base de datos en **Supabase Free**, web y API en **un solo contenedor**. **Plataforma (spec 018):** VPS con Coolify, con dos entornos (pruebas y producción); ver la sección 6. Las secciones 1–5 sirven para cualquier plataforma que ejecute un contenedor Docker con HTTPS delante.
>
> Claude no crea cuentas, no ve ni guarda secretos y no hace `push` a `main`. Los pasos con secretos los hace el humano.

## 1. Cómo queda en producción

```text
Teléfono / computador ──HTTPS──▶ Plataforma (TLS, proxy) ──▶ Contenedor (Dockerfile.prod)
                                                            gunicorn: web en "/", API en "/api"
                                                                   │  TLS (sslmode=require)
                                                                   ▼
                                                       Supabase: PostgreSQL (pooler, modo sesión)
```

- **Un contenedor** (`Dockerfile.prod`): la web compilada y la API con gunicorn (`backend/gunicorn.conf.py`, 2 procesos × 4 hilos). Mismo origen: la cookie de sesión viaja con `Path=/api/auth` y no hace falta CORS.
- **Salud:** `GET /api/ready` (200 si la base responde). La imagen trae `HEALTHCHECK`.
- **Cabeceras:** CSP estricta, HSTS (solo `ENVIRONMENT=production`), `X-Frame-Options: DENY`, `Permissions-Policy` con `camera=(self)`.
- **Base:** Supabase solo como PostgreSQL administrado. **No** se usan Supabase Auth, su API de datos ni sus claves (`anon`, `service_role`). RLS obligatoria; la app entra con su propio rol sin `BYPASSRLS`.

## 2. Cuentas y secretos

| Qué | Dónde se guarda | Quién lo usa |
|---|---|---|
| Contraseña del rol `postgres` de Supabase | Gestor de contraseñas del humano | Preparar roles y migrar |
| `APP_DB_PASSWORD` (rol de la aplicación) | Gestor de contraseñas; dentro de `DATABASE_URL` en la plataforma | La app |
| `SECRET_KEY` | Variable secreta de la plataforma | La app (firma los JWT) |
| `MIGRATION_DATABASE_URL` | Secreto del entorno `production` en GitHub | `migrar.yml` (alternativa; el camino habitual es migrar desde la PC, secciones 4 y 7) |
| `SMTP_CLAVE` (y `SMTP_USUARIO`) del proveedor de correo | Variable secreta de la plataforma | La app (correo de recuperación, spec 014) |

Generar valores fuertes (PowerShell, una vez cada uno; no los pegues en chats ni en archivos del repo):

```powershell
cd C:\Users\VICTUS16\Proyectos\AssetControl\backend
uv run python -c "import secrets; print(secrets.token_urlsafe(48))"   # SECRET_KEY
uv run python -c "import secrets; print(secrets.token_urlsafe(32))"   # APP_DB_PASSWORD (solo ASCII, sin espacios)
```

## 3. Supabase (plan Free)

**Dos proyectos separados (spec 018):** uno para **pruebas** (solo datos ficticios) y otro para **producción**, ambos en la región **São Paulo** (`sa-east-1`), la más cercana al VPS. Cada uno tiene su propia contraseña de `postgres`, su `preparar-roles`, su `APP_DB_PASSWORD`, su `SECRET_KEY`, sus llaves S3 y su bucket `fotos`: ningún secreto se comparte entre entornos. Los pasos de abajo se hacen una vez en cada proyecto.

1. Crea el proyecto en [supabase.com](https://supabase.com) en la región **São Paulo** (`sa-east-1`). Guarda la contraseña de la base (rol `postgres`).
2. **Apaga la API de datos** (en el panel del proyecto, la sección *Data API*; si tu panel la ubica en otro lugar, búscala por ese nombre). AssetControl no la usa; así nadie puede llegar a las tablas por ese camino aunque una clave se filtre. Las migraciones igual revocan todo a `anon`, `authenticated` y `service_role` (C8, migración `0012`).
3. Copia la cadena del **pooler en modo sesión** (Connect → *Session pooler*, puerto 5432). La conexión directa puede ser solo IPv6 y el modo transacción no conserva las variables de sesión que usa el RLS. Pásala al formato de SQLAlchemy y exige TLS:

   ```text
   postgresql+psycopg://postgres.<ref>:<contraseña>@<host-del-pooler>:5432/postgres?sslmode=require
   ```

   Si la contraseña lleva `@ : / ? # %`, codifícala (por ejemplo `@` → `%40`).

4. **Fotos (spec 012).** En *Storage*, crea un bucket **privado** llamado `fotos` (sin acceso público ni políticas para `anon` o `authenticated`: solo Flask entra, con llaves S3). En *Storage → Settings → S3 Connection* activa la conexión S3, copia el **endpoint** (`https://<ref>.storage.supabase.co/storage/v1/s3`) y la **región**, y crea un par de **llaves de acceso S3** (se muestran una sola vez: guárdalas en tu gestor de contraseñas). El plan Free trae 1 GB: unas 3.000 fotos (cada una ~300 KB con su miniatura; las cambiadas o quitadas se borran). El uso se ve en *Storage → Usage*. El mismo bucket guarda los **logos de la empresa** (spec 013, PNG de pocos KB): no se borran porque los informes cerrados los usan.

**Riesgos aceptados del plan Free (G1):**

- **Pausa por inactividad:** tras 7 días sin uso el proyecto se pausa y la app responde error de base. **Antes de cada conteo**, entra al panel de Supabase y reactívalo; comprueba `https://<tu-dominio>/api/ready`.
- **Sin copias garantizadas:** el respaldo manual de la sección 8 es **obligatorio** antes y después de cada conteo.

### 3.1 Límites del plan Supabase Free

Producción usa Supabase Free solo como PostgreSQL y Storage (bucket privado `fotos`), con **datos reales de la clínica desde el 2026-11-29**. Datos tomados de la documentación oficial el **2026-11-30**; Supabase puede cambiarlos: vuelve a mirar las fuentes antes de decidir.

| Tema | Límite en Free | Fuente |
|---|---|---|
| Tamaño de la base | Cuota de 500 MB por proyecto, a efectos de facturación (uso justo medido por el tamaño medio diario de la organización). Si se supera de forma continua, tras un periodo de gracia puede responder 402, pasar a solo lectura o pausarse. | [database-size](https://supabase.com/docs/guides/platform/database-size), [pricing](https://supabase.com/pricing), [billing-faq](https://supabase.com/docs/guides/platform/billing-faq) |
| Disco | 2 GB fijos, sin autoescalado. Al 95 % la base pasa a **solo lectura** (SQLSTATE `25006`) y vuelve al bajar; si el disco se llena, Postgres se apaga hasta pasar a Pro. El WAL también ocupa disco. | [database-size](https://supabase.com/docs/guides/platform/database-size) |
| Storage | 1 GB incluido; 50 MB máximo por archivo (en Free no se puede ampliar); sin transformación de imágenes. | [pricing](https://supabase.com/pricing), [file-limits](https://supabase.com/docs/guides/storage/uploads/file-limits) |
| Egreso | 5 GB sin caché + 5 GB en caché, cuota de la **organización** compartida entre base y Storage. | [pricing](https://supabase.com/pricing) |
| Respaldos | **Sin respaldos automáticos ni PITR.** Supabase recomienda exportar periódicamente y guardar copias fuera del proveedor. Sus respaldos no incluyen los objetos de Storage. | [backups](https://supabase.com/docs/guides/platform/backups), [pricing](https://supabase.com/pricing) |
| Pausa | Un proyecto Free se pausa tras **1 semana de inactividad**; los de pago no se pausan. **Sin confirmar:** la documentación leída no define qué cuenta como actividad ni si una pausa larga arriesga los datos. | [pricing](https://supabase.com/pricing), [billing-on-supabase](https://supabase.com/docs/guides/platform/billing-on-supabase) |
| Proyectos | 2 proyectos Free activos por organización (los pausados no cuentan; se cuentan en todas las organizaciones donde el usuario es Owner o Admin). Un solo plan por organización. | [billing-on-supabase](https://supabase.com/docs/guides/platform/billing-on-supabase) |
| Cómputo (Nano) | Hasta 0,5 GB de RAM, CPU compartida, 60 conexiones directas; pooler (Supavisor) de 200 clientes con *pool* por defecto de 15. «Sujeto a cambios». | [compute-and-disk](https://supabase.com/docs/guides/platform/compute-and-disk) |
| Otros | Sin SLA; soporte solo comunitario; logs con 1 día de retención. | [pricing](https://supabase.com/pricing) |

**Qué significa para AssetControl:**

- **Sin respaldos automáticos:** el respaldo manual de la sección 8 es el **único** respaldo que existe. Se hace **antes y después de cada conteo**, con las fotos y logos (8.5), y la copia se guarda fuera de Supabase. Si nadie lo hace, un fallo del proyecto pierde los datos de la clínica.
- **Pausa por inactividad:** riesgo real para producción. Si la clínica no usa la app durante 7 días, el proyecto se pausa y la app responde error de base hasta que alguien lo reactive desde el panel. Como no está confirmado qué cuenta como actividad, no hay que suponer que el uso normal de la app la evita.
- **Disco de 2 GB y solo lectura al 95 %:** si se llega, el conteo deja de poder guardar verificaciones (la base rechaza escrituras con `25006`) en mitad de una jornada. El WAL suma al disco aunque la base sea pequeña: hay que mirar el reparto base/WAL/sistema, no solo el tamaño de la base.
- **Fotos y logos:** cuentan contra 1 GB de Storage (unas 3.000 fotos, sección 3, punto 4) y cada descarga de una foto o un logo, incluida la descarga del bucket para el respaldo (8.5), cuenta contra el egreso de 5 GB del mes, compartido con la base.
- **Conexiones frente a gunicorn:** `backend/gunicorn.conf.py:18-20` fija `workers = 2` y `threads = 4` (`gthread`). `create_engine` en `backend/app/db.py:278-286` no fija `pool_size` ni `max_overflow`, así que usa los valores por defecto de SQLAlchemy (`QueuePool`: 5 + 10), con un engine por proceso (`preload_app = False`, `backend/gunicorn.conf.py:26`) y `pool_recycle` de 30 min (`backend/app/db.py:101`). Cálculo:
  - Con 4 hilos por proceso, lo normal es **hasta 8 conexiones a la vez** (2 × 4), y el *pool* conserva abiertas las que se usaron, como mucho 5 por proceso: **normalmente hasta 8 en reposo, 10 como máximo**.
  - Techo teórico de SQLAlchemy: 2 × (5 + 10) = **30**, solo si un proceso abriera más conexiones que hilos.
  - Durante un despliegue en Coolify pueden convivir el contenedor viejo y el nuevo (hasta **20 en reposo**); un respaldo o una migración desde la PC suma una o dos más.
  - Frente a los límites: muy por debajo de los 200 clientes del pooler y de las 60 conexiones directas, pero **del mismo orden que el *pool* por defecto de 15** del pooler. **Sin confirmar:** si ese 15 se aplica por usuario y base en modo sesión, y qué pasa al superarlo (esperar o rechazar). Hoy no se cambia nada; si aparecen esperas o errores de conexión, primero medir (access log de gunicorn) y después decidir.

**Lista de comprobación en el panel** (el humano, antes de cada conteo y al menos una vez al mes):

- [ ] **Tamaño de la base:** *Observability → Database reports*. Lejos de 500 MB.
- [ ] **Disco y WAL:** *Project Settings → Database* y *Project Settings → Infrastructure* (reparto base/WAL/sistema). Lejos del 95 % de 2 GB.
- [ ] **Storage usado:** *Storage → Usage* y uso de la organización. Lejos de 1 GB. Límite de archivo en *Storage → Settings*.
- [ ] **Egreso del mes:** uso de la organización ([dashboard/org/_/usage](https://supabase.com/dashboard/org/_/usage)). Lejos de 5 GB + 5 GB.
- [ ] **Proyectos activos:** como mucho 2 en todas las organizaciones donde eres Owner o Admin (hoy «pruebas» y producción).
- [ ] **Última actividad y pausa:** producción activa y sin aviso de pausa; `https://<tu-dominio>/api/ready` responde `{"status": "ok"}`. Anota la fecha de la última actividad.
- [ ] **Facturación:** plan y avisos de cuota en [dashboard/org/_/billing](https://supabase.com/dashboard/org/_/billing).

**Decisiones pendientes del humano:**

- (a) **Plan:** seguir en Free con datos reales de la clínica o pasar a un plan de pago (los de pago no se pausan). Lo que incluye cada plan y los precios se consultan en [pricing](https://supabase.com/pricing) al decidir; este documento no los fija.
- (b) **Pausa por inactividad:** cómo evitarla mientras se siga en Free. Es una decisión: no hay nada implementado para ello.
- (c) **Dónde ensayar la restauración** con datos reales: pausar «pruebas» mientras dura un tercer proyecto, o un PostgreSQL local desechable (8.4, punto 4).

## 4. Preparar la base (una vez, desde tu PC)

En una ventana de PowerShell nueva (las variables viven solo en esa ventana):

```powershell
cd C:\Users\VICTUS16\Proyectos\AssetControl\backend
$env:MIGRATION_DATABASE_URL = "postgresql+psycopg://postgres.<ref>:<contraseña>@<pooler>:5432/postgres?sslmode=require"
$env:APP_DB_USER = "assetcontrol_app"
$env:APP_DB_PASSWORD = "<la que generaste>"
$env:DATABASE_URL = "postgresql+psycopg://assetcontrol_app.<ref>:<APP_DB_PASSWORD>@<pooler>:5432/postgres?sslmode=require"
$env:SECRET_KEY = "<la que generaste>"
$env:ENVIRONMENT = "production"

uv run flask --app app preparar-roles      # crea assetcontrol_app, auth_owner y plataforma_owner (C8; spec 017)
uv run alembic upgrade head                 # migra hasta la última (0032 con los cambios C1 y C1b de la spec 017)
uv run alembic current
uv run flask --app app create-tenant "<Nombre de la clínica>" "<correo del primer admin>"
```

- `preparar-roles` envía la contraseña como **verificador SCRAM** (nunca en claro), deja el rol de la aplicación sin `SUPERUSER`, `BYPASSRLS`, `CREATEROLE` ni `CREATEDB`, y revoca las membresías que Supabase le da a `postgres` sobre los roles que crea; solo conserva la de administración (sin heredar privilegios). Es seguro repetirlo (por ejemplo, para cambiar la contraseña).
- En el pooler, el usuario lleva el sufijo del proyecto (`<rol>.<ref>`); úsalo igual en `DATABASE_URL`.
- `create-tenant` imprime una sola vez un enlace `/invitacion#…`: antepón `https://<tu-dominio>` y envíaselo solo al primer admin (vence en 24 h).
- Al terminar, cierra la ventana de PowerShell.

## 5. Variables de la app en la plataforma

Hay **dos entornos** en el mismo VPS (spec 018), cada uno como una aplicación aparte en Coolify con sus propias variables y secretos:

| Entorno | Rama | Dominio | Despliegue | Datos |
|---|---|---|---|---|
| pruebas | `develop` | `pruebas.<dominio>` | desde `develop`, automático en cada push a `develop` (P10, decidido el 2026-11-27) | solo ficticios |
| producción | `main` | `app.<dominio>` | **manual**, después de migrar (sección 7) | los de la clínica (desde el piloto) |

Los dos usan `ENVIRONMENT=production`, `ALMACEN=s3`, `TRUSTED_PROXY_HOPS=1` y la `DATABASE_URL` de su propio proyecto Supabase.

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La del rol de la aplicación (pooler, modo sesión, `sslmode=require`). |
| `SECRET_KEY` | La generada (≥ 32 bytes). |
| `ENVIRONMENT` | `production` (exige TLS a la base, cookies `Secure` y HSTS). |
| `TRUSTED_PROXY_HOPS` | **Obligatoria en `production`** (SEC-01): sin ella la app no arranca y nombra la variable. **Valor: `1`** si la app está detrás de exactamente un proxy de confianza (en el VPS, el Traefik de Coolify). `0` solo si los clientes llegan directos al contenedor. Admite de 0 a 5. Un valor mayor que el número real de proxies deja que el cliente falsee su IP en el límite de tasa. |
| `FORWARDED_ALLOW_IPS` | Opcional; **no la definas** en Coolify. La lee `backend/gunicorn.conf.py` (por defecto `127.0.0.1`). Es la lista de IP o redes CIDR desde las que gunicorn acepta las cabeceras de esquema (`X-Forwarded-Proto`, `X-Forwarded-Ssl`, `X-Forwarded-Protocol`, que fijan `wsgi.url_scheme`) y las cabeceras `SCRIPT_NAME` y `PATH_INFO` (`forwarder_headers` de gunicorn). No decide la IP del cliente: esa sale de `X-Forwarded-For` con `TRUSTED_PROXY_HOPS` (ProxyFix). Detrás del Traefik de Coolify la petición llega desde la IP de Traefik en la red de Docker, no desde `127.0.0.1`, así que gunicorn ignora esas cabeceras y la app ve `http`. Eso no afecta a nada: las cookies `Secure` y HSTS dependen de `ENVIRONMENT`, la comprobación de mismo sitio compara solo el nombre del host, el enlace del correo sale de `URL_PUBLICA` y la app no arma URL absolutas ni redirecciones a partir de la petición. Un valor que incluya a Traefik dejaría además que una cabecera `SCRIPT_NAME` reenviada por el proxy cambie la ruta que ve la app. **Nunca `*`.** Si un cambio futuro necesita que la app vea `https`, se define con la IP o la red de Traefik en la red de Docker del VPS, después de comprobarla en el servidor. Decisión del humano (2026-11-27): sin definir en pruebas y producción. |
| `PORT` | Lo pone la plataforma; si no, `8000` (en Coolify se usa `8000`). |
| `RATE_LIMIT_*`, `ARGON2_MAX_CONCURRENCY` | Opcionales (`.env.example`). |
| `ALMACEN` | `s3` (spec 012). Sin esta variable la app arranca con las **fotos desactivadas** (responden `503`) y lo avisa en el registro; `carpeta` no se admite en producción (el contenedor no guarda archivos). |
| `S3_ENDPOINT_URL`, `S3_REGION`, `S3_BUCKET` | Los de la sección 3, paso 4 (`S3_BUCKET=fotos`). |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Las llaves S3 de Supabase, como **secretos** de la plataforma. Si falta alguna con `ALMACEN=s3`, la app no arranca y dice cuál. |
| `COPIAS_S3_ENDPOINT_URL`, `COPIAS_S3_REGION`, `COPIAS_S3_BUCKET`, `COPIAS_S3_ACCESS_KEY_ID`, `COPIAS_S3_SECRET_ACCESS_KEY` | Opcionales (spec 030): otro proveedor S3 para las copias de seguridad. Van las cinco o ninguna; a medias, la app no arranca. Sin ellas, las copias se guardan en el bucket de las fotos. |
| `CORREO_MODO` | `smtp` (spec 014). Sin esta variable la app arranca con la **recuperación de contraseña desactivada** y lo avisa una vez en el registro: `/auth/recuperar` responde el mismo `202` sin tocar la base ni enviar nada. `carpeta` no se admite en producción (la app se niega a arrancar). |
| `CORREO_REMITENTE` | Obligatoria con `smtp`: `Nombre <correo@dominio>` o `correo@dominio`, de un dominio verificado en el proveedor (SPF y DKIM). |
| `SMTP_HOST` | Obligatoria con `smtp`: el servidor del proveedor. |
| `SMTP_CIFRADO` | Obligatoria fuera de development: `starttls` o `ssl`. Nunca hay texto plano. |
| `SMTP_PUERTO` | Opcional: por defecto `587` con `starttls` y `465` con `ssl`. |
| `SMTP_USUARIO`, `SMTP_CLAVE` | Las credenciales del proveedor, como **secretos**; van juntas o ninguna (si falta una, la app no arranca y dice cuál, sin mostrar valores). |
| `URL_PUBLICA` | Obligatoria con `CORREO_MODO`: `https://<tu-dominio>`, sin `/` final, sin `?`, `#` ni usuario. Es la base del enlace del correo; nunca se toma de la petición. Fuera de development debe ser `https`. |
| `PLATAFORMA_HABILITADA` | Spec 017. Solo el valor `true` (sin distinguir mayúsculas ni espacios) habilita la consola `/plataforma`. **Apagada por defecto**: con cualquier otro valor o sin la variable no se registra ninguna ruta `/plataforma` (responde `404`) ni se crea nada al arrancar. Ver 5.2. |
| `PLATAFORMA_REDES_PERMITIDAS` | **Obligatoria si `PLATAFORMA_HABILITADA=true` en `production`** (SEC-03): sin ella la app no arranca. Redes CIDR o direcciones sueltas separadas por comas (`10.0.0.0/8, 192.168.1.10`). Vacía = sin restricción (solo fuera de producción). Fuera de la lista, `/plataforma` responde `404`. Un valor mal formado impide arrancar (el mensaje no repite el valor). Es una defensa adicional: la restricción real va en el proxy o el firewall. |
| `RATE_LIMIT_PLAT_LOGIN_ACCOUNT`, `RATE_LIMIT_PLAT_LOGIN_IP` | Opcionales (por defecto 5 y 10 por ventana de 15 min). Login de plataforma por cuenta y por IP. |
| `RATE_LIMIT_PLAT_ACCION`, `RATE_LIMIT_PLAT_REFRESH_IP` | Opcionales (por defecto 60 y 30). Acciones de la consola por desarrollador (`POST`/`PATCH` de Empresas y Usuarios, subida o reemplazo del logo y, desde el cambio C1, los `PUT` de la ficha de la empresa y de nombre y rol de un usuario; los `GET` no cuentan) y refresh de plataforma por IP. Entre 1 y 10000. |

`MIGRATION_DATABASE_URL` **no** va en la plataforma: la app nunca usa el rol migrador.

**Fotos (SEC-02).** Límites por proceso: 25 MP por imagen (las de más se rechazan con `422`), 2 decodificaciones a la vez por proceso (si no hay cupo en 5 s, `503 procesado_ocupado`) y 60 subidas por usuario cada 10 minutos (`429 demasiadas_subidas`). Gunicorn tiene 2 trabajadores (`backend/gunicorn.conf.py`) y cada uno cuenta por separado: el tope real de subidas es hasta el doble. Un contador compartido en la base necesitaría un ámbito nuevo en `limite_tasa` (una migración), fuera de este cambio.

### 5.1 Correo de recuperación de contraseña (spec 014)

**Qué falta elegir** (cuando se decida el despliegue): el proveedor SMTP, sus credenciales y un remitente de un dominio propio verificado con SPF y DKIM (sin eso el correo llega a no deseado o no llega). La configuración ya está lista por variables (sección 5).

**Requisitos del proveedor:**

- TLS obligatorio: `starttls` (normalmente puerto 587) o `ssl` (465). La app exige **TLS 1.2 o superior** y verifica el certificado y el nombre del servidor; uno inválido o de otro nombre hace fallar el envío.
- **Sin reescritura de enlaces ni seguimiento de clics** (*click tracking*, *link branding*): desactívalos en el panel del proveedor. El enlace es `https://<tu-dominio>/restablecer#<token>`; un redirector propio del proveedor lo rompería o le haría ver el token del fragmento.
- Cada entrega tiene **10 s por operación** y un **plazo total de 45 s** (conexión, TLS, autenticación y envío); si se pasa, se corta. No hay reintentos: la persona pide otro enlace.
- Envíos simultáneos: 4 por proceso. Sin cupo, el correo se descarta y se registra `Correo de recuperación descartado: sin cupo de envío (request_id=…, descartados=N)`. **Pon una alerta** en la plataforma sobre ese texto: si aparece, el SMTP está lento o caído.

**Cabeceras.** `/restablecer#<token>` e `/invitacion#<token>` llevan un enlace de un solo uso en el fragmento. La API ya responde `Referrer-Policy: no-referrer` en `/api/auth/*`, y la web fija el meta `referrer` en `no-referrer` mientras `/restablecer` está abierta, pero el contenedor respondía `Referrer-Policy: same-origin` a toda la web (`backend/app/wsgi.py`). **Aplicado (SEC-05):** el contenedor responde `Referrer-Policy: no-referrer` en `/restablecer`, `/invitacion` y `/plataforma` (y sus subrutas); el resto de la web sigue con `same-origin`. **Aplicado (spec 018, T1):** `Referrer-Policy: no-referrer` y `Cache-Control: no-store` en `/restablecer`, `/invitacion`, `/cambiar-contrasena` y `/plataforma/**` (aunque exista un archivo con ese nombre) y en el *fallback* de `index.html` (cualquier otra ruta de la SPA); `/assets/*`, los archivos de la raíz y `/api/**` siguen con `same-origin` y su caché. Ver 5.2.

**Registro (auditoría).** El registro de la app debe quedar en nivel **INFO** en producción (gunicorn ya usa `loglevel = "info"`): ahí quedan `Contraseña restablecida por enlace de recuperación (request_id=…, usuario_id=…)` y `Correo de recuperación entregado (request_id=…)`. Nunca se registran correo, token, enlace, host ni contraseña; los rechazos y fallos solo llevan `request_id` y el tipo de error. En la base, `log_statement` debe quedar en `none` en producción (compruébalo con `SHOW log_statement;` como `postgres` y no lo subas para depurar); es el criterio único de este documento (ver también «Registro de sentencias de PostgreSQL» en la consola de plataforma). Con `all`, PostgreSQL escribiría en su registro la clave canjeable del enlace que viaja como parámetro de `acceso.*`. `mod` hoy no registraría esas llamadas (son `SELECT acceso.fn(...)`, no sentencias que modifiquen datos), pero también se prohíbe: la regla segura es `none`, sin excepciones que dependan de cómo se escribe cada llamada.

**Apagado.** Un correo en curso se pierde si el proceso se apaga (riesgo aceptado: la persona pide otro). **Aplicado (spec 018, T2):** `worker_exit` en `backend/gunicorn.conf.py` espera los envíos en curso con `Correo.esperar` hasta `PLAZO_CORREO_AL_APAGAR = 15 s` (menor que `graceful_timeout = 20`); si vence, registra en nivel WARNING `Apagado: venció el plazo de 15.0 s y se perdieron correos en curso.` (texto exacto del código, útil para poner una alerta).

- **Requisito del entorno:** el plazo de parada del contenedor en Coolify (*stop grace period*) debe ser de **25 s o más** en pruebas y en producción. Con el valor por defecto de Docker (10 s), el SIGKILL llega antes y corta la espera. Comprobación: `docker inspect` del contenedor de la API muestra `StopTimeout` ≥ 25.
- **Límites aceptados:** primero se terminan las peticiones en curso y después corre `worker_exit`, dentro de la misma ventana de `graceful_timeout`. Una entrega SMTP puede tardar hasta 45 s (`SMTP_PLAZO_TOTAL_SEGUNDOS`), así que la espera no la cubre del todo. Un correo perdido deja un token sin usar que vence solo (sin fuga). El aviso de contraseña temporal (spec 017) también puede perderse en esa ventana. El reciclado de procesos por `max_requests` no pasa por Docker, y ahí la espera sí se cumple.

**Prueba manual antes del piloto** (con el proveedor real y un correo de prueba, nunca uno de la clínica):

1. Arranca con `ENVIRONMENT=production` y `CORREO_MODO=carpeta`: la app debe negarse a arrancar. Repite con `URL_PUBLICA=http://…`: también.
2. Con `CORREO_MODO=smtp`, prueba `starttls` y luego `ssl`: en `/login` → «¿Olvidaste tu contraseña?» → tu correo. Debe llegar un correo de texto en español con el enlace `https://<tu-dominio>/restablecer#…`, sin redirector del proveedor.
3. Abre el enlace **desde el cliente de correo** (web y teléfono): la barra de direcciones queda en `/restablecer` sin el fragmento. Guarda una contraseña nueva: llegas a `/login` con «Tu contraseña se actualizó. Inicia sesión con la nueva.»; las sesiones abiertas en otros equipos se cierran al renovar (el acceso ya emitido dura hasta 15 min).
4. Abre el mismo enlace otra vez: «Enlace vencido o ya usado».
5. Revisa el registro: `Correo de recuperación entregado` y `Contraseña restablecida…` con su `request_id`, sin el correo ni el enlace.

### 5.2 Consola de plataforma `/plataforma` (spec 017)

Consola gráfica solo para desarrolladores de AssetControl (Empresas, Usuarios y Actividad). Vive en el mismo contenedor y dominio que la app de la clínica y está **apagada por defecto**.

**Comandos del operador** (rol migrador, `MIGRATION_DATABASE_URL`; desde `backend/`, con `uv run flask --app app <comando>`). No hay pantalla de alta de desarrolladores:

| Comando | Qué hace |
|---|---|
| `crear-desarrollador <correo> [--password-stdin]` | Pide el nombre y la contraseña (sin eco y con confirmación; 14–128 caracteres) o lee la contraseña de la entrada estándar. Argon2id calculado en el comando. Audita `desarrollador_creado` sin desarrollador (operador). |
| `restablecer-desarrollador <correo> [--password-stdin]` | Fija una contraseña nueva y cierra todas las sesiones del desarrollador. |
| `desactivar-desarrollador <correo> [--reactivar]` | Desactiva (cierra sus sesiones; un token vigente recibe `401` en su siguiente petición) o reactiva la cuenta. No pide contraseña. |

**Exposición (riesgo R1 de la spec 017).** `/plataforma` queda en el mismo dominio que la clínica y una cuenta de desarrollador comprometida controla todas las empresas (crear admins con contraseña conocida, definir una contraseña temporal a cualquier usuario —incluido el único admin— y entrar con ella, desactivar usuarios; no lee datos de negocio). Cada contraseña temporal queda en Actividad como «Contraseña temporal definida» y la persona pierde todas sus sesiones; no hay aviso por correo. **No habilites `PLATAFORMA_HABILITADA` en un entorno expuesto** sin restringir `/plataforma` y `/api/plataforma` por red en el proxy o el firewall (`PLATAFORMA_REDES_PERMITIDAS` solo es respaldo), y usa contraseñas largas y únicas. No hay segundo factor (TOTP): es trabajo de diseño aparte (SEC-03) y sigue pendiente **antes del piloto**; el arranque en producción ya exige la lista de redes. **No ir al piloto sin cerrar la spec 018 (T1, T2 y respaldo).** **Estado (spec 018, T8, comprobado por el humano el 2026-11-27):** en producción `PLATAFORMA_HABILITADA` no está definida y `/plataforma` responde `404`.

**Notas de despliegue acumuladas:**

- **Relojes (NTP obligatorio):** Flask y PostgreSQL deben tener la hora sincronizada. El corte `usuario.sesiones_validas_desde` usa `now()` de la base y el access token usa la hora de Flask: con la base adelantada más de 60 s, todo acceso emitido tras un cambio de contraseña se rechaza hasta que el reloj de Flask alcance el corte.
- **Orden con la migración `0026`:** migrar `0026` **antes** de desplegar el código (el ORM lee `usuario.sesiones_validas_desde` en cada petición). Para revertir, retirar el código **antes** del `alembic downgrade`.
- **Cookie de refresh de plataforma:** viaja con `Path=/plataforma/auth` en la aplicación. En el contenedor único, la API montada bajo `/api` la deja en `/api/plataforma/auth`, y el servidor de desarrollo de Vite ya lo reescribe (`cookiePathRewrite`); un proxy de producción que quite el prefijo `/api` debe reescribir `/plataforma/auth` a `/api/plataforma/auth` igual que hace con `/auth`. Si no, el navegador no manda la cookie al refresh y recargar la consola pierde la sesión. **Resuelto (spec 018, T7, comprobado por el humano en «pruebas» el 2026-11-27):** detrás del Traefik de Coolify la cookie sale con `Path=/api/plataforma/auth` y recargar la consola conserva la sesión.
- **Cabeceras de las páginas de la consola:** las respuestas de la API de plataforma ya llevan `Cache-Control: no-store` y `Referrer-Policy: no-referrer`. Las páginas web `/plataforma/**` ya reciben `Referrer-Policy: no-referrer` del contenedor (SEC-05). **Aplicado (spec 018, T1):** `Referrer-Policy: no-referrer` y `Cache-Control: no-store` en `/restablecer`, `/invitacion`, `/cambiar-contrasena` y `/plataforma/**` (aunque exista un archivo con ese nombre) y en el *fallback* de `index.html` (cualquier otra ruta); `/assets/*`, los archivos de la raíz y `/api/**` siguen con `same-origin` y su caché. Se pone en el contenedor, no en el proxy. Las páginas llevan `noindex, nofollow`.
  - *Corregido (spec 018, T10; riesgo R12):* los `fetch` de `web/src/lib/api/cliente.ts` envían `referrerPolicy: 'strict-origin'`, así que el `Origin` es el real y el `Referer` lleva solo el origen, sin ruta, consulta ni fragmento. El servidor sigue sin aceptar `Origin: null`. `/health` (GET, `web/src/lib/health.ts`) no la necesita. Una prueba de guarda (`cliente.test.ts`) impide `fetch` fuera de `cliente.ts` y `health.ts`. Verificado en pruebas (jsdom), **no** en un navegador viejo real. Antes de T10: con `no-referrer` en el documento de la SPA, los POST del mismo origen enviaban `Origin: null`; si además faltaba `Sec-Fetch-Site` (Safari/iOS 16.0–16.3, Firefox anterior a la 90), la comprobación de mismo sitio respondía 403 en refresh, logout, recuperar y restablecer (también en la consola). Fallaba cerrado, sin abrir CSRF; en esos navegadores el logout no revocaba el refresh token en el servidor.
- **Tope de cuerpo:** `/plataforma` rechaza cuerpos de más de 4 KB (`413`), salvo `POST /plataforma/empresas/<id>/logo`, que admite 2 MB + 64 KB (el logo de la spec 013 y su formulario). Si el proxy impone un tope menor, súbelo solo para esa ruta. **Resuelto (spec 018, T7, comprobado por el humano en «pruebas» el 2026-11-27):** por el dominio real, un logo de 2 MB se acepta y uno de más de 2 MB + 64 KB responde `413` de la app, sin que el Traefik de Coolify lo corte antes. La subida chunked del logo requiere un servidor WSGI que marque `wsgi.input_terminated` (gunicorn lo hace). Si se cambia de servidor y no la marca, la subida sin Content-Length responde 400.
- **Almacén para logos:** el logo del alta y su reemplazo desde «Editar empresa» (cambio C1) usan el mismo almacén que las fotos y el logo de la clínica (`ALMACEN=s3`, bucket `fotos`, clave `<tenant>/<logo>.png`). Reemplazar no borra el archivo anterior (los informes cerrados lo siguen usando). Sin almacén, la subida responde `503 logos_no_disponibles`: la empresa se crea igual, la consola avisa «Empresa creada; el logo no se pudo subir» y se reintenta desde «Editar empresa» (o el admin lo sube en su pantalla Empresa). Si falla el borrado del archivo tras un `rollback` (mejor esfuerzo, como en la 013) puede quedar un archivo huérfano sin fila.
- **Registro de sentencias de PostgreSQL (cambio C1b):** la contraseña temporal se convierte en hash Argon2id en Flask y el hash viaja a la base como **parámetro** de `acceso.plataforma_restablecer_password_usuario` (igual que en el alta, el cambio de contraseña y la recuperación). Criterio único: `log_statement = none` en producción (ni `ddl`, ni `mod`, ni `all`). `mod` no registraría estas llamadas, porque son `SELECT acceso.fn(...)`, pero se prohíbe igual por regla segura. Si usas `log_min_duration_statement` o `auto_explain`, fija además `log_parameter_max_length = 0` (y `log_parameter_max_length_on_error = 0`) para que no se registren los parámetros, y no actives `auto_explain` con parámetros. Si no, el hash quedaría en los registros de la base. Nota: esto vale porque hoy psycopg 3 enlaza los parámetros en el servidor (protocolo extendido). Si algún día se usa `ClientCursor` (u otro enlace en el cliente), los valores irían dentro del texto de la sentencia y `log_parameter_max_length` ya no los protegería: cualquier registro de sentencias los mostraría.
- **Rol `plataforma_owner`:** lo crea `preparar-roles` (`NOLOGIN`, sin atributos). `preparar-roles` y las migraciones se ejecutaron en los dos proyectos de Supabase (T5 y T8).

**Prueba manual antes del piloto** (con datos de prueba, nunca de la clínica): crea un desarrollador con `crear-desarrollador`, entra a `/plataforma/entrar`, crea una empresa con logo (con el almacén real) y entra como su admin: debe llevar a `/cambiar-contrasena` y, tras cambiarla, a `/admin`. Recarga la consola con la sesión abierta (comprueba la cookie), desactiva y reactiva la empresa y revisa Actividad. Del cambio C1: edita la ficha y reemplaza el logo (el admin lo ve en `/admin/empresa` y un informe ya cerrado conserva el anterior), cambia el rol de un usuario de prueba (su sesión abierta se cierra y al volver a entrar tiene los permisos nuevos) y comprueba en Actividad «Empresa editada», «Logo reemplazado» y «Usuario editado». Del cambio C1b: con un usuario de prueba con sesión abierta, define una contraseña temporal desde Usuarios; su sesión cae al recargar, la contraseña anterior da «incorrectos», con la temporal llega a «Cambia tu contraseña», la cambia y entra; la fila mostró «Cambio de contraseña pendiente» y Actividad registra «Contraseña temporal definida».

## 6. Plataforma: VPS con Coolify

Spec 018 ([`specs/018-despliegue-vps/`](../specs/018-despliegue-vps/spec.md)). AssetControl corre en un VPS propio (Ubuntu 24.04) que ya tiene **Coolify** con su **Traefik** en los puertos 80 y 443 y otra aplicación ajena a AssetControl.

```text
Navegador ──HTTPS──▶ <IP-del-VPS>:443  Traefik de Coolify (TLS y enrutado por dominio)
                                         ├─ pruebas.<dominio> ─▶ contenedor «pruebas» (develop) ─▶ Supabase pruebas
                                         ├─ app.<dominio>     ─▶ contenedor «producción» (main) ─▶ Supabase producción
                                         ├─ <panel>.<dominio> ─▶ panel de Coolify
                                         └─ (la otra app del VPS, sin cambios)
```

**Arquitectura:**

- **TLS y enrutado:** los hace el Traefik de Coolify (certificados gestionados por Coolify). **No** se instala Caddy ni nginx propios: un segundo proxy en 80/443 chocaría con el existente.
- **Imagen:** `Dockerfile.prod` desde la raíz del repo, el mismo contenedor de la sección 1 (web en `/`, API en `/api`).
- **Puerto y salud:** `PORT=8000`; healthcheck en `/api/ready`.
- **Proxy de confianza:** `TRUSTED_PROXY_HOPS=1` (solo Traefik delante); la app toma la IP real del cliente para los límites de tasa (comprobado en «pruebas», T7).
- **Entorno:** `ENVIRONMENT=production` en los dos entornos (TLS a la base, cookies `Secure`, HSTS).
- **Dos entornos** (tabla de la sección 5): «pruebas» desde `develop` (despliegue automático en cada push a `develop`; P10, decidido el 2026-11-27) y solo datos ficticios; «producción» desde `main` con despliegue **manual**. Cada uno con su proyecto Supabase y sus secretos.
- `/plataforma` apagada en producción (`PLATAFORMA_HABILITADA` sin definir; sección 5.2).

**Endurecimiento del VPS (una vez, lo hace el humano):**

1. **SSH:** usuario con `sudo` y llave pública; probar la llave en una **segunda** sesión antes de cerrar la primera; luego `PasswordAuthentication no` y `PermitRootLogin no`. La consola web del proveedor del VPS sirve de respaldo si se pierde el acceso.
2. **fail2ban** para `sshd`.
3. **Hora:** NTP activo (`timedatectl` debe mostrar `System clock synchronized: yes`); Flask y PostgreSQL no pueden diferir más de 60 s (sección 5.2, «Relojes»).
4. **Actualizaciones** y reinicio si el kernel lo pide; comprobar que Coolify, Traefik y la otra app vuelven solos.
5. **Panel de Coolify** solo por `https://<panel>.<dominio>`; el puerto del panel (`:8000`) y el dashboard de Traefik (`:8080`) cerrados desde fuera. Docker salta `ufw`, así que se cierran sin publicarlos en Coolify/Traefik y se comprueba desde otra red (`curl -m 5 http://<IP-del-VPS>:8000` y `:8080` deben fallar).
6. Si el proveedor del VPS ofrece cortafuegos en su panel, permitir solo 22, 80 y 443 como capa adicional.

**Crear cada aplicación en Coolify (lo hace el humano):**

1. DNS: registros `A` de `pruebas.<dominio>`, `app.<dominio>` y `<panel>.<dominio>` hacia `<IP-del-VPS>`.
2. Prepara y migra su proyecto Supabase desde la PC (sección 4) **antes** del primer despliegue.
3. Nueva aplicación desde el repositorio, *build pack* Dockerfile con `Dockerfile.prod`, rama `develop` (pruebas) o `main` (producción), dominio `https://pruebas.<dominio>` o `https://app.<dominio>`, puerto `8000` y healthcheck `/api/ready`.
4. Plazo de parada (*stop grace period*) de **25 s o más** (sección 5.1, «Apagado»); comprobar con `docker inspect` que `StopTimeout` ≥ 25.
5. Variables de la sección 5, con los secretos marcados como secretos en Coolify. Nunca `MIGRATION_DATABASE_URL`.
6. «Pruebas» se despliega automáticamente en cada push a `develop` (P10, decidido el 2026-11-27); en «producción» el despliegue automático queda desactivado (se despliega a mano, sección 7).
7. Comprobar: `https://pruebas.<dominio>/api/ready` o `https://app.<dominio>/api/ready` responde `{"status":"ok"}`, `http://` redirige a `https://`, el registro de arranque no avisa `TRUSTED_PROXY_HOPS=0` y la otra app del VPS sigue respondiendo.

**Recursos:** el VPS comparte memoria entre los dos entornos, la otra app y Coolify; gunicorn usa 2 procesos × 4 hilos y Argon2 (19 MiB) por hilo. Si la memoria aprieta, el humano decide con la medida si baja `workers` en «pruebas».

## 7. Migrar y desplegar

### 7.1 Antes de subir a `develop` un cambio con migración

Como «pruebas» se despliega automáticamente en cada push a `develop` (P10, decidido el 2026-11-27), una migración nueva se aplica en el proyecto de «pruebas» desde la PC **antes** de subir a `develop` el cambio que la necesita; si no, el código nuevo arranca contra un esquema viejo. Migra primero el proyecto de «pruebas» desde la PC: en una ventana nueva de PowerShell, con la `MIGRATION_DATABASE_URL` del proyecto de pruebas solo en esa ventana, `uv run alembic upgrade head` y `uv run alembic current` (sección 4); cierra la ventana al terminar. Así la base de «pruebas» ya tiene el esquema nuevo cuando se despliega el código de `develop` (spec 018, R10 y R12).

### 7.2 Cada vez que algo llega a `main`

1. El humano pasa `develop` → `main` (nunca Claude).
2. La CI corre en `main`: `backend`, `c8` (base como Supabase) e `imagen` (contenedor de producción con prueba de humo).
3. **Respaldo** de producción (sección 8) si el cambio trae una migración.
4. **Migrar desde la PC antes del despliegue manual** (spec 018): en una ventana nueva de PowerShell, con la `MIGRATION_DATABASE_URL` del proyecto de producción solo en esa ventana, `uv run alembic upgrade head` y `uv run alembic current` (sección 4); cierra la ventana al terminar. `MIGRATION_DATABASE_URL` **nunca** va en el VPS ni en Coolify.
   - `migrar.yml` sigue en el repositorio sin cambios, pero el camino vigente con el VPS es migrar desde la PC.
   - Alternativa: `migrar.yml` desde GitHub (configuración del entorno `production`):
     - Configuración una sola vez: Settings → Environments → `production` con *Required reviewers* (tú); secreto `MIGRATION_DATABASE_URL`; variable `APP_DB_USER = assetcontrol_app`.
5. **Desplegar** a mano en Coolify la aplicación de producción (sección 6), solo después de migrar y con la CI de `main` en verde.
6. **Comprobar:** `https://app.<dominio>/api/ready` responde `{"status": "ok"}`; entra como admin; en un teléfono abre *Escanear* y confirma que la cámara funciona.

## 8. Respaldo y restauración

**Ensayado en local el 2026-11-30** (spec 018, T9) con PostgreSQL 17.11, en una base preparada como Supabase (igual que el trabajo `c8` de la CI: migrador `postgres` sin superusuario y con `BYPASSRLS`, conexión con `sslmode=require`) y con los comandos de esta sección tal cual, cambiando solo host, puerto, base y contraseñas. Tres restauraciones encadenadas a partir de la base local de desarrollo (la última con el script de comprobación final): filas, huellas, totales congelados, secuencias, RLS y permisos idénticos en las 24 tablas. **Falta repetirlo en Supabase** (8.4).

**Qué entra en el respaldo:** solo los **datos** del esquema `public` (31 tablas desde `0040_tavo_nota` y `alembic_version`). El esquema (tablas, funciones de `acceso`, políticas RLS, disparadores y permisos) no va en el respaldo: lo recrean las migraciones (sección 4); `acceso` no tiene tablas. `--schema=public` deja fuera los esquemas propios de Supabase (`auth`, `storage`, `extensions`, …). Las fotos y los logos tampoco entran (8.5).

**Qué hace falta:** Docker Desktop. Los comandos usan la imagen `postgres:17` para `pg_dump`, `pg_restore` y `psql`; no hay que instalar las herramientas cliente. Su versión mayor debe ser igual o mayor que la de Supabase (la comprobación la muestra en `version_postgres`); si Supabase usa una más nueva, cambia `postgres:17` por esa.

**Con qué rol:** el migrador (`postgres.<ref>` en el pooler). Es dueño de las tablas y tiene `BYPASSRLS`: ve las filas de todos los tenants sin ser superusuario. El rol de la aplicación no sirve: `pg_dump` falla con `permission denied` y la comprobación se niega a seguir (si el RLS le escondiera filas, los conteos saldrían en cero). Ambas cosas están comprobadas.

**Comprobación:** [`scripts/comprobar-respaldo.psql`](../scripts/comprobar-respaldo.psql), de solo lectura (transacción `READ ONLY` que termina en `ROLLBACK`). Muestra la revisión de Alembic, filas y huella md5 por tabla, totales congelados de las sesiones cerradas, secuencias, tablas sin RLS, el riesgo `activo_invalido` por causa (8.3), huella de las políticas RLS, restricciones y disparadores, atributos del rol de la aplicación y de `auth_owner` y `plataforma_owner`, sus pertenencias a otros roles, sus permisos sobre `verificacion` (incluido `TRUNCATE`) y la huella de sus `GRANT` en `public`. Se invoca siempre con `-v ON_ERROR_STOP=1`: si el rol no tiene `BYPASSRLS`, termina con error (código distinto de `0`). Se corre en el origen y en el destino y las dos salidas deben coincidir salvo las líneas de «Conexión».

### 8.1 Respaldo

**Antes y después de cada conteo** (y antes de una migración que borre datos), con la app sin uso. En una ventana nueva de PowerShell:

```powershell
$repo = "<ruta del repo>"
$dir = "C:\Respaldos\AssetControl"
New-Item -ItemType Directory -Force $dir | Out-Null
$nombre = "assetcontrol-$(Get-Date -Format yyyy-MM-dd-HHmm)"
$origen = "host=<pooler> port=5432 dbname=postgres user=postgres.<ref> sslmode=require"
$env:PGPASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Contraseña de postgres' -AsSecureString)).Password

docker run --rm -e PGPASSWORD -v "${repo}\scripts:/scripts:ro" postgres:17 `
  psql -X -v ON_ERROR_STOP=1 -f /scripts/comprobar-respaldo.psql "$origen" |
  Set-Content -Encoding utf8 "$dir\$nombre-antes.txt"
docker run --rm -e PGPASSWORD -v "${dir}:/respaldo" postgres:17 `
  pg_dump --format=custom --data-only --schema=public --no-owner --no-privileges `
  --file "/respaldo/$nombre.dump" "$origen"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path "$dir\$nombre.dump") -or (Get-Item "$dir\$nombre.dump").Length -eq 0) {
  Remove-Item Env:PGPASSWORD
  throw "pg_dump falló o el .dump está vacío: no sigas."
}
docker run --rm -e PGPASSWORD -v "${repo}\scripts:/scripts:ro" postgres:17 `
  psql -X -v ON_ERROR_STOP=1 -f /scripts/comprobar-respaldo.psql "$origen" |
  Set-Content -Encoding utf8 "$dir\$nombre-despues.txt"
Remove-Item Env:PGPASSWORD

Compare-Object (Get-Content "$dir\$nombre-antes.txt") (Get-Content "$dir\$nombre-despues.txt")
```

- `Read-Host -AsSecureString` pide la contraseña sin mostrarla ni dejarla en el historial de PowerShell. `-e PGPASSWORD` sin valor pasa la variable de la ventana al contenedor: la contraseña no queda en la línea de comandos de Docker. Al terminar (incluida la comprobación de fotos de 8.5), cierra la ventana.
- `pg_dump` avisa `there are circular foreign-key constraints on this table: ubicacion`. Es esperado (una ubicación apunta a su padre) y no impide restaurar: la clave foránea se comprueba al final de cada `COPY`, no fila por fila. Se comprobó con ubicaciones padre guardadas después que sus hijas.
- Si `pg_dump` sale con código distinto de `0` o el `.dump` pesa 0 bytes, el bloque se detiene con «pg_dump falló o el .dump está vacío»: no hay respaldo. Revisa el error y repite.
- La comprobación corre con `-v ON_ERROR_STOP=1`: si el rol no tiene `BYPASSRLS`, se detiene con `ERROR:  este rol no tiene BYPASSRLS` (por stderr y con código distinto de `0`) y el `.txt` queda incompleto.
- Si `Compare-Object` no muestra nada, nadie escribió durante el volcado y `-despues.txt` es la referencia del respaldo. Si muestra diferencias (alguien entró y cambiaron `refresh_token` o `limite_tasa`), repite los tres pasos.
- En `-despues.txt`, revisa que `activo_invalido` sea `0`; si no, mira sus causas y 8.3 antes de restaurar.
- **Archivos sensibles:** el `.dump`, los `.txt` de la comprobación (`-antes`, `-despues`, `-restaurado`: conteos, totales e identificadores de sesión), la `-lista.txt`, los `-claves.txt` de 8.5 (claves de fotos y logos) y la carpeta de fotos. Son datos de la clínica: siempre **fuera del repositorio**. Si un `COPY` falla, el error puede incluir la fila completa: no pegues esa salida en issues ni en chats.
- **Cifrado:** en Configuración de Windows › Privacidad y seguridad › **Cifrado del dispositivo**, comprueba que está activado (Windows 11 Home no tiene BitLocker; trae solo esta opción, y no en todos los equipos). Si no aparece o no se puede activar, o si la copia sale del equipo (disco externo, nube), comprime el `.dump`, los `.txt` y las fotos en un `.7z` con **7-Zip** (hay que tenerlo instalado), cifrado **AES-256** con contraseña y «Cifrar nombres de archivo»; guarda esa contraseña en un gestor de contraseñas, nunca junto al archivo. Copia externa en `<ubicación de la copia externa>` (**decisión del humano**, pendiente).
- Por qué solo datos (`--data-only`) y no un volcado completo: `pg_dump` ordena los datos de un volcado solo-datos según las claves foráneas (primero `ubicacion`, después `activo`, `sesion_conteo` antes que sus tablas congeladas). Un volcado completo los ordena por nombre, y al restaurarlo con `--data-only` sobre una base migrada falla (`ubicacion_invalida` al copiar `activo`; comprobado).

### 8.2 Restaurar

Siempre en un **proyecto nuevo y vacío**: nunca en «pruebas» (sección 11) ni encima de la base de producción. En una ventana nueva de PowerShell:

```powershell
$repo = "<ruta del repo>"
$dir = "C:\Respaldos\AssetControl"
$nombre = "assetcontrol-<fecha>"   # el respaldo que se restaura, sin .dump
```

1. **Revisión del respaldo.** La línea que sigue a `COPY public.alembic_version` es la revisión (por ejemplo, `0034_membresia_auditoria`):

   ```powershell
   docker run --rm -v "${dir}:/respaldo" postgres:17 `
     pg_restore --table=alembic_version --file=- "/respaldo/$nombre.dump"
   ```

2. **Prepara el proyecto nuevo** como en la sección 4: `preparar-roles` y `uv run alembic upgrade <revisión del respaldo>` (no `head` si el repositorio ya va por delante; se sube después con la sección 7). **Sin** `create-tenant` y sin abrir la app: las tablas deben quedar vacías, salvo `alembic_version`. Cierra esa ventana.

3. **Restaura** (en la misma ventana del paso 1):

   ```powershell
   $destino = "host=<pooler> port=5432 dbname=postgres user=postgres.<ref-nuevo> sslmode=require"
   docker run --rm -v "${dir}:/respaldo" postgres:17 pg_restore --list "/respaldo/$nombre.dump" |
     Select-String -NotMatch ' alembic_version ' | ForEach-Object Line |
     Set-Content -Encoding ascii "$dir\$nombre-lista.txt"
   $env:PGPASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Contraseña de postgres del proyecto nuevo' -AsSecureString)).Password
   docker run --rm -e PGPASSWORD -v "${dir}:/respaldo" postgres:17 `
     pg_restore --data-only --no-owner --no-privileges --single-transaction --exit-on-error `
     --use-list="/respaldo/$nombre-lista.txt" --dbname "$destino" "/respaldo/$nombre.dump"
   docker run --rm -e PGPASSWORD -v "${repo}\scripts:/scripts:ro" postgres:17 `
     psql -X -v ON_ERROR_STOP=1 -f /scripts/comprobar-respaldo.psql "$destino" |
     Set-Content -Encoding utf8 "$dir\$nombre-restaurado.txt"
   Remove-Item Env:PGPASSWORD

   Compare-Object (Get-Content "$dir\$nombre-despues.txt") (Get-Content "$dir\$nombre-restaurado.txt")
   ```

   - La lista quita los datos de `alembic_version`: el destino ya tiene esa fila (la escribe Alembic) y restaurarla chocaría con su clave primaria. `pg_restore` 17 no permite excluir tablas con `--filter` (responde `exclude filter for "table" is not allowed`); por eso se usa la lista.
   - `--single-transaction --exit-on-error`: si algo falla, no queda nada a medias; corrige y repite sobre la misma base.
   - **No hace falta superusuario**, ni `--disable-triggers`, ni `session_replication_role`. Los disparadores no estorban: los de `sesion_desglose`, `sesion_detalle`, `sesion_empresa` y `sesion_no_encontrado` exigen la sesión cerrada, y `sesion_conteo` se copia antes, con su estado; el resto actúan en `UPDATE`, salvo `activo_ubicacion_valida`, que también actúa en `INSERT` y no estorba mientras `activo_invalido` sea `0` (si no, 8.3). La columna `seq` (identidad) se copia tal cual y las secuencias quedan fijadas con `setval`.

4. **Lista de comprobación** (en `-restaurado.txt` y con el `Compare-Object` anterior):
   - [ ] `Compare-Object` muestra solo las líneas de «Conexión» (rol, base y versión).
   - [ ] Filas y huella iguales en las 24 tablas.
   - [ ] Totales congelados de las sesiones cerradas iguales (id, fecha de corte, cierre y las tres cifras).
   - [ ] Secuencias con `ok = t` (el siguiente `seq` no choca con el máximo guardado).
   - [ ] Tablas sin RLS activa y forzada: solo `alembic_version`.
   - [ ] `huella_restricciones` igual y `disparadores_apagados = 0`.
   - [ ] `activo_invalido` y sus cuatro causas iguales a las del respaldo (lo normal es `0`; si no, ver 8.3).
   - [ ] `politicas` y `huella_politicas` iguales (las políticas RLS no cambiaron: tabla, nombre, tipo, roles, orden y condiciones).
   - [ ] `permisos_tabla`, `huella_permisos_tabla`, `permisos_columna` y `huella_permisos_columna` iguales (el rol de la aplicación tiene los mismos `GRANT`, ni más ni menos).
   - [ ] Rol de la aplicación con `existe = t` y lo demás en `f` (sin `SUPERUSER`, `BYPASSRLS`, `CREATEROLE` ni `CREATEDB`; sin `UPDATE`, `DELETE` ni `TRUNCATE` sobre `verificacion`). Si sale `existe = f`, el rol no existe con ese nombre: para (falta `preparar-roles` o se pasó otro `app_user`).
   - [ ] Atributos: las tres filas (aplicación, `auth_owner`, `plataforma_owner`) con `existe = t` y `super`, `bypassrls`, `createrole` y `createdb` en `f`; `login` en `t` solo en la aplicación.
   - [ ] «Roles de los que es miembro el rol de la aplicación» vacío (si es miembro de otro rol, heredaría sus permisos).
   - [ ] Un `UPDATE` de una verificación con el rol de la aplicación se rechaza (dentro de una transacción que se deshace):

     ```powershell
     $env:PGPASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Contraseña de assetcontrol_app del proyecto nuevo' -AsSecureString)).Password
     "BEGIN; UPDATE public.verificacion SET nota = 'ensayo'; ROLLBACK;" |
       docker run --rm -i -e PGPASSWORD postgres:17 psql -X `
       "host=<pooler> port=5432 dbname=postgres user=assetcontrol_app.<ref-nuevo> sslmode=require"
     Remove-Item Env:PGPASSWORD
     ```

     Debe responder `ERROR:  permission denied for table verificacion`. El migrador, como dueño de la tabla, sí podría modificarla: la inmutabilidad depende de los permisos del rol de la aplicación, no de un disparador.

### 8.3 Si la restauración falla

- **`ubicacion_invalida` al copiar `activo`:** `activo_invalido` del respaldo es mayor que `0`. El disparador `activo_ubicacion_valida` rechaza esas filas. La comprobación separa las causas:
  - `baja_en_ubicacion_inactiva`: activos dados de baja en una ubicación desactivada. Es legítimo (desactivar una ubicación no mueve los activos dados de baja, spec 004 D2).
  - `vigente_en_ubicacion_inactiva`: activos `activo` o `en_reparacion` en una ubicación desactivada. Puede pasar al reactivar un activo dado de baja que estaba en ella (`backend/app/activos/cambios.py`, `cambiar_estado`).
  - `en_sede` y `ubicacion_inexistente`: no deberían existir.

  **El paso alternativo de abajo solo se usa si `en_sede = 0` y `ubicacion_inexistente = 0`** (todo `activo_invalido` viene de `baja_en_ubicacion_inactiva` o `vigente_en_ubicacion_inactiva`). Si hay activos en una sede o con una ubicación inexistente, **para y pregunta**: no restaures apagando el disparador. El dueño de la tabla (el migrador, sin superusuario) puede apagar **solo ese disparador** dentro de la misma transacción de la restauración; si algo falla, el disparador sigue encendido:

  ```powershell
  docker run --rm -v "${dir}:/respaldo" postgres:17 `
    pg_restore --data-only --no-owner --no-privileges --use-list="/respaldo/$nombre-lista.txt" `
    --file="/respaldo/$nombre-datos.sql" "/respaldo/$nombre.dump"
  $env:PGPASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Contraseña de postgres del proyecto nuevo' -AsSecureString)).Password
  docker run --rm -e PGPASSWORD -v "${dir}:/respaldo" postgres:17 `
    psql -X -q -v ON_ERROR_STOP=1 --single-transaction `
    -c "ALTER TABLE public.activo DISABLE TRIGGER activo_ubicacion_valida" `
    -f "/respaldo/$nombre-datos.sql" `
    -c "ALTER TABLE public.activo ENABLE TRIGGER activo_ubicacion_valida" `
    "$destino"
  Remove-Item Env:PGPASSWORD
  Remove-Item "$dir\$nombre-datos.sql"
  ```

  Después, la comprobación del paso 4 (con `disparadores_apagados = 0`). `-datos.sql` lleva los datos en texto plano: se borra al terminar. Ensayado en local con 4 activos en una ubicación desactivada: la restauración normal falló sin dejar nada y esta terminó con las salidas idénticas.
- **`--disable-triggers` o `SET session_replication_role = replica`:** exigen superusuario. Con el migrador fallan (`permission denied: "RI_ConstraintTrigger_…" is a system trigger`). No hacen falta.
- **`duplicate key` en `alembic_version`:** faltó `--use-list`. **En otra tabla:** el destino no estaba vacío (se corrió `create-tenant` o se abrió la app). Usa un proyecto nuevo.
- **`permission denied` al volcar o «este rol no tiene BYPASSRLS»:** la conexión no usa el migrador.

### 8.4 En Supabase: qué cambia y qué confirmar

Lo anterior se ensayó en local. En Supabase cambian la conexión (`<pooler>`, puerto 5432 en **modo sesión**; usuario `postgres.<ref>` o `assetcontrol_app.<ref>`; base `postgres`; `sslmode=require`) y el certificado real del pooler. Al repetirlo, confirma:

1. **Versión:** `version_postgres` en `-antes.txt`. Si es mayor que 17, cambia la imagen `postgres:17` por esa versión.
2. **`BYPASSRLS` del migrador:** la comprobación corre hasta el final (si no, se detiene con «este rol no tiene BYPASSRLS»). Hoy Supabase le da `BYPASSRLS` a `postgres`; si algún día no, para y pregunta.
3. **Solo datos de AssetControl:** `pg_restore --list` del respaldo muestra solo `TABLE DATA public …` (25 tablas) y dos `SEQUENCE SET` (`activo_evento_seq_seq`, `verificacion_seq_seq`), nada de `auth` ni `storage`.
4. **Dónde restaurar:** el plan Free admite **dos proyectos activos** y ya están «pruebas» y producción. Para el ensayo con datos reales, el humano decide entre pausar «pruebas» mientras dura un tercer proyecto (y borrarlo al terminar: tiene datos de la clínica), o restaurar en un PostgreSQL local desechable (Docker) y borrarlo al terminar. Nunca restaurar en «pruebas». El PostgreSQL desechable se prepara como Supabase igual que el trabajo `c8` de la CI (`.github/workflows/ci-backend.yml`: superusuario del proveedor aparte; migrador `postgres` sin superusuario y con `BYPASSRLS`; después `preparar-roles` y `alembic upgrade`). Borrarlo incluye su volumen: `docker rm -f -v <contenedor>` (o `docker volume rm <volumen>` si se creó con un volumen con nombre); si no, los datos de la clínica quedan en el disco.
5. **Certificado:** confirma `sslmode=verify-full` con el certificado CA del proyecto (se descarga del panel de Supabase): móntalo en el contenedor con `-v "<carpeta del certificado>:/certs:ro"` y usa en la conexión `sslmode=verify-full sslrootcert=/certs/<ca>.crt`. Si el pooler no lo admite, anótalo aquí y sigue con `require`.
6. **No desplegar la app contra el proyecto de ensayo:** solo sirve para restaurar y comprobar, y se borra al terminar.
7. **Resultado:** la lista del paso 4 de 8.2 completa y `Compare-Object` solo con las líneas de «Conexión». Anota aquí la fecha y la revisión ensayadas (sin datos).

> En una recuperación tras un incidente de seguridad, decidir si se revocan todos los refresh tokens, invitaciones pendientes y recuperaciones de contraseña (pendiente de decisión del humano).

### 8.5 Fotos y logos

El respaldo de la base no incluye las imágenes. Para guardarlas, descarga el bucket `fotos` desde el panel de Supabase (o con cualquier cliente S3 y las mismas llaves) junto con el respaldo de la base, por ejemplo en `C:\Respaldos\AssetControl\fotos-<fecha>`.

**Comprobar que la base apunta a archivos que existen** (en el respaldo descargado o, tras restaurar el bucket, en el nuevo). Cada foto vigente tiene dos archivos (`<tenant>/<foto>.jpg` y `<tenant>/<foto>_mini.jpg`); las retiradas ya no tienen archivo. Los logos (`<tenant>/<logo>.png`) se conservan todos. En la misma ventana de 8.1 (usa `$origen`, `$dir` y `$nombre`):

```powershell
$fotos = "C:\Respaldos\AssetControl\fotos-<fecha>"
$env:PGPASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Contraseña de postgres' -AsSecureString)).Password
"SELECT clave FROM public.foto WHERE retirada_en IS NULL UNION ALL SELECT replace(clave, '.jpg', '_mini.jpg') FROM public.foto WHERE retirada_en IS NULL UNION ALL SELECT clave FROM public.empresa_logo ORDER BY 1;" |
  docker run --rm -i -e PGPASSWORD postgres:17 psql -X -tA -v ON_ERROR_STOP=1 "$origen" |
  Set-Content -Encoding ascii "$dir\$nombre-claves.txt"
Remove-Item Env:PGPASSWORD
$faltan = @(Get-Content "$dir\$nombre-claves.txt" | Where-Object { $_ -and -not (Test-Path -LiteralPath (Join-Path $fotos $_)) })
"Claves: $((Get-Content "$dir\$nombre-claves.txt").Count); sin archivo: $($faltan.Count)"
$faltan
```

`sin archivo` debe ser `0`; si no, la lista muestra las claves sin archivo. Ensayado en local contra el almacén en carpeta (`backend/.almacen`): 4 claves, 0 sin archivo; contra una carpeta equivocada, 4 sin archivo. La descarga del bucket desde Supabase no se ensayó.

Los **soportes de mantenimiento** (spec 031) están en el mismo bucket, en `<tenant>/soportes/`, y tampoco van en el respaldo de la base. Si el bucket limita los tipos de archivo, permite `application/pdf`, `image/jpeg` e `image/png`.

### 8.6 Copias automáticas de la aplicación (spec 030)

Además del respaldo de 8.1, la aplicación guarda sola una copia diaria de cada empresa. El admin las ve, las descarga y las configura en *Ajustes › Copias de seguridad*.

- **Dónde quedan:** en el bucket de las fotos, en `<tenant>/copias/`. Eso no protege de perder la cuenta de Supabase. Para guardarlas en otro proveedor (Cloudflare R2, Backblaze B2, AWS S3), crea un bucket **privado** y define las cinco `COPIAS_S3_*` como secretos de la plataforma. Las copias hechas antes del cambio se quedan en el bucket anterior y la pantalla ya no las puede descargar: baja la última antes de cambiar.
- **Si el bucket limita los tipos de archivo,** permite `application/zip`.
- **Si falla:** el registro dice `Falló la copia automática` con el tipo del error, se reintenta cada 10 minutos y la pantalla avisa cuando pasa más de un día de atraso.

**Restaurar** en un proyecto nuevo y vacío:

1. Prepara los roles y migra a **la versión de la copia**, no a `head`. La versión está en `revision`, dentro de `manifiesto.json`: `uv run alembic upgrade <revision>`.
2. Con la `MIGRATION_DATABASE_URL` del proyecto nuevo solo en esa ventana: `uv run flask --app app restaurar-copia <archivo.zip>`. Es todo o nada y se niega si la base ya tiene empresas.
3. `uv run alembic upgrade head`, si la copia era de una versión anterior.
4. Copia el bucket de las fotos (8.5): la copia solo trae sus claves.
5. Cada persona entra con «Olvidé mi contraseña». Las cuentas de la consola de plataforma no van en la copia: créalas con `crear-desarrollador`.

Ensayado en las pruebas automáticas contra PostgreSQL local. **Falta ensayarlo en Supabase.**

### 8.7 Asistente con IA (spec 033, opcional)

Es una segunda aplicación en Coolify, construida con `agente/Dockerfile` y contexto `agente/`. Se despliega primero en «pruebas».

**Ensayado en local el 2026-12-23:** los pasos de la imagen (`npm ci --omit=dev` y Node 24) arrancan el servicio, que escucha en todas las interfaces y responde `GET /agente/estado`, lo mismo que usa el `HEALTHCHECK`. La imagen no se construyó con Docker, porque el entorno no llega a Docker Hub. Falta el despliegue real.

1. **Nueva aplicación** en el proyecto de «pruebas»: el mismo repositorio, rama `develop`, tipo de construcción **Dockerfile**, directorio base `/agente` y Dockerfile `/Dockerfile`. Puerto expuesto: `5100`.
2. **Dominio:** el de la web de ese entorno, con la ruta, por ejemplo `https://pruebas.<dominio>/agente`. El servicio espera la ruta completa (`/agente/estado`, `/agente/mensajes`): si aparece la opción de quitar el prefijo (*Strip prefix*), **desactívala**. Traefik da prioridad a la regla con ruta, así que `/agente` va al asistente y el resto sigue yendo a la web.
3. **Variables:**

   | Variable | Valor en «pruebas» |
   |---|---|
   | `ASSETCONTROL_API` | `https://pruebas.<dominio>/api` |
   | `MODELO` | `grok-4.3` |
   | `MODELO_URL` | `https://api.grok.com/v1` |
   | `MAX_DIARIO_PERSONA` | `60` |
   | `MAX_DIARIO_TOTAL` | `200` |
   | `XAI_API_KEY` | la llave de console.x.ai, marcada como **secreta**; la pone el humano |

   El asistente consulta la API con el token de la persona que pregunta: no necesita ninguna credencial de la base ni de Flask.
4. **Despliegue automático** en cada push a `develop`, igual que la web de «pruebas».
5. **Límite de gasto** en console.x.ai: los topes del servicio viven en memoria y vuelven a cero al reiniciarse.
6. **Comprobar:**
   - `https://pruebas.<dominio>/agente/estado` responde `{"disponible":true}`. Si dice `false`, falta la llave.
   - Al recargar la web aparece el botón de Tavo arriba. Usa solo datos ficticios: «pruebas» no tiene datos de la clínica.
   - En los registros del servicio salen las herramientas usadas, los tokens y los milisegundos de cada respuesta, nunca el texto.

Para apagarlo, borra `XAI_API_KEY` y vuelve a desplegar: el botón desaparece. Antes de encenderlo en producción, la empresa debe aprobar que las preguntas y los datos de sus activos pasen por el proveedor.

### 8.8 Tavo por WhatsApp (spec 035, opcional)

Usa el mismo servicio de Tavo de 8.7. Se prueba primero en «pruebas», con el número de prueba que da Meta. **Falta ensayarlo con una app de Meta real.**

**Lo hace el humano en Meta** (las cuentas y los secretos no pasan por el asistente):

1. En [Meta for Developers](https://developers.facebook.com/), crea una app de tipo «Empresa» y agrégale el producto **WhatsApp**. Meta crea o pide una cuenta de WhatsApp Business.
2. En WhatsApp › **Configuración de la API** quedan el número de prueba y su **identificador** (`WHATSAPP_PHONE_NUMBER_ID`). Agrega ahí los teléfonos que van a probar: el número de prueba solo escribe a esos.
3. Crea un **usuario del sistema** en la configuración del negocio, dale acceso a la app y a la cuenta de WhatsApp, y genera un **token permanente** con los permisos `whatsapp_business_messaging` y `whatsapp_business_management` (`WHATSAPP_TOKEN`). El token temporal de la página de la API vence en un día.
4. En Configuración de la app › Básica copia la **clave secreta de la app** (`WHATSAPP_APP_SECRET`).
5. Inventa un texto largo para `WHATSAPP_VERIFY_TOKEN` y otro de 32 caracteres o más para `AGENTE_SECRETO` (por ejemplo con `openssl rand -hex 32`).

**Variables en Coolify:**

| Aplicación | Variable | Valor |
|---|---|---|
| Web/API (Flask) | `WHATSAPP_EMPRESA` | el id de la empresa (consola de plataforma › Empresas) |
| Web/API (Flask) | `WHATSAPP_NUMERO` | el número de Tavo, solo dígitos con indicativo |
| Web/API (Flask) | `AGENTE_SECRETO` | **secreta**; la misma en las dos aplicaciones |
| Tavo | `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET` | **secretas** |
| Tavo | `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` | las del paso 2 y 5 |
| Tavo | `AGENTE_SECRETO` | **secreta**; la misma de Flask |

Vuelve a desplegar las dos. Antes, aplica la migración `0041_whatsapp_vinculo` en esa base.

**Webhook:** en WhatsApp › Configuración, **URL de devolución de llamada** `https://pruebas.<dominio>/agente/whatsapp` y **token de verificación** el de `WHATSAPP_VERIFY_TOKEN`. Al guardar, Meta llama a la URL y debe aceptarla. Luego suscribe el campo **messages**.

**Comprobar:**
- En la web, el menú de tu cuenta muestra «Tavo en WhatsApp». «Vincular mi WhatsApp» da un código y «Abrir WhatsApp» abre el chat con el mensaje escrito; al enviarlo, Tavo responde que quedó vinculado y la ventana lo muestra.
- Pregúntale algo, pídele «genera un reporte en Excel» y pulsa «Descargar»: llega el archivo. Pídele un cambio y pulsa «Confirmar»: el cambio se ve en la web.
- En los registros del servicio salen los turnos con `canal: whatsapp`, nunca el número ni el texto.

Para producción, Meta exige un número propio verificado y la verificación del negocio. Antes, la empresa debe aprobar que los mensajes pasen por Meta y por el proveedor del modelo.

## 9. Rotación de secretos

- **`SECRET_KEY`:** cámbiala en la plataforma y vuelve a desplegar. Todas las sesiones se cierran y cada persona vuelve a entrar. Los WhatsApp vinculados con Tavo (spec 035) dejan de reconocerse: cada persona los vuelve a vincular.
- **`AGENTE_SECRETO`:** cámbialo a la vez en Flask y en Tavo y despliega los dos.
- **Contraseña de la app:** genera una nueva, ejecuta `uv run flask --app app preparar-roles` con la nueva `APP_DB_PASSWORD` (sección 4), actualiza `DATABASE_URL` en la plataforma y vuelve a desplegar.
- **Contraseña de `postgres`:** cámbiala en cada proyecto de Supabase y actualiza el secreto `MIGRATION_DATABASE_URL` del entorno `production` en GitHub (`migrar.yml`) y tu gestor de contraseñas. Nunca en el VPS ni en Coolify.

## 10. Volver atrás

- **Código:** vuelve a desplegar la versión anterior de la imagen o del commit en la plataforma.
- **Base:** primero intenta corregir hacia adelante (una migración nueva). `alembic downgrade <revisión>` solo si la migración no borra datos (las de tablas nuevas sí los borran al bajar: `0011` elimina los informes congelados). Haz un respaldo justo antes.

## 11. Qué no hacer

- No habilitar `PLATAFORMA_HABILITADA` en un entorno expuesto sin restringir `/plataforma` por red (sección 5.2).
- No usar las claves `anon` ni `service_role` de Supabase, ni Supabase Auth ni Storage público.
- No poner `MIGRATION_DATABASE_URL` en la plataforma ni en `.env` del servidor.
- No desplegar con `ENVIRONMENT=development` ni con `sslmode=disable`, `allow` o `prefer` (la app se niega a arrancar). Con `development` la app aceptaría además el buzón en carpeta y una `URL_PUBLICA` con `http`.
- No activar en el proveedor de correo la reescritura de enlaces ni el seguimiento de clics, ni subir `log_statement` de la base de `none` (tampoco a `ddl` ni `mod`).
- No publicar `.claude/`, `.cursor/`, `AGENTS.md`, `CLAUDE.md` ni `MEMORY.md` (la imagen no los copia).

**En el VPS (spec 018):**

- No poner `MIGRATION_DATABASE_URL` ni la contraseña de `postgres` en el VPS ni en Coolify: se migra desde la PC (sección 7).
- No instalar Caddy ni nginx propios: TLS y enrutado son del Traefik de Coolify.
- No tocar la otra aplicación del VPS ni la configuración global de Traefik más de lo necesario; tras cada cambio, comprobar que sigue respondiendo.
- No poner datos reales en «pruebas» ni restaurar en él un respaldo de producción.
- No activar el despliegue automático en producción: se despliega a mano, después de migrar.
- No publicar el panel de Coolify (`:8000`) ni el dashboard de Traefik (`:8080`) hacia fuera, ni volver a permitir SSH con contraseña o como `root`.
- No escribir en el repositorio el dominio real, la IP del VPS, usuarios ni contraseñas: se usan los marcadores `<dominio>`, `<IP-del-VPS>` y `<panel>.<dominio>`.
- No usar `StripPrefix /api` en Traefik ni la variable `SCRIPT_NAME` en gunicorn: el contenedor monta la API en `/api` (`backend/app/wsgi.py`) y decide las cabeceras de T1 por la ruta completa (`PATH_INFO`); quitar o mover el prefijo rompe la API o deja páginas sensibles sin `no-store`.
- No agregar en Coolify un middleware de caché: las páginas sensibles deben llegar con `Cache-Control: no-store` tal como las responde el contenedor.
- Si se activa el access log de Traefik: desde T10 registra el `Referer` con solo el origen (no sensible); la consulta de `/api/...` puede quedar registrada, igual que antes.
