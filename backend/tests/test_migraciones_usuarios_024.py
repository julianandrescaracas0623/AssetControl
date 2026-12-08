"""Spec 024, T2: pruebas de las migraciones 0033 y 0034 (A21, A22) al patrón de 0027–0032.

Van en un archivo propio y no en ``test_migrations.py`` porque ese archivo tiene cambios sin
publicar de otra spec (026) en el árbol compartido; se reutilizan sus ayudantes y fixtures
importándolos. Las pruebas migran a revisiones explícitas (0032, 0033, 0034), nunca a
``head``: pasan igual con o sin migraciones posteriores a 0034.

Todo corre en bases temporales que crea y borra el rol migrador (``empty_database``, vigilado
por ``database_residue_guard``) o en transacciones revertidas; solo datos sintéticos.
"""

import uuid

import pytest
import test_migrations
from alembic import command
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL
from sqlalchemy.pool import NullPool
from test_migrations import (
    APP_ROLE_VAR,
    BACKEND_DIR,
    PASSWORD_USUARIO_HEAD_FUNCTION_NAMES,
    _empresas_state,
    _FakeOp,
    _load_migration,
    _public_state,
    alembic_config,
)

# Fixtures de ``test_migrations.py`` que usan estas pruebas: pytest los registra al verlos en
# el módulo. Se asignan (no se importan por nombre) para que ruff no los marque como
# redefinidos por los parámetros de las pruebas (F811).
app_role = test_migrations.app_role
empty_database = test_migrations.empty_database
migrate_env = test_migrations.migrate_env
temp_roles = test_migrations.temp_roles

VERSIONS = BACKEND_DIR / "migrations" / "versions"
MIGRATION_0026 = VERSIONS / "0026_sesiones_validas_desde.py"
MIGRATION_0033 = VERSIONS / "0033_usuarios_cambiar_membresia.py"
MIGRATION_0034 = VERSIONS / "0034_membresia_auditoria.py"

REV_0032 = "0032_plataforma_password_usuario"
REV_0033 = "0033_usuarios_cambiar_membresia"
REV_0034 = "0034_membresia_auditoria"

POLICIES_0033 = [
    ("membresia", "dueno_membresia_cambiar"),
    ("membresia", "dueno_membresia_cambiar_leer"),
    ("refresh_token", "dueno_refresh_cambiar_leer"),
    ("refresh_token", "dueno_refresh_cambiar_revocar"),
]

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

CAMBIAR = (
    "select rol_resultado, activa_resultado, cambiado "
    "from acceso.cambiar_membresia(:t, :a, :u, :r, :v)"
)
SEED_TABLES = ("tenant", "usuario", "membresia", "refresh_token")


# --- ayudantes -------------------------------------------------------------------------------


def _function_meta(url: URL) -> dict[str, object] | None:
    """Dueño, atributos, configuración, ACL y firma de ``acceso.cambiar_membresia``."""
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            row = conn.execute(
                text(
                    "select pg_get_userbyid(p.proowner), p.prosecdef, p.proisstrict, "
                    "p.proconfig, p.proacl::text, pg_get_function_identity_arguments(p.oid) "
                    "from pg_proc p join pg_namespace n on n.oid = p.pronamespace "
                    "where n.nspname = 'acceso' and p.proname = 'cambiar_membresia'"
                )
            ).one_or_none()
    finally:
        engine.dispose()
    if row is None:
        return None
    owner, secdef, strict, config, acl, args = row
    grantees = sorted({entry.split("=", 1)[0] for entry in acl.strip("{}").split(",")})
    return {
        "owner": owner,
        "secdef": secdef,
        "strict": strict,
        "config": sorted(config or []),
        "grantees": grantees,
        "args": args,
    }


def _audit_table_exists(url: URL) -> bool:
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            return conn.scalar(text("select to_regclass('public.membresia_auditoria')")) is not None
    finally:
        engine.dispose()


def _seed_company(url: URL) -> dict[str, uuid.UUID]:
    """Empresa sintética: dos admins activos, un contador activo y un refresh vivo del contador.

    La inserta el migrador (dueño de las tablas) quitando y devolviendo ``FORCE`` en la misma
    transacción, como las demás pruebas de migraciones.
    """
    ids = {
        "tenant": uuid.uuid4(),
        "actor": uuid.uuid4(),
        "otro_admin": uuid.uuid4(),
        "contador": uuid.uuid4(),
    }
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.begin() as conn:
            for table in SEED_TABLES:
                conn.exec_driver_sql(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
            conn.execute(
                text("insert into tenant (id, nombre) values (:t, 'Empresa 024')"),
                {"t": ids["tenant"]},
            )
            for key, rol in (("actor", "admin"), ("otro_admin", "admin"), ("contador", "contador")):
                conn.execute(
                    text(
                        "insert into usuario (id, email, nombre, password_hash) "
                        "values (:u, :e, 'Persona 024', 'h')"
                    ),
                    {"u": ids[key], "e": f"{key}.024.{uuid.uuid4().hex[:6]}@ejemplo.test"},
                )
                conn.execute(
                    text("insert into membresia (tenant_id, usuario_id, rol) values (:t, :u, :r)"),
                    {"t": ids["tenant"], "u": ids[key], "r": rol},
                )
            conn.execute(
                text(
                    "insert into refresh_token "
                    "(tenant_id, membresia_id, familia_id, token_hash, expira_en) "
                    "select m.tenant_id, m.id, gen_random_uuid(), "
                    "sha256(convert_to(:h, 'UTF8')), now() + interval '1 day' "
                    "from membresia m where m.tenant_id = :t and m.usuario_id = :u"
                ),
                {"t": ids["tenant"], "u": ids["contador"], "h": uuid.uuid4().hex},
            )
            for table in SEED_TABLES:
                conn.exec_driver_sql(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
    finally:
        engine.dispose()
    return ids


def _change_as_app(app_url: URL, ids, usuario: str, rol: str, activa: bool) -> tuple:
    """Llama a la función como la aplicación (único rol con ``EXECUTE``)."""
    engine = create_engine(app_url, poolclass=NullPool)
    try:
        with engine.begin() as conn:
            return tuple(
                conn.execute(
                    text(CAMBIAR),
                    {
                        "t": ids["tenant"],
                        "a": ids["actor"],
                        "u": ids[usuario],
                        "r": rol,
                        "v": activa,
                    },
                ).one()
            )
    finally:
        engine.dispose()


def _company_state(url: URL, tenant: uuid.UUID) -> tuple[list[tuple], list[tuple]]:
    """(usuario, rol, activa) de las membresías y (usuario, revocado) de sus refresh."""
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            for table in ("membresia", "refresh_token"):
                conn.exec_driver_sql(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
            membresias = sorted(
                tuple(row)
                for row in conn.execute(
                    text("select usuario_id, rol, activa from membresia where tenant_id = :t"),
                    {"t": tenant},
                )
            )
            refresh = sorted(
                tuple(row)
                for row in conn.execute(
                    text(
                        "select m.usuario_id, r.revocado_en is not null from refresh_token r "
                        "join membresia m on m.id = r.membresia_id where r.tenant_id = :t"
                    ),
                    {"t": tenant},
                )
            )
            conn.rollback()  # devuelve FORCE
    finally:
        engine.dispose()
    return membresias, refresh


def _audit_rows(url: URL, tenant: uuid.UUID) -> list[tuple]:
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            conn.exec_driver_sql("ALTER TABLE membresia_auditoria NO FORCE ROW LEVEL SECURITY")
            rows = sorted(
                tuple(row)
                for row in conn.execute(
                    text(
                        "select usuario_id, accion, rol_anterior, rol_nuevo "
                        "from membresia_auditoria where tenant_id = :t"
                    ),
                    {"t": tenant},
                )
            )
            conn.rollback()  # devuelve FORCE
    finally:
        engine.dispose()
    return rows


def _run_without_auth_owner(migration, patched, migration_database_url, app_role_name, mp, step):
    """Ejecuta ``upgrade``/``downgrade`` con un ``auth_owner`` inexistente; se revierte."""
    mp.setenv(APP_ROLE_VAR, app_role_name)
    missing = f"dueno_falta_{uuid.uuid4().hex[:6]}"
    engine = create_engine(migration_database_url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            tx = conn.begin()
            try:
                mp.setattr(migration, "op", _FakeOp(conn))
                mp.setattr(patched, "AUTH_OWNER", missing)
                with pytest.raises(RuntimeError) as excinfo:
                    getattr(migration, step)()
            finally:
                tx.rollback()
    finally:
        engine.dispose()
    return excinfo


# --- 0033_usuarios_cambiar_membresia (A21) ---------------------------------------------------


def test_0033_up_down_up_touches_only_its_objects(migrate_env, app_role):
    config = alembic_config()
    command.upgrade(config, REV_0032)
    tables_before = _public_state(migrate_env)[0]
    before = _empresas_state(migrate_env)
    assert "cambiar_membresia" not in before["bodies"]
    assert _function_meta(migrate_env) is None

    command.upgrade(config, REV_0033)
    after = _empresas_state(migrate_env)
    # Ninguna tabla nueva; solo la versión avanza.
    assert _public_state(migrate_env) == (tables_before, [REV_0033])
    assert sorted(after["bodies"]) == sorted(
        [*PASSWORD_USUARIO_HEAD_FUNCTION_NAMES, "cambiar_membresia"]
    )
    for name in before["bodies"]:
        assert after["bodies"][name] == before["bodies"][name], name
        assert after["acls"][name] == before["acls"][name], name
    # Solo las cuatro políticas, todas para auth_owner.
    assert set(before["policies"]) <= set(after["policies"])
    added = sorted(set(after["policies"]) - set(before["policies"]))
    assert sorted((p[0], p[1]) for p in added) == POLICIES_0033
    assert all(p[2] == "{auth_owner}" for p in added)
    assert after["tenant_acl"] == before["tenant_acl"]
    assert after["tenant_columns"] == before["tenant_columns"]
    # Solo el GRANT UPDATE (rol, activa) ON membresia a auth_owner.
    assert set(before["owner_columns"]) <= set(after["owner_columns"])
    assert sorted(set(after["owner_columns"]) - set(before["owner_columns"])) == [
        ("auth_owner", "membresia", "activa", "UPDATE"),
        ("auth_owner", "membresia", "rol", "UPDATE"),
    ]
    # Sin CREATE residual en acceso ni membresías del migrador (C5/C8).
    assert after["leftovers"] == (False, False, 0)
    # La función: dueña auth_owner, SECURITY DEFINER, STRICT, search_path y lock_timeout,
    # EXECUTE solo para la aplicación (y su dueño); nada para PUBLIC.
    meta = _function_meta(migrate_env)
    assert meta == {
        "owner": "auth_owner",
        "secdef": True,
        "strict": True,
        "config": ["lock_timeout=5s", "search_path=pg_catalog, pg_temp"],
        "grantees": sorted(["auth_owner", app_role]),
        "args": "p_tenant uuid, p_actor uuid, p_usuario uuid, p_rol text, p_activa boolean",
    }
    assert "" not in meta["grantees"]  # PUBLIC aparecería como «=X/...»

    command.downgrade(config, REV_0032)
    assert _public_state(migrate_env) == (tables_before, [REV_0032])
    assert _empresas_state(migrate_env) == before
    assert _function_meta(migrate_env) is None

    command.upgrade(config, REV_0033)
    assert _empresas_state(migrate_env) == after
    assert _function_meta(migrate_env) == meta


def test_0033_downgrade_keeps_the_changed_roles_and_activations(migrate_env, app_database_url):
    # El downgrade no borra datos: los cambios hechos por la función se conservan.
    config = alembic_config()
    command.upgrade(config, REV_0033)
    ids = _seed_company(migrate_env)
    app_url = app_database_url.set(database=migrate_env.database)

    assert _change_as_app(app_url, ids, "otro_admin", "contador", True) == ("contador", True, True)
    assert _change_as_app(app_url, ids, "contador", "contador", False) == (
        "contador",
        False,
        True,
    )
    esperado = (
        sorted(
            [
                (ids["actor"], "admin", True),
                (ids["otro_admin"], "contador", True),
                (ids["contador"], "contador", False),
            ]
        ),
        [(ids["contador"], True)],  # el refresh del desactivado quedó revocado
    )
    assert _company_state(migrate_env, ids["tenant"]) == esperado

    command.downgrade(config, REV_0032)
    assert _public_state(migrate_env)[1] == [REV_0032]
    assert _company_state(migrate_env, ids["tenant"]) == esperado


def test_0033_failed_statement_does_not_leak_the_sql(migration_database_url):
    migration = _load_migration(MIGRATION_0033, "migration_0033_leak_024")
    secret = f"centinela_{uuid.uuid4().hex[:8]}"
    engine = create_engine(migration_database_url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            with pytest.raises(RuntimeError) as excinfo:
                migration.execute_statements(
                    conn, ["SELECT 1", f'GRANT SELECT ON no_existe TO "{secret}"']
                )
    finally:
        engine.dispose()
    message = str(excinfo.value)
    assert "0033" in message
    assert "sentencia 2 de 2" in message
    assert "centinela" not in message
    assert "no_existe" not in message
    assert excinfo.value.__cause__ is None


@pytest.mark.parametrize("step", ["upgrade", "downgrade"])
def test_0033_without_auth_owner_fails_with_a_clear_message(
    migration_database_url, app_database_url, monkeypatch, step
):
    migration = _load_migration(MIGRATION_0033, "migration_0033_owner_024")
    excinfo = _run_without_auth_owner(
        migration, migration, migration_database_url, app_database_url.username, monkeypatch, step
    )
    message = str(excinfo.value)
    assert message.startswith("Falta el rol dueno_falta_")
    assert "01-app-role.sh" in message
    assert "0033" not in message  # no llegó a ejecutar ninguna sentencia


def test_0033_body_clears_every_auth_guc():
    migration = _load_migration(MIGRATION_0033, "migration_0033_gucs_024")
    migration_0026 = _load_migration(MIGRATION_0026, "migration_0026_for_0033_024")
    # Las doce de 0004–0026, en el mismo orden, más las dos propias: catorce, sin repetir.
    assert migration.AUTH_GUCS == AUTH_GUCS
    assert migration.AUTH_GUCS[:12] == migration_0026.AUTH_GUCS
    assert len(set(migration.AUTH_GUCS)) == 14
    for guc in AUTH_GUCS:
        assert f"'{guc}'" in migration._CLEAR, guc
    for module in (migration, _load_migration(MIGRATION_0034, "migration_0034_gucs_024")):
        cuerpo = module.CREATE_FUNCTION.split("$fn$")[1]
        # Al entrar (antes de fijar sus GUC) y antes de cada salida normal (idéntico y cambio).
        assert cuerpo.count(migration._CLEAR) == 3
        primero = cuerpo.index(migration._CLEAR)
        assert primero == cuerpo.index("BEGIN") + len("BEGIN\n    ")
        assert primero < cuerpo.index("set_config('app.auth_membresia_tenant'")
        for salida in ("RETURN QUERY SELECT v_rol, v_activa, false;", "RETURN QUERY SELECT p_rol"):
            fin = cuerpo.index(salida)
            assert cuerpo.rindex(migration._CLEAR, 0, fin) > cuerpo.rindex("\n    IF", 0, fin)


# --- 0034_membresia_auditoria (A22, R4) ------------------------------------------------------


def test_0034_failed_statement_does_not_leak_the_sql(migration_database_url):
    migration = _load_migration(MIGRATION_0034, "migration_0034_leak_024")
    secret = f"centinela_{uuid.uuid4().hex[:8]}"
    engine = create_engine(migration_database_url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            with pytest.raises(RuntimeError) as excinfo:
                migration._execute(conn, ["SELECT 1", f'GRANT SELECT ON no_existe TO "{secret}"'])
    finally:
        engine.dispose()
    message = str(excinfo.value)
    assert "0034" in message
    assert "sentencia 2 de 2" in message
    assert "centinela" not in message
    assert "no_existe" not in message
    assert excinfo.value.__cause__ is None


@pytest.mark.parametrize("step", ["upgrade", "downgrade"])
def test_0034_without_auth_owner_fails_with_a_clear_message(
    migration_database_url, app_database_url, monkeypatch, step
):
    migration = _load_migration(MIGRATION_0034, "migration_0034_owner_024")
    # 0034 comprueba los roles con las funciones de 0033 (``_m33``): se cambia el nombre ahí.
    excinfo = _run_without_auth_owner(
        migration,
        migration._m33,
        migration_database_url,
        app_database_url.username,
        monkeypatch,
        step,
    )
    message = str(excinfo.value)
    assert message.startswith("Falta el rol dueno_falta_")
    assert "01-app-role.sh" in message
    assert "0034" not in message  # no llegó a ejecutar ninguna sentencia
    assert "membresia_auditoria" not in message


# --- T7 (C1, H2): el downgrade de 0034 no borra el historial sin permiso explícito (A30, R10) --

CONSENT_VAR = "DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA"
AUDIT_TABLE = "membresia_auditoria"
# Huella de la lista de sentencias de ``upgrade()`` de 0034 con nombres fijos: T7 solo cambia
# ``downgrade()`` y el ``upgrade()`` de una migración ya aplicada no puede cambiar.
UPGRADE_0034_SHA = "f059e25040025efac55e8c4801d05e6741d6f036a2249644eb11d845316cae77"


def _audit_force(url: URL) -> tuple[bool, bool] | None:
    """(RLS habilitada, RLS forzada) de la tabla de auditoría; ``None`` si no existe."""
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            row = conn.execute(
                text(
                    "select relrowsecurity, relforcerowsecurity from pg_class "
                    "where oid = to_regclass('public.membresia_auditoria')"
                )
            ).one_or_none()
    finally:
        engine.dispose()
    return None if row is None else tuple(row)


def _company_with_audit_rows(migrate_env, app_database_url) -> dict[str, uuid.UUID]:
    """Sube a 0034 y deja dos filas de auditoría escritas por la función (como la app)."""
    command.upgrade(alembic_config(), REV_0034)
    ids = _seed_company(migrate_env)
    app_url = app_database_url.set(database=migrate_env.database)
    _change_as_app(app_url, ids, "otro_admin", "contador", True)
    _change_as_app(app_url, ids, "contador", "contador", False)
    assert _audit_rows(migrate_env, ids["tenant"]) == sorted(
        [
            (ids["otro_admin"], "rol_cambiado", "admin", "contador"),
            (ids["contador"], "usuario_desactivado", None, None),
        ]
    )
    return ids


def _migrator_skips_rls(url: URL) -> bool:
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            return bool(
                conn.scalar(
                    text(
                        "select rolsuper or rolbypassrls from pg_roles where rolname = current_user"
                    )
                )
            )
    finally:
        engine.dispose()


def _assert_no_sql(message: str) -> None:
    for word in ("SELECT", "ALTER", "FORCE", "DROP", "select", "exists", "tenant_id"):
        assert word not in message, word


@pytest.mark.parametrize("value", [None, "1", "SI", "true", "sí", " si"])
def test_0034_downgrade_refuses_while_the_audit_has_rows(
    migrate_env, app_database_url, monkeypatch, value
):
    ids = _company_with_audit_rows(migrate_env, app_database_url)
    if value is None:
        monkeypatch.delenv(CONSENT_VAR, raising=False)
    else:
        monkeypatch.setenv(CONSENT_VAR, value)
    if not _migrator_skips_rls(migrate_env):
        # R10: con FORCE el migrador (dueño, sin BYPASSRLS ni política) no ve las filas;
        # la guarda tiene que quitar FORCE dentro de su transacción para verlas.
        engine = create_engine(migrate_env, poolclass=NullPool)
        try:
            with engine.connect() as conn:
                assert not conn.scalar(text("select exists (select 1 from membresia_auditoria)"))
        finally:
            engine.dispose()

    with pytest.raises(RuntimeError) as excinfo:
        command.downgrade(alembic_config(), REV_0033)

    message = str(excinfo.value)
    assert message == (
        "El downgrade de 0034 borraría el historial de membresia_auditoria. "
        "Si es intencional, define DOWNGRADE_BORRAR_MEMBRESIA_AUDITORIA=si."
    )
    _assert_no_sql(message)
    assert str(ids["tenant"]) not in message
    assert excinfo.value.__cause__ is None
    assert excinfo.value.__context__ is None
    # Nada cambió: sigue en 0034, con la tabla, sus filas, la RLS forzada y la función nueva.
    assert _public_state(migrate_env)[1] == [REV_0034]
    assert _audit_force(migrate_env) == (True, True)
    assert len(_audit_rows(migrate_env, ids["tenant"])) == 2
    assert _function_meta(migrate_env)["owner"] == "auth_owner"


def test_0034_downgrade_with_consent_drops_the_audit(migrate_env, app_database_url, monkeypatch):
    ids = _company_with_audit_rows(migrate_env, app_database_url)
    monkeypatch.setenv(CONSENT_VAR, "si")

    command.downgrade(alembic_config(), REV_0033)

    # Baja como antes: la tabla (con su historial) desaparece y los cambios de rol y
    # activación se conservan.
    assert _public_state(migrate_env)[1] == [REV_0033]
    assert not _audit_table_exists(migrate_env)
    assert _company_state(migrate_env, ids["tenant"])[0] == sorted(
        [
            (ids["actor"], "admin", True),
            (ids["otro_admin"], "contador", True),
            (ids["contador"], "contador", False),
        ]
    )


def test_0034_downgrade_without_rows_needs_no_consent(migrate_env, monkeypatch):
    monkeypatch.delenv(CONSENT_VAR, raising=False)
    config = alembic_config()
    command.upgrade(config, REV_0034)
    assert _audit_force(migrate_env) == (True, True)

    command.downgrade(config, REV_0033)

    assert _public_state(migrate_env)[1] == [REV_0033]
    assert not _audit_table_exists(migrate_env)


def test_0034_downgrade_refuses_if_it_cannot_check_the_rows(
    migration_database_url, temp_roles, monkeypatch
):
    # Falla cerrada (req. 23): si la tabla no existe o no se puede consultar, la guarda no
    # cuenta las filas a ciegas: se niega. Todo se revierte con la transacción.
    # (El caso «tabla presente, rol no dueño» tiene su prueba propia más abajo.)
    monkeypatch.setenv(CONSENT_VAR, "si")
    migration = _load_migration(MIGRATION_0034, "migration_0034_check_024")
    other = temp_roles()
    engine = create_engine(migration_database_url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            tx = conn.begin()
            try:
                quote = conn.dialect.identifier_preparer.quote
                conn.exec_driver_sql(f"SET LOCAL ROLE {quote(other)}")
                with pytest.raises(RuntimeError) as excinfo:
                    migration._require_history_consent(conn)
            finally:
                tx.rollback()
    finally:
        engine.dispose()
    message = str(excinfo.value)
    assert message == (
        "El downgrade de 0034 no pudo comprobar si membresia_auditoria tiene historial "
        "(el rol migrador debe ser su dueño): no se borra nada."
    )
    _assert_no_sql(message)
    assert other not in message
    assert excinfo.value.__cause__ is None
    assert excinfo.value.__context__ is None


def test_0034_downgrade_refuses_if_the_role_does_not_own_the_table(
    migrate_env, app_database_url, temp_roles, monkeypatch
):
    # Tabla presente con filas y rol que no es dueño: no puede quitar FORCE, así que la
    # guarda no cuenta a ciegas. Aun con consentimiento se niega: el consentimiento no salta
    # la verificación. La transacción revierte el GRANT y el SET ROLE.
    ids = _company_with_audit_rows(migrate_env, app_database_url)
    monkeypatch.setenv(CONSENT_VAR, "si")
    migration = _load_migration(MIGRATION_0034, "migration_0034_no_owner_024")
    other = temp_roles()
    engine = create_engine(migrate_env, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            tx = conn.begin()
            try:
                quote = conn.dialect.identifier_preparer.quote
                conn.exec_driver_sql(f"GRANT SELECT ON {AUDIT_TABLE} TO {quote(other)}")
                conn.exec_driver_sql(f"SET LOCAL ROLE {quote(other)}")
                with pytest.raises(RuntimeError) as excinfo:
                    migration._require_history_consent(conn)
            finally:
                tx.rollback()
    finally:
        engine.dispose()
    message = str(excinfo.value)
    assert message == migration._HISTORY_UNCHECKED
    _assert_no_sql(message)
    assert other not in message
    assert excinfo.value.__cause__ is None
    assert excinfo.value.__context__ is None
    assert _audit_force(migrate_env) == (True, True)
    assert len(_audit_rows(migrate_env, ids["tenant"])) == 2


def test_0034_downgrade_guard_sees_the_rows_as_an_owner_without_bypassrls(
    migrate_env, app_database_url, temp_roles, monkeypatch
):
    # R10 con un dueño sin SUPERUSER ni BYPASSRLS (en local el migrador es superusuario y
    # la RLS no le aplica): con FORCE no ve las filas; la guarda las ve y se niega. El cambio
    # de dueño y el NO FORCE se revierten con la transacción.
    ids = _company_with_audit_rows(migrate_env, app_database_url)
    monkeypatch.delenv(CONSENT_VAR, raising=False)
    migration = _load_migration(MIGRATION_0034, "migration_0034_owner_rls_024")
    owner = temp_roles()
    engine = create_engine(migrate_env, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            tx = conn.begin()
            try:
                quote = conn.dialect.identifier_preparer.quote
                conn.exec_driver_sql(f"ALTER TABLE {AUDIT_TABLE} OWNER TO {quote(owner)}")
                conn.exec_driver_sql(f"SET LOCAL ROLE {quote(owner)}")
                assert not conn.scalar(text("select exists (select 1 from membresia_auditoria)"))
                with pytest.raises(RuntimeError) as excinfo:
                    migration._require_history_consent(conn)
            finally:
                tx.rollback()
    finally:
        engine.dispose()
    assert str(excinfo.value) == migration._HISTORY_KEPT
    assert _audit_force(migrate_env) == (True, True)
    assert len(_audit_rows(migrate_env, ids["tenant"])) == 2


def _upgrade_statements_0034(monkeypatch) -> list[str]:
    """Sentencias de ``upgrade()`` de 0034 con nombres fijos y sin roles de Supabase."""
    from sqlalchemy.dialects import postgresql

    class _Conn:
        dialect = postgresql.dialect()

        def scalar(self, *_args, **_kwargs):
            return False

    migration = _load_migration(MIGRATION_0034, "migration_0034_upgrade_024")
    captured: list[str] = []
    monkeypatch.setattr(migration, "op", _FakeOp(_Conn()))
    monkeypatch.setattr(migration, "_roles", lambda _conn: ("app_fija", "auth_owner", "migrador"))
    monkeypatch.setattr(migration, "_execute", lambda _conn, sts: captured.extend(sts))
    monkeypatch.setattr(migration, "_require_no_leftovers", lambda _conn: None)
    migration.upgrade()
    return captured


def test_0034_upgrade_statements_do_not_change(monkeypatch):
    import hashlib

    statements = _upgrade_statements_0034(monkeypatch)
    digest = hashlib.sha256("\n--\n".join(statements).encode("utf-8")).hexdigest()
    assert digest == UPGRADE_0034_SHA
    assert not any("NO FORCE" in s for s in statements)


# --- T7: 0034 up/down/up sobre membresia_auditoria (permisos, RLS y políticas) --------------


def _audit_table_meta(url: URL) -> dict[str, object]:
    engine = create_engine(url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            owner = conn.scalar(
                text(
                    "select pg_get_userbyid(relowner) from pg_class "
                    "where oid = 'public.membresia_auditoria'::regclass"
                )
            )
            table_privs = sorted(
                tuple(row)
                for row in conn.execute(
                    text(
                        "select coalesce(r.rolname, 'PUBLIC'), a.privilege_type "
                        "from pg_class c cross join lateral aclexplode(c.relacl) a "
                        "left join pg_roles r on r.oid = a.grantee "
                        "where c.oid = 'public.membresia_auditoria'::regclass "
                        "and a.grantee <> c.relowner"
                    )
                )
            )
            column_privs = sorted(
                tuple(row)
                for row in conn.execute(
                    text(
                        "select coalesce(r.rolname, 'PUBLIC'), att.attname, a.privilege_type "
                        "from pg_attribute att cross join lateral aclexplode(att.attacl) a "
                        "left join pg_roles r on r.oid = a.grantee "
                        "where att.attrelid = 'public.membresia_auditoria'::regclass "
                        "and att.attacl is not null"
                    )
                )
            )
            policies = sorted(
                tuple(row)
                for row in conn.execute(
                    text(
                        "select policyname, cmd, roles::text, permissive from pg_policies "
                        "where schemaname = 'public' and tablename = 'membresia_auditoria'"
                    )
                )
            )
    finally:
        engine.dispose()
    return {
        "owner": owner,
        "rls": _audit_force(url),
        "table_privs": table_privs,
        "column_privs": column_privs,
        "policies": policies,
    }


def test_0034_up_down_up_audit_table_permissions(migrate_env, app_role, monkeypatch):
    monkeypatch.delenv(CONSENT_VAR, raising=False)
    config = alembic_config()
    command.upgrade(config, REV_0033)
    assert not _audit_table_exists(migrate_env)

    command.upgrade(config, REV_0034)
    meta = _audit_table_meta(migrate_env)
    migration = _load_migration(MIGRATION_0034, "migration_0034_meta_024")
    # RLS habilitada y forzada; la app solo lee; auth_owner solo inserta columnas fijas.
    assert meta["rls"] == (True, True)
    assert meta["table_privs"] == [(app_role, "SELECT")]
    assert meta["column_privs"] == sorted(
        ("auth_owner", column, "INSERT") for column in migration.INSERT_COLUMNS
    )
    grantees = {p[0] for p in meta["table_privs"]} | {p[0] for p in meta["column_privs"]}
    assert not grantees & {"PUBLIC", "anon", "authenticated", "service_role"}
    # Solo las dos políticas: lectura de la app e inserción del dueño (ninguna FOR ALL).
    assert meta["policies"] == [
        ("dueno_auditoria_insertar", "INSERT", "{auth_owner}", "PERMISSIVE"),
        ("tenant_isolation", "SELECT", "{" + app_role + "}", "PERMISSIVE"),
    ]
    assert meta["owner"] not in (app_role, "auth_owner")

    command.downgrade(config, REV_0033)
    assert not _audit_table_exists(migrate_env)
    assert _public_state(migrate_env)[1] == [REV_0033]

    command.upgrade(config, REV_0034)
    assert _audit_table_meta(migrate_env) == meta


# --- T7: guardas de entorno de 0033 (patrón de 0004 en test_migrations.py) -------------------


def _run_0033_guard(migration_database_url, mp, step, *, app_name, owner=None):
    """Ejecuta ``upgrade``/``downgrade`` de 0033 con otro rol de app (y dueño); se revierte."""
    migration = _load_migration(MIGRATION_0033, f"migration_0033_guard_{step}_024")
    mp.setenv(APP_ROLE_VAR, app_name)
    engine = create_engine(migration_database_url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            tx = conn.begin()
            try:
                mp.setattr(migration, "op", _FakeOp(conn))
                if owner is not None:
                    mp.setattr(migration, "AUTH_OWNER", owner)
                with pytest.raises(RuntimeError) as excinfo:
                    getattr(migration, step)()
            finally:
                tx.rollback()
    finally:
        engine.dispose()
    message = str(excinfo.value)
    assert "0033" not in message  # no llegó a ejecutar ninguna sentencia
    assert excinfo.value.__cause__ is None
    return message


STEPS = ["upgrade", "downgrade"]


@pytest.mark.parametrize("step", STEPS)
def test_0033_refuses_an_app_role_member_of_auth_owner(
    migration_database_url, temp_roles, monkeypatch, step
):
    owner, app = temp_roles(), temp_roles()
    temp_roles.grant(owner, app)
    message = _run_0033_guard(migration_database_url, monkeypatch, step, app_name=app, owner=owner)
    assert "miembro" in message
    assert APP_ROLE_VAR in message
    assert app not in message
    assert owner not in message


@pytest.mark.parametrize("attribute", ["LOGIN", "BYPASSRLS"])
@pytest.mark.parametrize("step", STEPS)
def test_0033_refuses_an_unsafe_auth_owner(
    migration_database_url, app_database_url, temp_roles, monkeypatch, step, attribute
):
    owner = temp_roles(attribute)
    message = _run_0033_guard(
        migration_database_url,
        monkeypatch,
        step,
        app_name=app_database_url.username,
        owner=owner,
    )
    assert attribute in message
    assert "no es seguro" in message
    assert owner not in message
    assert app_database_url.username not in message


@pytest.mark.parametrize("attribute", ["SUPERUSER", "BYPASSRLS"])
@pytest.mark.parametrize("step", STEPS)
def test_0033_refuses_an_app_role_that_skips_rls(
    migration_database_url, temp_roles, monkeypatch, step, attribute
):
    app = temp_roles(attribute)
    message = _run_0033_guard(migration_database_url, monkeypatch, step, app_name=app)
    assert "BYPASSRLS" in message
    assert "superusuario" in message
    assert app not in message


@pytest.mark.parametrize("who", ["auth_owner", "migrator"])
@pytest.mark.parametrize("step", STEPS)
def test_0033_refuses_an_app_role_equal_to_the_owner_or_the_migrator(
    migration_database_url, monkeypatch, step, who
):
    name = "auth_owner" if who == "auth_owner" else migration_database_url.username
    message = _run_0033_guard(migration_database_url, monkeypatch, step, app_name=name)
    assert message == (
        f"{APP_ROLE_VAR} no puede ser auth_owner ni el rol migrador que ejecuta Alembic."
    )
    assert migration_database_url.username not in message


def test_0033_fails_if_the_migrator_stays_member_of_auth_owner(
    migration_database_url, temp_roles, monkeypatch
):
    # C8: una membresía previa del migrador en el dueño no se da por buena. El GRANT se
    # revierte con la transacción.
    owner = temp_roles()
    migration = _load_migration(MIGRATION_0033, "migration_0033_c8_024")
    engine = create_engine(migration_database_url, poolclass=NullPool)
    try:
        with engine.connect() as conn:
            tx = conn.begin()
            try:
                quote = conn.dialect.identifier_preparer.quote
                migrator = conn.scalar(text("select current_user"))
                conn.exec_driver_sql(f"GRANT {quote(owner)} TO {quote(migrator)}")
                monkeypatch.setattr(migration, "AUTH_OWNER", owner)
                with pytest.raises(RuntimeError) as excinfo:
                    migration.require_no_leftover_privileges(conn)
            finally:
                tx.rollback()
    finally:
        engine.dispose()
    message = str(excinfo.value)
    assert "C8" in message
    assert owner not in message
    assert migrator not in message
