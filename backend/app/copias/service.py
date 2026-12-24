"""Copias de seguridad de una empresa: crear, conservar, listar y leer (spec 030)."""

import hashlib
import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from functools import cache

from flask import Flask
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.activos import exportar
from app.activos.models import Activo
from app.auth.models import Usuario
from app.conexiones import revision_del_repo
from app.conteo.exportar import Empresa
from app.copias import archivo
from app.copias.models import CopiaConfig, CopiaSeguridad
from app.db import leer_tablas, tenant_session
from app.empresa import service as empresa
from app.fotos.almacen import Almacen, ObjetoNoEncontrado

logger = logging.getLogger("assetcontrol.copias")

EXTENSION_KEY = "assetcontrol.copias"
FRECUENCIAS = {"diaria": 1, "semanal": 7, "apagada": None}
CONSERVAR = (7, 90)
POR_DEFECTO = ("diaria", 30)
# Las manuales no vencen por fecha, pero no crecen sin fin.
MANUALES = 20
# Margen antes de avisar que las automáticas no están saliendo.
GRACIA = timedelta(days=1)

SIN_CONFIGURAR = (
    503,
    "copias_no_disponibles",
    "Las copias de seguridad no están configuradas.",
)
DANADA = (
    503,
    "copia_danada",
    "El archivo de esa copia falta o está dañado. Usa otra copia.",
)
EN_CURSO = (409, "copia_en_curso", "Ya se está haciendo una copia. Espera un momento.")
SIN_ALMACEN = (
    503,
    "almacen_no_disponible",
    "No se pudo llegar al lugar donde se guardan las copias. Inténtalo de nuevo.",
)
ERRORES = (SIN_CONFIGURAR, DANADA, EN_CURSO, SIN_ALMACEN)


class ErrorCopia(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        self.status, self.code, self.message = status, code, message
        super().__init__(message)


@dataclass(frozen=True)
class Destino:
    """Dónde quedan las copias; ``aparte`` = fuera del proveedor de la base y las fotos."""

    almacen: Almacen
    aparte: bool


def destino(app: Flask) -> Destino:
    actual = app.extensions.get(EXTENSION_KEY)
    if actual is None:
        raise ErrorCopia(*SIN_CONFIGURAR)
    return actual


@cache
def _revision() -> str:
    return revision_del_repo()


def _dia(momento: datetime) -> date:
    return momento.astimezone(exportar.HORA_COLOMBIA).date()


def configuracion(session: Session) -> tuple[str, int]:
    fila = session.scalars(select(CopiaConfig)).one_or_none()
    return (fila.frecuencia, fila.conservar) if fila else POR_DEFECTO


def guardar_configuracion(
    session: Session, body: object, *, tenant_id: uuid.UUID, usuario_id: uuid.UUID
) -> None:
    datos = body if isinstance(body, dict) else {}
    frecuencia, conservar = datos.get("frecuencia"), datos.get("conservar")
    if (
        set(datos) != {"frecuencia", "conservar"}
        or not isinstance(frecuencia, str)
        or frecuencia not in FRECUENCIAS
        or type(conservar) is not int
        or not CONSERVAR[0] <= conservar <= CONSERVAR[1]
    ):
        raise ErrorCopia(
            400,
            "solicitud_invalida",
            f"Elige una frecuencia y conserva entre {CONSERVAR[0]} y {CONSERVAR[1]} copias.",
        )
    fila = session.scalars(select(CopiaConfig)).one_or_none()
    if fila is None:
        session.add(
            CopiaConfig(
                tenant_id=tenant_id,
                frecuencia=frecuencia,
                conservar=conservar,
                actualizada_por=usuario_id,
            )
        )
    else:
        fila.frecuencia, fila.conservar = frecuencia, conservar
        fila.actualizada_por, fila.actualizada_en = usuario_id, datetime.now(UTC)
    session.flush()


def _vigentes(session: Session) -> list[CopiaSeguridad]:
    consulta = select(CopiaSeguridad).where(CopiaSeguridad.retirada_en.is_(None))
    return list(
        session.scalars(consulta.order_by(CopiaSeguridad.creada_en.desc(), CopiaSeguridad.id))
    )


def vista(session: Session, *, aparte: bool) -> dict[str, object]:
    copias = _vigentes(session)
    autores = {u.id: u.nombre for u in session.scalars(select(Usuario))} if copias else {}
    frecuencia, conservar = configuracion(session)
    dias = FRECUENCIAS[frecuencia]
    return {
        "configuracion": {"frecuencia": frecuencia, "conservar": conservar},
        "guardada_aparte": aparte,
        # Sin ninguna todavía no es atraso: la primera sale a los minutos del primer uso.
        "atrasada": dias is not None
        and bool(copias)
        and datetime.now(UTC) - copias[0].creada_en > timedelta(days=dias) + GRACIA,
        "copias": [
            {
                "id": str(c.id),
                "origen": c.origen,
                "creada_en": c.creada_en.isoformat(),
                "creada_por": autores.get(c.creada_por) if c.creada_por else None,
                "bytes": c.bytes,
                "activos": c.activos,
            }
            for c in copias
        ],
    }


def _toca(session: Session, ahora: datetime) -> bool:
    """¿Corresponde una automática? Se cuenta por días de Colombia, no por horas: así la
    copia sale cada noche aunque la anterior haya sido tarde."""
    dias = FRECUENCIAS[configuracion(session)[0]]
    if dias is None:
        return False
    ultima = session.scalar(
        select(func.max(CopiaSeguridad.creada_en)).where(CopiaSeguridad.origen == "automatica")
    )
    return ultima is None or (_dia(ahora) - _dia(ultima)).days >= dias


def _contenido(session: Session, tenant_id: uuid.UUID, ahora: datetime) -> tuple[bytes, int]:
    datos = empresa.vista(session, tenant_id)
    # Todos, incluidos los dados de baja, y sin el tope de la exportación.
    lista = list(session.scalars(select(Activo).order_by(Activo.nombre, Activo.codigo)))
    membrete = Empresa(
        **{k: datos[k] for k in ("nombre", "direccion", "nit", "telefono", "correo")},
        vigente=True,
        logo=None,
    )
    excel = exportar.a_excel(session, lista, membrete, _dia(ahora))
    contenido = archivo.armar(
        leer_tablas(tenant_id, archivo.TABLAS),
        excel,
        empresa=str(datos["nombre"]),
        revision=_revision(),
        ahora=ahora,
    )
    return contenido, len(lista)


def _retirar_viejas(session: Session, ahora: datetime) -> list[str]:
    topes = {"automatica": configuracion(session)[1], "manual": MANUALES}
    claves = []
    for origen, tope in topes.items():
        for copia in [c for c in _vigentes(session) if c.origen == origen][tope:]:
            copia.retirada_en = ahora
            claves.append(copia.clave)
    return claves


def crear(app: Flask, tenant_id: uuid.UUID, usuario_id: uuid.UUID | None = None) -> bool:
    """Hace una copia en su propia transacción. ``usuario_id`` = a mano; sin él, automática,
    y solo si toca. ``False`` si no tocaba o si otro proceso ya la está haciendo."""
    almacen = destino(app).almacen
    ahora = datetime.now(UTC)
    with tenant_session(tenant_id) as session:
        # Un candado por empresa: los procesos de gunicorn no hacen la misma copia dos veces.
        candado = func.hashtextextended(f"copia:{tenant_id}", 0)
        if not session.scalar(select(func.pg_try_advisory_xact_lock(candado))):
            return False
        if usuario_id is None and not _toca(session, ahora):
            return False
        contenido, cantidad = _contenido(session, tenant_id, ahora)
        id_ = uuid.uuid4()
        clave = f"{tenant_id}/copias/{id_}.zip"
        almacen.guardar(clave, contenido, "application/zip")
        try:
            session.add(
                CopiaSeguridad(
                    id=id_,
                    tenant_id=tenant_id,
                    clave=clave,
                    origen="manual" if usuario_id else "automatica",
                    bytes=len(contenido),
                    sha256=hashlib.sha256(contenido).hexdigest(),
                    activos=cantidad,
                    creada_por=usuario_id,
                )
            )
            session.flush()
            vencidas = _retirar_viejas(session, ahora)
            session.flush()
        except BaseException:
            _borrar(almacen, clave)
            raise
    # Confirmada la nueva se borran las vencidas: nunca se pierde una por un fallo a medias.
    for vencida in vencidas:
        _borrar(almacen, vencida)
    return True


def _borrar(almacen: Almacen, clave: str) -> None:
    try:
        almacen.borrar(clave)
    except Exception as exc:
        logger.warning("Quedó un archivo de copia sin borrar (%s).", type(exc).__name__)


def leer(app: Flask, session: Session, id_: uuid.UUID) -> tuple[CopiaSeguridad, bytes]:
    """El archivo de una copia vigente, comprobado contra su huella."""
    copia = session.get(CopiaSeguridad, id_)
    if copia is None or copia.retirada_en is not None:
        raise ErrorCopia(404, "no_encontrado", "Esa copia no existe o ya venció.")
    try:
        contenido = destino(app).almacen.leer(copia.clave)
    except ObjetoNoEncontrado:
        contenido = b""
    if hashlib.sha256(contenido).hexdigest() != copia.sha256:
        logger.error("Una copia de seguridad falta o está dañada en el almacenamiento.")
        raise ErrorCopia(*DANADA)
    return copia, contenido
