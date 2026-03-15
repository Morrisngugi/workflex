-- Add soft delete columns to company table
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "isDeleted" boolean DEFAULT false;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP NULL;
ALTER TABLE "company" ADD COLUMN IF NOT EXISTS "deletedBy" integer NULL;

-- Create company_backup table
CREATE TABLE IF NOT EXISTS "company_backup" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "companyId" integer NOT NULL,
  "companyName" character varying NULL,
  "sqlDump" text NULL,
  "size" integer NULL,
  "backupType" character varying DEFAULT 'manual' NOT NULL,
  "description" character varying NULL,
  "isCompressed" boolean DEFAULT false NOT NULL,
  "createdByUserId" integer NULL,
  "isRestored" boolean DEFAULT false NOT NULL,
  "restoredAt" TIMESTAMP NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "FK_company_backup_companyId" FOREIGN KEY ("companyId") REFERENCES "company" ("id") ON DELETE CASCADE
);

-- Create index for faster queries
CREATE INDEX "IDX_company_backup_companyId" ON "company_backup" ("companyId");
CREATE INDEX "IDX_company_backup_backupType" ON "company_backup" ("backupType");
CREATE INDEX "IDX_company_isDeleted" ON "company" ("isDeleted");
