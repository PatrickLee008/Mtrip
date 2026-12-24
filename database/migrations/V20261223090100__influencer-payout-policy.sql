SET NAMES utf8mb4;
USE mtrip_business;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
  AND table_name='affiliate_commission_log' AND index_name='idx_site_order'), 'SELECT 1',
  'ALTER TABLE affiliate_commission_log ADD INDEX idx_site_order (site_id,order_id)');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Integer amounts use the same units as affiliate_withdraw. No live financial limits are seeded.
CREATE TABLE IF NOT EXISTS affiliate_payout_tier (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id BIGINT UNSIGNED NOT NULL,
  tier VARCHAR(48) NOT NULL, minimum BIGINT UNSIGNED NOT NULL, maximum BIGINT UNSIGNED NOT NULL,
  freeze_days SMALLINT UNSIGNED NOT NULL, operator_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY ix_rule(site_id,tier,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS affiliate_tier_assignment (
  partner_id BIGINT UNSIGNED PRIMARY KEY, site_id BIGINT UNSIGNED NOT NULL, tier VARCHAR(48) NOT NULL,
  operator_id BIGINT UNSIGNED NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS affiliate_payout_event (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id BIGINT UNSIGNED NOT NULL,
  partner_id BIGINT UNSIGNED NOT NULL, withdrawal_id BIGINT UNSIGNED NOT NULL,
  rule_id BIGINT UNSIGNED DEFAULT NULL, action VARCHAR(24) NOT NULL, amount BIGINT UNSIGNED NOT NULL,
  reference VARCHAR(120) DEFAULT NULL, reason VARCHAR(255) NOT NULL, operator_id BIGINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_decision(withdrawal_id,action), UNIQUE KEY uq_reference(site_id,action,reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS affiliate_refund_recovery (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, site_id BIGINT UNSIGNED NOT NULL,
  partner_id BIGINT UNSIGNED NOT NULL, order_id BIGINT UNSIGNED NOT NULL, commission_id BIGINT UNSIGNED NOT NULL,
  refund_no VARCHAR(64) NOT NULL, amount BIGINT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending', operator_id BIGINT UNSIGNED DEFAULT NULL,
  reason VARCHAR(255) DEFAULT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed_at DATETIME DEFAULT NULL,
  UNIQUE KEY uq_recovery(commission_id,refund_no), KEY ix_recovery(site_id,partner_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
USE mtrip_system;
INSERT IGNORE INTO sys_menu (id,parent_id,menu_name,menu_name_en,perm_key,menu_type,sort) VALUES
(60204,602,'暂停或恢复达人','Suspend or resume influencer','affiliate:partner:status',3,4);
