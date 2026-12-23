"""Copias de seguridad automáticas por empresa (spec 030).

- ``copia_config``: frecuencia y cuántas automáticas se conservan. Sin fila rige lo de por
  defecto (diaria, 30): así cada empresa queda protegida sin configurar nada.
- ``copia_seguridad``: una fila por archivo guardado, con su tamaño y su ``sha256``. La
  aplicación solo inserta y, al vencer la conservación, marca ``retirada_en`` (el archivo se
  borra; la fila queda como constancia). Sin ``DELETE``, como el resto de tablas.

El archivo no vive en la base: se guarda en el almacenamiento (docs/09 §8.6).

``downgrade`` borra las dos tablas; los archivos ya guardados quedan donde estén.

Revision ID: 0037_copias
Revises: 0036_vida_util
Create Date: 2026-12-23
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path

from alembic import op
from sqlalchemy import text

revision: str = "0037_copias"
down_revision: str | Sequence[str] | None = "0036_vida_util"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 0008 se carga por ruta (su nombre empieza por dígito): comprueba el rol
# de la aplicación y ejecuta sentencias sin interpretar «:» ni «%» en su nombre.
_spec = importlib.util.spec_from_file_location(
    "migration_0008_for_0037", Path(__file__).with_name("0008_activo_cambios.py")
)
if _spec is None or _spec.loader is None:
    raise ImportError("No se pudo cargar la migración 0008.")
_migration_0008 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_migration_0008)

TENANT = "NULLIF(current_setting('app.tenant_id', true), '')::uuid"
TABLAS = ("copia_config", "copia_seguridad")
SUPABASE_ROLES = ("anon", "authenticated", "service_role")
CONFIG_UPDATE = ("frecuencia", "conservar", "actualizada_en", "actualizada_por")
CONFIG_INSERT = ("tenant_id", "frecuencia", "conservar", "actualizada_por")
COPIA_INSERT = ("id", "tenant_id", "clave", "origen", "bytes", "sha256", "activos", "creada_por")
_ROLE_EXISTS = text("select exists (select 1 from pg_roles where rolname = :name)")


def upgrade() -> None:
    conn = op.get_bind()
    quote = conn.dialect.identifier_preparer.quote
    app = quote(_migration_0008._app_role(conn))
    sentencias = [
        """
        CREATE TABLE copia_config (
            tenant_id uuid PRIMARY KEY REFERENCES tenant (id),
            frecuencia text NOT NULL CHECK (frecuencia IN ('diaria', 'semanal', 'apagada')),
            conservar smallint NOT NULL CHECK (conservar BETWEEN 7 AND 90),
            actualizada_en timestamptz NOT NULL DEFAULT now(),
            actualizada_por uuid NOT NULL,
            CONSTRAINT copia_config_actualizada_por_fkey FOREIGN KEY (tenant_id, actualizada_por)
                REFERENCES membresia (tenant_id, usuario_id)
        )
        """,
        """
        CREATE TABLE copia_seguridad (
            id uuid PRIMARY KEY,
            tenant_id uuid NOT NULL REFERENCES tenant (id),
            clave text NOT NULL CHECK (char_length(clave) BETWEEN 1 AND 200),
            origen text NOT NULL CHECK (origen IN ('automatica', 'manual')),
            bytes integer NOT NULL CHECK (bytes > 0),
            sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
            activos integer NOT NULL CHECK (activos >= 0),
            creada_por uuid NULL,
            creada_en timestamptz NOT NULL DEFAULT now(),
            retirada_en timestamptz NULL,
            CONSTRAINT copia_seguridad_clave_key UNIQUE (clave),
            CONSTRAINT copia_seguridad_origen_autor CHECK (
                (origen = 'manual') = (creada_por IS NOT NULL)
            ),
            CONSTRAINT copia_seguridad_creada_por_fkey FOREIGN KEY (tenant_id, creada_por)
                REFERENCES membresia (tenant_id, usuario_id)
        )
        """,
        "CREATE INDEX copia_seguridad_vigentes ON copia_seguridad (tenant_id, creada_en DESC) "
        "WHERE retirada_en IS NULL",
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
        f"GRANT INSERT ({', '.join(CONFIG_INSERT)}) ON copia_config TO {app}",
        f"GRANT UPDATE ({', '.join(CONFIG_UPDATE)}) ON copia_config TO {app}",
        f"GRANT INSERT ({', '.join(COPIA_INSERT)}) ON copia_seguridad TO {app}",
        f"GRANT UPDATE (retirada_en) ON copia_seguridad TO {app}",
    ]
    for role in SUPABASE_ROLES:
        if conn.scalar(_ROLE_EXISTS, {"name": role}):
            sentencias.append(f"REVOKE ALL ON {', '.join(TABLAS)} FROM {quote(role)}")
    _migration_0008.execute_statements(conn, sentencias)


def downgrade() -> None:
    for tabla in reversed(TABLAS):
        op.execute(f"DROP TABLE {tabla}")
