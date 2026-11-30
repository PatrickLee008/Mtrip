USE `mtrip_business`;

DROP PROCEDURE IF EXISTS mtrip_add_campaign_column;
DELIMITER $$
CREATE PROCEDURE mtrip_add_campaign_column(IN col VARCHAR(64), IN definition TEXT)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name='marketing_campaign' AND column_name=col) THEN
    SET @m14_ddl=CONCAT('ALTER TABLE marketing_campaign ADD COLUMN ', col, ' ', definition);
    PREPARE m14_column_ddl FROM @m14_ddl;
    EXECUTE m14_column_ddl;
    DEALLOCATE PREPARE m14_column_ddl;
  END IF;
END$$
DELIMITER ;
CALL mtrip_add_campaign_column('goal', 'VARCHAR(500) NOT NULL DEFAULT ''''');
CALL mtrip_add_campaign_column('reward_type', 'VARCHAR(16) NOT NULL DEFAULT ''coupon''');
CALL mtrip_add_campaign_column('merchant_ids', 'JSON NULL');
DROP PROCEDURE mtrip_add_campaign_column;
