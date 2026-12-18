# Mtrip system-service(Hyperf 3.2 + Swoole 6.2)
ARG HYPERF_IMAGE=hyperf/hyperf:8.3-alpine-v3.23-swoole-v6.2.7@sha256:d7458cd04e261849c2e257b5f9222ec483d4c6384f73a7178bd33585f21162cb
FROM ${HYPERF_IMAGE}
COPY shared/bin/install-composer.sh /shared/bin/install-composer.sh
RUN sh /shared/bin/install-composer.sh

LABEL maintainer="Mtrip" description="Mtrip system-service"

ENV TIMEZONE=UTC \
    APP_ENV=prod \
    SCAN_CACHEABLE=true

RUN set -ex \
    && ln -sf /usr/share/zoneinfo/${TIMEZONE} /etc/localtime \
    && echo "${TIMEZONE}" > /etc/timezone

WORKDIR /opt/www

# 共享组件包(构建上下文须为 backend/ 根目录:docker build -f services/system-service/Dockerfile .)
# composer path 仓库为 ../../shared,对应容器内 /opt/www 的上两级 /shared
COPY shared /shared
COPY services/system-service /opt/www

RUN sh /shared/bin/install-dependencies.sh

EXPOSE 9501

ENTRYPOINT ["php", "bin/hyperf.php", "start"]
