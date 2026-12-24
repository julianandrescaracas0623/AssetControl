# ADR-005: Asistente con IA en un servicio de Node.js aparte

- **Estado:** Propuesta
- **Fecha:** 2026-12-23

## Contexto
Se quiere un asistente que responda sobre el inventario y ayude a reportar daños, en la aplicación y después por WhatsApp. Flask corre con 2 procesos de 4 hilos; una respuesta del modelo puede tardar decenas de segundos.

## Decisión
El asistente es un servicio propio en Node.js y TypeScript (`agente/`), en el mismo dominio bajo `/agente`. No se conecta a la base: llama a la API de Flask con el token de quien escribe. No tiene ninguna herramienta que escriba: propone, y la persona confirma en la web.

El proveedor es Grok, detrás de una interfaz de un solo método. Cambiarlo por otro compatible con la Responses API son dos variables (`MODELO`, `MODELO_URL`).

## Alternativas consideradas
- **Dentro de Flask:** cada conversación ocuparía uno de los 8 hilos mientras responde el modelo.
- **Conexión directa a la base:** habría que repetir los permisos y la separación por empresa.
- **Un marco de agentes:** el ciclo son unas 30 líneas; un marco escondería justo lo que hay que controlar.

## Consecuencias
- Se gana: los permisos siguen en un solo lugar, y una falla del asistente no afecta la aplicación.
- Se paga: un segundo servicio que desplegar y un costo por uso.
- Riesgo: las preguntas y datos de activos salen hacia el proveedor. Queda apagado hasta poner la llave, y la empresa debe aprobarlo antes.
