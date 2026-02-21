# ============= BUILD STAGE =============
# FORCE COMPLETE REBUILD - Cache buster: 2026-02-21T04:57:00Z
# Simplified CORS is ACTIVE in src/index.ts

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

# ============= FRONTEND BUILD =============
FROM cgr.dev/chainguard/node:latest-dev AS frontend-builder
WORKDIR /app/frontend

# Copy frontend files
COPY frontend/package*.json ./
RUN npm ci --no-audit

# Copy frontend source
COPY frontend .

# Build Next.js frontend
RUN npm run build

# ============= PRODUCTION DEPENDENCIES =============
FROM cgr.dev/chainguard/node:latest-dev AS prod-deps
WORKDIR /app

# Copy dependencies  
COPY package*.json ./
RUN npm ci --omit=dev --no-audit

# Create uploads directory structure for runtime
RUN mkdir -p /app/uploads/profiles /app/uploads/payslips /app/uploads/logos && \
    chmod -R 755 /app/uploads

# ============= RUNTIME IMAGE =============
# Use Chainguard image for minimal attack surface and zero CVEs
FROM cgr.dev/chainguard/node:latest AS runner
ENV NODE_ENV=production
WORKDIR /app

# Copy production dependencies
COPY --from=prod-deps --chown=nonroot:nonroot /app/node_modules ./node_modules
COPY --chown=nonroot:nonroot package*.json ./
COPY --chown=nonroot:nonroot ormconfig.json ./

# Copy built backend
COPY --from=builder --chown=nonroot:nonroot /app/dist ./dist

# Copy built frontend
COPY --from=frontend-builder --chown=nonroot:nonroot /app/frontend/.next ./frontend/.next
COPY --from=frontend-builder --chown=nonroot:nonroot /app/frontend/public ./frontend/public
COPY --from=frontend-builder --chown=nonroot:nonroot /app/frontend/package.json ./frontend/package.json

# Copy uploads directory structure
COPY --from=prod-deps --chown=nonroot:nonroot /app/uploads ./uploads

EXPOSE 4000

# Health check (distroless uses node directly)
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
    CMD ["/nodejs/bin/node", "-e", "require('http').get('http://localhost:4000', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"]

CMD ["dist/index.js"]
