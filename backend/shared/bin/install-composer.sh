#!/bin/sh
# 在复制业务源码前安装，让各服务共用同一个可缓存的构建步骤。
set -eu
version=2.11.4
sha256=564e8ef1c09f08d3e3244b652e61379ee5153a8ea014debce0490ac9f81ec8de
file="$(mktemp)"
trap 'rm -f "$file"' EXIT

download() {
    # curl 默认不会重试 TLS 读取中断（错误 56）。用 -o 让重试覆盖残缺文件。
    curl -fsSL --proto '=https' --retry 1 --retry-all-errors \
        --connect-timeout 15 --max-time 120 -o "$file" "$1"
}

if ! download "https://getcomposer.org/download/$version/composer.phar"; then
    echo "Composer 官网下载失败，改用官方 GitHub Release $version" >&2
    download "https://github.com/composer/composer/releases/download/$version/composer.phar"
fi

echo "$sha256  $file" | sha256sum -c -
chmod 0755 "$file"
mv "$file" /usr/local/bin/composer
