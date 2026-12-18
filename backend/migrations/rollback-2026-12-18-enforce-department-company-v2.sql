-- Genuine rollback: removes ownership constraints/triggers only.
-- It does not restore or infer data that was already valid/invalid before migration.
DROP TRIGGER IF EXISTS "TR_user_department_company" ON "user";
DROP FUNCTION IF EXISTS enforce_user_department_company();
ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "FK_user_department";
ALTER TABLE "department" DROP CONSTRAINT IF EXISTS "FK_department_company";
