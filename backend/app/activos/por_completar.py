"""Bandeja «Por completar» (spec 029): activos vigentes a los que les falta un dato.

- ``precio``: precio de compra en 0. - ``fecha``: sin fecha de compra o con la del día en
que se registró (en Colombia): suele ser la que quedó por defecto, no la de la compra.
- ``serial`` y ``marca``: vacíos. «No aplica» escrito cuenta como respondido, para que la
bandeja se pueda terminar. - ``foto``: sin foto principal vigente.

Solo lectura y solo admin (lleva precios): cada dato se guarda con el ``PATCH`` de siempre.
"""

from sqlalchemy import ColumnElement, and_, exists, func, or_, select
from sqlalchemy.orm import Session, aliased

from app.activos.models import Activo
from app.activos.service import ErrorActivo, _fila_lista
from app.activos.valor import ESTADOS_QUE_CUENTAN
from app.catalogo.models import Categoria, Ubicacion
from app.fotos.models import Foto
from app.fotos.service import vista as vista_foto

TOPE = 100
FALTAS = ("precio", "fecha", "serial", "marca", "foto")


def _principal() -> ColumnElement[bool]:
    return and_(
        Foto.activo_id == Activo.id, Foto.verificacion_id.is_(None), Foto.retirada_en.is_(None)
    )


def _condiciones() -> dict[str, ColumnElement[bool]]:
    registrado = func.date(func.timezone("America/Bogota", Activo.creado_en))
    return {
        "precio": Activo.precio_compra == 0,
        "fecha": or_(Activo.fecha_compra.is_(None), Activo.fecha_compra == registrado),
        "serial": func.coalesce(func.btrim(Activo.serial), "") == "",
        "marca": func.coalesce(func.btrim(Activo.marca), "") == "",
        "foto": ~exists().where(_principal()).correlate(Activo),
    }


def listar(session: Session, falta: object) -> dict[str, object]:
    """Los primeros 100 por nombre (lo parecido queda junto) y cuántos faltan de cada dato."""
    if falta not in FALTAS:
        raise ErrorActivo()
    condiciones = _condiciones()
    vigente = Activo.estado.in_(ESTADOS_QUE_CUENTAN)
    conteos = session.execute(
        select(*(func.count().filter(condiciones[f]).label(f) for f in FALTAS)).where(vigente)
    ).one()
    padre = aliased(Ubicacion)
    filas = session.execute(
        select(Activo, Categoria.nombre, Ubicacion.nombre, Ubicacion.tipo, padre.nombre, Foto)
        .join(Categoria, Categoria.id == Activo.categoria_id)
        .join(Ubicacion, Ubicacion.id == Activo.ubicacion_id)
        .outerjoin(padre, padre.id == Ubicacion.padre_id)
        .outerjoin(Foto, _principal())
        .where(vigente, condiciones[str(falta)])
        .order_by(func.lower(Activo.nombre), Activo.codigo)
        .limit(TOPE)
    ).all()
    return {
        "conteos": dict(conteos._mapping),
        "activos": [
            {**_fila_lista(*fila, con_precio=True), "foto": vista_foto(foto) if foto else None}
            for *fila, foto in filas
        ],
    }
