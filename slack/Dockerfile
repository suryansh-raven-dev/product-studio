# Build from the repository's root folder:
#   docker build -f slack/Dockerfile -t product-studio-slack .
FROM node:22-bookworm-slim

# Chromium to record, ffmpeg to edit, Python for the Microsoft voices and the chat
# engine, and fonts for Latin, Indian scripts and emoji.
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ffmpeg python3 python3-pip \
      python3-pil fonts-noto-core fonts-noto-color-emoji ca-certificates \
 && pip3 install --no-cache-dir --break-system-packages edge-tts==7.4.2 \
 && rm -rf /var/lib/apt/lists/*

ENV DEMO_BROWSER=/usr/bin/chromium DATA_DIR=/data NODE_ENV=production
WORKDIR /studio
COPY product-demo product-demo
COPY chat chat
COPY CHAT.md AGENTS.md ./
COPY slack/package.json slack/package-lock.json slack/
RUN cd slack && npm ci --omit=dev
COPY slack slack

RUN useradd --create-home studio && mkdir -p /data && chown studio /data
USER studio
VOLUME /data
CMD ["node", "slack/bot.mjs"]
