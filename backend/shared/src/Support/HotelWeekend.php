<?php

declare(strict_types=1);

namespace Mtrip\Shared\Support;

use Hyperf\DbConnection\Db;

/** ISO weekdays: 1 = Monday, 7 = Sunday. No persistent cache in long-running workers. */
final class HotelWeekend
{
    public const GLOBAL_KEY = 'hotel_weekend_days';
    public const MERCHANT_PREFIX = 'hotel_weekend_merchant_';

    public static function valid(string $value): bool
    {
        if ($value === '') return true;
        $days = explode(',', $value);
        return preg_match('/^[1-7](,[1-7]){0,6}$/D', $value) === 1 && count(array_unique($days)) === count($days);
    }

    public static function resolve(string $global, ?string $override): array
    {
        // Clearing a merchant override restores inheritance. "none" explicitly opts out.
        $days = $override === null || $override === '' ? $global : $override;
        return $days !== '' && self::valid($days) ? array_map('intval', explode(',', $days)) : [];
    }

    /** @return array<int,list<int>> Keyed by property. Read once per batch, never per room or night. */
    public static function byProperty(int $siteId, array $propertyIds): array
    {
        if (!$propertyIds) return [];
        $merchants = Db::table('merchant_store')->where('site_id', $siteId)->whereIn('id', $propertyIds)
            ->whereNull('deleted_at')->pluck('merchant_id', 'id')->all();
        if (!$merchants) return [];
        $system = Db::connection('system');
        $global = (string) $system->table('sys_config')->where('config_key', self::GLOBAL_KEY)
            ->whereNull('deleted_at')->value('config_value');
        $keys = array_map(static fn ($id) => self::MERCHANT_PREFIX . $id, $merchants);
        $values = $system->table('sys_site_config')->where('site_id', $siteId)->whereNull('deleted_at')
            ->whereIn('config_key', array_values(array_unique($keys)))->pluck('config_value', 'config_key')->all();
        $result = [];
        foreach ($keys as $property => $key) {
            $result[$property] = self::resolve($global, $values[$key] ?? null);
        }
        return $result;
    }
}
