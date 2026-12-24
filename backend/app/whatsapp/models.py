"""Modelo de ``whatsapp_vinculo`` (spec 035). El esquema lo crea ``0041_whatsapp_vinculo``."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, FetchedValue, LargeBinary, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.auth.models import Base
from app.db import TenantScoped


class WhatsappVinculo(TenantScoped, Base):
    __tablename__ = "whatsapp_vinculo"
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    usuario_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    codigo_hash: Mapped[bytes] = mapped_column(LargeBinary)
    codigo_expira_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    telefono_hmac: Mapped[bytes | None] = mapped_column(LargeBinary, server_default=FetchedValue())
    telefono_final: Mapped[str | None] = mapped_column(Text, server_default=FetchedValue())
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    vinculado_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    revocado_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
