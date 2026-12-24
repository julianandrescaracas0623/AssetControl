"""Tavo por WhatsApp: el número vinculado a cada persona (spec 035).

Una fila por intento de vincular. ``pendiente``: tiene código y no se ha usado. ``vinculado``:
``vinculado_en`` puesto. Revocar marca ``revocado_en``. Del número solo se guarda su HMAC
(``telefono_hmac``) y los cuatro últimos dígitos para mostrarlos; del código, también su HMAC.

Todo se busca dentro de la empresa, con su RLS: cada número de WhatsApp de Tavo pertenece a una
sola empresa, así que no hace falta ninguna función ``acceso.*``.

``downgrade`` borra la tabla con sus vínculos.

Revision ID: 0041_whatsapp_vinculo
Revises: 0040_tavo_nota
Create Date: 2026-12-24
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path

from alembic import op
from sqlalchemy import text

revision: str = "0041_whatsapp_vinculo"
down_revision: str | Sequence[str] | None = "0040_tavo_nota"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_spec = importlib.util.spec_from_file_location(
    "migration_0008_for_0041", Path(__file__).with_name("0008_activo_cambios.py")
)
if _spec is None or _spec.loader is None:
    raise ImportError("No se pudo cargar la migración 0008.")
_migration_0008 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_migration_0008)

TENANT = "NULLIF(current_setting('app.tenant_id', true), '')::uuid"
SUPABASE_ROLES = ("anon", "authenticated", "service_role")
INSERT = ("id", "tenant_id", "usuario_id", "codigo_hash", "codigo_expira_en")
UPDATE = ("telefono_hmac", "telefono_final", "vinculado_en", "revocado_en")
_ROLE_EXISTS = text("select exists (select 1 from pg_roles where rolname = :name)")


def upgrade() -> None:
    conn = op.get_bind()
    quote = conn.dialect.identifier_preparer.quote
    app = quote(_migration_0008._app_role(conn))
    sentencias = [
        """
        CREATE TABLE whatsapp_vinculo (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES tenant (id),
            usuario_id uuid NOT NULL,
            codigo_hash bytea NOT NULL CHECK (octet_length(codigo_hash) = 32),
            codigo_expira_en timestamptz NOT NULL,
            telefono_hmac bytea NULL CHECK (octet_length(telefono_hmac) = 32),
            telefono_final text NULL CHECK (telefono_final ~ '^[0-9]{4}$'),
            creado_en timestamptz NOT NULL DEFAULT now(),
            vinculado_en timestamptz NULL,
            revocado_en timestamptz NULL,
            CONSTRAINT whatsapp_vinculo_usuario_fkey FOREIGN KEY (tenant_id, usuario_id)
                REFERENCES membresia (tenant_id, usuario_id),
            CONSTRAINT whatsapp_vinculo_telefono CHECK (
                (vinculado_en IS NULL) = (telefono_hmac IS NULL)
                AND (telefono_hmac IS NULL) = (telefono_final IS NULL)
            )
        )
        """,
        # Un pendiente y un vinculado por persona, y un número vinculado a una sola persona.
        "CREATE UNIQUE INDEX whatsapp_vinculo_pendiente ON whatsapp_vinculo "
        "(tenant_id, usuario_id) WHERE vinculado_en IS NULL AND revocado_en IS NULL",
        "CREATE UNIQUE INDEX whatsapp_vinculo_vigente ON whatsapp_vinculo "
        "(tenant_id, usuario_id) WHERE vinculado_en IS NOT NULL AND revocado_en IS NULL",
        "CREATE UNIQUE INDEX whatsapp_vinculo_telefono_vigente ON whatsapp_vinculo "
        "(tenant_id, telefono_hmac) WHERE vinculado_en IS NOT NULL AND revocado_en IS NULL",
        "CREATE UNIQUE INDEX whatsapp_vinculo_codigo ON whatsapp_vinculo (tenant_id, codigo_hash)",
        "ALTER TABLE whatsapp_vinculo ENABLE ROW LEVEL SECURITY",
        "ALTER TABLE whatsapp_vinculo FORCE ROW LEVEL SECURITY",
        f"CREATE POLICY tenant_isolation ON whatsapp_vinculo TO {app} "
        f"USING (tenant_id = {TENANT}) WITH CHECK (tenant_id = {TENANT})",
        "REVOKE ALL ON whatsapp_vinculo FROM PUBLIC",
        f"GRANT SELECT ON whatsapp_vinculo TO {app}",
        f"GRANT INSERT ({', '.join(INSERT)}) ON whatsapp_vinculo TO {app}",
        f"GRANT UPDATE ({', '.join(UPDATE)}) ON whatsapp_vinculo TO {app}",
    ]
    for role in SUPABASE_ROLES:
        if conn.scalar(_ROLE_EXISTS, {"name": role}):
            sentencias.append(f"REVOKE ALL ON whatsapp_vinculo FROM {quote(role)}")
    _migration_0008.execute_statements(conn, sentencias)


def downgrade() -> None:
    op.execute("DROP TABLE whatsapp_vinculo")
