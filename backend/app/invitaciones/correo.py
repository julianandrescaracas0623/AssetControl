"""Correo de invitación desde ``POST /invitaciones`` (spec 026, T3; req. 1–5, 9, 10; plan §1).

``programar(session, user, email, token, rol)`` se llama desde la vista **después** del
``INSERT`` y antes de responder; devuelve el valor del campo ``correo`` de la respuesta:

- ``"desactivado"``: el correo está apagado (``correo_activo`` falso); no programa nada.
- ``"no_entregable"``: la dirección no es simple (``recuperacion.destino_de``); no
  programa nada.
- ``"enviando"``: registra un ``after_this_request`` que corre cuando ``require_role`` ya
  hizo el ``COMMIT`` y solo actúa si la respuesta es ``201`` (si el ``COMMIT`` falla, la
  respuesta es ``5xx`` y no se pide nada). El envío se programa al **cerrar la
  respuesta** (``call_on_close``), en el hilo acotado de ``Correo``.

El valor depende solo de la configuración y de la forma de la dirección: nunca de si el
correo ya tiene cuenta (req. 4; aquí no se lee ``usuario``). La empresa sale de la ficha
``empresa`` del tenant de la sesión (o, sin ficha, de ``tenant.nombre`` del usuario
autenticado) y quien invita es ``usuario.nombre`` del admin autenticado: nada del cuerpo.

Si un nombre guardado no cumple la regla de nombres visibles (H-3; solo un dato anterior
a esa regla), la plantilla lanza ``DatoNoValido`` en el hilo: el correo no sale, la
respuesta sigue diciendo ``enviando`` (req. 9: el correo nunca cambia la respuesta) y el
log lleva solo el tipo y el ``request_id``.

Nada cambia la respuesta. Los logs llevan solo el tipo de un fallo y el ``request_id``:
nunca el correo, el token, el enlace, la empresa, quien invita ni el mensaje de la
excepción.
"""

from typing import Literal

from flask import after_this_request, current_app
from flask.wrappers import Response
from sqlalchemy.orm import Session

from app.auth.recuperacion import destino_de
from app.auth.service import CurrentUser
from app.correo import correo_activo, get_correo
from app.empresa import service as empresa_service
from app.errors import current_request_id

EstadoCorreo = Literal["enviando", "desactivado", "no_entregable"]
ENVIANDO: EstadoCorreo = "enviando"
DESACTIVADO: EstadoCorreo = "desactivado"
NO_ENTREGABLE: EstadoCorreo = "no_entregable"


def _nombre_empresa(session: Session, user: CurrentUser) -> str:
    """``empresa.nombre`` de la ficha del tenant de ``session``; sin ficha, ``tenant.nombre``
    (como ``empresa.service.vista``)."""
    empresa = empresa_service.obtener(session)
    return empresa.nombre if empresa is not None else user.tenant_nombre


def programar(
    session: Session, user: CurrentUser, email: str, token: str, rol: str
) -> EstadoCorreo:
    """Decide ``correo`` y, si es ``enviando``, programa el envío para después del
    ``COMMIT``. ``email`` es el ya normalizado de la invitación."""
    app = current_app._get_current_object()  # type: ignore[attr-defined]
    if not correo_activo(app):
        return DESACTIVADO
    destino = destino_de(email)
    if destino is None:
        return NO_ENTREGABLE
    empresa = _nombre_empresa(session, user)
    invita = user.nombre
    request_id = current_request_id()
    logger = app.logger

    @after_this_request
    def _tras_commit(response: Response) -> Response:
        if response.status_code != 201:
            return response
        correo = get_correo(app)

        def enviar() -> None:
            failure: str | None = None
            try:
                correo.enviar_invitacion(
                    destino,
                    token,
                    empresa=empresa,
                    invita=invita,
                    rol=rol,
                    request_id=request_id,
                )
            except Exception as exc:  # noqa: BLE001 - nunca cambia la respuesta (req. 9)
                failure = type(exc).__name__
            if failure is not None:
                logger.warning(
                    "Correo de invitación no programado (request_id=%s, tipo=%s)",
                    request_id,
                    failure,
                )

        response.call_on_close(enviar)
        return response

    return ENVIANDO
