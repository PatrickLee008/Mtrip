USE mtrip_business;

CREATE TABLE IF NOT EXISTS consumer_affiliate_rule (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, site_id BIGINT UNSIGNED NOT NULL,
 affiliate_type VARCHAR(16) NOT NULL, effective_at DATETIME NOT NULL,
 referral_mode VARCHAR(12) NOT NULL, referral_value DECIMAL(14,2) UNSIGNED NOT NULL,
 booking_mode VARCHAR(12) NOT NULL, booking_value DECIMAL(14,2) UNSIGNED NOT NULL,
 freeze_days SMALLINT UNSIGNED NOT NULL, allow_stack TINYINT UNSIGNED NOT NULL DEFAULT 0,
 minimum DECIMAL(14,2) UNSIGNED NOT NULL, maximum DECIMAL(14,2) UNSIGNED NOT NULL,
 eta VARCHAR(120) NOT NULL, operator_id BIGINT UNSIGNED NOT NULL,
 KEY ix_rule (site_id,affiliate_type,effective_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS consumer_affiliate_stack_campaign (
 rule_id BIGINT UNSIGNED PRIMARY KEY, campaign_id BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS consumer_affiliate_promo (
 site_id BIGINT UNSIGNED NOT NULL, promo_code_id BIGINT UNSIGNED NOT NULL, affiliate_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(site_id,promo_code_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS consumer_affiliate_earning (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, site_id BIGINT UNSIGNED NOT NULL, affiliate_id BIGINT UNSIGNED NOT NULL,
 order_id BIGINT UNSIGNED NOT NULL, order_no VARCHAR(64) NOT NULL, invitee_id BIGINT UNSIGNED NULL,
 kind VARCHAR(16) NOT NULL, source VARCHAR(16) NOT NULL, rule_id BIGINT UNSIGNED NOT NULL,
 mode VARCHAR(12) NOT NULL, rate DECIMAL(14,2) UNSIGNED NOT NULL, base DECIMAL(14,2) UNSIGNED NOT NULL,
 original DECIMAL(14,2) UNSIGNED NOT NULL, amount DECIMAL(14,2) UNSIGNED NOT NULL,
 freeze_days SMALLINT UNSIGNED NOT NULL, held TINYINT NOT NULL DEFAULT 0, rejected TINYINT NOT NULL DEFAULT 0,
 ready_at DATETIME NULL, created_at DATETIME NOT NULL,
 UNIQUE KEY uk_kind (order_id,kind), UNIQUE KEY uk_first (site_id,invitee_id),
 KEY ix_earner (site_id,affiliate_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS consumer_affiliate_withdrawal (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, site_id BIGINT UNSIGNED NOT NULL, affiliate_id BIGINT UNSIGNED NOT NULL,
 request_key VARCHAR(80) NOT NULL, amount DECIMAL(14,2) UNSIGNED NOT NULL, account_id BIGINT UNSIGNED NOT NULL,
 provider VARCHAR(80) NOT NULL, number_suffix VARCHAR(4) NOT NULL, holder_cipher TEXT NOT NULL, number_cipher TEXT NOT NULL,
 eta VARCHAR(120) NOT NULL, status VARCHAR(16) NOT NULL, reference VARCHAR(120) NULL, reason VARCHAR(500) NOT NULL DEFAULT '',
 created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
 UNIQUE KEY uk_request (affiliate_id,request_key), UNIQUE KEY uk_transfer (site_id,provider,reference)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS consumer_affiliate_allocation (
 withdrawal_id BIGINT UNSIGNED NOT NULL, earning_id BIGINT UNSIGNED NOT NULL, amount DECIMAL(14,2) UNSIGNED NOT NULL,
 PRIMARY KEY(withdrawal_id,earning_id), KEY ix_earning(earning_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS consumer_affiliate_adjustment (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, site_id BIGINT UNSIGNED NOT NULL, affiliate_id BIGINT UNSIGNED NOT NULL,
 earning_id BIGINT UNSIGNED NOT NULL, order_id BIGINT UNSIGNED NOT NULL, amount DECIMAL(14,2) UNSIGNED NOT NULL,
 reason VARCHAR(500) NOT NULL, status VARCHAR(16) NOT NULL, created_at DATETIME NOT NULL,
 KEY ix_adjust (site_id,affiliate_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS consumer_affiliate_finance_log (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, site_id BIGINT UNSIGNED NOT NULL, entity VARCHAR(24) NOT NULL,
 entity_id BIGINT UNSIGNED NOT NULL, action VARCHAR(24) NOT NULL, reason VARCHAR(500) NOT NULL,
 operator_id BIGINT UNSIGNED NOT NULL, created_at DATETIME NOT NULL, KEY ix_entity(site_id,entity,entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
