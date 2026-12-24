"""Memoria de Tavo (spec 034).

Notas cortas que el asistente lee en cada conversación: apodos de equipos, quién hace qué.
``empresa`` las ven todos y las guarda el admin; ``personal``, solo quien la escribió. Quitar
una marca ``retirada_en``.

``downgrade`` borra la tabla con sus notas.

Revision ID: 0040_tavo_nota
Revises: 0039_reportes
Create Date: 2026-12-23
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path

from alembic import op
from sqlalchemy import text

revision: str = "0040_tavo_nota"
down_revision: str | Sequence[str] | None = "0039_reportes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 0008 se carga por ruta (su nombre empieza por dígito): comprueba el rol
# de la aplicación y ejecuta sentencias sin interpretar «:» ni «%» en su nombre.
_spec = importlib.util.spec_from_file_location(
    "migration_0008_for_0040", Path(__file__).with_name("0008_activo_cambios.py")
)
if _spec is None or _spec.loader is None:
    raise ImportError("No se pudo cargar la migración 0008.")
_migration_0008 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_migration_0008)

TENANT = "NULLIF(current_setting('app.tenant_id', true), '')::uuid"
SUPABASE_ROLES = ("anon", "authenticated", "service_role")
INSERT = ("id", "tenant_id", "alcance", "texto", "creada_por")
UPDATE = ("retirada_en",)
_ROLE_EXISTS = text("select exists (select 1 from pg_roles where rolname = :name)")


def upgrade() -> None:
    conn = op.get_bind()
    quote = conn.dialect.identifier_preparer.quote
    app = quote(_migration_0008._app_role(conn))
    sentencias = [
        """
        CREATE TABLE tavo_nota (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES tenant (id),
            alcance text NOT NULL CHECK (alcance IN ('empresa', 'personal')),
            texto text NOT NULL CHECK (char_length(texto) BETWEEN 3 AND 200),
            creada_por uuid NOT NULL,
            creada_en timestamptz NOT NULL DEFAULT now(),
            retirada_en timestamptz NULL,
            CONSTRAINT tavo_nota_creada_por_fkey FOREIGN KEY (tenant_id, creada_por)
                REFERENCES membresia (tenant_id, usuario_id)
        )
        """,
        "CREATE INDEX tavo_nota_vigentes ON tavo_nota (tenant_id, alcance, creada_en) "
        "WHERE retirada_en IS NULL",
        "ALTER TABLE tavo_nota ENABLE ROW LEVEL SECURITY",
        "ALTER TABLE tavo_nota FORCE ROW LEVEL SECURITY",
        f"CREATE POLICY tenant_isolation ON tavo_nota TO {app} "
        f"USING (tenant_id = {TENANT}) WITH CHECK (tenant_id = {TENANT})",
        "REVOKE ALL ON tavo_nota FROM PUBLIC",
        f"GRANT SELECT ON tavo_nota TO {app}",
        f"GRANT INSERT ({', '.join(INSERT)}) ON tavo_nota TO {app}",
        f"GRANT UPDATE ({', '.join(UPDATE)}) ON tavo_nota TO {app}",
    ]
    for role in SUPABASE_ROLES:
        if conn.scalar(_ROLE_EXISTS, {"name": role}):
            sentencias.append(f"REVOKE ALL ON tavo_nota FROM {quote(role)}")
    _migration_0008.execute_statements(conn, sentencias)


def downgrade() -> None:
    op.execute("DROP TABLE tavo_nota")
