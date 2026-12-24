"""Rutas ``/tavo/notas`` (spec 034): ver, guardar y quitar lo que Tavo recuerda."""

import uuid

from flask import Blueprint, jsonify, request
from flask.typing import ResponseReturnValue

from app.auth.decorators import current_session, current_user, require_auth
from app.errors import error_response
from app.tavo import service

bp = Blueprint("tavo", __name__, url_prefix="/tavo/notas")


@bp.get("")
@require_auth
def ver_notas() -> ResponseReturnValue:
    notas = service.listar(current_session(), current_user().usuario_id)
    return jsonify(notas=[service.vista(n) for n in notas])


@bp.post("")
@require_auth
def guardar_nota() -> ResponseReturnValue:
    usuario = current_user()
    try:
        nota, creada = service.guardar(
            current_session(),
            request.get_json(silent=True),
            tenant_id=usuario.tenant_id,
            usuario_id=usuario.usuario_id,
            es_admin=usuario.rol == "admin",
        )
    except service.ErrorNota as exc:
        return error_response(exc.status, exc.code, exc.message)
    return jsonify(nota=service.vista(nota)), 201 if creada else 200


@bp.delete("/<uuid:id>")
@require_auth
def quitar_nota(id: uuid.UUID) -> ResponseReturnValue:  # noqa: A002 - nombre del contrato
    usuario = current_user()
    try:
        service.quitar(current_session(), id, usuario.usuario_id, es_admin=usuario.rol == "admin")
    except service.ErrorNota as exc:
        return error_response(exc.status, exc.code, exc.message)
    return "", 204
