const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');
const { test } = require('node:test');

function loadTypeScriptModule(relativePath) {
  const sourcePath = path.join(__dirname, '..', relativePath);
  const source = fs.readFileSync(sourcePath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });

  const mod = new Module(sourcePath, module);
  mod.filename = sourcePath;
  mod.paths = Module._nodeModulePaths(path.dirname(sourcePath));
  mod._compile(outputText, sourcePath);
  return mod.exports;
}

function loadTimeUtilsModule() {
  return loadTypeScriptModule(path.join('lib', 'timeUtils.ts'));
}

test('parseAttendanceTime preserves EAT clock values for ISO timestamps with Z', () => {
  const { parseAttendanceTime, formatAttendanceTime } = loadTimeUtilsModule();
  const timestamp = '2026-07-22T20:41:00.000Z';
  const ms = parseAttendanceTime(timestamp);
  const formatted = formatAttendanceTime(timestamp);

  assert.ok(Number.isFinite(ms), 'Expected a valid millisecond value');
  assert.strictEqual(formatted, '08:41 PM', 'Expected Nairobi/EAT formatting to preserve 20:41');
});

test('attendance dates preserve Nairobi dates for overnight check-outs', () => {
  const { formatAttendanceDate } = loadTimeUtilsModule();

  assert.strictEqual(formatAttendanceDate('2026-12-15T00:58:00Z'), '15 Dec 2026');
});

test('attendance reports use the endpoint business date and backend lateness minutes', () => {
  const { summarizeAttendanceForBusinessDate } = loadTypeScriptModule(
    path.join('lib', 'attendanceReportUtils.ts')
  );
  const response = {
    date: '2026-07-22',
    attendance: [
      { firstCheckIn: '2026-07-22T21:15:00.000Z', lateMinutes: 17 },
      { firstCheckIn: '2026-07-22T09:00:00.000Z', lateMinutes: 0 },
      { firstCheckIn: null, lateMinutes: null }
    ],
    summary: { present: 2 }
  };

  assert.deepStrictEqual(
    summarizeAttendanceForBusinessDate(response, '2026-07-22'),
    { present: 2, late: 1 }
  );
  assert.deepStrictEqual(
    summarizeAttendanceForBusinessDate(response, '2026-07-23'),
    { present: 0, late: 0 }
  );
  assert.deepStrictEqual(
    summarizeAttendanceForBusinessDate(undefined, '2026-07-22'),
    { present: 0, late: 0 }
  );
});

test('attendance deviations format complete hours and minute remainders', () => {
  const { formatAttendanceDeviation } = loadTypeScriptModule(
    path.join('lib', 'attendanceReportUtils.ts')
  );

  assert.strictEqual(formatAttendanceDeviation(128 / 60, 'Checked In'), '2h 8m late');
  assert.strictEqual(formatAttendanceDeviation(-75 / 60, 'Checked Out'), '1h 15m early');
  assert.strictEqual(formatAttendanceDeviation(0, 'Checked In'), 'On Time');
});

test('employee lists search by name, email, or numeric user ID', () => {
  const { filterAndSortEmployees } = loadTypeScriptModule(
    path.join('lib', 'employeeListUtils.ts')
  );
  const employees = [
    { id: 12, name: 'Amina Ali', email: 'amina@example.com', role: 'employee' },
    { id: 27, name: 'Peter Maina', email: 'peter@example.com', role: 'hr_manager' }
  ];

  assert.deepStrictEqual(
    filterAndSortEmployees(employees, 'amina', 'name', true).map(employee => employee.id),
    [12]
  );
  assert.deepStrictEqual(
    filterAndSortEmployees(employees, 'PETER@EXAMPLE', 'name', true).map(employee => employee.id),
    [27]
  );
  assert.deepStrictEqual(
    filterAndSortEmployees(employees, '27', 'name', true).map(employee => employee.id),
    [27]
  );
});

test('employee lists sort by selected fields in either direction', () => {
  const { filterAndSortEmployees } = loadTypeScriptModule(
    path.join('lib', 'employeeListUtils.ts')
  );
  const employees = [
    { id: 27, name: 'Peter Maina', email: 'peter@example.com', role: 'hr_manager', department: 'HR', createdAt: '2026-03-01T00:00:00Z' },
    { id: 12, name: 'Amina Ali', email: 'amina@example.com', role: 'employee', department: 'Finance', createdAt: '2025-03-01T00:00:00Z' }
  ];

  assert.deepStrictEqual(
    filterAndSortEmployees(employees, '', 'name', true).map(employee => employee.id),
    [12, 27]
  );
  assert.deepStrictEqual(
    filterAndSortEmployees(employees, '', 'id', true).map(employee => employee.id),
    [12, 27]
  );
  assert.deepStrictEqual(
    filterAndSortEmployees(employees, '', 'role', false).map(employee => employee.id),
    [27, 12]
  );
  assert.deepStrictEqual(
    filterAndSortEmployees(employees, '', 'department', true).map(employee => employee.id),
    [12, 27]
  );
  assert.deepStrictEqual(
    filterAndSortEmployees(employees, '', 'createdAt', true).map(employee => employee.id),
    [12, 27]
  );
  assert.deepStrictEqual(
    filterAndSortEmployees(employees, '', 'createdAt', false).map(employee => employee.id),
    [27, 12]
  );
});
