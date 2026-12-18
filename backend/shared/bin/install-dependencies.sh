#!/bin/sh
# 所有服务在 /opt/www 执行，path 仓库固定指向 /shared。
set -eu
test -s composer.lock || { echo '缺少 composer.lock，停止构建' >&2; exit 1; }

curl -fsSL --retry 3 --connect-timeout 15 --max-time 120 \
    https://getcomposer.org/download/2.11.4/composer.phar -o /tmp/composer.phar
echo '564e8ef1c09f08d3e3244b652e61379ee5153a8ea014debce0490ac9f81ec8de  /tmp/composer.phar' | sha256sum -c -
chmod 0755 /tmp/composer.phar
mv /tmp/composer.phar /usr/local/bin/composer

export COMPOSER_ALLOW_SUPERUSER=1
composer validate --strict
php /shared/bin/check-shared-lock.php
composer audit --locked
composer check-platform-reqs --lock --no-dev
composer install --no-dev --no-interaction --no-progress --prefer-dist --optimize-autoloader
composer check-platform-reqs --no-dev
# 启动框架验证依赖注入配置，避免把构建时的环境配置缓存带到运行容器。
SCAN_CACHEABLE=false php bin/hyperf.php list >/dev/null
rm -rf /opt/www/runtime/container
