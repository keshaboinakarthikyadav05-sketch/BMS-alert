FROM alpine:3.21

# Pin a specific PocketBase release version (never use unpinned latest)
ARG PB_VERSION=0.40.6

RUN apk add --no-cache \
    ca-certificates \
    curl \
    tzdata \
    unzip

RUN addgroup -S pocketbase && adduser -S -G pocketbase pocketbase

WORKDIR /pb

ADD https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_amd64.zip /tmp/pb.zip
RUN unzip /tmp/pb.zip -d /pb/ \
    && rm -f /tmp/pb.zip \
    && chmod +x /pb/pocketbase

COPY ./pb_migrations /pb/pb_migrations
COPY ./pb_hooks /pb/pb_hooks
COPY ./start.sh /pb/start.sh

RUN chmod +x /pb/start.sh \
    && mkdir -p /pb/pb_data \
    && chown -R pocketbase:pocketbase /pb

USER pocketbase

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-8090}/api/health" || exit 1

ENTRYPOINT ["/pb/start.sh"]
