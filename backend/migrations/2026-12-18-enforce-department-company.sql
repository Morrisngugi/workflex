-- Migration: enforce department/company ownership

-- Preserve history, but detach users whose department belongs to another company.
UPDATE "user" u
SET "departmentId" = NULL
WHERE u."departmentId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "department" d
    WHERE d.id = u."departmentId"
      AND d."companyId" = u."companyId"
  );

ALTER TABLE "department"
  DROP CONSTRAINT IF EXISTS "FK_department_company";

ALTER TABLE "department"
  ADD CONSTRAINT "FK_department_company"
  FOREIGN KEY ("companyId") REFERENCES "company"(id) ON DELETE CASCADE;

ALTER TABLE "user"
  DROP CONSTRAINT IF EXISTS "FK_user_department";

ALTER TABLE "user"
  ADD CONSTRAINT "FK_user_department"
  FOREIGN KEY ("departmentId") REFERENCES "department"(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION enforce_user_department_company()
RETURNS trigger AS $$
BEGIN
  IF NEW."departmentId" IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM "department" d
      WHERE d.id = NEW."departmentId"
        AND d."companyId" = NEW."companyId"
    ) THEN
      RAISE EXCEPTION 'department does not belong to the user company';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "TR_user_department_company" ON "user";
CREATE TRIGGER "TR_user_department_company"
BEFORE INSERT OR UPDATE OF "departmentId", "companyId" ON "user"
FOR EACH ROW EXECUTE FUNCTION enforce_user_department_company();

-- Rollback:
-- DROP TRIGGER IF EXISTS "TR_user_department_company" ON "user";
-- DROP FUNCTION IF EXISTS enforce_user_department_company();
-- ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "FK_user_department";
-- ALTER TABLE "department" DROP CONSTRAINT IF EXISTS "FK_department_company";
