FROM node:22-bookworm-slim

# node-llama-cpp uses prebuilt CPU/GPU bindings where available and compiles
# a compatible CPU binding on hosts whose instruction set cannot run them.
RUN apt-get update && apt-get install -y --no-install-recommends cmake g++ git make python3 ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@9.12.2 --activate

# Copy package files
COPY package.json pnpm-lock.yaml ./

# Install dependencies
RUN pnpm install --frozen-lockfile \
    && rm -rf /root/.local/share/pnpm/store

# Copy source code
COPY . .

# Generate build and dependency license metadata from this image's installed packages.
RUN pnpm run generate:about

# Expose port
EXPOSE 8081

# Start the application
CMD ["pnpm", "start"]
