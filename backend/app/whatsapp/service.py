"""Vincular un número de WhatsApp a una persona y darle a Tavo su acceso (spec 035).

El número no se guarda: se guarda su HMAC con una clave derivada de ``SECRET_KEY`` y sus
cuatro últimos dígitos, para mostrarlos. El código se muestra una vez y se guarda su HMAC;
vale 10 minutos y una sola vez. Todo corre en la ``tenant_session`` de la empresa del número,
con su RLS.
"""

import hashlib
import hmac
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

from flask import current_app
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.auth import service as auth
from app.auth.credentials import derive_key
from app.whatsapp.models import WhatsappVinculo

VIGENCIA_CODIGO = timedelta(minutes=10)
# Lo justo para responder un mensaje; revocar corta los siguientes.
VIGENCIA_ACCESO = timedelta(minutes=5)
# Sin 0/O ni 1/I: se puede dictar o escribir a mano. 8 de 32 letras: 40 bits.
ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_CODIGO = re.compile(r"(?:TAVO)?[\s-]*([A-Z2-9]{4})[\s-]*([A-Z2-9]{4})")
_TELEFONO = re.compile(r"[0-9]{8,15}")


def normalizar_telefono(valor: object) -> str | None:
    """Solo dígitos con indicativo, como lo manda WhatsApp (``573001234567``)."""
    if not isinstance(valor, str):
        return None
    digitos = valor.strip().removeprefix("+")
    return digitos if _TELEFONO.fullmatch(digitos) else None


def normalizar_codigo(valor: object) -> str | None:
    if not isinstance(valor, str) or len(valor) > 40:
        return None
    hallado = _CODIGO.fullmatch(valor.strip().upper())
    return None if hallado is None else hallado[1] + hallado[2]


def nuevo_codigo() -> str:
    letras = "".join(secrets.choice(ALFABETO) for _ in range(8))
    return f"TAVO-{letras[:4]}-{letras[4:]}"


def _hmac(contexto: str, valor: str) -> bytes:
    clave = derive_key(current_app.config["SECRET_KEY"], contexto)
    return hmac.new(clave, valor.encode(), hashlib.sha256).digest()


def _hash_codigo(normalizado: str) -> bytes:
    # Con clave: quien lea la base no puede probar los 2^40 códigos por su cuenta.
    return _hmac("whatsapp-codigo", normalizado)


def _hmac_telefono(telefono: str) -> bytes:
    return _hmac("whatsapp-telefono", telefono)


def enlace(numero: str, codigo: str) -> str:
    return f"https://wa.me/{numero}?text={quote(f'Hola Tavo, mi código es {codigo}')}"


def _bloquear(session: Session, tenant_id: uuid.UUID) -> None:
    # Vincular, pedir código y desvincular se hacen de a uno por empresa: sin carreras entre
    # los índices únicos.
    session.scalar(select(func.pg_advisory_xact_lock(func.hashtextextended(str(tenant_id), 35))))


def _vigentes(*condiciones):
    return select(WhatsappVinculo).where(WhatsappVinculo.revocado_en.is_(None), *condiciones)


def estado(session: Session, usuario_id: uuid.UUID) -> dict[str, object]:
    filas = list(session.scalars(_vigentes(WhatsappVinculo.usuario_id == usuario_id)))
    vinculado = next((f for f in filas if f.vinculado_en is not None), None)
    pendiente = any(
        f.vinculado_en is None and f.codigo_expira_en > datetime.now(UTC) for f in filas
    )
    return {
        "vinculado": None
        if vinculado is None
        else {
            "telefono_final": vinculado.telefono_final,
            "desde": vinculado.vinculado_en.isoformat() if vinculado.vinculado_en else None,
        },
        "pendiente": pendiente,
    }


def pedir_codigo(
    session: Session, tenant_id: uuid.UUID, usuario_id: uuid.UUID
) -> tuple[str, datetime]:
    """Un código nuevo; el pendiente anterior deja de valer. El número vinculado sigue hasta
    que otro lo reemplace."""
    _bloquear(session, tenant_id)
    session.execute(
        update(WhatsappVinculo)
        .where(
            WhatsappVinculo.usuario_id == usuario_id,
            WhatsappVinculo.vinculado_en.is_(None),
            WhatsappVinculo.revocado_en.is_(None),
        )
        .values(revocado_en=func.now())
    )
    codigo = nuevo_codigo()
    expira = datetime.now(UTC) + VIGENCIA_CODIGO
    session.add(
        WhatsappVinculo(
            id=uuid.uuid4(),
            tenant_id=tenant_id,
            usuario_id=usuario_id,
            codigo_hash=_hash_codigo(normalizar_codigo(codigo) or ""),
            codigo_expira_en=expira,
        )
    )
    session.flush()
    return codigo, expira


def desvincular_persona(session: Session, tenant_id: uuid.UUID, usuario_id: uuid.UUID) -> None:
    _bloquear(session, tenant_id)
    session.execute(
        update(WhatsappVinculo)
        .where(WhatsappVinculo.usuario_id == usuario_id, WhatsappVinculo.revocado_en.is_(None))
        .values(revocado_en=func.now())
    )


def vincular(session: Session, tenant_id: uuid.UUID, telefono: str, codigo: str) -> bool:
    """``True`` si el código estaba pendiente, vigente y su persona sigue activa."""
    _bloquear(session, tenant_id)
    fila = session.scalars(
        _vigentes(
            WhatsappVinculo.codigo_hash == _hash_codigo(codigo),
            WhatsappVinculo.vinculado_en.is_(None),
            WhatsappVinculo.codigo_expira_en > func.now(),
        )
    ).one_or_none()
    if fila is None or auth.usuario_vigente(session, fila.usuario_id, tenant_id) is None:
        return False
    huella = _hmac_telefono(telefono)
    # El número deja a quien lo tuviera, y la persona deja su número anterior.
    session.execute(
        update(WhatsappVinculo)
        .where(
            WhatsappVinculo.vinculado_en.is_not(None),
            WhatsappVinculo.revocado_en.is_(None),
            (WhatsappVinculo.telefono_hmac == huella)
            | (WhatsappVinculo.usuario_id == fila.usuario_id),
        )
        .values(revocado_en=func.now())
    )
    fila.telefono_hmac = huella
    fila.telefono_final = telefono[-4:]
    fila.vinculado_en = func.now()
    session.flush()
    return True


def acceso(session: Session, telefono: str) -> tuple[str, str] | None:
    """``(token, rol)`` de 5 minutos para quien tiene vinculado ``telefono``, o ``None``."""
    fila = session.scalars(
        _vigentes(
            WhatsappVinculo.telefono_hmac == _hmac_telefono(telefono),
            WhatsappVinculo.vinculado_en.is_not(None),
        )
    ).one_or_none()
    if fila is None:
        return None
    persona = auth.usuario_vigente(session, fila.usuario_id, fila.tenant_id)
    if persona is None:
        return None
    return auth.emitir_acceso(persona, VIGENCIA_ACCESO), persona.rol


def desvincular_telefono(session: Session, tenant_id: uuid.UUID, telefono: str) -> None:
    _bloquear(session, tenant_id)
    session.execute(
        update(WhatsappVinculo)
        .where(
            WhatsappVinculo.telefono_hmac == _hmac_telefono(telefono),
            WhatsappVinculo.revocado_en.is_(None),
        )
        .values(revocado_en=func.now())
    )
