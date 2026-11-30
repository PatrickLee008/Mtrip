USE `mtrip_system`;

UPDATE `sys_menu`
SET `menu_name` = '促销', `menu_name_en` = 'Promotions', `i18n_key` = 'menu.marketingPromotions',
    `component` = 'marketing/promotions/index'
WHERE `id` = 502 AND `route_path` = '/marketing/promotions';
