-- Migration: Add pdfPassword column to payslip table
-- Date: 2026-03-02
-- Description: Add password protection support for payslip PDFs
-- Status: Applied to DEVELOPMENT on 2026-03-02
-- Production: PENDING

-- Add pdfPassword column
ALTER TABLE payslip ADD COLUMN IF NOT EXISTS "pdfPassword" VARCHAR(255);

-- Verify the column was added
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'payslip' AND column_name = 'pdfPassword';

-- Expected result:
--  column_name |     data_type     | is_nullable 
-- -------------+-------------------+-------------
--  pdfPassword | character varying | YES
