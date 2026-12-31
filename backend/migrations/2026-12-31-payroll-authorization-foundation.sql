CREATE TABLE "company_payroll_authority_bootstrap" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "initiatedByUserId" INTEGER NOT NULL,
  "nominatedUserId" INTEGER NOT NULL,
  "provisioningReference" VARCHAR(200) NOT NULL,
  "idempotencyKey" VARCHAR(120) NOT NULL,
  "initiatedAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "uq_company_payroll_authority_bootstrap_company" UNIQUE ("companyId"),
  CONSTRAINT "uq_company_payroll_authority_bootstrap_id_company" UNIQUE ("id", "companyId"),
  CONSTRAINT "uq_company_payroll_authority_bootstrap_key" UNIQUE ("companyId", "idempotencyKey"),
  CONSTRAINT "ck_company_payroll_authority_bootstrap_reference"
    CHECK (length(btrim("provisioningReference")) BETWEEN 1 AND 200),
  CONSTRAINT "ck_company_payroll_authority_bootstrap_idempotency"
    CHECK (length(btrim("idempotencyKey")) BETWEEN 1 AND 120),
  CONSTRAINT "fk_company_payroll_authority_bootstrap_company"
    FOREIGN KEY ("companyId") REFERENCES "company"(id) ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_authority_bootstrap_initiator"
    FOREIGN KEY ("initiatedByUserId") REFERENCES "user"(id) ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_authority_bootstrap_nominee_company"
    FOREIGN KEY ("nominatedUserId", "companyId")
    REFERENCES "user"(id, "companyId") ON DELETE RESTRICT
);

CREATE TABLE "company_payroll_permission_grant" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "permission" VARCHAR(60) NOT NULL,
  "grantedByUserId" INTEGER NOT NULL,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "grantReason" VARCHAR(200) NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "bootstrapId" INTEGER NULL,
  "grantedAt" TIMESTAMP NOT NULL DEFAULT now(),
  "revokedAt" TIMESTAMP NULL,
  "revokedByUserId" INTEGER NULL,
  "revocationIdempotencyKey" VARCHAR(180) NULL,
  "revocationReason" VARCHAR(200) NULL,
  CONSTRAINT "ck_company_payroll_permission_grant_permission"
    CHECK ("permission" IN (
      'MANAGE_PAYROLL_AUTHORIZATION',
      'VIEW_PAYROLL',
      'MANAGE_PAYROLL_ELIGIBILITY',
      'MANAGE_PAYROLL_WORKFLOW',
      'PAYROLL_PREPARE',
      'PAYROLL_REVIEW',
      'PAYROLL_APPROVE',
      'PAYROLL_FINANCIAL_APPROVAL',
      'PAYMENT_PROCESS',
      'PAYMENT_CONFIRM'
    )),
  CONSTRAINT "ck_company_payroll_permission_grant_version"
    CHECK ("version" > 0),
  CONSTRAINT "ck_company_payroll_permission_grant_revocation"
    CHECK (
      ("revokedAt" IS NULL AND "revokedByUserId" IS NULL
        AND "revocationIdempotencyKey" IS NULL AND "revocationReason" IS NULL)
      OR
      ("revokedAt" IS NOT NULL AND "revokedByUserId" IS NOT NULL
        AND "revocationIdempotencyKey" IS NOT NULL
        AND length(btrim("revocationIdempotencyKey")) BETWEEN 1 AND 180
        AND "revocationReason" IS NOT NULL
        AND length(btrim("revocationReason")) BETWEEN 1 AND 200)
    ),
  CONSTRAINT "ck_company_payroll_permission_grant_reason"
    CHECK (length(btrim("grantReason")) BETWEEN 1 AND 200),
  CONSTRAINT "ck_company_payroll_permission_grant_idempotency"
    CHECK (length(btrim("idempotencyKey")) BETWEEN 1 AND 180),
  CONSTRAINT "fk_company_payroll_permission_grant_company"
    FOREIGN KEY ("companyId") REFERENCES "company"(id) ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_permission_grant_user_company"
    FOREIGN KEY ("userId", "companyId")
    REFERENCES "user"(id, "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_permission_grant_grantor"
    FOREIGN KEY ("grantedByUserId") REFERENCES "user"(id) ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_permission_grant_revoker"
    FOREIGN KEY ("revokedByUserId") REFERENCES "user"(id) ON DELETE RESTRICT,
  CONSTRAINT "uq_company_payroll_permission_grant_id_company" UNIQUE ("id", "companyId"),
  CONSTRAINT "fk_company_payroll_permission_grant_bootstrap_company"
    FOREIGN KEY ("bootstrapId", "companyId")
    REFERENCES "company_payroll_authority_bootstrap"(id, "companyId") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "uq_company_payroll_permission_grant_active"
  ON "company_payroll_permission_grant" ("companyId", "userId", "permission")
  WHERE "revokedAt" IS NULL;
CREATE UNIQUE INDEX "uq_company_payroll_permission_grant_idempotency"
  ON "company_payroll_permission_grant" ("companyId", "idempotencyKey");
CREATE UNIQUE INDEX "uq_company_payroll_permission_grant_revocation_key"
  ON "company_payroll_permission_grant" ("companyId", "revocationIdempotencyKey")
  WHERE "revocationIdempotencyKey" IS NOT NULL;
CREATE INDEX "idx_company_payroll_permission_grant_user"
  ON "company_payroll_permission_grant" ("companyId", "userId", "permission");

CREATE TABLE "company_payroll_authorization_audit_event" (
  "id" SERIAL PRIMARY KEY,
  "companyId" INTEGER NOT NULL,
  "actorUserId" INTEGER NOT NULL,
  "subjectUserId" INTEGER NOT NULL,
  "eventType" VARCHAR(40) NOT NULL,
  "grantId" INTEGER NULL,
  "bootstrapId" INTEGER NULL,
  "permission" VARCHAR(60) NULL,
  "reason" VARCHAR(200) NULL,
  "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
  CONSTRAINT "ck_company_payroll_authorization_audit_event_type"
    CHECK ("eventType" IN ('PERMISSION_GRANTED', 'PERMISSION_REVOKED', 'AUTHORITY_BOOTSTRAPPED')),
  CONSTRAINT "ck_company_payroll_authorization_audit_event_permission"
    CHECK ("permission" IS NULL OR "permission" IN (
      'MANAGE_PAYROLL_AUTHORIZATION',
      'VIEW_PAYROLL',
      'MANAGE_PAYROLL_ELIGIBILITY',
      'MANAGE_PAYROLL_WORKFLOW',
      'PAYROLL_PREPARE',
      'PAYROLL_REVIEW',
      'PAYROLL_APPROVE',
      'PAYROLL_FINANCIAL_APPROVAL',
      'PAYMENT_PROCESS',
      'PAYMENT_CONFIRM'
    )),
  CONSTRAINT "ck_company_payroll_authorization_audit_event_shape"
    CHECK (
      ("eventType" IN ('PERMISSION_GRANTED', 'PERMISSION_REVOKED')
        AND "grantId" IS NOT NULL AND "permission" IS NOT NULL AND "bootstrapId" IS NULL)
      OR
      ("eventType" = 'AUTHORITY_BOOTSTRAPPED'
        AND "grantId" IS NULL AND "bootstrapId" IS NOT NULL AND "permission" IS NULL)
    ),
  CONSTRAINT "fk_company_payroll_authorization_audit_event_company"
    FOREIGN KEY ("companyId") REFERENCES "company"(id) ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_authorization_audit_event_actor"
    FOREIGN KEY ("actorUserId") REFERENCES "user"(id) ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_authorization_audit_event_subject_company"
    FOREIGN KEY ("subjectUserId", "companyId")
    REFERENCES "user"(id, "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_authorization_audit_event_grant"
    FOREIGN KEY ("grantId", "companyId")
    REFERENCES "company_payroll_permission_grant"(id, "companyId") ON DELETE RESTRICT,
  CONSTRAINT "fk_company_payroll_authorization_audit_event_bootstrap"
    FOREIGN KEY ("bootstrapId", "companyId")
    REFERENCES "company_payroll_authority_bootstrap"(id, "companyId") ON DELETE RESTRICT
);

CREATE UNIQUE INDEX "uq_company_payroll_authorization_audit_grant_event"
  ON "company_payroll_authorization_audit_event" ("grantId", "eventType")
  WHERE "grantId" IS NOT NULL;
CREATE UNIQUE INDEX "uq_company_payroll_authorization_audit_bootstrap_event"
  ON "company_payroll_authorization_audit_event" ("bootstrapId", "eventType")
  WHERE "bootstrapId" IS NOT NULL;
CREATE INDEX "idx_company_payroll_authorization_audit_company_created"
  ON "company_payroll_authorization_audit_event" ("companyId", "createdAt");

CREATE OR REPLACE FUNCTION reject_payroll_authorization_audit_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Payroll authorization audit events are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_payroll_authorization_audit_immutable"
BEFORE UPDATE OR DELETE ON "company_payroll_authorization_audit_event"
FOR EACH ROW EXECUTE FUNCTION reject_payroll_authorization_audit_mutation();

CREATE TRIGGER "trg_payroll_authorization_audit_no_truncate"
BEFORE TRUNCATE ON "company_payroll_authorization_audit_event"
FOR EACH STATEMENT EXECUTE FUNCTION reject_payroll_authorization_audit_mutation();
