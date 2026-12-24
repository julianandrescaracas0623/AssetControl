# Tavo, el asistente de AssetControl

Servicio en Node.js 24 y TypeScript que responde preguntas sobre el inventario con un modelo de IA. El porqué está en [ADR-005](../docs/adr/ADR-005-asistente-en-node.md); las reglas, en las specs [033](../specs/033-asistente/spec.md) y [034](../specs/034-memoria-de-tavo/spec.md) (memoria y límites).

## Cómo funciona un mensaje

1. La web manda la conversación y el token de la persona a `POST /agente/mensajes` (`src/servidor.ts`).
2. El servicio le pregunta a Flask quién es y qué rol tiene, y lee sus notas de memoria (`src/api.ts`).
3. `src/agente.ts` le pasa al modelo la conversación y las herramientas de ese rol.
4. Si el modelo pide una herramienta, `src/herramientas.ts` valida los argumentos, consulta Flask y devuelve el resultado. Se repite, con un tope de 5 vueltas.
5. Vuelve el texto y, si aplica, un reporte o una nota **propuestos** que la persona confirma en la web.

## Correrlo

```bash
cd agente
npm ci
cp .env.example .env      # pon XAI_API_KEY; el archivo está fuera de git
npm run dev               # http://localhost:5100/agente/estado
```

Con la API de Flask en el puerto 5000 y `npm run dev` en `web/`, el botón «Tavo» aparece en la cabecera.

```bash
npm test                  # modelo de mentira: no gasta
npm run evaluar           # modelo real: gasta tokens
npm run evaluar precio    # solo los casos con ese nombre
```

## Agregar una herramienta

En `src/herramientas.ts`: descripción (es lo que lee el modelo para decidir), roles, entrada con zod y `ejecutar`. Devuelve solo lo necesario, y nunca escribas datos desde ahí. Agrega su prueba en `test/agente.test.ts` y una pregunta en `evals/casos.ts`.
