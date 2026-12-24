"""Modelos de mantenimientos (spec 031). El esquema lo crea ``0038_mantenimientos``.

Las columnas sin ``INSERT`` para la aplicación llevan ``FetchedValue``: no se envían al
insertar.
"""

import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, FetchedValue, Integer, SmallInteger, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.auth.models import Base
from app.db import TenantScoped


class MantenimientoPlan(TenantScoped, Base):
    __tablename__ = "mantenimiento_plan"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    activo_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    tipo: Mapped[str] = mapped_column(Text)
    cada_meses: Mapped[int] = mapped_column(SmallInteger)
    proxima_fecha: Mapped[date] = mapped_column(Date)
    actualizado_por: Mapped[uuid.UUID] = mapped_column(Uuid)
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    retirado_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )


class Mantenimiento(TenantScoped, Base):
    __tablename__ = "mantenimiento"
    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    tipo: Mapped[str] = mapped_column(Text)
    fecha: Mapped[date] = mapped_column(Date)
    realizado_por: Mapped[str] = mapped_column(Text)
    nota: Mapped[str | None] = mapped_column(Text)
    soporte_clave: Mapped[str | None] = mapped_column(Text, server_default=FetchedValue())
    soporte_nombre: Mapped[str | None] = mapped_column(Text, server_default=FetchedValue())
    soporte_tipo: Mapped[str | None] = mapped_column(Text, server_default=FetchedValue())
    soporte_bytes: Mapped[int | None] = mapped_column(Integer, server_default=FetchedValue())
    creado_por: Mapped[uuid.UUID] = mapped_column(Uuid)
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    anulado_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=FetchedValue()
    )
    anulado_por: Mapped[uuid.UUID | None] = mapped_column(Uuid, server_default=FetchedValue())


class MantenimientoActivo(TenantScoped, Base):
    __tablename__ = "mantenimiento_activo"

    tenant_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    mantenimiento_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    activo_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
