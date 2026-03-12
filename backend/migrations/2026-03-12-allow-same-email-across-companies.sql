-- Allow same email across different companies
-- Email should be unique per company, not globally

-- Drop the global unique constraint on email
ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "UQ_USER_EMAIL";
ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "UQ_e12875dfb3b7d33f61b8985e9b";
ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "email" CASCADE;

-- Remove global unique on email column
ALTER TABLE "user" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "user" ALTER COLUMN "email" SET NULL;

-- Add composite unique constraint: email + companyId (email unique per company)
ALTER TABLE "user" ADD CONSTRAINT "UQ_user_email_companyId" UNIQUE ("email", "companyId");

-- Make email NOT NULL again
ALTER TABLE "user" ALTER COLUMN "email" SET NOT NULL;
