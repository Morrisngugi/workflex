CREATE TABLE IF NOT EXISTS shift_categories (
  id SERIAL PRIMARY KEY,
  company_id integer NOT NULL REFERENCES company(id) ON DELETE RESTRICT,
  name varchar(100) NOT NULL,
  description text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by integer NULL REFERENCES "user"(id) ON DELETE SET NULL,
  updated_by integer NULL REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_shift_categories_company_name UNIQUE (company_id, name)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_shift_categories_id_company') THEN
    ALTER TABLE shift_categories
      ADD CONSTRAINT uq_shift_categories_id_company UNIQUE (id, company_id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS work_shifts (
  id SERIAL PRIMARY KEY,
  category_id integer NOT NULL REFERENCES shift_categories(id) ON DELETE RESTRICT,
  name varchar(100) NOT NULL,
  start_time varchar(5) NULL,
  end_time varchar(5) NULL,
  is_flexible boolean NOT NULL DEFAULT false,
  grace_period_minutes integer NOT NULL DEFAULT 10,
  is_active boolean NOT NULL DEFAULT true,
  created_by integer NULL REFERENCES "user"(id) ON DELETE SET NULL,
  updated_by integer NULL REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_work_shifts_category_name UNIQUE (category_id, name),
  CONSTRAINT ck_work_shifts_grace_period CHECK (grace_period_minutes BETWEEN 0 AND 240),
  CONSTRAINT ck_work_shifts_schedule CHECK (
    (is_flexible AND start_time IS NULL AND end_time IS NULL)
    OR
    (NOT is_flexible AND start_time IS NOT NULL AND end_time IS NOT NULL AND start_time <> end_time)
  )
);

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "shiftCategoryId" integer NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_shift_category'
  ) THEN
    ALTER TABLE "user"
      ADD CONSTRAINT fk_user_shift_category
      FOREIGN KEY ("shiftCategoryId") REFERENCES shift_categories(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_shift_category_company'
  ) THEN
    ALTER TABLE "user"
      ADD CONSTRAINT fk_user_shift_category_company
      FOREIGN KEY ("shiftCategoryId", "companyId")
      REFERENCES shift_categories(id, company_id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_user_id_company'
  ) THEN
    ALTER TABLE "user"
      ADD CONSTRAINT uq_user_id_company UNIQUE (id, "companyId");
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS employee_shift_assignment_history (
  id SERIAL PRIMARY KEY,
  company_id integer NOT NULL REFERENCES company(id) ON DELETE RESTRICT,
  employee_id integer NOT NULL,
  previous_category_id integer NULL,
  previous_category_name varchar(100) NULL,
  new_category_id integer NOT NULL,
  new_category_name varchar(100) NOT NULL,
  actor_user_id integer NOT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_shift_history_employee_company') THEN
    ALTER TABLE employee_shift_assignment_history
      ADD CONSTRAINT fk_shift_history_employee_company
      FOREIGN KEY (employee_id, company_id)
      REFERENCES "user"(id, "companyId") ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_shift_history_actor_company') THEN
    ALTER TABLE employee_shift_assignment_history
      ADD CONSTRAINT fk_shift_history_actor_company
      FOREIGN KEY (actor_user_id, company_id)
      REFERENCES "user"(id, "companyId") ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_shift_history_previous_category_company') THEN
    ALTER TABLE employee_shift_assignment_history
      ADD CONSTRAINT fk_shift_history_previous_category_company
      FOREIGN KEY (previous_category_id, company_id)
      REFERENCES shift_categories(id, company_id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_shift_history_new_category_company') THEN
    ALTER TABLE employee_shift_assignment_history
      ADD CONSTRAINT fk_shift_history_new_category_company
      FOREIGN KEY (new_category_id, company_id)
      REFERENCES shift_categories(id, company_id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_shift_categories_company_active
  ON shift_categories(company_id, is_active);
CREATE INDEX IF NOT EXISTS idx_work_shifts_category_active
  ON work_shifts(category_id, is_active);
CREATE INDEX IF NOT EXISTS idx_shift_assignment_history_employee
  ON employee_shift_assignment_history(employee_id, created_at DESC);

ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS shift_category_id integer NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS work_shift_id integer NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS shift_category_name varchar(100) NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS work_shift_name varchar(100) NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS shift_is_flexible boolean NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS shift_grace_period_minutes integer NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS attendance_business_date date NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS late_minutes integer NULL;
ALTER TABLE attendance_record ADD COLUMN IF NOT EXISTS early_departure_minutes integer NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_shift_category') THEN
    ALTER TABLE attendance_record ADD CONSTRAINT fk_attendance_shift_category
      FOREIGN KEY (shift_category_id) REFERENCES shift_categories(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_attendance_work_shift') THEN
    ALTER TABLE attendance_record ADD CONSTRAINT fk_attendance_work_shift
      FOREIGN KEY (work_shift_id) REFERENCES work_shifts(id) ON DELETE RESTRICT;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_attendance_business_date
  ON attendance_record(attendance_business_date);
