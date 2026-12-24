"""Reportes de daño (spec 032): cualquiera avisa, el admin atiende.

Reportar no cambia el estado del activo ni toca el conteo: enviarlo a reparación sigue siendo
una decisión del admin. ``registrar`` no sabe de HTTP: el bot de WhatsApp usará la misma
función con ``canal="whatsapp"``.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.activos.models import Activo
from app.activos.service import _texto_ruta
from app.auth.models import Usuario
from app.catalogo.models import Ubicacion
from app.fotos import imagen
from app.fotos.almacen import Almacen, ObjetoNoEncontrado
from app.fotos.service import TIPO, _al_terminar
from app.reportes.models import Reporte

ESTADOS_LISTA = {"abiertos": ("abierto",), "cerrados": ("resuelto", "descartado")}
CIERRES = ("resuelto", "descartado")
MIN_TEXTO, MAX_TEXTO = 3, 500
TOPE = 100

INVALIDA = (400, "solicitud_invalida", "La solicitud no es válida.")
PROHIBIDO = (403, "prohibido", "No tienes permiso para esta acción.")
NO_ENCONTRADO = (404, "no_encontrado", "El recurso no existe.")
DE_BAJA = (409, "activo_dado_de_baja", "El activo está dado de baja.")
CERRADO = (409, "reporte_cerrado", "Alguien ya cerró este reporte.")
SIN_ALMACEN = (503, "fotos_no_disponibles", "No se pueden guardar ni leer fotos ahora.")
ERRORES = (INVALIDA, PROHIBIDO, NO_ENCONTRADO, DE_BAJA, CERRADO, SIN_ALMACEN)


class ErrorReporte(Exception):
    def __init__(self, error: tuple[int, str, str], message: str | None = None) -> None:
        self.status, self.code = error[0], error[1]
        self.message = message or error[2]
        super().__init__(self.message)


def _uuid(valor: object) -> uuid.UUID:
    try:
        if isinstance(valor, str):
            return uuid.UUID(valor)
    except ValueError:
        pass
    raise ErrorReporte(INVALIDA)


def _texto(valor: object, minimo: int, mensaje: str) -> str:
    if isinstance(valor, str) and "\x00" not in valor:
        limpio = valor.strip()
        if minimo <= len(limpio) <= MAX_TEXTO:
            return limpio
    raise ErrorReporte(INVALIDA, mensaje)


def registrar(
    session: Session, body: object, usuario_id: uuid.UUID, canal: str = "web"
) -> tuple[Reporte, bool]:
    """El ``id`` es del cliente: reintentar no duplica."""
    if not isinstance(body, dict) or set(body) != {"id", "activo_id", "descripcion"}:
        raise ErrorReporte(INVALIDA)
    id_, activo_id = _uuid(body["id"]), _uuid(body["activo_id"])
    descripcion = _texto(
        body["descripcion"], MIN_TEXTO, f"Cuenta qué le pasa, en {MIN_TEXTO} a {MAX_TEXTO} letras."
    )
    previo = session.get(Reporte, id_)
    if previo is not None:
        return previo, False
    activo = session.get(Activo, activo_id)
    if activo is None:
        raise ErrorReporte(NO_ENCONTRADO)
    if activo.estado == "dado_de_baja":
        raise ErrorReporte(DE_BAJA)
    reporte = Reporte(
        id=id_,
        tenant_id=activo.tenant_id,
        activo_id=activo.id,
        descripcion=descripcion,
        canal=canal,
        creado_por=usuario_id,
    )
    session.add(reporte)
    session.flush()
    return reporte, True


def _abierto(session: Session, id_: uuid.UUID) -> Reporte:
    reporte = session.scalars(
        select(Reporte).where(Reporte.id == id_).with_for_update()
    ).one_or_none()
    if reporte is None:
        raise ErrorReporte(NO_ENCONTRADO)
    if reporte.estado != "abierto":
        raise ErrorReporte(CERRADO)
    return reporte


def cerrar(session: Session, id_: uuid.UUID, body: object, usuario_id: uuid.UUID) -> Reporte:
    if not isinstance(body, dict) or not {"estado"} <= set(body) <= {"estado", "respuesta"}:
        raise ErrorReporte(INVALIDA)
    if body["estado"] not in CIERRES:
        raise ErrorReporte(INVALIDA)
    respuesta = body.get("respuesta")
    if respuesta is not None:
        respuesta = _texto(respuesta, 1, f"La respuesta admite hasta {MAX_TEXTO} letras.")
    reporte = _abierto(session, id_)
    reporte.estado, reporte.respuesta = body["estado"], respuesta
    reporte.atendido_por, reporte.atendido_en = usuario_id, datetime.now(UTC)
    session.flush()
    return reporte


def guardar_foto(
    session: Session,
    almacen: Almacen | None,
    id_: uuid.UUID,
    datos: bytes,
    usuario_id: uuid.UUID,
    *,
    es_admin: bool,
) -> Reporte:
    """Pone o cambia la foto de un reporte abierto: quien lo hizo o un admin."""
    reporte = _abierto(session, id_)
    if reporte.creado_por != usuario_id and not es_admin:
        raise ErrorReporte(PROHIBIDO)
    if almacen is None:
        raise ErrorReporte(SIN_ALMACEN)
    procesada = imagen.procesar(datos)
    anterior = reporte.foto_clave
    clave = f"{reporte.tenant_id}/{uuid.uuid4()}.jpg"
    almacen.guardar(clave, procesada.completa, TIPO)
    _al_terminar(
        session,
        (lambda: _borrar(almacen, anterior)) if anterior else None,
        lambda: _borrar(almacen, clave),
    )
    reporte.foto_clave = clave
    session.flush()
    return reporte


def _borrar(almacen: Almacen, clave: str) -> None:
    try:
        almacen.borrar(clave)
    except Exception:  # noqa: BLE001, S110 - mejor esfuerzo: queda un archivo huérfano
        pass


def leer_foto(session: Session, almacen: Almacen | None, id_: uuid.UUID) -> bytes:
    reporte = session.get(Reporte, id_)
    if reporte is None or reporte.foto_clave is None:
        raise ErrorReporte(NO_ENCONTRADO)
    if almacen is None:
        raise ErrorReporte(SIN_ALMACEN)
    try:
        return almacen.leer(reporte.foto_clave)
    except ObjetoNoEncontrado:
        raise ErrorReporte(SIN_ALMACEN) from None


def abiertos(session: Session) -> int:
    return (
        session.scalar(select(func.count()).select_from(Reporte).where(Reporte.estado == "abierto"))
        or 0
    )


def _consulta(condicion):
    autor, quien, padre = aliased(Usuario), aliased(Usuario), aliased(Ubicacion)
    return (
        select(
            Reporte,
            autor.nombre,
            quien.nombre,
            Activo,
            Ubicacion.nombre,
            Ubicacion.tipo,
            padre.nombre,
        )
        .join(Activo, Activo.id == Reporte.activo_id)
        .join(Ubicacion, Ubicacion.id == Activo.ubicacion_id)
        .outerjoin(padre, padre.id == Ubicacion.padre_id)
        .outerjoin(autor, autor.id == Reporte.creado_por)
        .outerjoin(quien, quien.id == Reporte.atendido_por)
        .where(condicion)
        .order_by(Reporte.creado_en.desc(), Reporte.id)
        .limit(TOPE)
    )


def _vista(fila) -> dict[str, object]:
    reporte, autor, quien, activo, lugar, tipo, padre = fila
    return {
        "id": str(reporte.id),
        "descripcion": reporte.descripcion,
        "canal": reporte.canal,
        "estado": reporte.estado,
        "respuesta": reporte.respuesta,
        "con_foto": reporte.foto_clave is not None,
        "creado_por": autor or "",
        "creado_en": reporte.creado_en.isoformat(),
        "atendido_por": quien,
        "atendido_en": reporte.atendido_en.isoformat() if reporte.atendido_en else None,
        "activo": {
            "id": str(activo.id),
            "codigo": activo.codigo,
            "nombre": activo.nombre,
            "estado": activo.estado,
            "ubicacion": _texto_ruta(tipo, lugar, padre),
        },
    }


def ver(session: Session, reporte: Reporte) -> dict[str, object]:
    return _vista(session.execute(_consulta(Reporte.id == reporte.id)).one())


def listar(session: Session, estado: object) -> dict[str, object]:
    """Los 100 más nuevos de un grupo y cuántos hay abiertos en total."""
    if not isinstance(estado, str) or estado not in ESTADOS_LISTA:
        raise ErrorReporte(INVALIDA)
    filas = session.execute(_consulta(Reporte.estado.in_(ESTADOS_LISTA[estado]))).all()
    return {"abiertos": abiertos(session), "reportes": [_vista(f) for f in filas]}


def de_activo(session: Session, activo_id: uuid.UUID) -> list[dict[str, object]]:
    if session.get(Activo, activo_id) is None:
        raise ErrorReporte(NO_ENCONTRADO)
    return [_vista(f) for f in session.execute(_consulta(Reporte.activo_id == activo_id))]
