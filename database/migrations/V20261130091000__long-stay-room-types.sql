USE `mtrip_business`;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_longstay_tier' AND column_name='room_type_ids'),
    'SELECT 1', 'ALTER TABLE marketing_longstay_tier ADD COLUMN room_type_ids JSON NULL');
PREPARE m14_room_type_ddl FROM @m14_ddl;
EXECUTE m14_room_type_ddl;
DEALLOCATE PREPARE m14_room_type_ddl;
