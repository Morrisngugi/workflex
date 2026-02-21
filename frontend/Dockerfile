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

# Production runtime - use Chainguard Node for security
FROM cgr.dev/chainguard/node:latest

WORKDIR /app

ENV NODE_ENV=production

# Copy built application from builder
COPY --from=builder /app/.next/standalone /app/
COPY --from=builder /app/.next/static /app/.next/static
COPY --from=builder /app/public /app/public

# Railway auto-detects the port from the running process
# Default to 3000 but Railway will override with $PORT
EXPOSE 3000
ENV PORT=3000

# Start Next.js server - set hostname to allow external connections
ENV HOSTNAME="0.0.0.0"
CMD ["node", "server.js"]
