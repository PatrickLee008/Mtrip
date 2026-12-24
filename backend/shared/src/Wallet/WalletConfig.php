<?php

declare(strict_types=1);

namespace Mtrip\Shared\Wallet;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;

/** M25. Durations apply only at issuance. A missing service never means unlimited use. */
final class WalletConfig
{
    public const DEFAULT_PERIOD = '6M';
    public const MAX_USE_KEYS = [
        'hotel' => 'wallet_max_use_hotel',
        'ticket' => 'wallet_max_use_ticket',
        'car' => 'wallet_max_use_car',
    ];

    public static function valid(string $key, string $value): bool
    {
        return match ($key) {
            'wallet_credit_validity_days', 'wallet_referral_validity' =>
                ($key === 'wallet_referral_validity' && $value === 'inherit') || $value === self::DEFAULT_PERIOD
                || (preg_match('/^[1-9][0-9]{0,3}$/D', $value) && (int) $value <= 3650),
            'wallet_auto_apply', 'wallet_ticket_enabled', 'wallet_car_enabled' => in_array($value, ['0', '1'], true),
            default => in_array($key, self::MAX_USE_KEYS, true)
                && preg_match('/^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$/D', $value) && (float) $value > 0,
        };
    }

    public static function period(bool $referral = false): string
    {
        $config = self::settings();
        $reward = $config['wallet_referral_validity'] ?? 'inherit';
        return $referral && $reward !== 'inherit' ? $reward : ($config['wallet_credit_validity_days'] ?? self::DEFAULT_PERIOD);
    }

    public static function expiresAt(string|int $period, ?\DateTimeImmutable $now = null): string
    {
        $now ??= new \DateTimeImmutable();
        if (! self::valid('wallet_credit_validity_days', (string) $period)) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Invalid wallet credit validity');
        }
        if ($period === self::DEFAULT_PERIOD) {
            $month = $now->modify('first day of this month')->modify('+6 months');
            $end = $month->setDate((int) $month->format('Y'), (int) $month->format('m'), min((int) $now->format('j'), (int) $month->format('t')));
        } else {
            $end = $now->modify("+{$period} days");
        }
        return $end->format('Y-m-d H:i:s');
    }

    /** Read once per decision. Avoid cross-request stale limits on long-running workers. */
    private static function settings(): array
    {
        return Db::connection('system')->table('sys_config')->where('config_group', 'wallet')
            ->whereNull('deleted_at')->pluck('config_value', 'config_key')->all();
    }

    public static function rules(?array $config = null): array
    {
        $config ??= self::settings();
        $limits = $enabled = [];
        foreach (self::MAX_USE_KEYS as $type => $key) {
            $value = (string) ($config[$key] ?? '');
            $limits[$type] = self::valid($key, $value) ? (float) $value : 0.0;
            $enabled[$type] = $limits[$type] > 0 && ($type === 'hotel' || ($config["wallet_{$type}_enabled"] ?? '') === '1');
        }
        return ['autoApply' => ($config['wallet_auto_apply'] ?? '1') === '1', 'maxUse' => $limits, 'eligible' => $enabled];
    }

    public static function maxUse(string $type): float
    {
        $rules = self::rules();
        if (empty($rules['eligible'][$type])) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Wallet unavailable for this service');
        }
        return $rules['maxUse'][$type];
    }
}
