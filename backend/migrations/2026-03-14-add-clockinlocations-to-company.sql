-- Migration: Add clockInLocations column to company table for multi-location support
-- Only adds the column if it does not already exist

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name='company' AND column_name='clockInLocations'
    ) THEN
        ALTER TABLE "company" ADD COLUMN "clockInLocations" jsonb NULL;
    END IF;
END $$;
