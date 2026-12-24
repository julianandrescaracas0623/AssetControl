"""Exportar la lista de activos a Excel (spec 015, T4; R1, R1a; Q2 = A, Q3 = A).

Una hoja «Activos» con las columnas de Q3, encabezado fijo y filtro, y al final la fila
«Valor total» (decisión del humano 2026-12-22, cambia Q3). Suma en ``Decimal`` los precios
de las filas exportadas con la misma regla que «Valor actual» (``ESTADOS_QUE_CUENTAN``: los
dados de baja salen en la lista, pero no suman) y va fuera del filtro. Es un valor en vivo,
no el informe congelado del cierre. Sin activos no hay fila de total. Recibe los ``Activo`` ya
filtrados por ``service.buscar_todos`` (la misma consulta que la lista) y no lee nada
más que su categoría y su ubicación.

Diseño (spec 019, T3): replica la plantilla A (``Activos_20261122_diseno.xlsx``) con el
estilo común de ``app.conteo.exportar_estilo``: banda y bloque de la empresa VIGENTE del
tenant en las filas 1–5 (logo, nombre, «Exportado dd/mm/aaaa», NIT, teléfono, correo y
dirección; los campos ausentes se omiten, Q9; logo ajustado a la caja con su proporción,
Q10), cabecera en la fila 7, datos desde la 8, congelado bajo la cabecera, filtro, impresión
horizontal de 1 página de ancho, anchos, alturas y formatos medidos. Datos, orden de filas y
columnas, sin cambios.

Celda vacía (decisión de T3): lleva el estilo de su columna en la fila de datos de la
plantilla (req. 5); la plantilla A no tiene un estilo «vacía» propio (F8 e I8, vacías,
tienen el estilo de las celdas de texto). Así cada celda conserva su borde.

Reglas (R1a): todo texto va con ``write_string`` y el libro se abre con
``strings_to_formulas=False`` (un nombre como ``=1+1`` queda como texto); el precio va
con ``write_number`` desde el ``Decimal`` exacto (un ``float`` se rechaza), con formato
COP; las fechas son fechas de Excel. Nada se registra en los logs.

«No aplica» (spec 022, T7, req. 16): Serial, Marca y Modelo nulos o solo de espacios se
escriben como el texto literal ``NO_APLICA`` (con ``write_string``, empieza por letra: no
abre una fórmula). Es solo presentación: en la base siguen ``NULL``. Subtipo y Fecha de
compra vacías siguen como celda vacía. El informe congelado de la sesión
(``app.conteo.exportar``) no usa esto (req. 17).
"""

import io
from collections.abc import Sequence
from dataclasses import replace
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.activos import depreciacion
from app.activos.models import Activo
from app.activos.service import _ruta as _ruta_de_ubicacion
from app.activos.valor import CERO, ESTADOS_QUE_CUENTAN
from app.catalogo.models import Categoria, Ubicacion
from app.conteo import exportar_estilo as est
from app.conteo.exportar import HORA_COLOMBIA, XLSX

__all__ = ["HORA_COLOMBIA", "XLSX", "a_excel", "nombre_archivo"]

HOJA = "Activos"
NO_APLICA = "No aplica"
VALOR_TOTAL = "Valor total"
# La plantilla A no tiene fila de total: usa el estilo y el alto del Total de «Por
# ubicación» y «Por categoría» del informe.
ALTO_TOTAL = est.PLANTILLAS["por_categoria"].alto_total
ESTILOS_TOTAL = ("total_fondo",) * 10 + ("total_fondo_cop", "total_fondo")
PLANTILLA = est.PLANTILLAS["activos"]
ESTADOS = {"activo": "Activo", "en_reparacion": "En reparación", "dado_de_baja": "Dado de baja"}
COLUMNAS = (
    "Código",
    "Nombre",
    "Categoría",
    "Ubicación",
    "Estado",
    "Serial",
    "Marca",
    "Modelo",
    "Subtipo",
    "Fecha de compra",
    "Precio de compra",
    "Registrado el",
)
# Spec 028: al final y solo si algún activo exportado tiene vida útil; sin configurarla, el
# archivo es el de siempre.
COLUMNAS_DEPRECIACION = ("Vida útil (años)", "Valor hoy")
PLANTILLA_DEPRECIACION = replace(
    PLANTILLA,
    ultima_columna_banda=PLANTILLA.ultima_columna_banda + 2,
    ultima_columna_bloque=PLANTILLA.ultima_columna_bloque + 2,
    columnas=(*PLANTILLA.columnas, est.Columnas(12, 12, 16), est.Columnas(13, 13, 20)),
    estilos_cabecera=PLANTILLA.estilos_cabecera + ("cabecera_activos",) * 2,
    estilos_datos=(*PLANTILLA.estilos_datos, "datos", "datos_cop"),
)


def nombre_archivo(hoy: date | None = None) -> str:
    """Nombre fijo y ASCII: ``activos-AAAAMMDD.xlsx`` (sin datos de la clínica)."""
    dia = hoy or datetime.now(HORA_COLOMBIA).date()
    return f"activos-{dia:%Y%m%d}.xlsx"


def _ruta(session: Session, activo: Activo) -> str:
    ubicacion = session.get(Ubicacion, activo.ubicacion_id)
    return _ruta_de_ubicacion(session, ubicacion) if ubicacion else ""


def _texto(valor: str | None) -> str | None:
    """Un texto vacío o solo de espacios es una celda vacía (con su borde)."""
    return valor if valor and valor.strip() else None


def _o_no_aplica(valor: str | None) -> str:
    """Serial, marca o modelo: el valor, o «No aplica» si es nulo o solo de espacios."""
    return _texto(valor) or NO_APLICA


def _valores(session: Session, a: Activo) -> tuple:
    categoria = session.get(Categoria, a.categoria_id)
    return (
        a.codigo,
        a.nombre,
        _texto(categoria.nombre if categoria else None),
        _texto(_ruta(session, a)),
        ESTADOS[a.estado],
        _o_no_aplica(a.serial),
        _o_no_aplica(a.marca),
        _o_no_aplica(a.modelo),
        _texto(a.subtipo),
        a.fecha_compra,
        a.precio_compra,
        a.creado_en.astimezone(HORA_COLOMBIA).date(),
    )


def _fila_total(activos: Sequence[Activo]) -> tuple:
    """«Valor total», cuántos activos suman y la suma exacta bajo «Precio de compra»."""
    precios = [a.precio_compra for a in activos if a.estado in ESTADOS_QUE_CUENTAN]
    total: Decimal = sum((p for p in precios if p is not None), CERO)
    unidades = f"{len(precios)} activo" + ("" if len(precios) == 1 else "s")
    de_baja = len(activos) - len(precios)
    if de_baja:
        unidades += f" (sin {de_baja} de baja)"
    vacias = (None,) * (COLUMNAS.index("Precio de compra") - 2)
    return (VALOR_TOTAL, unidades, *vacias, total, None)


def a_excel(
    session: Session,
    activos: Sequence[Activo],
    empresa: est.DatosEmpresa,
    hoy: date,
) -> bytes:
    """El libro de la lista; ``empresa`` es la vigente del tenant y ``hoy``, la fecha de
    exportación en Colombia (la misma del nombre del archivo)."""
    import xlsxwriter  # Import local: solo quien exporta carga la librería.

    salida = io.BytesIO()
    libro = xlsxwriter.Workbook(
        salida,
        {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False},
    )
    libro.set_properties(est.propiedades(HOJA))
    estilos = est.Estilos(libro)
    hoja = libro.add_worksheet(HOJA)

    # El catálogo se lee una vez y se retiene hasta terminar: la sesión guarda los objetos
    # con referencias débiles, así que sin estas listas cada ``session.get`` de ``_valores``
    # volvería a la base (2 o 3 consultas por activo) y la descarga vencería su plazo.
    catalogo = (list(session.scalars(select(Categoria))), list(session.scalars(select(Ubicacion))))

    categorias = {c.id: c for c in catalogo[0]}
    vidas = [depreciacion.vida_util(a, categorias.get(a.categoria_id)) for a in activos]
    con_depreciacion = any(vidas)
    plantilla = PLANTILLA_DEPRECIACION if con_depreciacion else PLANTILLA
    columnas = COLUMNAS + (COLUMNAS_DEPRECIACION if con_depreciacion else ())
    hoy_vale: list[Decimal | None] = [
        depreciacion.valor_hoy(a, categorias.get(a.categoria_id), hoy) for a in activos
    ]

    def extra(i: int) -> tuple:
        return (vidas[i], hoy_vale[i]) if con_depreciacion else ()

    cabecera = plantilla.fila_cabecera
    ultima_fila = cabecera + len(activos)
    # El área de impresión incluye la fila del total; el filtro, solo los activos.
    est.preparar_hoja(hoja, plantilla, ultima_fila + 1 if activos else ultima_fila)
    est.dibujar_bloque(hoja, estilos, plantilla, empresa, hoy)
    est.escribir_fila(
        hoja, estilos, cabecera, list(zip(columnas, plantilla.estilos_cabecera, strict=True))
    )
    for i, a in enumerate(activos):
        est.escribir_fila(
            hoja,
            estilos,
            plantilla.fila_datos + i,
            list(zip((*_valores(session, a), *extra(i)), plantilla.estilos_datos, strict=True)),
            plantilla.alto_datos,
        )
    del catalogo
    if activos:
        total, estilos_total = _fila_total(activos), ESTILOS_TOTAL
        if con_depreciacion:
            # Como «Valor total»: sin los dados de baja. Los que no se pueden calcular (sin
            # fecha, precio o vida útil) salen vacíos y no suman.
            suma = sum(
                (
                    v
                    for a, v in zip(activos, hoy_vale, strict=True)
                    if v is not None and a.estado in ESTADOS_QUE_CUENTAN
                ),
                CERO,
            )
            total = (*total, None, suma)
            estilos_total = (*estilos_total, "total_fondo", "total_fondo_cop")
        est.escribir_fila(
            hoja,
            estilos,
            ultima_fila + 1,
            list(zip(total, estilos_total, strict=True)),
            ALTO_TOTAL,
        )
    hoja.autofilter(cabecera, 0, ultima_fila, len(columnas) - 1)
    libro.close()
    return salida.getvalue()
