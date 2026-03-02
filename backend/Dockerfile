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

# ============= QPDF STAGE (Alpine for build only) =============
FROM alpine:3.19 AS qpdf-stage
RUN apk add --no-cache qpdf

# ============= RUNTIME IMAGE =============
# Use Chainguard image for minimal attack surface and zero CVEs
FROM cgr.dev/chainguard/node:latest AS runner
ENV NODE_ENV=production
WORKDIR /app

# Copy QPDF binary and dependencies from Alpine build stage
COPY --from=qpdf-stage /usr/bin/qpdf /usr/bin/qpdf
COPY --from=qpdf-stage /usr/lib/libqpdf*.so* /usr/lib/
COPY --from=qpdf-stage /usr/lib/libjpeg.so* /usr/lib/
COPY --from=qpdf-stage /lib/libz.so* /lib/
COPY --from=qpdf-stage /lib/ld-musl-x86_64.so* /lib/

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
