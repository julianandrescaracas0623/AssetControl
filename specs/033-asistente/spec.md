# Spec 033 — Asistente con IA

**Estado:** implementada en `feat/asistente` (2026-12-23), por pedido del humano, que eligió Grok. Falta evaluarla con el modelo real. Arquitectura en [ADR-005](../../docs/adr/ADR-005-asistente-en-node.md).

## Decisiones

- **D1. Solo lee.** Atiende todo lo de AssetControl, solo leyendo, con el permiso de quien pregunta. Busca y lista activos (por ubicación, categoría o estado), ve uno y su historial, ubicaciones, categorías, valor, conteos, informes, discrepancias, datos por completar, equipo (sin nombres) y copias. Explica cómo se hace algo con una guía de las pantallas (`agente/src/guia.ts`). También propone cambios: enviar a reparación o reactivar, mover, dar de baja, corregir datos, programar o registrar mantenimientos, atender daños y resolver discrepancias. El código arma la tarjeta con lo que leyó (antes y después) y la web envía la petición, tal cual y con la sesión de la persona, solo al pulsar «Confirmar». Los permisos los sigue decidiendo Flask: Tavo nunca puede más que quien le habla. Propone además un reporte de daño, una nota ([spec 034](../034-memoria-de-tavo/spec.md)) o una descarga: la lista de activos en Excel o el informe de un conteo en Excel o PDF, solo para el administrador, y la web la baja con la sesión de la persona al pulsar «Descargar». La propuesta se envía con un botón, desde la web y con la sesión de la persona.
- **D2. Permisos de quien pregunta.** Flask decide. Además, al contador no se le ofrecen las herramientas del admin, y los precios no llegan al modelo en sus conversaciones.
- **D3. Al proveedor va lo mínimo:** sin nombres de personas, correos ni identificadores internos. Se pide no guardar la conversación (`store: false`).
- **D4. No se guarda la conversación** en AssetControl. El registro anota herramientas, tokens y tiempo; nunca lo que se escribió.
- **D5. Topes de gasto:** 60 mensajes por persona y 500 en total al día, 5 vueltas por respuesta, una respuesta a la vez por persona. Viven en memoria: el tope firme se pone en la consola del proveedor.
- **D6. Apagado por defecto.** Sin llave, el botón no aparece.
- **D7. Los textos del inventario son datos, no órdenes.** Como no hay herramientas que escriban, una orden escondida en un reporte no puede cambiar nada.
- **D8. Se llama Tavo** y su figura es el marco del lector con una cara. Cambia de gesto: busca, encontró o no encontró. Se presenta siempre como IA.

## Requisitos

1. `GET /agente/estado` dice si está disponible. `POST /agente/mensajes` recibe hasta 20 mensajes y devuelve `texto`, `propuesta`, `gesto` y `activos` mencionados.
2. Un token vencido responde 401 y la web lo renueva y repite. Un fallo del modelo responde 502 sin detalles y se puede reintentar.
3. `npm run evaluar` corre las preguntas de `agente/evals/casos.ts` contra el modelo real con un inventario de mentira.

## Pendiente

- Correr la evaluación con la llave y ajustar las instrucciones.
- WhatsApp: vincular el teléfono con la cuenta y recibir los mensajes de Meta.
