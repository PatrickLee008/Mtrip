<?php

declare(strict_types=1);

use Mtrip\Shared\Account\ConsumerSession;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;

MiniTest::add('Consumer sessions: legacy token, retained device, second change and full reset', static function (): void {
    $user = (object) ['session_version' => 0, 'retained_session' => null];
    $deviceA = ['sid' => 'device-a'];
    $deviceB = ['sid' => 'device-b'];
    $current = static function (array $session) use ($user): bool {
        try {
            ConsumerSession::assertCurrent($user, $session);
            return true;
        } catch (BusinessException $e) {
            MiniTest::assertSame(ErrorCode::UNAUTHORIZED, $e->getCode());
            return false;
        }
    };
    MiniTest::assertSame(true, $current($deviceA));
    $user->session_version = 1;
    $user->retained_session = 'device-a';
    MiniTest::assertSame(true, $current($deviceA));
    MiniTest::assertSame(false, $current($deviceB));
    MiniTest::assertSame(true, $current($deviceB + ['version' => 1]));
    $user->session_version = 2;
    $user->retained_session = 'device-b';
    MiniTest::assertSame(false, $current($deviceA));
    MiniTest::assertSame(true, $current($deviceB + ['version' => 1]));
    $user->session_version = 3;
    $user->retained_session = null;
    MiniTest::assertSame(false, $current($deviceB + ['version' => 1]));
    MiniTest::assertSame(false, $current([]));
    MiniTest::assertSame(true, $current(['version' => 3, 'sid' => 'fresh']));
});
