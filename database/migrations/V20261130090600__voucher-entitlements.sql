USE `mtrip_business`;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_voucher' AND column_name='coupon_id'),
    'SELECT 1', 'ALTER TABLE marketing_voucher ADD COLUMN coupon_id BIGINT UNSIGNED NULL,
      ADD COLUMN merchant_ids JSON NULL, ADD COLUMN member_level_ids JSON NULL,
      ADD UNIQUE INDEX uk_voucher_coupon (coupon_id)');
PREPARE m14_voucher_ddl FROM @m14_ddl;
EXECUTE m14_voucher_ddl;
DEALLOCATE PREPARE m14_voucher_ddl;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_coupon_receive' AND column_name='voucher_id'),
    'SELECT 1', 'ALTER TABLE marketing_coupon_receive ADD COLUMN voucher_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
      ADD INDEX idx_voucher_user (voucher_id, user_id)');
PREPARE m14_receive_ddl FROM @m14_ddl;
EXECUTE m14_receive_ddl;
DEALLOCATE PREPARE m14_receive_ddl;
