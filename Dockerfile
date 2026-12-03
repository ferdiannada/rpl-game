# Stage 1: Build Frontend SPA
FROM node:22-alpine AS frontend-builder
WORKDIR /src/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build

# Stage 2: Build Static Go Backend
FROM golang:1.24-alpine AS backend-builder
WORKDIR /src/backend

COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server

# Stage 3: Minimal Production Runtime
FROM alpine:3.21
WORKDIR /app

RUN apk add --no-cache ca-certificates tzdata wget \
  && addgroup -S appgroup \
  && adduser -S appuser -G appgroup

COPY --from=backend-builder /out/server /app/server
COPY --from=frontend-builder /src/frontend/dist /app/frontend/dist

ENV PORT=3000 \
    FRONTEND_DIST=/app/frontend/dist \
    TZ=Asia/Jakarta

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

USER appuser
CMD ["/app/server"]
