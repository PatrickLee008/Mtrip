USE `mtrip_business`;

CREATE TABLE IF NOT EXISTS `marketing_campaign_budget` (
  `site_id` BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  `total_cents` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `reserved_cents` BIGINT UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `marketing_campaign_budget_change` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `site_id` BIGINT UNSIGNED NOT NULL,
  `admin_id` BIGINT UNSIGNED NOT NULL,
  `previous_cents` BIGINT UNSIGNED NOT NULL,
  `total_cents` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY `idx_budget_change` (`site_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `marketing_campaign_funding_request` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `site_id` BIGINT UNSIGNED NOT NULL,
  `target_type` VARCHAR(16) NOT NULL,
  `target_id` BIGINT UNSIGNED NOT NULL,
  `terms_hash` CHAR(64) NOT NULL,
  `terms` JSON NOT NULL,
  `amount_cents` BIGINT UNSIGNED NOT NULL,
  `status` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '0 pending, 1 approved, 2 rejected',
  `requested_by` BIGINT UNSIGNED NOT NULL,
  `request_reason` VARCHAR(500) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `decided_by` BIGINT UNSIGNED NULL,
  `decided_at` DATETIME NULL,
  `decision_reason` VARCHAR(500) NULL,
  KEY `idx_funding_terms` (`target_type`, `target_id`, `terms_hash`, `status`),
  KEY `idx_site_requests` (`site_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

USE `mtrip_system`;
INSERT IGNORE INTO `sys_menu` (`id`,`parent_id`,`menu_name`,`menu_name_en`,`perm_key`,`menu_type`,`sort`)
VALUES (50104,501,'审批平台活动资金','Review Platform Campaign Funding','marketing:campaign:funding-review',3,4);
