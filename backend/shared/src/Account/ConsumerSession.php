<?php

declare(strict_types=1);

namespace Mtrip\Shared\Account;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;

final class ConsumerSession
{
    public static function check(int $userId, int $siteId, array $session): void
    {
        $pool = \Hyperf\Config\config('databases.business') ? 'business' : 'default';
        $user = Db::connection($pool)->table('user_info')->where('id', $userId)->where('site_id', $siteId)
            ->where('user_status', 1)->whereNull('deleted_at')->first(['session_version', 'retained_session']);
        if (! $user) {
            throw new BusinessException(ErrorCode::UNAUTHORIZED);
        }
        self::assertCurrent($user, $session);
    }

    public static function assertCurrent(object $user, array $session): void
    {
        if ((int) $user->session_version === (int) ($session['version'] ?? 0)) {
            return;
        }
        $sid = (string) ($session['sid'] ?? '');
        if ($sid === '' || ! hash_equals((string) $user->retained_session, $sid)) {
            throw new BusinessException(ErrorCode::UNAUTHORIZED);
        }
    }
}
