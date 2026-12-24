"""Rutas ``/mantenimientos`` (spec 031). Programar y registrar es del admin; los planes y las
visitas de un activo los ven los dos roles en su ficha.
"""

import logging
import uuid
from urllib.parse import quote

from botocore.exceptions import BotoCoreError, ClientError
from flask import Blueprint, Response, current_app, jsonify, request
from flask.typing import ResponseReturnValue

from app.auth.decorators import current_session, current_user, require_auth, require_role
from app.errors import error_response
from app.fotos import cupo
from app.fotos.almacen import EXTENSION_KEY
from app.mantenimientos import service

bp = Blueprint("mantenimientos", __name__, url_prefix="/mantenimientos")
logger = logging.getLogger("assetcontrol.mantenimientos")

FALLO_ALMACEN = (OSError, ClientError, BotoCoreError)
ERRORES = (service.ErrorMantenimiento, cupo.SubidasExcedidas)


def _error(exc: Exception) -> ResponseReturnValue:
    if isinstance(exc, FALLO_ALMACEN):
        logger.error("El almacenamiento de soportes falló (%s).", type(exc).__name__)
        return error_response(*service.SIN_ALMACEN)
    return error_response(exc.status, exc.code, exc.message)  # type: ignore[attr-defined]


@bp.get("")
@require_role("admin")
def ver() -> ResponseReturnValue:
    return jsonify(service.listar(current_session()))


@bp.post("/planes")
@require_role("admin")
def programar() -> ResponseReturnValue:
    try:
        cuantos = service.programar(
            current_session(), request.get_json(silent=True), current_user().usuario_id
        )
    except ERRORES as exc:
        return _error(exc)
    return jsonify(programados=cuantos)


@bp.delete("/planes/<uuid:id>")
@require_role("admin")
def quitar_plan(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    try:
        service.quitar_plan(current_session(), id, current_user().usuario_id)
    except ERRORES as exc:
        return _error(exc)
    return "", 204


@bp.post("")
@require_role("admin")
def registrar() -> ResponseReturnValue:
    session = current_session()
    try:
        visita, creada = service.registrar(
            session, request.get_json(silent=True), current_user().usuario_id
        )
    except ERRORES as exc:
        return _error(exc)
    return jsonify(visita=service.ver_visita(session, visita)), 201 if creada else 200


@bp.delete("/<uuid:id>")
@require_role("admin")
def anular(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    try:
        service.anular(current_session(), id, current_user().usuario_id)
    except ERRORES as exc:
        return _error(exc)
    return "", 204


@bp.put("/<uuid:id>/soporte")
@require_role("admin")
def subir_soporte(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    session = current_session()
    archivo = request.files.get("archivo")
    if archivo is None:
        return error_response(400, "solicitud_invalida", "Envía el soporte como archivo.")
    try:
        cupo.registrar_subida(current_user().usuario_id)
        visita = service.guardar_soporte(
            session,
            current_app.extensions.get(EXTENSION_KEY),
            id,
            archivo.read(service.SOPORTE_MAX_BYTES + 1),
            archivo.filename or "",
        )
    except (*ERRORES, *FALLO_ALMACEN) as exc:
        return _error(exc)
    return jsonify(visita=service.ver_visita(session, visita))


@bp.get("/<uuid:id>/soporte")
@require_auth
def ver_soporte(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    try:
        visita, datos = service.leer_soporte(
            current_session(), current_app.extensions.get(EXTENSION_KEY), id
        )
    except (*ERRORES, *FALLO_ALMACEN) as exc:
        return _error(exc)
    # Siempre como descarga y sin adivinar el tipo: lo subió una persona.
    respuesta = Response(datos, mimetype=visita.soporte_tipo)
    extension = (visita.soporte_nombre or "").rsplit(".", 1)[-1]
    respuesta.headers["Content-Disposition"] = (
        f'attachment; filename="soporte.{extension}"; '
        f"filename*=UTF-8''{quote(visita.soporte_nombre or '')}"
    )
    respuesta.headers["Cache-Control"] = "no-store"
    respuesta.headers["X-Content-Type-Options"] = "nosniff"
    return respuesta


@bp.get("/activos/<uuid:id>")
@require_auth
def de_activo(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    try:
        return jsonify(service.de_activo(current_session(), id))
    except ERRORES as exc:
        return _error(exc)
