# ruff: noqa: F811 - las fixtures compartidas se importan y se piden por su nombre.
"""Depreciación de referencia (spec 028).

- Cálculo en línea recta por meses completos, exacto en ``Decimal`` y nunca bajo cero.
- La vida útil del activo gana a la de su categoría; sin ninguna no hay dato.
- La configura solo el admin; el contador no ve ni el valor ni la vida del activo (P13).
- El Excel gana dos columnas solo si hay algo configurado.
"""

import io
from datetime import date
from decimal import Decimal

import pytest
from openpyxl import load_workbook
from test_activos_exportar import (  # noqa: F401 - fixtures compartidas
    ADMIN,
    ADMIN_OTRO,
    CONTADOR,
    ENCABEZADO,
    Catalogo,
    almacen_dir,
    client,
    exa_app,
    exa_db,
    exportar_,
    tenant_limpio,
)

from app.activos import depreciacion, exportar


@pytest.fixture(autouse=True)
def dia_fijo(monkeypatch):
    """Hoy es 15 de junio de 2026 para la depreciación (el servidor usa la hora de Colombia)."""
    monkeypatch.setattr(depreciacion, "hoy_colombia", lambda: date(2026, 6, 15))


@pytest.mark.parametrize(
    ("compra", "dia", "meses"),
    [
        (date(2026, 1, 15), date(2026, 2, 14), 0),
        (date(2026, 1, 15), date(2026, 2, 15), 1),
        (date(2025, 12, 31), date(2026, 2, 28), 1),
        (date(2020, 6, 1), date(2026, 6, 1), 72),
        (date(2026, 6, 1), date(2026, 5, 1), 0),
    ],
)
def test_meses_completos(compra, dia, meses):
    assert depreciacion.meses_cumplidos(compra, dia) == meses


@pytest.mark.parametrize(
    ("precio", "compra", "anios", "esperado"),
    [
        ("2000000.00", date(2026, 6, 15), 5, "2000000.00"),  # el día de la compra
        ("2000000.00", date(2025, 6, 15), 5, "1600000.00"),  # un año: baja 400.000
        ("1000.00", date(2026, 5, 15), 1, "916.67"),
        ("2000000.00", date(2021, 6, 15), 5, "0.00"),  # termina su vida
        ("2000000.00", date(2010, 1, 1), 5, "0.00"),  # nunca negativo
    ],
)
def test_linea_recta(precio, compra, anios, esperado):
    valor = depreciacion.valor_en(Decimal(precio), compra, anios, date(2026, 6, 15))
    assert str(valor) == esperado


def configurar(client, categoria_id, nombre, anios, headers=ADMIN):
    return client.patch(
        f"/categorias/{categoria_id}",
        json={"nombre": nombre, "vida_util_anios": anios},
        headers=headers,
    )


def ficha(client, activo, headers=ADMIN) -> dict:
    return client.get(f"/activos/{activo['id']}", headers=headers).get_json()["activo"]


def editar(client, activo, cuerpo, headers=ADMIN):
    version = ficha(client, activo)["row_version"]
    return client.patch(
        f"/activos/{activo['id']}", json=cuerpo, headers={**headers, "If-Match": f'"{version}"'}
    )


def test_sin_configurar_no_aparece(client):
    c = Catalogo(client)
    assert ficha(client, c.activo("Silla", fecha_compra="2025-06-15"))["depreciacion"] is None


def test_la_categoria_es_la_regla_y_el_activo_la_excepcion(client):
    c = Catalogo(client)
    activo = c.activo("Portátil", "2000000.00", fecha_compra="2025-06-15")
    respuesta = configurar(client, c.bio, "Biomédicos", 5)
    assert respuesta.get_json()["categoria"]["vida_util_anios"] == 5
    assert ficha(client, activo)["depreciacion"] == {
        "vida_util_anios": 5,
        "origen": "categoria",
        "valor_hoy": "1600000.00",
        "falta": None,
    }
    assert editar(client, activo, {"vida_util_anios": 2}).status_code == 200
    propia = ficha(client, activo)
    assert (propia["vida_util_anios"], propia["depreciacion"]["origen"]) == (2, "activo")
    assert propia["depreciacion"]["valor_hoy"] == "1000000.00"
    historial = client.get(f"/activos/{activo['id']}/historial", headers=ADMIN).get_json()
    assert historial["eventos"][0]["datos"]["campos"] == {
        "vida_util_anios": {"antes": None, "despues": 2}
    }
    editar(client, activo, {"vida_util_anios": None})
    assert ficha(client, activo)["depreciacion"]["origen"] == "categoria"


def test_dice_que_dato_falta(client):
    c = Catalogo(client)
    configurar(client, c.bio, "Biomédicos", 5)
    sin_fecha = ficha(client, c.activo("A"))["depreciacion"]
    assert (sin_fecha["valor_hoy"], sin_fecha["falta"]) == (None, "fecha_compra")
    sin_precio = ficha(client, c.activo("B", "0", fecha_compra="2025-01-01"))["depreciacion"]
    assert (sin_precio["valor_hoy"], sin_precio["falta"]) == (None, "precio_compra")


def test_renombrar_no_toca_la_vida_util_y_null_la_quita(client):
    c = Catalogo(client)
    configurar(client, c.bio, "Biomédicos", 8)
    path = f"/categorias/{c.bio}"
    cambiada = client.patch(path, json={"nombre": "Equipos"}, headers=ADMIN).get_json()
    assert cambiada["categoria"]["vida_util_anios"] == 8
    assert (
        configurar(client, c.bio, "Equipos", None).get_json()["categoria"]["vida_util_anios"]
        is None
    )


def test_crear_una_categoria_con_vida_util(client):
    body = {"nombre": "Computadores", "vida_util_anios": 5}
    creada = client.post("/categorias", json=body, headers=ADMIN)
    assert (creada.status_code, creada.get_json()["categoria"]["vida_util_anios"]) == (201, 5)


@pytest.mark.parametrize("valor", [0, 51, -1, 2.5, "5", True, [5]])
def test_valores_no_validos(client, valor):
    c = Catalogo(client)
    assert configurar(client, c.bio, "Biomédicos", valor).status_code == 400
    assert editar(client, c.activo("A"), {"vida_util_anios": valor}).status_code == 400


def test_el_contador_ni_la_ve_ni_la_cambia(client):
    c = Catalogo(client)
    configurar(client, c.bio, "Biomédicos", 5)
    activo = c.activo("A", fecha_compra="2025-01-01")
    vista = ficha(client, activo, CONTADOR)
    assert "depreciacion" not in vista and "vida_util_anios" not in vista
    assert configurar(client, c.bio, "Biomédicos", 9, CONTADOR).status_code == 403
    assert editar(client, activo, {"vida_util_anios": 9}, CONTADOR).status_code == 400
    assert configurar(client, c.bio, "Biomédicos", 9, ADMIN_OTRO).status_code == 404


def _hoja(response) -> list[tuple]:
    hoja = load_workbook(io.BytesIO(response.data)).worksheets[0]
    return list(hoja.iter_rows(min_row=7, values_only=True))


def test_el_excel_agrega_vida_util_y_valor_hoy_con_su_total(client, monkeypatch):
    c = Catalogo(client)
    c.activo("Mesa", "500.00", categoria=c.mob, fecha_compra="2025-06-15")
    c.activo("Portátil", "2000000.00", fecha_compra="2025-06-15")
    c.activo("Sin fecha", "100.00")
    baja = c.activo("De baja", "2000000.00", fecha_compra="2025-06-15")
    c.accion(baja, "baja", {"motivo": "perdido"})
    assert list(_hoja(exportar_(client))[0]) == ENCABEZADO  # sin configurar, el de siempre

    configurar(client, c.bio, "Biomédicos", 5)

    hoy = date(2026, 6, 15)
    original = exportar.a_excel
    monkeypatch.setattr(exportar, "a_excel", lambda s, a, e, _hoy: original(s, a, e, hoy))
    cabecera, *datos, total = _hoja(exportar_(client, orden="nombre"))
    assert list(cabecera) == [*ENCABEZADO, "Vida útil (años)", "Valor hoy"]
    assert [(f[1], f[12], f[13]) for f in datos] == [
        ("De baja", 5, 1600000),
        ("Mesa", None, None),
        ("Portátil", 5, 1600000),
        ("Sin fecha", 5, None),
    ]
    # El de baja no suma, igual que en «Valor total».
    assert (total[0], total[10], total[13]) == ("Valor total", 2000600, 1600000)
