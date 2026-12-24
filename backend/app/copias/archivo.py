"""El archivo de una copia: qué lleva, cómo se arma y cómo se restaura (spec 030).

Un ZIP con ``manifiesto.json`` (versión del esquema y huella de cada archivo),
``datos/<tabla>.json`` (las filas de la empresa tal como las escribe PostgreSQL: precios y
fechas sin pasar por ``float``) e ``inventario.xlsx`` para abrirlo sin programas.

``TABLAS`` va en orden de restauración: cada tabla después de las que referencia. Quedan
fuera las de ``EXCLUIDAS``; una prueba exige que toda tabla de empresa esté en una de las dos,
para que una tabla nueva no se quede sin copiar en silencio.
"""

import hashlib
import io
import json
import zipfile
from collections.abc import Mapping
from datetime import datetime

from sqlalchemy import text
from sqlalchemy.engine import Connection

FORMATO = 1
MANIFIESTO = "manifiesto.json"
EXCEL = "inventario.xlsx"
TABLAS = (
    "tenant",
    "usuario",
    "membresia",
    "membresia_auditoria",
    "ubicacion",
    "categoria",
    "activo",
    "sesion_conteo",
    "verificacion",
    "activo_evento",
    "foto",
    "empresa_logo",
    "empresa",
    "sesion_empresa",
    "sesion_desglose",
    "sesion_no_encontrado",
    "sesion_detalle",
    "mantenimiento_plan",
    "mantenimiento",
    "mantenimiento_activo",
    "reporte",
    "tavo_nota",
)
# Sesiones, enlaces de un solo uso, las propias copias y los números de WhatsApp: no son datos
# de la empresa y casi todos son credenciales.
EXCLUIDAS = frozenset(
    {
        "refresh_token",
        "recuperacion_contrasena",
        "invitacion",
        "copia_config",
        "copia_seguridad",
        # Spec 035: restaurar no debe revivir un número desvinculado.
        "whatsapp_vinculo",
    }
)
# Tope de lo que se descomprime al restaurar (una copia real pesa pocos MB).
MAX_DESCOMPRIMIDO = 512 * 1024 * 1024


class CopiaInvalida(ValueError):
    """El archivo no es una copia íntegra o no sirve para esta base. Mensaje sin datos."""


def _json(valor: object) -> bytes:
    return json.dumps(valor, ensure_ascii=False, indent=2).encode()


def armar(
    tablas: Mapping[str, str], excel: bytes, *, empresa: str, revision: str, ahora: datetime
) -> bytes:
    archivos = {f"datos/{t}.json": tablas[t].encode() for t in TABLAS} | {EXCEL: excel}
    manifiesto = {
        "formato": FORMATO,
        "empresa": empresa,
        "creada_en": ahora.isoformat(),
        "revision": revision,
        "sin_incluir": "Las contraseñas y los archivos de fotos y soportes no van en la copia.",
        "sha256": {n: hashlib.sha256(d).hexdigest() for n, d in archivos.items()},
    }
    salida = io.BytesIO()
    with zipfile.ZipFile(salida, "w", zipfile.ZIP_DEFLATED) as zip_:
        zip_.writestr(MANIFIESTO, _json(manifiesto))
        for nombre, datos in archivos.items():
            zip_.writestr(nombre, datos)
    return salida.getvalue()


def abrir(datos: bytes) -> tuple[dict, dict[str, str]]:
    """El manifiesto y las tablas de una copia, con cada huella comprobada."""
    try:
        with zipfile.ZipFile(io.BytesIO(datos)) as zip_:
            if sum(i.file_size for i in zip_.infolist()) > MAX_DESCOMPRIMIDO:
                raise CopiaInvalida("La copia es demasiado grande.")
            manifiesto = json.loads(zip_.read(MANIFIESTO))
            if manifiesto["formato"] != FORMATO:
                raise CopiaInvalida("La copia es de un formato que esta versión no conoce.")
            tablas = {}
            for tabla in TABLAS:
                nombre = f"datos/{tabla}.json"
                contenido = zip_.read(nombre)
                if hashlib.sha256(contenido).hexdigest() != manifiesto["sha256"][nombre]:
                    raise CopiaInvalida("La copia está dañada: una huella no coincide.")
                tablas[tabla] = contenido.decode()
    except (zipfile.BadZipFile, KeyError, TypeError, ValueError) as exc:
        if isinstance(exc, CopiaInvalida):
            raise
        raise CopiaInvalida("El archivo no es una copia de AssetControl.") from None
    return manifiesto, tablas


def restaurar(
    conn: Connection, manifiesto: Mapping[str, object], tablas: Mapping[str, str], hash_: str
) -> dict[str, int]:
    """Inserta la copia en una base **sin empresas** y recién migrada, en la transacción de
    ``conn`` (rol migrador). Devuelve las filas por tabla.

    Nadie conserva su contraseña (la copia no las lleva): ``hash_`` es el de una aleatoria y
    cada persona entra con «Olvidé mi contraseña».
    """
    revision = conn.scalar(text("select version_num from alembic_version"))
    if revision != manifiesto.get("revision"):
        raise CopiaInvalida(
            f"La copia es de la versión {manifiesto.get('revision')} y la base está en "
            f"{revision}: migra la base a la versión de la copia, restaura y luego migra a head."
        )
    if conn.scalar(text("select exists (select 1 from tenant)")):
        raise CopiaInvalida("La base ya tiene empresas: restaura en una base nueva y vacía.")
    filas: dict[str, int] = {}
    for tabla in TABLAS:
        registros = json.loads(tablas[tabla])
        filas[tabla] = len(registros)
        if not registros:
            continue
        # Los nombres de columna se cotejan con el catálogo: nada del archivo llega al SQL.
        reales = conn.execute(
            text(
                "select quote_ident(attname) as c, attname from pg_attribute "
                "where attrelid = cast(:t as regclass) and attnum > 0 and not attisdropped"
            ),
            {"t": f"public.{tabla}"},
        ).all()
        if set(registros[0]) - {r.attname for r in reales}:
            raise CopiaInvalida(f"La copia trae columnas que «{tabla}» no tiene.")
        columnas = [r.c for r in reales if r.attname in registros[0]]
        destino, origen = ", ".join(columnas), ", ".join(columnas)
        params = {"datos": tablas[tabla]}
        if tabla == "usuario":
            destino, origen = f"{destino}, password_hash", f"{origen}, :hash"
            params["hash"] = hash_
        conn.execute(
            text(
                f"insert into {tabla} ({destino}) overriding system value "  # noqa: S608
                f"select {origen} from json_populate_recordset("
                f"null::public.{tabla}, cast(:datos as json))"
            ),
            params,
        )
    for tabla in ("activo_evento", "verificacion"):
        conn.execute(
            text(
                "select setval(pg_get_serial_sequence(:t, 'seq'), "  # noqa: S608
                f"(select coalesce(max(seq), 0) + 1 from {tabla}), false)"
            ),
            {"t": f"public.{tabla}"},
        )
    return filas
