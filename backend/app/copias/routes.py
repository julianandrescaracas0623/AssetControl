"""Rutas ``/copias`` (spec 030). Solo el admin: la copia lleva precios y correos.

- ``GET /copias``: configuración, si va atrasada y la lista de copias vigentes.
- ``POST /copias``: hace una ahora.
- ``PUT /copias/configuracion``: frecuencia y cuántas automáticas se conservan.
- ``GET /copias/{id}/archivo``: descarga el ZIP.
"""

import logging
import uuid

from botocore.exceptions import BotoCoreError, ClientError
from flask import Blueprint, Response, current_app, jsonify, request
from flask.typing import ResponseReturnValue

from app.activos.exportar import HORA_COLOMBIA
from app.auth.decorators import current_session, current_user, require_role
from app.copias import service
from app.errors import error_response

bp = Blueprint("copias", __name__, url_prefix="/copias")
logger = logging.getLogger("assetcontrol.copias")

FALLO_ALMACEN = (OSError, ClientError, BotoCoreError)


def _fallo(exc: Exception) -> ResponseReturnValue:
    if isinstance(exc, service.ErrorCopia):
        return error_response(exc.status, exc.code, exc.message)
    logger.error("El almacenamiento de copias falló (%s).", type(exc).__name__)
    return error_response(*service.SIN_ALMACEN)


def _vista() -> dict[str, object]:
    destino = service.destino(current_app)  # type: ignore[arg-type]
    return service.vista(current_session(), aparte=destino.aparte)


@bp.get("")
@require_role("admin")
def ver() -> ResponseReturnValue:
    try:
        return jsonify(_vista())
    except service.ErrorCopia as exc:
        return _fallo(exc)


@bp.post("")
@require_role("admin")
def crear() -> ResponseReturnValue:
    usuario = current_user()
    try:
        if not service.crear(current_app, usuario.tenant_id, usuario.usuario_id):  # type: ignore[arg-type]
            return error_response(*service.EN_CURSO)
        return jsonify(_vista()), 201
    except (service.ErrorCopia, *FALLO_ALMACEN) as exc:
        return _fallo(exc)


@bp.put("/configuracion")
@require_role("admin")
def configurar() -> ResponseReturnValue:
    usuario = current_user()
    try:
        service.guardar_configuracion(
            current_session(),
            request.get_json(silent=True),
            tenant_id=usuario.tenant_id,
            usuario_id=usuario.usuario_id,
        )
        return jsonify(_vista())
    except service.ErrorCopia as exc:
        return _fallo(exc)


@bp.get("/<uuid:id>/archivo")
@require_role("admin")
def descargar(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    try:
        copia, contenido = service.leer(current_app, current_session(), id)  # type: ignore[arg-type]
    except (service.ErrorCopia, *FALLO_ALMACEN) as exc:
        return _fallo(exc)
    dia = copia.creada_en.astimezone(HORA_COLOMBIA)
    nombre = f"assetcontrol-copia-{dia:%Y%m%d-%H%M}.zip"
    respuesta = Response(contenido, mimetype="application/zip")
    respuesta.headers["Content-Disposition"] = (
        f"attachment; filename=\"{nombre}\"; filename*=UTF-8''{nombre}"
    )
    respuesta.headers["Cache-Control"] = "no-store"
    respuesta.headers["X-Content-Type-Options"] = "nosniff"
    return respuesta
