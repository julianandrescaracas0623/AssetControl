import io
import re
import uuid
from pathlib import Path

import pytest
from flask import request
from sqlalchemy import create_engine, literal, select
from sqlalchemy.pool import NullPool

from app import create_app
from app.auth.http import AUTH_MAX_BODY_BYTES, refresh_cookie_options
from app.config import (
    RATE_LIMIT_VARS,
    REQUIRED_VARS,
    SECRET_KEY_MIN_BYTES,
    Config,
    InvalidSettingError,
    MissingConfigError,
    PlataformaSinRedesError,
    RateLimits,
    WeakSecretKeyError,
    load_config,
)
from app.db import (
    POOL_RECYCLE_SECONDS,
    InsecureDatabaseRoleError,
    _get_database,
    ping_database,
    tenant_session,
    verify_connection_role,
)

VALID_ENV = {
    "DATABASE_URL": "postgresql+psycopg://user:valor-secreto-db@db.invalid:5432/assetcontrol",
    "SECRET_KEY": "valor-secreto-clave-123",
    "ENVIRONMENT": "test",
}


def test_required_vars_are_the_three_of_the_spec():
    assert set(REQUIRED_VARS) == {"DATABASE_URL", "SECRET_KEY", "ENVIRONMENT"}


def test_load_config_reads_all_variables():
    config = load_config(VALID_ENV)

    assert isinstance(config, Config)
    assert config.database_url == VALID_ENV["DATABASE_URL"]
    assert config.secret_key == VALID_ENV["SECRET_KEY"]
    assert config.environment == "test"


def test_load_config_reads_os_environ_by_default(monkeypatch):
    for name, value in VALID_ENV.items():
        monkeypatch.setenv(name, value)

    config = load_config()

    assert config.environment == "test"


@pytest.mark.parametrize("missing", ["DATABASE_URL", "SECRET_KEY", "ENVIRONMENT"])
def test_missing_variable_names_it_without_leaking_values(missing):
    env = {k: v for k, v in VALID_ENV.items() if k != missing}

    with pytest.raises(MissingConfigError) as excinfo:
        load_config(env)

    message = str(excinfo.value)
    assert missing in message
    for present_value in env.values():
        assert present_value not in message
    assert "valor-secreto" not in message


@pytest.mark.parametrize("missing", ["DATABASE_URL", "SECRET_KEY", "ENVIRONMENT"])
def test_empty_variable_counts_as_missing(missing):
    env = {**VALID_ENV, missing: "   "}

    with pytest.raises(MissingConfigError) as excinfo:
        load_config(env)

    assert missing in str(excinfo.value)


def test_all_missing_variables_are_named():
    with pytest.raises(MissingConfigError) as excinfo:
        load_config({})

    message = str(excinfo.value)
    for name in REQUIRED_VARS:
        assert name in message


def test_config_repr_does_not_leak_secrets():
    config = load_config(VALID_ENV)

    assert VALID_ENV["SECRET_KEY"] not in repr(config)
    assert VALID_ENV["DATABASE_URL"] not in repr(config)


# --- Spec 002, T4: SECRET_KEY, ENVIRONMENT, rol de la base, cabeceras y cuerpo --------

LONG_SECRET = "clave-sintetica-de-prueba-con-mas-de-32-bytes"
OFFLINE_DB = "postgresql+psycopg://user:valor-secreto-db@db.invalid:5432/assetcontrol"


def test_secret_key_minimum_is_32_bytes():
    assert SECRET_KEY_MIN_BYTES == 32


# "prod" y otros valores fuera de la lista cerrada fallan antes (test_environment.py, M1).
@pytest.mark.parametrize("environment", ["production", "development", "staging"])
def test_short_secret_key_fails_outside_tests_without_leaking_it(environment):
    weak = "valor-secreto-de-31-bytes-xxxxx"
    assert len(weak.encode()) == 31

    with pytest.raises(WeakSecretKeyError) as excinfo:
        load_config(
            {**VALID_ENV, "SECRET_KEY": weak, "ENVIRONMENT": environment, "TRUSTED_PROXY_HOPS": "1"}
        )

    assert "SECRET_KEY" in str(excinfo.value)
    assert "32" in str(excinfo.value)
    assert weak not in str(excinfo.value)
    assert "valor-secreto" not in str(excinfo.value)


def test_short_secret_key_also_fails_when_building_config_directly():
    with pytest.raises(WeakSecretKeyError):
        Config(database_url=OFFLINE_DB, secret_key="corta", environment="production")


def test_secret_key_length_is_measured_in_bytes():
    # 16 caracteres de 2 bytes = 32 bytes: válida.
    config = load_config(
        {
            **VALID_ENV,
            "SECRET_KEY": "ñ" * 16,
            "ENVIRONMENT": "production",
            "TRUSTED_PROXY_HOPS": "1",
        }
    )
    assert len(config.secret_key.encode()) == 32


def test_secret_key_of_32_bytes_is_accepted_in_production():
    config = load_config(
        {
            **VALID_ENV,
            "SECRET_KEY": "k" * 32,
            "ENVIRONMENT": "production",
            "TRUSTED_PROXY_HOPS": "1",
        }
    )
    assert config.environment == "production"


# SEC-01: en producción TRUSTED_PROXY_HOPS es obligatoria y explícita (0 o 1..5).
PROD_ENV = {**VALID_ENV, "SECRET_KEY": "k" * 32, "ENVIRONMENT": "production"}


@pytest.mark.parametrize("valor", [None, "", "   "])
def test_production_requires_an_explicit_trusted_proxy_hops(valor):
    entorno = dict(PROD_ENV)
    if valor is not None:
        entorno["TRUSTED_PROXY_HOPS"] = valor
    with pytest.raises(MissingConfigError) as excinfo:
        load_config(entorno)
    assert str(excinfo.value).endswith("TRUSTED_PROXY_HOPS")


@pytest.mark.parametrize("valor", ["0", "1", "5"])
def test_production_accepts_an_explicit_trusted_proxy_hops(valor):
    config = load_config({**PROD_ENV, "TRUSTED_PROXY_HOPS": valor})
    assert config.trusted_proxy_hops == int(valor)


def test_development_does_not_require_trusted_proxy_hops():
    entorno = {**VALID_ENV, "SECRET_KEY": "k" * 32, "ENVIRONMENT": "development"}
    assert load_config(entorno).trusted_proxy_hops == 0


# SEC-03: consola de plataforma activa en producción exige lista de redes.
def test_production_console_enabled_requires_a_network_list():
    activa = {**PROD_ENV, "TRUSTED_PROXY_HOPS": "1", "PLATAFORMA_HABILITADA": "true"}
    with pytest.raises(PlataformaSinRedesError) as excinfo:
        load_config(activa)
    assert "PLATAFORMA_REDES_PERMITIDAS" in str(excinfo.value)
    config = load_config({**activa, "PLATAFORMA_REDES_PERMITIDAS": "10.0.0.0/8"})
    assert config.plataforma.habilitada


def test_development_console_without_network_list_is_allowed():
    entorno = {
        **VALID_ENV,
        "SECRET_KEY": "k" * 32,
        "ENVIRONMENT": "development",
        "PLATAFORMA_HABILITADA": "true",
    }
    assert load_config(entorno).plataforma.habilitada


def test_short_secret_key_is_allowed_only_in_tests():
    assert load_config({**VALID_ENV, "SECRET_KEY": "corta"}).environment == "test"


@pytest.mark.parametrize(
    ("environment", "secure"),
    [
        ("development", False),
        ("production", True),
        ("test", True),
        ("staging", True),
        # "Development", "desarrollo" y otros valores ya no arrancan (lista cerrada, M1).
    ],
)
def test_cookies_are_secure_unless_development_is_explicit(environment, secure):
    config = Config(database_url=OFFLINE_DB, secret_key=LONG_SECRET, environment=environment)
    assert config.secure_cookies is secure


def test_refresh_cookie_uses_the_secure_prefix_outside_development():
    production = refresh_cookie_options(
        Config(database_url=OFFLINE_DB, secret_key=LONG_SECRET, environment="production")
    )
    development = refresh_cookie_options(
        Config(database_url=OFFLINE_DB, secret_key=LONG_SECRET, environment="development")
    )

    assert production == {
        "key": "__Secure-refresh",
        "secure": True,
        "httponly": True,
        "samesite": "Lax",
        "path": "/auth",
    }
    assert development == {**production, "key": "refresh", "secure": False}


def test_compose_fixes_environment_development_explicitly():
    compose = (Path(__file__).resolve().parents[2] / "docker-compose.yml").read_text("utf-8")
    api = compose.split("\n  api:", 1)[1]

    assert re.search(r"^\s+ENVIRONMENT: development\s*$", api, re.MULTILINE)
    assert ":-development" not in compose


# --- Rol de la base al conectar (M2 de T6 de la spec 001; R15, A6) ----------------------


def test_app_role_connection_is_accepted(app_database_url):
    flask_app = create_app(
        Config(
            database_url=app_database_url.render_as_string(hide_password=False),
            secret_key=LONG_SECRET,
            environment="test",
        )
    )
    with flask_app.app_context():
        assert ping_database() is True


def test_superuser_or_bypassrls_connection_is_refused(migration_database_url, caplog):
    # El migrador local y de la CI es superusuario: la aplicación no debe aceptarlo.
    url = migration_database_url.render_as_string(hide_password=False)
    flask_app = create_app(Config(database_url=url, secret_key=LONG_SECRET, environment="test"))
    with flask_app.app_context():
        assert ping_database() is False
        with pytest.raises(InsecureDatabaseRoleError) as excinfo:
            with tenant_session("00000000-0000-4000-8000-00000000a004") as session:
                session.scalar(select(literal(1)))

    message = str(excinfo.value)
    assert "SUPERUSER" in message and "BYPASSRLS" in message
    assert migration_database_url.username not in message
    assert migration_database_url.password not in caplog.text
    assert migration_database_url.password not in message


@pytest.mark.parametrize("attribute", ["SUPERUSER", "BYPASSRLS"])
def test_role_check_rejects_each_unsafe_attribute(migration_database_url, attribute):
    # El rol temporal se crea y se usa con SET LOCAL ROLE en una transacción que se revierte.
    engine = create_engine(migration_database_url, poolclass=NullPool)
    name = f"prueba_rol_t4_{uuid.uuid4().hex[:6]}"
    try:
        raw = engine.raw_connection()
        try:
            cursor = raw.cursor()
            cursor.execute(f'CREATE ROLE "{name}" NOLOGIN {attribute}')
            cursor.execute(f'SET LOCAL ROLE "{name}"')
            with pytest.raises(InsecureDatabaseRoleError):
                verify_connection_role(raw.driver_connection, rollback=False)
            cursor.execute("RESET ROLE")
            cursor.execute(f'CREATE ROLE "{name}_ok" NOLOGIN')
            cursor.execute(f'SET LOCAL ROLE "{name}_ok"')
            verify_connection_role(raw.driver_connection, rollback=False)
        finally:
            raw.rollback()
            raw.close()
    finally:
        engine.dispose()


def test_role_check_leaves_no_open_transaction(app_database_url):
    engine = create_engine(app_database_url, poolclass=NullPool)
    try:
        raw = engine.raw_connection()
        try:
            verify_connection_role(raw.driver_connection)
            assert raw.driver_connection.info.transaction_status.name == "IDLE"
        finally:
            raw.close()
    finally:
        engine.dispose()


# --- Cabeceras y límite de cuerpo en /auth e /invitaciones (A25, Q9) ---------------------


def _http_app():
    flask_app = create_app(
        Config(database_url=OFFLINE_DB, secret_key=LONG_SECRET, environment="test")
    )

    def echo():
        return {"bytes": len(request.get_data())}

    def boom():
        raise RuntimeError("fallo sintético")

    for prefix in ("/auth", "/invitaciones", "/otra", "/authx"):
        flask_app.add_url_rule(f"{prefix}/_prueba", f"echo{prefix}", echo, methods=["GET", "POST"])
    flask_app.add_url_rule("/auth/_boom", "boom", boom)
    flask_app.add_url_rule("/auth/_sin_leer", "sin_leer", lambda: {}, methods=["POST"])
    return flask_app


@pytest.mark.parametrize(
    "path",
    ["/auth/_prueba", "/invitaciones/_prueba", "/auth/no-existe", "/auth/_boom", "/auth"],
)
def test_auth_paths_get_no_store_and_no_referrer(path):
    response = _http_app().test_client().get(path)

    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["Referrer-Policy"] == "no-referrer"


@pytest.mark.parametrize("path", ["/otra/_prueba", "/authx/_prueba", "/health-no-existe"])
def test_other_paths_do_not_get_the_auth_headers(path):
    response = _http_app().test_client().get(path)

    assert "no-store" not in response.headers.get("Cache-Control", "")
    assert "Referrer-Policy" not in response.headers


def test_auth_body_limit_is_4_kb():
    assert AUTH_MAX_BODY_BYTES == 4096


@pytest.mark.parametrize("path", ["/auth/_prueba", "/invitaciones/_prueba"])
def test_auth_body_at_the_limit_is_accepted(path):
    response = _http_app().test_client().post(path, data=b"x" * AUTH_MAX_BODY_BYTES)

    assert response.status_code == 200
    assert response.get_json() == {"bytes": AUTH_MAX_BODY_BYTES}


@pytest.mark.parametrize("path", ["/auth/_prueba", "/invitaciones/_prueba"])
def test_auth_body_over_the_limit_is_413_with_the_uniform_error(path):
    response = _http_app().test_client().post(path, data=b"x" * (AUTH_MAX_BODY_BYTES + 1))

    assert response.status_code == 413
    error = response.get_json()["error"]
    assert error["code"] == "cuerpo_demasiado_grande"
    assert uuid.UUID(error["request_id"])
    assert response.headers["Cache-Control"] == "no-store"


def test_auth_body_over_the_limit_without_content_length_is_413():
    # Cuerpo por chunks, sin Content-Length (el servidor WSGI marca wsgi.input_terminated,
    # como gunicorn): el límite se aplica al leer el flujo.
    response = (
        _http_app()
        .test_client()
        .post(
            "/auth/_prueba",
            input_stream=io.BytesIO(b"x" * (AUTH_MAX_BODY_BYTES + 1)),
            headers={"Transfer-Encoding": "chunked"},
            environ_overrides={"wsgi.input_terminated": True},
        )
    )

    assert response.status_code == 413
    assert response.get_json()["error"]["code"] == "cuerpo_demasiado_grande"


def test_auth_body_over_the_limit_is_413_even_if_the_view_does_not_read_it():
    client = _http_app().test_client()

    over = client.post("/auth/_sin_leer", data=b"x" * (AUTH_MAX_BODY_BYTES + 1))
    at_limit = client.post("/auth/_sin_leer", data=b"x" * AUTH_MAX_BODY_BYTES)

    assert over.status_code == 413
    assert at_limit.status_code == 200


def test_auth_body_at_the_limit_without_content_length_is_read_whole():
    response = (
        _http_app()
        .test_client()
        .post(
            "/auth/_prueba",
            input_stream=io.BytesIO(b"x" * AUTH_MAX_BODY_BYTES),
            headers={"Transfer-Encoding": "chunked"},
            environ_overrides={"wsgi.input_terminated": True},
        )
    )

    assert response.status_code == 200
    assert response.get_json() == {"bytes": AUTH_MAX_BODY_BYTES}


def test_other_paths_are_not_limited_to_4_kb():
    response = _http_app().test_client().post("/otra/_prueba", data=b"x" * 10_000)

    assert response.status_code == 200


# --- B6 de T4: reciclar conexiones del pool ------------------------------------------------


def test_engine_recycles_pooled_connections_every_30_minutes():
    # Acota la ventana en que una conexión vieja sigue viva tras un ALTER ROLE ... BYPASSRLS:
    # cada conexión nueva vuelve a pasar verify_connection_role.
    assert POOL_RECYCLE_SECONDS == 30 * 60
    flask_app = create_app(
        Config(database_url=OFFLINE_DB, secret_key=LONG_SECRET, environment="production")
    )
    with flask_app.app_context():
        engine = _get_database().engine
        assert engine.pool._recycle == POOL_RECYCLE_SECONDS
        assert engine.pool._pre_ping is True


# --- Spec 026, T2: límite de invitaciones (D2, req. 12) -------------------------------------

INVITE_SETTINGS = {
    "RATE_LIMIT_INVITAR_CREADOR": ("invitar_creador", 1, 10000),
    "RATE_LIMIT_INVITAR_EMPRESA": ("invitar_empresa", 1, 10000),
    "RATE_LIMIT_INVITAR_WINDOW_SECONDS": ("invitar_window_seconds", 60, 86400),
}


def test_invite_limits_default_to_d2():
    # D2: 30 por admin y 60 por empresa en 24 h; la ventana global no cambia.
    limits = load_config(VALID_ENV).rate_limits
    assert (limits.invitar_creador, limits.invitar_empresa) == (30, 60)
    assert limits.invitar_window_seconds == 86400
    assert limits.window_seconds == RateLimits().window_seconds == 900


def test_invite_variables_are_registered_with_their_ranges():
    for name, expected in INVITE_SETTINGS.items():
        assert RATE_LIMIT_VARS[name] == expected


@pytest.mark.parametrize("name", sorted(INVITE_SETTINGS))
def test_invite_limits_are_tunable_within_their_range(name):
    attribute, low, high = INVITE_SETTINGS[name]
    for value in (low, high):
        config = load_config({**VALID_ENV, name: f" {value} "})
        assert getattr(config.rate_limits, attribute) == value
    assert getattr(load_config({**VALID_ENV, name: ""}).rate_limits, attribute) == getattr(
        RateLimits(), attribute
    )


@pytest.mark.parametrize("name", sorted(INVITE_SETTINGS))
@pytest.mark.parametrize("kind", ["below", "above", "text", "decimal"])
def test_invalid_invite_limits_fail_naming_the_variable_without_the_value(name, kind):
    _, low, high = INVITE_SETTINGS[name]
    value = {"below": str(low - 1), "above": str(high + 1), "text": "treinta", "decimal": "1.5"}[
        kind
    ]
    with pytest.raises(InvalidSettingError) as excinfo:
        load_config({**VALID_ENV, name: value})
    # Nombra la variable y su rango, nunca el valor recibido.
    assert str(excinfo.value) == f"{name} no es válida: debe ser un entero entre {low} y {high}."
