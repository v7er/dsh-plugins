# Obsidian in a Linux container, rendered by Xvfb and streamed by noVNC.
# The desktop app is never launched: the plugin iframes port 6080.
FROM debian:bookworm-slim

ARG OBSIDIAN_VERSION=1.15.1

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xvfb x11vnc novnc websockify \
      libgtk-3-0 libnss3 libasound2 libgbm1 libxss1 libxtst6 libatk-bridge2.0-0 \
      libx11-xcb1 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 \
      libcups2 libpango-1.0-0 libcairo2 libatspi2.0-0 libsecret-1-0 \
      fonts-liberation fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    curl -fsSL -o /tmp/obsidian.tar.gz \
      "https://github.com/obsidianmd/obsidian-releases/releases/download/v${OBSIDIAN_VERSION}/obsidian-${OBSIDIAN_VERSION}-${arch}.tar.gz"; \
    mkdir -p /opt/obsidian; \
    tar -xzf /tmp/obsidian.tar.gz -C /opt/obsidian --strip-components=1; \
    rm /tmp/obsidian.tar.gz; \
    chmod +x /opt/obsidian/obsidian

COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/entrypoint.sh

# noVNC only; x11vnc stays on the loopback inside the container.
EXPOSE 6080

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
