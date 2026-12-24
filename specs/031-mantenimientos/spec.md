# Spec 031 — Mantenimientos y calibraciones

**Estado:** implementada en `feat/mantenimientos` (2026-12-23), por pedido del humano.

## Problema

Los equipos necesitan mantenimiento o calibración cada cierto tiempo y hay que guardar el soporte. No había dónde ver qué está vencido.

## Decisiones

- **D1. Plan y visita separados.** El plan dice cada cuántos meses y la próxima fecha; hay uno por activo y tipo. La visita es lo hecho: fecha, quién, nota y soporte.
- **D2. Una visita cubre varios activos** (hasta 100): el técnico deja un solo informe.
- **D3. La próxima fecha solo avanza:** al registrar, pasa a la fecha de la visita más la frecuencia. Cargar visitas viejas no vence un plan al día. Anular una visita no la mueve.
- **D4. El soporte se puede agregar después** y cambiar. PDF, JPG o PNG de hasta 10 MB; el tipo se mira en el contenido y siempre se entrega como descarga.
- **D5. El aviso está en el Inicio:** vencidos y próximos 30 días. Avisar por correo o WhatsApp queda para el bot.
- **D6. Programar y registrar es del admin.** El contador lo consulta en la ficha.
- **D7. No se siembra ningún plan:** cada cuánto le toca a cada equipo lo define la clínica.

## Requisitos

1. Pantalla con cuatro listas: vencidos, próximos 30 días, al día y sin programar, con búsqueda y selección múltiple.
2. Programar varios es todo o nada. Los dados de baja no salen ni se programan.
3. Reintentar un registro con el mismo `id` no lo duplica. Si solo falla el soporte, la visita queda guardada y la pantalla lo dice.
4. Las tres tablas entran en las copias de seguridad (spec 030); los archivos de soporte, no.

Migración `0038_mantenimientos`.
