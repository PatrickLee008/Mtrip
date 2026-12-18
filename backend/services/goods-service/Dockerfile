# Mtrip goods-service(Hyperf 3.2 + Swoole 6.2)
ARG HYPERF_IMAGE=hyperf/hyperf:8.3-alpine-v3.23-swoole-v6.2.7@sha256:d7458cd04e261849c2e257b5f9222ec483d4c6384f73a7178bd33585f21162cb
FROM ${HYPERF_IMAGE}
COPY shared/bin/install-composer.sh /shared/bin/install-composer.sh
RUN sh /shared/bin/install-composer.sh

LABEL maintainer="Mtrip" description="Mtrip goods-service"

ENV TIMEZONE=UTC \
    APP_ENV=prod \
    SCAN_CACHEABLE=true

RUN set -ex \
    && apk add --no-cache ffmpeg \
    && ln -sf /usr/share/zoneinfo/${TIMEZONE} /etc/localtime \
    && echo "${TIMEZONE}" > /etc/timezone

WORKDIR /opt/www

# 共享组件包(构建上下文须为 backend/ 根目录:docker build -f services/goods-service/Dockerfile .)
COPY shared /shared
COPY services/goods-service /opt/www

RUN sh /shared/bin/install-dependencies.sh

EXPOSE 9503

ENTRYPOINT ["php", "bin/hyperf.php", "start"]
