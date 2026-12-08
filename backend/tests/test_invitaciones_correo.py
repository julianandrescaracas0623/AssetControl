"""Correo de invitación desde ``POST /invitaciones`` (spec 026, T3; req. 1–5, 9–11; A3–A6, A8).

Sobre una base temporal migrada a ``head`` con dos tenants sintéticos (A y B):

- A3: con el correo en modo ``carpeta`` (buzón en ``tmp_path``) queda un ``.eml`` con el
  destinatario y la respuesta dice ``correo: "enviando"``; apagado, ``desactivado`` sin
  archivo; dirección no simple, ``no_entregable`` sin archivo.
- A4: sin oráculo de existencia de cuenta: el mismo ``POST`` con un correo con cuenta en
  la misma empresa, en otra y sin cuenta responde igual y programa el envío; la ruta no
  consulta ``usuario`` por el correo invitado.
- A5: si el ``COMMIT`` falla, ``5xx`` y ningún envío.
- A6: límite por admin y por empresa (``429`` sin fila ni correo, ``503`` si no se puede
  contar), contado con los ids del token, nunca del cuerpo; ``401``/``403``/``400`` no
  cuentan.
- A8: logs en ``DEBUG`` sin el correo, el token, el enlace, las claves, la empresa ni
  quien invita.
- La empresa sale de la ficha ``empresa`` (o, sin ficha, de ``tenant.nombre``) y quien
  invita de ``usuario.nombre`` del admin autenticado; nada del cuerpo los cambia.

Datos sintéticos (``@ejemplo.test`` y empresas ficticias).
"""

import logging
import threading
import uuid
from collections.abc import Iterator
from dataclasses import replace
from email import policy
from email.parser import BytesParser
from pathlib import Path

import pytest
from acceso_db import (
    ADMIN_A,
    ADMIN_B,
    CAMBIANTE_A,
    CONTADOR_A,
    CONTADOR_B,
    SECRET_KEY,
    TENANT_A,
    TENANT_B,
    AccesoDb,
    bearer,
    dispose,
    invitaciones_de,
    migrator_execute,
    temporary_acceso_db,
)
from flask import Flask
from sqlalchemy import event, text

from app import create_app
from app import db as app_db
from app.auth import limits
from app.auth import service as auth_service
from app.auth.credentials import token_key
from app.config import Config, RateLimits
from app.correo import get_correo
from app.correo.buzon import Buzon
from app.correo.config import CorreoConfig

INVITAR = "/invitaciones"
LINK_PREFIX = "/invitacion#"
URL_PUBLICA = "https://inventario.ejemplo.test"
REMITENTE = "AssetControl <no-responder@ejemplo.test>"
EMPRESA_A = "Taller Sintético Andino"
INVITA_A = "Marta Invitadora Sintética"
EMPRESA_B = "Ferretería Sintética Bravo"
TENANT_B_NOMBRE = "Nombre de tenant B que no se usa"
INVITA_B = "Beto Sintético Bravo"
LIMITE_CREADOR = 2
LIMITE_EMPRESA = 3
VENTANA = 7200
BASE_LIMITS = RateLimits(invitar_creador=1000, invitar_empresa=1000)
LIMITED = replace(
    BASE_LIMITS,
    invitar_creador=LIMITE_CREADOR,
    invitar_empresa=LIMITE_EMPRESA,
    invitar_window_seconds=VENTANA,
)
GENERIC_429 = ("demasiadas_solicitudes",)


@pytest.fixture(scope="module")
def ic_db(database_residue_guard) -> Iterator[AccesoDb]:
    for db in temporary_acceso_db("inv_correo"):
        # Nombres propios de este módulo (la base es solo suya): empresa A sin ficha (sale
        # ``tenant.nombre``) y empresa B con ficha (sale ``empresa.nombre``).
        migrator_execute(
            db, "update tenant set nombre = :n where id = :t", {"n": EMPRESA_A, "t": TENANT_A}
        )
        migrator_execute(
            db,
            "update tenant set nombre = :n where id = :t",
            {"n": TENANT_B_NOMBRE, "t": TENANT_B},
        )
        for cuenta, nombre in ((ADMIN_A, INVITA_A), (ADMIN_B, INVITA_B)):
            migrator_execute(
                db,
                "update usuario set nombre = :n where id = :u",
                {"n": nombre, "u": cuenta.usuario_id},
            )
        migrator_execute(
            db,
            "insert into empresa (tenant_id, nombre, direccion, actualizada_por) "
            "values (:t, :n, 'Calle Sintética 1', :u)",
            {"t": TENANT_B, "n": EMPRESA_B, "u": ADMIN_B.usuario_id},
        )
        yield db


def _app(db: AccesoDb, carpeta: Path | None, rate_limits: RateLimits) -> Flask:
    return create_app(
        Config(
            database_url=db.app_url.render_as_string(hide_password=False),
            secret_key=SECRET_KEY,
            environment="test",
            rate_limits=rate_limits,
            correo=(
                CorreoConfig(
                    modo="carpeta", remitente=REMITENTE, url_publica=URL_PUBLICA, carpeta=carpeta
                )
                if carpeta is not None
                else None
            ),
        )
    )


@pytest.fixture(scope="module")
def app_on(ic_db, tmp_path_factory) -> Iterator[Flask]:
    flask_app = _app(ic_db, tmp_path_factory.mktemp("buzon_on"), BASE_LIMITS)
    yield flask_app
    dispose(flask_app)


@pytest.fixture(scope="module")
def app_off(ic_db) -> Iterator[Flask]:
    flask_app = _app(ic_db, None, BASE_LIMITS)
    yield flask_app
    dispose(flask_app)


@pytest.fixture(scope="module")
def app_limited(ic_db, tmp_path_factory) -> Iterator[Flask]:
    flask_app = _app(ic_db, tmp_path_factory.mktemp("buzon_lim"), LIMITED)
    yield flask_app
    dispose(flask_app)


@pytest.fixture(autouse=True)
def fresh_counters(ic_db) -> Iterator[None]:
    migrator_execute(ic_db, "delete from limite_tasa")
    yield
    migrator_execute(ic_db, "delete from limite_tasa")


def _buzon(flask_app: Flask, carpeta: Path) -> Iterator[Path]:
    correo = get_correo(flask_app)
    original = correo.transporte
    correo.transporte = Buzon(carpeta)
    try:
        yield carpeta
    finally:
        assert correo.esperar(5)
        correo.transporte = original


@pytest.fixture
def buzon(app_on, tmp_path) -> Iterator[Path]:
    yield from _buzon(app_on, tmp_path / "buzon")


@pytest.fixture
def buzon_limited(app_limited, tmp_path) -> Iterator[Path]:
    yield from _buzon(app_limited, tmp_path / "buzon_lim")


def nuevo_email(prefijo: str = "invitado") -> str:
    return f"{prefijo}.{uuid.uuid4().hex[:10]}@ejemplo.test"


def invitar(flask_app, body, cuenta=ADMIN_A, tenant=TENANT_A, **kwargs):
    # ``buffered``: como un servidor WSGI real, se lee el cuerpo y se cierra la respuesta,
    # lo que ejecuta los ``call_on_close`` (ahí se programa el envío).
    headers = {**bearer(cuenta, tenant), **kwargs.pop("headers", {})}
    client = flask_app.test_client(use_cookies=False)
    return client.post(INVITAR, json=body, headers=headers, buffered=True, **kwargs)


def token_of(response) -> str:
    return response.get_json()["enlace"].removeprefix(LINK_PREFIX)


def emls(flask_app: Flask, carpeta: Path) -> list:
    assert get_correo(flask_app).esperar(5)
    if not carpeta.exists():
        return []
    parser = BytesParser(policy=policy.default)
    return [parser.parsebytes(path.read_bytes()) for path in sorted(carpeta.glob("*.eml"))]


def texto(mensaje) -> str:
    return mensaje.get_body(preferencelist=("plain",)).get_content()


def html(mensaje) -> str:
    return mensaje.get_body(preferencelist=("html",)).get_content()


def limite_tasa(db: AccesoDb) -> list[dict]:
    with db.migrator.connect() as conn:
        rows = conn.execute(
            text("select ambito, clave_hash, intentos from limite_tasa order by ambito")
        ).mappings()
        return [dict(row) for row in rows]


def error_code(response) -> str:
    return response.get_json()["error"]["code"]


# --- A3: los tres valores de ``correo`` ------------------------------------------------


def test_mail_on_writes_one_eml_and_answers_enviando(app_on, buzon, ic_db):
    email = nuevo_email()

    response = invitar(app_on, {"email": email, "rol": "contador"})

    assert response.status_code == 201, response.get_json()
    body = response.get_json()
    assert set(body) == {"invitacion", "enlace", "correo"}
    assert body["correo"] == "enviando"
    assert response.headers["Cache-Control"] == "no-store"
    [mensaje] = emls(app_on, buzon)
    assert mensaje["To"] == email
    assert mensaje["Subject"] == f"Invitación a {EMPRESA_A} en AssetControl"
    token = token_of(response)
    assert f"{URL_PUBLICA}/invitacion#{token}" in texto(mensaje)
    assert f"{INVITA_A} te invitó a {EMPRESA_A} en AssetControl como contador." in texto(mensaje)
    assert [row["email"] for row in invitaciones_de(ic_db, TENANT_A)].count(email) == 1


def test_admin_role_is_said_in_words(app_on, buzon):
    response = invitar(app_on, {"email": nuevo_email(), "rol": "admin"})

    assert response.get_json()["correo"] == "enviando"
    [mensaje] = emls(app_on, buzon)
    assert "como administrador." in texto(mensaje)


def test_mail_off_answers_desactivado_without_sending(app_off, ic_db, monkeypatch):
    llamadas = []
    monkeypatch.setattr(
        get_correo(app_off), "enviar_invitacion", lambda *a, **k: llamadas.append(a)
    )
    email = nuevo_email()

    response = invitar(app_off, {"email": email, "rol": "contador"})

    assert response.status_code == 201
    assert response.get_json()["correo"] == "desactivado"
    assert response.get_json()["enlace"].startswith(LINK_PREFIX)
    assert llamadas == []
    assert email in [row["email"] for row in invitaciones_de(ic_db, TENANT_A)]


def test_non_simple_address_answers_no_entregable_without_file(app_on, buzon, ic_db):
    # Pasa ``normalize_invitation_email`` (la invitación se crea) pero no es ASCII.
    email = f"josé.{uuid.uuid4().hex[:8]}@ejemplo.test"

    response = invitar(app_on, {"email": email, "rol": "contador"})

    assert response.status_code == 201
    assert response.get_json()["correo"] == "no_entregable"
    assert emls(app_on, buzon) == []
    assert email in [row["email"] for row in invitaciones_de(ic_db, TENANT_A)]


# --- A4: sin oráculo de existencia de cuenta -------------------------------------------


def test_same_answer_and_same_send_with_or_without_an_account(app_on, buzon, monkeypatch):
    engine = app_on.extensions["assetcontrol.db"].engine
    casos = [CONTADOR_A.email, CONTADOR_B.email, nuevo_email("sin.cuenta")]
    consultas: list[tuple[str, object]] = []

    def registra(conn, cursor, statement, parameters, context, executemany):
        consultas.append((statement, parameters))

    def prohibido(*args, **kwargs):
        raise AssertionError("la ruta no debe buscar cuentas por correo")

    monkeypatch.setattr(app_db, "buscar_login", prohibido)
    monkeypatch.setattr(auth_service, "buscar_login", prohibido, raising=False)
    event.listen(engine, "before_cursor_execute", registra)
    try:
        respuestas = [invitar(app_on, {"email": email, "rol": "contador"}) for email in casos]
    finally:
        event.remove(engine, "before_cursor_execute", registra)

    def forma(response):
        body = response.get_json()
        return (
            response.status_code,
            sorted(body),
            sorted(body["invitacion"]),
            body["correo"],
            sorted(name for name, _ in response.headers if name != "Content-Length"),
        )

    assert [forma(r) for r in respuestas] == [forma(respuestas[0])] * 3
    assert forma(respuestas[0])[0] == 201
    assert forma(respuestas[0])[3] == "enviando"
    assert sorted(m["To"] for m in emls(app_on, buzon)) == sorted(casos)
    # El correo invitado solo viaja en el INSERT de ``invitacion``: ninguna lectura de
    # ``usuario`` (ni de otra tabla) lo usa como parámetro.
    for statement, parameters in consultas:
        if any(email in repr(parameters) for email in casos):
            assert statement.lstrip().upper().startswith("INSERT INTO INVITACION"), statement


# --- A5: el envío va después del COMMIT ------------------------------------------------


def test_commit_failure_sends_nothing(app_on, buzon, ic_db, monkeypatch):
    engine = app_on.extensions["assetcontrol.db"].engine
    llamadas = []
    correo = get_correo(app_on)
    original = correo.enviar_invitacion
    monkeypatch.setattr(
        correo, "enviar_invitacion", lambda *a, **k: (llamadas.append(a), original(*a, **k))
    )

    def marca(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("INSERT INTO INVITACION"):
            conn.info["inserta_invitacion"] = True

    def falla_commit(conn):
        if conn.info.pop("inserta_invitacion", False):
            raise RuntimeError("commit sintético fallido")

    email = nuevo_email()
    event.listen(engine, "before_cursor_execute", marca)
    event.listen(engine, "commit", falla_commit)
    try:
        response = invitar(app_on, {"email": email, "rol": "contador"})
    finally:
        event.remove(engine, "commit", falla_commit)
        event.remove(engine, "before_cursor_execute", marca)
        # Fallar desde el evento deja la conexión en transacción (artefacto de la
        # simulación); se descarta el pool para no contaminar las pruebas siguientes.
        engine.dispose()

    assert response.status_code == 500
    assert error_code(response) == "error_interno"
    assert llamadas == []
    assert emls(app_on, buzon) == []
    assert email not in [row["email"] for row in invitaciones_de(ic_db, TENANT_A)]


# --- A6 y condiciones de T2: límite, orden y aislamiento --------------------------------


def test_third_invitation_of_the_same_admin_is_429_without_row_or_mail(
    app_limited, buzon_limited, ic_db, monkeypatch
):
    correo = get_correo(app_limited)
    original = correo.enviar_invitacion
    llamadas = []
    monkeypatch.setattr(
        correo, "enviar_invitacion", lambda *a, **k: (llamadas.append(a), original(*a, **k))
    )
    ok = [invitar(app_limited, {"email": nuevo_email(), "rol": "contador"}) for _ in range(2)]
    email = nuevo_email()

    response = invitar(app_limited, {"email": email, "rol": "contador"})

    assert [r.status_code for r in ok] == [201, 201]
    assert response.status_code == 429
    assert error_code(response) in GENERIC_429
    assert set(response.get_json()) == {"error"}
    assert response.headers["Retry-After"] == str(VENTANA)
    assert response.headers["Cache-Control"] == "no-store"
    assert email not in [row["email"] for row in invitaciones_de(ic_db, TENANT_A)]
    assert len(llamadas) == 2
    assert len(emls(app_limited, buzon_limited)) == 2


def test_counter_failure_is_503_without_row_or_mail(app_on, buzon, ic_db, monkeypatch):
    def caida(items, window_seconds):
        raise RuntimeError("base caída (sintético)")

    llamadas = []
    monkeypatch.setattr(limits, "increment_attempts", caida)
    monkeypatch.setattr(get_correo(app_on), "enviar_invitacion", lambda *a, **k: llamadas.append(a))
    email = nuevo_email()

    response = invitar(app_on, {"email": email, "rol": "contador"})

    assert response.status_code == 503
    assert response.headers["Cache-Control"] == "no-store"
    assert "Retry-After" in response.headers
    assert email not in [row["email"] for row in invitaciones_de(ic_db, TENANT_A)]
    assert llamadas == []
    assert emls(app_on, buzon) == []


def test_counter_runs_in_its_own_committed_transaction(app_on, buzon, ic_db, monkeypatch):
    """Req. 11: aunque falle el ``COMMIT`` de la invitación, el intento queda contado
    (sin ``give_back``)."""
    engine = app_on.extensions["assetcontrol.db"].engine

    def marca(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("INSERT INTO INVITACION"):
            conn.info["inserta_invitacion"] = True

    def falla_commit(conn):
        if conn.info.pop("inserta_invitacion", False):
            raise RuntimeError("commit sintético fallido")

    event.listen(engine, "before_cursor_execute", marca)
    event.listen(engine, "commit", falla_commit)
    try:
        response = invitar(app_on, {"email": nuevo_email(), "rol": "contador"})
    finally:
        event.remove(engine, "commit", falla_commit)
        event.remove(engine, "before_cursor_execute", marca)
        engine.dispose()

    assert response.status_code == 500
    assert {row["ambito"]: row["intentos"] for row in limite_tasa(ic_db)} == {
        "invitar_creador": 1,
        "invitar_empresa": 1,
    }


def test_limit_keys_come_from_the_token_never_from_the_body(app_on, buzon, ic_db):
    body = {
        "email": nuevo_email(),
        "rol": "contador",
        "tenant_id": str(TENANT_B),
        "tenant": str(TENANT_B),
        "usuario_id": str(ADMIN_B.usuario_id),
        "creada_por": str(ADMIN_B.usuario_id),
        "empresa": "Empresa Inyectada",
        "nombre": "Nombre Inyectado",
        "invita": "Invita Inyectado",
    }

    response = invitar(
        app_on,
        body,
        query_string={"tenant_id": str(TENANT_B), "usuario_id": str(ADMIN_B.usuario_id)},
    )

    assert response.status_code == 201
    claves = {row["ambito"]: bytes(row["clave_hash"]) for row in limite_tasa(ic_db)}
    assert claves == {
        "invitar_creador": limits.invite_creator_key(SECRET_KEY, ADMIN_A.usuario_id),
        "invitar_empresa": limits.invite_tenant_key(SECRET_KEY, TENANT_A),
    }
    [mensaje] = emls(app_on, buzon)
    contenido = str(mensaje) + texto(mensaje) + html(mensaje)
    for inyectado in ("Inyectada", "Inyectado", EMPRESA_B, INVITA_B):
        assert inyectado not in contenido
    assert EMPRESA_A in mensaje["Subject"]
    assert INVITA_A in texto(mensaje)


@pytest.mark.parametrize("caso", ["401", "403", "400"])
def test_401_403_and_400_do_not_count(app_on, ic_db, caso, monkeypatch):
    llamadas = []
    monkeypatch.setattr(get_correo(app_on), "enviar_invitacion", lambda *a, **k: llamadas.append(a))
    client = app_on.test_client(use_cookies=False)
    body = {"email": nuevo_email(), "rol": "contador"}
    if caso == "401":
        response = client.post(INVITAR, json=body)
    elif caso == "403":
        response = invitar(app_on, body, CONTADOR_A)
    else:
        response = invitar(app_on, {"email": "malo", "rol": "contador"})

    assert response.status_code == int(caso)
    if caso == "403":
        assert error_code(response) == "prohibido"
    assert limite_tasa(ic_db) == []
    assert llamadas == []


def test_company_counter_adds_all_admins_and_does_not_touch_other_tenants(
    app_limited, buzon_limited, ic_db
):
    # Empresa A: umbral 3. ADMIN_A hace 2 (su tope) y CAMBIANTE_A (otro admin de A) 1.
    for _ in range(LIMITE_CREADOR):
        assert invitar(app_limited, {"email": nuevo_email(), "rol": "contador"}).status_code == 201
    assert (
        invitar(app_limited, {"email": nuevo_email(), "rol": "contador"}, CAMBIANTE_A).status_code
        == 201
    )
    antes_a = invitaciones_de(ic_db, TENANT_A)

    agotada = invitar(app_limited, {"email": nuevo_email(), "rol": "contador"}, CAMBIANTE_A)
    email_b = nuevo_email("de.b")
    de_b = invitar(app_limited, {"email": email_b, "rol": "contador"}, ADMIN_B, TENANT_B)

    assert agotada.status_code == 429
    assert invitaciones_de(ic_db, TENANT_A) == antes_a
    assert de_b.status_code == 201, de_b.get_json()
    assert de_b.get_json()["correo"] == "enviando"
    assert email_b in [row["email"] for row in invitaciones_de(ic_db, TENANT_B)]
    assert email_b not in [row["email"] for row in invitaciones_de(ic_db, TENANT_A)]


# --- Empresa y quien invita, de la base y del tenant del token ---------------------------


def test_company_name_comes_from_the_profile_or_the_tenant_and_never_leaks(app_on, buzon):
    respuesta_a = invitar(app_on, {"email": nuevo_email("para.a"), "rol": "contador"})
    respuesta_b = invitar(
        app_on, {"email": nuevo_email("para.b"), "rol": "admin"}, ADMIN_B, TENANT_B
    )

    assert [r.status_code for r in (respuesta_a, respuesta_b)] == [201, 201]
    mensajes = {m["To"]: m for m in emls(app_on, buzon)}
    de_a = mensajes[respuesta_a.get_json()["invitacion"]["email"]]
    de_b = mensajes[respuesta_b.get_json()["invitacion"]["email"]]
    contenido_a = str(de_a["Subject"]) + texto(de_a) + html(de_a)
    contenido_b = str(de_b["Subject"]) + texto(de_b) + html(de_b)
    # A sin ficha: ``tenant.nombre``. B con ficha: ``empresa.nombre`` (no ``tenant.nombre``).
    assert EMPRESA_A in contenido_a and INVITA_A in contenido_a
    assert EMPRESA_B in contenido_b and INVITA_B in contenido_b
    assert TENANT_B_NOMBRE not in contenido_b
    for ajeno in (EMPRESA_B, INVITA_B, TENANT_B_NOMBRE):
        assert ajeno not in contenido_a
    for ajeno in (EMPRESA_A, INVITA_A):
        assert ajeno not in contenido_b


def test_stored_name_outside_the_rule_answers_enviando_but_sends_nothing(
    app_on, buzon, ic_db, caplog
):
    """Condición de T1 (decidido en T3: se acepta y se documenta). Todas las escrituras de
    ``usuario.nombre``, ``tenant.nombre`` y ``empresa.nombre`` ya pasan la regla H-3; solo
    un dato anterior a H-3 podría fallar. La respuesta no depende del contenido del correo
    (req. 9): ``enviando``; el hilo descarta el mensaje y registra solo el tipo."""
    nombre_malo = "Cambiante\u202eInvertido"
    migrator_execute(
        ic_db,
        "update usuario set nombre = :n where id = :u",
        {"n": nombre_malo, "u": CAMBIANTE_A.usuario_id},
    )
    try:
        with caplog.at_level(logging.DEBUG):
            response = invitar(app_on, {"email": nuevo_email(), "rol": "contador"}, CAMBIANTE_A)
            mensajes = emls(app_on, buzon)
    finally:
        migrator_execute(
            ic_db,
            "update usuario set nombre = :n where id = :u",
            {"n": CAMBIANTE_A.nombre, "u": CAMBIANTE_A.usuario_id},
        )

    assert response.status_code == 201
    assert response.get_json()["correo"] == "enviando"
    assert mensajes == []
    request_id = response.headers["X-Request-ID"]
    assert (
        f"Correo de invitación no enviado (request_id={request_id}, tipo=DatoNoValido)"
        in caplog.text
    )
    assert nombre_malo not in caplog.text


# --- A8: nada sensible en los logs -----------------------------------------------------


def test_logs_carry_no_mail_token_link_keys_or_names(app_on, app_limited, ic_db, caplog, tmp_path):
    class Falla:
        def entregar(self, mensaje):
            raise OSError(f"rechazado {mensaje['To']} {mensaje['Subject']}")

    secretos: list[str] = []
    correo_on = get_correo(app_on)
    original = correo_on.transporte
    with caplog.at_level(logging.DEBUG):
        try:
            # Éxito.
            correo_on.transporte = Buzon(tmp_path / "ok")
            ok = invitar(app_on, {"email": nuevo_email(), "rol": "contador"})
            assert correo_on.esperar(5)
            # Envío fallido.
            correo_on.transporte = Falla()
            fallido = invitar(app_on, {"email": nuevo_email(), "rol": "contador"})
            assert correo_on.esperar(5)
            # Sin cupo de invitaciones (envíos en curso bloqueados).
            bloqueo = threading.Event()

            class Lento:
                def entregar(self, mensaje):
                    bloqueo.wait(5)

            correo_on.transporte = Lento()
            sin_cupo = [
                invitar(app_on, {"email": nuevo_email(), "rol": "contador"}) for _ in range(3)
            ]
            bloqueo.set()
            assert correo_on.esperar(5)
        finally:
            correo_on.transporte = original
        # 429 y 503.
        for _ in range(LIMITE_CREADOR + 1):
            limitado = invitar(app_limited, {"email": nuevo_email(), "rol": "contador"})
        with pytest.MonkeyPatch.context() as patched:

            def caida(items, window_seconds):
                raise RuntimeError(f"base caída {INVITA_A} {EMPRESA_A}")

            patched.setattr(limits, "increment_attempts", caida)
            no_disponible = invitar(app_on, {"email": nuevo_email(), "rol": "contador"})
        assert get_correo(app_limited).esperar(5)

    assert [r.status_code for r in (ok, fallido, *sin_cupo)] == [201] * 5
    assert limitado.status_code == 429
    assert no_disponible.status_code == 503
    assert "Correo de invitación descartado: sin cupo de envío" in caplog.text
    assert "Correo de invitación no enviado" in caplog.text
    for response in (ok, fallido, *sin_cupo):
        token = token_of(response)
        secretos += [
            token,
            token_key(token),
            f"invitacion#{token}",
            response.get_json()["invitacion"]["email"],
        ]
    secretos += [
        EMPRESA_A,
        INVITA_A,
        limits.invite_creator_key(SECRET_KEY, ADMIN_A.usuario_id).hex(),
        limits.invite_tenant_key(SECRET_KEY, TENANT_A).hex(),
        str(TENANT_A),
        str(ADMIN_A.usuario_id),
        URL_PUBLICA,
    ]
    assert [valor for valor in secretos if valor in caplog.text] == []
