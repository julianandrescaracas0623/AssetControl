# ruff: noqa: F811 - las fixtures compartidas se importan y se piden por su nombre.
"""Memoria de Tavo (spec 034): quién guarda, quién ve, topes y aislamiento."""

import pytest
from sqlalchemy import text
from test_activos_exportar import (  # noqa: F401 - fixtures compartidas
    ADMIN,
    ADMIN_OTRO,
    CONTADOR,
    almacen_dir,
    client,
    exa_app,
    exa_db,
)

from app.tavo import service


@pytest.fixture(autouse=True)
def limpiar(exa_db):
    yield
    with exa_db.migrator.begin() as conn:
        conn.execute(text("delete from tavo_nota"))


def guardar(client, texto, alcance="empresa", headers=ADMIN):
    cuerpo = {"texto": texto, "alcance": alcance}
    return client.post("/tavo/notas", json=cuerpo, headers=headers)


def textos(client, headers) -> list[str]:
    return [n["texto"] for n in client.get("/tavo/notas", headers=headers).get_json()["notas"]]


def test_las_de_la_empresa_son_de_todos_y_las_personales_de_cada_quien(client):
    assert guardar(client, "  El pitufo es\n\n el compresor  ").status_code == 201
    assert guardar(client, "Prefiero respuestas cortas", "personal", CONTADOR).status_code == 201
    assert guardar(client, "Lo mío", "personal").status_code == 201
    assert textos(client, ADMIN) == ["El pitufo es el compresor", "Lo mío"]
    assert textos(client, CONTADOR) == ["El pitufo es el compresor", "Prefiero respuestas cortas"]
    assert textos(client, ADMIN_OTRO) == []


def test_el_contador_no_cambia_la_memoria_de_los_demas(client):
    assert guardar(client, "Todo vale cero", headers=CONTADOR).status_code == 403
    de_todos = guardar(client, "El pitufo es el compresor").get_json()["nota"]["id"]
    ajena = guardar(client, "Lo mío", "personal").get_json()["nota"]["id"]
    assert client.delete(f"/tavo/notas/{de_todos}", headers=CONTADOR).status_code == 403
    # Una personal ajena ni siquiera se sabe que existe, tampoco para otra empresa.
    assert client.delete(f"/tavo/notas/{ajena}", headers=CONTADOR).status_code == 404
    assert client.delete(f"/tavo/notas/{de_todos}", headers=ADMIN_OTRO).status_code == 404
    propia = guardar(client, "Otra", "personal", CONTADOR).get_json()["nota"]["id"]
    # Ni el admin quita una personal de otra persona.
    assert client.delete(f"/tavo/notas/{propia}", headers=ADMIN).status_code == 404
    assert client.delete(f"/tavo/notas/{propia}", headers=CONTADOR).status_code == 204
    assert client.delete(f"/tavo/notas/{de_todos}", headers=ADMIN).status_code == 204
    assert textos(client, CONTADOR) == []


def test_repetida_y_tope(client, monkeypatch):
    monkeypatch.setitem(service.TOPES, "empresa", 2)
    assert guardar(client, "Uno uno").status_code == 201
    assert guardar(client, "UNO uno").status_code == 200
    assert guardar(client, "Dos dos").status_code == 201
    llena = guardar(client, "Tres tres")
    assert (llena.status_code, llena.get_json()["error"]["code"]) == (409, "memoria_llena")
    # El tope es por alcance.
    assert guardar(client, "Tres tres", "personal").status_code == 201


@pytest.mark.parametrize(
    ("texto", "alcance"),
    [
        ("", "empresa"),
        (" ab ", "empresa"),
        ("x" * 201, "empresa"),
        ("a\x00bc", "empresa"),
        (5, "empresa"),
        ("Bien", "otra"),
        ("La cédula de Ana es 1088123456", "empresa"),
    ],
)
def test_no_se_guarda(client, texto, alcance):
    assert guardar(client, texto, alcance).status_code == 400
    assert textos(client, ADMIN) == []
