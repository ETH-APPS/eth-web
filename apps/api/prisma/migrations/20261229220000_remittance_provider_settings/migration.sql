BEGIN;

ALTER TABLE "RemittanceProvider"
  ADD COLUMN "supportedRecipientMethods" "RemittanceRecipientMethod"[] NOT NULL DEFAULT ARRAY[]::"RemittanceRecipientMethod"[],
  ADD COLUMN "logoStorageKey" TEXT;

UPDATE "RemittanceProvider"
SET "supportedRecipientMethods" = CASE "code"
  WHEN 'alipay' THEN ARRAY['QR', 'PHONE']::"RemittanceRecipientMethod"[]
  WHEN 'wechat-pay' THEN ARRAY['QR']::"RemittanceRecipientMethod"[]
  WHEN 'bank-of-china' THEN ARRAY['BANK_ACCOUNT']::"RemittanceRecipientMethod"[]
END
WHERE "code" IN ('alipay', 'wechat-pay', 'bank-of-china');

COMMIT;