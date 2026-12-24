# Spec 027 — Contar por lugar y escaneo continuo

**Estado:** implementada en `feat/conteo-por-lugar` (2026-12-22), por pedido del humano: el conteo «se ve muy feo» y verificar y confirmar uno a uno «es muy tedioso». Diseño aprobado ese día.

## Problema

Contar un activo pedía abrirlo, confirmarlo y volver. En el conteo de noviembre la mediana fue de unos 11 segundos por activo. La pantalla no ayudaba a distinguir cosas parecidas.

## Decisiones

- **D1. Dos formas de contar**, las dos válidas: tocar en la lista lo que se ve o escanear. Queda registrado cuál se usó (`metodo`: `lista` o `escaneo`) en `datos` del evento `verificado`. Una verificación sin `metodo` se hizo una por una.
- **D2. Sin «Marcar todos».** Contar es haber visto cada cosa.
- **D3. El escaneo confirma solo** en el teléfono cuando el activo está registrado en el lugar donde se cuenta. Cambia la regla «nada se confirma solo» (spec 015), que sigue para lo que necesita una decisión: activo de otro lugar, dado de baja o código desconocido.
- **D4. Sin migración.** El método vive en el JSON del evento.

## Requisitos

1. `GET /sesiones/{id}/lugares/{ubicacion_id}` devuelve los activos vigentes de ese lugar con su última verificación en la sesión (R3). `precio_compra` solo para el admin (P13). Otro tenant: `404`.
2. `POST /sesiones/{id}/verificaciones/lote` guarda de 1 a 25 verificaciones con las reglas de la spec 006 (R2, R4–R8). Un activo dado de baja o inexistente sale en su resultado y no impide guardar los demás. Un `id` usado para otro activo rechaza el lote entero.
3. La cantidad de consultas de los dos no crece con los activos.
4. Marcar no envía nada: cuenta cuando el servidor responde (ADR-002). Lo marcado sobrevive en la pestaña si se sale y se vuelve.
5. Sin respuesta, lo marcado sigue por guardar y se reintenta con el mismo `id`.
6. Lo guardado no se desmarca. Cambiarlo desde la ficha es otra verificación.
7. La ficha muestra foto, categoría, marca, modelo, serial y, al admin, precio. «No aplica» no se muestra. Desde ella se reporta daño, otro lugar y nota.
8. En el computador, el lector USB marca aunque el foco esté en una tarjeta, y su Enter no la desmarca.

## Tamaños de controles (mismo pedido: «se ven muy grandes y pesados»)

- Teléfono: control 44 px (antes 48), acción 48 px (antes 56), fila 52 px (antes 56).
- Computador: control 36 px y acción 40 px, también en el conteo (antes 48 y 56).
- Sin sombra en campos y botones; la acción principal pasa de seminegrita a media. El borde del campo no se aclara: bajaría de 3:1.

## No incluye

Conteo sin conexión, deshacer una verificación guardada ni cambios en el informe.
