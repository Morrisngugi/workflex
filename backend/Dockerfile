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
RUN npm run build

# ============= PRODUCTION DEPENDENCIES =============
FROM cgr.dev/chainguard/node:latest-dev AS prod-deps
WORKDIR /app

# Copy dependencies  
COPY package*.json ./
RUN npm ci --omit=dev --no-audit

# Create uploads directory structure for runtime
RUN mkdir -p /app/uploads/profiles /app/uploads/payslips /app/uploads/logos /app/uploads/exports && \
    chmod -R 777 /app/uploads

# ============= QPDF STAGE (Debian for glibc compatibility) =============
FROM debian:12-slim AS qpdf-stage
RUN apt-get update && apt-get install -y --no-install-recommends qpdf && rm -rf /var/lib/apt/lists/*

# ============= RUNTIME IMAGE =============
# Use Chainguard image for minimal attack surface and zero CVEs
FROM cgr.dev/chainguard/node:latest AS runner
ENV NODE_ENV=production
WORKDIR /app

# Copy QPDF binary and dependencies from Debian build stage (glibc compatible)
COPY --from=qpdf-stage /usr/bin/qpdf /usr/bin/qpdf
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libqpdf*.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu/libjpeg.so* /usr/lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /lib/x86_64-linux-gnu/libz.so* /lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /lib/x86_64-linux-gnu/libgnutls.so* /lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /lib/x86_64-linux-gnu/libstdc++.so* /lib/x86_64-linux-gnu/
COPY --from=qpdf-stage /lib/x86_64-linux-gnu/libgcc_s.so* /lib/x86_64-linux-gnu/

# Copy production dependencies
COPY --from=prod-deps --chown=nonroot:nonroot /app/node_modules ./node_modules
COPY --chown=nonroot:nonroot package*.json ./
COPY --chown=nonroot:nonroot ormconfig.json ./

# Copy built backend
COPY --from=builder --chown=nonroot:nonroot /app/dist ./dist

# Copy uploads directory structure
COPY --from=prod-deps --chown=nonroot:nonroot /app/uploads ./uploads

EXPOSE 4000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
    CMD ["/usr/local/bin/node", "-e", "require('http').get('http://localhost:4000', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"]

CMD ["dist/index.js"]
