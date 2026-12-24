"""Modelo de ``tavo_nota`` (spec 034). El esquema lo crea ``0040_tavo_nota``."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, FetchedValue, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.auth.models import Base
from app.db import TenantScoped


class TavoNota(TenantScoped, Base):
    __tablename__ = "tavo_nota"
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    alcance: Mapped[str] = mapped_column(Text)
    texto: Mapped[str] = mapped_column(Text)
    creada_por: Mapped[uuid.UUID] = mapped_column(Uuid)
    creada_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    retirada_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
