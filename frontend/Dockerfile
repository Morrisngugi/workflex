# Frontend Next.js Docker Image for Railway
# This Dockerfile is located in the frontend directory
FROM cgr.dev/chainguard/node:latest-dev AS builder

WORKDIR /app

# Accept build arguments from Railway environment variables
# Note: NODE_ENV must be "production" for Next.js build to work properly
ARG NEXT_PUBLIC_API_URL

# Make NEXT_PUBLIC_API_URL available during build
# NODE_ENV is set to production for the build (required by Next.js)
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NODE_ENV=production

# Copy package files
COPY package*.json ./

# Install dependencies  
RUN npm ci --no-audit --ignore-scripts --legacy-peer-deps && \
    npm cache clean --force

# Copy frontend source
COPY . ./

# Build Next.js with environment variables baked in
RUN npm run build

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
