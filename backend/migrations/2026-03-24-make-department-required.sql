-- Migration: Ensure all employees are assigned to a department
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
);

-- Step 2: Assign employees without a departmentId to the company's default (first) department
UPDATE "user" u
SET "departmentId" = (
    SELECT d.id FROM "department" d 
    WHERE d."companyId" = u."companyId" 
    ORDER BY d."createdAt" ASC 
    LIMIT 1
)
WHERE u."departmentId" IS NULL 
AND u."companyId" IS NOT NULL
AND EXISTS (
    SELECT 1 FROM "department" d 
    WHERE d."companyId" = u."companyId"
);
