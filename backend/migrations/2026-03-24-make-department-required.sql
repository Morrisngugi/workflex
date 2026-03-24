-- Migration: Make departmentId required for all employees
-- Step 1: Create a "General" department for each company without any departments
INSERT INTO "department" (name, description, "companyId", "createdAt")
SELECT 
    'General',
    'Default department for employees without a specific department assignment',
    c.id,
    NOW()
FROM "company" c
WHERE NOT EXISTS (
    SELECT 1 FROM "department" d WHERE d."companyId" = c.id
)
ON CONFLICT DO NOTHING;

-- Step 2: Assign employees without a departmentId to the company's default department
UPDATE "user"
SET "departmentId" = (
    SELECT id FROM "department" 
    WHERE "companyId" = "user"."companyId" 
    ORDER BY "createdAt" ASC 
    LIMIT 1
)
WHERE "departmentId" IS NULL AND "companyId" IS NOT NULL;

-- Step 3: Make departmentId NOT NULL (changes the constraint at the column level)
ALTER TABLE "user" ALTER COLUMN "departmentId" SET NOT NULL;
