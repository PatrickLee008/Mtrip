<?php

declare(strict_types=1);

namespace Mtrip\Shared\Pay\KbzPay;

use Mtrip\Shared\Payment\PaymentRules;

/**
 * KBZ UAT 预下单实测只签公共参数、商户单号和 prepay_id，qrCode 不计入。
 * CRC 只校验传输完整性，无法认证收款人。此规则不得用于生产或支付成功判断。
 */
final class UatMmqrResponse
{
    public static function verify(array $fields, string $appKey, array $request): bool
    {
        $qr = $fields['qrCode'] ?? null;
        unset($fields['qrCode']);
        if (! is_string($qr) || strlen($qr) > 1024 || isset($fields['qr_code'])
            || ! is_string($fields['prepay_id'] ?? null) || trim($fields['prepay_id']) === ''
            || ($fields['merch_order_id'] ?? null) !== $request['merch_order_id']
            || ($fields['code'] ?? null) !== '0' || ($fields['sign_type'] ?? null) !== KbzSigner::SIGN_TYPE
            || ! KbzSigner::verify($fields, $appKey)) {
            return false;
        }

        $tags = self::parseTags($qr);
        $amount = PaymentRules::toCents($request['total_amount']);
        return ($tags['00'] ?? null) === '01' && ($tags['01'] ?? null) === '12'
            && ($tags[53] ?? null) === '104' && $request['trans_currency'] === 'MMK'
            && ($tags[58] ?? null) === 'MM' && ! empty($tags[26])
            && $amount > 0 && PaymentRules::toCents($tags[54] ?? null) === $amount
            && (self::parseTags($tags[62] ?? '')['01'] ?? null) === $fields['merch_order_id']
            && isset($tags[63]) && str_ends_with($qr, '6304' . self::crc(substr($qr, 0, -4)));
    }

    /** EMV 每项由两位标签、两位字符数和值组成，拒绝重复标签和截断。 */
    private static function parseTags(string $data): array
    {
        $tags = [];
        while ($data !== '') {
            if (! preg_match('/^([0-9]{2})([0-9]{2})/', $data, $match)) {
                return [];
            }
            [, $tag, $length] = $match;
            $value = mb_substr($data, 4, (int) $length, 'UTF-8');
            if ($length === '00' || isset($tags[$tag]) || mb_strlen($value, 'UTF-8') !== (int) $length) {
                return [];
            }
            $tags[$tag] = $value;
            $data = substr($data, 4 + strlen($value));
        }
        return $tags;
    }

    private static function crc(string $data): string
    {
        $crc = 0xffff;
        for ($i = 0, $n = strlen($data); $i < $n; ++$i) {
            $crc ^= ord($data[$i]) << 8;
            for ($bit = 0; $bit < 8; ++$bit) {
                $crc = (($crc << 1) ^ (($crc & 0x8000) ? 0x1021 : 0)) & 0xffff;
            }
        }
        return sprintf('%04X', $crc);
    }
}
