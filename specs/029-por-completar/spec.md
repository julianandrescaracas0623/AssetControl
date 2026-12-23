# Spec 029 — Bandeja «Por completar»

**Estado:** implementada en `feat/por-completar` (2026-12-23), por pedido del humano.

## Problema

Completar un dato pedía abrir la ficha, editar y guardar, activo por activo. En producción había 49 activos en $ 0 y los 211 con fecha de compra tenían la del día en que se registraron.

## Decisiones

- **D1. Cinco listas:** precio, fecha, serial, marca y foto, con cuántos faltan.
- **D2. Qué es faltar.** Precio en 0. Fecha vacía o igual al día del registro (hora de Colombia). Serial o marca vacíos. Sin foto principal. Los dados de baja no entran. Un activo comprado el mismo día en que se registró sigue saliendo en «Fecha»: es una revisión, no un error.
- **D3. «No aplica»** en serial y marca se guarda como texto, para que la lista se pueda terminar. Se aparta de la spec 022, cuya alta manda `NULL`; el resto de la app ya lo muestra igual.
- **D4. Solo con el año se guarda el 1 de enero** de ese año, y la pantalla lo dice.
- **D5. Solo admin:** lleva precios.

## Requisitos

1. `GET /activos/por-completar?falta=` devuelve los primeros 100 por nombre, con foto, y los cinco conteos. La cantidad de consultas no crece con los activos.
2. Enter guarda y pasa al siguiente sin esperar la respuesta. Un error se ve en su fila y conserva lo escrito.
3. Elegir varios les pone el mismo valor. Cada uno se guarda con el `PATCH` de siempre: `If-Match`, evento en su historial y sin pisar un cambio ajeno (412).
4. Lo guardado queda a la vista hasta «Quitar los guardados»: la lista no se mueve mientras se escribe.

Sin migración.
