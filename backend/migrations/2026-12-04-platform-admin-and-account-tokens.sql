-- Preflight is deliberately non-destructive. Resolve reported rows manually
-- before applying constraints; never delete or rewrite user records here.
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM "user" WHERE "role" = 'system_admin') > 1 THEN
    RAISE EXCEPTION 'Cannot enforce single platform administrator: multiple system_admin rows exist';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "user"
    WHERE "role" = 'system_admin' AND "companyId" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Cannot enforce platform administrator scope: system_admin has a company assignment';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "user"
    WHERE "role" <> 'system_admin' AND "companyId" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot enforce tenant scope: company-level users without company assignments exist';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "user" u
    LEFT JOIN company c ON c.id = u."companyId"
    WHERE u."companyId" IS NOT NULL AND c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot enforce tenant scope: users reference missing companies';
  END IF;
END
$$;

ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS "accountTokenHash" varchar(64),
  ADD COLUMN IF NOT EXISTS "accountTokenExpiresAt" timestamp,
  ADD COLUMN IF NOT EXISTS "accountTokenPurpose" varchar(20),
  ADD COLUMN IF NOT EXISTS "isActivated" boolean NOT NULL DEFAULT true;

CREATE UNIQUE INDEX IF NOT EXISTS "UQ_user_single_system_admin"
  ON "user" ("role")
  WHERE "role" = 'system_admin';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'CHK_user_role_company_scope'
      AND conrelid = '"user"'::regclass
  ) THEN
    ALTER TABLE "user"
      ADD CONSTRAINT "CHK_user_role_company_scope"
      CHECK (
        ("role" = 'system_admin' AND "companyId" IS NULL)
        OR ("role" <> 'system_admin' AND "companyId" IS NOT NULL)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'CHK_user_account_token_purpose'
      AND conrelid = '"user"'::regclass
  ) THEN
    ALTER TABLE "user"
      ADD CONSTRAINT "CHK_user_account_token_purpose"
      CHECK (
        "accountTokenPurpose" IS NULL
        OR "accountTokenPurpose" IN ('activation', 'password_reset')
      );
  END IF;
END
$$;
