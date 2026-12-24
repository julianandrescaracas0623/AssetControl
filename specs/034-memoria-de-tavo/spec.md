# Spec 034 — Memoria y límites de Tavo

**Estado:** implementada en `feat/asistente` (2026-12-23), por pedido del humano: que no se salga del tema y que vaya aprendiendo. Falta evaluarla con el modelo real.

## Decisiones

- **D1. Aprende con notas, no entrenando el modelo.** Una nota es una frase corta («el pitufo es el compresor BD-200»). Tavo las lee en cada conversación.
- **D2. Nada se recuerda a escondidas.** Tavo propone la nota y la persona pulsa «Recordar». Se ven y se quitan en «Memoria», dentro del chat.
- **D3. Dos alcances.** `empresa`: la ven todos y solo la guarda o quita un administrador. `personal`: solo la ve, guarda y quita quien la escribió.
- **D4. Una nota no manda.** Llega al modelo como dato, entre comillas y en una línea. Los permisos los decide Flask, así que ninguna nota da acceso a algo. Si contradice al inventario, vale el inventario.
- **D5. Topes:** 200 letras por nota, 50 de la empresa y 20 personales. Se rechazan las que traen 7 dígitos seguidos o más (documentos, teléfonos, cuentas).
- **D6. No salirse del tema tiene dos barreras en el código,** además de las instrucciones. Si el modelo reconoce que la pregunta es ajena, la respuesta es un texto fijo. Si no la reconoce y escribe más de 400 letras sin haber traído ningún dato, se descarta y sale el mismo texto.
- **D7. Una respuesta a la vez por persona,** y de la conversación se mandan los últimos 8.000 caracteres.

## Requisitos

1. `GET`, `POST` y `DELETE /tavo/notas`, con sesión. Tabla `tavo_nota` (`0040_tavo_nota`), con RLS por empresa. Quitar marca `retirada_en`.
2. Repetir una nota devuelve la que ya existe (200). Llena responde 409 `memoria_llena`.
3. Las notas van en la copia de seguridad.
4. Si la memoria no se puede leer, Tavo responde sin ella.

## Límites conocidos

- Una respuesta ajena de menos de 400 letras puede pasar si el modelo desobedece. `npm run evaluar` mide cuánto ocurre.
- Los administradores no ven las notas personales de otros.
- Los topes diarios viven en memoria y el total es de todo el servicio, no por empresa.
