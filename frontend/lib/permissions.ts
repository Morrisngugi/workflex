/**
 * Frontend Permission System
 * Mirrors backend permissions for UI display logic
 */

export type UserRole = 
  | 'system_admin'
  | 'ceo'
  | 'managing_director'
  | 'cfo'
  | 'finance_manager'
  | 'hr_manager'
  | 'hr_officer'
  | 'accountant'
  | 'payroll_officer'
  | 'department_head'
  | 'employee';

export enum Permission {
  // Employee Management
  CREATE_EMPLOYEE = 'CREATE_EMPLOYEE',
  EDIT_EMPLOYEE = 'EDIT_EMPLOYEE',
  VIEW_EMPLOYEE = 'VIEW_EMPLOYEE',
  DEACTIVATE_EMPLOYEE = 'DEACTIVATE_EMPLOYEE',
  VIEW_ALL_EMPLOYEES = 'VIEW_ALL_EMPLOYEES',
  VIEW_DEPARTMENT_EMPLOYEES = 'VIEW_DEPARTMENT_EMPLOYEES',
  
  // Salary Management
  MANAGE_SALARY = 'MANAGE_SALARY',
  VIEW_SALARY = 'VIEW_SALARY',
  VIEW_OWN_SALARY = 'VIEW_OWN_SALARY',
  
  // Payroll Processing
  INITIATE_PAYROLL = 'INITIATE_PAYROLL',
  APPROVE_PAYROLL_EXECUTIVE = 'APPROVE_PAYROLL_EXECUTIVE',
  APPROVE_PAYROLL_FINANCE = 'APPROVE_PAYROLL_FINANCE',
  VIEW_PAYROLL = 'VIEW_PAYROLL',
  PROCESS_BANK_PAYMENT = 'PROCESS_BANK_PAYMENT',
  
  // Payslip Management
  VIEW_ALL_PAYSLIPS = 'VIEW_ALL_PAYSLIPS',
  VIEW_OWN_PAYSLIP = 'VIEW_OWN_PAYSLIP',
  GENERATE_PAYSLIPS = 'GENERATE_PAYSLIPS',
  
  // Leave Management
  APPROVE_LEAVE = 'APPROVE_LEAVE',
  APPROVE_DEPARTMENT_LEAVE = 'APPROVE_DEPARTMENT_LEAVE',
  REQUEST_LEAVE = 'REQUEST_LEAVE',
  VIEW_LEAVE_REQUESTS = 'VIEW_LEAVE_REQUESTS',
  
  // Company Management
  MANAGE_COMPANY = 'MANAGE_COMPANY',
  VIEW_COMPANY_INFO = 'VIEW_COMPANY_INFO',
  
  // Reports & Analytics
  VIEW_FINANCIAL_REPORTS = 'VIEW_FINANCIAL_REPORTS',
  VIEW_HR_REPORTS = 'VIEW_HR_REPORTS',
  VIEW_DEPARTMENT_REPORTS = 'VIEW_DEPARTMENT_REPORTS',
  
  // Departments
  MANAGE_DEPARTMENTS = 'MANAGE_DEPARTMENTS',
  VIEW_DEPARTMENTS = 'VIEW_DEPARTMENTS',

  // Deduction Management
  MANAGE_DEDUCTIONS = 'MANAGE_DEDUCTIONS',
  VIEW_DEDUCTIONS = 'VIEW_DEDUCTIONS',
  MANAGE_SHIFTS = 'MANAGE_SHIFTS',
}

// Role-Permission mapping (must match backend)
const RolePermissions: Record<UserRole, Permission[]> = {
  system_admin: [
    Permission.MANAGE_COMPANY,
    Permission.VIEW_COMPANY_INFO,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_HR_REPORTS,
    Permission.VIEW_DEPARTMENTS,
  ],
  
  ceo: [
    Permission.MANAGE_SHIFTS,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.VIEW_SALARY,
    Permission.APPROVE_PAYROLL_EXECUTIVE,
    Permission.VIEW_PAYROLL,
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_HR_REPORTS,
    Permission.VIEW_LEAVE_REQUESTS,
    Permission.APPROVE_LEAVE,
    Permission.VIEW_COMPANY_INFO,
    Permission.VIEW_DEPARTMENTS,
  ],
  
  managing_director: [
    Permission.MANAGE_SHIFTS,
    Permission.CREATE_EMPLOYEE,
    Permission.EDIT_EMPLOYEE,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.DEACTIVATE_EMPLOYEE,
    Permission.MANAGE_SALARY,
    Permission.VIEW_SALARY,
    Permission.INITIATE_PAYROLL,
    Permission.APPROVE_PAYROLL_EXECUTIVE,
    Permission.APPROVE_PAYROLL_FINANCE,
    Permission.VIEW_PAYROLL,
    Permission.PROCESS_BANK_PAYMENT,
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.GENERATE_PAYSLIPS,
    Permission.APPROVE_LEAVE,
    Permission.VIEW_LEAVE_REQUESTS,
    Permission.MANAGE_COMPANY,
    Permission.VIEW_COMPANY_INFO,
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_HR_REPORTS,
    Permission.MANAGE_DEPARTMENTS,
    Permission.VIEW_DEPARTMENTS,
    Permission.MANAGE_DEDUCTIONS,
    Permission.VIEW_DEDUCTIONS,
  ],
  
  cfo: [
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.VIEW_SALARY,
    Permission.APPROVE_PAYROLL_EXECUTIVE,
    Permission.VIEW_PAYROLL,
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_LEAVE_REQUESTS,
    Permission.VIEW_COMPANY_INFO,
    Permission.VIEW_DEPARTMENTS,
  ],
  
  finance_manager: [
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.VIEW_SALARY,
    Permission.APPROVE_PAYROLL_FINANCE,
    Permission.VIEW_PAYROLL,
    Permission.PROCESS_BANK_PAYMENT,
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_COMPANY_INFO,
    Permission.VIEW_DEPARTMENTS,
  ],
  
  hr_manager: [
    Permission.MANAGE_SHIFTS,
    Permission.CREATE_EMPLOYEE,
    Permission.EDIT_EMPLOYEE,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.DEACTIVATE_EMPLOYEE,
    Permission.MANAGE_SALARY,
    Permission.VIEW_SALARY,
    Permission.INITIATE_PAYROLL,
    Permission.VIEW_PAYROLL,
    Permission.GENERATE_PAYSLIPS,
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.VIEW_LEAVE_REQUESTS,
    Permission.APPROVE_LEAVE,
    Permission.VIEW_HR_REPORTS,
    Permission.MANAGE_DEPARTMENTS,
    Permission.VIEW_DEPARTMENTS,
    Permission.VIEW_COMPANY_INFO,
    Permission.MANAGE_COMPANY,
  ],
  
  hr_officer: [
    Permission.MANAGE_SHIFTS,
    Permission.CREATE_EMPLOYEE,
    Permission.EDIT_EMPLOYEE,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.VIEW_LEAVE_REQUESTS,
    Permission.VIEW_DEPARTMENTS,
    Permission.VIEW_COMPANY_INFO,
  ],
  
  payroll_officer: [
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.MANAGE_SALARY,
    Permission.VIEW_SALARY,
    Permission.INITIATE_PAYROLL,
    Permission.VIEW_PAYROLL,
    Permission.GENERATE_PAYSLIPS,
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.VIEW_HR_REPORTS,
    Permission.VIEW_DEPARTMENTS,
    Permission.VIEW_COMPANY_INFO,
  ],
  
  accountant: [
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.VIEW_SALARY,
    Permission.VIEW_PAYROLL,
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_DEPARTMENTS,
    Permission.VIEW_COMPANY_INFO,
  ],
  
  department_head: [
    Permission.VIEW_DEPARTMENT_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.APPROVE_DEPARTMENT_LEAVE,
    Permission.VIEW_DEPARTMENT_REPORTS,
    Permission.VIEW_COMPANY_INFO,
  ],
  
  employee: [
    Permission.VIEW_OWN_SALARY,
    Permission.VIEW_OWN_PAYSLIP,
    Permission.REQUEST_LEAVE,
    Permission.VIEW_COMPANY_INFO,
  ],
};

/**
 * Check if a role has a specific permission
 */
export function hasPermission(role: UserRole | undefined, permission: Permission): boolean {
  if (!role) return false;
  const permissions = RolePermissions[role];
  return permissions ? permissions.includes(permission) : false;
}

/**
 * Check if a role has any of the specified permissions
 */
export function hasAnyPermission(role: UserRole | undefined, permissions: Permission[]): boolean {
  return permissions.some(permission => hasPermission(role, permission));
}

/**
 * Check if a role has all of the specified permissions
 */
export function hasAllPermissions(role: UserRole | undefined, permissions: Permission[]): boolean {
  return permissions.every(permission => hasPermission(role, permission));
}

/**
 * Check if user is in management
 */
export function isManagement(role: UserRole | undefined): boolean {
  if (!role) return false;
  const managementRoles: UserRole[] = [
    'ceo',
    'managing_director',
    'cfo',
    'finance_manager',
    'hr_manager',
    'department_head'
  ];
  return managementRoles.includes(role);
}

/**
 * Check if user is executive level
 */
export function isExecutive(role: UserRole | undefined): boolean {
  if (!role) return false;
  const executiveRoles: UserRole[] = ['ceo', 'managing_director', 'cfo'];
  return executiveRoles.includes(role);
}

/**
 * Check if user can manage employees
 */
export function canManageEmployees(role: UserRole | undefined): boolean {
  return hasPermission(role, Permission.CREATE_EMPLOYEE) || 
         hasPermission(role, Permission.EDIT_EMPLOYEE);
}

/**
 * Check if user can initiate payroll
 */
export function canInitiatePayroll(role: UserRole | undefined): boolean {
  return hasPermission(role, Permission.INITIATE_PAYROLL);
}

/**
 * Check if user can approve payroll
 */
export function canApprovePayroll(role: UserRole | undefined): boolean {
  return hasPermission(role, Permission.APPROVE_PAYROLL_EXECUTIVE) || 
         hasPermission(role, Permission.APPROVE_PAYROLL_FINANCE);
}

/**
 * Get user-friendly role name
 */
export function getRoleName(role: UserRole | undefined): string {
  if (!role) return 'Unknown';
  
  const roleNames: Record<UserRole, string> = {
    system_admin: 'System Administrator',
    ceo: 'Chief Executive Officer',
    managing_director: 'Managing Director',
    cfo: 'Chief Financial Officer',
    finance_manager: 'Finance Manager',
    hr_manager: 'HR Manager',
    hr_officer: 'HR Officer',
    accountant: 'Accountant',
    payroll_officer: 'Payroll Officer',
    department_head: 'Department Head',
    employee: 'Employee',
  };
  
  return roleNames[role] || role;
}

/**
 * Get dashboard route based on role
 */
export function getDashboardRoute(role: UserRole | undefined): string {
  if (!role) return '/login';
  
  // System admin has multi-company view
  if (role === 'system_admin') return '/admin';
  
  // Executives and management go to main dashboard
  if (isExecutive(role) || isManagement(role)) return '/dashboard';
  
  // Regular employees go to employee dashboard
  if (role === 'employee') return '/employee';
  
  // Default to dashboard for specialized roles (accountant, payroll officer)
  return '/dashboard';
}
