SET NAMES utf8mb4;
USE mtrip_business;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'user_info' AND column_name = 'session_version'), 'SELECT 1',
    'ALTER TABLE user_info ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'user_info' AND column_name = 'retained_session'), 'SELECT 1',
    'ALTER TABLE user_info ADD COLUMN retained_session VARCHAR(64) NULL');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

USE mtrip_system;

INSERT IGNORE INTO sys_site_config (site_id, config_group, config_key, config_value, config_name)
SELECT s.id, 'app', c.config_key, c.config_value, c.config_name
FROM sys_site s CROSS JOIN (
    SELECT 'support_website' AS config_key, 'https://www.myanmartrip.com/' AS config_value, 'Support website' AS config_name
    UNION ALL SELECT 'support_email', 'support@myanmartrip.com', 'Support email'
    UNION ALL SELECT 'support_hotlines', '09986668882,09986668883', 'Support hotlines (comma-separated)'
) c WHERE s.deleted_at IS NULL;
