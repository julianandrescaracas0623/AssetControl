"""Contar por lugar (spec 027): la lista de un lugar y guardar varios vistos a la vez.

- ``lugar``: los activos que cuentan (``activo`` y ``en_reparacion``) cuya ubicación
  vigente es esa, con su última verificación en la sesión (R3). Un número fijo de
  consultas, sin importar cuántos activos haya. El precio solo sale para el admin (P13).
- ``verificar_lote``: las mismas reglas de ``verificaciones.verificar`` (R2, R4–R8), con
  todas las filas leídas de una vez. Un activo dado de baja o inexistente no tumba el
  lote: sale en su resultado y los demás se guardan. El evento dice cómo se contó
  (``metodo``: ``lista`` o ``escaneo``).
"""

import uuid
from datetime import UTC

from sqlalchemy import and_, insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.activos.models import Activo, ActivoEvento
from app.catalogo.models import Categoria, Ubicacion
from app.conteo.models import SesionConteo, Verificacion
from app.conteo.service import ESTADOS_QUE_CUENTAN, ErrorConteo, NoEncontrado
from app.conteo.verificaciones import (
    UNIQUE_VIOLATION,
    SesionCerrada,
    UbicacionInvalida,
    _uuid,
    bloquear_sesion,
    datos_de_verificacion,
)
from app.fotos.models import Foto

METODOS = ("lista", "escaneo")
MAX_LOTE = 25
CAMPOS_LOTE = {"metodo", "ubicacion_encontrada_id", "ocurrido_en", "verificaciones"}
CAMPOS_ITEM = {"id", "activo_id", "ubicacion_encontrada_id", "estado_fisico", "nota"}
ID_REPETIDO = "Ese identificador ya se usó para otra verificación."


def _rutas(session: Session) -> dict[uuid.UUID, str]:
    """``id → ruta`` de las ubicaciones del tenant, con una sola consulta."""
    filas = session.execute(
        select(Ubicacion.id, Ubicacion.nombre, Ubicacion.tipo, Ubicacion.padre_id)
    ).all()
    nombres = {f.id: f.nombre for f in filas}
    return {
        f.id: f"{nombres[f.padre_id]} › {f.nombre}"
        if f.tipo == "box" and f.padre_id in nombres
        else f.nombre
        for f in filas
    }


# --- La lista del lugar --------------------------------------------------------------------


def lugar(
    session: Session, sesion_id: uuid.UUID, ubicacion_id: uuid.UUID, *, con_precio: bool
) -> dict[str, object]:
    rutas = _rutas(session)
    if session.get(SesionConteo, sesion_id) is None or ubicacion_id not in rutas:
        raise NoEncontrado()
    filas = session.execute(
        select(Activo, Categoria.nombre, Foto.id)
        .join(Categoria, Categoria.id == Activo.categoria_id)
        .outerjoin(
            Foto,
            and_(
                Foto.activo_id == Activo.id,
                Foto.verificacion_id.is_(None),
                Foto.retirada_en.is_(None),
            ),
        )
        .where(Activo.ubicacion_id == ubicacion_id, Activo.estado.in_(ESTADOS_QUE_CUENTAN))
        .order_by(Activo.codigo)
    ).all()
    # La vigente es la de mayor seq (R3): al recorrer en orden, la última pisa a las demás.
    vigentes = {
        v.activo_id: v
        for v in session.scalars(
            select(Verificacion)
            .where(
                Verificacion.sesion_id == sesion_id,
                Verificacion.activo_id.in_([a.id for a, _, _ in filas]),
            )
            .order_by(Verificacion.seq)
        )
    }

    def vista(a: Activo, categoria: str, foto_id: uuid.UUID | None) -> dict[str, object]:
        v = vigentes.get(a.id)
        datos: dict[str, object] = {
            "id": str(a.id),
            "codigo": a.codigo,
            "nombre": a.nombre,
            "subtipo": a.subtipo,
            "marca": a.marca,
            "modelo": a.modelo,
            "serial": a.serial,
            "categoria": {"id": str(a.categoria_id), "nombre": categoria},
            "estado": a.estado,
            "foto_id": str(foto_id) if foto_id else None,
            "verificacion": {
                "id": str(v.id),
                "estado_fisico": v.estado_fisico,
                "nota": v.nota,
                "ubicacion_encontrada": {
                    "id": str(v.ubicacion_encontrada_id),
                    "ruta": rutas.get(v.ubicacion_encontrada_id, ""),
                },
                "recibido_en": v.recibido_en.astimezone(UTC).isoformat(),
            }
            if v
            else None,
        }
        if con_precio:
            datos["precio_compra"] = str(a.precio_compra)
        return datos

    return {
        "ubicacion": {"id": str(ubicacion_id), "ruta": rutas[ubicacion_id]},
        "activos": [vista(a, categoria, foto_id) for a, categoria, foto_id in filas],
    }


# --- Guardar varios vistos -----------------------------------------------------------------


def datos_de_lote(body: dict[str, object]) -> tuple[str, list[dict[str, object]]]:
    if not set(body) <= CAMPOS_LOTE:
        raise ErrorConteo()
    metodo = body.get("metodo")
    items = body.get("verificaciones")
    if metodo not in METODOS or not isinstance(items, list) or not 1 <= len(items) <= MAX_LOTE:
        raise ErrorConteo()
    datos = []
    for item in items:
        if not isinstance(item, dict) or not set(item) <= CAMPOS_ITEM:
            raise ErrorConteo()
        # La ubicación y la hora del lote valen para todos, salvo la ubicación propia.
        datos.append(
            datos_de_verificacion(
                {
                    "ubicacion_encontrada_id": body.get("ubicacion_encontrada_id"),
                    **item,
                    "ocurrido_en": body.get("ocurrido_en"),
                }
            )
        )
    for campo in ("id", "activo_id"):
        if len({d[campo] for d in datos}) != len(datos):
            raise ErrorConteo("El lote trae un activo o un identificador repetido.")
    return str(metodo), datos


def _previas(
    session: Session, sesion_id: uuid.UUID, datos: list[dict[str, object]]
) -> set[uuid.UUID]:
    activos = {d["id"]: d["activo_id"] for d in datos}
    previas = session.execute(
        select(Verificacion.id, Verificacion.sesion_id, Verificacion.activo_id).where(
            Verificacion.id.in_(list(activos))
        )
    ).all()
    if any(p.sesion_id != sesion_id or p.activo_id != activos[p.id] for p in previas):
        raise ErrorConteo(ID_REPETIDO)
    return {p.id for p in previas}


def verificar_lote(
    session: Session,
    sesion_id: uuid.UUID,
    metodo: str,
    datos: list[dict[str, object]],
    usuario_id: uuid.UUID,
) -> list[dict[str, str]]:
    """Un resultado por ítem, en su orden: ``guardada``, ``ya_guardada``,
    ``dado_de_baja`` o ``no_encontrado``."""
    previas = _previas(session, sesion_id, datos)
    nuevos = [d for d in datos if d["id"] not in previas]
    activos: dict[object, Activo] = {}
    if nuevos:
        bloquear_sesion(session, sesion_id)
        sesion = session.scalars(
            select(SesionConteo)
            .where(SesionConteo.id == sesion_id)
            .execution_options(populate_existing=True)
        ).one_or_none()
        if sesion is None:
            raise NoEncontrado()
        if sesion.estado != "abierta":
            raise SesionCerrada()
        # En orden de id: dos lotes a la vez toman los candados en el mismo orden.
        activos = {
            a.id: a
            for a in session.scalars(
                select(Activo)
                .where(Activo.id.in_([_uuid(str(d["activo_id"])) for d in nuevos]))
                .order_by(Activo.id)
                .with_for_update(read=True)
                .execution_options(populate_existing=True)
            )
        }
        pedidas = {_uuid(str(d["ubicacion_encontrada_id"])) for d in nuevos}
        encontradas = list(
            session.scalars(
                select(Ubicacion)
                .where(Ubicacion.id.in_(pedidas))
                .order_by(Ubicacion.id)
                .with_for_update(read=True)
                .execution_options(populate_existing=True)
            )
        )
        if len(encontradas) != len(pedidas):
            raise NoEncontrado()
        if any(u.tipo == "sede" or not u.activa for u in encontradas):
            raise UbicacionInvalida()
        _guardar(session, sesion, metodo, nuevos, activos, usuario_id)

    def resultado(d: dict[str, object]) -> str:
        if d["id"] in previas:
            return "ya_guardada"
        activo = activos.get(d["activo_id"])
        if activo is None:
            return "no_encontrado"
        return "dado_de_baja" if activo.estado == "dado_de_baja" else "guardada"

    return [
        {"id": str(d["id"]), "activo_id": str(d["activo_id"]), "resultado": resultado(d)}
        for d in datos
    ]


def _guardar(
    session: Session,
    sesion: SesionConteo,
    metodo: str,
    nuevos: list[dict[str, object]],
    activos: dict[object, Activo],
    usuario_id: uuid.UUID,
) -> None:
    rutas = _rutas(session)

    def ubicacion(ubicacion_id: uuid.UUID) -> dict[str, str]:
        return {"id": str(ubicacion_id), "ruta": rutas.get(ubicacion_id, "")}

    verificaciones, eventos = [], []
    for d in nuevos:
        activo = activos.get(d["activo_id"])
        if activo is None or activo.estado == "dado_de_baja":
            continue
        encontrada_id = _uuid(str(d["ubicacion_encontrada_id"]))
        verificaciones.append(
            Verificacion(
                id=d["id"],
                sesion_id=sesion.id,
                activo_id=activo.id,
                ubicacion_esperada_id=activo.ubicacion_id,
                ubicacion_encontrada_id=encontrada_id,
                estado_fisico=d["estado_fisico"],
                precio_al_contar=activo.precio_compra,
                categoria_al_contar=activo.categoria_id,
                nota=d["nota"],
                verificado_por=usuario_id,
                ocurrido_en=d["ocurrido_en"],
            )
        )
        eventos.append(
            {
                "tenant_id": sesion.tenant_id,
                "activo_id": activo.id,
                "tipo": "verificado",
                "usuario_id": usuario_id,
                "sesion_id": sesion.id,
                "verificacion_id": d["id"],
                "datos": {
                    "estado_fisico": d["estado_fisico"],
                    **({"nota": d["nota"]} if d["nota"] else {}),
                    "ubicacion_esperada": ubicacion(activo.ubicacion_id),
                    "ubicacion_encontrada": ubicacion(encontrada_id),
                    "sesion": sesion.nombre,
                    "metodo": metodo,
                },
            }
        )
    if not verificaciones:
        return
    try:
        with session.begin_nested():
            session.add_all(verificaciones)
            session.flush()
            # En un solo envío: con ``add_all`` cada evento es una ida y vuelta a la base,
            # porque su id lo pone ella. La sesión (y RLS) ya fijó el tenant.
            session.execute(insert(ActivoEvento), eventos)
    except IntegrityError as exc:
        if getattr(exc.orig, "sqlstate", None) != UNIQUE_VIOLATION:
            raise
        # El mismo lote llegó dos veces a la vez o un id choca con una fila invisible (otro
        # tenant): no se guarda nada y no se revela nada. Reintentar da ``ya_guardada``.
        raise ErrorConteo(ID_REPETIDO) from None
