# ruff: noqa: F811 - las fixtures compartidas se importan y se piden por su nombre.
"""Reportes de daño (spec 032): avisar, atender, foto, permisos e Inicio."""

import io
import uuid

import pytest
from PIL import Image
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

from app.fotos.almacen import EXTENSION_KEY


@pytest.fixture(autouse=True)
def limpiar(exa_db, tenant_limpio):
    yield
    with exa_db.migrator.begin() as conn:
        conn.execute(text("delete from reporte"))


def png(color="red") -> bytes:
    salida = io.BytesIO()
    Image.new("RGB", (40, 30), color).save(salida, "PNG")
    return salida.getvalue()


def reportar(client, activo, descripcion="No enciende", headers=CONTADOR, id_=None):
    cuerpo = {
        "id": id_ or str(uuid.uuid4()),
        "activo_id": activo["id"],
        "descripcion": descripcion,
    }
    return client.post("/reportes", json=cuerpo, headers=headers)


def cerrar(client, reporte, headers=ADMIN, **cuerpo):
    cuerpo = cuerpo or {"estado": "resuelto"}
    return client.patch(f"/reportes/{reporte['id']}", json=cuerpo, headers=headers)


def bandeja(client, estado="abiertos") -> dict:
    response = client.get("/reportes", query_string={"estado": estado}, headers=ADMIN)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def subir(client, reporte, datos=None, headers=CONTADOR):
    return client.put(
        f"/reportes/{reporte['id']}/foto",
        data={"archivo": (io.BytesIO(datos or png()), "foto.png")},
        content_type="multipart/form-data",
        headers=headers,
    )


def test_el_contador_avisa_y_el_admin_atiende(client):
    silla = Catalogo(client).activo("Silla")
    assert client.get("/inicio", headers=ADMIN).get_json()["reportes_abiertos"] == 0
    response = reportar(client, silla, "  No sube el espaldar \n")
    assert response.status_code == 201
    reporte = response.get_json()["reporte"]
    assert (reporte["descripcion"], reporte["estado"], reporte["canal"]) == (
        "No sube el espaldar",
        "abierto",
        "web",
    )
    assert reporte["activo"]["ubicacion"] == "Consultorios › Box 1"
    assert client.get("/inicio", headers=ADMIN).get_json()["reportes_abiertos"] == 1
    assert "reportes_abiertos" not in client.get("/inicio", headers=CONTADOR).get_json()

    cerrado = cerrar(client, reporte, estado="resuelto", respuesta="Se cambió el pistón")
    assert cerrado.get_json()["reporte"]["atendido_por"]
    assert bandeja(client) == {"abiertos": 0, "reportes": []}
    (visto,) = bandeja(client, "cerrados")["reportes"]
    assert visto["respuesta"] == "Se cambió el pistón"
    # Cerrado es final y el activo no cambió de estado por el reporte.
    assert cerrar(client, reporte, estado="descartado").status_code == 409
    assert visto["activo"]["estado"] == "activo"
    ficha = client.get(f"/reportes/activos/{silla['id']}", headers=CONTADOR).get_json()
    assert [r["id"] for r in ficha["reportes"]] == [reporte["id"]]


def test_reintentar_no_duplica(client):
    silla = Catalogo(client).activo("Silla")
    id_ = str(uuid.uuid4())
    assert reportar(client, silla, id_=id_).status_code == 201
    assert reportar(client, silla, id_=id_).status_code == 200
    assert bandeja(client)["abiertos"] == 1


@pytest.mark.parametrize("descripcion", ["", "  ab ", "x" * 501, "a\x00bc", None, 5])
def test_descripcion_invalida(client, descripcion):
    silla = Catalogo(client).activo("Silla")
    assert reportar(client, silla, descripcion).status_code == 400
    assert bandeja(client)["abiertos"] == 0


@pytest.mark.parametrize(
    "cuerpo",
    [
        {"estado": "abierto"},
        {"respuesta": "x"},
        {"estado": "resuelto", "respuesta": " "},
        {"estado": "resuelto", "respuesta": "x" * 501},
        {"estado": "resuelto", "extra": 1},
    ],
)
def test_cierre_invalido(client, cuerpo):
    reporte = reportar(client, Catalogo(client).activo("Silla")).get_json()["reporte"]
    assert cerrar(client, reporte, **cuerpo).status_code == 400
    assert bandeja(client)["abiertos"] == 1


def test_un_activo_de_baja_no_se_reporta(client):
    c = Catalogo(client)
    silla = c.activo("Silla")
    c.accion(silla, "baja", {"motivo": "perdido"})
    assert reportar(client, silla).status_code == 409


def test_permisos_y_empresa(client):
    silla = Catalogo(client).activo("Silla")
    reporte = reportar(client, silla).get_json()["reporte"]
    assert client.get("/reportes?estado=abiertos", headers=CONTADOR).status_code == 403
    assert cerrar(client, reporte, CONTADOR).status_code == 403
    assert client.get("/reportes?estado=otros", headers=ADMIN).status_code == 400
    # Otra empresa no lo ve ni lo toca.
    assert reportar(client, silla, headers=ADMIN_OTRO).status_code == 404
    assert cerrar(client, reporte, ADMIN_OTRO).status_code == 404
    assert subir(client, reporte, headers=ADMIN_OTRO).status_code == 404
    ajena = client.get(f"/reportes/activos/{silla['id']}", headers=ADMIN_OTRO)
    assert ajena.status_code == 404


def test_foto(client, exa_app, almacen_dir, monkeypatch):
    silla = Catalogo(client).activo("Silla")
    antes = set(almacen_dir.rglob("*.jpg"))
    reporte = reportar(client, silla).get_json()["reporte"]
    ruta = f"/reportes/{reporte['id']}/foto"
    assert client.get(ruta, headers=ADMIN).status_code == 404
    assert subir(client, reporte).get_json()["reporte"]["con_foto"] is True
    assert subir(client, reporte, png("blue")).status_code == 200
    # La anterior se borra y lo guardado es un JPEG propio, no el archivo recibido.
    (una,) = set(almacen_dir.rglob("*.jpg")) - antes
    bajada = client.get(ruta, headers=ADMIN)
    assert (bajada.mimetype, bajada.data[:3]) == ("image/jpeg", b"\xff\xd8\xff")
    assert subir(client, reporte, b"<svg/>").status_code == 415

    # El contador no cambia la foto de un reporte ajeno, y uno cerrado ya no cambia.
    del_admin = reportar(client, silla, headers=ADMIN).get_json()["reporte"]
    assert subir(client, del_admin).status_code == 403
    cerrar(client, reporte)
    assert subir(client, reporte).status_code == 409
    una.unlink()
    assert client.get(ruta, headers=ADMIN).status_code == 503

    class Caido:
        def guardar(self, *_):
            raise OSError("ruta secreta")

    monkeypatch.setitem(exa_app.extensions, EXTENSION_KEY, Caido())
    caido = subir(client, del_admin, headers=ADMIN)
    assert (caido.status_code, "secreta" in caido.get_data(as_text=True)) == (503, False)


def test_las_consultas_no_crecen(client):
    c = Catalogo(client)
    contadas: list[str] = []

    def anotar(_c, _k, sentencia, *_):
        contadas.append(sentencia)

    def medir() -> int:
        contadas.clear()
        bandeja(client)
        return len(contadas)

    event.listen(Engine, "before_cursor_execute", anotar)
    try:
        reportar(client, c.activo("Silla"))
        una = medir()
        for i in range(4):
            reportar(client, c.activo(f"Mesa {i}", ubicacion=c.bodega), headers=ADMIN)
        assert medir() == una
    finally:
        event.remove(Engine, "before_cursor_execute", anotar)
