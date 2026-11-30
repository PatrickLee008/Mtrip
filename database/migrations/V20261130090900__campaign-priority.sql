USE `mtrip_business`;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_campaign' AND column_name='priority'),
    'SELECT 1', 'ALTER TABLE marketing_campaign ADD COLUMN priority INT NOT NULL DEFAULT 0');
PREPARE m14_priority_ddl FROM @m14_ddl;
EXECUTE m14_priority_ddl;
DEALLOCATE PREPARE m14_priority_ddl;
