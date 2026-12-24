"""Tavo por WhatsApp (spec 035): vincular un número, el acceso corto y sus límites."""

from collections.abc import Iterator

import jwt
import pytest
from acceso_db import (
    ADMIN_A,
    ADMIN_B,
    CONTADOR_A,
    SECRET_KEY,
    TENANT_A,
    TENANT_B,
    AccesoDb,
    bearer,
    dispose,
    make_app,
    temporary_acceso_db,
)
from flask import Flask
from sqlalchemy import text

from app.auth.credentials import JWT_KEY_CONTEXT, derive_key
from app.whatsapp import service
from app.whatsapp.config import WhatsappConfig, WhatsappNoValidoError, load_whatsapp

ADMIN = bearer(ADMIN_A, TENANT_A)
CONTADOR = bearer(CONTADOR_A, TENANT_A, rol="contador")
ADMIN_OTRO = bearer(ADMIN_B, TENANT_B)
SECRETO = "secreto-compartido-con-tavo-de-mas-de-32-bytes"
AGENTE = {"X-Agente-Secreto": SECRETO}
NUMERO = "573001112233"
TELEFONO = "573104445566"


@pytest.fixture(scope="module")
def wa_db(database_residue_guard) -> Iterator[AccesoDb]:
    yield from temporary_acceso_db("whatsapp")


@pytest.fixture(scope="module")
def wa_app(wa_db) -> Iterator[Flask]:
    flask_app = make_app(wa_db, whatsapp=WhatsappConfig(TENANT_A, NUMERO, SECRETO))
    yield flask_app
    dispose(flask_app)


@pytest.fixture(scope="module")
def apagada(wa_db) -> Iterator[Flask]:
    flask_app = make_app(wa_db)
    yield flask_app
    dispose(flask_app)


@pytest.fixture
def client(wa_app):
    return wa_app.test_client(use_cookies=False)


@pytest.fixture(autouse=True)
def limpiar(wa_db):
    yield
    with wa_db.migrator.begin() as conn:
        conn.execute(text("delete from whatsapp_vinculo"))
        conn.execute(text("update membresia set activa = true"))


def codigo(client, headers=ADMIN) -> str:
    respuesta = client.post("/whatsapp/vinculo", headers=headers)
    assert respuesta.status_code == 201
    return respuesta.get_json()["codigo"]


def vincular(client, cod, telefono=TELEFONO, headers=AGENTE):
    cuerpo = {"telefono": telefono, "codigo": cod}
    return client.post("/canales/whatsapp/vincular", json=cuerpo, headers=headers)


def acceso(client, telefono=TELEFONO):
    return client.post("/canales/whatsapp/acceso", json={"telefono": telefono}, headers=AGENTE)


def test_vincular_y_actuar_como_esa_persona(client):
    assert client.get("/whatsapp/vinculo", headers=ADMIN).get_json() == {
        "disponible": True,
        "numero": NUMERO,
        "vinculado": None,
        "pendiente": False,
    }
    pedido = client.post("/whatsapp/vinculo", headers=ADMIN).get_json()
    assert service.normalizar_codigo(pedido["codigo"])
    assert pedido["enlace"].startswith(f"https://wa.me/{NUMERO}?text=")
    assert client.get("/whatsapp/vinculo", headers=ADMIN).get_json()["pendiente"] is True
    # Se acepta escrito a mano: sin guiones y en minúsculas.
    a_mano = pedido["codigo"].replace("-", " ").lower()
    assert vincular(client, a_mano, telefono="+" + TELEFONO).status_code == 204
    vista = client.get("/whatsapp/vinculo", headers=ADMIN).get_json()
    assert vista["vinculado"]["telefono_final"] == "5566"
    assert vista["pendiente"] is False

    emitido = acceso(client).get_json()
    assert emitido["rol"] == "admin"
    claims = jwt.decode(
        emitido["access_token"], derive_key(SECRET_KEY, JWT_KEY_CONTEXT), algorithms=["HS256"]
    )
    assert claims["exp"] - claims["iat"] == 300
    yo = client.get("/auth/me", headers={"Authorization": f"Bearer {emitido['access_token']}"})
    assert yo.get_json()["usuario"]["id"] == str(ADMIN_A.usuario_id)


def test_el_numero_no_se_guarda(client, wa_db):
    assert vincular(client, codigo(client)).status_code == 204
    with wa_db.migrator.begin() as conn:
        fila = conn.execute(text("select * from whatsapp_vinculo")).mappings().one()
    guardado = " ".join(str(v) for v in fila.values())
    assert TELEFONO not in guardado
    assert bytes(fila["telefono_hmac"]) != TELEFONO.encode()
    assert fila["telefono_final"] == "5566"


def test_el_codigo_sirve_una_vez_y_vence(client, wa_db):
    cod = codigo(client)
    assert vincular(client, cod).status_code == 204
    assert vincular(client, cod, telefono="573000000001").get_json()["error"]["code"] == (
        "codigo_invalido"
    )
    vencido = codigo(client, CONTADOR)
    with wa_db.migrator.begin() as conn:
        conn.execute(text("update whatsapp_vinculo set codigo_expira_en = now() - interval '1s'"))
    assert vincular(client, vencido, telefono="573000000002").status_code == 404
    # Pedir otro deja sin valor el anterior.
    viejo = codigo(client, CONTADOR)
    nuevo = codigo(client, CONTADOR)
    assert vincular(client, viejo, telefono="573000000003").status_code == 404
    assert vincular(client, nuevo, telefono="573000000003").status_code == 204


def test_un_numero_es_de_una_sola_persona(client):
    assert vincular(client, codigo(client)).status_code == 204
    assert vincular(client, codigo(client, CONTADOR)).status_code == 204
    assert acceso(client).get_json()["rol"] == "contador"
    assert client.get("/whatsapp/vinculo", headers=ADMIN).get_json()["vinculado"] is None
    # Y una persona tiene un solo número: el nuevo reemplaza al anterior.
    assert vincular(client, codigo(client, CONTADOR), telefono="573109998877").status_code == 204
    assert acceso(client).status_code == 404
    assert acceso(client, "573109998877").get_json()["rol"] == "contador"


def test_desvincular_corta_el_acceso(client):
    assert vincular(client, codigo(client)).status_code == 204
    assert client.delete("/whatsapp/vinculo", headers=ADMIN).status_code == 204
    assert acceso(client).get_json()["error"]["code"] == "no_vinculado"
    assert vincular(client, codigo(client)).status_code == 204
    quitar = client.post(
        "/canales/whatsapp/desvincular", json={"telefono": TELEFONO}, headers=AGENTE
    )
    assert quitar.status_code == 204
    assert acceso(client).status_code == 404


def test_una_persona_desactivada_no_recibe_acceso_ni_vincula(client, wa_db):
    assert vincular(client, codigo(client, CONTADOR)).status_code == 204
    pendiente = codigo(client)
    with wa_db.migrator.begin() as conn:
        conn.execute(text("update membresia set activa = false"))
    assert acceso(client).status_code == 404
    assert vincular(client, pendiente, telefono="573000000004").status_code == 404


def test_otra_empresa_no_tiene_el_canal(client):
    assert client.get("/whatsapp/vinculo", headers=ADMIN_OTRO).get_json() == {"disponible": False}
    assert client.post("/whatsapp/vinculo", headers=ADMIN_OTRO).status_code == 404
    assert client.delete("/whatsapp/vinculo", headers=ADMIN_OTRO).status_code == 404


def test_sin_sesion_ni_secreto(client):
    assert client.get("/whatsapp/vinculo").status_code == 401
    assert client.post("/whatsapp/vinculo").status_code == 401
    cod = codigo(client)
    for headers in ({}, {"X-Agente-Secreto": "otro"}, ADMIN):
        assert vincular(client, cod, headers=headers).status_code == 401
    assert vincular(client, cod).status_code == 204


@pytest.mark.parametrize(
    "cuerpo",
    [
        {"telefono": "12"},
        {"telefono": "57300abc1234"},
        {"telefono": 573001112233},
        {"telefono": TELEFONO, "otro": 1},
        [],
    ],
)
def test_peticiones_mal_formadas(client, cuerpo):
    respuesta = client.post("/canales/whatsapp/acceso", json=cuerpo, headers=AGENTE)
    assert respuesta.status_code == 400


def test_codigo_mal_formado(client):
    for cod in ("", "TAVO-0000-0000", "x" * 50, 7):
        assert vincular(client, cod).get_json()["error"]["code"] == "codigo_invalido"


def test_canal_apagado(apagada):
    client = apagada.test_client(use_cookies=False)
    assert client.get("/whatsapp/vinculo", headers=ADMIN).get_json() == {"disponible": False}
    assert client.post("/whatsapp/vinculo", headers=ADMIN).status_code == 404
    assert acceso(client).status_code == 404


def test_configuracion():
    assert load_whatsapp({}) is None
    completa = {
        "WHATSAPP_EMPRESA": str(TENANT_A),
        "WHATSAPP_NUMERO": NUMERO,
        "AGENTE_SECRETO": SECRETO,
    }
    assert load_whatsapp(completa) == WhatsappConfig(TENANT_A, NUMERO, SECRETO)
    assert SECRETO not in repr(load_whatsapp(completa))
    for malo in (
        {"WHATSAPP_NUMERO": NUMERO},
        {**completa, "WHATSAPP_EMPRESA": "no"},
        {**completa, "WHATSAPP_NUMERO": "+57 300"},
        {**completa, "AGENTE_SECRETO": "corto"},
    ):
        with pytest.raises(WhatsappNoValidoError) as error:
            load_whatsapp(malo)
        assert SECRETO not in str(error.value) and NUMERO not in str(error.value)
