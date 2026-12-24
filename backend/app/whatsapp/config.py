"""Configuración de Tavo por WhatsApp (spec 035).

- ``WHATSAPP_EMPRESA``: la empresa (UUID) a la que pertenece el número de Tavo.
- ``WHATSAPP_NUMERO``: ese número, solo dígitos y con indicativo (``573001234567``), para el
  enlace que abre el chat.
- ``AGENTE_SECRETO``: secreto compartido con el servicio de Tavo, de 32 bytes o más.

Las tres o ninguna: sin ellas el canal no existe (``404``). Ningún mensaje repite un valor.
"""

import re
import uuid
from collections.abc import Mapping
from dataclasses import dataclass, field

VARIABLES = ("WHATSAPP_EMPRESA", "WHATSAPP_NUMERO", "AGENTE_SECRETO")
MIN_SECRETO = 32
_NUMERO = re.compile(r"[0-9]{8,15}")


class WhatsappNoValidoError(RuntimeError):
    """Falta o sobra una variable del canal, o una no tiene la forma. Sin valores."""

    def __init__(self, nombres: list[str]) -> None:
        super().__init__(
            f"Configuración de WhatsApp no válida en {', '.join(nombres)}: van las tres "
            f"({', '.join(VARIABLES)}) o ninguna; el número solo con dígitos y el secreto de "
            f"{MIN_SECRETO} bytes o más."
        )


@dataclass(frozen=True)
class WhatsappConfig:
    empresa: uuid.UUID
    numero: str
    agente_secreto: str = field(repr=False)


def load_whatsapp(fuente: Mapping[str, str]) -> WhatsappConfig | None:
    valores = {n: (fuente.get(n) or "").strip() for n in VARIABLES}
    puestas = [n for n, v in valores.items() if v]
    if not puestas:
        return None
    if len(puestas) != len(VARIABLES):
        raise WhatsappNoValidoError([n for n in VARIABLES if n not in puestas])
    malas = []
    try:
        empresa = uuid.UUID(valores["WHATSAPP_EMPRESA"])
    except ValueError:
        malas.append("WHATSAPP_EMPRESA")
    if not _NUMERO.fullmatch(valores["WHATSAPP_NUMERO"]):
        malas.append("WHATSAPP_NUMERO")
    if len(valores["AGENTE_SECRETO"].encode()) < MIN_SECRETO:
        malas.append("AGENTE_SECRETO")
    if malas:
        raise WhatsappNoValidoError(malas)
    return WhatsappConfig(empresa, valores["WHATSAPP_NUMERO"], valores["AGENTE_SECRETO"])
