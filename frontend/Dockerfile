# Build stage
FROM node:20-alpine3.20 AS builder

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --no-audit --ignore-scripts


# Copy source code and .env.local
COPY . .
COPY .env.local .


# Build the Next.js app
RUN npm run build

# Production stage
FROM node:20-alpine3.20 AS runner

WORKDIR /app

ENV NODE_ENV=production

# Create public directory if it doesn't exist
RUN mkdir -p ./public


# Copy necessary files from builder
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/.env.local .env.local

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Upgrade base OS packages to include latest security fixes
RUN apk upgrade --no-cache

# Remove npm from runtime to reduce CVE surface (not needed to run Next.js server)
RUN rm -rf /usr/local/lib/node_modules/npm

# Drop root privileges
USER node

CMD ["node", "server.js"]
