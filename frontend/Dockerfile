# Frontend Next.js Docker Image for Railway
# This Dockerfile is located in the frontend directory
FROM cgr.dev/chainguard/node:latest-dev AS builder

WORKDIR /app

# Accept build arguments from Railway environment variables
ARG NEXT_PUBLIC_API_URL

# TEMPORARY: Hardcode production URL if variable not provided
# TODO: Fix Railway to pass build arguments properly
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL:-https://workflexbackend-production.up.railway.app/api}

# Debug: Show what API URL is being used
RUN echo "Building with NEXT_PUBLIC_API_URL: $NEXT_PUBLIC_API_URL"

# Copy package files
COPY package*.json ./

# Install dependencies  
RUN npm ci --no-audit --ignore-scripts --legacy-peer-deps && \
    npm cache clean --force

# Copy frontend source
COPY . ./

# Build Next.js with NODE_ENV=production (required for successful build)
RUN NODE_ENV=production npm run build

# Production runtime - use distroless for zero vulnerabilities
FROM gcr.io/distroless/nodejs20-debian12:nonroot

WORKDIR /app

ENV NODE_ENV=production

# Copy built application from builder
COPY --from=builder --chown=nonroot:nonroot /app/.next/standalone /app/
COPY --from=builder --chown=nonroot:nonroot /app/.next/static /app/.next/static
COPY --from=builder --chown=nonroot:nonroot /app/public /app/public

# Railway auto-detects the port from the running process
# Default to 3000 but Railway will override with $PORT
EXPOSE 3000
ENV PORT=3000

# Start Next.js server - set hostname to allow external connections
ENV HOSTNAME="0.0.0.0"
CMD ["server.js"]
