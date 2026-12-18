<?php

declare(strict_types=1);

use Mtrip\Shared\Support\ConsumerClient;

MiniTest::add('消费者注册来源与旧版密码提示互相独立', static function (): void {
    foreach ([
        ['app-android', 1, true],
        ['app-ios', 2, true],
        ['app-h5', 3, false],
        ['app-weapp', 4, false],
        ['', 3, false],
        ['unknown', 3, false],
    ] as [$header, $source, $legacy]) {
        $client = ConsumerClient::fromHeader($header);
        MiniTest::assertSame($source, $client->value);
        MiniTest::assertSame($legacy, $client->needsLegacyPasswordHint());
    }
});
