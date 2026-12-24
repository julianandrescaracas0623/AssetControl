"""Rutas de Tavo por WhatsApp (spec 035).

``/whatsapp/vinculo``: la persona, con su sesión, ve su vínculo, pide un código o se
desvincula. ``/canales/whatsapp/*``: solo el servicio de Tavo, con ``X-Agente-Secreto``.
Sin el canal configurado, o en otra empresa, todo responde ``404``.
"""

import hmac

from flask import Blueprint, abort, current_app, jsonify, request
from flask.typing import ResponseReturnValue

from app.auth.decorators import current_session, current_user, require_auth
from app.config import CONFIG_EXTENSION_KEY
from app.db import tenant_session
from app.errors import error_response
from app.whatsapp import service
from app.whatsapp.config import WhatsappConfig

bp = Blueprint("whatsapp", __name__, url_prefix="/whatsapp/vinculo")
bp_canal = Blueprint("canal_whatsapp", __name__, url_prefix="/canales/whatsapp")

SECRETO_HEADER = "X-Agente-Secreto"
INVALIDA = (400, "solicitud_invalida", "La solicitud no es válida.")
NO_VINCULADO = (404, "no_vinculado", "Este número no está vinculado.")
CODIGO_INVALIDO = (404, "codigo_invalido", "El código no es válido o ya venció.")
ERRORES = (INVALIDA, NO_VINCULADO, CODIGO_INVALIDO)


def _canal() -> WhatsappConfig | None:
    return current_app.extensions[CONFIG_EXTENSION_KEY].whatsapp


def _de_esta_empresa() -> WhatsappConfig:
    canal = _canal()
    if canal is None or canal.empresa != current_user().tenant_id:
        abort(404)
    return canal


@bp.get("")
@require_auth
def ver_vinculo() -> ResponseReturnValue:
    canal = _canal()
    if canal is None or canal.empresa != current_user().tenant_id:
        return jsonify(disponible=False)
    vista = service.estado(current_session(), current_user().usuario_id)
    return jsonify(disponible=True, numero=canal.numero, **vista)


@bp.post("")
@require_auth
def pedir_codigo() -> ResponseReturnValue:
    canal = _de_esta_empresa()
    usuario = current_user()
    codigo, expira = service.pedir_codigo(current_session(), usuario.tenant_id, usuario.usuario_id)
    return jsonify(
        codigo=codigo, expira_en=expira.isoformat(), enlace=service.enlace(canal.numero, codigo)
    ), 201


@bp.delete("")
@require_auth
def desvincular() -> ResponseReturnValue:
    _de_esta_empresa()
    usuario = current_user()
    service.desvincular_persona(current_session(), usuario.tenant_id, usuario.usuario_id)
    return "", 204


# --- Servicio de Tavo ---------------------------------------------------------------------


def _del_agente(campos: set[str]) -> tuple[WhatsappConfig, dict[str, str]] | ResponseReturnValue:
    canal = _canal()
    if canal is None:
        abort(404)
    secreto = request.headers.get(SECRETO_HEADER, "")
    if not hmac.compare_digest(secreto.encode(), canal.agente_secreto.encode()):
        return error_response(401, "no_autenticado", "Debes iniciar sesión.")
    cuerpo = request.get_json(silent=True)
    if not isinstance(cuerpo, dict) or set(cuerpo) != campos:
        return error_response(*INVALIDA)
    telefono = service.normalizar_telefono(cuerpo["telefono"])
    if telefono is None:
        return error_response(*INVALIDA)
    datos = {"telefono": telefono}
    if "codigo" in campos:
        codigo = service.normalizar_codigo(cuerpo["codigo"])
        if codigo is None:
            return error_response(*CODIGO_INVALIDO)
        datos["codigo"] = codigo
    return canal, datos


@bp_canal.post("/vincular")
def vincular() -> ResponseReturnValue:
    leido = _del_agente({"telefono", "codigo"})
    if not isinstance(leido, tuple) or not isinstance(leido[0], WhatsappConfig):
        return leido
    canal, datos = leido
    with tenant_session(canal.empresa) as session:
        hecho = service.vincular(session, canal.empresa, datos["telefono"], datos["codigo"])
    return ("", 204) if hecho else error_response(*CODIGO_INVALIDO)


@bp_canal.post("/acceso")
def acceso() -> ResponseReturnValue:
    leido = _del_agente({"telefono"})
    if not isinstance(leido, tuple) or not isinstance(leido[0], WhatsappConfig):
        return leido
    canal, datos = leido
    with tenant_session(canal.empresa) as session:
        emitido = service.acceso(session, datos["telefono"])
    if emitido is None:
        return error_response(*NO_VINCULADO)
    token, rol = emitido
    return jsonify(access_token=token, rol=rol)


@bp_canal.post("/desvincular")
def desvincular_numero() -> ResponseReturnValue:
    leido = _del_agente({"telefono"})
    if not isinstance(leido, tuple) or not isinstance(leido[0], WhatsappConfig):
        return leido
    canal, datos = leido
    with tenant_session(canal.empresa) as session:
        service.desvincular_telefono(session, canal.empresa, datos["telefono"])
    return "", 204
