#!/bin/sh
# 所有服务在 /opt/www 执行，path 仓库固定指向 /shared。
set -eu
test -s composer.lock || { echo '缺少 composer.lock，停止构建' >&2; exit 1; }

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
