FROM debian:bookworm-slim

# Use bash for RUN so pipes behave predictably
SHELL ["/bin/bash", "-c"]

# Install essentials + curl & unzip for fnm
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    git ca-certificates bash curl unzip python3 make g++ && \
    rm -rf /var/lib/apt/lists/*

# Set up FNM (Fast Node Manager) globally
ENV FNM_DIR="/usr/local/fnm"
ENV PATH="/usr/local/fnm:/usr/local/fnm/aliases/default/bin:$PATH"

# Install fnm and pre-cache Node versions so builds start fast
RUN curl -fsSL https://fnm.vercel.app/install | bash -s -- --install-dir "/usr/local/fnm" --skip-shell && \
    fnm install 20 && \
    fnm install 22 && \
    fnm install 24 && \
    fnm default 24

# Enable corepack (adds yarn and pnpm support out of the box)
RUN corepack enable && \
    chmod -R a+rX /usr/local/fnm

# Dedicated unprivileged UID for executing untrusted user install/build commands
RUN groupadd -g 10001 builder && \
    useradd -m -u 10001 -g 10001 -s /bin/bash builder && \
    mkdir -p /tmp/builder-home && \
    chown -R 10001:10001 /tmp/builder-home

WORKDIR /home/app

COPY package*.json ./
RUN npm ci

COPY main.sh script.js encryption.js kafka.pem* kafca_ca.pem* Kafka*.pem* ./

# Dynamic Kafka CA certificate configuration (can receive PEM contents directly)
ENV KAFKA_CA_CERT=""
ENV KAFKA_CA_PATH="/home/app/kafka.pem"

# Normalize Windows CRLF line endings
RUN sed -i 's/\r$//' /home/app/main.sh && \
    chmod 755 /home/app/main.sh

ENTRYPOINT ["/bin/bash", "/home/app/main.sh"]