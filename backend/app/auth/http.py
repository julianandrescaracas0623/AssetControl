"""Política HTTP de las rutas de acceso (spec 002, T4; plan.md §2.2, A25, Q9).

En ``/auth`` e ``/invitaciones`` (y todo lo que cuelga de ellas):

- ``Cache-Control: no-store`` y ``Referrer-Policy: no-referrer`` en toda
  respuesta, también en las de error.
- Cuerpo máximo de 4 KB: ``413`` (``cuerpo_demasiado_grande``) si
  ``Content-Length`` lo supera, y el flujo queda limitado para cuerpos sin
  ``Content-Length``.

Las pruebas por ruta se escriben en T6/T8/T9, cuando existan las rutas.

``is_same_site_request`` (T7, Q14) la usan ``/auth/refresh`` y ``/auth/logout``.
"""

import io
import re
from urllib.parse import urlsplit

from flask import Flask, abort, has_request_context, request
from flask.wrappers import Response

from app.config import Config

AUTH_PATH_PREFIXES: tuple[str, ...] = ("/auth", "/invitaciones")
# Spec 003: el catálogo también recibe solo JSON pequeño (sin cabeceras de /auth).
SMALL_BODY_PATH_PREFIXES: tuple[str, ...] = (
    *AUTH_PATH_PREFIXES,
    "/ubicaciones",
    "/categorias",
    "/activos",
    "/sesiones",
    "/empresa",
    "/copias",
    "/reportes",
    "/tavo",
    # Spec 035.
    "/whatsapp",
    "/canales",
)
AUTH_MAX_BODY_BYTES = 4096
# Spec 012: las subidas de fotos (multipart) admiten la imagen de 10 MB y el formulario.
_UUID = "[0-9a-fA-F-]{36}"
# Spec 031: el soporte de un mantenimiento tiene el mismo tope.
FOTO_PATH = re.compile(
    rf"/activos/{_UUID}/foto|/sesiones/{_UUID}/verificaciones/{_UUID}/foto"
    rf"|/mantenimientos/{_UUID}/soporte|/reportes/{_UUID}/foto"
)
FOTO_MAX_BODY_BYTES = 10 * 1024 * 1024 + 256 * 1024
# Spec 013: el logo de la empresa (2 MB) y su formulario.
LOGO_PATH = "/empresa/logo"
LOGO_MAX_BODY_BYTES = 2 * 1024 * 1024 + 64 * 1024
# Spec 031: hasta 100 activos por solicitud.
MANTENIMIENTOS_PATH = "/mantenimientos"
MANTENIMIENTOS_MAX_BODY_BYTES = 16 * 1024
REFRESH_COOKIE_SECURE_NAME = "__Secure-refresh"
REFRESH_COOKIE_DEVELOPMENT_NAME = "refresh"
# Q14: cabecera personalizada obligatoria en /auth/refresh y /auth/logout. Un sitio
# ajeno no puede enviarla sin un preflight CORS, que la API no responde.
CSRF_HEADER = "X-AssetControl-CSRF"
CSRF_HEADER_VALUE = "1"


def _under(path: str, prefixes: tuple[str, ...]) -> bool:
    return any(path == prefix or path.startswith(prefix + "/") for prefix in prefixes)


def is_auth_path(path: str) -> bool:
    return _under(path, AUTH_PATH_PREFIXES)


def is_small_body_path(path: str) -> bool:
    return _under(path, SMALL_BODY_PATH_PREFIXES) and not is_photo_path(path) and path != LOGO_PATH


def is_photo_path(path: str) -> bool:
    return FOTO_PATH.fullmatch(path) is not None


def refresh_cookie_options(config: Config) -> dict[str, object]:
    """Atributos de la cookie de refresh: ``Secure`` salvo ``development`` explícito."""
    secure = config.secure_cookies
    # Spec 010b: en producción la API vive bajo ``/api`` (``SCRIPT_NAME``) y la cookie
    # debe ir a ``/api/auth``; en desarrollo no hay prefijo (el proxy de Vite la reescribe).
    prefijo = request.script_root if has_request_context() else ""
    return {
        "key": REFRESH_COOKIE_SECURE_NAME if secure else REFRESH_COOKIE_DEVELOPMENT_NAME,
        "secure": secure,
        "httponly": True,
        "samesite": "Lax",
        "path": f"{prefijo}/auth",
    }


_SAME_SITE_FETCH = frozenset({"same-origin", "same-site"})


def is_same_site_request() -> bool:
    """Q14: la petición trae la cabecera personalizada y viene del mismo sitio.

    - ``X-AssetControl-CSRF: 1`` es obligatoria (la barrera principal: un sitio
      ajeno no la puede mandar sin un preflight CORS que la API no responde).
    - ``Sec-Fetch-Site``, si llega, manda: solo ``same-origin`` o ``same-site``
      (``cross-site`` y ``none`` se rechazan).
    - Sin ``Sec-Fetch-Site`` (navegador antiguo), si llega ``Origin`` su host debe
      ser el de la petición (sin mirar el puerto: el proxy de Vite cambia de
      puerto); ``Origin: null`` se rechaza.
    - Sin ninguna de las dos (cliente que no es navegador) basta la cabecera.
    """
    if request.headers.get(CSRF_HEADER) != CSRF_HEADER_VALUE:
        return False
    fetch_site = request.headers.get("Sec-Fetch-Site")
    if fetch_site is not None:
        return fetch_site.strip().lower() in _SAME_SITE_FETCH
    origin = request.headers.get("Origin")
    if origin is None:
        return True
    origin_host = urlsplit(origin.strip()).hostname
    return origin_host is not None and origin_host == urlsplit(request.host_url).hostname


def register_auth_http_policy(app: Flask) -> None:
    @app.before_request
    def _limit_auth_body() -> None:
        if is_photo_path(request.path):
            limit = FOTO_MAX_BODY_BYTES
        elif request.path == LOGO_PATH:
            limit = LOGO_MAX_BODY_BYTES
        elif is_small_body_path(request.path):
            limit = AUTH_MAX_BODY_BYTES
        elif _under(request.path, (MANTENIMIENTOS_PATH,)):
            limit = MANTENIMIENTOS_MAX_BODY_BYTES
        else:
            return
        request.max_content_length = limit
        if request.content_length is not None:
            if request.content_length > limit:
                abort(413)
            return
        if request.environ.get("wsgi.input_terminated"):
            # Sin Content-Length (p. ej. chunked) Werkzeug truncaría en silencio al
            # límite: se lee hasta un byte más y se responde 413 si lo supera.
            body = request.environ["wsgi.input"].read(limit + 1)
            if len(body) > limit:
                abort(413)
            request.environ["wsgi.input"] = io.BytesIO(body)

    @app.after_request
    def _auth_headers(response: Response) -> Response:
        if is_auth_path(request.path):
            response.headers["Cache-Control"] = "no-store"
            response.headers["Referrer-Policy"] = "no-referrer"
        return response
