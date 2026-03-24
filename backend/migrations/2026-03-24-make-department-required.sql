-- Migration: Make departmentId required for all employees
-- This migration ensures every employee is assigned to a department
-- Step 1: Create default "General" department for each company that doesn't have one
-- Step 2: Assign employees without departments to the company's default department
-- Step 3: Make departmentId NOT NULL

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

-- Step 3: Make departmentId NOT NULL (add FK constraint if not exists)
DO $$
BEGIN
    -- Check if the constraint already exists
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints 
        WHERE constraint_name = 'FK_user_department' 
        AND table_name = 'user'
    ) THEN
        -- Add the foreign key constraint
        ALTER TABLE "user" 
        ADD CONSTRAINT "FK_user_department" 
        FOREIGN KEY ("departmentId") 
        REFERENCES "department"(id) ON DELETE RESTRICT;
    END IF;
    
    -- Make the column NOT NULL
    ALTER TABLE "user" ALTER COLUMN "departmentId" SET NOT NULL;
END $$;
