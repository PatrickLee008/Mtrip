USE `mtrip_business`;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_coupon_receive' AND column_name='campaign_id'),
    'SELECT 1', 'ALTER TABLE marketing_coupon_receive ADD COLUMN campaign_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
      ADD INDEX idx_campaign_receipts (campaign_id, site_id, created_at)');
PREPARE m14_claim_ddl FROM @m14_ddl;
EXECUTE m14_claim_ddl;
DEALLOCATE PREPARE m14_claim_ddl;
