"""Rutas ``/reportes`` (spec 032). Reportar y ver los de un activo es de los dos roles; la
bandeja y cerrar, solo del admin.
"""

import logging
import uuid

from botocore.exceptions import BotoCoreError, ClientError
from flask import Blueprint, Response, current_app, jsonify, request
from flask.typing import ResponseReturnValue

from app.auth.decorators import current_session, current_user, require_auth, require_role
from app.errors import error_response
from app.fotos import cupo, imagen
from app.fotos.almacen import EXTENSION_KEY
from app.fotos.service import TIPO
from app.reportes import service

bp = Blueprint("reportes", __name__, url_prefix="/reportes")
logger = logging.getLogger("assetcontrol.reportes")

FALLO_ALMACEN = (OSError, ClientError, BotoCoreError)
ERRORES = (service.ErrorReporte, cupo.SubidasExcedidas, imagen.ErrorImagen)


def _error(exc: Exception) -> ResponseReturnValue:
    if isinstance(exc, FALLO_ALMACEN):
        logger.error("El almacenamiento de fotos falló (%s).", type(exc).__name__)
        return error_response(*service.SIN_ALMACEN)
    return error_response(exc.status, exc.code, exc.message)  # type: ignore[attr-defined]


@bp.post("")
@require_auth
def crear() -> ResponseReturnValue:
    session = current_session()
    try:
        reporte, creado = service.registrar(
            session, request.get_json(silent=True), current_user().usuario_id
        )
    except ERRORES as exc:
        return _error(exc)
    return jsonify(reporte=service.ver(session, reporte)), 201 if creado else 200


@bp.get("")
@require_role("admin")
def ver() -> ResponseReturnValue:
    try:
        return jsonify(service.listar(current_session(), request.args.get("estado")))
    except ERRORES as exc:
        return _error(exc)


@bp.patch("/<uuid:id>")
@require_role("admin")
def cerrar(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    session = current_session()
    try:
        reporte = service.cerrar(
            session, id, request.get_json(silent=True), current_user().usuario_id
        )
    except ERRORES as exc:
        return _error(exc)
    return jsonify(reporte=service.ver(session, reporte))


@bp.put("/<uuid:id>/foto")
@require_auth
def subir_foto(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    session, usuario = current_session(), current_user()
    archivo = request.files.get("archivo")
    if archivo is None:
        return error_response(400, "solicitud_invalida", "Envía la foto como archivo.")
    try:
        cupo.registrar_subida(usuario.usuario_id)
        reporte = service.guardar_foto(
            session,
            current_app.extensions.get(EXTENSION_KEY),
            id,
            archivo.read(imagen.MAX_BYTES + 1),
            usuario.usuario_id,
            es_admin=usuario.rol == "admin",
        )
    except (*ERRORES, *FALLO_ALMACEN) as exc:
        return _error(exc)
    return jsonify(reporte=service.ver(session, reporte))


@bp.get("/<uuid:id>/foto")
@require_auth
def ver_foto(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    try:
        datos = service.leer_foto(current_session(), current_app.extensions.get(EXTENSION_KEY), id)
    except (*ERRORES, *FALLO_ALMACEN) as exc:
        return _error(exc)
    respuesta = Response(datos, mimetype=TIPO)
    respuesta.headers["Cache-Control"] = "no-store"
    respuesta.headers["X-Content-Type-Options"] = "nosniff"
    return respuesta


@bp.get("/activos/<uuid:id>")
@require_auth
def de_activo(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    try:
        return jsonify(reportes=service.de_activo(current_session(), id))
    except ERRORES as exc:
        return _error(exc)
