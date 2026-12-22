SET NAMES utf8mb4;
USE mtrip_business;

-- 新增物业时申报的房型数，不生成房型或改变已上线房型统计。
SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'merchant_store' AND column_name = 'declared_room_type_count'), 'SELECT 1',
    'ALTER TABLE merchant_store ADD COLUMN declared_room_type_count INT UNSIGNED NULL COMMENT ''新增物业申报房型数''');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
