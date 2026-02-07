FROM node:20-alpine3.20 AS deps

WORKDIR /app

# Install build tools needed for native modules (e.g., bcrypt) during install
RUN apk add --no-cache --virtual .build-deps python3 make g++

# Copy dependency manifests and install all deps (incl. dev for build)
COPY package*.json ./
RUN npm ci --no-audit

# Optional: clean build deps in this stage (not carried to final image)
RUN apk del .build-deps || true

# Create a production-only node_modules layer
FROM deps AS prod-deps
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
RUN npm prune --omit=dev

# Build stage with compilers isolated from final image
FROM node:20-alpine3.20 AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY tsconfig.json ./
COPY src ./src
COPY ormconfig.json ./
RUN npm run build

# Runtime image: small, non-root, production deps only
FROM node:20-alpine3.20 AS runner
ENV NODE_ENV=production
WORKDIR /app

# Copy only what's needed to run
COPY --from=prod-deps /app/node_modules ./node_modules
COPY package*.json ./
COPY ormconfig.json ./
COPY --from=build /app/dist ./dist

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
