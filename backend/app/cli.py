"""Comandos del operador (spec 002, T5; R6; plan.md §2.3).

``flask purgar-limite-tasa`` (T10, Q10) borra las ventanas de ``limite_tasa`` de
más de un día, con el mismo rol migrador y las mismas reglas de entorno y errores.

``flask create-tenant <nombre> <email>`` crea un ``tenant`` y la primera
invitación ``admin`` (24 h, ``creada_por`` NULL; Q3, Q17):

- Genera el token (``new_token``), calcula ``clave = sha256(token)`` en hex
  (``token_key``) y solo envía la clave a ``acceso.crear_tenant``, que en una
  transacción crea el tenant y la invitación y guarda ``sha256(clave)`` (I1). No
  hace ``INSERT`` directo ni fija el tenant: el migrador no tiene política bajo
  ``FORCE RLS``.
- Se conecta con el rol migrador de ``MIGRATION_DATABASE_URL`` (solo por entorno,
  Q5): el comando no acepta URL, contraseña ni rol por argumentos, y falla si esa
  URL usa el mismo rol que ``DATABASE_URL``. El servicio ``api`` no recibe esa
  variable (README), así que ahí no corre.
- Muestra el enlace ``/invitacion#<token>`` (Q13) una sola vez por la salida
  estándar, después de confirmar la transacción. No lo guarda ni lo registra en
  logs; un error de base se informa solo con su tipo y ``sqlstate`` (el mensaje de
  PostgreSQL podría traer valores de fila).

``flask preparar-roles`` (spec 010b, T4; C8) crea o reafirma el rol de la aplicación,
``auth_owner`` y ``plataforma_owner`` (spec 017) en un PostgreSQL administrado donde el
migrador no es superusuario (Supabase), con el usuario y la contraseña solo por entorno
(``APP_DB_USER``, ``APP_DB_PASSWORD``) y la contraseña enviada como verificador SCRAM
(``app.roles``).

``flask sembrar-demo <email>`` (solo development/test) siembra categorías sugeridas,
ubicaciones de prueba y activos sintéticos ``DEMO-*`` en la empresa del admin
indicado. Idempotente. No corre en production/staging ni usa datos de la clínica.

``flask sembrar-contador <email>`` (solo development/test) crea un contador sintético
en esa empresa por invitación de dominio. Idempotente. Muestra el correo y la
contraseña de siembra una vez por la salida estándar.

Cuentas de desarrollador de la consola de plataforma (spec 017, T1; R7–R10; plan.md
§2.4): ``flask crear-desarrollador <email>``, ``flask restablecer-desarrollador <email>`` y
``flask desactivar-desarrollador <email> [--reactivar]``.

- Crear pide el **nombre** (``click.prompt``) y la **contraseña** sin eco y con
  confirmación; restablecer pide solo la contraseña. Con ``--password-stdin`` la contraseña
  es la siguiente línea de la entrada estándar (en crear, después de la línea del nombre),
  sin confirmación. Nunca por argumento ni por variable de entorno.
- La política (14–128 y lista de comunes) y el hash Argon2id se calculan **en el
  comando** (``app.plataforma.credenciales``): a la base solo llega el hash.
- Mismo rol migrador y mismas reglas que ``create-tenant`` (``MIGRATION_DATABASE_URL``,
  falla si es el rol de ``DATABASE_URL``); llaman a ``acceso.crear_desarrollador``,
  ``acceso.restablecer_desarrollador`` o ``acceso.cambiar_estado_desarrollador``, que
  auditan con ``desarrollador_id`` nulo.
- No imprimen ni registran la contraseña, el hash ni el correo; un error de base se
  informa con tipo y ``sqlstate``; un correo inexistente da un mensaje genérico.
"""

import os
import sys
from pathlib import Path

import click
import psycopg
from flask import Flask, current_app
from flask.cli import with_appcontext
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import NullPool

from app import conexiones, roles
from app.auth.credentials import PasswordPolicyError, new_token, token_key
from app.config import (
    LOCAL_ENVIRONMENTS,
    InvalidDatabaseUrlError,
    MissingConfigError,
    SameDatabaseRoleError,
    get_config,
    load_migration_url,
)
from app.copias import archivo as copia_archivo
from app.invitaciones.service import normalize_invitation_email
from app.nombres import NOMBRE_MAX_LENGTH, normalize_display_name
from app.plataforma.credenciales import hash_developer_password
from app.sembrar import (
    CONTADOR_CLAVE_LOCAL,
    SembrarError,
    sembrar_contador,
    sembrar_demo,
)

INVITATION_LINK_PREFIX = "/invitacion#"
CONNECT_TIMEOUT_SECONDS = 5
_CREAR_TENANT = text("select acceso.crear_tenant(:nombre, :email, :clave)")


def _database_error_summary(exc: BaseException) -> str:
    """Tipo y ``sqlstate``; nunca el mensaje, el SQL ni los parámetros."""
    orig = exc if isinstance(exc, psycopg.Error) else getattr(exc, "orig", None)
    sqlstate = getattr(orig, "sqlstate", None) or "desconocido"
    return f"{type(exc).__name__}, sqlstate {sqlstate}"


@click.command("create-tenant")
@click.argument("nombre")
@click.argument("email")
def create_tenant_command(nombre: str, email: str) -> None:
    """Crea un tenant y la invitación de su primer admin (24 h).

    Usa el rol migrador de MIGRATION_DATABASE_URL (solo por entorno) y muestra el
    enlace de la invitación una sola vez.
    """
    # Cambio H-3: mismo normalizador que el nombre de usuario (la web muestra ambos).
    normalized_nombre = normalize_display_name(nombre)
    if normalized_nombre is None:
        raise click.ClickException(
            f"El nombre del tenant no es válido: de 1 a {NOMBRE_MAX_LENGTH} caracteres, con "
            "letras o números y sin caracteres invisibles o de control."
        )
    nombre = normalized_nombre
    # Mismo normalizador que la API (N1/H3 de T9): su salida cumple el CHECK de la base.
    normalized_email = normalize_invitation_email(email)
    if normalized_email is None:
        raise click.ClickException("El email del primer admin no es válido.")

    config_error: str | None = None
    try:
        url = load_migration_url()
    except (MissingConfigError, SameDatabaseRoleError, InvalidDatabaseUrlError) as exc:
        # Los mensajes nombran la variable, nunca su valor.
        config_error = str(exc)
    if config_error is not None:
        raise click.ClickException(config_error)

    token = new_token()
    engine = create_engine(
        url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )
    failure: str | None = None
    tenant_id = None
    try:
        with engine.begin() as conn:
            tenant_id = conn.scalar(
                _CREAR_TENANT,
                {"nombre": nombre, "email": normalized_email, "clave": token_key(token)},
            )
    except (SQLAlchemyError, psycopg.Error) as exc:
        failure = _database_error_summary(exc)
    finally:
        engine.dispose()
    if failure is not None:
        # Fuera del except: sin causa ni contexto que arrastren SQL o valores.
        raise click.ClickException(f"No se pudo crear el tenant ({failure}).")

    click.echo(f"Tenant creado: {tenant_id}")
    click.echo(
        "Enlace de invitación del primer admin (vence en 24 h). Se muestra una sola vez "
        "y no se guarda: antepón la dirección de la web y compártelo solo con esa persona."
    )
    click.echo(f"{INVITATION_LINK_PREFIX}{token}")


# Misma condición que las políticas de purga de 0005: nunca una ventana vigente.
_PURGAR_LIMITE_TASA = text(
    "delete from limite_tasa where ventana_inicio < now() - interval '1 day'"
)


@click.command("purgar-limite-tasa")
def purge_rate_limit_command() -> None:
    """Borra las ventanas de límite de tasa de más de un día (T10, Q10, R5).

    Lo ejecuta el operador con el rol migrador de MIGRATION_DATABASE_URL (solo por
    entorno): es el único rol con DELETE en limite_tasa. No acepta argumentos.
    """
    config_error: str | None = None
    try:
        url = load_migration_url()
    except (MissingConfigError, SameDatabaseRoleError, InvalidDatabaseUrlError) as exc:
        config_error = str(exc)
    if config_error is not None:
        raise click.ClickException(config_error)

    engine = create_engine(
        url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )
    failure: str | None = None
    deleted = 0
    try:
        with engine.begin() as conn:
            deleted = conn.execute(_PURGAR_LIMITE_TASA).rowcount
    except (SQLAlchemyError, psycopg.Error) as exc:
        failure = _database_error_summary(exc)
    finally:
        engine.dispose()
    if failure is not None:
        raise click.ClickException(f"No se pudo purgar limite_tasa ({failure}).")
    click.echo(f"Ventanas de límite de tasa purgadas (más de un día): {deleted}")


@click.command("preparar-roles")
def preparar_roles_command() -> None:
    """Crea o reafirma el rol de la aplicación y auth_owner (Supabase u otro administrado).

    Usa el rol migrador de MIGRATION_DATABASE_URL y lee APP_DB_USER y APP_DB_PASSWORD
    solo del entorno. La contraseña viaja como verificador SCRAM, nunca en claro.
    """
    config_error: str | None = None
    try:
        url = load_migration_url()
    except (MissingConfigError, SameDatabaseRoleError, InvalidDatabaseUrlError) as exc:
        config_error = str(exc)
    if config_error is not None:
        raise click.ClickException(config_error)
    app_user = (os.environ.get("APP_DB_USER") or "").strip()
    contrasena = os.environ.get("APP_DB_PASSWORD") or ""
    if not app_user or not contrasena:
        raise click.ClickException("Faltan APP_DB_USER o APP_DB_PASSWORD en el entorno.")
    conninfo = make_url(url).set(drivername="postgresql").render_as_string(hide_password=False)
    failure: str | None = None
    try:
        resultado = roles.preparar(conninfo, app_user, contrasena)
    except roles.ErrorRoles as exc:
        failure = str(exc)
    except psycopg.Error as exc:
        failure = f"error de base ({_database_error_summary(exc)})"
    if failure is not None:
        raise click.ClickException(f"No se pudieron preparar los roles: {failure}")
    estado = "creado" if resultado.creado else "actualizado"
    click.echo(
        f"Rol de la aplicación {estado}, auth_owner y plataforma_owner listos; "
        f"membresías revocadas: {resultado.revocadas}; conservadas (solo ADMIN del creador): "
        f"{resultado.conservadas}."
    )


@click.command("revisar-conexiones")
def revisar_conexiones_command() -> None:
    """Prueba cada conexión de base del entorno y dice si está bien (sin mostrar valores)."""
    filas = conexiones.revisar()
    click.echo(f"Migraciones del repo: {conexiones.revision_del_repo()}")
    for f in filas:
        if not f.configurada:
            click.echo(f"  ·  {f.variable}: no configurada")
            continue
        marca = "OK " if f.ok else "MAL"
        detalle = (
            f"rol {f.rol}, base {f.base}, TLS {'sí' if f.tls else 'no'}, migración {f.revision}"
            if f.rol
            else ""
        )
        click.echo(f"  {marca} {f.variable}: {f.motivo}" + (f" ({detalle})" if detalle else ""))
    if any(f.configurada and not f.ok for f in filas):
        raise SystemExit(1)


# --- Cuentas de desarrollador (spec 017, T1) ------------------------------------------

_CREAR_DESARROLLADOR = text("select acceso.crear_desarrollador(:email, :nombre, :hash)")
_RESTABLECER_DESARROLLADOR = text("select acceso.restablecer_desarrollador(:email, :hash)")
_CAMBIAR_ESTADO_DESARROLLADOR = text("select acceso.cambiar_estado_desarrollador(:email, :activo)")
UNIQUE_VIOLATION = "23505"
NO_DATA_FOUND = "P0002"
_STDIN_HELP = "Lee la contraseña de la siguiente línea de la entrada estándar (sin confirmación)."
_DESARROLLADOR_GENERICO = "No se pudo completar la operación: revisa el correo del desarrollador."


class _DatabaseFailure(Exception):
    """Fallo de base resumido: solo tipo y ``sqlstate``, nunca mensaje ni parámetros."""

    def __init__(self, summary: str, sqlstate: str | None) -> None:
        self.summary = summary
        self.sqlstate = sqlstate
        super().__init__(summary)


def _developer_email(email: str) -> str:
    # Mismo normalizador que el resto de correos: su salida cumple el CHECK de la base.
    normalized = normalize_invitation_email(email)
    if normalized is None:
        raise click.ClickException("El correo del desarrollador no es válido.")
    return normalized


def _read_developer_password(password_stdin: bool) -> str:
    """Contraseña sin eco y con confirmación, o una línea de la entrada estándar."""
    if password_stdin:
        line = sys.stdin.readline()
        password = line.removesuffix("\n").removesuffix("\r")
        if not password:
            raise click.ClickException(
                "No se recibió la contraseña por la entrada estándar (--password-stdin)."
            )
        return password
    return click.prompt(
        "Contraseña",
        hide_input=True,
        confirmation_prompt="Repite la contraseña",
        show_default=False,
    )


def _developer_hash(password: str) -> str:
    failure: str | None = None
    try:
        return hash_developer_password(password)
    except PasswordPolicyError as exc:
        # El mensaje de la política nunca incluye la contraseña.
        failure = str(exc)
    raise click.ClickException(failure)


def _call_as_migrator(statement, params: dict) -> object:
    """Ejecuta una función ``acceso.*`` con el rol migrador, en una transacción."""
    config_error: str | None = None
    try:
        url = load_migration_url()
    except (MissingConfigError, SameDatabaseRoleError, InvalidDatabaseUrlError) as exc:
        # Los mensajes nombran la variable, nunca su valor.
        config_error = str(exc)
    if config_error is not None:
        raise click.ClickException(config_error)
    engine = create_engine(
        url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )
    failure: _DatabaseFailure | None = None
    result = None
    try:
        with engine.begin() as conn:
            result = conn.scalar(statement, params)
    except (SQLAlchemyError, psycopg.Error) as exc:
        orig = exc if isinstance(exc, psycopg.Error) else getattr(exc, "orig", None)
        failure = _DatabaseFailure(_database_error_summary(exc), getattr(orig, "sqlstate", None))
    finally:
        engine.dispose()
    if failure is not None:
        # Fuera del except: sin causa ni contexto que arrastren SQL o valores.
        raise failure
    return result


@click.command("crear-desarrollador")
@click.argument("email")
@click.option("--password-stdin", "password_stdin", is_flag=True, help=_STDIN_HELP)
def crear_desarrollador_command(email: str, password_stdin: bool) -> None:
    """Crea una cuenta de desarrollador de la consola de plataforma.

    Pide el nombre y la contraseña (sin eco, con confirmación) o lee la contraseña de la
    entrada estándar con --password-stdin. Usa el rol migrador de MIGRATION_DATABASE_URL.
    """
    normalized_email = _developer_email(email)
    nombre = normalize_display_name(click.prompt("Nombre"))
    if nombre is None:
        raise click.ClickException(
            f"El nombre no es válido: de 1 a {NOMBRE_MAX_LENGTH} caracteres, con letras o "
            "números y sin caracteres invisibles o de control."
        )
    password_hash = _developer_hash(_read_developer_password(password_stdin))
    message: str | None = None
    try:
        desarrollador_id = _call_as_migrator(
            _CREAR_DESARROLLADOR,
            {"email": normalized_email, "nombre": nombre, "hash": password_hash},
        )
    except _DatabaseFailure as exc:
        if exc.sqlstate == UNIQUE_VIOLATION:
            message = "Ya existe un desarrollador con ese correo."
        else:
            message = f"No se pudo crear el desarrollador ({exc.summary})."
    if message is not None:
        raise click.ClickException(message)
    click.echo(f"Desarrollador creado: {desarrollador_id}")


@click.command("restablecer-desarrollador")
@click.argument("email")
@click.option("--password-stdin", "password_stdin", is_flag=True, help=_STDIN_HELP)
def restablecer_desarrollador_command(email: str, password_stdin: bool) -> None:
    """Fija una contraseña nueva a un desarrollador y cierra todas sus sesiones.

    Pide la contraseña (sin eco, con confirmación) o la lee de la entrada estándar con
    --password-stdin. Usa el rol migrador de MIGRATION_DATABASE_URL.
    """
    normalized_email = _developer_email(email)
    password_hash = _developer_hash(_read_developer_password(password_stdin))
    message: str | None = None
    try:
        _call_as_migrator(
            _RESTABLECER_DESARROLLADOR, {"email": normalized_email, "hash": password_hash}
        )
    except _DatabaseFailure as exc:
        if exc.sqlstate == NO_DATA_FOUND:
            message = _DESARROLLADOR_GENERICO
        else:
            message = f"No se pudo restablecer la contraseña ({exc.summary})."
    if message is not None:
        raise click.ClickException(message)
    click.echo("Contraseña restablecida; las sesiones abiertas del desarrollador se cerraron.")


@click.command("desactivar-desarrollador")
@click.argument("email")
@click.option(
    "--reactivar", is_flag=True, help="Vuelve a activar la cuenta en lugar de desactivarla."
)
def desactivar_desarrollador_command(email: str, reactivar: bool) -> None:
    """Desactiva (o reactiva con --reactivar) una cuenta de desarrollador.

    Al desactivar se cierran todas sus sesiones. Usa el rol migrador de
    MIGRATION_DATABASE_URL. No pide contraseña.
    """
    normalized_email = _developer_email(email)
    message: str | None = None
    try:
        _call_as_migrator(
            _CAMBIAR_ESTADO_DESARROLLADOR, {"email": normalized_email, "activo": reactivar}
        )
    except _DatabaseFailure as exc:
        if exc.sqlstate == NO_DATA_FOUND:
            message = _DESARROLLADOR_GENERICO
        else:
            message = f"No se pudo cambiar el estado del desarrollador ({exc.summary})."
    if message is not None:
        raise click.ClickException(message)
    if reactivar:
        click.echo("Desarrollador reactivado.")
    else:
        click.echo("Desarrollador desactivado; sus sesiones abiertas se cerraron.")


@click.command("sembrar-demo")
@click.argument("email")
@with_appcontext
def sembrar_demo_command(email: str) -> None:
    """Siembra activos sintéticos DEMO-* en la empresa del admin (solo local)."""
    if get_config(current_app).environment not in LOCAL_ENVIRONMENTS:
        raise click.ClickException("sembrar-demo solo se admite en development y pruebas locales.")
    failure: str | None = None
    try:
        resultado = sembrar_demo(email)
    except SembrarError as exc:
        failure = str(exc)
    except (SQLAlchemyError, psycopg.Error) as exc:
        failure = f"error de base ({_database_error_summary(exc)})"
    if failure is not None:
        raise click.ClickException(failure)
    click.echo(f"{resultado.nuevos} activos nuevos, {resultado.existentes} ya estaban.")


@click.command("sembrar-contador")
@click.argument("email")
@with_appcontext
def sembrar_contador_command(email: str) -> None:
    """Crea un contador sintético en la empresa del admin (solo local)."""
    if get_config(current_app).environment not in LOCAL_ENVIRONMENTS:
        raise click.ClickException(
            "sembrar-contador solo se admite en development y pruebas locales."
        )
    failure: str | None = None
    try:
        resultado = sembrar_contador(email)
    except SembrarError as exc:
        failure = str(exc)
    except (SQLAlchemyError, psycopg.Error) as exc:
        failure = f"error de base ({_database_error_summary(exc)})"
    if failure is not None:
        raise click.ClickException(failure)
    if resultado.creado:
        click.echo("Contador de prueba listo.")
    else:
        click.echo("El contador de prueba ya existía.")
    click.echo(f"Correo: {resultado.email}")
    click.echo(f"Contraseña: {CONTADOR_CLAVE_LOCAL}")


@click.command("restaurar-copia")
@click.argument("archivo", type=click.Path(exists=True, dir_okay=False, path_type=Path))
def restaurar_copia_command(archivo: Path) -> None:
    """Restaura una copia de Ajustes › Copias de seguridad en una base nueva y vacía.

    Usa el rol migrador de MIGRATION_DATABASE_URL. Todo o nada: si algo falla, la base queda
    como estaba. Las contraseñas no van en la copia: cada persona usa «Olvidé mi contraseña».
    """
    failure: str | None = None
    try:
        manifiesto, tablas = copia_archivo.abrir(archivo.read_bytes())
        url = load_migration_url()
    except (
        copia_archivo.CopiaInvalida,
        MissingConfigError,
        SameDatabaseRoleError,
        InvalidDatabaseUrlError,
    ) as exc:
        failure = str(exc)
    if failure is not None:
        raise click.ClickException(failure)
    engine = create_engine(
        url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
    )
    filas: dict[str, int] = {}
    try:
        with engine.begin() as conn:
            filas = copia_archivo.restaurar(
                conn, manifiesto, tablas, hash_developer_password(new_token())
            )
    except copia_archivo.CopiaInvalida as exc:
        failure = str(exc)
    except (SQLAlchemyError, psycopg.Error) as exc:
        failure = f"No se pudo restaurar la copia ({_database_error_summary(exc)})."
    finally:
        engine.dispose()
    if failure is not None:
        raise click.ClickException(failure)
    click.echo(f"Copia restaurada: {manifiesto['empresa']}, del {manifiesto['creada_en']}")
    for tabla, cantidad in filas.items():
        click.echo(f"  {tabla}: {cantidad}")


def register_cli(app: Flask) -> None:
    """Registra los comandos del operador en ``flask``."""
    app.cli.add_command(create_tenant_command)
    app.cli.add_command(purge_rate_limit_command)
    app.cli.add_command(preparar_roles_command)
    app.cli.add_command(revisar_conexiones_command)
    app.cli.add_command(crear_desarrollador_command)
    app.cli.add_command(restablecer_desarrollador_command)
    app.cli.add_command(desactivar_desarrollador_command)
    app.cli.add_command(sembrar_demo_command)
    app.cli.add_command(sembrar_contador_command)
    app.cli.add_command(restaurar_copia_command)
