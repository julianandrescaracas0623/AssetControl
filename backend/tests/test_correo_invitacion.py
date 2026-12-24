"""Correo de invitación (spec 026, T1; req. 6, 8; A1, A2; D3, D4, Q1).

No usa la base de datos. Datos sintéticos: correos ``@ejemplo.test`` y empresas y
personas ficticias. A2 fija la salida de las plantillas de la 014 y de la 017 (C1d)
anterior a la refactorización del bloque del botón: huella SHA-256 del mensaje
completo (cabeceras, texto plano y HTML) con ``Message-ID``, límite MIME y token
fijos, capturada sobre efac1b9 antes de tocar ``_BOTON``.
"""

import hashlib
import logging
import re
import secrets
import threading

import pytest

from app.correo import Correo
from app.correo.config import CorreoConfig
from app.correo.plantillas import (
    DatoNoValido,
    DestinoNoValido,
    TokenNoValido,
    componer_aviso_restablecimiento,
    componer_invitacion,
    componer_recuperacion,
    enlace_invitacion,
)

REMITENTE = "AssetControl <no-responder@ejemplo.test>"
DESTINO = "persona.invitada@ejemplo.test"
URL = "https://inventario.ejemplo.test"
EMPRESA = "Ferretería Los Andes"
INVITA = "Marta Gómez"
VIGENCIA = "Vence en 72 horas y solo sirve una vez."
NOTA_D3 = (
    "Si este correo ya tiene una cuenta de AssetControl en otra empresa, no podrás "
    "aceptar esta invitación: pide que te inviten con otro correo."
)
PIE = "Si no esperabas esta invitación, ignora este mensaje."


def _token() -> str:
    return secrets.token_urlsafe(32)


def _invitacion(token: str, **cambios):
    datos = {"empresa": EMPRESA, "invita": INVITA, "rol": "contador"}
    datos.update(cambios)
    return componer_invitacion(REMITENTE, DESTINO, URL, token, **datos)


def _partes(mensaje) -> tuple[str, str]:
    return (
        mensaje.get_body(preferencelist=("plain",)).get_content(),
        mensaje.get_body(preferencelist=("html",)).get_content(),
    )


def _sin_espacios(texto: str) -> str:
    """El HTML parte las líneas largas; se compara sin saltos ni espacios repetidos."""
    return re.sub(r"\s+", " ", texto)


# --- A2: la 014 y la 017 (C1d) salen idénticas ------------------------------------------

TOKEN_FIJO = "A" * 21 + "b-_" + "9" * 19
DESTINO_FIJO = "persona.recupera@ejemplo.test"
HUELLAS_PREVIAS = {
    "recuperacion": "ea6f6e9032a4c12870ce111a947fabd77a0e74d66351a53a9da888f7af7fe363",
    "aviso_con_enlace": "6f1d5b0d9cad7dd37f3f39de2e8171d691a0e27eac0ad360fb22901a0616c74e",
    "aviso_sin_enlace": "e8bd42a1fb84515037e94b580c9afc909de81349f6b8c0c3276413b96c2784a0",
}


def _huella(mensaje) -> str:
    del mensaje["Message-ID"]
    mensaje["Message-ID"] = "<fijo@ejemplo.test>"
    mensaje.set_boundary("===limite-fijo===")
    return hashlib.sha256(mensaje.as_bytes()).hexdigest()


@pytest.mark.parametrize(
    ("caso", "componer"),
    [
        ("recuperacion", lambda: componer_recuperacion(REMITENTE, DESTINO_FIJO, URL, TOKEN_FIJO)),
        (
            "aviso_con_enlace",
            lambda: componer_aviso_restablecimiento(REMITENTE, DESTINO_FIJO, URL, TOKEN_FIJO),
        ),
        (
            "aviso_sin_enlace",
            lambda: componer_aviso_restablecimiento(REMITENTE, DESTINO_FIJO, URL, None),
        ),
    ],
)
def test_recovery_and_notice_output_is_identical_to_before_the_button_refactor(caso, componer):
    assert _huella(componer()) == HUELLAS_PREVIAS[caso]


# --- A1: plantilla de invitación --------------------------------------------------------


def test_invitation_link_puts_the_token_in_the_fragment():
    token = _token()

    assert enlace_invitacion(URL, token) == f"{URL}/invitacion#{token}"
    assert enlace_invitacion(URL + "/", token) == f"{URL}/invitacion#{token}"
    assert "?" not in enlace_invitacion(URL, token)


def test_invitation_is_spanish_multipart_with_company_in_the_subject():
    token = _token()

    mensaje = _invitacion(token)

    assert mensaje["Subject"] == f"Invitación a {EMPRESA} en AssetControl"
    assert mensaje["To"] == DESTINO
    assert mensaje["From"] == REMITENTE
    assert mensaje["Auto-Submitted"] == "auto-generated"
    assert mensaje["Message-ID"].endswith("@ejemplo.test>")
    assert [p.get_content_type() for p in mensaje.iter_parts()] == ["text/plain", "text/html"]
    for parte in mensaje.iter_parts():
        assert parte.get_content_charset() == "utf-8"


def test_invitation_plain_text_has_every_required_piece():
    token = _token()

    texto, _ = _partes(_invitacion(token))

    assert texto == (
        "Hola:\n\n"
        f"{INVITA} te invitó a {EMPRESA} en AssetControl como contador.\n"
        "Abre este enlace para crear tu cuenta: solo escribes tu nombre y una contraseña.\n\n"
        f"{URL}/invitacion#{token}\n\n"
        f"{VIGENCIA}\n\n"
        f"{NOTA_D3}\n\n"
        f"{PIE}\n\n"
        "AssetControl\n"
    )


@pytest.mark.parametrize(("rol", "palabra"), [("admin", "administrador"), ("contador", "contador")])
def test_invitation_says_the_role_in_words(rol, palabra):
    texto, cuerpo = _partes(_invitacion(_token(), rol=rol))

    assert f"como {palabra}." in texto
    assert f"como {palabra}." in _sin_espacios(cuerpo)
    for parte in (texto, cuerpo):
        assert "Admin" not in parte.replace("AssetControl", "")


def test_unknown_role_is_rejected_without_echo():
    with pytest.raises(DatoNoValido) as info:
        _invitacion(_token(), rol="superusuario")

    assert "superusuario" not in str(info.value)


def test_invitation_html_has_title_button_validity_fallback_link_and_note():
    token = _token()
    enlace = f"{URL}/invitacion#{token}"

    _, cuerpo = _partes(_invitacion(token))

    plano = _sin_espacios(cuerpo)
    assert '<html lang="es">' in cuerpo
    assert f"Te invitaron a {EMPRESA}" in plano
    assert f"{INVITA} te invitó a {EMPRESA} en AssetControl como contador." in plano
    assert "Aceptar invitación" in cuerpo
    assert cuerpo.count(f'href="{enlace}"') == 2
    assert f">{enlace}</a>" in cuerpo
    assert VIGENCIA in plano
    assert "Vence en 30 minutos" not in plano
    assert NOTA_D3 in plano
    assert PIE in plano
    assert f"<title>Invitación a {EMPRESA} en AssetControl</title>" in cuerpo


def test_invitation_loads_nothing_and_has_no_other_url_than_the_link():
    token = _token()
    enlace = f"{URL}/invitacion#{token}".lower()

    mensaje = _invitacion(token)

    texto, cuerpo = (parte.lower() for parte in _partes(mensaje))
    for parte in (texto, cuerpo):
        for prohibido in ("<img", "<script", "<link", "<style", "src=", "url(", "@import"):
            assert prohibido not in parte
        assert "clínica" not in parte
        assert "clinica" not in parte
        assert DESTINO.lower() not in parte
    assert set(re.findall(r'href="([^"]*)"', cuerpo)) == {enlace}
    assert re.findall(r"https?://[^\s\"<]+", cuerpo) == [enlace] * 3
    assert re.findall(r"https?://\S+", texto) == [enlace]
    # El token solo va tras ``#``: nunca en la ruta ni en una consulta.
    assert f"/{token.lower()}" not in cuerpo
    assert f"?{token.lower()}" not in cuerpo


def test_invitation_escapes_company_and_inviter_in_html():
    token = _token()
    empresa = '<script>alert("x")</script> & Cía'
    invita = 'Ana "La Jefa" <b>&</b>'

    mensaje = _invitacion(token, empresa=empresa, invita=invita)

    texto, cuerpo = _partes(mensaje)
    assert "<script" not in cuerpo
    assert "<b>" not in cuerpo
    assert '"x"' not in cuerpo
    assert '"La Jefa"' not in cuerpo
    assert "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Cía" in cuerpo
    assert "Ana &quot;La Jefa&quot; &lt;b&gt;&amp;&lt;/b&gt;" in cuerpo
    # El texto plano no se escapa: lleva el nombre tal cual.
    assert f"{invita} te invitó a {empresa} en AssetControl" in texto
    assert mensaje["Subject"] == f"Invitación a {empresa} en AssetControl"


def test_invitation_escapes_the_link():
    token = _token()

    mensaje = componer_invitacion(
        REMITENTE,
        DESTINO,
        "https://ejemplo.test/a&b",
        token,
        empresa=EMPRESA,
        invita=INVITA,
        rol="admin",
    )

    _, cuerpo = _partes(mensaje)
    assert f'href="https://ejemplo.test/a&amp;b/invitacion#{token}"' in cuerpo
    assert "a&b/" not in cuerpo


@pytest.mark.parametrize(
    "destino",
    [
        "persona@ejemplo.test\r\nBcc: otra@ejemplo.test",
        "persona@ejemplo.test\nBcc: otra@ejemplo.test",
        "persona@ejemplo.test, otra@ejemplo.test",
        "Nombre <persona@ejemplo.test>",
        "sin-arroba",
        "",
    ],
)
def test_invitation_rejects_bad_recipients_without_echo(destino):
    with pytest.raises(DestinoNoValido) as info:
        componer_invitacion(
            REMITENTE, destino, URL, _token(), empresa=EMPRESA, invita=INVITA, rol="contador"
        )

    assert "ejemplo.test" not in str(info.value)


@pytest.mark.parametrize("token", ["", "a" * 20, "con espacio" * 5, "x\r\nBcc: y" * 5, "#" * 43])
def test_invitation_rejects_malformed_tokens_without_echo(token):
    with pytest.raises(TokenNoValido) as info:
        _invitacion(token)

    if token:
        assert token not in str(info.value)
    with pytest.raises(TokenNoValido):
        enlace_invitacion(URL, token)


@pytest.mark.parametrize("campo", ["empresa", "invita"])
@pytest.mark.parametrize(
    "valor", ["Nombre\r\nBcc: otra@ejemplo.test", "Nombre\nX", "Nom\x00bre", ""]
)
def test_invitation_rejects_names_with_line_breaks_or_controls_without_echo(campo, valor):
    with pytest.raises(DatoNoValido) as info:
        _invitacion(_token(), **{campo: valor})

    if valor:
        assert valor not in str(info.value)
        assert "ejemplo.test" not in str(info.value)


# H-3 (condición de T1 para T3): la plantilla rechaza lo que ``normalize_display_name`` no
# acepta. NEL (U+0085, ``Cc`` fuera de C0), separador de línea (U+2028, ``Zl``), separador
# de párrafo (U+2029, ``Zp``), inversión bidi (U+202E, ``Cf``) e invisible (U+200B, ``Cf``).
@pytest.mark.parametrize("campo", ["empresa", "invita"])
@pytest.mark.parametrize(
    "valor",
    ["A\x85B", "A\u2028B", "A\u2029B", "A\u202eB", "A\u200bB", "x" * 121, "---"],
    ids=["nel", "separador_linea", "separador_parrafo", "bidi", "invisible", "largo", "signos"],
)
def test_invitation_rejects_names_outside_the_visible_name_rule_without_echo(campo, valor):
    with pytest.raises(DatoNoValido) as info:
        _invitacion(_token(), **{campo: valor})

    assert valor not in str(info.value)
    assert str(info.value) == "Dato del correo de invitación no válido."


def test_invitation_accepts_the_names_the_visible_name_rule_accepts():
    mensaje = _invitacion(_token(), empresa="Óptica Núñez & Hijos", invita="José Peña")

    assert mensaje["Subject"] == "Invitación a Óptica Núñez & Hijos en AssetControl"
    assert "José Peña te invitó" in _partes(mensaje)[0]


# --- Envío (req. 6; plan §2): mismo cupo, nunca lanza, log sin datos ----------------------


class _Registro:
    def __init__(self, bloqueo: threading.Event | None = None, falla: Exception | None = None):
        self.mensajes = []
        self.bloqueo = bloqueo
        self.falla = falla

    def entregar(self, mensaje) -> None:
        if self.bloqueo is not None:
            self.bloqueo.wait(5)
        if self.falla is not None:
            raise self.falla
        self.mensajes.append(mensaje)


def _config(tmp_path) -> CorreoConfig:
    return CorreoConfig(modo="carpeta", remitente=REMITENTE, url_publica=URL, carpeta=tmp_path)


def _sin_datos(texto: str, token: str) -> None:
    for dato in (DESTINO, "invitada@", token, "invitacion#", EMPRESA, INVITA, "contador", URL):
        assert dato not in texto


def test_send_invitation_delivers_in_background_and_logs_only_type_and_request_id(tmp_path, caplog):
    registro = _Registro()
    correo = Correo(_config(tmp_path), transporte=registro)
    token = _token()

    with caplog.at_level(logging.DEBUG):
        resultado = correo.enviar_invitacion(
            DESTINO, token, empresa=EMPRESA, invita=INVITA, rol="contador", request_id="rid-inv"
        )
        assert correo.esperar(5)

    assert resultado is None
    assert [m["Subject"] for m in registro.mensajes] == [f"Invitación a {EMPRESA} en AssetControl"]
    assert registro.mensajes[0]["To"] == DESTINO
    assert f"{URL}/invitacion#{token}" in _partes(registro.mensajes[0])[0]
    assert [r.getMessage() for r in caplog.records] == [
        "Correo de invitación entregado (request_id=rid-inv)"
    ]
    _sin_datos(caplog.text, token)


def test_send_invitation_failure_never_raises_and_logs_only_the_type(tmp_path, caplog):
    correo = Correo(
        _config(tmp_path), transporte=_Registro(falla=OSError(f"fallo con {DESTINO} {EMPRESA}"))
    )
    token = _token()

    with caplog.at_level(logging.DEBUG):
        correo.enviar_invitacion(
            DESTINO, token, empresa=EMPRESA, invita=INVITA, rol="admin", request_id="rid-falla"
        )
        assert correo.esperar(5)

    assert [r.getMessage() for r in caplog.records] == [
        "Correo de invitación no enviado (request_id=rid-falla, tipo=OSError)"
    ]
    assert all(r.exc_info is None for r in caplog.records)
    _sin_datos(caplog.text, token)


def test_send_invitation_with_bad_recipient_in_the_thread_logs_only_the_type(tmp_path, caplog):
    registro = _Registro()
    correo = Correo(_config(tmp_path), transporte=registro)
    destino = "persona.invitada@ejemplo.test\r\nBcc: otra@ejemplo.test"
    token = _token()

    with caplog.at_level(logging.DEBUG):
        correo.enviar_invitacion(
            destino, token, empresa=EMPRESA, invita=INVITA, rol="contador", request_id="rid-x"
        )
        assert correo.esperar(5)

    assert registro.mensajes == []
    assert "Correo de invitación no enviado (request_id=rid-x, tipo=DestinoNoValido)" in (
        caplog.text
    )
    _sin_datos(caplog.text, token)


def test_send_invitation_shares_the_bounded_slot_with_recovery(tmp_path, caplog):
    bloqueo = threading.Event()
    registro = _Registro(bloqueo=bloqueo)
    correo = Correo(_config(tmp_path), transporte=registro, max_concurrencia=1)
    token = _token()

    with caplog.at_level(logging.DEBUG):
        correo.enviar_recuperacion(DESTINO, _token(), request_id="rid-rec")
        correo.enviar_invitacion(
            DESTINO, token, empresa=EMPRESA, invita=INVITA, rol="contador", request_id="rid-inv"
        )
        bloqueo.set()
        assert correo.esperar(5)

    assert correo.descartados == 1
    assert (
        "Correo de invitación descartado: sin cupo de envío (request_id=rid-inv, descartados=1)"
        in caplog.text
    )
    assert len(registro.mensajes) == 1
    _sin_datos(caplog.text, token)


def test_disabled_mail_ignores_the_invitation():
    correo = Correo(None)

    assert (
        correo.enviar_invitacion(
            DESTINO, _token(), empresa=EMPRESA, invita=INVITA, rol="contador", request_id="rid"
        )
        is None
    )
    assert correo.esperar(1)


# --- Cupo reservado (decisión del humano, 2026-12-08, opción A) -------------------------
# Las invitaciones tienen su propio semáforo (``MAX_INVITACIONES``) dentro del cupo global
# ``MAX_CONCURRENCIA``: una ráfaga de invitaciones con SMTP lento nunca ocupa todos los
# hilos y la recuperación y el aviso siempre tienen al menos uno.


def test_invitation_reserve_is_smaller_than_the_global_slot():
    from app.correo import MAX_CONCURRENCIA, MAX_INVITACIONES

    assert (MAX_CONCURRENCIA, MAX_INVITACIONES) == (4, 2)
    assert MAX_CONCURRENCIA - MAX_INVITACIONES >= 1


def test_full_invitation_slot_still_lets_recovery_and_notice_out(tmp_path, caplog):
    bloqueo = threading.Event()
    registro = _Registro(bloqueo=bloqueo)
    correo = Correo(_config(tmp_path), transporte=registro)
    tokens = [_token() for _ in range(3)]

    with caplog.at_level(logging.DEBUG):
        for numero, token in enumerate(tokens, start=1):
            correo.enviar_invitacion(
                DESTINO,
                token,
                empresa=EMPRESA,
                invita=INVITA,
                rol="contador",
                request_id=f"rid-inv-{numero}",
            )
        correo.enviar_recuperacion(DESTINO, _token(), request_id="rid-rec")
        correo.enviar_aviso_restablecimiento(DESTINO, None, request_id="rid-aviso")
        bloqueo.set()
        assert correo.esperar(5)

    # Dos invitaciones (el cupo de invitaciones) + recuperación + aviso; la tercera
    # invitación se descarta aunque quedaban hilos del cupo global.
    asuntos = sorted(m["Subject"] for m in registro.mensajes)
    assert len(registro.mensajes) == 4
    assert asuntos.count(f"Invitación a {EMPRESA} en AssetControl") == 2
    assert "Restablece tu contraseña de AssetControl" in asuntos
    assert "Se restableció el acceso a tu cuenta de AssetControl" in asuntos
    assert correo.descartados == 1
    descartes = [r for r in caplog.records if "descartado" in r.getMessage()]
    # El descarte solo lleva tipo, ``request_id`` y ``descartados``.
    assert [r.getMessage() for r in descartes] == [
        "Correo de invitación descartado: sin cupo de envío (request_id=rid-inv-3, descartados=1)"
    ]
    for token in tokens:
        _sin_datos(caplog.text, token)


def test_recovery_burst_cannot_starve_but_also_does_not_get_more_than_the_global_slot(tmp_path):
    bloqueo = threading.Event()
    registro = _Registro(bloqueo=bloqueo)
    correo = Correo(_config(tmp_path), transporte=registro)

    correo.enviar_invitacion(
        DESTINO, _token(), empresa=EMPRESA, invita=INVITA, rol="admin", request_id="rid-inv"
    )
    for numero in range(4):
        correo.enviar_recuperacion(DESTINO, _token(), request_id=f"rid-rec-{numero}")
    bloqueo.set()
    assert correo.esperar(5)

    # Comportamiento previo de la recuperación: el cupo global sigue siendo 4.
    assert len(registro.mensajes) == 4
    assert correo.descartados == 1


def test_invitation_slot_is_released_after_sending_and_after_failures(tmp_path, monkeypatch):
    registro = _Registro()
    correo = Correo(_config(tmp_path), transporte=registro)

    for _ in range(5):
        correo.enviar_invitacion(
            DESTINO, _token(), empresa=EMPRESA, invita=INVITA, rol="contador", request_id="rid"
        )
        assert correo.esperar(5)
    assert len(registro.mensajes) == 5

    # Fallo al arrancar el hilo: se devuelven los dos cupos.
    def sin_hilos(self):
        raise RuntimeError("sin hilos (sintético)")

    monkeypatch.setattr(threading.Thread, "start", sin_hilos)
    for _ in range(3):
        correo.enviar_invitacion(
            DESTINO, _token(), empresa=EMPRESA, invita=INVITA, rol="contador", request_id="rid"
        )
    monkeypatch.undo()
    assert correo.descartados == 0
    bloqueo = threading.Event()
    correo.transporte = _Registro(bloqueo=bloqueo)
    for _ in range(2):
        correo.enviar_invitacion(
            DESTINO, _token(), empresa=EMPRESA, invita=INVITA, rol="contador", request_id="rid"
        )
    bloqueo.set()
    assert correo.esperar(5)
    assert len(correo.transporte.mensajes) == 2
    assert correo.descartados == 0
