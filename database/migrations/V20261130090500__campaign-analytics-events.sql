USE `mtrip_business`;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='marketing_promotion_impression' AND column_name='clicks'),
    'SELECT 1', 'ALTER TABLE marketing_promotion_impression ADD COLUMN clicks INT UNSIGNED NOT NULL DEFAULT 0');
PREPARE m14_event_ddl FROM @m14_ddl;
EXECUTE m14_event_ddl;
DEALLOCATE PREPARE m14_event_ddl;

SET @m14_ddl = IF(EXISTS(SELECT 1 FROM information_schema.statistics
    WHERE table_schema=DATABASE() AND table_name='marketing_promotion_impression' AND index_name='uk_scope_date' AND column_name='site_id'),
    'SELECT 1', 'ALTER TABLE marketing_promotion_impression DROP INDEX uk_scope_date,
        ADD UNIQUE INDEX uk_scope_date (site_id, coupon_id, campaign_id, stat_date, source)');
PREPARE m14_scope_ddl FROM @m14_ddl;
EXECUTE m14_scope_ddl;
DEALLOCATE PREPARE m14_scope_ddl;

USE `mtrip_system`;
UPDATE `sys_menu` SET `component`='marketing/analytics/index', `i18n_key`='menu.marketingAnalytics'
WHERE `id`=506 AND `route_path`='/marketing/analytics';
