# Build stage
FROM cgr.dev/chainguard/node:22-dev AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --no-audit --ignore-scripts && \
    npm cache clean --force

# Copy source code
COPY . .

# Build the Next.js app
RUN npm run build

# Production runtime - distroless for minimal vulnerabilities
FROM gcr.io/distroless/nodejs22-debian12:nonroot

WORKDIR /app

ENV NODE_ENV=production

# Copy built application from builder
COPY --from=builder --chown=nonroot:nonroot /app/.next/standalone ./
COPY --from=builder --chown=nonroot:nonroot /app/.next/static ./.next/static
COPY --from=builder --chown=nonroot:nonroot /app/public ./public

EXPOSE 3000

CMD ["node", "server.js"]
