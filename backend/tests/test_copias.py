# ruff: noqa: F811 - las fixtures compartidas se importan y se piden por su nombre.
"""Copias de seguridad (spec 030): contenido, automáticas, retención, permisos y restaurar."""

import hashlib
import io
import json
import threading
import uuid
import zipfile
from datetime import UTC, datetime, timedelta

import pytest
from acceso_db import temporary_acceso_db
from click.testing import CliRunner
from openpyxl import load_workbook
from sqlalchemy import text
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
from test_catalog_rls import TENANT_TABLES

from app.cli import restaurar_copia_command
from app.config import MissingConfigError, load_copias
from app.copias import archivo, service
from app.copias.programador import Programador
from app.fotos.almacen import S3_VARS, CarpetaLocal


@pytest.fixture(autouse=True)
def copias(exa_app, exa_db, almacen_dir, monkeypatch, tenant_limpio):
    destino = service.Destino(almacen=CarpetaLocal(almacen_dir), aparte=False)
    monkeypatch.setitem(exa_app.extensions, service.EXTENSION_KEY, destino)
    yield
    with exa_db.migrator.begin() as conn:
        conn.execute(text("truncate copia_seguridad, copia_config, sesion_conteo cascade"))


def ver(client, headers=ADMIN) -> dict:
    response = client.get("/copias", headers=headers)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def tenant_de(exa_db, client) -> uuid.UUID:
    with exa_db.migrator.begin() as conn:
        return conn.scalar(text("select tenant_id from ubicacion limit 1"))


def automatica(app, tenant) -> bool:
    with app.app_context():
        return service.crear(app, tenant)


def envejecer(exa_db, dias: int) -> None:
    with exa_db.migrator.begin() as conn:
        conn.execute(
            text("update copia_seguridad set creada_en = creada_en - make_interval(days => :d)"),
            {"d": dias},
        )


def configurar(client, frecuencia="diaria", conservar=7, headers=ADMIN):
    cuerpo = {"frecuencia": frecuencia, "conservar": conservar}
    return client.put("/copias/configuracion", json=cuerpo, headers=headers)


def bajar(client, copia, headers=ADMIN):
    return client.get(f"/copias/{copia['id']}/archivo", headers=headers)


def test_copia_a_mano_y_su_contenido(client):
    Catalogo(client).activo("Silla ñ", "1234567.89")
    assert ver(client) == {
        "configuracion": {"frecuencia": "diaria", "conservar": 30},
        "guardada_aparte": False,
        "atrasada": False,
        "copias": [],
    }
    response = client.post("/copias", headers=ADMIN)
    assert response.status_code == 201
    (copia,) = response.get_json()["copias"]
    assert (copia["origen"], copia["activos"]) == ("manual", 1)
    assert copia["creada_por"]

    archivo_ = bajar(client, copia)
    assert archivo_.mimetype == "application/zip"
    assert archivo_.headers["Cache-Control"] == "no-store"
    assert len(archivo_.data) == copia["bytes"]
    manifiesto, tablas = archivo.abrir(archivo_.data)
    assert manifiesto["revision"] == service._revision()
    assert '"precio_compra":1234567.89' in tablas["activo"]
    assert "Silla ñ" in tablas["activo"]
    # Ni contraseñas ni huellas de enlaces en ningún archivo.
    assert "password_hash" not in "".join(tablas.values())
    assert "token" not in "".join(tablas.values())
    with zipfile.ZipFile(io.BytesIO(archivo_.data)) as zip_:
        libro = load_workbook(io.BytesIO(zip_.read(archivo.EXCEL)))
    assert "Silla ñ" in [c.value for fila in libro.active.iter_rows() for c in fila]


def test_toda_tabla_de_empresa_se_copia_o_se_excluye_a_proposito():
    assert set(archivo.TABLAS) - {"tenant", "usuario"} | archivo.EXCLUIDAS == TENANT_TABLES
    assert not set(archivo.TABLAS) & archivo.EXCLUIDAS


def test_solo_datos_de_su_empresa(client):
    Catalogo(client).activo("Silla propia")
    client.post("/copias", headers=ADMIN_OTRO)
    (ajena,) = ver(client, ADMIN_OTRO)["copias"]
    _, tablas = archivo.abrir(bajar(client, ajena, ADMIN_OTRO).data)
    assert "Silla propia" not in tablas["activo"]
    assert len(json.loads(tablas["tenant"])) == 1
    # La copia de otra empresa no se ve ni se descarga.
    assert ver(client)["copias"] == []
    assert bajar(client, ajena).status_code == 404


def test_solo_el_admin(client):
    Catalogo(client)
    client.post("/copias", headers=ADMIN)
    (copia,) = ver(client)["copias"]
    for headers, status in ((CONTADOR, 403), ({}, 401)):
        assert client.get("/copias", headers=headers).status_code == status
        assert client.post("/copias", headers=headers).status_code == status
        assert configurar(client, headers=headers).status_code == status
        assert bajar(client, copia, headers).status_code == status


def test_automatica_una_por_dia_y_segun_la_frecuencia(client, exa_app, exa_db):
    Catalogo(client)
    tenant = tenant_de(exa_db, client)
    assert automatica(exa_app, tenant)
    assert not automatica(exa_app, tenant)
    # Una copia a mano no reemplaza a la automática del día siguiente.
    envejecer(exa_db, 1)
    client.post("/copias", headers=ADMIN)
    assert automatica(exa_app, tenant)
    assert [c["origen"] for c in ver(client)["copias"]] == ["automatica", "manual", "automatica"]
    assert ver(client)["copias"][0]["creada_por"] is None

    assert configurar(client, "semanal").status_code == 200
    envejecer(exa_db, 6)
    assert not automatica(exa_app, tenant)
    envejecer(exa_db, 1)
    assert automatica(exa_app, tenant)
    assert configurar(client, "apagada").status_code == 200
    envejecer(exa_db, 30)
    assert not automatica(exa_app, tenant)
    assert ver(client)["atrasada"] is False


def test_avisa_si_las_automaticas_no_salen(client, exa_app, exa_db):
    Catalogo(client)
    assert automatica(exa_app, tenant_de(exa_db, client))
    envejecer(exa_db, 1)
    assert ver(client)["atrasada"] is False
    envejecer(exa_db, 2)
    assert ver(client)["atrasada"] is True


def test_conserva_las_que_dice_y_borra_el_archivo(client, exa_app, exa_db, almacen_dir):
    Catalogo(client)
    configurar(client, conservar=7)
    tenant = tenant_de(exa_db, client)
    client.post("/copias", headers=ADMIN)
    for _ in range(9):
        envejecer(exa_db, 1)
        assert automatica(exa_app, tenant)
    copias = ver(client)["copias"]
    assert [c["origen"] for c in copias] == ["automatica"] * 7 + ["manual"]
    assert {p.stem for p in (almacen_dir / str(tenant) / "copias").iterdir()} >= {
        c["id"] for c in copias
    }
    with exa_db.migrator.begin() as conn:
        retiradas = conn.scalars(
            text("select clave from copia_seguridad where retirada_en is not null")
        ).all()
    assert len(retiradas) == 2
    assert not any((almacen_dir / clave).exists() for clave in retiradas)
    vieja = {"id": retiradas[0].split("/")[-1].removesuffix(".zip")}
    assert bajar(client, vieja).status_code == 404


@pytest.mark.parametrize(
    "cuerpo",
    [
        None,
        {},
        {"frecuencia": "diaria"},
        {"frecuencia": "cada hora", "conservar": 30},
        {"frecuencia": ["diaria"], "conservar": 30},
        {"frecuencia": "diaria", "conservar": 6},
        {"frecuencia": "diaria", "conservar": 91},
        {"frecuencia": "diaria", "conservar": True},
        {"frecuencia": "diaria", "conservar": 30, "extra": 1},
    ],
)
def test_configuracion_invalida(client, cuerpo):
    response = client.put("/copias/configuracion", json=cuerpo, headers=ADMIN)
    assert response.status_code == 400
    assert ver(client)["configuracion"] == {"frecuencia": "diaria", "conservar": 30}


def test_un_archivo_danado_no_se_entrega(client, almacen_dir):
    Catalogo(client)
    client.post("/copias", headers=ADMIN)
    (copia,) = ver(client)["copias"]
    (ruta,) = almacen_dir.rglob(f"{copia['id']}.zip")
    ruta.write_bytes(b"otra cosa")
    assert bajar(client, copia).get_json()["error"]["code"] == "copia_danada"
    ruta.unlink()
    assert bajar(client, copia).status_code == 503


def test_sin_almacen_o_con_fallo(client, exa_app, monkeypatch):
    class Caido:
        def guardar(self, *_):
            raise OSError("ruta secreta")

    monkeypatch.setitem(
        exa_app.extensions, service.EXTENSION_KEY, service.Destino(Caido(), aparte=True)
    )
    response = client.post("/copias", headers=ADMIN)
    assert response.status_code == 503
    assert "secreta" not in response.get_data(as_text=True)
    assert ver(client)["copias"] == []
    assert ver(client)["guardada_aparte"] is True

    monkeypatch.delitem(exa_app.extensions, service.EXTENSION_KEY)
    assert client.get("/copias", headers=ADMIN).status_code == 503
    assert client.post("/copias", headers=ADMIN).status_code == 503


def test_dos_procesos_a_la_vez_hacen_una_sola(client, exa_app, exa_db):
    Catalogo(client)
    tenant = tenant_de(exa_db, client)
    barrera = threading.Barrier(4)
    hechas = []

    def correr():
        barrera.wait()
        hechas.append(automatica(exa_app, tenant))

    hilos = [threading.Thread(target=correr) for _ in range(4)]
    for h in hilos:
        h.start()
    for h in hilos:
        h.join()
    assert sorted(hechas) == [False, False, False, True]


def test_el_programador_reintenta_y_no_repite(exa_app, monkeypatch, caplog):
    llamadas = []
    respuestas = [OSError("detalle"), True]

    def crear(_app, tenant):
        llamadas.append(tenant)
        respuesta = respuestas.pop(0)
        if isinstance(respuesta, Exception):
            raise respuesta
        return respuesta

    monkeypatch.setattr(service, "crear", crear)
    monkeypatch.setattr(threading.Thread, "start", lambda self: None)
    programador = Programador(exa_app)
    tenant = uuid.uuid4()
    programador.visto(tenant)
    programador.visto(tenant)
    programador.revisar()
    assert "OSError" in caplog.text
    assert "detalle" not in caplog.text
    programador.revisar()
    programador.revisar()
    assert llamadas == [tenant, tenant]


def test_destino_aparte_todo_o_nada():
    assert load_copias({}) is None
    completo = {f"COPIAS_{n}": "x" for n in S3_VARS}
    config = load_copias(completo)
    assert config is not None
    assert config.s3_bucket == "x"
    completo.pop("COPIAS_S3_BUCKET")
    with pytest.raises(MissingConfigError, match="COPIAS_S3_BUCKET"):
        load_copias(completo)


# --- Restaurar -------------------------------------------------------------------------


def _filas(db, tabla: str) -> list[str]:
    """Las filas de la empresa principal, sin la contraseña (es lo único que cambia)."""
    with db.migrator.connect() as conn:
        return list(
            conn.scalars(
                text(
                    "select (to_jsonb(t) - 'password_hash')::text "  # noqa: S608
                    f"from {tabla} t order by 1"
                )
            )
        )


@pytest.fixture
def base_nueva():
    generador = temporary_acceso_db("restaurar")
    db = next(generador)
    with db.migrator.begin() as conn:
        tablas = ", ".join((*archivo.TABLAS, "invitacion", "refresh_token"))
        conn.execute(text(f"truncate {tablas} cascade"))
    yield db
    generador.close()


def _restaurar(db, monkeypatch, tmp_path, datos: bytes):
    ruta = tmp_path / "copia.zip"
    ruta.write_bytes(datos)
    monkeypatch.setenv(
        "MIGRATION_DATABASE_URL", db.migrator.url.render_as_string(hide_password=False)
    )
    monkeypatch.delenv("DATABASE_URL", raising=False)
    return CliRunner().invoke(restaurar_copia_command, [str(ruta)])


def _copia_con_conteo(client) -> bytes:
    c = Catalogo(client)
    silla = c.activo("Silla", "1500000.50")
    c.activo("Mesa", "0")
    hoy = (datetime.now(UTC) - timedelta(hours=5)).date().isoformat()
    sesion = client.post(
        "/sesiones", json={"nombre": "Conteo", "fecha_corte": hoy}, headers=ADMIN
    ).get_json()["sesion"]
    visto = client.post(
        f"/sesiones/{sesion['id']}/verificaciones/lote",
        json={
            "metodo": "lista",
            "ubicacion_encontrada_id": silla["ubicacion"]["id"],
            "verificaciones": [
                {
                    "id": str(uuid.uuid4()),
                    "activo_id": silla["id"],
                    "estado_fisico": "ok",
                }
            ],
        },
        headers=ADMIN,
    )
    assert visto.status_code < 300, visto.get_json()
    cierre = client.post(f"/sesiones/{sesion['id']}/cerrar", headers=ADMIN)
    assert cierre.status_code == 200, cierre.get_json()
    client.post("/copias", headers=ADMIN)
    return bajar(client, ver(client)["copias"][0]).data


def test_restaurar_deja_la_empresa_igual(client, exa_db, base_nueva, monkeypatch, tmp_path):
    datos = _copia_con_conteo(client)
    resultado = _restaurar(base_nueva, monkeypatch, tmp_path, datos)
    assert resultado.exit_code == 0, resultado.output
    assert "activo: 2" in resultado.output
    _, tablas = archivo.abrir(datos)
    for tabla in archivo.TABLAS:
        restauradas = _filas(base_nueva, tabla)
        # Todo lo restaurado existe idéntico en el origen, y están todas las de la copia.
        assert set(restauradas) <= set(_filas(exa_db, tabla)), tabla
        assert len(restauradas) == len(json.loads(tablas[tabla])), tabla
    assert _filas(base_nueva, "sesion_detalle")
    with base_nueva.migrator.begin() as conn:
        # La siguiente fila del historial no choca con las restauradas.
        siguiente = conn.scalar(
            text("select nextval(pg_get_serial_sequence('activo_evento', 'seq'))")
        )
        assert siguiente > conn.scalar(text("select max(seq) from activo_evento"))
        assert conn.scalar(text("select password_hash from usuario limit 1")).startswith("$argon2")

    otra_vez = _restaurar(base_nueva, monkeypatch, tmp_path, datos)
    assert otra_vez.exit_code == 1
    assert "nueva y vacía" in otra_vez.output


def test_no_restaura_lo_que_no_es_integro(client, base_nueva, monkeypatch, tmp_path):
    datos = _copia_con_conteo(client)

    def rehacer(cambios: dict[str, bytes]) -> bytes:
        salida = io.BytesIO()
        with (
            zipfile.ZipFile(io.BytesIO(datos)) as origen,
            zipfile.ZipFile(salida, "w") as destino,
        ):
            for nombre in origen.namelist():
                destino.writestr(nombre, cambios.get(nombre, origen.read(nombre)))
        return salida.getvalue()

    manifiesto, _ = archivo.abrir(datos)
    extrana = b'[{"id": "x", "columna; drop table activo": 1}]'
    huella = {**manifiesto["sha256"], "datos/activo.json": hashlib.sha256(extrana).hexdigest()}
    casos = {
        "no es una copia": b"hola",
        "huella no coincide": rehacer({"datos/activo.json": b"[]"}),
        "formato que": rehacer({"manifiesto.json": json.dumps({"formato": 9}).encode()}),
        "de la versión 0001": rehacer(
            {"manifiesto.json": json.dumps({**manifiesto, "revision": "0001"}).encode()}
        ),
        "trae columnas": rehacer(
            {
                "manifiesto.json": json.dumps({**manifiesto, "sha256": huella}).encode(),
                "datos/activo.json": extrana,
            }
        ),
    }
    for mensaje, contenido in casos.items():
        resultado = _restaurar(base_nueva, monkeypatch, tmp_path, contenido)
        assert resultado.exit_code == 1, mensaje
        assert mensaje in resultado.output
    # Todo o nada: ningún intento dejó filas.
    assert _filas(base_nueva, "tenant") == []
