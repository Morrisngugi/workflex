-- Migration: enforce department/company ownership
-- Preflight: never detach or delete existing relationships. Fail if data cannot be
-- validated unambiguously. A DBA must repair the four cases below before rerun.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "department" d
    LEFT JOIN "company" c ON c.id = d."companyId"
    WHERE d."companyId" IS NULL OR c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Department migration preflight failed: departments reference nonexistent or null companies';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "user" u
    LEFT JOIN "department" d ON d.id = u."departmentId"
    WHERE u."departmentId" IS NOT NULL
      AND (d.id IS NULL OR d."companyId" IS NULL)
  ) THEN
    RAISE EXCEPTION 'Department migration preflight failed: employees reference nonexistent or invalid departments';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "user" u
    JOIN "department" d ON d.id = u."departmentId"
    WHERE u."departmentId" IS NOT NULL
      AND (u."companyId" IS NULL OR d."companyId" <> u."companyId")
  ) THEN
    RAISE EXCEPTION 'Department migration preflight failed: cross-company department assignment';
  END IF;
END
$$;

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
