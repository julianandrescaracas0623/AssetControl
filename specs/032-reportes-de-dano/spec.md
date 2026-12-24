# Spec 032 — Reportes de daño

**Estado:** implementada en `feat/reportes` (2026-12-23), por pedido del humano. Es la base del bot de WhatsApp, que usará la misma función con `canal = 'whatsapp'`.

## Problema

Cuando algo se dañaba, el aviso iba de palabra o por chat y no quedaba en el activo.

## Decisiones

- **D1. Cualquiera reporta, el admin atiende.** El contador reporta desde la ficha y ahí mismo ve en qué va.
- **D2. Reportar no cambia el estado del activo ni el conteo.** Enviarlo a reparación sigue siendo decisión del admin.
- **D3. Cerrar es final:** resuelto o descartado, con una respuesta opcional. Si vuelve a fallar, se hace otro reporte. Nada se borra.
- **D4. Foto opcional,** procesada como las demás (sin metadatos). La cambia quien reportó o un admin mientras esté abierto.
- **D5. El aviso está en el Inicio** del admin («Daños por atender»), solo si hay alguno.

## Requisitos

1. Reintentar con el mismo `id` no duplica. Si solo falla la foto, el reporte queda enviado y la pantalla lo dice.
2. Un activo dado de baja no se reporta.
3. Si otra persona ya lo cerró, responde `409 reporte_cerrado` y la pantalla lo avisa.
4. La tabla entra en las copias de seguridad (spec 030).

Migración `0039_reportes`.
