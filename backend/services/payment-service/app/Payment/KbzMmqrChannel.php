<?php

declare(strict_types=1);

namespace App\Payment;

use Mtrip\Shared\Pay\KbzPay\KbzAccountConfig;
use Mtrip\Shared\Pay\KbzPay\KbzPayClient;
use Mtrip\Shared\Pay\KbzPay\KbzPayException;
use Mtrip\Shared\Payment\PaymentRules;

/**
 * KBZPay MMQR 渠道(方案 22 §1 / §5):按「一个收款账户 + 站点绑定」实例化
 *
 * 只做协议适配:出码、查单、退款、查退款、回调验签与字段标准化;
 * 选路、流水落库、幂等、outbox 在 App\Service 层。
 *
 * 安全:持有的 KbzAccountConfig 含 AppKey/证书明文,本类不记录任何日志。
 */
class KbzMmqrChannel implements PayChannelInterface
{
    public const CODE = 'kbz_mmqr';

    private KbzMmqrClient $client;

    public function __construct(private KbzAccountConfig $config, ?KbzMmqrClient $client = null)
    {
        $this->client = $client ?? new KbzMmqrClient($config);
    }

    public function code(): string
    {
        return self::CODE;
    }

    /**
     * @param array $order orderNo, amount, currency, subject, timeoutMinutes, notifyUrl, callbackInfo(可选)
     * @return array{payUrl: string, qrCode: string, channelTradeNo: string, prepayId: string}
     */
    public function createPayment(array $order): array
    {
        $params = [
            'merch_order_id' => (string) ($order['orderNo'] ?? ''),
            'total_amount' => (string) ($order['amount'] ?? ''),
            'trans_currency' => (string) ($order['currency'] ?? 'MMK'),
            'timeout_express' => PaymentRules::timeoutExpress((int) ($order['timeoutMinutes'] ?? 0)),
            'notify_url' => (string) ($order['notifyUrl'] ?? ''),
            'callback_info' => (string) ($order['callbackInfo'] ?? ''),
            'title' => (string) ($order['subject'] ?? ''),
        ];
        $resp = $this->client->precreate($params);
        $this->checkIdentity($resp, $params['merch_order_id']);
        $qr = (string) ($resp['qrCode'] ?? $resp['qr_code'] ?? '');
        if ($qr === '') {
            throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 下单成功但未返回 qrCode');
        }
        $prepayId = (string) ($resp['prepay_id'] ?? '');
        return ['payUrl' => '', 'qrCode' => $qr, 'channelTradeNo' => $prepayId, 'prepayId' => $prepayId];
    }

    /**
     * @param array $refund refundNo, orderNo, amount, reason
     * @return array{channelRefundNo: string, status: string, localStatus: ?int, refundStatus: string}
     */
    public function createRefund(array $refund): array
    {
        if (! $this->config->hasRefundCert()) {
            throw new KbzPayException(KbzPayException::KIND_CONFIG, 'KBZPay 退款需要双向证书,账户未配置证书或私钥');
        }
        $refundNo = (string) ($refund['refundNo'] ?? '');
        $resp = $this->client->refund([
            'refund_request_no' => $refundNo,
            'merch_order_id' => (string) ($refund['orderNo'] ?? ''),
            'refund_reason' => (string) ($refund['reason'] ?? ''),
            'refund_amount' => (string) ($refund['amount'] ?? ''),
        ]);
        $this->checkIdentity($resp, (string) $refund['orderNo'], requireMerchant: true);
        $found = self::extractRefund($resp, $refundNo, (string) $refund['amount'], $refund['currency'] ?? 'MMK', true);
        // 受理成功但未带退款状态:按处理中,交给 refund-sync 查单收敛
        $local = $found['found'] ? ($found['localStatus'] ?? PaymentRules::REFUND_PROCESSING) : PaymentRules::REFUND_PROCESSING;
        return [
            'channelRefundNo' => $found['channelRefundNo'],
            'status' => PaymentRules::refundStatusName($local),
            'localStatus' => $local,
            'refundStatus' => $found['refundStatus'],
        ];
    }

    /**
     * 解析并验签异步通知(验签失败抛 KbzPayException kind=sign / protocol)
     */
    public function verifyCallback(string $payload, array $headers): array
    {
        $flat = KbzPayClient::parseNotify($payload, $this->config->appKey);
        // PayCallbackService 用通知中的原始单号查流水，并在验签后复核单号。
        $this->checkIdentity($flat, null, requireApp: true, requireMerchant: true);
        if (empty($flat['trade_status']) || empty($flat['mm_order_id'])) {
            throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 回调缺少交易状态或流水号');
        }
        $this->checkPaymentFields($flat);
        return [
            'event' => 'payment',
            'orderNo' => (string) ($flat['merch_order_id'] ?? ''),
            'channelTradeNo' => (string) ($flat['mm_order_id'] ?? ''),
            'amount' => (string) ($flat['total_amount'] ?? ''),
            'currency' => strtoupper((string) ($flat['trans_currency'] ?? '')),
            'tradeStatus' => strtoupper((string) ($flat['trade_status'] ?? '')),
            'paidAt' => (string) ($flat['trans_end_time'] ?? ''),
            'appId' => (string) ($flat['appid'] ?? ''),
            'merchCode' => (string) ($flat['merch_code'] ?? ''),
        ];
    }

    /**
     * 查单(version 3.0)
     * @param string $tradeNo 我方支付单号(merch_order_id)
     */
    public function queryPayment(string $tradeNo): array
    {
        $flat = $this->client->queryOrder($tradeNo);
        $this->checkIdentity($flat, $tradeNo);
        $tradeStatus = strtoupper((string) ($flat['trade_status'] ?? ''));
        $local = PaymentRules::mapTradeStatus($tradeStatus);
        if ($local === PaymentRules::PAY_PAID) {
            $this->checkPaymentFields($flat);
        }
        return [
            'status' => $local === null ? 'unknown' : PaymentRules::payStatusName($local),
            'localStatus' => $local,
            'tradeStatus' => $tradeStatus,
            'channelTradeNo' => (string) ($flat['mm_order_id'] ?? ''),
            'amount' => (string) ($flat['total_amount'] ?? ''),
            'currency' => strtoupper((string) ($flat['trans_currency'] ?? '')),
        ];
    }

    /** 查单不一定返回商户字段。回调必须同时返回两项，退款提交必须返回商户号。 */
    private function checkIdentity(array $flat, ?string $orderNo, bool $requireApp = false, bool $requireMerchant = false): void
    {
        $returned = $flat['merch_order_id'] ?? null;
        if (! is_string($returned) || $returned === '' || ($orderNo !== null && $returned !== $orderNo)
            || (($requireApp || array_key_exists('appid', $flat)) && ($flat['appid'] ?? null) !== $this->config->appId)
            || (($requireMerchant || array_key_exists('merch_code', $flat)) && (string) ($flat['merch_code'] ?? '') !== $this->config->merchCode)) {
            throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 订单或收款账户不匹配');
        }
    }

    private function checkPaymentFields(array $flat): void
    {
        if ((PaymentRules::toCents((string) ($flat['total_amount'] ?? '')) ?? 0) <= 0 || empty($flat['trans_currency'])) {
            throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 金额无效或币种缺失');
        }
    }

    public function queryRefund(string $orderNo, string $refundNo, string $amount, string $currency): array
    {
        $resp = $this->client->queryRefund($orderNo, $refundNo);
        $this->checkIdentity($resp, $orderNo);
        return self::extractRefund($resp, $refundNo, $amount, $currency, false);
    }

    /**
     * 从 refund / queryorder 响应中提取指定退款单的状态。
     *
     * 依次尝试:
     *   1. 顶层 refund_status，查单时必须有匹配的 refund_request_no，直接退款回包可省略请求号。
     *   2. refund_info(JSONArray 或 JSON 字符串)中 refund_request_no 匹配的条目。
     * 注意:refund_info 不参与签名(方案 §1),其内容的可信度依赖传输层(Prod 为 https)。
     *
     * @param array<string, mixed> $flat
     * @return array{found: bool, localStatus: ?int, refundStatus: string, channelRefundNo: string}
     */
    private static function extractRefund(array $flat, string $refundNo, string $amount, string $currency, bool $direct): array
    {
        $none = ['found' => false, 'localStatus' => null, 'refundStatus' => '', 'channelRefundNo' => ''];

        $topNo = (string) ($flat['refund_request_no'] ?? '');
        $topStatus = (string) ($flat['refund_status'] ?? '');
        if (($topNo !== '' && $topNo !== $refundNo) || (! $direct && $topStatus !== '' && $topNo === '')) {
            throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 退款请求号不匹配');
        }
        if ($topStatus !== '') {
            return self::refundItem($flat, $topStatus, $amount, $currency, false);
        }

        $info = $flat['refund_info'] ?? null;
        if (is_string($info) && $info !== '') {
            $decoded = json_decode($info, true);
            $info = $decoded ?? false;
        }
        if ($info !== null && (! is_array($info) || ! array_is_list($info))) {
            throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 退款明细格式异常');
        }
        if (! is_array($info)) {
            return $none;
        }
        $match = null;
        foreach ($info as $item) {
            if (! is_array($item) || empty($item['refund_request_no'])) {
                throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 退款明细缺少请求号');
            }
            if ((string) $item['refund_request_no'] !== $refundNo) {
                continue;
            }
            if ($match !== null) {
                throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 退款明细重复');
            }
            $status = (string) ($item['refund_status'] ?? $item['status'] ?? '');
            $match = self::refundItem($item, $status, $amount, $currency, true);
        }
        return $match ?? $none;
    }

    /** @param array<string, mixed> $item */
    private static function refundItem(array $item, string $status, string $amount, string $currency, bool $detail): array
    {
        $local = PaymentRules::mapRefundStatus($status);
        if ($local === PaymentRules::REFUND_SUCCEEDED
            && (! PaymentRules::amountEquals((string) ($item['refund_amount'] ?? ''), $amount)
                || ($item['refund_currency'] ?? '') !== $currency)) {
            throw new KbzPayException(KbzPayException::KIND_PROTOCOL, 'KBZPay 退款金额或币种不匹配');
        }
        $channelNo = '';
        // 直接退款响应的 trans_order_id 是原交易号，仅查单明细中代表退款流水。
        $keys = ['refund_order_id', 'mm_refund_order_id', 'refund_id', 'refund_no'];
        if ($detail) {
            $keys[] = 'trans_order_id';
        }
        foreach ($keys as $key) {
            if (isset($item[$key]) && is_scalar($item[$key]) && (string) $item[$key] !== '') {
                $channelNo = mb_substr((string) $item[$key], 0, 64);
                break;
            }
        }
        return [
            'found' => true,
            'localStatus' => $local,
            'refundStatus' => strtoupper(trim($status)),
            'channelRefundNo' => $channelNo,
        ];
    }
}
