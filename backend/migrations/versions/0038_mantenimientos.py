"""Mantenimientos y calibraciones (spec 031).

- ``mantenimiento_plan``: cada cuántos meses y la próxima fecha de un activo. Uno vigente por
  activo y tipo; quitarlo marca ``retirado_en``.
- ``mantenimiento``: una visita hecha (fecha, quién, nota y soporte). Una visita puede cubrir
  varios activos: van en ``mantenimiento_activo``. Un error se anula, no se borra.

El archivo del soporte vive en el almacenamiento, como las fotos.

``downgrade`` borra las tres tablas con lo registrado.

Revision ID: 0038_mantenimientos
Revises: 0037_copias
Create Date: 2026-12-23
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path

from alembic import op
from sqlalchemy import text

revision: str = "0038_mantenimientos"
down_revision: str | Sequence[str] | None = "0037_copias"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 0008 se carga por ruta (su nombre empieza por dígito): comprueba el rol
# de la aplicación y ejecuta sentencias sin interpretar «:» ni «%» en su nombre.
_spec = importlib.util.spec_from_file_location(
    "migration_0008_for_0038", Path(__file__).with_name("0008_activo_cambios.py")
)
if _spec is None or _spec.loader is None:
    raise ImportError("No se pudo cargar la migración 0008.")
_migration_0008 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_migration_0008)

TENANT = "NULLIF(current_setting('app.tenant_id', true), '')::uuid"
SUPABASE_ROLES = ("anon", "authenticated", "service_role")
TIPO = "tipo text NOT NULL CHECK (tipo IN ('mantenimiento', 'calibracion'))"
PLAN_INSERT = (
    "id",
    "tenant_id",
    "activo_id",
    "tipo",
    "cada_meses",
    "proxima_fecha",
    "actualizado_por",
)
PLAN_UPDATE = ("cada_meses", "proxima_fecha", "actualizado_por", "actualizado_en", "retirado_en")
INSERT = ("id", "tenant_id", "tipo", "fecha", "realizado_por", "nota", "creado_por")
SOPORTE = ("soporte_clave", "soporte_nombre", "soporte_tipo", "soporte_bytes")
UPDATE = (*SOPORTE, "anulado_en", "anulado_por")
ACTIVO_INSERT = ("tenant_id", "mantenimiento_id", "activo_id")
TABLAS = ("mantenimiento_plan", "mantenimiento", "mantenimiento_activo")
_ROLE_EXISTS = text("select exists (select 1 from pg_roles where rolname = :name)")


def upgrade() -> None:
    conn = op.get_bind()
    quote = conn.dialect.identifier_preparer.quote
    app = quote(_migration_0008._app_role(conn))
    sentencias = [
        f"""
        CREATE TABLE mantenimiento_plan (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES tenant (id),
            activo_id uuid NOT NULL,
            {TIPO},
            cada_meses smallint NOT NULL CHECK (cada_meses BETWEEN 1 AND 60),
            proxima_fecha date NOT NULL,
            actualizado_por uuid NOT NULL,
            actualizado_en timestamptz NOT NULL DEFAULT now(),
            retirado_en timestamptz NULL,
            CONSTRAINT mantenimiento_plan_activo_fkey FOREIGN KEY (tenant_id, activo_id)
                REFERENCES activo (tenant_id, id),
            CONSTRAINT mantenimiento_plan_actualizado_por_fkey
                FOREIGN KEY (tenant_id, actualizado_por)
                REFERENCES membresia (tenant_id, usuario_id)
        )
        """,
        "CREATE UNIQUE INDEX mantenimiento_plan_vigente "
        "ON mantenimiento_plan (tenant_id, activo_id, tipo) WHERE retirado_en IS NULL",
        f"""
        CREATE TABLE mantenimiento (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES tenant (id),
            {TIPO},
            fecha date NOT NULL,
            realizado_por text NOT NULL CHECK (char_length(realizado_por) BETWEEN 1 AND 120),
            nota text NULL CHECK (char_length(nota) BETWEEN 1 AND 500),
            soporte_clave text NULL CHECK (char_length(soporte_clave) BETWEEN 1 AND 200),
            soporte_nombre text NULL CHECK (char_length(soporte_nombre) BETWEEN 1 AND 120),
            soporte_tipo text NULL
                CHECK (soporte_tipo IN ('application/pdf', 'image/jpeg', 'image/png')),
            soporte_bytes integer NULL CHECK (soporte_bytes > 0),
            creado_por uuid NOT NULL,
            creado_en timestamptz NOT NULL DEFAULT now(),
            anulado_en timestamptz NULL,
            anulado_por uuid NULL,
            CONSTRAINT mantenimiento_tenant_id_key UNIQUE (tenant_id, id),
            CONSTRAINT mantenimiento_soporte_clave_key UNIQUE (soporte_clave),
            CONSTRAINT mantenimiento_soporte_completo CHECK (
                num_nulls(soporte_clave, soporte_nombre, soporte_tipo, soporte_bytes) IN (0, 4)
            ),
            CONSTRAINT mantenimiento_anulado_check CHECK (
                (anulado_en IS NULL) = (anulado_por IS NULL)
            ),
            CONSTRAINT mantenimiento_creado_por_fkey FOREIGN KEY (tenant_id, creado_por)
                REFERENCES membresia (tenant_id, usuario_id),
            CONSTRAINT mantenimiento_anulado_por_fkey FOREIGN KEY (tenant_id, anulado_por)
                REFERENCES membresia (tenant_id, usuario_id)
        )
        """,
        """
        CREATE TABLE mantenimiento_activo (
            tenant_id uuid NOT NULL REFERENCES tenant (id),
            mantenimiento_id uuid NOT NULL,
            activo_id uuid NOT NULL,
            CONSTRAINT mantenimiento_activo_pkey
                PRIMARY KEY (tenant_id, mantenimiento_id, activo_id),
            CONSTRAINT mantenimiento_activo_mantenimiento_fkey
                FOREIGN KEY (tenant_id, mantenimiento_id) REFERENCES mantenimiento (tenant_id, id),
            CONSTRAINT mantenimiento_activo_activo_fkey FOREIGN KEY (tenant_id, activo_id)
                REFERENCES activo (tenant_id, id)
        )
        """,
        "CREATE INDEX mantenimiento_activo_por_activo "
        "ON mantenimiento_activo (tenant_id, activo_id)",
    ]
    for tabla in TABLAS:
        sentencias += [
            f"ALTER TABLE {tabla} ENABLE ROW LEVEL SECURITY",
            f"ALTER TABLE {tabla} FORCE ROW LEVEL SECURITY",
            f"CREATE POLICY tenant_isolation ON {tabla} TO {app} "
            f"USING (tenant_id = {TENANT}) WITH CHECK (tenant_id = {TENANT})",
        ]
    sentencias += [
        f"REVOKE ALL ON {', '.join(TABLAS)} FROM PUBLIC",
        f"GRANT SELECT ON {', '.join(TABLAS)} TO {app}",
        f"GRANT INSERT ({', '.join(PLAN_INSERT)}) ON mantenimiento_plan TO {app}",
        f"GRANT UPDATE ({', '.join(PLAN_UPDATE)}) ON mantenimiento_plan TO {app}",
        f"GRANT INSERT ({', '.join(INSERT)}) ON mantenimiento TO {app}",
        f"GRANT UPDATE ({', '.join(UPDATE)}) ON mantenimiento TO {app}",
        f"GRANT INSERT ({', '.join(ACTIVO_INSERT)}) ON mantenimiento_activo TO {app}",
    ]
    for role in SUPABASE_ROLES:
        if conn.scalar(_ROLE_EXISTS, {"name": role}):
            sentencias.append(f"REVOKE ALL ON {', '.join(TABLAS)} FROM {quote(role)}")
    _migration_0008.execute_statements(conn, sentencias)


def downgrade() -> None:
    for tabla in reversed(TABLAS):
        op.execute(f"DROP TABLE {tabla}")
