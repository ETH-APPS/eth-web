INSERT INTO "RemittanceProvider" ("id", "code", "name", "category", "sortOrder", "updatedAt")
VALUES
    (gen_random_uuid(), 'alipay', 'Alipay', 'E_WALLET', 10, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'bank-of-china', 'Bank of China', 'BANK', 20, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'wechat-pay', 'WeChat Pay', 'E_WALLET', 30, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'alibaba', 'Alibaba', 'PLATFORM', 40, CURRENT_TIMESTAMP),
    (gen_random_uuid(), '1688', '1688', 'PLATFORM', 50, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'taobao', 'Taobao', 'PLATFORM', 60, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;