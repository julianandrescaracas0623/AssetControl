# ruff: noqa: F811 - las fixtures compartidas se importan y se piden por su nombre.
"""Mantenimientos y calibraciones (spec 031): planes, visitas, soportes, permisos y Inicio."""

import io
import uuid
from datetime import date, timedelta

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

from app.fotos.almacen import EXTENSION_KEY
from app.mantenimientos.service import hoy, sumar_meses

PDF = b"%PDF-1.7 certificado"


@pytest.fixture(autouse=True)
def limpiar(exa_db, tenant_limpio):
    yield
    with exa_db.migrator.begin() as conn:
        conn.execute(text("truncate mantenimiento_plan, mantenimiento cascade"))


def iso(dias: int) -> str:
    return (hoy() + timedelta(days=dias)).isoformat()


def programar(client, activos, tipo="mantenimiento", meses=6, proxima=None, headers=ADMIN):
    cuerpo = {
        "activo_ids": [a["id"] for a in activos],
        "tipo": tipo,
        "cada_meses": meses,
        "proxima_fecha": proxima or iso(10),
    }
    return client.post("/mantenimientos/planes", json=cuerpo, headers=headers)


def registrar(client, activos, fecha=None, tipo="mantenimiento", headers=ADMIN, **extra):
    cuerpo = {
        "id": str(uuid.uuid4()),
        "activo_ids": [a["id"] for a in activos],
        "tipo": tipo,
        "fecha": fecha or iso(0),
        "realizado_por": "Técnico",
        **extra,
    }
    return client.post("/mantenimientos", json=cuerpo, headers=headers)


def ver(client, headers=ADMIN) -> dict:
    response = client.get("/mantenimientos", headers=headers)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def ficha(client, activo, headers=ADMIN) -> dict:
    response = client.get(f"/mantenimientos/activos/{activo['id']}", headers=headers)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def subir(client, visita, datos=PDF, nombre="informe.pdf", headers=ADMIN):
    return client.put(
        f"/mantenimientos/{visita['id']}/soporte",
        data={"archivo": (io.BytesIO(datos), nombre)},
        content_type="multipart/form-data",
        headers=headers,
    )


@pytest.mark.parametrize(
    ("dia", "meses", "esperado"),
    [
        ("2026-01-31", 1, "2026-02-28"),
        ("2027-08-31", 6, "2028-02-29"),
        ("2026-12-15", 1, "2027-01-15"),
        ("2026-06-10", 60, "2031-06-10"),
    ],
)
def test_sumar_meses(dia, meses, esperado):
    assert sumar_meses(date.fromisoformat(dia), meses).isoformat() == esperado


def test_programar_varios_y_su_orden(client):
    c = Catalogo(client)
    silla, autoclave = c.activo("Silla"), c.activo("Autoclave")
    c.activo("Compresor")
    assert [a["nombre"] for a in ver(client)["sin_programar"]] == [
        "Autoclave",
        "Compresor",
        "Silla",
    ]
    assert programar(client, [silla, autoclave]).get_json() == {"programados": 2}
    programar(client, [autoclave], tipo="calibracion", meses=12, proxima=iso(-3))
    datos = ver(client)
    assert [(p["activo"]["nombre"], p["tipo"], p["dias"]) for p in datos["planes"]][0] == (
        "Autoclave",
        "calibracion",
        -3,
    )
    assert len(datos["planes"]) == 3
    assert [a["nombre"] for a in datos["sin_programar"]] == ["Compresor"]
    assert "precio_compra" not in datos["planes"][0]["activo"]
    # Programar otra vez cambia el plan: no crea otro.
    programar(client, [silla], meses=3, proxima=iso(90))
    (plan,) = ficha(client, silla)["planes"]
    assert (plan["cada_meses"], plan["dias"], plan["ultima_fecha"]) == (3, 90, None)


def test_registrar_adelanta_la_proxima_fecha_y_nunca_la_atrasa(client):
    c = Catalogo(client)
    sillas = [c.activo("Silla A"), c.activo("Silla B")]
    programar(client, sillas, proxima=iso(-5))
    programar(client, sillas, tipo="calibracion", proxima=iso(-5))
    response = registrar(client, sillas, nota="  Cambio de empaque  ")
    assert response.status_code == 201
    visita = response.get_json()["visita"]
    assert (visita["activos"], visita["nota"]) == (2, "Cambio de empaque")
    for silla in sillas:
        planes = {p["tipo"]: p for p in ficha(client, silla)["planes"]}
        assert planes["mantenimiento"]["proxima_fecha"] == sumar_meses(hoy(), 6).isoformat()
        assert planes["mantenimiento"]["ultima_fecha"] == iso(0)
        # El otro tipo no se toca.
        assert (planes["calibracion"]["dias"], planes["calibracion"]["ultima_fecha"]) == (-5, None)
    # Cargar una vieja completa el historial sin vencer el plan.
    registrar(client, sillas[:1], fecha="2020-01-01")
    datos = ficha(client, sillas[0])
    assert [v["fecha"] for v in datos["visitas"]] == [iso(0), "2020-01-01"]
    assert datos["planes"][0]["dias"] > 0 or datos["planes"][1]["dias"] > 0
    al_dia = next(p for p in datos["planes"] if p["tipo"] == "mantenimiento")
    assert al_dia["proxima_fecha"] == sumar_meses(hoy(), 6).isoformat()


def test_reintentar_no_duplica_y_sin_plan_tambien_se_registra(client):
    silla = Catalogo(client).activo("Silla")
    id_ = str(uuid.uuid4())
    assert registrar(client, [silla], id=id_).status_code == 201
    assert registrar(client, [silla], id=id_).status_code == 200
    datos = ficha(client, silla)
    assert (len(datos["visitas"]), datos["planes"]) == (1, [])


def test_anular_y_quitar_el_plan(client):
    silla = Catalogo(client).activo("Silla")
    programar(client, [silla])
    visita = registrar(client, [silla]).get_json()["visita"]
    (plan,) = ficha(client, silla)["planes"]
    for camino in (f"/mantenimientos/{visita['id']}", f"/mantenimientos/planes/{plan['id']}"):
        assert client.delete(camino, headers=CONTADOR).status_code == 403
        assert client.delete(camino, headers=ADMIN_OTRO).status_code == 404
        assert client.delete(camino, headers=ADMIN).status_code == 204
        assert client.delete(camino, headers=ADMIN).status_code == 404
    assert ficha(client, silla) == {"planes": [], "visitas": []}
    assert subir(client, visita).status_code == 404
    # Se puede volver a programar.
    assert programar(client, [silla]).status_code == 200


def test_los_dados_de_baja_salen_de_la_lista_y_no_se_programan(client):
    c = Catalogo(client)
    silla, mesa = c.activo("Silla"), c.activo("Mesa")
    programar(client, [silla, mesa], proxima=iso(-1))
    c.accion(silla, "baja", {"motivo": "perdido"})
    assert [p["activo"]["nombre"] for p in ver(client)["planes"]] == ["Mesa"]
    inicio = client.get("/inicio", headers=ADMIN).get_json()
    assert inicio["mantenimientos"] == {"vencidos": 1, "proximos": 0}
    # Todos o ninguno: la mesa no cambia.
    assert programar(client, [mesa, silla], meses=1).status_code == 409
    assert registrar(client, [mesa, silla]).status_code == 409
    assert ver(client)["planes"][0]["cada_meses"] == 6


def test_inicio_avisa(client):
    c = Catalogo(client)
    assert client.get("/inicio", headers=ADMIN).get_json()["mantenimientos"] is None
    for dias in (-1, 0, 30, 31):
        programar(client, [c.activo(f"Equipo {dias}")], proxima=iso(dias))
    datos = client.get("/inicio", headers=ADMIN).get_json()["mantenimientos"]
    assert datos == {"vencidos": 1, "proximos": 2}
    assert "mantenimientos" not in client.get("/inicio", headers=CONTADOR).get_json()


@pytest.mark.parametrize(
    "cambio",
    [
        {"tipo": "limpieza"},
        {"tipo": None},
        {"cada_meses": 0},
        {"cada_meses": 61},
        {"cada_meses": True},
        {"cada_meses": "6"},
        {"proxima_fecha": "2026-02-30"},
        {"proxima_fecha": "20260101"},
        {"proxima_fecha": "2099-01-01"},
        {"activo_ids": []},
        {"activo_ids": ["x"]},
        {"activo_ids": [str(uuid.uuid4()) for _ in range(101)]},
        {"extra": 1},
    ],
)
def test_plan_invalido(client, cambio):
    silla = Catalogo(client).activo("Silla")
    bueno = {
        "activo_ids": [silla["id"]],
        "tipo": "mantenimiento",
        "cada_meses": 6,
        "proxima_fecha": iso(5),
    }
    response = client.post("/mantenimientos/planes", json={**bueno, **cambio}, headers=ADMIN)
    assert response.status_code == 400
    assert ver(client)["planes"] == []


@pytest.mark.parametrize(
    "cambio",
    [
        {"fecha": iso(1)},
        {"fecha": "1900-01-01"},
        {"realizado_por": "  "},
        {"realizado_por": 5},
        {"nota": "x" * 501},
        {"nota": "a\x00b"},
        {"id": "1"},
    ],
)
def test_visita_invalida(client, cambio):
    silla = Catalogo(client).activo("Silla")
    assert registrar(client, [silla], **cambio).status_code == 400
    assert ficha(client, silla)["visitas"] == []


def test_un_activo_repetido_no_se_acepta(client):
    silla = Catalogo(client).activo("Silla")
    assert programar(client, [silla, silla]).status_code == 400


def test_soporte_subir_cambiar_y_descargar(client, almacen_dir):
    silla = Catalogo(client).activo("Silla")
    visita = registrar(client, [silla]).get_json()["visita"]
    assert visita["soporte"] is None
    assert client.get(f"/mantenimientos/{visita['id']}/soporte", headers=ADMIN).status_code == 404

    subida = subir(client, visita, nombre="../..\\Certificado ñ <2026>.exe")
    assert subida.get_json()["visita"]["soporte"] == {
        "nombre": "Certificado ñ 2026.pdf",
        "bytes": len(PDF),
    }
    (primero,) = almacen_dir.rglob("soportes/*")
    foto = b"\x89PNG\r\n\x1a\n" + b"0" * 20
    subir(client, visita, foto, "foto.png")
    # El anterior se borra: queda un solo archivo por visita.
    (segundo,) = almacen_dir.rglob("soportes/*")
    assert (primero.suffix, segundo.suffix) == (".pdf", ".png")
    # El contador lo puede ver desde la ficha.
    bajada = client.get(f"/mantenimientos/{visita['id']}/soporte", headers=CONTADOR)
    assert (bajada.data, bajada.mimetype) == (foto, "image/png")
    assert bajada.headers["Content-Disposition"].startswith("attachment;")
    assert bajada.headers["X-Content-Type-Options"] == "nosniff"
    assert ficha(client, silla, CONTADOR)["visitas"][0]["soporte"]["nombre"] == "foto.png"
    segundo.unlink()


def test_soporte_rechazado(client, exa_app, almacen_dir, monkeypatch):
    silla = Catalogo(client).activo("Silla")
    visita = registrar(client, [silla]).get_json()["visita"]
    for datos in (b"", b"<html><script>", b"MZ\x90"):
        assert subir(client, visita, datos).get_json()["error"]["code"] == "soporte_invalido"
    assert subir(client, visita, headers=CONTADOR).status_code == 403
    assert subir(client, visita, headers=ADMIN_OTRO).status_code == 404

    class Caido:
        def guardar(self, *_):
            raise OSError("ruta secreta")

    monkeypatch.setitem(exa_app.extensions, EXTENSION_KEY, Caido())
    caido = subir(client, visita)
    assert (caido.status_code, "secreta" in caido.get_data(as_text=True)) == (503, False)
    assert not list(almacen_dir.rglob("soportes/*"))


def test_otra_empresa_y_el_contador(client):
    c = Catalogo(client)
    silla = c.activo("Silla")
    assert programar(client, [silla], headers=ADMIN_OTRO).status_code == 404
    assert registrar(client, [silla], headers=ADMIN_OTRO).status_code == 404
    assert programar(client, [silla], headers=CONTADOR).status_code == 403
    assert registrar(client, [silla], headers=CONTADOR).status_code == 403
    assert client.get("/mantenimientos", headers=CONTADOR).status_code == 403
    programar(client, [silla])
    assert ver(client, ADMIN_OTRO)["planes"] == []
    ajena = client.get(f"/mantenimientos/activos/{silla['id']}", headers=ADMIN_OTRO)
    assert ajena.status_code == 404


def test_las_consultas_no_crecen(client):
    c = Catalogo(client)
    contadas: list[str] = []

    def anotar(_c, _k, sentencia, *_):
        contadas.append(sentencia)

    def medir(camino: str) -> int:
        contadas.clear()
        assert client.get(camino, headers=ADMIN).status_code == 200
        return len(contadas)

    silla = c.activo("Silla")
    programar(client, [silla])
    registrar(client, [silla])
    caminos = ("/mantenimientos", f"/mantenimientos/activos/{silla['id']}")
    event.listen(Engine, "before_cursor_execute", anotar)
    try:
        antes = [medir(x) for x in caminos]
        otros = [c.activo(f"Mesa {i}", ubicacion=c.bodega, categoria=c.mob) for i in range(4)]
        programar(client, [silla, *otros])
        for _ in range(3):
            registrar(client, [silla, *otros])
        assert [medir(x) for x in caminos] == antes
    finally:
        event.remove(Engine, "before_cursor_execute", anotar)
