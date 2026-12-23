"""Copias de seguridad por empresa (spec 030).

Este módulo no importa nada de la aplicación: ``auth.decorators`` lo usa en cada petición.
"""

import uuid

from flask import current_app

PROGRAMADOR_KEY = "assetcontrol.copias_programador"


def visto(tenant_id: uuid.UUID) -> None:
    """Alguien de esta empresa está usando la aplicación: que se revise su copia del día."""
    programador = current_app.extensions.get(PROGRAMADOR_KEY)
    if programador is not None:
        programador.visto(tenant_id)
