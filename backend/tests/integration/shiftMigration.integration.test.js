const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

const host = process.env.SHIFT_TEST_PGHOST;
const port = Number(process.env.SHIFT_TEST_PGPORT);
const database = process.env.SHIFT_TEST_PGDATABASE;
const user = process.env.SHIFT_TEST_PGUSER || 'postgres';
const isForeignKeyViolation = error => ['23001', '23503'].includes(error.code);

if (!['127.0.0.1', '::1', 'localhost'].includes(host) ||
    !Number.isInteger(port) ||
    !/^workflex_shift_verify_[a-z0-9_]+$/.test(database || '')) {
  throw new Error(
    'Set SHIFT_TEST_PGHOST to loopback, SHIFT_TEST_PGPORT, and a disposable SHIFT_TEST_PGDATABASE beginning with workflex_shift_verify_.'
  );
}

test('shift migration preserves legacy data and is repeatable', async () => {
  const pool = new Pool({
    host,
    port,
    database,
    user,
    password: process.env.SHIFT_TEST_PGPASSWORD,
    ssl: false
  });

  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await pool.query(`
      CREATE TABLE company (
        id serial PRIMARY KEY,
        name varchar(255) NOT NULL UNIQUE
      );
      CREATE TABLE "user" (
        id serial PRIMARY KEY,
        "companyId" integer REFERENCES company(id),
        email varchar(255) NOT NULL
      );
      CREATE TABLE attendance_record (
        id serial PRIMARY KEY,
        "userId" integer NOT NULL REFERENCES "user"(id),
        timestamp_in timestamp NOT NULL,
        timestamp_out timestamp NULL,
        status varchar(255) NOT NULL DEFAULT 'present',
        shiftStart varchar(255) NULL,
        shiftEnd varchar(255) NULL,
        hoursworked double precision NULL,
        hourslateorearly double precision NULL
      );
      INSERT INTO company (name) VALUES ('Company A'), ('Company B');
      INSERT INTO "user" ("companyId", email)
      VALUES (1, 'legacy@example.test'), (2, 'other-company@example.test');
      INSERT INTO attendance_record ("userId", timestamp_in, status, shiftStart, shiftEnd)
      VALUES (1, '2026-12-10 08:15:00', 'present', '08:00', '17:00');
    `);

    const migration = await fs.readFile(
      path.join(__dirname, '../../migrations/2026-12-10-add-configurable-shift-attendance.sql'),
      'utf8'
    );
    await pool.query(migration);

    const requiredColumns = [
      ['user', 'shiftCategoryId'],
      ['attendance_record', 'shift_category_id'],
      ['attendance_record', 'work_shift_id'],
      ['attendance_record', 'shift_category_name'],
      ['attendance_record', 'work_shift_name'],
      ['attendance_record', 'shift_is_flexible'],
      ['attendance_record', 'shift_grace_period_minutes'],
      ['attendance_record', 'attendance_business_date'],
      ['attendance_record', 'late_minutes'],
      ['attendance_record', 'early_departure_minutes']
    ];
    const columns = await pool.query(`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
    `);
    const columnSet = new Set(columns.rows.map(row => `${row.table_name}.${row.column_name}`));
    for (const [tableName, columnName] of requiredColumns) {
      assert.ok(columnSet.has(`${tableName}.${columnName}`), `Missing ${tableName}.${columnName}`);
    }

    const tables = await pool.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
    `);
    const tableSet = new Set(tables.rows.map(row => row.table_name));
    assert.ok(tableSet.has('shift_categories'));
    assert.ok(tableSet.has('work_shifts'));
    assert.ok(tableSet.has('employee_shift_assignment_history'));

    const indexes = await pool.query(`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
    `);
    const indexSet = new Set(indexes.rows.map(row => row.indexname));
    for (const indexName of [
      'idx_shift_categories_company_active',
      'idx_work_shifts_category_active',
      'idx_shift_assignment_history_employee',
      'idx_attendance_business_date'
    ]) {
      assert.ok(indexSet.has(indexName), `Missing index ${indexName}`);
    }
    const constraints = await pool.query(`
      SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    `);
    const constraintSet = new Set(constraints.rows.map(row => row.conname));
    for (const constraintName of [
      'uq_shift_categories_company_name',
      'uq_shift_categories_id_company',
      'uq_work_shifts_category_name',
      'ck_work_shifts_grace_period',
      'ck_work_shifts_schedule',
      'fk_user_shift_category',
      'fk_user_shift_category_company',
      'uq_user_id_company',
      'fk_shift_history_employee_company',
      'fk_shift_history_actor_company',
      'fk_shift_history_previous_category_company',
      'fk_shift_history_new_category_company',
      'fk_attendance_shift_category',
      'fk_attendance_work_shift'
    ]) {
      assert.ok(constraintSet.has(constraintName), `Missing constraint ${constraintName}`);
    }

    const legacy = await pool.query(`
      SELECT to_char(timestamp_in, 'YYYY-MM-DD HH24:MI:SS') AS timestamp_in,
        status, shiftStart, shiftEnd, shift_category_id, work_shift_id
      FROM attendance_record WHERE id = 1
    `);
    assert.deepEqual(legacy.rows[0], {
      timestamp_in: '2026-12-10 08:15:00',
      status: 'present',
      shiftstart: '08:00',
      shiftend: '17:00',
      shift_category_id: null,
      work_shift_id: null
    });

    const categoryA = await pool.query(
      `INSERT INTO shift_categories (company_id, name) VALUES (1, 'A day') RETURNING id`
    );
    const categoryB = await pool.query(
      `INSERT INTO shift_categories (company_id, name) VALUES (2, 'B day') RETURNING id`
    );
    const shift = await pool.query(
      `INSERT INTO work_shifts (category_id, name, start_time, end_time) VALUES ($1, 'Day', '08:00', '17:00') RETURNING id`,
      [categoryA.rows[0].id]
    );
    await pool.query(`UPDATE "user" SET "shiftCategoryId" = $1 WHERE id = 1`, [categoryA.rows[0].id]);
    await assert.rejects(
      pool.query(`UPDATE "user" SET "shiftCategoryId" = $1 WHERE id = 1`, [categoryB.rows[0].id]),
      isForeignKeyViolation
    );
    await assert.rejects(
      pool.query(`
        INSERT INTO employee_shift_assignment_history
          (company_id, employee_id, new_category_id, new_category_name, actor_user_id)
        VALUES (1, 2, $1, 'A day', 1)
      `, [categoryA.rows[0].id]),
      isForeignKeyViolation
    );
    await assert.rejects(
      pool.query(`
        INSERT INTO employee_shift_assignment_history
          (company_id, employee_id, new_category_id, new_category_name, actor_user_id)
        VALUES (1, 1, $1, 'B day', 1)
      `, [categoryB.rows[0].id]),
      isForeignKeyViolation
    );
    await assert.rejects(
      pool.query(`
        INSERT INTO employee_shift_assignment_history
          (company_id, employee_id, new_category_id, new_category_name, actor_user_id)
        VALUES (1, 1, $1, 'A day', 2)
      `, [categoryA.rows[0].id]),
      isForeignKeyViolation
    );

    await pool.query(`
      INSERT INTO employee_shift_assignment_history
        (company_id, employee_id, previous_category_id, new_category_id, new_category_name, actor_user_id)
      VALUES (1, 1, NULL, $1, 'A day', 1)
    `, [categoryA.rows[0].id]);
    await pool.query(`
      UPDATE attendance_record
      SET shift_category_id = $1, work_shift_id = $2,
          shift_category_name = 'A day', work_shift_name = 'Day',
          shift_is_flexible = false, shift_grace_period_minutes = 10,
          attendance_business_date = '2026-12-10', late_minutes = 5
      WHERE id = 1
    `, [categoryA.rows[0].id, shift.rows[0].id]);

    await pool.query(`UPDATE shift_categories SET is_active = false WHERE id = $1`, [categoryA.rows[0].id]);
    await pool.query(`UPDATE work_shifts SET is_active = false WHERE id = $1`, [shift.rows[0].id]);
    const preserved = await pool.query(`
      SELECT shift_category_name, work_shift_name,
        to_char(attendance_business_date, 'YYYY-MM-DD') AS attendance_business_date,
        late_minutes
      FROM attendance_record WHERE id = 1
    `);
    assert.deepEqual(preserved.rows[0], {
      shift_category_name: 'A day',
      work_shift_name: 'Day',
      attendance_business_date: '2026-12-10',
      late_minutes: 5
    });

    await assert.rejects(
      pool.query(`DELETE FROM work_shifts WHERE id = $1`, [shift.rows[0].id]),
      isForeignKeyViolation
    );
    await assert.rejects(
      pool.query(`DELETE FROM shift_categories WHERE id = $1`, [categoryA.rows[0].id]),
      isForeignKeyViolation
    );

    await assert.doesNotReject(pool.query(migration));
    const counts = await pool.query(`
      SELECT
        (SELECT count(*) FROM company) AS companies,
        (SELECT count(*) FROM "user") AS users,
        (SELECT count(*) FROM attendance_record) AS attendance,
        (SELECT count(*) FROM employee_shift_assignment_history) AS assignments
    `);
    assert.deepEqual(counts.rows[0], {
      companies: '2',
      users: '2',
      attendance: '1',
      assignments: '1'
    });
  } finally {
    await pool.end();
  }
});
