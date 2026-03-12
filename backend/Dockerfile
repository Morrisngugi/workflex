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
# Use Chainguard for zero vulnerabilities and minimal attack surface
FROM cgr.dev/chainguard/node:latest

ENV NODE_ENV=production
# Force cache invalidation - change this value to force rebuild
ENV CACHEBUST=2026-03-03-v4
WORKDIR /app

# Copy qpdf binary and dependencies from the Debian stage if needed for PDF operations
COPY --from=qpdf-stage /usr/bin/qpdf /usr/local/bin/qpdf
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libqpdf.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libjpeg.so* /usr/lib/x86_64-linux-gnu/

# Copy production dependencies from prod-deps stage
COPY --from=prod-deps /app/node_modules ./node_modules/
COPY --from=prod-deps /app/package*.json ./

# Copy ormconfig from builder stage
COPY --from=builder /app/ormconfig.json ./

# Copy built backend from builder stage
COPY --from=builder /app/dist ./dist/

# Copy migrations directory for runtime
COPY --from=builder /app/migrations ./migrations/

# Copy uploads directory structure
COPY --from=prod-deps /app/uploads ./uploads/

EXPOSE 4000

CMD ["node", "dist/startup.js"]
