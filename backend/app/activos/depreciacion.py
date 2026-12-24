"""Depreciación de referencia en línea recta (spec 028).

``valor_hoy = precio × (meses de vida − meses cumplidos) / meses de vida``, sin valor de
rescate y nunca menos de cero. Se cuenta por meses completos desde la fecha de compra. La
vida útil es la del activo o, si no tiene, la de su categoría; sin ninguna no hay cálculo.

Es un dato en vivo para la empresa: no es la contabilidad oficial y no toca los informes
congelados al cierre (ADR-003), que siguen siendo a precio de compra. Solo admin (P13: de
este valor se deduce el precio).
"""

from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal

from app.activos.models import Activo
from app.catalogo.models import Categoria
from app.conteo.exportar import HORA_COLOMBIA

CENTAVO = Decimal("0.01")
MIN_ANIOS, MAX_ANIOS = 1, 50


def hoy_colombia() -> date:
    return datetime.now(HORA_COLOMBIA).date()


def anios_validos(valor: object) -> bool:
    """``None`` quita la regla; ``bool`` es ``int`` en Python y no vale."""
    return valor is None or (
        isinstance(valor, int) and not isinstance(valor, bool) and MIN_ANIOS <= valor <= MAX_ANIOS
    )


def meses_cumplidos(desde: date, hasta: date) -> int:
    meses = (hasta.year - desde.year) * 12 + hasta.month - desde.month
    if hasta.day < desde.day:
        meses -= 1
    return max(meses, 0)


def vida_util(activo: Activo, categoria: Categoria | None) -> int | None:
    return activo.vida_util_anios or (categoria.vida_util_anios if categoria else None)


def valor_en(precio: Decimal, compra: date, anios: int, dia: date) -> Decimal:
    vida = anios * 12
    restantes = max(vida - meses_cumplidos(compra, dia), 0)
    return (precio * restantes / vida).quantize(CENTAVO, ROUND_HALF_UP)


def valor_hoy(activo: Activo, categoria: Categoria | None, dia: date) -> Decimal | None:
    """``None`` si falta la vida útil, la fecha de compra o el precio."""
    anios = vida_util(activo, categoria)
    if anios is None or activo.fecha_compra is None or not activo.precio_compra:
        return None
    return valor_en(activo.precio_compra, activo.fecha_compra, anios, dia)


def vista(activo: Activo, categoria: Categoria | None, dia: date) -> dict[str, object] | None:
    """Lo que muestra la ficha; ``None`` si no hay vida útil configurada."""
    anios = vida_util(activo, categoria)
    if anios is None:
        return None
    valor = valor_hoy(activo, categoria, dia)
    falta = "fecha_compra" if activo.fecha_compra is None else "precio_compra"
    return {
        "vida_util_anios": anios,
        "origen": "activo" if activo.vida_util_anios else "categoria",
        "valor_hoy": str(valor) if valor is not None else None,
        "falta": falta if valor is None else None,
    }
