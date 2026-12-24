# ruff: noqa: F811 - las fixtures compartidas se importan y se piden por su nombre.
"""Contar por lugar (spec 027): lista del lugar y lote de vistos.

- La lista trae los activos que cuentan del lugar con su última verificación; el precio,
  solo al admin (P13); otro tenant, ``404``; las consultas no crecen con los activos.
- El lote guarda con las reglas de siempre (copia de precio, categoría y ubicación;
  evento con ``metodo``), es idempotente por ``id`` y un activo dado de baja no tumba a
  los demás; un cuerpo no válido, la sesión cerrada o un lugar no válido no guardan nada.
"""

import uuid

import pytest
from sqlalchemy import event
from sqlalchemy.engine import Engine
from test_verificaciones_api import (  # noqa: F401 - fixtures compartidas
    ADMIN,
    ADMIN_OTRO,
    CONTADOR,
    cat,
    cerrar,
    client,
    code,
    eventos,
    filas,
    nuevo,
    sesion,
    tiene_precio,
    ver_app,
    ver_db,
    verificar,
)


@pytest.fixture
def lugar_nuevo(client, cat):
    """Una sala vacía por prueba: la lista no depende de los activos de otras."""
    body = {"nombre": f"Sala {uuid.uuid4().hex[:6]}", "tipo": "sala", "padre_id": cat["sede"]}
    return client.post("/ubicaciones", json=body, headers=ADMIN).get_json()["ubicacion"]["id"]


def item(activo, **cambios):
    return {"id": str(uuid.uuid4()), "activo_id": activo["id"], "estado_fisico": "ok", **cambios}


def lote(client, sesion_id, ubicacion, items, headers=CONTADOR, **cambios):
    body = {
        "metodo": "lista",
        "ubicacion_encontrada_id": ubicacion,
        "ocurrido_en": "2026-12-22T22:00:00-05:00",
        "verificaciones": items,
        **cambios,
    }
    return client.post(f"/sesiones/{sesion_id}/verificaciones/lote", json=body, headers=headers)


def ver(client, sesion_id, ubicacion, headers=CONTADOR):
    return client.get(f"/sesiones/{sesion_id}/lugares/{ubicacion}", headers=headers)


def resultados(response) -> list[str]:
    assert response.status_code == 200, response.get_json()
    return [r["resultado"] for r in response.get_json()["resultados"]]


def test_lista_del_lugar_con_lo_visto_y_sin_precio_para_el_contador(
    client,
    cat,
    sesion,
    lugar_nuevo,
):
    visto = nuevo(client, cat, ubicacion_id=lugar_nuevo, codigo=f"A-{uuid.uuid4().hex[:6].upper()}")
    falta = nuevo(
        client,
        cat,
        ubicacion_id=lugar_nuevo,
        codigo=f"B-{uuid.uuid4().hex[:6].upper()}",
        marca="Kelly",
        serial="S1",
    )
    baja = nuevo(client, cat, ubicacion_id=lugar_nuevo)
    client.post(
        f"/activos/{baja['id']}/baja",
        json={"motivo": "perdido"},
        headers={**ADMIN, "If-Match": "1"},
    )
    verificar(client, sesion, visto["id"], lugar_nuevo)
    verificar(client, sesion, visto["id"], lugar_nuevo, estado_fisico="danado", nota="Rota")

    datos = ver(client, sesion, lugar_nuevo).get_json()
    assert [a["id"] for a in datos["activos"]] == [visto["id"], falta["id"]]
    primero, segundo = datos["activos"]
    assert primero["verificacion"]["estado_fisico"] == "danado"  # la última (R3)
    assert primero["verificacion"]["nota"] == "Rota"
    assert (segundo["verificacion"], segundo["marca"], segundo["serial"]) == (None, "Kelly", "S1")
    assert not tiene_precio(datos)
    del_admin = ver(client, sesion, lugar_nuevo, ADMIN).get_json()
    assert del_admin["activos"][0]["precio_compra"] == "14200000.00"


def test_lista_de_otro_tenant_o_inexistente_es_404(client, cat, sesion):
    assert ver(client, sesion, cat["sala_b"]).status_code == 404
    assert ver(client, sesion, cat["box"], ADMIN_OTRO).status_code == 404
    assert ver(client, uuid.uuid4(), cat["box"]).status_code == 404
    assert ver(client, sesion, uuid.uuid4()).status_code == 404


def test_lista_trae_la_ruta_del_box(client, cat, sesion):
    assert ver(client, sesion, cat["box"]).get_json()["ubicacion"]["ruta"] == "Consultorios › Box 1"


def test_lote_guarda_con_su_copia_y_su_evento(client, cat, sesion, ver_db):
    a, b = nuevo(client, cat), nuevo(client, cat)
    items = [
        item(a),
        item(
            b, estado_fisico="danado", nota="  No enciende ", ubicacion_encontrada_id=cat["bodega"]
        ),
    ]
    response = lote(client, sesion, cat["box"], items)
    assert resultados(response) == ["guardada", "guardada"]
    assert not tiene_precio(response.get_json())
    ((_, estado, precio, categoria, esperada, encontrada, nota, _),) = filas(ver_db, b["id"])
    assert (estado, precio, nota) == ("danado", "14200000.00", "No enciende")
    assert (str(categoria), str(esperada), str(encontrada)) == (
        cat["cat"],
        cat["box"],
        cat["bodega"],
    )
    ((_, datos, _, _, verificacion_id),) = eventos(ver_db, b["id"])
    assert str(verificacion_id) == items[1]["id"]
    assert datos["metodo"] == "lista"
    assert datos["ubicacion_esperada"]["ruta"] == "Consultorios › Box 1"
    assert datos["ubicacion_encontrada"] == {"id": cat["bodega"], "ruta": "Bodega"}
    assert not tiene_precio(datos)
    # El activo no se mueve (R6) y la discrepancia aparece como siempre.
    assert (
        client.get(f"/activos/{b['id']}", headers=ADMIN).get_json()["activo"]["ubicacion"]["id"]
        == cat["box"]
    )
    discrepancias = client.get(f"/sesiones/{sesion}/discrepancias", headers=ADMIN).get_json()
    assert [d["activo"]["id"] for d in discrepancias["discrepancias"]] == [b["id"]]


def test_reintentar_el_lote_no_duplica_ni_con_la_sesion_cerrada(
    client,
    cat,
    sesion,
    ver_db,
):
    a, b = nuevo(client, cat), nuevo(client, cat)
    primero, segundo = item(a), item(b)
    assert resultados(lote(client, sesion, cat["box"], [primero])) == ["guardada"]
    mixto = lote(client, sesion, cat["box"], [primero, segundo], metodo="escaneo")
    assert resultados(mixto) == ["ya_guardada", "guardada"]
    assert len(filas(ver_db, a["id"])) == len(eventos(ver_db, a["id"])) == 1
    cerrar(ver_db, sesion)
    assert resultados(lote(client, sesion, cat["box"], [primero, segundo])) == ["ya_guardada"] * 2
    tarde = lote(client, sesion, cat["box"], [primero, item(nuevo(client, cat))])
    assert (tarde.status_code, code(tarde)) == (409, "sesion_cerrada")


def test_dado_de_baja_o_inexistente_no_tumba_a_los_demas(
    client,
    cat,
    sesion,
    ver_db,
):
    bien, baja = nuevo(client, cat), nuevo(client, cat)
    client.post(
        f"/activos/{baja['id']}/baja",
        json={"motivo": "perdido"},
        headers={**ADMIN, "If-Match": "1"},
    )
    items = [item(baja), item({"id": str(uuid.uuid4())}), item(bien)]
    assert resultados(lote(client, sesion, cat["box"], items)) == [
        "dado_de_baja",
        "no_encontrado",
        "guardada",
    ]
    assert (len(filas(ver_db, baja["id"])), len(filas(ver_db, bien["id"]))) == (0, 1)


def test_si_nada_se_puede_guardar_lo_dice(client, cat, sesion):
    nadie = item({"id": str(uuid.uuid4())})
    assert resultados(lote(client, sesion, cat["box"], [nadie])) == ["no_encontrado"]


def test_un_id_de_otro_activo_no_guarda_nada(client, cat, sesion, ver_db):
    a, b, c = (nuevo(client, cat) for _ in range(3))
    usado = item(a)
    lote(client, sesion, cat["box"], [usado])
    response = lote(client, sesion, cat["box"], [item(b), item(c, id=usado["id"])])
    assert (response.status_code, code(response)) == (400, "solicitud_invalida")
    assert filas(ver_db, b["id"]) == filas(ver_db, c["id"]) == []


def test_cuerpos_no_validos(client, cat, sesion, ver_db):
    a = nuevo(client, cat)
    uno = item(a)
    for items, cambios in [
        ([], {}),
        ([uno, item(a)], {}),
        ([uno, {**item(nuevo(client, cat)), "id": uno["id"]}], {}),
        ([uno], {"metodo": "magia"}),
        ([uno], {"metodo": None}),
        ([uno], {"ubicacion_encontrada_id": None}),
        ([uno], {"otro": 1}),
        ([{**uno, "precio": "1"}], {}),
        ([{**uno, "ocurrido_en": "2026-12-22T22:00:00Z"}], {}),
        ([{**uno, "estado_fisico": "regular"}], {}),
        (["x"], {}),
        ("x", {}),
        ([{**uno, "nota": "x" * 121}], {}),
    ]:
        response = lote(client, sesion, cat["box"], items, **cambios)
        assert (response.status_code, code(response)) == (400, "solicitud_invalida"), (
            items,
            cambios,
        )
    muchos = [{"id": "a", "activo_id": "b", "estado_fisico": "ok"}] * 26
    assert lote(client, sesion, cat["box"], muchos).status_code == 400
    sede = lote(client, sesion, cat["sede"], [uno])
    assert (sede.status_code, code(sede)) == (400, "ubicacion_invalida")
    assert lote(client, sesion, cat["sala_b"], [uno]).status_code == 404
    assert lote(client, uuid.uuid4(), cat["box"], [uno]).status_code == 404
    assert lote(client, sesion, cat["box"], [uno], headers={}).status_code == 401
    assert filas(ver_db, a["id"]) == []


def test_otro_tenant_no_puede_contar_ni_se_entera(client, cat, sesion, ver_db):
    a = nuevo(client, cat)
    assert lote(client, sesion, cat["box"], [item(a)], headers=ADMIN_OTRO).status_code == 404
    assert filas(ver_db, a["id"]) == []


def test_las_consultas_no_crecen_con_los_activos(
    client,
    cat,
    sesion,
    lugar_nuevo,
    ver_app,
):
    """Cada consulta cruza la red hasta la base (unos 0,1 s): por activo sería inusable."""
    contadas: list[str] = []

    def anotar(conn, cursor, statement, *_):
        contadas.append(statement)

    def medir(cantidad: int) -> tuple[int, int]:
        activos = [nuevo(client, cat, ubicacion_id=lugar_nuevo) for _ in range(cantidad)]
        contadas.clear()
        assert ver(client, sesion, lugar_nuevo).status_code == 200
        lectura = len(contadas)
        contadas.clear()
        guardado = lote(client, sesion, lugar_nuevo, [item(a) for a in activos])
        assert resultados(guardado) == ["guardada"] * cantidad
        return lectura, len(contadas)

    event.listen(Engine, "before_cursor_execute", anotar)
    try:
        assert medir(2) == medir(20)
    finally:
        event.remove(Engine, "before_cursor_execute", anotar)
