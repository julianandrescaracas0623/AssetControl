"""Modelos de las copias de seguridad (spec 030). El esquema lo crea ``0037_copias``."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, FetchedValue, Integer, SmallInteger, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.auth.models import Base
from app.db import TenantScoped


class CopiaConfig(TenantScoped, Base):
    __tablename__ = "copia_config"
    __mapper_args__ = {"eager_defaults": True}

    tenant_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    frecuencia: Mapped[str] = mapped_column(Text)
    conservar: Mapped[int] = mapped_column(SmallInteger)
    actualizada_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    actualizada_por: Mapped[uuid.UUID] = mapped_column(Uuid)


class CopiaSeguridad(TenantScoped, Base):
    __tablename__ = "copia_seguridad"
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    clave: Mapped[str] = mapped_column(Text)
    origen: Mapped[str] = mapped_column(Text)
    bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(Text)
    activos: Mapped[int] = mapped_column(Integer)
    creada_por: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    creada_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    retirada_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
