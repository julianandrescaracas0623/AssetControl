"""Reportes de daño (spec 032).

Una fila por reporte: quién avisó, de qué activo, qué pasa y, al cerrarlo, quién y qué se
hizo. No se borra. ``canal`` deja sitio para los que lleguen por WhatsApp. La foto vive en el
almacenamiento, como las demás.

``downgrade`` borra la tabla con sus reportes.

Revision ID: 0039_reportes
Revises: 0038_mantenimientos
Create Date: 2026-12-23
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path

from alembic import op
from sqlalchemy import text

revision: str = "0039_reportes"
down_revision: str | Sequence[str] | None = "0038_mantenimientos"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 0008 se carga por ruta (su nombre empieza por dígito): comprueba el rol
# de la aplicación y ejecuta sentencias sin interpretar «:» ni «%» en su nombre.
_spec = importlib.util.spec_from_file_location(
    "migration_0008_for_0039", Path(__file__).with_name("0008_activo_cambios.py")
)
if _spec is None or _spec.loader is None:
    raise ImportError("No se pudo cargar la migración 0008.")
_migration_0008 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_migration_0008)

TENANT = "NULLIF(current_setting('app.tenant_id', true), '')::uuid"
SUPABASE_ROLES = ("anon", "authenticated", "service_role")
INSERT = ("id", "tenant_id", "activo_id", "descripcion", "canal", "creado_por")
UPDATE = ("estado", "respuesta", "atendido_por", "atendido_en", "foto_clave")
_ROLE_EXISTS = text("select exists (select 1 from pg_roles where rolname = :name)")


def upgrade() -> None:
    conn = op.get_bind()
    quote = conn.dialect.identifier_preparer.quote
    app = quote(_migration_0008._app_role(conn))
    sentencias = [
        """
        CREATE TABLE reporte (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES tenant (id),
            activo_id uuid NOT NULL,
            descripcion text NOT NULL CHECK (char_length(descripcion) BETWEEN 3 AND 500),
            canal text NOT NULL CHECK (canal IN ('web', 'whatsapp')),
            foto_clave text NULL CHECK (char_length(foto_clave) BETWEEN 1 AND 200),
            estado text NOT NULL DEFAULT 'abierto'
                CHECK (estado IN ('abierto', 'resuelto', 'descartado')),
            respuesta text NULL CHECK (char_length(respuesta) BETWEEN 1 AND 500),
            creado_por uuid NOT NULL,
            creado_en timestamptz NOT NULL DEFAULT now(),
            atendido_por uuid NULL,
            atendido_en timestamptz NULL,
            CONSTRAINT reporte_foto_clave_key UNIQUE (foto_clave),
            CONSTRAINT reporte_atendido_check CHECK (
                (estado = 'abierto') = (atendido_por IS NULL)
                AND (atendido_por IS NULL) = (atendido_en IS NULL)
            ),
            CONSTRAINT reporte_activo_fkey FOREIGN KEY (tenant_id, activo_id)
                REFERENCES activo (tenant_id, id),
            CONSTRAINT reporte_creado_por_fkey FOREIGN KEY (tenant_id, creado_por)
                REFERENCES membresia (tenant_id, usuario_id),
            CONSTRAINT reporte_atendido_por_fkey FOREIGN KEY (tenant_id, atendido_por)
                REFERENCES membresia (tenant_id, usuario_id)
        )
        """,
        "CREATE INDEX reporte_por_estado ON reporte (tenant_id, estado, creado_en DESC)",
        "CREATE INDEX reporte_por_activo ON reporte (tenant_id, activo_id, creado_en DESC)",
        "ALTER TABLE reporte ENABLE ROW LEVEL SECURITY",
        "ALTER TABLE reporte FORCE ROW LEVEL SECURITY",
        f"CREATE POLICY tenant_isolation ON reporte TO {app} "
        f"USING (tenant_id = {TENANT}) WITH CHECK (tenant_id = {TENANT})",
        "REVOKE ALL ON reporte FROM PUBLIC",
        f"GRANT SELECT ON reporte TO {app}",
        f"GRANT INSERT ({', '.join(INSERT)}) ON reporte TO {app}",
        f"GRANT UPDATE ({', '.join(UPDATE)}) ON reporte TO {app}",
    ]
    for role in SUPABASE_ROLES:
        if conn.scalar(_ROLE_EXISTS, {"name": role}):
            sentencias.append(f"REVOKE ALL ON reporte FROM {quote(role)}")
    _migration_0008.execute_statements(conn, sentencias)


def downgrade() -> None:
    op.execute("DROP TABLE reporte")
