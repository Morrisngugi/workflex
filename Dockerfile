# ============= BUILD STAGE =============
# FORCE COMPLETE REBUILD - Cache buster: 2026-02-21T04:57:00Z
# Simplified CORS is ACTIVE in src/index.ts
FROM cgr.dev/chainguard/node:22-dev AS builder

WORKDIR /app

# Install build tools needed for native modules and TypeScript compilation
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

# Install backend dependencies
COPY package*.json ./
RUN npm ci --no-audit && npm install -g typescript

# Build backend TypeScript
COPY tsconfig.json ./
COPY src ./src
COPY ormconfig.json ./
RUN npm run build

# ============= FRONTEND BUILD =============
FROM cgr.dev/chainguard/node:22-dev AS frontend-builder
WORKDIR /app/frontend

# Copy frontend files
COPY frontend/package*.json ./
RUN npm ci --no-audit

# Copy frontend source
COPY frontend .

# Build Next.js frontend
RUN npm run build

# ============= PRODUCTION DEPENDENCIES =============
FROM cgr.dev/chainguard/node:22-dev AS prod-deps
WORKDIR /app

# Install build tools for native modules
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

# Copy dependencies  
COPY package*.json ./
RUN npm ci --no-audit && npm prune --omit=dev

# ============= RUNTIME IMAGE =============
FROM cgr.dev/chainguard/node:22 AS runner
ENV NODE_ENV=production
WORKDIR /app

# Install only runtime dependencies for bcrypt
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/* /usr/local/lib/node_modules/npm

# Copy production dependencies
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package*.json ./
COPY ormconfig.json ./

# Copy built backend
COPY --from=builder /app/dist ./dist

# Copy built frontend
COPY --from=frontend-builder /app/frontend/.next ./frontend/.next
COPY --from=frontend-builder /app/frontend/public ./frontend/public
COPY --from=frontend-builder /app/frontend/package.json ./frontend/package.json

# Create uploads directory for profile images and documents
RUN mkdir -p /app/uploads/profiles /app/uploads/payslips /app/uploads/logos && \
    chmod 755 /app/uploads /app/uploads/profiles /app/uploads/payslips /app/uploads/logos

# Upgrade base OS packages to include latest security fixes
RUN apt-get update && apt-get upgrade -y && \
    rm -rf /var/lib/apt/lists/*

# Remove npm from runtime to reduce supply-chain CVEs (not needed at runtime)
RUN rm -rf /usr/local/lib/node_modules/npm

# Set ownership to the existing node user
RUN chown -R node:node /app

# Switch to non-root user
USER node

EXPOSE 4000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
    CMD node -e "require('http').get('http://localhost:4000', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

CMD ["node", "dist/index.js"]
