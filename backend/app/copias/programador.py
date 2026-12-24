"""Copias automáticas sin tarea externa (spec 030).

El contenedor no tiene ``cron`` y el rol de la aplicación no puede listar empresas (RLS), así
que cada proceso atiende a las empresas que ha visto usar la aplicación: una revisión cada
``INTERVALO`` hace la copia al cambiar el día en Colombia. Si el servidor se reinició de
noche, sale con el primer uso. Una empresa que nadie usó no tiene nada nuevo que copiar.

Con varios procesos, el candado de ``service.crear`` deja pasar a uno solo.
"""

import logging
import threading
import uuid
from datetime import date, datetime

from flask import Flask

from app.activos.exportar import HORA_COLOMBIA
from app.copias import service

logger = logging.getLogger("assetcontrol.copias")

INTERVALO = 600.0


class Programador:
    def __init__(self, app: Flask, intervalo: float = INTERVALO) -> None:
        self._app = app
        self._intervalo = intervalo
        # Empresa -> último día (Colombia) ya resuelto; ``None`` = pendiente.
        self._dias: dict[uuid.UUID, date | None] = {}
        self._cerrojo = threading.Lock()
        self._despertar = threading.Event()
        self._hilo: threading.Thread | None = None

    def visto(self, tenant_id: uuid.UUID) -> None:
        """Lo llama cada petición con sesión: solo la primera de cada empresa hace algo."""
        if tenant_id in self._dias:
            return
        with self._cerrojo:
            self._dias.setdefault(tenant_id, None)
            if self._hilo is None:
                self._hilo = threading.Thread(target=self._ciclo, name="copias", daemon=True)
                self._hilo.start()
        self._despertar.set()

    def _ciclo(self) -> None:
        while True:
            self._despertar.wait(self._intervalo)
            self._despertar.clear()
            self.revisar()

    def revisar(self) -> None:
        """Una pasada. Un fallo queda en el registro y se reintenta en la siguiente."""
        hoy = datetime.now(HORA_COLOMBIA).date()
        for tenant_id, dia in list(self._dias.items()):
            if dia == hoy:
                continue
            try:
                with self._app.app_context():
                    if service.crear(self._app, tenant_id):
                        logger.info("Copia de seguridad automática creada (%s).", tenant_id)
                self._dias[tenant_id] = hoy
            except Exception as exc:
                logger.error("Falló la copia automática (%s, %s).", tenant_id, type(exc).__name__)
