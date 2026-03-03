# ============= BUILD STAGE =============
# Backend API Dockerfile
# Build from backend directory context

FROM node:20-slim AS builder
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
FROM node:20-slim AS prod-deps
WORKDIR /app

# Copy dependencies  
COPY package*.json ./
RUN npm ci --omit=dev --no-audit

# Create uploads directory structure for runtime
RUN mkdir -p /app/uploads/profiles /app/uploads/payslips /app/uploads/logos /app/uploads/exports && \
    chmod -R 777 /app/uploads

# ============= RUNTIME IMAGE =============
FROM node:20-slim AS runner

# Install QPDF for PDF encryption
RUN apt-get update && \
    apt-get install -y --no-install-recommends qpdf && \
    rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
WORKDIR /app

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
