"""Pruebas SQL de ``acceso.cambiar_membresia`` (spec 024, T1; A6, A9, A14, A17, A19).

Llamadas con el rol de la aplicación sobre la base temporal de ``acceso_db`` (tenants
sintéticos A y B; datos ``@ejemplo.test``, nunca de la clínica):

- (a)/(b) Aislamiento: ``p_tenant`` de otra empresa o ``p_actor`` que no es admin activo
  de ``p_tenant`` -> ``42501 no_autorizado``; una persona de A con ``p_tenant = B`` nunca
  cambia (``42501`` o ``P0002``). Sin cambios en ``membresia`` ni ``refresh_token`` ni
  filas de ``membresia_auditoria`` en ninguna empresa.
- (c) GUC: tras éxito, tras «sin cambios» y tras cada rechazo (leído con ``SAVEPOINT``) las
  14 ``app.auth_*`` quedan vacías o como estaban antes de la llamada.
- (d) Candado ``plataforma_membresia:<tenant>`` tomado en exclusivo por otra conexión ->
  ``55P03 membresia_ocupada`` (``lock_timeout`` 5 s) sin cambios ni auditoría; por la API,
  ``503`` sin auditoría.
- (e) Carrera: dos admins que se degradan a la vez en dos conexiones -> uno gana y el otro
  recibe ``42501``; queda al menos un admin activo y una sola fila ``rol_cambiado``.
  También por la app (``tenant_session`` real), cuyo aislamiento es ``read committed``.
- (f) Hallazgo H3 de T4: las GUC de esta función fijadas de antemano por la aplicación con
  la empresa B no cambian la salida de las demás funciones ``acceso.*`` de la aplicación ni
  tocan ``membresia``/``refresh_token`` de B.
"""

import hashlib
import threading
import time
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager

import argon2
import pytest
from acceso_db import (
    ADMIN_A,
    ADMIN_B,
    CAMBIANTE_A,
    CONTADOR_A,
    CONTADOR_B,
    TENANT_A,
    TENANT_B,
    AccesoDb,
    Cuenta,
    bearer,
    dispose,
    make_app,
    migrator_execute,
    temporary_acceso_db,
)
from flask import Flask
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Connection, Engine
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from app import db as app_db
from app.auth.credentials import ARGON2_TEST_PARAMS

CAMBIAR = (
    "select rol_resultado, activa_resultado, cambiado "
    "from acceso.cambiar_membresia(:t, :a, :u, :r, :v)"
)
CANDADO = "select pg_advisory_xact_lock(hashtextextended(:k, 0))"
CSRF = {"X-AssetControl-CSRF": "1"}
INEXISTENTE = uuid.UUID("00000000-0000-4000-8000-0000000f0241")

# Las doce GUC de 0004–0026 y las dos de 0033 (lista fijada aquí, no importada).
AUTH_GUCS = (
    "app.auth_email",
    "app.auth_usuario",
    "app.auth_inv_validar",
    "app.auth_inv_aceptar",
    "app.auth_usuario_nuevo",
    "app.auth_tenant_nuevo",
    "app.auth_rec_email",
    "app.auth_rec_usuario",
    "app.auth_rec_clave",
    "app.auth_reset_clave",
    "app.auth_reset_usuario",
    "app.auth_cambio_usuario",
    "app.auth_membresia_tenant",
    "app.auth_membresia_usuario",
)

# Espera máxima de las pruebas de concurrencia hasta ver a la otra conexión esperando el
# candado: menor que el lock_timeout de 5 s de la función.
ESPERA_CANDADO_S = 3.0


# --- fixtures y ayudantes -------------------------------------------------------------


@pytest.fixture(scope="module")
def sql_db(database_residue_guard) -> Iterator[AccesoDb]:
    yield from temporary_acceso_db("cambiar_membresia_sql")


@pytest.fixture(scope="module")
def app_engine(sql_db) -> Iterator[Engine]:
    engine = create_engine(sql_db.app_url, poolclass=NullPool)
    yield engine
    engine.dispose()


@pytest.fixture(scope="module")
def flask_app(sql_db) -> Iterator[Flask]:
    app = make_app(sql_db)
    yield app
    dispose(app)


@pytest.fixture(autouse=True)
def estado_original(sql_db):
    """Cada prueba parte de las membresías del seed y, al terminar, restaura solo `rol` y `activa`
    de las membresías que ya existían. Las pruebas H3 confirman datos que no se deshacen hasta
    borrar la base temporal (usuario y membresía nuevos de `aceptar_invitacion`, invitaciones,
    solicitudes de recuperación y los `password_hash` de CONTADOR_A y CAMBIANTE_A);
    por eso van al final."""
    estado = _membresias(sql_db)
    _limpiar(sql_db)
    yield
    for (tenant, usuario), (rol, activa) in estado.items():
        migrator_execute(
            sql_db,
            "update membresia set rol = :r, activa = :a where tenant_id = :t and usuario_id = :u",
            {"r": rol, "a": activa, "t": tenant, "u": usuario},
        )
    _limpiar(sql_db)


def _limpiar(db: AccesoDb) -> None:
    migrator_execute(db, "delete from membresia_auditoria")
    migrator_execute(db, "delete from refresh_token")


def _membresias(db: AccesoDb) -> dict:
    with db.migrator.connect() as conn:
        filas = conn.execute(text("select tenant_id, usuario_id, rol, activa from membresia"))
        return {(f.tenant_id, f.usuario_id): (f.rol, f.activa) for f in filas}


def _refresh(db: AccesoDb) -> dict:
    with db.migrator.connect() as conn:
        filas = conn.execute(text("select id, membresia_id, revocado_en from refresh_token"))
        return {f.id: (f.membresia_id, f.revocado_en) for f in filas}


def _auditoria(db: AccesoDb) -> list[tuple]:
    with db.migrator.connect() as conn:
        return [
            tuple(f)
            for f in conn.execute(
                text(
                    "select tenant_id, actor_usuario_id, usuario_id, accion, rol_anterior, "
                    "rol_nuevo from membresia_auditoria order by creado_en, id"
                )
            )
        ]


def _insertar_refresh(db: AccesoDb, *cuentas: Cuenta) -> None:
    for cuenta in cuentas:
        migrator_execute(
            db,
            "insert into refresh_token (tenant_id, membresia_id, familia_id, token_hash, "
            "expira_en) select m.tenant_id, m.id, gen_random_uuid(), "
            "decode(md5(random()::text) || md5(random()::text), 'hex'), "
            "now() + interval '1 day' from membresia m where m.usuario_id = :u",
            {"u": cuenta.usuario_id},
        )


@contextmanager
def _sin_cambios(db: AccesoDb) -> Iterator[None]:
    """Ni ``membresia`` ni ``refresh_token`` ni la auditoría cambian en ninguna empresa."""
    membresias, refresh = _membresias(db), _refresh(db)
    yield
    assert _membresias(db) == membresias
    assert _refresh(db) == refresh
    assert _auditoria(db) == []


def _params(tenant, actor, usuario, rol="contador", activa=True) -> dict:
    return {"t": tenant, "a": actor, "u": usuario, "r": rol, "v": activa}


def _codigo(exc: DBAPIError) -> tuple[str | None, str | None]:
    orig = exc.orig
    mensaje = getattr(getattr(orig, "diag", None), "message_primary", None)
    return getattr(orig, "sqlstate", None), mensaje


def _set_gucs(conn: Connection, valores: dict[str, str]) -> None:
    for nombre, valor in valores.items():
        conn.execute(text("select set_config(:n, :v, true)"), {"n": nombre, "v": valor})


def _gucs(conn: Connection) -> dict[str, str]:
    """Valor de las 14 GUC; una GUC nunca definida (``NULL``) cuenta como vacía (``''``):
    tras ``ROLLBACK TO SAVEPOINT`` PostgreSQL la deja definida y vacía."""
    return {
        g: conn.scalar(text("select current_setting(:n, true)"), {"n": g}) or "" for g in AUTH_GUCS
    }


def _gucs_de_b() -> dict[str, str]:
    """Las 14 GUC con valores de la empresa B (lo que dejaría un llamador malicioso)."""
    valores = {g: str(CONTADOR_B.usuario_id) for g in AUTH_GUCS}
    valores.update(
        {
            "app.auth_email": CONTADOR_B.email,
            "app.auth_rec_email": CONTADOR_B.email,
            "app.auth_tenant_nuevo": str(TENANT_B),
            "app.auth_membresia_tenant": str(TENANT_B),
            "app.auth_inv_validar": "0" * 64,
            "app.auth_inv_aceptar": "0" * 64,
            "app.auth_rec_clave": "0" * 64,
            "app.auth_reset_clave": "0" * 64,
        }
    )
    return valores


@contextmanager
def _tx_app(engine: Engine, tenant: uuid.UUID | None = TENANT_A) -> Iterator[Connection]:
    """Transacción del rol de la aplicación con ``app.tenant_id`` (como ``tenant_session``);
    se revierte al salir."""
    with engine.connect() as conn:
        tx = conn.begin()
        try:
            if tenant is not None:
                _set_gucs(conn, {"app.tenant_id": str(tenant)})
            yield conn
        finally:
            tx.rollback()


def _llamar_y_confirmar(engine: Engine, params: dict, tenant=TENANT_A):
    with engine.begin() as conn:
        _set_gucs(conn, {"app.tenant_id": str(tenant)})
        return tuple(conn.execute(text(CAMBIAR), params).one())


def _rechazo(engine: Engine, params: dict, tenant=TENANT_A) -> tuple[str | None, str | None]:
    """Llama a la función en una transacción propia que se revierte; devuelve el error."""
    with _tx_app(engine, tenant) as conn, pytest.raises(DBAPIError) as excinfo:
        conn.execute(text(CAMBIAR), params)
    return _codigo(excinfo.value)


def _esperando_candado(db: AccesoDb, esperadas: int = 1) -> None:
    """Espera (acotado) a que ``esperadas`` conexiones esperen un candado consultivo."""
    limite = time.monotonic() + ESPERA_CANDADO_S
    while time.monotonic() < limite:
        with db.migrator.connect() as conn:
            n = conn.scalar(
                text(
                    "select count(*) from pg_locks l join pg_database d on d.oid = l.database "
                    "where l.locktype = 'advisory' and not l.granted "
                    "and d.datname = current_database()"
                )
            )
        if n >= esperadas:
            return
        time.sleep(0.05)
    pytest.fail("la otra conexión nunca llegó a esperar el candado", pytrace=False)


# --- (a)/(b) aislamiento por tenant y actor --------------------------------------------


@pytest.mark.parametrize("usuario", [CONTADOR_B, ADMIN_B], ids=["contador_b", "admin_b"])
def test_tenant_de_otra_empresa_con_actor_de_a_da_42501(sql_db, app_engine, usuario):
    _insertar_refresh(sql_db, usuario)
    with _sin_cambios(sql_db):
        params = _params(TENANT_B, ADMIN_A.usuario_id, usuario.usuario_id, "contador", False)
        assert _rechazo(app_engine, params) == ("42501", "no_autorizado")
        # Tampoco con app.tenant_id = B (la función no depende de la GUC de la app).
        assert _rechazo(app_engine, params, tenant=TENANT_B) == ("42501", "no_autorizado")


@pytest.mark.parametrize(
    "actor",
    ["contador_a", "admin_desactivado_a", "inexistente", "admin_b"],
)
def test_actor_que_no_es_admin_activo_de_la_empresa_da_42501(sql_db, app_engine, actor):
    if actor == "admin_desactivado_a":
        migrator_execute(
            sql_db,
            "update membresia set activa = false where tenant_id = :t and usuario_id = :u",
            {"t": TENANT_A, "u": CAMBIANTE_A.usuario_id},
        )
    actor_id = {
        "contador_a": CONTADOR_A.usuario_id,
        "admin_desactivado_a": CAMBIANTE_A.usuario_id,
        "inexistente": INEXISTENTE,
        "admin_b": ADMIN_B.usuario_id,
    }[actor]
    objetivo = ADMIN_A if actor != "admin_desactivado_a" else CONTADOR_A
    _insertar_refresh(sql_db, objetivo)
    with _sin_cambios(sql_db):
        for rol, activa in (("contador", False), ("admin", True), ("contador", True)):
            params = _params(TENANT_A, actor_id, objetivo.usuario_id, rol, activa)
            assert _rechazo(app_engine, params) == ("42501", "no_autorizado"), (rol, activa)


@pytest.mark.parametrize(
    ("actor", "esperado"),
    [
        (ADMIN_A, ("42501", "no_autorizado")),
        (ADMIN_B, ("P0002", "usuario_no_encontrado")),
    ],
    ids=["actor_admin_a", "actor_admin_b"],
)
def test_persona_de_a_con_tenant_b_nunca_cambia(sql_db, app_engine, actor, esperado):
    _insertar_refresh(sql_db, CONTADOR_A, CAMBIANTE_A)
    with _sin_cambios(sql_db):
        for usuario in (CONTADOR_A, CAMBIANTE_A):
            params = _params(TENANT_B, actor.usuario_id, usuario.usuario_id, "admin", False)
            assert _rechazo(app_engine, params) == esperado
            assert _rechazo(app_engine, params, tenant=TENANT_B) == esperado


def test_usuario_inexistente_da_p0002_sin_cambios(sql_db, app_engine):
    with _sin_cambios(sql_db):
        params = _params(TENANT_A, ADMIN_A.usuario_id, INEXISTENTE)
        assert _rechazo(app_engine, params) == ("P0002", "usuario_no_encontrado")


def test_control_un_cambio_valido_si_se_aplica_y_se_audita(sql_db, app_engine):
    # Control de las pruebas anteriores: la misma llamada con datos válidos sí cambia.
    fila = _llamar_y_confirmar(
        app_engine, _params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_A.usuario_id, "admin", True)
    )
    assert fila == ("admin", True, True)
    assert _membresias(sql_db)[(TENANT_A, CONTADOR_A.usuario_id)] == ("admin", True)
    assert _auditoria(sql_db) == [
        (
            TENANT_A,
            ADMIN_A.usuario_id,
            CONTADOR_A.usuario_id,
            "rol_cambiado",
            "contador",
            "admin",
        )
    ]


# --- (c) GUC vacías tras éxito, «sin cambios» y rechazo --------------------------------


@pytest.mark.parametrize("previas", [False, True], ids=["sin_previas", "con_gucs_de_b"])
@pytest.mark.parametrize(
    ("params", "cambiado"),
    [
        (_params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_A.usuario_id, "admin", True), True),
        (_params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_A.usuario_id, "contador", False), True),
        (_params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_A.usuario_id, "contador", True), False),
    ],
    ids=["cambio_rol", "desactivar", "sin_cambios"],
)
def test_tras_exito_o_sin_cambios_las_14_gucs_quedan_vacias(app_engine, params, cambiado, previas):
    with _tx_app(app_engine) as conn:
        if previas:
            _set_gucs(conn, _gucs_de_b())
        fila = conn.execute(text(CAMBIAR), params).one()
        assert fila.cambiado is cambiado
        assert {g: v for g, v in _gucs(conn).items() if v} == {}


RECHAZOS = {
    "tenant_b": _params(TENANT_B, ADMIN_A.usuario_id, CONTADOR_B.usuario_id),
    "actor_contador": _params(TENANT_A, CONTADOR_A.usuario_id, ADMIN_A.usuario_id),
    "actor_inexistente": _params(TENANT_A, INEXISTENTE, CONTADOR_A.usuario_id),
    "cambio_propio": _params(TENANT_A, ADMIN_A.usuario_id, ADMIN_A.usuario_id),
    "usuario_inexistente": _params(TENANT_A, ADMIN_A.usuario_id, INEXISTENTE),
    "persona_de_otra_empresa": _params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_B.usuario_id),
}


@pytest.mark.parametrize("previas", [False, True], ids=["sin_previas", "con_gucs_de_b"])
@pytest.mark.parametrize("caso", list(RECHAZOS))
def test_tras_un_rechazo_las_14_gucs_quedan_como_antes(sql_db, app_engine, caso, previas):
    # En los rechazos, `ROLLBACK TO SAVEPOINT` deshace por sí mismo cualquier `set_config` hecho
    # dentro de la función (lo garantiza PostgreSQL), así que estas aserciones documentan lo que
    # ve la app; la parte que detecta regresiones de vaciado es la de éxito/«sin cambios».
    antes_valores = _gucs_de_b() if previas else {}
    with _sin_cambios(sql_db), _tx_app(app_engine) as conn:
        _set_gucs(conn, antes_valores)
        antes = _gucs(conn)
        conn.execute(text("savepoint antes_de_cambiar"))
        with pytest.raises(DBAPIError) as excinfo:
            conn.execute(text(CAMBIAR), RECHAZOS[caso])
        conn.execute(text("rollback to savepoint antes_de_cambiar"))
        assert _codigo(excinfo.value)[0] in {"42501", "P0001", "P0002"}
        despues = _gucs(conn)
    assert despues == antes
    if not previas:
        assert {g: v for g, v in despues.items() if v} == {}


def test_tras_candado_ocupado_las_14_gucs_quedan_como_antes(sql_db, app_engine):
    with app_engine.connect() as otra, otra.begin():
        otra.execute(text(CANDADO), {"k": f"plataforma_membresia:{TENANT_A}"})
        with _sin_cambios(sql_db), _tx_app(app_engine) as conn:
            antes = _gucs(conn)
            conn.execute(text("savepoint antes_de_cambiar"))
            with pytest.raises(DBAPIError) as excinfo:
                conn.execute(
                    text(CAMBIAR),
                    _params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_A.usuario_id),
                )
            conn.execute(text("rollback to savepoint antes_de_cambiar"))
            assert _codigo(excinfo.value) == ("55P03", "membresia_ocupada")
            assert _gucs(conn) == antes


# --- (d) candado real ocupado ---------------------------------------------------------


def test_candado_ocupado_por_otra_conexion_da_55p03_sin_cambios(sql_db, app_engine):
    _insertar_refresh(sql_db, CONTADOR_A)
    with app_engine.connect() as otra, otra.begin():
        otra.execute(text(CANDADO), {"k": f"plataforma_membresia:{TENANT_A}"})
        with _sin_cambios(sql_db):
            inicio = time.monotonic()
            params = _params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_A.usuario_id, "admin", False)
            assert _rechazo(app_engine, params) == ("55P03", "membresia_ocupada")
            # Esperó el lock_timeout (5 s) y no más.
            assert 4.0 <= time.monotonic() - inicio < 15.0


def test_candado_de_otra_empresa_no_bloquea(sql_db, app_engine):
    with app_engine.connect() as otra, otra.begin():
        otra.execute(text(CANDADO), {"k": f"plataforma_membresia:{TENANT_B}"})
        fila = _llamar_y_confirmar(
            app_engine,
            _params(TENANT_A, ADMIN_A.usuario_id, CONTADOR_A.usuario_id, "admin", True),
        )
    assert fila == ("admin", True, True)


def test_candado_ocupado_por_la_api_da_503_sin_auditoria(sql_db, app_engine, flask_app):
    client = flask_app.test_client(use_cookies=False)
    _insertar_refresh(sql_db, CONTADOR_A)
    with app_engine.connect() as otra, otra.begin():
        otra.execute(text(CANDADO), {"k": f"plataforma_membresia:{TENANT_A}"})
        with _sin_cambios(sql_db):
            respuesta = client.put(
                f"/usuarios/{CONTADOR_A.usuario_id}",
                json={"rol": "admin", "activa": False},
                headers={**bearer(ADMIN_A, TENANT_A), **CSRF},
            )
            assert respuesta.status_code == 503
            assert "membresia_ocupada" not in respuesta.get_data(as_text=True)


# --- (e) carrera de degradación mutua --------------------------------------------------


def _admins_activos(db: AccesoDb) -> list[uuid.UUID]:
    return sorted(
        usuario
        for (tenant, usuario), (rol, activa) in _membresias(db).items()
        if tenant == TENANT_A and rol == "admin" and activa
    )


def _en_hilo(objetivo: Callable[[], object]) -> tuple[threading.Thread, dict]:
    salida: dict = {}

    def correr() -> None:
        try:
            salida["valor"] = objetivo()
        except BaseException as exc:  # noqa: BLE001 - se revisa en el hilo principal
            salida["error"] = exc

    hilo = threading.Thread(target=correr, daemon=True)
    hilo.start()
    return hilo, salida


def _resultado(salida: dict):
    if "error" in salida:
        error = salida["error"]
        if isinstance(error, DBAPIError):
            return _codigo(error)
        raise error
    return salida["valor"]


def _degradar(engine: Engine, actor: Cuenta, usuario: Cuenta) -> Callable[[], object]:
    params = _params(TENANT_A, actor.usuario_id, usuario.usuario_id, "contador", True)
    return lambda: _llamar_y_confirmar(engine, params)


def test_carrera_ordenada_el_segundo_recibe_42501(sql_db, app_engine):
    _insertar_refresh(sql_db, ADMIN_A, CAMBIANTE_A)
    with app_engine.connect() as primera:
        tx = primera.begin()
        _set_gucs(primera, {"app.tenant_id": str(TENANT_A)})
        fila = primera.execute(
            text(CAMBIAR),
            _params(TENANT_A, ADMIN_A.usuario_id, CAMBIANTE_A.usuario_id, "contador", True),
        ).one()
        assert tuple(fila) == ("contador", True, True)
        hilo, salida = _en_hilo(_degradar(app_engine, CAMBIANTE_A, ADMIN_A))
        _esperando_candado(sql_db)
        tx.commit()
    hilo.join(timeout=10)
    assert not hilo.is_alive()
    assert _resultado(salida) == ("42501", "no_autorizado")
    assert _admins_activos(sql_db) == [ADMIN_A.usuario_id]
    assert _auditoria(sql_db) == [
        (
            TENANT_A,
            ADMIN_A.usuario_id,
            CAMBIANTE_A.usuario_id,
            "rol_cambiado",
            "admin",
            "contador",
        )
    ]


def test_carrera_simultanea_solo_uno_gana(sql_db, app_engine):
    barrera = threading.Barrier(2)

    def con_barrera(objetivo):
        def correr():
            barrera.wait(timeout=5)
            return objetivo()

        return correr

    hilos = [
        _en_hilo(con_barrera(_degradar(app_engine, ADMIN_A, CAMBIANTE_A))),
        _en_hilo(con_barrera(_degradar(app_engine, CAMBIANTE_A, ADMIN_A))),
    ]
    resultados = []
    for hilo, salida in hilos:
        hilo.join(timeout=15)
        assert not hilo.is_alive()
        resultados.append(_resultado(salida))
    assert sorted(resultados, key=str) == sorted(
        [("contador", True, True), ("42501", "no_autorizado")], key=str
    )
    admins = _admins_activos(sql_db)
    assert len(admins) == 1
    auditoria = _auditoria(sql_db)
    assert len(auditoria) == 1
    assert auditoria[0][1:2] == (admins[0],)
    assert auditoria[0][3:] == ("rol_cambiado", "admin", "contador")


def test_carrera_por_la_app_con_tenant_session_read_committed(sql_db, flask_app):
    _insertar_refresh(sql_db, ADMIN_A, CAMBIANTE_A)
    soltar = threading.Event()
    listo = threading.Event()
    aislamiento: dict = {}

    def primero():
        with flask_app.app_context(), app_db.tenant_session(TENANT_A) as session:
            conexion = Session.connection(session)
            aislamiento["primero"] = conexion.scalar(text("show transaction_isolation"))
            resultado = app_db.cambiar_membresia(
                session,
                CAMBIANTE_A.usuario_id,
                actor_id=ADMIN_A.usuario_id,
                rol="contador",
                activa=True,
            )
            listo.set()
            assert soltar.wait(timeout=10)
            return resultado

    def segundo():
        with flask_app.app_context(), app_db.tenant_session(TENANT_A) as session:
            conexion = Session.connection(session)
            aislamiento["segundo"] = conexion.scalar(text("show transaction_isolation"))
            try:
                return app_db.cambiar_membresia(
                    session,
                    ADMIN_A.usuario_id,
                    actor_id=CAMBIANTE_A.usuario_id,
                    rol="contador",
                    activa=True,
                )
            except app_db.MembresiaRechazada as exc:
                return exc.codigo

    hilo1, salida1 = _en_hilo(primero)
    assert listo.wait(timeout=10)
    hilo2, salida2 = _en_hilo(segundo)
    _esperando_candado(sql_db)
    soltar.set()
    for hilo in (hilo1, hilo2):
        hilo.join(timeout=15)
        assert not hilo.is_alive()

    assert aislamiento == {"primero": "read committed", "segundo": "read committed"}
    assert _resultado(salida1) == app_db.ResultadoCambioMembresia(
        rol="contador", activa=True, cambiado=True
    )
    assert _resultado(salida2) == "no_autorizado"
    assert _admins_activos(sql_db) == [ADMIN_A.usuario_id]
    assert [fila[3] for fila in _auditoria(sql_db)] == ["rol_cambiado"]


# --- (f) H3: las GUC de esta función no alteran las demás funciones acceso.* ----------

_HASHER = argon2.PasswordHasher.from_parameters(ARGON2_TEST_PARAMS)


def _clave() -> tuple[str, bytes]:
    """``(clave que envía la app, hash que guarda la base)``: doble sha256 (I1)."""
    clave = hashlib.sha256(uuid.uuid4().hex.encode()).hexdigest()
    return clave, hashlib.sha256(bytes.fromhex(clave)).digest()


def _invitar(db: AccesoDb) -> str:
    clave, guardado = _clave()
    migrator_execute(
        db,
        "insert into invitacion (tenant_id, email, rol, token_hash, creada_por, expira_en) "
        "values (:t, :e, 'contador', :h, :c, now() + interval '1 day')",
        {
            "t": TENANT_A,
            "e": f"h3.{uuid.uuid4().hex[:10]}@ejemplo.test",
            "h": guardado,
            "c": ADMIN_A.usuario_id,
        },
    )
    return clave


def _hash_de(db: AccesoDb, cuenta: Cuenta) -> str:
    with db.migrator.connect() as conn:
        return conn.scalar(
            text("select password_hash from usuario where id = :u"), {"u": cuenta.usuario_id}
        )


GUCS_H3 = {
    "app.auth_membresia_tenant": str(TENANT_B),
    "app.auth_membresia_usuario": str(CONTADOR_B.usuario_id),
}


def _de_b(db: AccesoDb) -> tuple[dict, dict]:
    membresias = {k: v for k, v in _membresias(db).items() if k[0] == TENANT_B}
    with db.migrator.connect() as conn:
        refresh = {
            f.id: (f.membresia_id, f.revocado_en)
            for f in conn.execute(
                text(
                    "select id, membresia_id, revocado_en from refresh_token where tenant_id = :t"
                ),
                {"t": TENANT_B},
            )
        }
    return membresias, refresh


def _llamada_app(
    engine: Engine,
    sql: str,
    params: dict,
    *,
    gucs: bool,
    confirmar: bool,
    tenant: uuid.UUID | None = None,
):
    """Llama como la aplicación (sin tenant, o con el de la sesión) y devuelve las filas."""
    with engine.connect() as conn:
        tx = conn.begin()
        try:
            if tenant is not None:
                _set_gucs(conn, {"app.tenant_id": str(tenant)})
            if gucs:
                _set_gucs(conn, GUCS_H3)
            filas = [tuple(f) for f in conn.execute(text(sql), params).all()]
        except BaseException:
            tx.rollback()
            raise
        if confirmar:
            tx.commit()
        else:
            tx.rollback()
        return filas


def _sin_y_con_gucs(sql_db, app_engine, sql: str, params: dict, tenant=None):
    """Salida sin las GUC (revertida) y con ellas (confirmada); B no cambia."""
    sin = _llamada_app(app_engine, sql, params, gucs=False, confirmar=False, tenant=tenant)
    antes_b = _de_b(sql_db)
    con = _llamada_app(app_engine, sql, params, gucs=True, confirmar=True, tenant=tenant)
    assert _de_b(sql_db) == antes_b
    return sin, con


@pytest.fixture
def refresh_en_b(sql_db):
    _insertar_refresh(sql_db, CONTADOR_B, ADMIN_B, CONTADOR_A, CAMBIANTE_A)


@pytest.mark.parametrize("cuenta", [ADMIN_A, CONTADOR_B, ADMIN_B], ids=lambda c: c.nombre)
def test_h3_buscar_login_igual_con_las_gucs_de_b(sql_db, app_engine, refresh_en_b, cuenta):
    sql = "select usuario_id, password_hash, activo, tenant_id, rol from acceso.buscar_login(:e)"
    sin, con = _sin_y_con_gucs(sql_db, app_engine, sql, {"e": cuenta.email})
    assert con == sin
    assert len(sin) == 1


def test_h3_validar_invitacion_igual_con_las_gucs_de_b(sql_db, app_engine, refresh_en_b):
    clave = _invitar(sql_db)
    for valor, esperado in ((clave, True), (_clave()[0], False)):
        sin, con = _sin_y_con_gucs(
            sql_db, app_engine, "select acceso.validar_invitacion(:c)", {"c": valor}
        )
        assert sin == con == [(esperado,)]


def test_h3_aceptar_invitacion_igual_con_las_gucs_de_b(sql_db, app_engine, refresh_en_b):
    clave = _invitar(sql_db)
    sql = "select usuario_id, tenant_id, rol from acceso.aceptar_invitacion(:c, :n, :p)"
    sin, con = _sin_y_con_gucs(
        sql_db, app_engine, sql, {"c": clave, "n": "Persona H3", "p": _HASHER.hash("x-H3-1")}
    )
    assert len(sin) == len(con) == 1
    # El usuario_id es nuevo en cada llamada; lo demás es igual.
    assert sin[0][1:] == con[0][1:] == (TENANT_A, "contador")


def test_h3_solicitar_recuperacion_igual_con_las_gucs_de_b(sql_db, app_engine, refresh_en_b):
    sql = "select acceso.solicitar_recuperacion(:e, :c)"
    for cuenta, esperado in ((CONTADOR_A, True), (CONTADOR_B, True)):
        sin, con = _sin_y_con_gucs(sql_db, app_engine, sql, {"e": cuenta.email, "c": _clave()[0]})
        assert sin == con == [(esperado,)]


def test_h3_restablecer_contrasena_igual_con_las_gucs_de_b(sql_db, app_engine, refresh_en_b):
    clave = _clave()[0]
    with app_engine.begin() as conn:
        assert conn.scalar(
            text("select acceso.solicitar_recuperacion(:e, :c)"),
            {"e": CONTADOR_A.email, "c": clave},
        )
    sql = "select acceso.restablecer_contrasena(:c, :p)"
    sin, con = _sin_y_con_gucs(sql_db, app_engine, sql, {"c": clave, "p": _HASHER.hash("x-H3-2")})
    assert sin == con == [(CONTADOR_A.usuario_id,)]


def test_h3_cambiar_password_propio_igual_con_las_gucs_de_b(sql_db, app_engine, refresh_en_b):
    sql = "select acceso.cambiar_password_propio(:u, :t, :a, :n)"
    params = {
        "u": CAMBIANTE_A.usuario_id,
        "t": TENANT_A,
        "a": _hash_de(sql_db, CAMBIANTE_A),
        "n": _HASHER.hash("x-H3-3"),
    }
    sin, con = _sin_y_con_gucs(sql_db, app_engine, sql, params, tenant=TENANT_A)
    assert sin == con == [(True,)]
