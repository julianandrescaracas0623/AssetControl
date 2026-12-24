# Spec 035 — Tavo por WhatsApp

**Estado:** implementada en `feat/tavo-whatsapp` (2026-12-24), por pedido del humano: que Tavo funcione también desde WhatsApp y entregue reportes por ahí. Falta probarla con una app de Meta real.

## Decisiones

- **D1. El mismo Tavo, otro canal.** WhatsApp usa el mismo agente, las mismas herramientas y los mismos permisos que el chat de la web. Solo cambia por dónde entra y sale el mensaje.
- **D2. Un número de Tavo por empresa.** El número de WhatsApp de Tavo pertenece a una empresa (`WHATSAPP_EMPRESA`). Así todo se busca dentro de esa empresa, con su RLS, sin funciones de acceso entre empresas. Hoy se configura uno.
- **D3. Un número de persona, una persona.** Se vincula desde la app: «Tavo en WhatsApp», en el menú de la cuenta, da un código `TAVO-XXXX-XXXX` y un enlace que abre WhatsApp con el mensaje escrito. El código vale 10 minutos y una sola vez. Vincular un número lo quita de quien lo tuviera, y el número nuevo de una persona reemplaza al anterior.
- **D4. Tavo actúa como esa persona.** Por cada mensaje, el servicio de Tavo pide a Flask un acceso de 5 minutos para el número. Flask vuelve a comprobar que la persona, su membresía y la empresa siguen activas. Desvincular, desactivar a la persona o la empresa corta los mensajes siguientes.
- **D5. Ningún cambio sin confirmar.** Las tarjetas de la web llegan como botones: «Confirmar», «Descargar», «Recordar» o «Enviar reporte», y «Descartar». El texto que acompaña los botones lo arma el código con la propuesta, no el modelo. Solo vale el botón pulsado desde el mismo número, una vez y en los 15 minutos siguientes. Al pulsarlo, el servicio de Tavo envía la misma petición que enviaría la web, con el acceso de esa persona.
- **D6. Los reportes llegan como documento.** «Descargar» baja el Excel o el PDF con el acceso de la persona y lo envía en el chat.
- **D7. Datos mínimos.** Flask guarda del número su HMAC y los últimos 4 dígitos; del código, su HMAC. El número nunca va al modelo ni al registro. La conversación vive 30 minutos en la memoria del servicio y no se guarda. Los vínculos no van en las copias de seguridad.
- **D8. Solo mensajes firmados.** El servicio descarta todo webhook cuya firma `X-Hub-Signature-256` no corresponda al secreto de la app de Meta, y todo mensaje de otro número de Meta. Flask atiende `/canales/whatsapp/*` solo con el secreto compartido `AGENTE_SECRETO`.
- **D9. Apagado por defecto.** Sin sus variables, las rutas no existen (404) y el menú no muestra la opción.

## Requisitos

1. Tabla `whatsapp_vinculo` (`0041_whatsapp_vinculo`) con RLS por empresa.
2. Con sesión, los dos roles: `GET`, `POST` y `DELETE /whatsapp/vinculo`.
3. Servicio de Tavo (`X-Agente-Secreto`): `POST /canales/whatsapp/vincular`, `/acceso` y `/desvincular`.
4. Agente: `GET /agente/whatsapp` (verificación de Meta) y `POST /agente/whatsapp`. Responde 200 enseguida; atiende los mensajes de un número en orden; un mensaje repetido se atiende una vez.
5. Mismos topes diarios por persona que en la web. Cinco códigos malos seguidos desde un número lo bloquean una hora.
6. Escribir «desvincular» desvincula el número.

## Límites conocidos

- WhatsApp solo deja responder libremente durante las 24 horas siguientes al último mensaje de la persona. Tavo responde; no escribe primero.
- Las propuestas, la conversación y el bloqueo por códigos viven en memoria: al reiniciar el servicio se pierden.
- Los datos pasan por Meta además del proveedor del modelo. La empresa debe aprobarlo antes de usarlo con datos reales.
- Quien tenga `AGENTE_SECRETO` puede obtener el acceso de cualquier número vinculado de la empresa: va solo en las variables de Flask y del agente.
