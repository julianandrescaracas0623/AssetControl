# ADR-006: Tavo por WhatsApp con acceso delegado de corta duración

- **Estado:** Propuesta
- **Fecha:** 2026-12-24

## Contexto
Tavo (ADR-005) usa el token de la sesión web de quien escribe. Por WhatsApp no hay sesión: llega un número de teléfono, en un mensaje firmado por Meta. Tavo debe seguir viendo y haciendo solo lo que esa persona puede, y nada debe aplicarse sin que ella lo confirme.

## Decisión
- Cada número de WhatsApp de Tavo pertenece a una empresa. Así, encontrar a la persona por su número es una consulta dentro de esa empresa, con su RLS, sin funciones `acceso.*` entre empresas.
- La persona vincula su número desde la app con un código de un solo uso que envía por WhatsApp.
- Por cada mensaje, el servicio de Tavo pide a Flask, con un secreto compartido, un JWT de acceso de 5 minutos para ese número. Flask relee el vínculo y la membresía como en cualquier petición.
- Con ese token, Tavo usa la misma API que la web. Al pulsar un botón de confirmación, el servicio de Tavo envía la petición que la persona confirmó. Es el único caso en que el agente escribe: lo dispara la persona, desde su número, sobre una propuesta hecha a ella. Las herramientas del modelo siguen sin poder escribir.

## Alternativas consideradas
- **Buscar el número entre todas las empresas** con una función `acceso.*`: un solo número de Tavo para todas, pero suma una función privilegiada, su política y su huella en el catálogo.
- **Guardar en el agente una credencial larga por número:** el agente pasaría a tener estado y secretos de larga vida.
- **Que la persona inicie sesión por WhatsApp:** pediría contraseñas en un chat.
- **Confirmar en la web lo propuesto por WhatsApp:** seguro, pero rompe el uso desde el celular, que es el motivo del canal.

## Consecuencias
- Se gana: los permisos siguen en Flask; revocar corta el siguiente mensaje, y el último token vence en 5 minutos.
- Se paga: un secreto compartido más, una empresa por número de WhatsApp y un servicio que, por primera vez, envía escrituras.
- Riesgo: quien tenga `AGENTE_SECRETO` puede obtener el acceso de cualquier número vinculado de la empresa. Vive solo en las variables de Flask y del agente, y se rota cambiándolo en ambos.
