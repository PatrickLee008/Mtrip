<?php

declare(strict_types=1);

// 独立离线回归，走真实签名和报文解析，不需要 KBZ 凭据、数据库或 Swoole。
use App\Payment\KbzMmqrChannel;
use App\Payment\KbzMmqrClient;
use Mtrip\Shared\Pay\KbzPay\KbzAccountConfig;
use Mtrip\Shared\Pay\KbzPay\KbzPayClient;
use Mtrip\Shared\Pay\KbzPay\KbzPayException;
use Mtrip\Shared\Pay\KbzPay\KbzSigner;
use Mtrip\Shared\Payment\PaymentRules;

require __DIR__ . '/../../../shared/tests/bootstrap.php';
require __DIR__ . '/../app/Payment/PayChannelInterface.php';
require __DIR__ . '/../app/Payment/KbzMmqrClient.php';
require __DIR__ . '/../app/Payment/KbzMmqrChannel.php';

final class OfflineKbzClient extends KbzMmqrClient
{
    public array $reply = [];
    public ?string $unsignedQr = null;
    public string $target = '';
    public array $request = [];

    protected function httpPost(string $url, string $json, bool $mtls): string
    {
        $this->target = $url;
        $this->request = json_decode($json, true, 512, JSON_THROW_ON_ERROR)['Request'];
        $fields = $this->reply + ['result' => 'SUCCESS', 'code' => '0', 'sign_type' => 'SHA256'];
        $fields['sign'] = KbzSigner::sign($fields, $this->config->appKey);
        if ($this->unsignedQr !== null) {
            $fields['qrCode'] = $this->unsignedQr;
        }
        return json_encode(['Response' => $fields], JSON_THROW_ON_ERROR);
    }
}

function offlineChannel(): array
{
    $config = new KbzAccountConfig('uat', 'app1', '101', 'offline', '', '', 'dummy', 'dummy');
    $client = new OfflineKbzClient($config);
    return [new KbzMmqrChannel($config, $client), $client];
}

MiniTest::add('MMQR: 按账户切换 UAT 域名，生产与退款保持直连', static function (): void {
    $relay = KbzAccountConfig::UAT_RELAY;
    foreach ([['uat', $relay, $relay . '/payment/gateway/uat/queryorder'],
        ['uat', '', KbzPayClient::UAT_QUERY_ORDER_URL], ['prod', $relay, KbzPayClient::PROD_QUERY_ORDER_URL]] as [$env, $origin, $expected]) {
        $client = new OfflineKbzClient(new KbzAccountConfig($env, 'app', '101', 'offline', certPem: 'dummy', keyPem: 'dummy', uatRelayUrl: $origin));
        $client->queryOrder('P1');
        MiniTest::assertSame($expected, $client->target);
        $client->queryRefund('P1', 'R1');
        MiniTest::assertSame($expected, $client->target);
        $client->precreate(['merch_order_id' => 'P1', 'total_amount' => '100', 'notify_url' => 'https://example.org/notify']);
        MiniTest::assertSame(str_replace('queryorder', 'precreate', $expected), $client->target);
        MiniTest::assertSame('https://example.org/notify', $client->request['notify_url']);
        MiniTest::assertTrue(KbzSigner::verify(KbzSigner::flatten($client->request), 'offline'));
        $client->refund(['merch_order_id' => 'P1', 'refund_request_no' => 'R1', 'refund_reason' => 'cancel']);
        MiniTest::assertSame(KbzPayClient::urlFor($env, 'refund'), $client->target);
    }
    MiniTest::assertThrows(InvalidArgumentException::class, fn () => new KbzAccountConfig('uat', 'app', '101', 'offline', uatRelayUrl: 'https://example.org'));
});

MiniTest::add('MMQR: 只有 UAT 预下单支持 qrCode 不参与签名，仍核对签名、单号、金额、币种和 CRC', static function (): void {
    [, $client] = offlineChannel();
    $order = ['merch_order_id' => 'P1', 'total_amount' => '1000', 'trans_currency' => 'MMK'];
    $client->reply = ['merch_order_id' => 'P1', 'prepay_id' => 'pre1'];
    $qr = '00020101021226060002QA530310454071000.005802MM62060102P16304815E';
    $client->unsignedQr = $qr;
    MiniTest::assertSame($qr, $client->precreate($order)['qrCode']);
    MiniTest::assertThrows(KbzPayException::class, fn () => $client->queryOrder('P1'));
    $prod = new OfflineKbzClient(new KbzAccountConfig('prod', 'app1', '101', 'offline'));
    $prod->reply = $client->reply;
    $prod->unsignedQr = $qr;
    MiniTest::assertThrows(KbzPayException::class, fn () => $prod->precreate($order));
    // 以下除截断和损坏的码外，均按变更后的内容重新计算了 CRC。
    foreach ([
        '00020101021226060002QA530310454072000.005802MM62060102P16304BEF4',
        '00020101021226060002QA530310454071000.005802MM62060102P263046F8C',
        '00020101021226060002QA530384054071000.005802MM62060102P16304DEDC',
        '00020101021226060002QA5303104530310454071000.005802MM62060102P16304EE75',
        substr($qr, 0, -1), substr($qr, 0, -4) . 'FFFF',
    ] as $bad) {
        $client->unsignedQr = $bad;
        MiniTest::assertThrows(KbzPayException::class, fn () => $client->precreate($order));
    }
    $client->unsignedQr = $qr;
    $client->reply['prepay_id'] = '';
    MiniTest::assertThrows(KbzPayException::class, fn () => $client->precreate($order));
    $fields = ['result' => 'SUCCESS', 'code' => '0', 'sign_type' => 'SHA256', 'merch_order_id' => 'P1', 'prepay_id' => 'pre1'];
    $fields['sign'] = KbzSigner::sign($fields, 'offline');
    $fields['qrCode'] = $qr;
    $fields['prepay_id'] = 'tampered';
    MiniTest::assertTrue(! \Mtrip\Shared\Pay\KbzPay\UatMmqrResponse::verify($fields, 'offline', $order));
});

MiniTest::add('MMQR: 查单错误码与鉴权失败分类', static function (): void {
    foreach (['AOP14505', 'AOP18034', 'QUERYORDER_FAIL'] as $code) {
        MiniTest::assertTrue(KbzPayException::isOrderNotFound($code));
    }
    MiniTest::assertTrue(! KbzPayException::isOrderNotFound('ACCOUNT_NOT_FOUND'));
    MiniTest::assertTrue(KbzPayException::isSignError('ATHENTICATION_FAIL'));
    MiniTest::assertTrue(KbzPayException::isSignError('AUTHENTICATION_FAIL'));
});

MiniTest::add('MMQR: 出码校对订单，查单成功不能缺少金额、币种或串单', static function (): void {
    [$channel, $client] = offlineChannel();
    $order = ['orderNo' => 'P1', 'currency' => 'MMK', 'amount' => '1000', 'timeoutMinutes' => 10, 'notifyUrl' => 'https://example.invalid/cb'];
    $client->reply = ['merch_order_id' => 'P1', 'qrCode' => '000201', 'prepay_id' => 'pre1'];
    MiniTest::assertSame('000201', $channel->createPayment($order)['qrCode']);
    $client->reply['merch_order_id'] = 'P2';
    MiniTest::assertThrows(KbzPayException::class, fn () => $channel->createPayment($order));
    $paid = ['merch_order_id' => 'P1', 'total_amount' => '1000', 'trans_currency' => 'MMK', 'trade_status' => 'PAY_SUCCESS'];
    $client->reply = $paid;
    MiniTest::assertSame(PaymentRules::PAY_PAID, $channel->queryPayment('P1')['localStatus']);
    foreach (['total_amount', 'trans_currency', 'merch_order_id'] as $key) {
        $client->reply = $paid;
        unset($client->reply[$key]);
        MiniTest::assertThrows(KbzPayException::class, fn () => $channel->queryPayment('P1'));
    }
    foreach (['merch_order_id' => 'P2', 'appid' => 'other', 'merch_code' => '102', 'code' => '99', 'sign_type' => 'MD5'] as $key => $value) {
        $client->reply = [$key => $value] + $paid;
        MiniTest::assertThrows(KbzPayException::class, fn () => $channel->queryPayment('P1'));
    }
});

MiniTest::add('MMQR: 回调即使签名正确也要核对收款身份', static function (): void {
    [$channel] = offlineChannel();
    $notify = ['appid' => 'app1', 'merch_code' => '101', 'merch_order_id' => 'P1', 'mm_order_id' => 'KBZ1',
        'trade_status' => 'PAY_SUCCESS', 'total_amount' => '1000', 'trans_currency' => 'MMK', 'mmqr_ref' => 'abc'];
    $signed = static fn (array $fields) => json_encode(['Request' => $fields + ['sign' => KbzSigner::sign($fields, 'offline')]]);
    MiniTest::assertSame('P1', $channel->verifyCallback($signed($notify), [])['orderNo']);
    foreach (['appid', 'merch_code', 'mm_order_id', 'total_amount', 'trans_currency'] as $key) {
        $fields = $notify;
        unset($fields[$key]);
        MiniTest::assertThrows(KbzPayException::class, fn () => $channel->verifyCallback($signed($fields), []));
    }
    MiniTest::assertThrows(KbzPayException::class, fn () => $channel->verifyCallback($signed(['appid' => 'wrong'] + $notify), []));
    MiniTest::assertThrows(KbzPayException::class, fn () => $channel->verifyCallback($signed(['merch_code' => '102'] + $notify), []));
    MiniTest::assertThrows(KbzPayException::class, fn () => $channel->verifyCallback(str_replace('1000', '2000', $signed($notify)), []));
});

MiniTest::add('MMQR: 区分原交易与退款流水，拒绝金额、币种及请求号冲突', static function (): void {
    [$channel, $client] = offlineChannel();
    $refund = ['refundNo' => 'R1', 'orderNo' => 'P1', 'amount' => '100.00', 'currency' => 'MMK', 'reason' => 'cancel'];
    $ok = ['refund_status' => 'REFUND_SUCCESS', 'refund_amount' => '100', 'refund_currency' => 'MMK'];
    $direct = ['merch_order_id' => 'P1', 'merch_code' => '101', 'trans_order_id' => 'original', 'refund_order_id' => 'RF1'] + $ok;
    $client->reply = $direct;
    MiniTest::assertSame('RF1', $channel->createRefund($refund)['channelRefundNo']);
    foreach (['merch_order_id' => 'P2', 'merch_code' => '102', 'refund_request_no' => 'R2', 'refund_amount' => '90', 'refund_currency' => 'USD'] as $key => $value) {
        $client->reply = [$key => $value] + $direct;
        MiniTest::assertThrows(KbzPayException::class, fn () => $channel->createRefund($refund));
    }
    $query = fn () => $channel->queryRefund('P1', 'R1', '100.00', 'MMK');
    $item = ['refund_request_no' => 'R1', 'trans_order_id' => 'RF1'] + $ok;
    $client->reply = ['merch_order_id' => 'P1', 'refund_info' => [['refund_request_no' => 'R2'], $item]];
    MiniTest::assertSame('RF1', $query()['channelRefundNo']);
    foreach ([[$item, $item], [['refund_amount' => '500'] + $item], [['refund_currency' => 'USD'] + $item], 'invalid'] as $info) {
        $client->reply['refund_info'] = $info;
        MiniTest::assertThrows(KbzPayException::class, $query);
    }
    $client->reply['refund_info'] = [['refund_status' => 'REFUND_DUPLICATED'] + $item];
    MiniTest::assertSame('REFUND_DUPLICATED', $query()['refundStatus']);
    MiniTest::assertSame(null, $query()['localStatus']);
});

exit(MiniTest::run() === 0 ? 0 : 1);
