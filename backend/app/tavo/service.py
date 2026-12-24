"""Lo que Tavo recuerda (spec 034).

Una nota solo se guarda cuando una persona lo confirma. Las de la empresa las guarda y quita
el admin, porque le llegan a todos: así nadie le cambia la memoria a los demás. Las personales
son de quien las escribió y nadie más las ve.
"""

import re
import uuid
from datetime import UTC, datetime

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.tavo.models import TavoNota

MIN_TEXTO, MAX_TEXTO = 3, 200
TOPES = {"empresa": 50, "personal": 20}
# Cédulas, teléfonos o tarjetas: no hacen falta para el inventario.
NUMERO_LARGO = re.compile(r"\d{7,}")

INVALIDA = (400, "solicitud_invalida", f"Escribe la nota en {MIN_TEXTO} a {MAX_TEXTO} letras.")
CON_DATOS = (400, "solicitud_invalida", "No guardes documentos, teléfonos ni números de cuenta.")
PROHIBIDO = (403, "prohibido", "Solo un administrador guarda notas para toda la empresa.")
NO_ENCONTRADO = (404, "no_encontrado", "Esa nota no existe.")
LLENA = (409, "memoria_llena", "La memoria está llena. Quita una nota que ya no sirva.")
ERRORES = (INVALIDA, CON_DATOS, PROHIBIDO, NO_ENCONTRADO, LLENA)


class ErrorNota(Exception):
    def __init__(self, error: tuple[int, str, str]) -> None:
        self.status, self.code, self.message = error
        super().__init__(self.message)


def _visibles(usuario_id: uuid.UUID):
    propia = and_(TavoNota.alcance == "personal", TavoNota.creada_por == usuario_id)
    return TavoNota.retirada_en.is_(None), or_(TavoNota.alcance == "empresa", propia)


def listar(session: Session, usuario_id: uuid.UUID) -> list[TavoNota]:
    consulta = select(TavoNota).where(*_visibles(usuario_id))
    return list(session.scalars(consulta.order_by(TavoNota.creada_en, TavoNota.id)))


def guardar(
    session: Session, body: object, *, tenant_id: uuid.UUID, usuario_id: uuid.UUID, es_admin: bool
) -> tuple[TavoNota, bool]:
    if not isinstance(body, dict) or set(body) != {"texto", "alcance"}:
        raise ErrorNota(INVALIDA)
    texto, alcance = body["texto"], body["alcance"]
    if not isinstance(texto, str) or "\x00" in texto or alcance not in ("empresa", "personal"):
        raise ErrorNota(INVALIDA)
    # En una sola línea: una nota no puede imitar otra sección de las instrucciones.
    texto = " ".join(texto.split())
    if not MIN_TEXTO <= len(texto) <= MAX_TEXTO:
        raise ErrorNota(INVALIDA)
    if NUMERO_LARGO.search(texto):
        raise ErrorNota(CON_DATOS)
    if alcance == "empresa" and not es_admin:
        raise ErrorNota(PROHIBIDO)
    # Dos guardados a la vez no pasan el tope ni duplican.
    session.scalar(select(func.pg_advisory_xact_lock(func.hashtextextended(str(tenant_id), 34))))
    mismas = [n for n in listar(session, usuario_id) if n.alcance == alcance]
    for nota in mismas:
        if nota.texto.casefold() == texto.casefold():
            return nota, False
    if len(mismas) >= TOPES[alcance]:
        raise ErrorNota(LLENA)
    nota = TavoNota(
        id=uuid.uuid4(), tenant_id=tenant_id, alcance=alcance, texto=texto, creada_por=usuario_id
    )
    session.add(nota)
    session.flush()
    return nota, True


def quitar(session: Session, id_: uuid.UUID, usuario_id: uuid.UUID, *, es_admin: bool) -> None:
    nota = session.scalars(
        select(TavoNota).where(TavoNota.id == id_, *_visibles(usuario_id))
    ).one_or_none()
    if nota is None:
        raise ErrorNota(NO_ENCONTRADO)
    if nota.alcance == "empresa" and not es_admin:
        raise ErrorNota(PROHIBIDO)
    nota.retirada_en = datetime.now(UTC)
    session.flush()


def vista(nota: TavoNota) -> dict[str, object]:
    return {
        "id": str(nota.id),
        "alcance": nota.alcance,
        "texto": nota.texto,
        "creada_en": nota.creada_en.isoformat(),
    }
