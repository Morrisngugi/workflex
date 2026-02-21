# Frontend Next.js Docker Image for Railway
# This Dockerfile is located in the frontend directory
FROM cgr.dev/chainguard/node:latest-dev AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies  
RUN npm ci --no-audit --ignore-scripts --legacy-peer-deps && \
    npm cache clean --force

# Copy frontend source
COPY . ./

# Build Next.js
RUN npm run build

# Production runtime - use Chainguard Node for security and minimal footprint
FROM cgr.dev/chainguard/node:latest

WORKDIR /app

ENV NODE_ENV=production
# Bind to 0.0.0.0 to accept external connections (Railway requirement)
ENV HOSTNAME=0.0.0.0

# Copy built application from builder
COPY --from=builder /app/.next/standalone /app/
COPY --from=builder /app/.next/static /app/.next/static
COPY --from=builder /app/public /app/public

# Railway auto-detects the port from the running process
# Next.js standalone uses PORT env var (defaults to 3000)
EXPOSE 3000

# Start Next.js server with explicit hostname binding
# Use JSON array syntax for proper signal handling
CMD ["node", "server.js"]
