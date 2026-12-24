# Asistente de AssetControl (spec 033). Contexto de construcción: agente/
#   docker build -t assetcontrol-agente agente
# Node 24 ejecuta TypeScript directamente: no hay paso de compilación. Los secretos llegan del
# entorno de la plataforma.
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src ./src
USER node
EXPOSE 5100
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||5100)+'/agente/estado').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/main.ts"]
