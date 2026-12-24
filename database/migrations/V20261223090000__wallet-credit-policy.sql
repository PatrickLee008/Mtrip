SET NAMES utf8mb4;
USE mtrip_business;

-- Stop new checkouts and drain old holds before switching workers. Old debits have no lot allocation.
CREATE TEMPORARY TABLE m25_preflight (open_holds TINYINT, CONSTRAINT drain_legacy_wallet_holds CHECK (open_holds = 0));
INSERT INTO m25_preflight SELECT
  EXISTS (SELECT 1 FROM order_main WHERE wallet_hold_status=1 AND wallet_amount>0)
  OR EXISTS (SELECT 1 FROM order_trip WHERE wallet_hold_status=1 AND wallet_amount>0);
DROP TEMPORARY TABLE m25_preflight;

USE mtrip_system;

-- M25. Keep custom positive durations and limits. Existing lots are immutable.
INSERT IGNORE INTO sys_config (config_group,config_key,config_value,value_type,config_name,default_value,remark) VALUES
 ('wallet','wallet_credit_validity_days','6M',1,'钱包额度有效期','6M','6M 代表六个自然月，也可填写 1–3650 的整数天数'),
 ('wallet','wallet_referral_validity','inherit',1,'推荐奖励有效期','inherit','inherit 跟随退款，或填写 6M 或 1–3650 的整数天数'),
 ('wallet','wallet_max_use_hotel','100000',2,'每笔酒店预订上限','100000','MMK'),
 ('wallet','wallet_ticket_enabled','1',3,'门票允许钱包支付','1',''),
 ('wallet','wallet_max_use_ticket','100000',2,'每笔门票订单上限','100000','MMK'),
 ('wallet','wallet_car_enabled','0',3,'汽车允许钱包支付','0','需汽车下单服务接入'),
 ('wallet','wallet_max_use_car','100000',2,'每笔汽车订单上限','100000','MMK');

UPDATE sys_config SET config_value=CASE
  WHEN config_value='365' AND default_value='365' THEN '6M'
  WHEN config_value REGEXP '^[1-9][0-9]{0,3}$' AND CAST(config_value AS UNSIGNED)<=3650 THEN config_value
  ELSE '6M' END,
  value_type=1,default_value='6M',config_name='钱包额度有效期',remark='6M 代表六个自然月，也可填写 1–3650 的整数天数'
WHERE config_key='wallet_credit_validity_days' AND config_group='wallet';
UPDATE sys_config SET config_value=CASE
  WHEN config_value REGEXP '^(0|[1-9][0-9]{0,9})([.][0-9]{1,2})?$' AND CAST(config_value AS DECIMAL(12,2))>0 THEN config_value
  ELSE '100000' END,
  default_value='100000',remark='MMK'
WHERE config_group='wallet' AND config_key IN ('wallet_max_use_hotel','wallet_max_use_car','wallet_max_use_ticket');

USE mtrip_business;
-- Keep the source lots of a provisional debit. Order and Trip IDs are separate namespaces.
CREATE TABLE IF NOT EXISTS user_wallet_hold_lot (
  debit_log_id BIGINT UNSIGNED NOT NULL,
  scope_type VARCHAR(8) NOT NULL,
  scope_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  lot_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  release_log_id BIGINT UNSIGNED DEFAULT NULL,
  PRIMARY KEY (debit_log_id,lot_id),
  KEY idx_scope (scope_type,scope_id,user_id,release_log_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
