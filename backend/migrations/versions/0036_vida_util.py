"""Vida útil para la depreciación de referencia (spec 028).

``categoria.vida_util_anios`` es la regla general y ``activo.vida_util_anios``, la excepción
de un activo. Las dos son opcionales (``NULL`` = sin regla) y van de 1 a 50 años. Sin ninguna
configurada, la depreciación no aparece: la migración no cambia nada de lo que se ve.

La aplicación escribe la de la categoría al crearla y al editarla; la del activo, solo al
editarlo (el alta no la pide). RLS no cambia: son columnas de tablas que ya la tienen.

El número 0035 lo usa ``0035_limite_tasa_invitar`` en ``develop`` (spec 026), que también
sigue a 0034. La segunda que llegue a una rama debe encadenarse a la otra: Alembic no admite
dos cabezas (lo detecta ``test_migrations``).

``downgrade`` borra las dos columnas y lo configurado en ellas.

Revision ID: 0036_vida_util
Revises: 0034_membresia_auditoria
Create Date: 2026-12-22
"""

import importlib.util
from collections.abc import Sequence
from pathlib import Path

from alembic import op

revision: str = "0036_vida_util"
down_revision: str | Sequence[str] | None = "0034_membresia_auditoria"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# 0008 se carga por ruta (su nombre empieza por dígito): comprueba el rol
# de la aplicación y ejecuta sentencias sin interpretar «:» ni «%» en su nombre.
_spec = importlib.util.spec_from_file_location(
    "migration_0008_for_0036", Path(__file__).with_name("0008_activo_cambios.py")
)
if _spec is None or _spec.loader is None:
    raise ImportError("No se pudo cargar la migración 0008.")
_migration_0008 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_migration_0008)

COLUMNA = "vida_util_anios"
TABLAS = ("categoria", "activo")


def upgrade() -> None:
    conn = op.get_bind()
    app = conn.dialect.identifier_preparer.quote(_migration_0008._app_role(conn))
    sentencias = []
    for tabla in TABLAS:
        sentencias += [
            f"ALTER TABLE {tabla} ADD COLUMN {COLUMNA} smallint "
            f"CONSTRAINT {tabla}_{COLUMNA}_check CHECK ({COLUMNA} BETWEEN 1 AND 50)",
            f"GRANT UPDATE ({COLUMNA}) ON {tabla} TO {app}",
        ]
    sentencias.append(f"GRANT INSERT ({COLUMNA}) ON categoria TO {app}")
    _migration_0008.execute_statements(conn, sentencias)


def downgrade() -> None:
    # Borrar la columna se lleva su CHECK y sus GRANT.
    for tabla in reversed(TABLAS):
        op.execute(f"ALTER TABLE {tabla} DROP COLUMN {COLUMNA}")
