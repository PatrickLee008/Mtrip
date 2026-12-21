SET NAMES utf8mb4;
USE mtrip_system;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'sys_pay_account' AND column_name = 'uat_relay_url'), 'SELECT 1',
    'ALTER TABLE sys_pay_account ADD COLUMN uat_relay_url VARCHAR(255) NOT NULL DEFAULT '''' COMMENT ''KBZ UAT 中转基础地址，空值直连'' AFTER notify_base_url');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
