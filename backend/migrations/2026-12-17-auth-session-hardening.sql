CREATE TABLE "user_session" (
  "id" UUID PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "companyId" INTEGER REFERENCES "company"("id") ON DELETE CASCADE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "revokedAt" TIMESTAMPTZ
);

CREATE INDEX "IDX_user_session_userId" ON "user_session" ("userId");

CREATE TABLE "refresh_token" (
  "id" UUID PRIMARY KEY,
  "sessionId" UUID NOT NULL REFERENCES "user_session"("id") ON DELETE CASCADE,
  "tokenHash" VARCHAR(64) NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "consumedAt" TIMESTAMPTZ,
  "revokedAt" TIMESTAMPTZ
);

CREATE INDEX "IDX_refresh_token_sessionId" ON "refresh_token" ("sessionId");

CREATE TABLE "password_reset_token" (
  "id" UUID PRIMARY KEY,
  "userId" INTEGER NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "tokenHash" VARCHAR(64) NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "consumedAt" TIMESTAMPTZ,
  "invalidatedAt" TIMESTAMPTZ
);

CREATE INDEX "IDX_password_reset_token_userId" ON "password_reset_token" ("userId");

DO $$
DECLARE
  admin_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO admin_count FROM "user" WHERE "role" = 'system_admin';
  IF admin_count > 1 THEN
    RAISE EXCEPTION 'Cannot add single-admin constraint: % system administrator rows exist; reconcile them before applying this migration', admin_count;
  END IF;
END
$$;

CREATE UNIQUE INDEX "UQ_user_single_system_admin"
  ON "user" ("role")
  WHERE "role" = 'system_admin';
