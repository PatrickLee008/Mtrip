<?php

declare(strict_types=1);

namespace App\Support;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\AdminContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\HotelWeekend;

/** Called inside the same transaction as the configuration change. */
final class WeekendConfig
{
    public static function record(int $siteId, string $key, string $before, string $after, string $reason): void
    {
        $merchantId = null;
        if ($siteId > 0) {
            $suffix = substr($key, strlen(HotelWeekend::MERCHANT_PREFIX));
            if (!preg_match('/^[1-9][0-9]{0,17}$/D', $suffix)) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, '商户编号无效');
            }
            $merchantId = (int) $suffix;
            if (!Db::connection('business')->table('merchant_info')->where('site_id', $siteId)
                ->where('id', $merchantId)->whereNull('deleted_at')->exists()) {
                throw new BusinessException(ErrorCode::NOT_FOUND, '本站点不存在该商户');
            }
        }
        if (!HotelWeekend::valid($after) && !($merchantId && $after === 'none')) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '请选择有效的周末日期');
        }
        if ($before === $after) return;
        if (trim($reason) === '' || mb_strlen($reason) > 255) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '请填写周末日期变更原因（1–255 字）');
        }
        Db::table('sys_operation_log')->insert([
            'admin_id' => AdminContext::adminId(), 'admin_name' => AdminContext::adminName(), 'site_id' => $siteId,
            'module' => 'hotel', 'action' => 'weekend_days',
            'content' => json_encode(compact('key', 'merchantId', 'before', 'after', 'reason'), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            'request_url' => $siteId ? '/api/v1/admin/site/save-configs' : '/api/v1/admin/sys/config',
            'request_method' => 'POST', 'status_code' => 200, 'client_ip' => '', 'user_agent' => '',
            'created_at' => date('Y-m-d H:i:s'),
        ]);
    }
}
