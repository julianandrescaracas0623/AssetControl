"""Planes y visitas de mantenimiento (spec 031).

- Un **plan** dice cada cuántos meses y cuál es la próxima fecha. Uno por activo y tipo.
- Una **visita** es lo que se hizo: fecha, quién, nota y soporte. Cubre uno o varios activos
  (el técnico que revisa veinte sillas trae un solo informe).

Al registrar una visita, la próxima fecha de cada plan de ese tipo pasa a ser la de la visita
más su frecuencia, y **solo avanza**: cargar una visita vieja no vence un plan al día.
"""

import re
import uuid
from calendar import monthrange
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, aliased

from app.activos.exportar import HORA_COLOMBIA
from app.activos.models import Activo
from app.activos.service import _fila_lista
from app.auth.models import Usuario
from app.catalogo.models import Categoria, Ubicacion
from app.conteo.service import ESTADOS_QUE_CUENTAN
from app.fotos.almacen import Almacen, ObjetoNoEncontrado
from app.fotos.models import Foto
from app.fotos.service import _al_terminar
from app.fotos.service import vista as vista_foto
from app.mantenimientos.models import Mantenimiento, MantenimientoActivo, MantenimientoPlan
from app.nombres import normalize_display_name

TIPOS = ("mantenimiento", "calibracion")
MAX_ACTIVOS = 100
MAX_MESES = 60
MAX_NOTA = 500
MAX_ANIOS = 10
PRIMERA_FECHA = date(1950, 1, 1)
# Con cuánta anticipación avisa el Inicio.
AVISO_DIAS = 30
SOPORTE_MAX_BYTES = 10 * 1024 * 1024
# El tipo sale del contenido, no del nombre ni de lo que diga el navegador.
FIRMAS = (
    (b"%PDF-", "application/pdf", "pdf"),
    (b"\xff\xd8\xff", "image/jpeg", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
)

INVALIDA = (400, "solicitud_invalida", "La solicitud no es válida.")
NO_ENCONTRADO = (404, "no_encontrado", "El recurso no existe.")
DE_BAJA = (409, "activo_dado_de_baja", "Uno de los activos está dado de baja.")
SOPORTE_GRANDE = (413, "soporte_demasiado_grande", "El soporte pesa más de 10 MB.")
SOPORTE_INVALIDO = (415, "soporte_invalido", "El soporte debe ser un PDF o una foto JPG o PNG.")
SIN_ALMACEN = (503, "soportes_no_disponibles", "No se pueden guardar ni leer soportes ahora.")
ERRORES = (INVALIDA, NO_ENCONTRADO, DE_BAJA, SOPORTE_GRANDE, SOPORTE_INVALIDO, SIN_ALMACEN)


class ErrorMantenimiento(Exception):
    def __init__(self, error: tuple[int, str, str], message: str | None = None) -> None:
        self.status, self.code = error[0], error[1]
        self.message = message or error[2]
        super().__init__(self.message)


def hoy() -> date:
    return datetime.now(HORA_COLOMBIA).date()


def sumar_meses(dia: date, meses: int) -> date:
    """31 de enero + 1 mes = 28 (o 29) de febrero."""
    total = dia.year * 12 + dia.month - 1 + meses
    anio, mes = total // 12, total % 12 + 1
    return date(anio, mes, min(dia.day, monthrange(anio, mes)[1]))


# --- Lectura del cuerpo ----------------------------------------------------------------


def _uuid(valor: object) -> uuid.UUID:
    try:
        if isinstance(valor, str):
            return uuid.UUID(valor)
    except ValueError:
        pass
    raise ErrorMantenimiento(INVALIDA)


def _fecha(valor: object, desde: date, hasta: date, mensaje: str) -> date:
    try:
        if isinstance(valor, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", valor):
            dia = date.fromisoformat(valor)
            if desde <= dia <= hasta:
                return dia
    except ValueError:
        pass
    raise ErrorMantenimiento(INVALIDA, mensaje)


def _campos(body: object, obligatorios: set[str], opcionales: frozenset[str] = frozenset()) -> dict:
    if not isinstance(body, dict) or not obligatorios <= set(body) <= obligatorios | opcionales:
        raise ErrorMantenimiento(INVALIDA)
    if body["tipo"] not in TIPOS:
        raise ErrorMantenimiento(INVALIDA)
    return body


def _activos(session: Session, valor: object) -> list[Activo]:
    """Los activos pedidos, bloqueados y vigentes. Todos o ninguno."""
    if not isinstance(valor, list) or not 1 <= len(valor) <= MAX_ACTIVOS:
        raise ErrorMantenimiento(INVALIDA, f"Elige entre 1 y {MAX_ACTIVOS} activos.")
    ids = {_uuid(v) for v in valor}
    if len(ids) != len(valor):
        raise ErrorMantenimiento(INVALIDA)
    # En orden de id: dos solicitudes con los mismos activos no se bloquean entre sí.
    activos = list(
        session.scalars(
            select(Activo).where(Activo.id.in_(ids)).order_by(Activo.id).with_for_update()
        )
    )
    if len(activos) != len(ids):
        raise ErrorMantenimiento(NO_ENCONTRADO)
    if any(a.estado not in ESTADOS_QUE_CUENTAN for a in activos):
        raise ErrorMantenimiento(DE_BAJA)
    return activos


def _planes(session: Session, activos: list[Activo], tipo: str) -> dict[uuid.UUID, object]:
    filas = session.scalars(
        select(MantenimientoPlan).where(
            MantenimientoPlan.activo_id.in_([a.id for a in activos]),
            MantenimientoPlan.tipo == tipo,
            MantenimientoPlan.retirado_en.is_(None),
        )
    )
    return {p.activo_id: p for p in filas}


# --- Planes ----------------------------------------------------------------------------


def programar(session: Session, body: object, usuario_id: uuid.UUID) -> int:
    """Pone el mismo plan a varios activos; si ya tenían uno de ese tipo, lo cambia."""
    datos = _campos(body, {"activo_ids", "tipo", "cada_meses", "proxima_fecha"})
    meses = datos["cada_meses"]
    if type(meses) is not int or not 1 <= meses <= MAX_MESES:
        raise ErrorMantenimiento(INVALIDA, f"La frecuencia va de 1 a {MAX_MESES} meses.")
    dia = hoy()
    proxima = _fecha(
        datos["proxima_fecha"],
        PRIMERA_FECHA,
        sumar_meses(dia, MAX_ANIOS * 12),
        f"La próxima fecha no es válida o pasa de {MAX_ANIOS} años.",
    )
    activos = _activos(session, datos["activo_ids"])
    previos = _planes(session, activos, datos["tipo"])
    for activo in activos:
        plan = previos.get(activo.id)
        if plan is None:
            session.add(
                MantenimientoPlan(
                    id=uuid.uuid4(),
                    tenant_id=activo.tenant_id,
                    activo_id=activo.id,
                    tipo=datos["tipo"],
                    cada_meses=meses,
                    proxima_fecha=proxima,
                    actualizado_por=usuario_id,
                )
            )
        else:
            plan.cada_meses, plan.proxima_fecha = meses, proxima
            plan.actualizado_por, plan.actualizado_en = usuario_id, datetime.now(UTC)
    session.flush()
    return len(activos)


def quitar_plan(session: Session, plan_id: uuid.UUID, usuario_id: uuid.UUID) -> None:
    plan = session.get(MantenimientoPlan, plan_id)
    if plan is None or plan.retirado_en is not None:
        raise ErrorMantenimiento(NO_ENCONTRADO)
    plan.retirado_en = plan.actualizado_en = datetime.now(UTC)
    plan.actualizado_por = usuario_id
    session.flush()


# --- Visitas ---------------------------------------------------------------------------


def _nota(valor: object) -> str | None:
    if valor is None or (isinstance(valor, str) and not valor.strip()):
        return None
    if not isinstance(valor, str) or len(valor.strip()) > MAX_NOTA or "\x00" in valor:
        raise ErrorMantenimiento(INVALIDA, f"La nota admite hasta {MAX_NOTA} caracteres.")
    return valor.strip()


def registrar(session: Session, body: object, usuario_id: uuid.UUID) -> tuple[Mantenimiento, bool]:
    """Guarda una visita y adelanta los planes de ese tipo. El ``id`` es del cliente:
    reintentar no la duplica."""
    datos = _campos(
        body, {"id", "activo_ids", "tipo", "fecha", "realizado_por"}, frozenset({"nota"})
    )
    id_ = _uuid(datos["id"])
    fecha = _fecha(datos["fecha"], PRIMERA_FECHA, hoy(), "La fecha no puede ser futura.")
    quien = normalize_display_name(datos["realizado_por"])
    if quien is None:
        raise ErrorMantenimiento(INVALIDA, "Escribe quién lo hizo, hasta 120 caracteres.")
    nota = _nota(datos.get("nota"))
    previa = session.get(Mantenimiento, id_)
    if previa is not None:
        return previa, False
    activos = _activos(session, datos["activo_ids"])
    visita = Mantenimiento(
        id=id_,
        tenant_id=activos[0].tenant_id,
        tipo=datos["tipo"],
        fecha=fecha,
        realizado_por=quien,
        nota=nota,
        creado_por=usuario_id,
    )
    session.add(visita)
    session.flush()
    session.add_all(
        MantenimientoActivo(tenant_id=a.tenant_id, mantenimiento_id=id_, activo_id=a.id)
        for a in activos
    )
    for plan in _planes(session, activos, datos["tipo"]).values():
        proxima = sumar_meses(fecha, plan.cada_meses)
        if proxima > plan.proxima_fecha:
            plan.proxima_fecha = proxima
            plan.actualizado_por, plan.actualizado_en = usuario_id, datetime.now(UTC)
    session.flush()
    return visita, True


def _visita(session: Session, id_: uuid.UUID, *, bloquear: bool = False) -> Mantenimiento:
    consulta = select(Mantenimiento).where(Mantenimiento.id == id_)
    visita = session.scalars(consulta.with_for_update() if bloquear else consulta).one_or_none()
    if visita is None or visita.anulado_en is not None:
        raise ErrorMantenimiento(NO_ENCONTRADO)
    return visita


def anular(session: Session, id_: uuid.UUID, usuario_id: uuid.UUID) -> None:
    """Saca una visita registrada por error. No mueve la próxima fecha: se corrige a mano."""
    visita = _visita(session, id_, bloquear=True)
    visita.anulado_en, visita.anulado_por = datetime.now(UTC), usuario_id
    session.flush()


# --- Soporte ---------------------------------------------------------------------------


def _nombre_archivo(nombre: str, extension: str) -> str:
    """El nombre que trae el archivo, sin ruta ni caracteres raros y con su extensión real."""
    base = re.split(r"[\\/]", nombre)[-1].rsplit(".", 1)[0]
    limpio = " ".join(re.sub(r"[^\w .()-]", " ", base).split()).strip(". ")[:100]
    return f"{limpio or 'soporte'}.{extension}"


def guardar_soporte(
    session: Session, almacen: Almacen | None, id_: uuid.UUID, datos: bytes, nombre: str
) -> Mantenimiento:
    """Adjunta el soporte o cambia el que había. El anterior se borra al confirmar."""
    visita = _visita(session, id_, bloquear=True)
    if almacen is None:
        raise ErrorMantenimiento(SIN_ALMACEN)
    if len(datos) > SOPORTE_MAX_BYTES:
        raise ErrorMantenimiento(SOPORTE_GRANDE)
    tipo = next((f for f in FIRMAS if datos.startswith(f[0])), None)
    if tipo is None:
        raise ErrorMantenimiento(SOPORTE_INVALIDO)
    _, mime, extension = tipo
    anterior = visita.soporte_clave
    clave = f"{visita.tenant_id}/soportes/{uuid.uuid4()}.{extension}"
    almacen.guardar(clave, datos, mime)
    _al_terminar(
        session,
        (lambda: _borrar(almacen, anterior)) if anterior else None,
        lambda: _borrar(almacen, clave),
    )
    visita.soporte_clave, visita.soporte_tipo = clave, mime
    visita.soporte_nombre = _nombre_archivo(nombre, extension)
    visita.soporte_bytes = len(datos)
    session.flush()
    return visita


def _borrar(almacen: Almacen, clave: str) -> None:
    try:
        almacen.borrar(clave)
    except Exception:  # noqa: BLE001, S110 - mejor esfuerzo: queda un archivo huérfano
        pass


def leer_soporte(
    session: Session, almacen: Almacen | None, id_: uuid.UUID
) -> tuple[Mantenimiento, bytes]:
    visita = _visita(session, id_)
    if visita.soporte_clave is None:
        raise ErrorMantenimiento(NO_ENCONTRADO)
    if almacen is None:
        raise ErrorMantenimiento(SIN_ALMACEN)
    try:
        return visita, almacen.leer(visita.soporte_clave)
    except ObjetoNoEncontrado:
        raise ErrorMantenimiento(SIN_ALMACEN) from None


# --- Vistas ----------------------------------------------------------------------------


def vista(visita: Mantenimiento, autor: str | None, cuantos: int) -> dict[str, object]:
    return {
        "id": str(visita.id),
        "tipo": visita.tipo,
        "fecha": visita.fecha.isoformat(),
        "realizado_por": visita.realizado_por,
        "nota": visita.nota,
        "activos": cuantos,
        "soporte": {"nombre": visita.soporte_nombre, "bytes": visita.soporte_bytes}
        if visita.soporte_clave
        else None,
        "registrado_por": autor or "",
    }


def ver_visita(session: Session, visita: Mantenimiento) -> dict[str, object]:
    cuantos = session.scalar(
        select(func.count())
        .select_from(MantenimientoActivo)
        .where(MantenimientoActivo.mantenimiento_id == visita.id)
    )
    autor = session.get(Usuario, visita.creado_por)
    return vista(visita, autor.nombre if autor else None, cuantos or 0)


def _vista_plan(plan: MantenimientoPlan, ultima: date | None) -> dict[str, object]:
    return {
        "id": str(plan.id),
        "tipo": plan.tipo,
        "cada_meses": plan.cada_meses,
        "proxima_fecha": plan.proxima_fecha.isoformat(),
        "dias": (plan.proxima_fecha - hoy()).days,
        "ultima_fecha": ultima.isoformat() if ultima else None,
    }


def _ultimas(
    session: Session, activo_id: uuid.UUID | None = None
) -> dict[tuple[uuid.UUID, str], date]:
    """La última visita no anulada de cada activo y tipo."""
    consulta = (
        select(MantenimientoActivo.activo_id, Mantenimiento.tipo, func.max(Mantenimiento.fecha))
        .join(Mantenimiento, Mantenimiento.id == MantenimientoActivo.mantenimiento_id)
        .where(Mantenimiento.anulado_en.is_(None))
        .group_by(MantenimientoActivo.activo_id, Mantenimiento.tipo)
    )
    if activo_id is not None:
        consulta = consulta.where(MantenimientoActivo.activo_id == activo_id)
    return {(a, t): f for a, t, f in session.execute(consulta)}


def listar(session: Session) -> dict[str, object]:
    """Todos los planes vigentes, del más urgente al más lejano, y los activos sin plan."""
    padre = aliased(Ubicacion)
    filas = session.execute(
        select(Activo, Categoria.nombre, Ubicacion.nombre, Ubicacion.tipo, padre.nombre, Foto)
        .join(Categoria, Categoria.id == Activo.categoria_id)
        .join(Ubicacion, Ubicacion.id == Activo.ubicacion_id)
        .outerjoin(padre, padre.id == Ubicacion.padre_id)
        .outerjoin(
            Foto,
            (Foto.activo_id == Activo.id)
            & Foto.verificacion_id.is_(None)
            & Foto.retirada_en.is_(None),
        )
        .where(Activo.estado.in_(ESTADOS_QUE_CUENTAN))
        .order_by(func.lower(Activo.nombre), Activo.codigo)
    ).all()
    activos = {
        fila[0].id: {
            **_fila_lista(*fila[:5], con_precio=False),
            "foto": vista_foto(fila[5]) if fila[5] else None,
        }
        for fila in filas
    }
    planes = list(
        session.scalars(
            select(MantenimientoPlan)
            .where(MantenimientoPlan.retirado_en.is_(None))
            .order_by(MantenimientoPlan.proxima_fecha, MantenimientoPlan.id)
        )
    )
    ultimas = _ultimas(session) if planes else {}
    con_plan = {p.activo_id for p in planes}
    return {
        "planes": [
            {**_vista_plan(p, ultimas.get((p.activo_id, p.tipo))), "activo": activos[p.activo_id]}
            for p in planes
            if p.activo_id in activos
        ],
        "sin_programar": [a for id_, a in activos.items() if id_ not in con_plan],
    }


def de_activo(session: Session, activo_id: uuid.UUID) -> dict[str, object]:
    """Los planes y las visitas de un activo, para su ficha."""
    if session.get(Activo, activo_id) is None:
        raise ErrorMantenimiento(NO_ENCONTRADO)
    ultimas = _ultimas(session, activo_id)
    planes = session.scalars(
        select(MantenimientoPlan)
        .where(MantenimientoPlan.activo_id == activo_id, MantenimientoPlan.retirado_en.is_(None))
        .order_by(MantenimientoPlan.proxima_fecha, MantenimientoPlan.tipo)
    )
    otro = aliased(MantenimientoActivo)
    cuantos = (
        select(func.count())
        .select_from(otro)
        .where(otro.mantenimiento_id == Mantenimiento.id)
        .correlate(Mantenimiento)
        .scalar_subquery()
    )
    visitas = session.execute(
        select(Mantenimiento, Usuario.nombre, cuantos)
        .join(MantenimientoActivo, MantenimientoActivo.mantenimiento_id == Mantenimiento.id)
        .outerjoin(Usuario, Usuario.id == Mantenimiento.creado_por)
        .where(MantenimientoActivo.activo_id == activo_id, Mantenimiento.anulado_en.is_(None))
        .order_by(Mantenimiento.fecha.desc(), Mantenimiento.creado_en.desc())
        .limit(100)
    )
    return {
        "planes": [_vista_plan(p, ultimas.get((activo_id, p.tipo))) for p in planes],
        "visitas": [vista(*fila) for fila in visitas],
    }


def resumen(session: Session) -> dict[str, int] | None:
    """Para el Inicio: vencidos y próximos. ``None`` si no hay ninguno programado."""
    dia = hoy()
    total, vencidos, proximos = session.execute(
        select(
            func.count(),
            func.count().filter(MantenimientoPlan.proxima_fecha < dia),
            func.count().filter(
                MantenimientoPlan.proxima_fecha.between(dia, dia + timedelta(days=AVISO_DIAS))
            ),
        )
        .join(Activo, Activo.id == MantenimientoPlan.activo_id)
        .where(MantenimientoPlan.retirado_en.is_(None), Activo.estado.in_(ESTADOS_QUE_CUENTAN))
    ).one()
    return {"vencidos": vencidos, "proximos": proximos} if total else None
