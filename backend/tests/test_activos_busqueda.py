"""Búsqueda, sugerencias y precio por rol (spec 004, T5; R5, R10, A2; plan.md §4).

- ``GET /activos``: por código, nombre o serial (sin distinguir mayúsculas), filtro por
  estado, 25 por página, lo más reciente primero; otro tenant invisible.
- ``GET /activos/sugerencias``: valores ya registrados de nombre, marca, modelo o
  subtipo, los más usados primero, hasta 8; nunca precio.
- **Ninguna respuesta al contador trae precio** (recorre todos los endpoints de
  activos con el contador).
- Spec 021, T1: la página es un ``COUNT`` y una consulta con ``JOIN``. Los ``SELECT``
  de ``activo``, ``categoria`` y ``ubicacion`` no crecen con las filas. La ruta de un
  box sigue siendo «Sala › Box» y el precio solo va en la respuesta del admin.
- Spec 021, T2: ``categoria_id``, ``orden`` (``codigo`` | ``nombre`` | ``precio``) y
  ``dir``. Sin ``orden``, lo más reciente primero aunque ``dir`` sea inválido. El
  desempate es ``id`` ascendente. El contador con ``orden=precio`` recibe ``400`` sin
  claves de precio. Un UUID de categoría ajeno o vacío es página vacía.
"""

import re
import uuid
from collections.abc import Iterator
from decimal import Decimal
from functools import cmp_to_key

import pytest
from acceso_db import (
    ADMIN_A,
    ADMIN_B,
    CONTADOR_A,
    TENANT_A,
    TENANT_B,
    AccesoDb,
    bearer,
    dispose,
    make_app,
    temporary_acceso_db,
)
from flask import Flask
from sqlalchemy import event

from app.activos import service as activos_service
from app.db import tenant_session

ADMIN = bearer(ADMIN_A, TENANT_A)
CONTADOR = bearer(CONTADOR_A, TENANT_A, rol="contador")
ADMIN_OTRO = bearer(ADMIN_B, TENANT_B)

NOMBRES = ["Silla ergonómica"] * 3 + ["Silla de espera"] * 2 + ["Monitor 24"] + ["Autoclave 18 L"]


@pytest.fixture(scope="module")
def bus_db(database_residue_guard) -> Iterator[AccesoDb]:
    yield from temporary_acceso_db("activos_busqueda")


@pytest.fixture(scope="module")
def bus_app(bus_db) -> Iterator[Flask]:
    flask_app = make_app(bus_db)
    yield flask_app
    dispose(flask_app)


@pytest.fixture
def client(bus_app):
    return bus_app.test_client(use_cookies=False)


def _catalogo(client, headers) -> tuple[str, str]:
    sede = client.post("/ubicaciones", json={"nombre": "Sede", "tipo": "sede"}, headers=headers)
    sala = client.post(
        "/ubicaciones",
        json={"nombre": "Sala", "tipo": "sala", "padre_id": sede.get_json()["ubicacion"]["id"]},
        headers=headers,
    )
    cat = client.post("/categorias", json={"nombre": "Mobiliario"}, headers=headers)
    return sala.get_json()["ubicacion"]["id"], cat.get_json()["categoria"]["id"]


@pytest.fixture(scope="module")
def datos(bus_app) -> dict:
    client = bus_app.test_client(use_cookies=False)
    sala, cat = _catalogo(client, ADMIN)
    creados = []
    for indice, nombre in enumerate(NOMBRES):
        payload = {
            "id": str(uuid.uuid4()),
            "codigo": f"BUS-{indice:04d}",
            "nombre": nombre,
            "precio_compra": f"{1000 + indice}.00",
            "categoria_id": cat,
            "ubicacion_id": sala,
            "marca": "Rimax" if nombre.startswith("Silla") else None,
            "serial": f"SER_{indice}%" if indice == 6 else None,
        }
        response = client.post("/activos", json=payload, headers=ADMIN)
        assert response.status_code == 201, response.get_json()
        creados.append(payload)
    for indice in range(30):
        client.post(
            "/activos",
            json={
                "id": str(uuid.uuid4()),
                "codigo": f"LOTE-{indice:04d}",
                "nombre": "Archivador",
                "precio_compra": "10.00",
                "categoria_id": cat,
                "ubicacion_id": sala,
            },
            headers=ADMIN,
        )
    sala_b, cat_b = _catalogo(client, ADMIN_OTRO)
    client.post(
        "/activos",
        json={
            "id": str(uuid.uuid4()),
            "codigo": "BUS-B",
            "nombre": "Silla ergonómica",
            "precio_compra": "1.00",
            "categoria_id": cat_b,
            "ubicacion_id": sala_b,
        },
        headers=ADMIN_OTRO,
    )
    return {"creados": creados, "sala": sala, "cat": cat}


def buscar(client, headers=ADMIN, **params):
    response = client.get("/activos", query_string=params, headers=headers)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def tiene_precio(valor) -> bool:
    if isinstance(valor, dict):
        return any("precio" in k or tiene_precio(v) for k, v in valor.items())
    if isinstance(valor, list):
        return any(tiene_precio(v) for v in valor)
    return False


def test_search_by_code_name_or_serial(client, datos):
    assert [a["codigo"] for a in buscar(client, q="bus-0006")["activos"]] == ["BUS-0006"]
    assert {a["codigo"] for a in buscar(client, q="SILLA")["activos"]} == {
        f"BUS-000{i}" for i in range(5)
    }
    # % y _ se buscan literalmente (no son comodines).
    assert [a["codigo"] for a in buscar(client, q="ser_6%")["activos"]] == ["BUS-0006"]
    assert buscar(client, q="ser%")["total"] == 0


def test_pagination_and_order(client, datos):
    primera = buscar(client)
    assert primera["total"] == len(NOMBRES) + 30
    assert primera["por_pagina"] == 25 and primera["pagina"] == 1
    assert len(primera["activos"]) == 25
    assert primera["activos"][0]["codigo"] == "LOTE-0029"  # lo más reciente primero
    segunda = buscar(client, pagina=2)
    assert len(segunda["activos"]) == len(NOMBRES) + 30 - 25
    assert not {a["id"] for a in primera["activos"]} & {a["id"] for a in segunda["activos"]}


def test_state_filter(client, datos):
    assert buscar(client, estado="activo")["total"] == len(NOMBRES) + 30
    assert buscar(client, estado="dado_de_baja")["total"] == 0


@pytest.mark.parametrize(
    "params",
    [{"estado": "otro"}, {"pagina": "0"}, {"pagina": "x"}, {"q": "x" * 121}],
)
def test_invalid_search_params_are_400(client, datos, params):
    response = client.get("/activos", query_string=params, headers=ADMIN)
    assert response.status_code == 400


def test_other_tenant_is_invisible(client, datos):
    assert "BUS-B" not in {a["codigo"] for a in buscar(client, q="silla")["activos"]}
    assert buscar(client, ADMIN_OTRO, q="silla")["total"] == 1


def test_suggestions_most_used_first(client, datos):
    response = client.get("/activos/sugerencias?campo=nombre&q=sil", headers=CONTADOR)
    assert response.status_code == 200
    assert response.get_json() == {"valores": ["Silla ergonómica", "Silla de espera"]}
    marcas = client.get("/activos/sugerencias?campo=marca", headers=ADMIN).get_json()["valores"]
    assert marcas == ["Rimax"]


@pytest.mark.parametrize("campo", ["precio_compra", "codigo", "", None])
def test_suggestions_only_for_allowed_fields(client, datos, campo):
    params = {"q": "a"} | ({"campo": campo} if campo is not None else {})
    response = client.get("/activos/sugerencias", query_string=params, headers=ADMIN)
    assert response.status_code == 400


def test_admin_sees_prices_in_the_list(client, datos):
    activo = buscar(client, q="BUS-0000")["activos"][0]
    assert activo["precio_compra"] == "1000.00"


def test_no_response_to_the_contador_has_a_price(client, datos):
    """A2/R5: recorre todas las lecturas y escrituras de activos con el contador."""
    origen = datos["creados"][0]
    nuevo = {
        "id": str(uuid.uuid4()),
        "codigo": f"CNT-{uuid.uuid4().hex[:6]}",
        "nombre": "Alta del contador",
        "precio_compra": "5.00",
        "categoria_id": datos["cat"],
        "ubicacion_id": datos["sala"],
    }
    respuestas = [
        client.get("/activos", headers=CONTADOR),
        client.get("/activos", query_string={"q": "silla", "pagina": 1}, headers=CONTADOR),
        client.get(f"/activos/{origen['id']}", headers=CONTADOR),
        client.get(
            "/activos/por-codigo", query_string={"codigo": origen["codigo"]}, headers=CONTADOR
        ),
        client.post("/activos", json=nuevo, headers=CONTADOR),
        client.post("/activos", json=nuevo, headers=CONTADOR),
        client.post(
            "/activos",
            json={
                "id": str(uuid.uuid4()),
                "codigo": f"CPY-{uuid.uuid4().hex[:6]}",
                "copiar_de": origen["id"],
            },
            headers=CONTADOR,
        ),
        client.post("/activos", json={**nuevo, "id": str(uuid.uuid4())}, headers=CONTADOR),  # 409
    ]
    respuestas += [
        client.get("/activos/sugerencias", query_string={"campo": c, "q": ""}, headers=CONTADOR)
        for c in ("nombre", "marca", "modelo", "subtipo")
    ]
    for response in respuestas:
        assert response.status_code < 500
        assert not tiene_precio(response.get_json()), response.get_json()
        assert "1000.00" not in response.get_data(as_text=True)


# --- Spec 021, T1: una consulta por página ----------------------------------------------

_TABLA_LISTA = re.compile(r"\b(activo|categoria|ubicacion)\b", re.IGNORECASE)


def _selects_de_lista(sentencias: list[str]) -> list[str]:
    """``SELECT`` que tocan activo, categoría o ubicación.

    El ``select set_config(...)`` con el que la sesión fija el tenant no cuenta, ni
    ningún otro ``SET``.
    """
    vistos = []
    for cruda in sentencias:
        texto = " ".join(str(cruda).split())
        bajo = texto.lower()
        if not bajo.startswith("select") or "set_config" in bajo:
            continue
        if _TABLA_LISTA.search(texto):
            vistos.append(texto)
    return vistos


def _forma_de_pagina(selects: list[str]) -> tuple[int, int]:
    """(consultas solo de ``activo``, consultas que unen categoría y ubicación)."""
    solo_activo = 0
    con_join = 0
    for texto in selects:
        bajo = texto.lower()
        tiene_categoria = re.search(r"\bcategoria\b", bajo) is not None
        tiene_ubicacion = re.search(r"\bubicacion\b", bajo) is not None
        if tiene_categoria and tiene_ubicacion and " join " in bajo:
            con_join += 1
        elif not tiene_categoria and not tiene_ubicacion:
            solo_activo += 1
    return solo_activo, con_join


def _buscar_y_selects(flask_app: Flask, **kwargs) -> tuple[activos_service.Pagina, list[str]]:
    """Llama a ``buscar`` con un listener y devuelve la página y esos ``SELECT``."""
    engine = flask_app.extensions["assetcontrol.db"].engine
    crudas: list[str] = []

    def oye(conn, cursor, statement, parameters, context, executemany) -> None:
        crudas.append(statement)

    event.listen(engine, "before_cursor_execute", oye)
    try:
        with flask_app.app_context():
            with tenant_session(TENANT_A) as session:
                pagina = activos_service.buscar(
                    session,
                    q=kwargs.get("q"),
                    estado=kwargs.get("estado"),
                    pagina=kwargs.get("pagina", 1),
                    con_precio=kwargs.get("con_precio", True),
                    ubicacion_id=kwargs.get("ubicacion_id"),
                    categoria_id=kwargs.get("categoria_id"),
                    orden=kwargs.get("orden"),
                    dir=kwargs.get("dir"),
                )
    finally:
        event.remove(engine, "before_cursor_execute", oye)
    return pagina, _selects_de_lista(crudas)


def _alta_sqlp(client, sede_id: str, indice: int) -> None:
    """Una fila con categoría y sala propias, para que ``session.get`` no se reutilice."""
    sala = client.post(
        "/ubicaciones",
        json={"nombre": f"Sala SQLP {indice}", "tipo": "sala", "padre_id": sede_id},
        headers=ADMIN,
    )
    assert sala.status_code == 201, sala.get_json()
    categoria = client.post("/categorias", json={"nombre": f"Cat SQLP {indice}"}, headers=ADMIN)
    assert categoria.status_code == 201, categoria.get_json()
    alta = client.post(
        "/activos",
        json={
            "id": str(uuid.uuid4()),
            "codigo": f"SQLP-{indice:04d}",
            "nombre": f"Pieza SQLP {indice}",
            "precio_compra": "10.00",
            "categoria_id": categoria.get_json()["categoria"]["id"],
            "ubicacion_id": sala.get_json()["ubicacion"]["id"],
        },
        headers=ADMIN,
    )
    assert alta.status_code == 201, alta.get_json()


def test_list_page_selects_do_not_grow_from_one_row_to_twenty_five(client, bus_app):
    """1 fila y 25 emiten los mismos SELECT de activo, categoria y ubicacion.

    Son el ``COUNT`` (sin los joins de presentación) y la página. Si ``buscar``
    hiciera un ``session.get`` por activo, la de 25 sumaría sentencias.
    """
    sede = client.post("/ubicaciones", json={"nombre": "Sede SQLP", "tipo": "sede"}, headers=ADMIN)
    assert sede.status_code == 201, sede.get_json()
    sede_id = sede.get_json()["ubicacion"]["id"]
    _alta_sqlp(client, sede_id, 0)
    una, selects_una = _buscar_y_selects(bus_app, q="SQLP")
    for indice in range(1, 25):
        _alta_sqlp(client, sede_id, indice)
    veinticinco, selects_veinticinco = _buscar_y_selects(bus_app, q="SQLP")

    assert len(una.activos) == 1
    assert len(veinticinco.activos) == 25
    assert selects_una == selects_veinticinco, (
        "los SELECT de activo, categoria y ubicacion crecen con las filas: "
        f"{len(selects_una)} con 1, {len(selects_veinticinco)} con 25"
    )
    assert len(selects_una) == 2
    assert _forma_de_pagina(selects_una) == (1, 1)


def test_list_box_route_and_keys_match_the_ficha(client, datos):
    """La ruta del box en la lista es «Sala › Box» y las claves son las de la ficha.

    El precio solo está en la del admin. Una sala con padre no antepone la sede:
    la ruta es el nombre, igual que ``_ruta``.
    """
    box = client.post(
        "/ubicaciones",
        json={"nombre": "Box", "tipo": "box", "padre_id": datos["sala"]},
        headers=ADMIN,
    )
    assert box.status_code == 201, box.get_json()
    codigo = f"BOX-{uuid.uuid4().hex[:8]}".upper()
    alta = client.post(
        "/activos",
        json={
            "id": str(uuid.uuid4()),
            "codigo": codigo,
            "nombre": "Lámpara del box",
            "precio_compra": "2500.50",
            "categoria_id": datos["cat"],
            "ubicacion_id": box.get_json()["ubicacion"]["id"],
            "marca": "NSK",
            "serial": "BX-1",
        },
        headers=ADMIN,
    )
    assert alta.status_code == 201, alta.get_json()
    activo_id = alta.get_json()["activo"]["id"]

    def sin_foto(cuerpo: dict) -> dict:
        """Lo que solo trae la ficha: la foto y, al admin, la depreciación (spec 028)."""
        return {k: v for k, v in cuerpo.items() if k not in ("foto", "depreciacion")}

    ficha_admin = client.get(f"/activos/{activo_id}", headers=ADMIN)
    ficha_contador = client.get(f"/activos/{activo_id}", headers=CONTADOR)
    assert ficha_admin.status_code == 200
    assert ficha_contador.status_code == 200
    admin = buscar(client, q=codigo)["activos"][0]
    contador = buscar(client, CONTADOR, q=codigo)["activos"][0]

    assert admin["ubicacion"]["ruta"] == "Sala › Box"
    assert admin == sin_foto(ficha_admin.get_json()["activo"])
    assert "precio_compra" in admin
    assert contador == sin_foto(ficha_contador.get_json()["activo"])
    assert "precio_compra" not in contador
    assert set(contador) == set(admin) - {"precio_compra", "vida_util_anios"}

    sala = buscar(client, q="LOTE-0000")["activos"][0]
    assert sala["ubicacion"]["nombre"] == "Sala"
    assert sala["ubicacion"]["ruta"] == "Sala"


# --- Spec 021, T2: categoría, orden y el mismo criterio en la lista -----------------------


def _ordenado(filas: list[dict], clave, *, descendente: bool) -> list[dict]:
    """Ordena por ``clave`` y desempata por ``id`` ascendente, también en desc."""

    def comparar(a: dict, b: dict) -> int:
        va, vb = clave(a), clave(b)
        if va != vb:
            mayor = vb if descendente else va
            menor = va if descendente else vb
            return (mayor > menor) - (mayor < menor)
        return (a["id"] > b["id"]) - (a["id"] < b["id"])

    return sorted(filas, key=cmp_to_key(comparar))


def _paginas(client, headers=ADMIN, **params) -> list[list[dict]]:
    """Todas las páginas, sin ids repetidos y sin perder filas respecto del total."""
    paginas: list[list[dict]] = []
    numero = 1
    total = None
    while numero <= 10:
        cuerpo = buscar(client, headers, pagina=numero, **params)
        if total is None:
            total = cuerpo["total"]
        else:
            assert cuerpo["total"] == total
        paginas.append(cuerpo["activos"])
        if numero * cuerpo["por_pagina"] >= cuerpo["total"]:
            break
        numero += 1
    else:
        raise AssertionError("demasiadas páginas")
    planos = [a["id"] for pagina in paginas for a in pagina]
    assert len(planos) == total
    assert len(planos) == len(set(planos))
    if total > cuerpo["por_pagina"]:
        assert len(paginas) >= 2
        assert len(paginas[0]) == cuerpo["por_pagina"]
        assert not (set(planos[: cuerpo["por_pagina"]]) & set(planos[cuerpo["por_pagina"] :]))
    return paginas


def _alta_orden(client, datos, *, id_, codigo, nombre, precio) -> dict:
    response = client.post(
        "/activos",
        json={
            "id": str(id_),
            "codigo": codigo,
            "nombre": nombre,
            "precio_compra": precio,
            "categoria_id": datos["cat"],
            "ubicacion_id": datos["sala"],
        },
        headers=ADMIN,
    )
    assert response.status_code == 201, response.get_json()
    return {"id": str(id_), "codigo": codigo, "nombre": nombre, "precio": Decimal(precio)}


def _lote(client, datos, filas: list[tuple[str, str]], prefijo: str) -> list[dict]:
    """Crea las filas de menor ``id`` a mayor (y de más antigua a más reciente)."""
    ids = sorted(uuid.uuid4() for _ in range(len(filas)))
    return [
        _alta_orden(
            client,
            datos,
            id_=id_,
            codigo=f"{prefijo}-{indice:04d}",
            nombre=nombre,
            precio=precio,
        )
        for indice, (id_, (nombre, precio)) in enumerate(zip(ids, filas, strict=True), start=1)
    ]


def _assert_orden(client, filas: list[dict], clave, *, token: str, orden: str) -> None:
    assert len(filas) > activos_service.POR_PAGINA
    for descendente, direccion in ((False, "asc"), (True, "desc")):
        esperados = [f["id"] for f in _ordenado(filas, clave, descendente=descendente)]
        params = {"q": token, "orden": orden, "dir": direccion}
        paginas = _paginas(client, **params)
        obtenidos = [a["id"] for pagina in paginas for a in pagina]
        assert obtenidos == esperados, direccion
        assert [a["id"] for a in paginas[0]] == esperados[: activos_service.POR_PAGINA]
        assert [a["id"] for a in paginas[1]] == esperados[
            activos_service.POR_PAGINA : activos_service.POR_PAGINA * 2
        ]
    sin_dir = [a["id"] for pagina in _paginas(client, q=token, orden=orden) for a in pagina]
    asc = [f["id"] for f in _ordenado(filas, clave, descendente=False)]
    assert sin_dir == asc


def test_dir_without_orden_keeps_most_recent_first(client, datos):
    """Sin ``orden``, ``dir`` (aunque sea inválido) no cambia lo más reciente primero."""
    base = buscar(client)
    recientes = base["activos"]
    assert recientes
    for anterior, siguiente in zip(recientes, recientes[1:], strict=False):
        if anterior["creado_en"] == siguiente["creado_en"]:
            assert anterior["id"] < siguiente["id"]
        else:
            assert anterior["creado_en"] > siguiente["creado_en"]
    ids = [a["id"] for a in recientes]
    ids_pagina_2 = [a["id"] for a in buscar(client, pagina=2)["activos"]]
    assert ids_pagina_2
    assert not (set(ids) & set(ids_pagina_2))
    for direccion in ("arriba", "asc", "desc", ""):
        assert [a["id"] for a in buscar(client, dir=direccion)["activos"]] == ids
        assert [a["id"] for a in buscar(client, dir=direccion, pagina=2)["activos"]] == ids_pagina_2


@pytest.mark.parametrize(
    "params",
    [
        {"orden": ""},
        {"orden": "estado"},
        {"orden": "codigo", "dir": "arriba"},
        {"orden": "nombre", "dir": ""},
        {"orden": "precio", "dir": "ASC"},
    ],
)
def test_invalid_orden_or_dir_is_400(client, datos, params):
    response = client.get("/activos", query_string=params, headers=ADMIN)
    assert response.status_code == 400
    cuerpo = response.get_json()
    assert cuerpo["error"]["code"] == "solicitud_invalida"
    assert "activos" not in cuerpo


def test_order_by_codigo_uses_sticker_text(client, datos):
    """El código se ordena como texto del sticker, no como número. Sin ``dir`` es asc."""
    especificacion = ["T2C-A", "T2C-9", "T2C-10", "T2C-2"]
    for codigo in especificacion:
        _alta_orden(
            client,
            datos,
            id_=uuid.uuid4(),
            codigo=codigo,
            nombre=f"Codigo {codigo}",
            precio="10.00",
        )
    asc = ["T2C-10", "T2C-2", "T2C-9", "T2C-A"]
    desc = ["T2C-A", "T2C-9", "T2C-2", "T2C-10"]

    def codigos(**params) -> list[str]:
        pagina = buscar(client, q="T2C-", orden="codigo", **params)
        return [a["codigo"] for a in pagina["activos"]]

    assert codigos(dir="asc") == asc
    assert codigos() == asc
    assert codigos(dir="desc") == desc
    reciente = list(reversed(especificacion))
    assert reciente != asc
    assert reciente != desc


def test_order_by_lower_name_breaks_ties_by_id_across_pages(client, datos):
    """``lower(nombre)``: mayúsculas mezcladas empatan y el ``id`` ascendente no se invierte."""
    token = "t2nombre"
    variantes = ("mango t2nombre", "Mango t2nombre", "MANGO t2nombre")
    filas_spec = [
        ("apple t2nombre", "10.00"),
        ("Apple t2nombre", "10.00"),
        ("BANANA t2nombre", "10.00"),
    ]
    filas_spec += [(variantes[i % 3], "10.00") for i in range(activos_service.POR_PAGINA)]
    filas_spec.append(("Zebra t2nombre", "10.00"))
    filas = _lote(client, datos, filas_spec, "T2N")
    _assert_orden(client, filas, lambda fila: fila["nombre"].lower(), token=token, orden="nombre")
    # Caso sensible pondría «Apple» (id mayor) antes que «apple».
    asc = [a["codigo"] for a in buscar(client, q=token, orden="nombre", dir="asc")["activos"]]
    assert asc[0] == filas[0]["codigo"]
    assert asc[1] == filas[1]["codigo"]


def test_order_by_price_puts_zero_first_and_breaks_ties_by_id(client, datos):
    """0 primero en asc; 100 antes que 99 (numérico). El empate de precio lo rompe el id."""
    token = "t2precio"
    filas_spec = [("Cero t2precio", "0.00")]
    filas_spec += [("Diez t2precio", "10.00") for _ in range(activos_service.POR_PAGINA)]
    filas_spec += [("Noventa t2precio", "99.00"), ("Cien t2precio", "100.00")]
    filas = _lote(client, datos, filas_spec, "T2P")
    _assert_orden(client, filas, lambda fila: fila["precio"], token=token, orden="precio")
    cuerpo = buscar(client, q=token, orden="precio", dir="asc")
    primero = cuerpo["activos"][0]
    assert primero["precio_compra"] == "0.00"
    assert type(primero["precio_compra"]) is str
    for activo in cuerpo["activos"]:
        precio = activo["precio_compra"]
        assert type(precio) is str
        assert precio == f"{Decimal(precio):.2f}"
    desc = buscar(client, q=token, orden="precio", dir="desc")["activos"]
    assert desc[0]["precio_compra"] == "100.00"
    assert desc[1]["precio_compra"] == "99.00"
    assert type(desc[0]["precio_compra"]) is str


def test_contador_orden_precio_is_400_without_price_keys(client, datos):
    """Se recorren las claves del cuerpo: ninguna contiene «precio»."""
    for params in (
        {"orden": "precio"},
        {"orden": "precio", "dir": "asc"},
        {"orden": "precio", "dir": "desc"},
    ):
        response = client.get("/activos", query_string=params, headers=CONTADOR)
        assert response.status_code == 400
        cuerpo = response.get_json()
        assert cuerpo["error"]["code"] == "solicitud_invalida"
        assert "activos" not in cuerpo
        assert not tiene_precio(cuerpo), cuerpo


def test_contador_precio_order_is_rejected_before_query(bus_app):
    engine = bus_app.extensions["assetcontrol.db"].engine
    crudas: list[str] = []

    def oye(conn, cursor, statement, parameters, context, executemany) -> None:
        crudas.append(statement)

    event.listen(engine, "before_cursor_execute", oye)
    try:
        with bus_app.app_context(), pytest.raises(activos_service.ErrorActivo) as exc:
            with tenant_session(TENANT_A) as session:
                activos_service.buscar(
                    session,
                    q=None,
                    estado=None,
                    pagina=1,
                    con_precio=False,
                    orden="precio",
                    dir="desc",
                )
    finally:
        event.remove(engine, "before_cursor_execute", oye)
    assert exc.value.status == 400
    assert exc.value.code == "solicitud_invalida"
    assert "precio" not in exc.value.message.lower()
    assert not any("activo" in sentencia.lower() for sentencia in crudas)


@pytest.mark.parametrize("orden", ["codigo", "nombre"])
def test_contador_orders_by_codigo_or_nombre_without_price(client, datos, orden):
    cuerpo = buscar(client, CONTADOR, orden=orden, q="silla")
    assert cuerpo["activos"]
    assert cuerpo["total"] >= 1
    assert not tiene_precio(cuerpo), cuerpo
    for activo in cuerpo["activos"]:
        assert "precio_compra" not in activo


def test_categoria_id_filters_both_roles_and_hides_other_tenants(client, datos):
    otra = client.post("/categorias", json={"nombre": "Equipos T2"}, headers=ADMIN)
    assert otra.status_code == 201, otra.get_json()
    cat = otra.get_json()["categoria"]["id"]
    codigo = f"T2K-{uuid.uuid4().hex[:8]}".upper()
    alta = client.post(
        "/activos",
        json={
            "id": str(uuid.uuid4()),
            "codigo": codigo,
            "nombre": "Pieza de equipos T2",
            "precio_compra": "15.00",
            "categoria_id": cat,
            "ubicacion_id": datos["sala"],
        },
        headers=ADMIN,
    )
    assert alta.status_code == 201, alta.get_json()

    for headers in (ADMIN, CONTADOR):
        pagina = buscar(client, headers, categoria_id=cat)
        assert pagina["total"] == 1
        assert [a["codigo"] for a in pagina["activos"]] == [codigo]
        if headers == CONTADOR:
            assert "precio_compra" not in pagina["activos"][0]
            assert not tiene_precio(pagina)

    assert buscar(client, categoria_id=datos["cat"], q=codigo)["total"] == 0

    ajenas = client.get("/categorias", headers=ADMIN_OTRO)
    assert ajenas.status_code == 200, ajenas.get_json()
    cat_b = ajenas.get_json()["categorias"][0]["id"]
    vacia = buscar(client, categoria_id=cat_b)
    assert vacia["total"] == 0
    assert vacia["activos"] == []
    assert buscar(client, ADMIN_OTRO, q="silla")["total"] >= 1
    assert buscar(client, categoria_id=str(uuid.uuid4()))["activos"] == []
    assert buscar(client, categoria_id=str(uuid.uuid4()))["total"] == 0

    for malo in ("no-es-uuid", "", "1234"):
        for headers in (ADMIN, CONTADOR):
            response = client.get("/activos", query_string={"categoria_id": malo}, headers=headers)
            assert response.status_code == 400
            assert response.get_json()["error"]["code"] == "solicitud_invalida"


@pytest.mark.parametrize(
    ("orden", "fragmento"),
    [("codigo", "codigo"), ("nombre", "lower("), ("precio", "precio_compra")],
)
def test_order_is_in_the_page_query_and_the_count_is_not_joined(bus_app, orden, fragmento):
    """El COUNT sigue sin joins. El ORDER BY de la página lleva la columna y el id ASC."""
    _, selects = _buscar_y_selects(bus_app, orden=orden, dir="desc", con_precio=True)
    assert len(selects) == 2
    assert _forma_de_pagina(selects) == (1, 1)
    solo = next(s for s in selects if " join " not in s.lower())
    con_join = next(s for s in selects if " join " in s.lower())
    assert "order by" not in solo.lower()
    cola = con_join.lower()[con_join.lower().rfind("order by") :]
    assert fragmento in cola, cola
    assert re.search(r"id\W+asc", cola), cola
