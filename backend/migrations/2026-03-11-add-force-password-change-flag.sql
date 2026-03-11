-- Migration: Add forcePasswordChange column to user table
-- Date: 2026-03-11
-- Description: Add flag to enforce mandatory password change after HR-initiated reset
-- Purpose: Task 5, 6 - Mandatory password change and post-reset enforcement

-- Add forcePasswordChange column with default value of false
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "forcePasswordChange" BOOLEAN DEFAULT false;

-- Verify the column was added
SELECT column_name, data_type, column_default, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'user' AND column_name = 'forcePasswordChange';

-- Expected result:
--     column_name     |  data_type   | column_default | is_nullable 
-- --------------------+--------------+----------------+-------------
--  forcePasswordChange | boolean      | false          | NO
