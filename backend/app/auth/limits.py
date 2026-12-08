"""Límites de tasa de login, refresh, validar y aceptar invitación (spec 002, T10) y de
recuperar y restablecer contraseña (spec 014, T4; R12, plan §6).

R13, Q10 y A13; contadores en la tabla de infraestructura ``limite_tasa``
(``docs/03`` cambio 6, ``plan.md`` §3.1), sin Flask-Limiter ni Redis.

- **Antes del trabajo caro.** Cada ruta llama a su ``limit_*`` después de validar
  la forma del cuerpo y antes de Argon2 y de cualquier función ``acceso.*``. El
  intento se suma en una **transacción propia y confirmada**
  (``app.db.contar_intentos``): el fallo posterior de la petición no lo revierte.
- **Atómico.** Un ``INSERT ... ON CONFLICT DO UPDATE ... RETURNING intentos`` por
  contador; se permite la petición si, tras sumar, ``intentos <= umbral``. Con N
  peticiones simultáneas pasan exactamente las que caben.
- **Falla cerrado.** Si contar falla por cualquier motivo: ``503``
  (``ServiceUnavailableError``) sin tocar la cuenta ni Argon2. En el log solo el
  tipo del error y su ``sqlstate``.
- **Claves.** HMAC-SHA256 con una clave derivada de ``SECRET_KEY`` y contexto
  propio por tipo (``derive_key``): por IP sobre la dirección agrupada
  (``client_address``) y por cuenta sobre ``normalize_email``. Lo que no se puede
  normalizar (vacío, NUL, sustituto, letras inestables) va a un único cubo fijo,
  distinto de toda cuenta real. Se cuenta igual exista o no la cuenta.
- **IP del cliente.** ``request.remote_addr``: sin proxy de confianza es la del par
  TCP (se ignora ``X-Forwarded-For``); con ``TRUSTED_PROXY_HOPS = N`` la fija
  ``ProxyFix`` (``x_for=N``) con la dirección que añadió el último proxy de
  confianza, así que una IP falsa antepuesta por el cliente no cuenta. IPv6 se
  agrupa por /64 (un cliente suele tener el prefijo entero); IPv4 mapeada en IPv6
  cuenta como IPv4; lo que no es una IP va a un cubo fijo.
- **``429`` genérico** (``TooManyRequestsError``): mismo cuerpo y cabeceras para
  toda cuenta y endpoint; ``Retry-After`` es la duración de la ventana, constante.
- **Solo los fallos de login y refresh.** Si la petición termina bien se devuelve
  su intento (``give_back``); validar y aceptar cuentan todas (Q10). El logout no
  se limita.
- **Consola de plataforma (spec 017).** Login por IP y cuenta (``plat_login_*``), refresh
  por IP (``plat_refresh_ip``) y acciones de Empresas por desarrollador (``plat_accion``,
  HMAC del id con contexto propio; cuentan todas, sin ``give_back``).
- **Recuperar y restablecer (spec 014).** Cuentan todas las peticiones, sin
  ``give_back``: ``recuperar_ip`` y ``recuperar_cuenta`` (``account_key`` del correo,
  exista o no; lo no normalizable en el cubo fijo) y ``restablecer_ip``. Los dos de
  recuperar se suman en la **misma** transacción que ``acceso.solicitar_recuperacion``
  (``limit_recover_and_request``; M1 de la auditoría de T2): el ``upsert`` es una
  escritura en todas las ramas. Superado: ``429`` sin llamar a la función; si no se
  puede contar, ``503``.
- **Crear invitaciones (spec 026, T2; D2).** Por admin (``invitar_creador``, HMAC del
  ``usuario_id``) y por empresa (``invitar_empresa``, HMAC del ``tenant_id``), cada uno con
  su contexto propio de ``derive_key``. Cuentan todas las peticiones, sin ``give_back``, en
  su **propia ventana** (``invitar_window_seconds``, 24 h por defecto): el ``Retry-After``
  del ``429`` es esa ventana. Las demás funciones siguen con la ventana global.

Nada de este módulo registra IP, email, claves ni el mensaje de un error de base.
"""

import hashlib
import hmac
import ipaddress
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from flask import current_app, request

from app.auth.credentials import derive_key
from app.auth.service import normalize_email
from app.config import RateLimits, get_config
from app.db import (
    CounterRow,
    CounterUnavailableError,
    contar_intentos,
    contar_y_solicitar_recuperacion,
    devolver_intentos,
    error_summary,
)
from app.errors import ServiceUnavailableError, TooManyRequestsError, current_request_id

IP_KEY_CONTEXT = "limite-tasa-ip"
ACCOUNT_KEY_CONTEXT = "limite-tasa-cuenta"
# Dirección que no es una IP (o falta): todas comparten un contador.
UNKNOWN_ADDRESS = "desconocida"
# Prefijos de un byte: la cuenta real y el cubo fijo nunca dan el mismo mensaje.
_ACCOUNT_PREFIX = b"\x00"
_UNNORMALIZABLE_ACCOUNT = b"\x01sin-normalizar"
_IPV6_GROUP_PREFIX = 64

LOGIN_IP = "login_ip"
LOGIN_ACCOUNT = "login_cuenta"
REFRESH_IP = "refresh_ip"
VALIDATE_IP = "validar_ip"
ACCEPT_IP = "aceptar_ip"
RECOVER_IP = "recuperar_ip"
RECOVER_ACCOUNT = "recuperar_cuenta"
RESET_IP = "restablecer_ip"
# Spec 017 (R3): login de la consola de plataforma, contadores propios.
PLAT_LOGIN_IP = "plat_login_ip"
PLAT_LOGIN_ACCOUNT = "plat_login_cuenta"
# Spec 017, T4 (O1 de T3b; migración 0025): acciones de la consola por desarrollador y
# refresh de plataforma por IP, separados del refresh del tenant.
PLAT_ACTION = "plat_accion"
PLAT_REFRESH_IP = "plat_refresh_ip"
DEVELOPER_KEY_CONTEXT = "limite-tasa-desarrollador"
# Spec 026, T2 (migración 0035): crear invitaciones por admin y por empresa.
INVITE_CREATOR = "invitar_creador"
INVITE_TENANT = "invitar_empresa"
INVITE_CREATOR_KEY_CONTEXT = "limite-tasa-invitar-creador"
INVITE_TENANT_KEY_CONTEXT = "limite-tasa-invitar-empresa"


def client_address(raw: str | None) -> str:
    """Dirección del cliente para el contador: IPv4 tal cual, IPv6 como su /64."""
    if raw is None:
        return UNKNOWN_ADDRESS
    try:
        address = ipaddress.ip_address(raw.strip())
    except ValueError:
        return UNKNOWN_ADDRESS
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped is not None:
            return str(address.ipv4_mapped)
        # int() descarta el identificador de zona (``%eth0``).
        bits = 128 - _IPV6_GROUP_PREFIX
        network = ipaddress.IPv6Network((int(address) >> bits << bits, _IPV6_GROUP_PREFIX))
        return str(network)
    return str(address)


def ip_key(secret_key: str, address: str) -> bytes:
    """HMAC de la dirección ya agrupada (``client_address``); 32 bytes."""
    key = derive_key(secret_key, IP_KEY_CONTEXT)
    return hmac.new(key, address.encode(), hashlib.sha256).digest()


def account_key(secret_key: str, email: str) -> bytes:
    """HMAC del email normalizado; lo no normalizable comparte un cubo fijo. 32 bytes."""
    normalized = normalize_email(email)
    message = (
        _UNNORMALIZABLE_ACCOUNT if normalized is None else _ACCOUNT_PREFIX + normalized.encode()
    )
    key = derive_key(secret_key, ACCOUNT_KEY_CONTEXT)
    return hmac.new(key, message, hashlib.sha256).digest()


def developer_key(secret_key: str, desarrollador_id: object) -> bytes:
    """HMAC del id del desarrollador (``plat_accion``); 32 bytes, contexto propio."""
    key = derive_key(secret_key, DEVELOPER_KEY_CONTEXT)
    return hmac.new(key, str(desarrollador_id).encode(), hashlib.sha256).digest()


def invite_creator_key(secret_key: str, usuario_id: object) -> bytes:
    """HMAC del id del admin que invita (``invitar_creador``); 32 bytes, contexto propio."""
    key = derive_key(secret_key, INVITE_CREATOR_KEY_CONTEXT)
    return hmac.new(key, str(usuario_id).encode(), hashlib.sha256).digest()


def invite_tenant_key(secret_key: str, tenant_id: object) -> bytes:
    """HMAC del id de la empresa (``invitar_empresa``); 32 bytes, contexto propio."""
    key = derive_key(secret_key, INVITE_TENANT_KEY_CONTEXT)
    return hmac.new(key, str(tenant_id).encode(), hashlib.sha256).digest()


@dataclass(frozen=True)
class Counter:
    """Un contador tras sumar el intento de esta petición."""

    ambito: str
    clave_hash: bytes
    ventana_inicio: datetime
    intentos: int
    limit: int

    @property
    def exceeded(self) -> bool:
        return self.intentos > self.limit


def increment_attempts(
    items: Sequence[tuple[str, bytes, int]], window_seconds: int
) -> list[Counter]:
    """Suma un intento a cada ``(ambito, clave_hash, umbral)``; transacción propia confirmada."""
    rows = contar_intentos([(ambito, clave) for ambito, clave, _ in items], window_seconds)
    return _counters(items, rows)


def _unavailable(failure: tuple[str, str]) -> ServiceUnavailableError:
    current_app.logger.error(
        "Límite de tasa no disponible; se responde 503 (request_id=%s, tipo=%s, sqlstate=%s)",
        current_request_id(),
        *failure,
    )
    return ServiceUnavailableError()


def _enforce(
    items: Sequence[tuple[str, bytes, int]],
    limits: RateLimits,
    window_seconds: int | None = None,
) -> list[Counter]:
    """Cuenta y comprueba; ``window_seconds`` por defecto es la ventana global."""
    window = limits.window_seconds if window_seconds is None else window_seconds
    failure: tuple[str, str] | None = None
    counters: list[Counter] = []
    try:
        counters = increment_attempts(items, window)
    except Exception as exc:  # noqa: BLE001 - falla cerrado ante cualquier error
        failure = error_summary(exc)
    if failure is not None:
        # Fuera del except: sin causa ni contexto que arrastren SQL, parámetros o valores.
        raise _unavailable(failure)
    return _check(counters, window)


def _counters(items: Sequence[tuple[str, bytes, int]], rows: Sequence[CounterRow]) -> list[Counter]:
    return [
        Counter(
            ambito=ambito,
            clave_hash=clave,
            ventana_inicio=row.ventana_inicio,
            intentos=row.intentos,
            limit=limit,
        )
        for (ambito, clave, limit), row in zip(items, rows, strict=True)
    ]


def _check(counters: list[Counter], window_seconds: int) -> list[Counter]:
    """``429`` (``Retry-After`` = la ventana) si algún contador superó su umbral."""
    exceeded = sorted({counter.ambito for counter in counters if counter.exceeded})
    if exceeded:
        current_app.logger.warning(
            "Límite de tasa superado (request_id=%s, ambito=%s)",
            current_request_id(),
            ",".join(exceeded),
        )
        raise TooManyRequestsError(window_seconds)
    return counters


def _settings() -> tuple[str, RateLimits]:
    return current_app.config["SECRET_KEY"], get_config(current_app).rate_limits


def _ip() -> str:
    return client_address(request.remote_addr)


def limit_login(email: str) -> list[Counter]:
    """Login: por IP y por cuenta (exista o no). ``429``/``503`` antes de Argon2."""
    secret, limits = _settings()
    return _enforce(
        [
            (LOGIN_IP, ip_key(secret, _ip()), limits.login_ip),
            (LOGIN_ACCOUNT, account_key(secret, email), limits.login_account),
        ],
        limits,
    )


def limit_platform_login(email: str) -> list[Counter]:
    """Login de plataforma (spec 017, R3): por IP y por cuenta (exista o no), con sus
    propios ámbitos. ``429``/``503`` antes de Argon2 y de ``plataforma_buscar_login``."""
    secret, limits = _settings()
    return _enforce(
        [
            (PLAT_LOGIN_IP, ip_key(secret, _ip()), limits.plat_login_ip),
            (PLAT_LOGIN_ACCOUNT, account_key(secret, email), limits.plat_login_account),
        ],
        limits,
    )


def limit_platform_action(desarrollador_id: object) -> list[Counter]:
    """Acción de la consola (``POST``/``PATCH`` de Empresas; O1): por desarrollador, cuenta
    toda petición autenticada (sin ``give_back``). ``429``/``503`` antes de Argon2."""
    secret, limits = _settings()
    return _enforce(
        [(PLAT_ACTION, developer_key(secret, desarrollador_id), limits.plat_accion)], limits
    )


def limit_platform_refresh() -> list[Counter]:
    """Refresh de plataforma por IP, con su propio ámbito (O1)."""
    secret, limits = _settings()
    return _enforce([(PLAT_REFRESH_IP, ip_key(secret, _ip()), limits.plat_refresh_ip)], limits)


def limit_refresh() -> list[Counter]:
    secret, limits = _settings()
    return _enforce([(REFRESH_IP, ip_key(secret, _ip()), limits.refresh_ip)], limits)


def limit_validate() -> list[Counter]:
    secret, limits = _settings()
    return _enforce([(VALIDATE_IP, ip_key(secret, _ip()), limits.validate_ip)], limits)


def limit_accept() -> list[Counter]:
    secret, limits = _settings()
    return _enforce([(ACCEPT_IP, ip_key(secret, _ip()), limits.accept_ip)], limits)


def limit_reset() -> list[Counter]:
    """Restablecer contraseña: por IP; antes de Argon2 y de ``acceso.*`` (spec 014)."""
    secret, limits = _settings()
    return _enforce([(RESET_IP, ip_key(secret, _ip()), limits.reset_ip)], limits)


def limit_invite(tenant_id: object, usuario_id: object) -> list[Counter]:
    """Crear invitación (spec 026, req. 11): por admin y por empresa, en su propia ventana.

    Cuenta toda petición válida (sin ``give_back``), después de validar el cuerpo y antes del
    ``INSERT``. ``429`` con ``Retry-After`` = ``invitar_window_seconds`` si se supera un
    umbral; ``503`` si no se puede contar.
    """
    secret, limits = _settings()
    return _enforce(
        [
            (INVITE_CREATOR, invite_creator_key(secret, usuario_id), limits.invitar_creador),
            (INVITE_TENANT, invite_tenant_key(secret, tenant_id), limits.invitar_empresa),
        ],
        limits,
        limits.invitar_window_seconds,
    )


def limit_recover_and_request(email: str, destino: str, clave: str) -> bool:
    """Recuperar contraseña: cuenta por IP y por cuenta y, si cabe, pide el enlace.

    ``email`` es el recibido (la clave del contador se calcula con ``account_key``, exista
    o no la cuenta); ``destino`` el correo normalizado que recibe la función (vacío si no
    hay uno válido) y ``clave = sha256(token)`` en hex. Todo en una transacción
    (``app.db.contar_y_solicitar_recuperacion``). ``429`` si se supera un umbral (la
    función no se llama), ``503`` si no se puede contar. Devuelve ``True`` solo si la
    función creó el enlace; el resultado nunca cambia la respuesta (R1).
    """
    secret, limits = _settings()
    items = [
        (RECOVER_IP, ip_key(secret, _ip()), limits.recover_ip),
        (RECOVER_ACCOUNT, account_key(secret, email), limits.recover_account),
    ]

    def permitido(rows: list[CounterRow]) -> bool:
        return not any(counter.exceeded for counter in _counters(items, rows))

    failure: tuple[str, str] | None = None
    rows: list[CounterRow] = []
    created: bool | None = None
    try:
        rows, created = contar_y_solicitar_recuperacion(
            [(ambito, clave_hash) for ambito, clave_hash, _ in items],
            limits.window_seconds,
            permitido,
            destino,
            clave,
        )
    except CounterUnavailableError as exc:
        failure = (exc.tipo, exc.sqlstate)
    if failure is not None:
        raise _unavailable(failure)
    _check(_counters(items, rows), limits.window_seconds)
    return created is True


def give_back(counters: Sequence[Counter]) -> None:
    """Devuelve el intento de una petición que terminó bien (login y refresh).

    Si la base falla aquí la petición ya tuvo éxito: se registra el tipo y el intento
    queda contado (el error solo puede endurecer el límite, nunca relajarlo).
    """
    failure: tuple[str, str] | None = None
    try:
        devolver_intentos([(c.ambito, c.clave_hash, c.ventana_inicio) for c in counters])
    except Exception as exc:  # noqa: BLE001 - la petición ya terminó bien
        failure = error_summary(exc)
    if failure is not None:
        current_app.logger.warning(
            "No se pudo devolver el intento al límite de tasa (request_id=%s, tipo=%s, "
            "sqlstate=%s)",
            current_request_id(),
            *failure,
        )
