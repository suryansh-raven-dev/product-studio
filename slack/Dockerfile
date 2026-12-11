# Build from the repository's root folder:
#   docker build -f slack/Dockerfile -t product-studio-slack .
FROM node:22-bookworm-slim

# Chromium to record, ffmpeg to edit, Python for the voices, the speech reader and the
# chat engine, and fonts for Latin, Indian scripts and emoji.
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium ffmpeg python3 python3-pip \
      python3-pil fonts-noto-core fonts-noto-color-emoji ca-certificates \
 && pip3 install --no-cache-dir --break-system-packages edge-tts==7.4.2 \
      "piper-tts[alignment]==1.9.0" faster-whisper==1.2.1 \
 && rm -rf /var/lib/apt/lists/*

# English narration with an offline Piper voice (public domain), and the speech reader's
# model, both fetched now so that at work nothing is sent out for them.
ENV DEMO_VOICE_ENGINE=piper DEMO_PIPER_VOICES=/opt/voices DEMO_WHISPER_MODELS=/opt/whisper
RUN mkdir -p /opt/voices /opt/whisper \
 && python3 -m piper.download_voices --download-dir /opt/voices en_GB-cori-high \
 && python3 -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8', download_root='/opt/whisper')"

ENV DEMO_BROWSER=/usr/bin/chromium DATA_DIR=/data NODE_ENV=production
WORKDIR /studio
COPY product-demo product-demo
COPY chat chat
COPY CHAT.md AGENTS.md ./
COPY slack/package.json slack/package-lock.json slack/
RUN cd slack && npm ci --omit=dev
COPY slack slack

RUN useradd --create-home studio && mkdir -p /data && chown studio /data /opt/voices /opt/whisper
USER studio
VOLUME /data
CMD ["node", "slack/bot.mjs"]
