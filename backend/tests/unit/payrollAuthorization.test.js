const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { Company } = require('../../dist/entity/Company');
const { User } = require('../../dist/entity/User');
const { PayrollPermission, PayrollPermissionGrant } = require('../../dist/entity/PayrollPermissionGrant');
const { PayrollAuthorizationError, requirePayrollPermission } = require('../../dist/services/payrollAuthorization');
const {
  serializeEmployee,
  serializeEmployeeDetails,
  serializeEmployeeProfile,
} = require('../../dist/services/employeeSerialization');

function createAuthorizationManager({
  company = { id: 10, isActive: true, isDeleted: false },
  user = { id: 20, companyId: 10, isActive: true, role: 'ceo' },
  grants = [],
} = {}) {
  return {
    queryRunner: { isTransactionActive: true },
    getRepository(entity) {
      if (entity === Company) {
        return {
          findOne: async ({ where }) => company?.id === where.id ? company : null,
        };
      }
      if (entity === User) {
        return {
          findOne: async ({ where }) =>
            user?.id === where.id &&
            user.companyId === where.companyId &&
            user.isActive === where.isActive
              ? user
              : null,
        };
      }
      if (entity === PayrollPermissionGrant) {
        return {
          findOne: async ({ where }) => grants.find(grant =>
            grant.companyId === where.companyId &&
            (where.userId === undefined || grant.userId === where.userId) &&
            (where.permission === undefined || grant.permission === where.permission) &&
            !grant.revokedAt
          ) || null,
          find: async ({ where }) => grants.filter(grant =>
            grant.companyId === where.companyId &&
            grant.userId === where.userId &&
            grant.permission === where.permission
          ),
        };
      }
      throw new Error(`Unexpected repository ${entity.name}`);
    },
  };
}

test('employee response DTOs never serialize stored bank details', () => {
  const employee = {
    id: 7,
    email: 'employee@example.test',
    role: 'employee',
    name: 'Example Employee',
    nationalId: 'ID-123',
    bankAccountNumber: '123456789',
    bankAccountName: 'Example Employee',
    bankName: 'Example Bank',
    bankBranchCode: 'BR-1',
    annualLeaveBalance: 21,
    annualLeaveTaken: 2,
    sickLeaveBalance: 7,
    sickLeaveTaken: 1,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };

  const response = serializeEmployee(employee);
  assert.equal(response.name, 'Example Employee');
  assert.equal(response.nationalId, 'ID-123');
  for (const key of ['bankAccountNumber', 'bankAccountName', 'bankName', 'bankBranchCode']) {
    assert.equal(Object.hasOwn(response, key), false);
  }
  assert.doesNotMatch(JSON.stringify(response), /123456789|Example Bank|BR-1/);
});

test('employee list and detail routes use explicit response DTOs', () => {
  const routeSource = fs.readFileSync(
    path.join(__dirname, '../../src/routes/hr.ts'),
    'utf8',
  );
  assert.equal((routeSource.match(/employees\.map\(serializeEmployee\)/g) || []).length, 2);
  assert.match(routeSource, /employee: serializeEmployeeDetails\(/);
  assert.doesNotMatch(routeSource, /bankAccountNumber:\s*employee\.bankAccountNumber/);
  assert.doesNotMatch(routeSource, /bankAccountName:\s*employee\.bankAccountName/);
  assert.doesNotMatch(routeSource, /bankName:\s*employee\.bankName/);

  const authRouteSource = fs.readFileSync(
    path.join(__dirname, '../../src/routes/auth.ts'),
    'utf8',
  );
  assert.match(authRouteSource, /return res\.json\(serializeEmployeeProfile\(user\)\)/);
});

test('authenticated profile response excludes bank data from user and nested company', () => {
  const response = serializeEmployeeProfile({
    id: 8,
    email: 'profile@example.test',
    role: 'employee',
    name: 'Profile Employee',
    bankAccountNumber: '123456789',
    bankAccountName: 'Profile Employee',
    bankName: 'Private Bank',
    bankBranchCode: 'BR-2',
    annualLeaveBalance: 21,
    annualLeaveTaken: 0,
    sickLeaveBalance: 7,
    sickLeaveTaken: 0,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    company: {
      id: 3,
      name: 'Example Company',
      isActive: true,
      isDeleted: false,
      workingDays: ['Monday'],
      clockInTime: '08:00',
      clockOutTime: '17:00',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    },
  });

  assert.equal(response.company.name, 'Example Company');
  assert.doesNotMatch(JSON.stringify(response), /123456789|Private Bank|BR-2/);
});

test('employee detail DTO keeps salary and leave data while excluding bank fields', () => {
  const employee = {
    id: 7,
    email: 'employee@example.test',
    role: 'employee',
    name: 'Example Employee',
    bankAccountNumber: '123456789',
    annualLeaveBalance: 21,
    annualLeaveTaken: 0,
    sickLeaveBalance: 7,
    sickLeaveTaken: 0,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };
  const details = serializeEmployeeDetails(employee, 4, 2, [], {
    id: 3,
    employeeId: 7,
    companyId: 10,
    basicSalary: 50000,
    grossSalary: 55000,
    netSalary: 43000,
    salaryType: 'GROSS',
    totalAllowances: 5000,
    totalDeductions: 12000,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  });

  assert.equal(details.annualLeaveTaken, 4);
  assert.equal(details.sickLeaveTaken, 2);
  assert.equal(details.salaryStructure.grossSalary, 55000);
  assert.equal(Object.hasOwn(details, 'bankAccountNumber'), false);
});

test('job title alone does not grant payroll permissions', async () => {
  const manager = createAuthorizationManager({ user: {
    id: 20,
    companyId: 10,
    isActive: true,
    role: 'ceo',
    position: 'Chief Executive Officer',
  } });

  await assert.rejects(
    requirePayrollPermission(manager, 20, 10, PayrollPermission.PAYROLL_APPROVE),
    error => error instanceof PayrollAuthorizationError &&
      error.code === 'PAYROLL_PERMISSION_REQUIRED'
  );
});

test('explicit same-company grant authorizes and revocation immediately denies', async () => {
  const grant = {
    companyId: 10,
    userId: 20,
    permission: PayrollPermission.PAYROLL_REVIEW,
    revokedAt: null,
  };
  const manager = createAuthorizationManager({ grants: [grant] });

  assert.equal(
    await requirePayrollPermission(manager, 20, 10, PayrollPermission.PAYROLL_REVIEW),
    grant
  );
  grant.revokedAt = new Date();
  await assert.rejects(
    requirePayrollPermission(manager, 20, 10, PayrollPermission.PAYROLL_REVIEW),
    error => error.code === 'PAYROLL_PERMISSION_REQUIRED'
  );
});

test('cross-company membership, inactive users, and inactive companies are denied', async () => {
  const crossCompanyManager = createAuthorizationManager({
    user: { id: 20, companyId: 11, isActive: true, role: 'hr_manager' },
    grants: [{
      companyId: 10,
      userId: 20,
      permission: PayrollPermission.VIEW_PAYROLL,
      revokedAt: null,
    }],
  });
  await assert.rejects(
    requirePayrollPermission(crossCompanyManager, 20, 10, PayrollPermission.VIEW_PAYROLL),
    error => error.code === 'COMPANY_MEMBERSHIP_REQUIRED'
  );

  const inactiveUserManager = createAuthorizationManager({
    user: { id: 20, companyId: 10, isActive: false, role: 'hr_manager' },
    grants: [{
      companyId: 10,
      userId: 20,
      permission: PayrollPermission.VIEW_PAYROLL,
      revokedAt: null,
    }],
  });
  await assert.rejects(
    requirePayrollPermission(inactiveUserManager, 20, 10, PayrollPermission.VIEW_PAYROLL),
    error => error.code === 'COMPANY_MEMBERSHIP_REQUIRED'
  );

  const inactiveCompanyManager = createAuthorizationManager({
    company: { id: 10, isActive: false, isDeleted: false },
    grants: [{
      companyId: 10,
      userId: 20,
      permission: PayrollPermission.VIEW_PAYROLL,
      revokedAt: null,
    }],
  });
  await assert.rejects(
    requirePayrollPermission(inactiveCompanyManager, 20, 10, PayrollPermission.VIEW_PAYROLL),
    error => error.code === 'COMPANY_INACTIVE'
  );
});
