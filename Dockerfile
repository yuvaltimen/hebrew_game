# syntax=docker/dockerfile:1.7

# ---- Build frontend ----
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
COPY server ./server
RUN npm run build

# ---- Runtime ----
FROM node:22-slim
WORKDIR /var/task

# Lambda Web Adapter — runs as a Lambda Extension in /opt/extensions
# and proxies Lambda invocations to the HTTP server on PORT.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.0 /lambda-adapter /opt/extensions/lambda-adapter

ENV PORT=8080
ENV AWS_LWA_READINESS_CHECK_PATH=/api/health
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY server ./server
COPY src ./src
COPY tsconfig.json ./

CMD ["npx", "tsx", "server/index.ts"]