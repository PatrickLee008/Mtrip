SET NAMES utf8mb4;
USE mtrip_system;

-- ISO 1..7. Do not infer weekdays from historic room prices or change existing reservations.
INSERT INTO sys_config (config_group, config_key, config_value, value_type, config_name, default_value, remark)
SELECT 'base', 'hotel_weekend_days', '', 1, '酒店周末日期', '', '默认空，按商户专属日期优先，入住夜逐晚计价'
WHERE NOT EXISTS (SELECT 1 FROM sys_config WHERE config_key = 'hotel_weekend_days');
