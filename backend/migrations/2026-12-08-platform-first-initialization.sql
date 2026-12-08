DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "user"
    WHERE "role" = 'system_admin' AND "isActive" IS DISTINCT FROM true
  ) THEN
    RAISE EXCEPTION 'Cannot enforce active platform administrator: a system_admin account is inactive';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'CHK_user_system_admin_active'
      AND conrelid = '"user"'::regclass
  ) THEN
    ALTER TABLE "user"
      ADD CONSTRAINT "CHK_user_system_admin_active"
      CHECK ("role" <> 'system_admin' OR "isActive" = true);
  END IF;
END
$$;
