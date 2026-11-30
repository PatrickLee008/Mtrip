USE `mtrip_business`;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_campaign_participant' AND column_name='accepted_terms'),
    'SELECT 1', 'ALTER TABLE marketing_campaign_participant ADD COLUMN accepted_terms JSON NULL');
PREPARE m14_participation_ddl FROM @m14_ddl;
EXECUTE m14_participation_ddl;
DEALLOCATE PREPARE m14_participation_ddl;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_campaign_withdrawal' AND column_name='participation_snapshot'),
    'SELECT 1', 'ALTER TABLE marketing_campaign_withdrawal ADD COLUMN participation_snapshot JSON NULL');
PREPARE m14_withdrawal_ddl FROM @m14_ddl;
EXECUTE m14_withdrawal_ddl;
DEALLOCATE PREPARE m14_withdrawal_ddl;
