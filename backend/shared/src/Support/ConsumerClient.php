<?php

declare(strict_types=1);

namespace Mtrip\Shared\Support;

/** user_info.register_source 的既有值。客户端自报来源仅用于展示与统计。 */
enum ConsumerClient: int
{
    case Android = 1;
    case IOS = 2;
    case H5 = 3;
    case WeApp = 4;

    public static function fromHeader(string $type): self
    {
        return match ($type) {
            'app-android' => self::Android,
            'app-ios' => self::IOS,
            'app-weapp' => self::WeApp,
            default => self::H5,
        };
    }

    public function needsLegacyPasswordHint(): bool
    {
        return $this === self::Android || $this === self::IOS;
    }
}
