-- Add approved days and approval reason to LeaveRequest table
-- This allows HR to approve fewer days than requested with a reason

ALTER TABLE "leave_request" 
ADD COLUMN IF NOT EXISTS "approvedDays" integer,
ADD COLUMN IF NOT EXISTS "approvalReason" character varying;

-- Create index for approvedDays if it doesn't exist
CREATE INDEX IF NOT EXISTS "IDX_leave_request_approvedDays" ON "leave_request" ("approvedDays");
