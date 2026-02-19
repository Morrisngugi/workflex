# ============= BUILD STAGE =============
FROM node:20-alpine3.20 AS builder

WORKDIR /app

# Install build tools needed for native modules and TypeScript compilation
RUN apk add --no-cache --virtual .build-deps python3 make g++

# Install backend dependencies
COPY package*.json ./
RUN npm ci --no-audit && npm install -g typescript

# Build backend TypeScript
COPY tsconfig.json ./
COPY src ./src
COPY ormconfig.json ./
RUN npm run build

# ============= FRONTEND BUILD =============
FROM node:20-alpine3.20 AS frontend-builder
WORKDIR /app/frontend

# Copy frontend files
COPY frontend/package*.json ./
RUN npm ci --no-audit

# Copy frontend source
COPY frontend .

# Build Next.js frontend
RUN npm run build

# ============= PRODUCTION DEPENDENCIES =============
FROM node:20-alpine3.20 AS prod-deps
WORKDIR /app

# Install build tools for native modules
RUN apk add --no-cache --virtual .build-deps python3 make g++

# Copy dependencies  
COPY package*.json ./
RUN npm ci --no-audit && npm prune --omit=dev

# ============= RUNTIME IMAGE =============
FROM node:20-alpine3.20 AS runner
ENV NODE_ENV=production
WORKDIR /app

# Install runtime dependencies for native modules
RUN apk add --no-cache python3 make g++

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
COPY --from=frontend-builder /app/frontend/next.config.ts ./frontend/next.config.ts

# Create uploads directory for profile images and documents
RUN mkdir -p /app/uploads/profiles /app/uploads/payslips /app/uploads/logos && \
    chmod 755 /app/uploads /app/uploads/profiles /app/uploads/payslips /app/uploads/logos

# Upgrade base OS packages to include latest security fixes
RUN apk upgrade --no-cache

# Remove npm from runtime to reduce supply-chain CVEs (not needed at runtime)
RUN rm -rf /usr/local/lib/node_modules/npm

# Create non-root user and set ownership
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app

EXPOSE 4000
CMD ["node", "dist/index.js"]
