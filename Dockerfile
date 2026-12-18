# Production Docker image for ISS Port Tariff Black Label & PDA
# Compatible with Render, Railway, Google Cloud Run, Fly.io, and any Docker host.
FROM node:22-slim

# Native build tools required for better-sqlite3 on Linux
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install dependencies first for optimal Docker layer caching
COPY package.json ./
RUN npm install

# Copy application source & static assets (excluding .dockerignore files)
COPY . .

# Build Vite frontend bundle into /app/dist
RUN npm run build

# Ensure persistent data directory exists
RUN mkdir -p /var/data/uploads /var/data/media

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/var/data

EXPOSE 3000
VOLUME ["/var/data"]

CMD ["npm", "start"]
