"""Guarda del texto «empresa» en lugar de «clínica» (spec 025, T1; req. 7, 8, 9, 10).

AssetControl es para empresas de cualquier sector: ``backend/app/**/*.py`` y
``backend/openapi.yaml`` no dicen «clínica» salvo la lista permitida exacta (datos
técnicos y menciones al primer cliente). Las migraciones son históricas y no se
recorren. Además, la ayuda de ``flask sembrar-demo``/``sembrar-contador`` y el mensaje
de ``SembrarError`` dicen «empresa». Datos sintéticos (``@ejemplo.test``).
"""

import re
from collections.abc import Iterator
from pathlib import Path

import pytest
from acceso_db import AccesoDb, dispose, make_app, temporary_acceso_db
from flask import Flask

BACKEND = Path(__file__).resolve().parent.parent
PALABRA = re.compile(r"cl[ií]nica", re.IGNORECASE)

# (ruta relativa a backend/, texto exacto de la línea sin espacios a los lados).
PERMITIDAS: set[tuple[str, str]] = {
    # Lista de contraseñas débiles: dato técnico de seguridad (spec 025, D3).
    ("app/auth/credentials.py", '"clinica123",'),
    ("app/auth/credentials.py", '"clinica1234",'),
    # Datos reales del primer cliente.
    (
        "app/cli.py",
        "indicado. Idempotente. No corre en production/staging ni usa datos de la clínica.",
    ),
    ("app/sembrar.py", "directo). Nunca el Excel de la clínica ni datos reales."),
}


def _archivos() -> list[Path]:
    return [*sorted((BACKEND / "app").rglob("*.py")), BACKEND / "openapi.yaml"]


def _coincidencias() -> set[tuple[str, str]]:
    encontradas: set[tuple[str, str]] = set()
    for ruta in _archivos():
        relativa = ruta.relative_to(BACKEND).as_posix()
        for linea in ruta.read_text(encoding="utf-8").splitlines():
            if PALABRA.search(linea):
                encontradas.add((relativa, linea.strip()))
    return encontradas


def test_backend_does_not_say_clinica_outside_the_allowlist():
    sobrantes = _coincidencias() - PERMITIDAS
    assert not sobrantes, f"«clínica» fuera de la lista permitida: {sorted(sobrantes)}"


def test_allowlist_has_no_stale_entries():
    obsoletas = PERMITIDAS - _coincidencias()
    assert not obsoletas, f"entradas de la lista permitida que ya no existen: {obsoletas}"


@pytest.fixture(scope="module")
def db(database_residue_guard) -> Iterator[AccesoDb]:
    yield from temporary_acceso_db("texto_empresa")


@pytest.fixture(scope="module")
def app(db: AccesoDb) -> Iterator[Flask]:
    flask_app = make_app(db)
    yield flask_app
    dispose(flask_app)


@pytest.mark.parametrize("comando", ["sembrar-demo", "sembrar-contador"])
def test_seed_command_help_says_empresa(app, comando):
    result = app.test_cli_runner().invoke(args=[comando, "--help"])
    assert result.exit_code == 0, result.output
    assert "empresa del admin" in result.output
    assert not PALABRA.search(result.output)


@pytest.mark.parametrize("comando", ["sembrar-demo", "sembrar-contador"])
def test_seed_command_rejects_unknown_admin_with_empresa_message(app, comando):
    result = app.test_cli_runner().invoke(args=[comando, "nadie@ejemplo.test"])
    assert result.exit_code != 0
    assert "No hay un administrador activo con ese correo en una sola empresa." in result.output
    assert not PALABRA.search(result.output)
