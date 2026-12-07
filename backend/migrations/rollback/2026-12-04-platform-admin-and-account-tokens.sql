BEGIN;

ALTER TABLE "user"
  DROP CONSTRAINT IF EXISTS "CHK_user_account_token_purpose",
  DROP CONSTRAINT IF EXISTS "CHK_user_role_company_scope";

DROP INDEX IF EXISTS "UQ_user_single_system_admin";

ALTER TABLE "user"
  DROP COLUMN IF EXISTS "accountTokenPurpose",
  DROP COLUMN IF EXISTS "accountTokenExpiresAt",
  DROP COLUMN IF EXISTS "accountTokenHash",
  DROP COLUMN IF EXISTS "isActivated";

COMMIT;
