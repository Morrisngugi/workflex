import { Request, Response, NextFunction } from 'express';

// Define all system roles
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

const ASSIGNABLE_COMPANY_ROLES: readonly UserRole[] = [
  'ceo',
  'managing_director',
  'cfo',
  'finance_manager',
  'hr_manager',
  'hr_officer',
  'accountant',
  'payroll_officer',
  'department_head',
  'employee'
];

const ROLE_ASSIGNMENTS: Partial<Record<UserRole, readonly UserRole[]>> = {
  ceo: ASSIGNABLE_COMPANY_ROLES,
  managing_director: ASSIGNABLE_COMPANY_ROLES,
  hr_manager: ['employee', 'department_head', 'hr_officer', 'payroll_officer', 'accountant'],
  hr_officer: ['employee', 'department_head']
};

export function canAssignUserRole(
  actorRole: UserRole,
  targetRole: unknown
): targetRole is Exclude<UserRole, 'system_admin'> {
  return typeof targetRole === 'string' &&
    (ROLE_ASSIGNMENTS[actorRole] || []).includes(targetRole as UserRole);
}

// Define permission categories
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
}

// Role-Permission mapping
export const RolePermissions: Record<UserRole, Permission[]> = {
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
    // Employee Management - Full Access
    Permission.CREATE_EMPLOYEE,
    Permission.EDIT_EMPLOYEE,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.DEACTIVATE_EMPLOYEE,
    
    // Salary Management - Full Access
    Permission.MANAGE_SALARY,
    Permission.VIEW_SALARY,
    
    // Payroll Processing - Full Access
    Permission.INITIATE_PAYROLL,
    Permission.APPROVE_PAYROLL_EXECUTIVE,
    Permission.APPROVE_PAYROLL_FINANCE,
    Permission.VIEW_PAYROLL,
    Permission.PROCESS_BANK_PAYMENT,
    
    // Payslip Management - Full Access
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.GENERATE_PAYSLIPS,
    
    // Leave Management - Full Access
    Permission.APPROVE_LEAVE,
    Permission.VIEW_LEAVE_REQUESTS,
    
    // Company Management - Full Access
    Permission.MANAGE_COMPANY,
    Permission.VIEW_COMPANY_INFO,
    
    // Reports & Analytics - Full Access
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_HR_REPORTS,
    
    // Departments - Full Access
    Permission.MANAGE_DEPARTMENTS,
    Permission.VIEW_DEPARTMENTS,
    
    // Deduction Management - Full Access
    Permission.MANAGE_DEDUCTIONS,
    Permission.VIEW_DEDUCTIONS,
  ],
  
  managing_director: [
    // Employee Management - Full Access
    Permission.CREATE_EMPLOYEE,
    Permission.EDIT_EMPLOYEE,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.DEACTIVATE_EMPLOYEE,

    // Salary Management - Full Access
    Permission.MANAGE_SALARY,
    Permission.VIEW_SALARY,

    // Payroll Processing - Full Access
    Permission.INITIATE_PAYROLL,
    Permission.APPROVE_PAYROLL_EXECUTIVE,
    Permission.APPROVE_PAYROLL_FINANCE,
    Permission.VIEW_PAYROLL,
    Permission.PROCESS_BANK_PAYMENT,

    // Payslip Management - Full Access
    Permission.VIEW_ALL_PAYSLIPS,
    Permission.GENERATE_PAYSLIPS,

    // Leave Management - Full Access
    Permission.APPROVE_LEAVE,
    Permission.VIEW_LEAVE_REQUESTS,

    // Company Management - Full Access
    Permission.MANAGE_COMPANY,
    Permission.VIEW_COMPANY_INFO,

    // Reports & Analytics - Full Access
    Permission.VIEW_FINANCIAL_REPORTS,
    Permission.VIEW_HR_REPORTS,

    // Departments - Full Access
    Permission.MANAGE_DEPARTMENTS,
    Permission.VIEW_DEPARTMENTS,

    // Deduction Management - Full Access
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
    Permission.VIEW_DEDUCTIONS,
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
    Permission.VIEW_DEDUCTIONS,
  ],
  
  hr_manager: [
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
    Permission.MANAGE_DEDUCTIONS,
    Permission.VIEW_DEDUCTIONS,
  ],
  
  hr_officer: [
    Permission.CREATE_EMPLOYEE,
    Permission.EDIT_EMPLOYEE,
    Permission.VIEW_ALL_EMPLOYEES,
    Permission.VIEW_EMPLOYEE,
    Permission.VIEW_LEAVE_REQUESTS,
    Permission.APPROVE_LEAVE,
    Permission.VIEW_DEPARTMENTS,
    Permission.VIEW_COMPANY_INFO,
    Permission.MANAGE_COMPANY,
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
    Permission.VIEW_DEDUCTIONS,
  ],
  
  department_head: [
    Permission.VIEW_DEPARTMENT_EMPLOYEES,
    Permission.VIEW_LEAVE_REQUESTS,
    Permission.APPROVE_DEPARTMENT_LEAVE,
    Permission.VIEW_DEPARTMENT_REPORTS,
    Permission.VIEW_COMPANY_INFO,
    Permission.VIEW_OWN_PAYSLIP,
    Permission.REQUEST_LEAVE,
  ],
  
  employee: [
    Permission.VIEW_OWN_SALARY,
    Permission.VIEW_OWN_PAYSLIP,
    Permission.REQUEST_LEAVE,
    Permission.VIEW_COMPANY_INFO,
  ],
};

// Helper function to check if a role has a specific permission
export function hasPermission(role: UserRole, permission: Permission): boolean {
  const permissions = RolePermissions[role];
  return permissions ? permissions.includes(permission) : false;
}

// Helper function to check if a role has any of the specified permissions
export function hasAnyPermission(role: UserRole, permissions: Permission[]): boolean {
  return permissions.some(permission => hasPermission(role, permission));
}

// Helper function to check if a role has all of the specified permissions
export function hasAllPermissions(role: UserRole, permissions: Permission[]): boolean {
  return permissions.every(permission => hasPermission(role, permission));
}

// Middleware to check for specific permission
export function requirePermission(...permissions: Permission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;
    
    if (!user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    const userRole = user.role as UserRole;
    
    // Check if user has any of the required permissions
    const hasRequiredPermission = hasAnyPermission(userRole, permissions);
    
    if (!hasRequiredPermission) {
      return res.status(403).json({ 
        message: 'Access denied. Insufficient permissions.',
        required: permissions,
        role: userRole
      });
    }
    
    next();
  };
}

// Middleware to check for specific roles
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;
    
    if (!user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    
    const userRole = user.role as UserRole;
    
    if (!roles.includes(userRole)) {
      return res.status(403).json({ 
        message: 'Access denied. Invalid role.',
        required: roles,
        role: userRole
      });
    }
    
    next();
  };
}

export function requireCompanyPermission(...permissions: Permission[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user;

    if (!user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    if (user.role === 'system_admin' || !user.companyId) {
      return res.status(403).json({ message: 'Company access is required.' });
    }

    if (!hasAnyPermission(user.role as UserRole, permissions)) {
      return res.status(403).json({
        message: 'Access denied. Insufficient permissions.',
        required: permissions
      });
    }

    next();
  };
}

// Combined middleware: requires authentication + permission check
export function requireAuth(...permissions: Permission[]) {
  return requirePermission(...permissions);
}

// Helper to check if user is in management (executive/management roles)
export function isManagement(role: UserRole): boolean {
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

// Helper to check if user is executive level
export function isExecutive(role: UserRole): boolean {
  const executiveRoles: UserRole[] = ['ceo', 'managing_director', 'cfo'];
  return executiveRoles.includes(role);
}

// Helper to check if user can manage employees
export function canManageEmployees(role: UserRole): boolean {
  return hasPermission(role, Permission.CREATE_EMPLOYEE) || 
         hasPermission(role, Permission.EDIT_EMPLOYEE);
}

// Helper to check if user can initiate payroll
export function canInitiatePayroll(role: UserRole): boolean {
  return hasPermission(role, Permission.INITIATE_PAYROLL);
}

// Helper to check if user can approve payroll
export function canApprovePayroll(role: UserRole): boolean {
  return hasPermission(role, Permission.APPROVE_PAYROLL_EXECUTIVE) || 
         hasPermission(role, Permission.APPROVE_PAYROLL_FINANCE);
}
