"""Modelo de ``reporte`` (spec 032). El esquema lo crea ``0039_reportes``."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, FetchedValue, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.auth.models import Base
from app.db import TenantScoped


class Reporte(TenantScoped, Base):
    __tablename__ = "reporte"
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    activo_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    descripcion: Mapped[str] = mapped_column(Text)
    canal: Mapped[str] = mapped_column(Text)
    creado_por: Mapped[uuid.UUID] = mapped_column(Uuid)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    # Sin INSERT para la aplicación: las pone la base o un UPDATE.
    foto_clave: Mapped[str | None] = mapped_column(Text, server_default=FetchedValue())
    estado: Mapped[str] = mapped_column(Text, server_default=FetchedValue())
    respuesta: Mapped[str | None] = mapped_column(Text, server_default=FetchedValue())
    atendido_por: Mapped[uuid.UUID | None] = mapped_column(Uuid, server_default=FetchedValue())
    atendido_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
