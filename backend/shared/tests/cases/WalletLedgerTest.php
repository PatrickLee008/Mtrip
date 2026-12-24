<?php

declare(strict_types=1);

/**
 * 钱包账本(Super Admin PRD 模块 25):额度批次 FIFO 分摊、有效期 / 限额配置解析、到期时间
 */

use Mtrip\Shared\Wallet\WalletConfig;
use Mtrip\Shared\Wallet\WalletLedger;

MiniTest::add('钱包分摊:按批次顺序(到期最早优先)先扣满前一批再扣下一批', static function (): void {
    $lots = [['id' => 11, 'remaining' => 5000], ['id' => 12, 'remaining' => 3000], ['id' => 13, 'remaining' => 10000]];
    $r = WalletLedger::allocate($lots, 7000);
    MiniTest::assertSame([11 => 5000, 12 => 2000], $r['take']);
    MiniTest::assertSame(0, $r['uncovered']);
});

MiniTest::add('钱包分摊:刚好扣完 / 批次不足时差额记 uncovered / 跳过剩余为 0 的批次', static function (): void {
    MiniTest::assertSame([1 => 100], WalletLedger::allocate([['id' => 1, 'remaining' => 100]], 100)['take']);
    $short = WalletLedger::allocate([['id' => 1, 'remaining' => 0], ['id' => 2, 'remaining' => 300]], 500);
    MiniTest::assertSame([2 => 300], $short['take']);
    MiniTest::assertSame(200, $short['uncovered']);
    MiniTest::assertSame([], WalletLedger::allocate([], 0)['take']);
});

MiniTest::add('钱包金额按分计算:0.1 + 0.2 不出尾差,money 固定两位小数', static function (): void {
    MiniTest::assertSame(30, WalletLedger::cents(0.1) + WalletLedger::cents(0.2));
    MiniTest::assertSame('19500.00', WalletLedger::money(WalletLedger::cents('19500')));
    MiniTest::assertSame('-0.05', WalletLedger::money(-5));
});

MiniTest::add('钱包按自然月到期，短月取末日，保留时刻及自定义天数', static function (): void {
    $now = new DateTimeImmutable('2026-08-31 10:00:00');
    MiniTest::assertSame('2027-02-28 10:00:00', WalletConfig::expiresAt('6M', $now));
    MiniTest::assertSame('2028-02-29 10:00:00', WalletConfig::expiresAt('6M', $now->modify('+1 year')));
    MiniTest::assertSame('2027-08-31 10:00:00', WalletConfig::expiresAt(365, $now));
    foreach (['0', '-1', '1.5', 'inherit', '3651', ''] as $value) {
        MiniTest::assertSame(false, WalletConfig::valid('wallet_credit_validity_days', $value));
    }
    MiniTest::assertSame(true, WalletConfig::valid('wallet_referral_validity', 'inherit'));
});

MiniTest::add('钱包拒绝错误限额和未授权服务', static function (): void {
    foreach (['', '-1', '0', '1e6', '1.001'] as $value) {
        MiniTest::assertSame(false, WalletConfig::valid('wallet_max_use_hotel', $value));
    }
    $rules = WalletConfig::rules(['wallet_max_use_hotel' => '100000', 'wallet_ticket_enabled' => '1', 'wallet_max_use_car' => '10']);
    MiniTest::assertSame(100000.0, $rules['maxUse']['hotel']);
    MiniTest::assertSame(['hotel' => true, 'ticket' => false, 'car' => false], $rules['eligible']);
});
