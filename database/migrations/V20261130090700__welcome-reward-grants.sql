USE `mtrip_business`;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_welcome_reward' AND column_name='coupon_id'),
    'SELECT 1', 'ALTER TABLE marketing_welcome_reward ADD COLUMN coupon_id BIGINT UNSIGNED NULL,
      ADD UNIQUE INDEX uk_welcome_coupon (coupon_id)');
PREPARE m14_welcome_ddl FROM @m14_ddl;
EXECUTE m14_welcome_ddl;
DEALLOCATE PREPARE m14_welcome_ddl;

CREATE TABLE IF NOT EXISTS `marketing_welcome_reward_grant` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `site_id` BIGINT UNSIGNED NOT NULL,
  `reward_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `receive_id` BIGINT UNSIGNED NOT NULL,
  `order_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `terms` JSON NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY `uk_reward_user` (`reward_id`, `user_id`),
  UNIQUE KEY `uk_welcome_receive` (`receive_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `marketing_welcome_first_booking` (
  `site_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `order_id` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`site_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
