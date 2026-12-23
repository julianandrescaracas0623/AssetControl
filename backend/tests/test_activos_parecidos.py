"""Códigos parecidos (spec 022, Cambio C1, T13; req. 31 y 33).

``GET /activos/codigos-parecidos?codigo=``: hasta 5 activos de la clínica de quien pide
cuyo código coincide con el texto sin ceros a la izquierda (regla 1; no se aplica si el
texto es solo ceros) o termina en el texto (regla 2). Primero la regla 1 y después la 2;
dentro de cada grupo, el código más corto primero y después alfabético. Cada fila lleva
solo ``id``, ``codigo``, ``nombre``, ``estado`` y ``ubicacion`` (``id``, ``ruta``): sin
precio para ningún rol. No busca por serial ni por nombre; incluye los dados de baja.

Es una sugerencia (req. 33): «123» y «000123» siguen siendo códigos distintos.
"""

import uuid
from collections.abc import Iterator

import pytest
from acceso_db import (
    ADMIN_A,
    ADMIN_B,
    CONTADOR_A,
    CONTADOR_B,
    TENANT_A,
    TENANT_B,
    AccesoDb,
    base_claims,
    bearer,
    dispose,
    make_app,
    temporary_acceso_db,
)
from flask import Flask
from plataforma_db import forged_platform, nuevo_dev, plat_bearer, plat_token
from sqlalchemy import event

from app.activos import service as activos_service
from app.db import tenant_session

RUTA = "/activos/codigos-parecidos"
ADMIN = bearer(ADMIN_A, TENANT_A)
CONTADOR = bearer(CONTADOR_A, TENANT_A, rol="contador")
ADMIN_OTRO = bearer(ADMIN_B, TENANT_B)
CONTADOR_OTRO = bearer(CONTADOR_B, TENANT_B, rol="contador")
CLAVES = {"id", "codigo", "nombre", "estado", "ubicacion"}
PRECIO = "4321.00"


@pytest.fixture(scope="module")
def par_db(database_residue_guard) -> Iterator[AccesoDb]:
    yield from temporary_acceso_db("activos_parecidos")


@pytest.fixture(scope="module")
def par_app(par_db) -> Iterator[Flask]:
    flask_app = make_app(par_db)
    yield flask_app
    dispose(flask_app)


@pytest.fixture
def client(par_app):
    return par_app.test_client(use_cookies=False)


def _catalogo(client, headers) -> dict[str, str]:
    sede = client.post("/ubicaciones", json={"nombre": "Sede", "tipo": "sede"}, headers=headers)
    sala = client.post(
        "/ubicaciones",
        json={"nombre": "Sala", "tipo": "sala", "padre_id": sede.get_json()["ubicacion"]["id"]},
        headers=headers,
    ).get_json()["ubicacion"]["id"]
    box = client.post(
        "/ubicaciones", json={"nombre": "Box", "tipo": "box", "padre_id": sala}, headers=headers
    ).get_json()["ubicacion"]["id"]
    cat = client.post("/categorias", json={"nombre": "Mobiliario"}, headers=headers)
    return {"sala": sala, "box": box, "cat": cat.get_json()["categoria"]["id"]}


def _alta(client, headers, catalogo, codigo, *, nombre=None, serial=None, box=False) -> str:
    activo_id = str(uuid.uuid4())
    response = client.post(
        "/activos",
        json={
            "id": activo_id,
            "codigo": codigo,
            "nombre": nombre or f"Activo {codigo}",
            "precio_compra": PRECIO,
            "categoria_id": catalogo["cat"],
            "ubicacion_id": catalogo["box" if box else "sala"],
            "serial": serial,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.get_json()
    return activo_id


@pytest.fixture(scope="module")
def datos(par_app) -> dict:
    client = par_app.test_client(use_cookies=False)
    cat_a = _catalogo(client, ADMIN)
    ids: dict[str, str] = {}
    codigos_a = [
        # Reglas y orden con ``codigo=123``.
        "000123",
        "0123",
        "A-0123",
        "1234",
        "X123Y",
        # ``codigo=000456`` encuentra «456».
        "456",
        # ``codigo=000``: «0» y «00» solo coincidirían por la regla de ceros.
        "0",
        "00",
        "000",
        "1000",
        # Tope de 5.
        *[f"TP{n}-77" for n in range(1, 8)],
        # ``_`` literal.
        "A_1",
        "AB1",
        # ``/`` es válido en un código y es el carácter de escape de ``autoescape``.
        "C/9",
        "C9",
        # El grupo de ceros va antes del largo (revisión de T13): con ``codigo=314``,
        # «0000000314» (ceros, largo 10) antes que «B314» (sufijo, largo 4).
        "0000000314",
        "B314",
        # El tope de 5 corta entre los dos grupos con ``codigo=88``.
        "088",
        "0088",
        "00088",
        "A88",
        "B88",
        "C88",
        # Cambio C2 (req. 34): la regla de ceros solo con texto de dígitos.
        "0A1",
        "A1",
        "135",
        "000135",
    ]
    for codigo in codigos_a:
        ids[codigo] = _alta(client, ADMIN, cat_a, codigo, box=codigo == "A-0123")
    # Serial y nombre no cuentan.
    ids["ZZZ"] = _alta(client, ADMIN, cat_a, "ZZZ", serial="555")
    ids["ZZY"] = _alta(client, ADMIN, cat_a, "ZZY", nombre="Silla 555")
    # «A-0123» dado de baja: aparece igual, marcado.
    baja = client.post(
        f"/activos/{ids['A-0123']}/baja",
        json={"motivo": "perdido"},
        headers={**ADMIN, "If-Match": "1"},
    )
    assert baja.status_code == 200, baja.get_json()

    cat_b = _catalogo(client, ADMIN_OTRO)
    ids_b = {codigo: _alta(client, ADMIN_OTRO, cat_b, codigo) for codigo in ("000123", "000789")}
    # Mismos nombres de ubicación que en A («Sede › Sala › Box»): no cruzan por el JOIN.
    ids_b["0314"] = _alta(client, ADMIN_OTRO, cat_b, "0314", box=True)
    ids_b["0A1"] = _alta(client, ADMIN_OTRO, cat_b, "0A1")
    return {"a": ids, "b": ids_b, "cat_a": cat_a, "cat_b": cat_b}


def parecidos(client, codigo, headers=ADMIN) -> list[dict]:
    response = client.get(RUTA, query_string={"codigo": codigo}, headers=headers)
    assert response.status_code == 200, response.get_json()
    cuerpo = response.get_json()
    assert set(cuerpo) == {"parecidos"}
    return cuerpo["parecidos"]


def codigos(client, codigo, headers=ADMIN) -> list[str]:
    return [fila["codigo"] for fila in parecidos(client, codigo, headers)]


@pytest.mark.parametrize("headers", [ADMIN, CONTADOR], ids=["admin", "contador"])
def test_zero_rule_first_then_suffix_shortest_first(client, datos, headers):
    """«0123» y «000123» por la regla de ceros (el más corto primero); «A-0123» por el
    sufijo. Ni «1234» ni «X123Y»."""
    assert codigos(client, "123", headers) == ["0123", "000123", "A-0123"]


def test_text_with_leading_zeros_finds_the_code_without_them(client, datos):
    assert codigos(client, "000456") == ["456"]


def test_only_zeros_does_not_apply_the_zero_rule(client, datos):
    """Con «000» solo vale el sufijo: «0» y «00» no salen aunque, sin ceros, también
    quedarían vacíos."""
    assert codigos(client, "000") == ["000", "1000"]


def test_at_most_five_alphabetical_within_the_group(client, datos):
    assert codigos(client, "77") == [f"TP{n}-77" for n in range(1, 6)]


def test_underscore_is_literal_not_a_wildcard(client, datos):
    assert codigos(client, "_1") == ["A_1"]


def test_slash_is_literal(client, datos):
    assert codigos(client, "/9") == ["C/9"]


def test_lowercase_text_is_normalized(client, datos):
    assert codigos(client, "a_1") == ["A_1"]


def test_serial_and_name_are_not_searched(client, datos):
    assert parecidos(client, "555") == []


def test_rows_carry_only_the_contract_keys_and_include_dado_de_baja(client, datos):
    filas = {fila["codigo"]: fila for fila in parecidos(client, "123")}
    for fila in filas.values():
        assert set(fila) == CLAVES
        assert set(fila["ubicacion"]) == {"id", "ruta"}
    baja = filas["A-0123"]
    assert baja["id"] == datos["a"]["A-0123"]
    assert baja["estado"] == "dado_de_baja"
    assert baja["nombre"] == "Activo A-0123"
    assert baja["ubicacion"]["ruta"] == "Sala › Box"
    assert filas["0123"]["estado"] == "activo"
    assert filas["0123"]["ubicacion"]["ruta"] == "Sala"


@pytest.mark.parametrize("headers", [ADMIN, CONTADOR], ids=["admin", "contador"])
def test_no_role_receives_a_price(client, datos, headers):
    for texto in ("123", "77", "000", "_1"):
        response = client.get(RUTA, query_string={"codigo": texto}, headers=headers)
        assert response.status_code == 200
        assert response.get_json()["parecidos"]
        cuerpo = response.get_data(as_text=True)
        assert "precio" not in cuerpo
        assert "4321" not in cuerpo
        assert "serial" not in cuerpo


@pytest.mark.parametrize("headers", [ADMIN, CONTADOR], ids=["admin", "contador"])
def test_other_tenant_is_invisible(client, datos, headers):
    ajenos = set(datos["b"].values())
    filas = parecidos(client, "123", headers)
    assert not ajenos & {fila["id"] for fila in filas}
    assert parecidos(client, "789", headers) == []


@pytest.mark.parametrize("headers", [ADMIN_OTRO, CONTADOR_OTRO], ids=["admin", "contador"])
def test_other_tenant_sees_only_its_own(client, datos, headers):
    filas = parecidos(client, "123", headers)
    assert [(f["id"], f["codigo"]) for f in filas] == [(datos["b"]["000123"], "000123")]
    assert codigos(client, "789", headers) == ["000789"]


@pytest.mark.parametrize("texto", ["con espacio", "ÁB12", "", "x" * 41, None])
def test_invalid_text_is_400_codigo_invalido(client, datos, texto):
    query = {} if texto is None else {"codigo": texto}
    response = client.get(RUTA, query_string=query, headers=CONTADOR)
    assert response.status_code == 400
    cuerpo = response.get_json()
    assert cuerpo["error"]["code"] == "codigo_invalido"
    assert "parecidos" not in cuerpo


def test_without_token_is_401(client, datos):
    response = client.get(RUTA, query_string={"codigo": "123"})
    assert response.status_code == 401


def test_route_is_not_captured_by_other_activos_routes(par_app, client, datos):
    """``/activos/codigos-parecidos`` no lo toma ``/activos/<uuid:id>`` ni otra ruta."""
    adapter = par_app.url_map.bind("localhost")
    endpoint, _ = adapter.match("/activos/codigos-parecidos", method="GET")
    assert endpoint == "activos.codigos_parecidos"
    response = client.get(RUTA, query_string={"codigo": "123"}, headers=ADMIN)
    assert response.status_code == 200
    assert "activo" not in response.get_json()


def test_query_carries_the_central_tenant_filter(par_app, datos):
    """Una sola consulta, con el filtro central por tenant sobre ``activo`` y las dos
    ``ubicacion`` (además de RLS), sin precio ni serial en lo que se lee."""
    engine = par_app.extensions["assetcontrol.db"].engine
    sentencias: list[str] = []

    def oye(conn, cursor, statement, parameters, context, executemany) -> None:
        sentencias.append(statement)

    event.listen(engine, "before_cursor_execute", oye)
    try:
        with par_app.app_context():
            with tenant_session(TENANT_A) as session:
                filas = activos_service.codigos_parecidos(session, "123")
    finally:
        event.remove(engine, "before_cursor_execute", oye)
    assert [f["codigo"] for f in filas] == ["0123", "000123", "A-0123"]
    consultas = [s for s in sentencias if "FROM activo" in s]
    assert len(consultas) == 1
    consulta = consultas[0]
    assert consulta.count("tenant_id") == 3
    assert "precio_compra" not in consulta
    assert "serial" not in consulta


# --- Pruebas pedidas en la revisión de T13 ---------------------------------------------


def test_zero_group_goes_before_length(client, datos):
    """Reviewer: el grupo manda sobre el largo. «0000000314» (regla de ceros, largo 10)
    sale antes que «B314» (sufijo, largo 4)."""
    assert codigos(client, "314") == ["0000000314", "B314"]


def test_limit_of_five_cuts_between_the_two_groups(client, datos):
    """Reviewer (opcional): los tres de la regla de ceros y solo dos del sufijo; «A88»
    (largo 3) no adelanta a «00088» (largo 5)."""
    assert codigos(client, "88") == ["088", "0088", "00088", "A88", "B88"]


def test_req_33_suggestion_does_not_block_creating_the_code(client, datos):
    """Domain-guardian (req. 33): «123» y «000123» son códigos distintos. Tras ver los
    parecidos de un código, crearlo sigue dando 201 y cada código resuelve a su activo."""
    previo = _alta(client, ADMIN, datos["cat_a"], "000642")
    assert [(f["id"], f["codigo"]) for f in parecidos(client, "642")] == [(previo, "000642")]
    nuevo = _alta(client, ADMIN, datos["cat_a"], "642")
    assert nuevo != previo
    for codigo, esperado in (("642", nuevo), ("000642", previo)):
        response = client.get("/activos/por-codigo", query_string={"codigo": codigo}, headers=ADMIN)
        assert response.status_code == 200
        assert response.get_json()["activo"]["id"] == esperado


@pytest.mark.parametrize("headers", [ADMIN, CONTADOR], ids=["admin", "contador"])
def test_same_location_names_in_other_tenant_do_not_cross(client, datos, headers):
    """Security-reviewer (opcional): B tiene «Sede › Sala › Box» con los mismos nombres
    que A y un «0314» en su Box; A no lo ve ni recibe ubicaciones de B (JOIN y padre)."""
    filas = parecidos(client, "314", headers)
    assert [f["codigo"] for f in filas] == ["0000000314", "B314"]
    assert datos["b"]["0314"] not in {f["id"] for f in filas}
    propias = {datos["cat_a"]["sala"], datos["cat_a"]["box"]}
    assert {f["ubicacion"]["id"] for f in filas} <= propias
    assert {f["ubicacion"]["ruta"] for f in filas} == {"Sala"}


@pytest.mark.parametrize("headers", [ADMIN_OTRO, CONTADOR_OTRO], ids=["admin", "contador"])
def test_other_tenant_location_path_uses_its_own_parent(client, datos, headers):
    filas = parecidos(client, "314", headers)
    assert [(f["id"], f["codigo"]) for f in filas] == [(datos["b"]["0314"], "0314")]
    assert filas[0]["ubicacion"] == {"id": datos["cat_b"]["box"], "ruta": "Sala › Box"}


def test_platform_token_is_401(client, datos):
    """Security-reviewer (opcional): un token de la consola (``typ=plataforma``) no sirve
    aquí, ni el legítimo ni uno firmado con la clave de plataforma que imite a un admin."""
    legitimo = plat_bearer(plat_token(nuevo_dev(), uuid.uuid4()))
    imitado = plat_bearer(forged_platform({**base_claims(ADMIN_A, TENANT_A), "typ": "plataforma"}))
    for headers in (legitimo, imitado):
        response = client.get(RUTA, query_string={"codigo": "123"}, headers=headers)
        assert response.status_code == 401
        assert response.get_json()["error"]["code"] == "no_autenticado"
        assert "parecidos" not in response.get_json()


# --- Cambio C2, T16 (req. 34): regla de ceros solo con texto de dígitos ----------------


@pytest.mark.parametrize("headers", [ADMIN, CONTADOR], ids=["admin", "contador"])
def test_alphanumeric_text_does_not_apply_the_zero_rule(client, datos, headers):
    """«0A1» ya no encuentra «A1»: la regla de ceros no aplica y «A1» no termina en
    «0A1». Solo sale «0A1» del propio tenant."""
    filas = parecidos(client, "0A1", headers)
    assert [(f["id"], f["codigo"]) for f in filas] == [(datos["a"]["0A1"], "0A1")]


@pytest.mark.parametrize("headers", [ADMIN, CONTADOR], ids=["admin", "contador"])
def test_alphanumeric_text_still_finds_by_suffix(client, datos, headers):
    """«A1» sigue encontrando «0A1», pero por «termina en» (el más corto primero)."""
    filas = parecidos(client, "A1", headers)
    assert [(f["id"], f["codigo"]) for f in filas] == [
        (datos["a"]["A1"], "A1"),
        (datos["a"]["0A1"], "0A1"),
    ]


def test_numeric_text_does_not_find_alphanumeric_codes(client, datos):
    """«123» no encuentra «0A1» ni «A1» (ni por ceros ni por sufijo)."""
    resultado = codigos(client, "123")
    assert "0A1" not in resultado
    assert "A1" not in resultado
    assert resultado == ["0123", "000123", "A-0123"]


def test_numeric_zero_rule_still_works_both_ways(client, datos):
    """«000135» y «135» siguen emparejándose en los dos sentidos (grupo de ceros, el más
    corto primero)."""
    assert codigos(client, "135") == ["135", "000135"]
    assert codigos(client, "000135") == ["135", "000135"]
    assert codigos(client, "000456") == ["456"]


def test_only_zeros_still_skips_the_zero_rule_after_c2(client, datos):
    assert codigos(client, "000") == ["000", "1000"]
    assert codigos(client, "0") == ["0", "00", "000", "1000"]


@pytest.mark.parametrize("headers", [ADMIN, CONTADOR], ids=["admin", "contador"])
def test_other_tenant_0a1_is_invisible(client, datos, headers):
    """El «0A1» y el «000123» del tenant B no aparecen para A, ni admin ni contador."""
    ajenos = set(datos["b"].values())
    for texto in ("0A1", "A1", "123", "000123"):
        filas = parecidos(client, texto, headers)
        assert not ajenos & {f["id"] for f in filas}
        cuerpo = client.get(RUTA, query_string={"codigo": texto}, headers=headers)
        assert "precio" not in cuerpo.get_data(as_text=True)


@pytest.mark.parametrize("headers", [ADMIN_OTRO, CONTADOR_OTRO], ids=["admin", "contador"])
def test_other_tenant_sees_only_its_own_0a1(client, datos, headers):
    assert [(f["id"], f["codigo"]) for f in parecidos(client, "0A1", headers)] == [
        (datos["b"]["0A1"], "0A1")
    ]
    assert [(f["id"], f["codigo"]) for f in parecidos(client, "A1", headers)] == [
        (datos["b"]["0A1"], "0A1")
    ]
