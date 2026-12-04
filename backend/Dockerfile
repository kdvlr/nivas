# syntax=docker/dockerfile:1.7

# ---- static runtime binaries (cached immutable layers) ----
FROM mwader/static-ffmpeg:7.1 AS ffmpeg-bin
FROM denoland/deno:bin-2.2.4 AS deno-bin

# ---- frontend fallback build (overridden in CI via --build-context frontend-dist=...) ----
FROM node:22-alpine AS frontend-build
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/ ./
RUN npm run build -- --outDir /build/dist --emptyOutDir

FROM scratch AS frontend-dist
COPY --from=frontend-build /build/dist /

# ---- airplay2-rs build (statically linked musl binary) ----
FROM rust:alpine AS airplay2-builder
WORKDIR /build
RUN apk add --no-cache alsa-lib-dev musl-dev gcc g++ pkgconfig
COPY airplay2-rs-repo ./
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/build/target \
    cargo build --release -p airplay-client --example play_audio && \
    cp /build/target/release/examples/play_audio /build/play_audio && \
    strip /build/play_audio

# ---- Python virtualenv builder (uv + pruned discovery schemas + precompiled .pyc) ----
FROM python:3.12-slim AS py-builder
COPY --from=ghcr.io/astral-sh/uv:0.6 /uv /usr/local/bin/uv
WORKDIR /build
RUN --mount=type=cache,target=/var/cache/apt,sharing=locked \
    --mount=type=cache,target=/var/lib/apt,sharing=locked \
    apt-get update && apt-get install -y --no-install-recommends gcc g++
COPY backend/pyproject.toml ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv venv /opt/venv && \
    uv pip install --python /opt/venv/bin/python -r pyproject.toml && \
    # Prune ~110 MB of unused Google API discovery schemas (keep only calendar & oauth2)
    find /opt/venv/lib/python3.12/site-packages/googleapiclient/discovery_cache/documents \
      -type f -name '*.json' ! -name 'calendar.*' ! -name 'oauth2.*' -delete && \
    # Pre-compile bytecode for faster container cold start
    /opt/venv/bin/python -m compileall -q /opt/venv/lib/python3.12/site-packages

# ---- minimal backend runtime (zero apt-get, ordered least->most volatile) ----
FROM python:3.12-slim
WORKDIR /app
ENV PATH="/opt/venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    DATA_DIR=/data \
    AIRPLAY_IDENTITY_DIR=/data/airplay-identities \
    STATIC_DIR=/app/static

COPY --from=ffmpeg-bin /ffmpeg /ffprobe /usr/local/bin/
COPY --from=deno-bin /deno /usr/local/bin/deno
COPY --from=airplay2-builder /build/play_audio /usr/local/bin/airplay-play-audio
COPY --from=py-builder /opt/venv /opt/venv
COPY --from=frontend-dist / ./static
COPY backend/app ./app
RUN python -m compileall -q /app/app

VOLUME /data
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
