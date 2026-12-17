SET NAMES utf8mb4;
USE mtrip_business;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'user_traveler' AND column_name = 'birth_date'), 'SELECT 1',
    'ALTER TABLE user_traveler ADD COLUMN birth_date DATE NULL');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'user_traveler' AND column_name = 'gender'), 'SELECT 1',
    'ALTER TABLE user_traveler ADD COLUMN gender VARCHAR(12) NULL');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'user_traveler' AND column_name = 'nrc_name'), 'SELECT 1',
    'ALTER TABLE user_traveler ADD COLUMN nrc_name VARCHAR(100) NULL');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @ddl = IF(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE()
    AND table_name = 'user_traveler' AND column_name = 'issue_country'), 'SELECT 1',
    'ALTER TABLE user_traveler ADD COLUMN issue_country VARCHAR(50) NULL');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
