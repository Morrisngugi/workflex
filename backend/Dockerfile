# ============= BUILD STAGE =============
# Backend API Dockerfile
# Build from backend directory context

FROM node:20-bookworm-slim AS builder
WORKDIR /app

# Install backend dependencies
COPY package*.json ./
RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 make g++ && \
    npm ci --no-audit && \
    apt-get purge -y --auto-remove python3 make g++ && \
    rm -rf /var/lib/apt/lists/*


# Build backend TypeScript
COPY tsconfig.json ./
COPY src ./src
COPY ormconfig.json ./
COPY migrations ./migrations
RUN npm run build

# Debug: List contents of /app/dist after build (builder stage)
RUN ls -l /app/dist

# ============= PRODUCTION DEPENDENCIES =============
FROM node:20-bookworm-slim AS prod-deps
WORKDIR /app

# Copy dependencies
COPY package*.json ./
RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 make g++ && \
    npm ci --omit=dev --no-audit && \
    apt-get purge -y --auto-remove python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

# Create uploads directory structure for runtime
RUN mkdir -p /app/uploads/profiles /app/uploads/payslips /app/uploads/logos /app/uploads/exports && \
    chmod -R 777 /app/uploads

# ============= RUNTIME IMAGE =============
# Use Debian glibc at runtime so native Node modules and QPDF dependencies
# are selected from the actual target architecture.
FROM node:20-bookworm-slim AS runner

ENV NODE_ENV=production
WORKDIR /app

RUN apt-get update && \
    apt-get install -y --no-install-recommends qpdf ca-certificates && \
    rm -rf /var/lib/apt/lists/*

# Copy production dependencies
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules/
COPY --from=prod-deps --chown=node:node /app/package*.json ./
COPY --from=builder --chown=node:node /app/ormconfig.json ./



# Copy built backend
COPY --from=builder --chown=node:node /app/dist ./dist/

# Copy migrations directory for database migrations
COPY --from=builder --chown=node:node /app/migrations ./migrations/

# Copy uploads directory structure
COPY --from=prod-deps --chown=node:node /app/uploads ./uploads/

USER node

EXPOSE 4000

CMD ["node", "dist/startup.js"]
