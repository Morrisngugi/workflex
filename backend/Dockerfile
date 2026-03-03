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
# Show qpdf binary dependencies for debugging
RUN ldd /usr/bin/qpdf

# ============= RUNTIME IMAGE =============
#Use Chainguard image for minimal attack surface and zero CVEs
FROM cgr.dev/chainguard/node:latest AS runner
ENV NODE_ENV=production
# Add library path for QPDF dependencies  
ENV LD_LIBRARY_PATH=/usr/lib/x86_64-linux-gnu:/lib/x86_64-linux-gnu:$LD_LIBRARY_PATH
WORKDIR /app

# Copy QPDF binary and ALL dependencies (entire lib directories for compatibility)
COPY --from=qpdf-stage /usr/bin/qpdf /usr/bin/qpdf
COPY --from=qpdf-stage /lib64/ld-linux-x86-64.so.2 /lib64/ld-linux-x86-64.so.2
COPY --from=qpdf-stage /usr/lib/x86_64-linux-gnu /usr/lib/x86_64-linux-gnu
COPY --from=qpdf-stage /lib/x86_64-linux-gnu /lib/x86_64-linux-gnu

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
