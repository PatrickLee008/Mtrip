<?php

declare(strict_types=1);

namespace App\Service;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Support\HotelWeekend;
use Mtrip\Shared\Support\RoomDefaults;
use Mtrip\Shared\Support\LongStayOffer;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;

/**
 * 订单库存服务:价格日历锁定/扣减/释放(goods_daily_stock,行锁+流水)
 * 变动类型:1下单锁定 2支付扣减 3取消释放 4退款回补
 */
class OrderStockService
{
    /**
     * 订单占用的库存日期:酒店=入住到离店前一晚,门票=单日
     */
    public function datesOf(int $orderType, string $useDate, ?string $endDate, ?int $siteId = null, ?int $propertyId = null,
        ?int $roomTypeId = null): array
    {
        if ($orderType !== 1) {
            return [$useDate];
        }
        $start = strtotime($useDate);
        $end = $endDate ? strtotime($endDate) : false;
        if ($start === false || $end === false || $end <= $start) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '入住/离店日期不正确');
        }
        $nights = (int) round(($end - $start) / 86400);
        // Stock operations on an existing booking must continue after its offer expires.
        if ($siteId !== null && $nights > LongStayOffer::ORDINARY_NIGHTS
            && ! LongStayOffer::tier(LongStayOffer::activeTiers($siteId, [$propertyId]), (int) $propertyId, $nights, $roomTypeId)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Stay exceeds this room type’s active Long Stay eligibility');
        }
        $dates = [];
        for ($t = $start; $t < $end; $t += 86400) {
            $dates[] = date('Y-m-d', $t);
        }
        return $dates;
    }

    /**
     * 锁定库存并计算总价(须在事务内调用)
     * 无日历记录的日期先按 SKU 基础价/基础库存补建
     * $isCitizen=true 且当日/基础配有公民价(>0)时按公民价计;否则回退外国人价 price/base_price
     * $dryRun=true 为只读试算(trip/quote):同一套取价与售罄/库存校验,但不加锁、不补建日历、不占库存,
     * 缺日历的日期按补建时会写入的默认值计价 —— 保证试算与实际下单金额一致。
     * @return array{0: float, 1: array} [总价, 变动明细(供 logChanges;试算为空)]
     */
    public function lock(int $siteId, int $propertyId, int $goodsId, int $skuType, int $skuId, array $sku, array $dates, int $qty, bool $isCitizen = false, bool $dryRun = false): array
    {
        if ($skuType === 1) {
            $sku['weekend_days'] = HotelWeekend::byProperty($siteId, [$propertyId])[$propertyId] ?? [];
        }
        $total = 0.0;
        $changes = [];
        foreach ($dates as $date) {
            $row = $this->lockRow($propertyId, $goodsId, $skuType, $skuId, $date, ! $dryRun);
            if (! $row && $dryRun) {
                $row = $this->defaultRow($skuType, $sku, $date);
            } elseif (! $row) {
                Db::table('goods_daily_stock')->insertOrIgnore([
                    'site_id' => $siteId,
                    'property_id' => $propertyId,
                    'goods_id' => $goodsId,
                    'sku_type' => $skuType,
                    'sku_id' => $skuId,
                    'stock_date' => $date,
                ] + $this->defaultRow($skuType, $sku, $date));
                $row = $this->lockRow($propertyId, $goodsId, $skuType, $skuId, $date);
            }
            if (! $row || (int) $row['is_closed'] === 1) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, "{$date} 已停售");
            }
            $available = (int) $row['stock_total'] - (int) $row['stock_sold'] - (int) $row['stock_locked'];
            if ($available < $qty) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, "{$date} 库存不足");
            }
            if (! $dryRun) {
                Db::table('goods_daily_stock')->where('id', $row['id'])
                    ->increment('stock_locked', $qty);
            }
            $unitPrice = RoomDefaults::nightlyPrice($sku, $date, $isCitizen, $row);
            $total += $unitPrice * $qty;
            if ($dryRun) {
                continue;
            }
            $changes[] = [
                'site_id' => $siteId,
                'property_id' => $propertyId,
                'goods_id' => $goodsId,
                'sku_type' => $skuType,
                'sku_id' => $skuId,
                'stock_date' => $date,
                'change_type' => 1,
                'change_qty' => -$qty,
            ];
        }
        return [$total, $changes];
    }

    /** 补写库存流水(下单锁定后回填订单ID) */
    public function logChanges(int $orderId, array $changes): void
    {
        foreach ($changes as &$change) {
            $change['order_id'] = $orderId;
        }
        unset($change);
        Db::table('goods_stock_log')->insert($changes);
    }

    /**
     * 重新锁定库存(须在事务内调用;方案 22 §6.3 超时取消后到账恢复):
     * 取消时已释放的锁定量重新占回,任一日期停售 / 可用不足即抛错(调用方回滚并转退款)。
     * 不重新计价 —— 按订单金额快照入账;之后由 deduct() 统一转已售。
     */
    public function relock(array $order): void
    {
        $skuType = (int) $order['order_type'];
        $qty = (int) $order['quantity'];
        $propertyId = (int) ($order['property_id'] ?? 0);
        $goodsId = $skuType === 1 ? 0 : (int) ($order['goods_id'] ?? 0);
        $skuId = $skuType === 1 ? (int) ($order['room_type_id'] ?? 0) : (int) $order['sku_id'];
        $logs = [];
        foreach ($this->datesOf($skuType, (string) $order['use_date'], $order['end_date'] ? (string) $order['end_date'] : null) as $date) {
            $row = $this->lockRow($propertyId, $goodsId, $skuType, $skuId, $date);
            if (! $row || (int) $row['is_closed'] === 1) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, "{$date} 已停售");
            }
            if ((int) $row['stock_total'] - (int) $row['stock_sold'] - (int) $row['stock_locked'] < $qty) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, "{$date} 库存不足");
            }
            Db::table('goods_daily_stock')->where('id', $row['id'])->increment('stock_locked', $qty);
            $logs[] = [
                'site_id' => (int) $order['site_id'],
                'property_id' => $propertyId,
                'goods_id' => $goodsId,
                'sku_type' => $skuType,
                'sku_id' => $skuId,
                'stock_date' => $date,
                'change_type' => 1,
                'change_qty' => -$qty,
                'order_id' => (int) $order['id'],
            ];
        }
        Db::table('goods_stock_log')->insert($logs);
    }

    /** 支付扣减:锁定转已售(须在事务内调用) */
    public function deduct(array $order): void
    {
        $this->move($order, 2, static function (int $id, int $qty) {
            Db::table('goods_daily_stock')->where('id', $id)->update([
                'stock_locked' => Db::raw("GREATEST(stock_locked - {$qty}, 0)"),
                'stock_sold' => Db::raw("stock_sold + {$qty}"),
            ]);
        });
    }

    /** 取消释放:归还锁定(须在事务内调用) */
    public function release(array $order): void
    {
        $this->move($order, 3, static function (int $id, int $qty) {
            Db::table('goods_daily_stock')->where('id', $id)->update([
                'stock_locked' => Db::raw("GREATEST(stock_locked - {$qty}, 0)"),
            ]);
        });
    }

    /** 退款回补:已售扣回(须在事务内调用) */
    public function refundRestore(array $order): void
    {
        $this->move($order, 4, static function (int $id, int $qty) {
            Db::table('goods_daily_stock')->where('id', $id)->update([
                'stock_sold' => Db::raw("GREATEST(stock_sold - {$qty}, 0)"),
            ]);
        });
    }

    /** 按订单遍历库存日,应用变更并写流水 */
    private function move(array $order, int $changeType, callable $apply): void
    {
        $skuType = (int) $order['order_type'];
        $qty = (int) $order['quantity'];
        $dates = $this->datesOf($skuType, (string) $order['use_date'], $order['end_date'] ? (string) $order['end_date'] : null);
        $logs = [];
        foreach ($dates as $date) {
            if ($changeType === 4 && Db::table('goods_stock_log')->where('order_id', (int) $order['id'])
                ->where('change_type', 4)->where('stock_date', $date)->exists()) continue;
            $propertyId = (int) ($order['property_id'] ?? 0);
            $goodsId = $skuType === 1 ? 0 : (int) ($order['goods_id'] ?? 0);
            $skuId = $skuType === 1 ? (int) ($order['room_type_id'] ?? 0) : (int) $order['sku_id'];
            $row = $this->lockRow($propertyId, $goodsId, $skuType, $skuId, $date);
            if ($row) {
                $apply((int) $row['id'], $qty);
            }
            $logs[] = [
                'site_id' => (int) $order['site_id'],
                'property_id' => $propertyId,
                'goods_id' => $goodsId,
                'sku_type' => $skuType,
                'sku_id' => $skuId,
                'stock_date' => $date,
                'change_type' => $changeType,
                'change_qty' => in_array($changeType, [3, 4], true) ? $qty : -$qty,
                'order_id' => (int) $order['id'],
            ];
        }
        Db::table('goods_stock_log')->insert($logs);
    }

    /** 缺日历记录时的默认日行(下单补建与试算共用,保证两边取价一致) */
    private function defaultRow(int $skuType, array $sku, string $date): array
    {
        return [
            ...($skuType === 1 ? ['source' => RoomDefaults::DEFAULT_SOURCE] : []),
            'price' => $skuType === 1 ? RoomDefaults::price($sku, $date) : $sku['base_price'],
            'price_citizen' => $sku['base_price_citizen'] ?? 0,
            'stock_total' => $skuType === 1 ? RoomDefaults::stock($sku) : $sku['base_stock'],
            'stock_sold' => 0,
            'stock_locked' => 0,
            'is_closed' => 0,
        ];
    }

    private function lockRow(int $propertyId, int $goodsId, int $skuType, int $skuId, string $date, bool $forUpdate = true): ?array
    {
        $query = Db::table('goods_daily_stock')
            ->where('sku_type', $skuType)
            ->where('sku_id', $skuId)
            ->where('stock_date', $date)
            ->whereNull('deleted_at')
            ->when($skuType === 1, static fn ($query) => $query->where('property_id', $propertyId))
            ->when($skuType !== 1, static fn ($query) => $query->where('goods_id', $goodsId));
        $row = ($forUpdate ? $query->lockForUpdate() : $query)->first();
        return $row ? (array) $row : null;
    }
}
