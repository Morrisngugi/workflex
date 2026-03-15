# ============= BUILD STAGE =============
# Backend API Dockerfile
# Build from backend directory context

FROM cgr.dev/chainguard/node:latest-dev AS builder
WORKDIR /app

# Install backend dependencies
COPY package*.json ./
RUN npm ci --no-audit


# Build backend TypeScript
COPY tsconfig.json ./
COPY src ./src
COPY ormconfig.json ./
COPY migrations ./migrations
RUN npm run build

# Debug: List contents of /app/dist after build (builder stage)
RUN ls -l /app/dist

# ============= QPDF STAGE =============
# Use Debian to get QPDF binary
FROM debian:12-slim AS qpdf-stage
RUN apt-get update && \
    apt-get install -y --no-install-recommends qpdf && \
    rm -rf /var/lib/apt/lists/*

# ============= PRODUCTION DEPENDENCIES =============
FROM cgr.dev/chainguard/node:latest-dev AS prod-deps
WORKDIR /app

# Copy dependencies
COPY package*.json ./
RUN npm ci --omit=dev --no-audit

# Create uploads directory structure for runtime
RUN mkdir -p /app/uploads/profiles /app/uploads/payslips /app/uploads/logos /app/uploads/exports && \
    chmod -R 777 /app/uploads

# ============= RUNTIME IMAGE =============
# Use distroless with Debian for glibc compatibility (same as frontend) - zero vulnerabilities
FROM gcr.io/distroless/nodejs20-debian12:nonroot AS runner

ENV NODE_ENV=production
# Force cache invalidation - change this value to force rebuild
ENV CACHEBUST=2026-03-14-debug
WORKDIR /app

# Copy QPDF binary from Debian stage
COPY --from=qpdf-stage /usr/bin/qpdf /usr/bin/qpdf
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libqpdf.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libjpeg.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libgnutls.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libp11-kit.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libidn2.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libunistring.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libtasn1.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libnettle.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libhogweed.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libgmp.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libffi.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /lib/x86_64-linux-gnu/libz.so* /lib/x86_64-linux-gnu/

# Copy production dependencies
COPY --from=prod-deps --chown=nonroot:nonroot /app/node_modules ./node_modules/
COPY --from=prod-deps --chown=nonroot:nonroot /app/package*.json ./
COPY --from=builder --chown=nonroot:nonroot /app/ormconfig.json ./



# Copy built backend
COPY --from=builder --chown=nonroot:nonroot /app/dist ./dist/

# Copy migrations directory for database migrations
COPY --from=builder --chown=nonroot:nonroot /app/migrations ./migrations/

# Copy uploads directory structure
COPY --from=prod-deps --chown=nonroot:nonroot /app/uploads ./uploads/

EXPOSE 4000

CMD ["dist/startup.js"]
