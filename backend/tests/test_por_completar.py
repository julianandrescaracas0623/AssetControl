# ruff: noqa: F811 - las fixtures compartidas se importan y se piden por su nombre.
"""Bandeja «Por completar» (spec 029): qué entra, conteos, rol, tenant y consultas."""

import pytest
from sqlalchemy import event, text
from sqlalchemy.engine import Engine
from test_activos_exportar import (  # noqa: F401 - fixtures compartidas
    ADMIN,
    ADMIN_OTRO,
    CONTADOR,
    Catalogo,
    almacen_dir,
    client,
    exa_app,
    exa_db,
    tenant_limpio,
)


def pedir(client, falta, headers=ADMIN):
    return client.get("/activos/por-completar", query_string={"falta": falta}, headers=headers)


def nombres(client, falta) -> list[str]:
    response = pedir(client, falta)
    assert response.status_code == 200, response.get_json()
    return [a["nombre"] for a in response.get_json()["activos"]]


def test_cada_dato_que_falta(client, exa_db):
    c = Catalogo(client)
    completo = {"fecha_compra": "2020-01-01", "serial": "S1", "marca": "Kelly"}
    c.activo("Completo", **completo)
    c.activo("Sin precio", "0", **completo)
    c.activo("Sin fecha", **{**completo, "fecha_compra": None})
    c.activo("Sin serial", **{**completo, "serial": None})
    c.activo("Sin marca", **{**completo, "marca": None})
    c.activo("Serial no aplica", **{**completo, "serial": "No aplica"})
    baja = c.activo("De baja", "0")
    c.accion(baja, "baja", {"motivo": "perdido"})
    # Registrado el 1 de marzo a las 8 p. m. en Colombia (ya es 2 de marzo en UTC).
    dia = c.activo("Fecha del registro", **{**completo, "fecha_compra": "2026-03-01"})
    with exa_db.migrator.begin() as conn:
        conn.execute(
            text("update activo set creado_en = '2026-03-02T01:00:00Z' where id = :id"),
            {"id": dia["id"]},
        )

    assert nombres(client, "precio") == ["Sin precio"]
    assert nombres(client, "fecha") == ["Fecha del registro", "Sin fecha"]
    assert nombres(client, "serial") == ["Sin serial"]
    assert nombres(client, "marca") == ["Sin marca"]
    assert len(nombres(client, "foto")) == 7
    assert pedir(client, "precio").get_json()["conteos"] == {
        "precio": 1,
        "fecha": 2,
        "serial": 1,
        "marca": 1,
        "foto": 7,
    }


def test_completar_el_dato_lo_saca(client):
    c = Catalogo(client)
    activo = c.activo("Silla", "0")
    client.patch(
        f"/activos/{activo['id']}",
        json={"precio_compra": "120000.00"},
        headers={**ADMIN, "If-Match": '"1"'},
    )
    assert nombres(client, "precio") == []


def test_solo_admin_un_dato_valido_y_su_tenant(client):
    Catalogo(client).activo("Silla", "0")
    assert pedir(client, "precio", CONTADOR).status_code == 403
    assert pedir(client, "precio", {}).status_code == 401
    assert pedir(client, "nota").status_code == pedir(client, None).status_code == 400
    ajeno = pedir(client, "precio", ADMIN_OTRO).get_json()
    assert (ajeno["activos"], ajeno["conteos"]["precio"]) == ([], 0)


@pytest.mark.parametrize("cantidad", [3])
def test_las_consultas_no_crecen(client, cantidad):
    c = Catalogo(client)
    contadas: list[str] = []

    def anotar(_c, _k, sentencia, *_):
        contadas.append(sentencia)

    def medir() -> int:
        contadas.clear()
        assert pedir(client, "precio").status_code == 200
        return len(contadas)

    event.listen(Engine, "before_cursor_execute", anotar)
    try:
        c.activo("A", "0")
        una = medir()
        for i in range(cantidad):
            c.activo(f"B{i}", "0", ubicacion=c.bodega, categoria=c.mob)
        assert medir() == una
    finally:
        event.remove(Engine, "before_cursor_execute", anotar)
