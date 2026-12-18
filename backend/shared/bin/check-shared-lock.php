<?php

declare(strict_types=1);

// Composer 的根清单校验不会检查本地 path 仓库的传递依赖是否发生了变化。
$shared = json_decode(file_get_contents(__DIR__ . '/../composer.json'), true, 512, JSON_THROW_ON_ERROR);
$lock = json_decode(file_get_contents('composer.lock'), true, 512, JSON_THROW_ON_ERROR);
$package = array_column($lock['packages'], null, 'name')[$shared['name']] ?? null;
if (($package['dist']['type'] ?? null) !== 'path' || ($package['dist']['url'] ?? null) !== '../../shared') {
    throw new RuntimeException('composer.lock 中缺少本地 mtrip/shared 包');
}
foreach (['require', 'conflict', 'provide', 'replace', 'autoload', 'extra'] as $key) {
    if (($package[$key] ?? []) != ($shared[$key] ?? [])) {
        throw new RuntimeException("mtrip/shared 的 {$key} 与锁文件不一致，请在服务目录执行 composer update mtrip/shared");
    }
}
