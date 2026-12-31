import { EmployeeAllowance } from '../entity/EmployeeAllowance';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { Company } from '../entity/Company';
import { User } from '../entity/User';

export interface EmployeeResponseDto {
  id: number;
  email: string;
  role: User['role'];
  name?: string;
  employeeNumber?: string;
  phone?: string;
  profileImageUrl?: string;
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  position?: string;
  designation?: string;
  dateOfJoining?: Date;
  basicSalary?: number;
  grossSalary?: number;
  netSalary?: number;
  salaryType?: User['salaryType'];
  annualLeaveBalance: number;
  annualLeaveTaken: number;
  sickLeaveBalance: number;
  sickLeaveTaken: number;
  companyId?: number;
  shiftCategoryId?: number;
  shiftCategory?: {
    id: number;
    companyId: number;
    name: string;
    description?: string;
    isActive: boolean;
    createdBy?: number;
    updatedBy?: number;
    createdAt: Date;
    updatedAt: Date;
  } | null;
  departmentId?: number;
  department?: {
    id: number;
    name: string;
    description?: string;
    manager?: string;
    budget?: number;
    companyId: number;
    createdAt: Date;
    updatedAt: Date;
  } | null;
  isActive: boolean;
  forcePasswordChange?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EmployeeDetailsResponseDto extends EmployeeResponseDto {
  isTemporaryPassword?: boolean;
  requirePasswordChange?: boolean;
  allowances: Array<{
    id: number;
    employeeId: number;
    companyId: number;
    allowanceType: EmployeeAllowance['allowanceType'];
    customAllowanceName?: string;
    amount: number;
    isActive: boolean;
    description?: string;
    createdAt: Date;
    updatedAt: Date;
  }>;
  salaryStructure: {
    id: number;
    employeeId: number;
    companyId: number;
    basicSalary: number;
    grossSalary: number;
    netSalary: number;
    salaryType: EmployeeSalaryStructure['salaryType'];
    totalAllowances: number;
    allowanceBreakdown?: EmployeeSalaryStructure['allowanceBreakdown'];
    totalDeductions: number;
    deductionBreakdown?: EmployeeSalaryStructure['deductionBreakdown'];
    effectiveFrom?: Date;
    isActive: boolean;
    notes?: string;
    createdAt: Date;
    updatedAt: Date;
  } | null;
}

export interface EmployeeProfileResponseDto extends EmployeeResponseDto {
  isTemporaryPassword?: boolean;
  requirePasswordChange?: boolean;
  company?: {
    id: number;
    name: string;
    kraPin?: string;
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    postalCode?: string;
    registrationNumber?: string;
    industry?: string;
    website?: string;
    businessType?: string;
    incorporationDate?: Date;
    numberOfEmployees?: number;
    logo?: string;
    isActive: boolean;
    workingDays: string[];
    workingHours?: Company['workingHours'];
    clockOutTime: string;
    clockInTime: string;
    isDeleted: boolean;
    deletedAt?: Date;
    deletedBy?: number;
    monthlyPayrollBudget?: number;
    createdAt: Date;
    updatedAt: Date;
  };
}

export function serializeEmployee(employee: User): EmployeeResponseDto {
  return {
    id: employee.id,
    email: employee.email,
    role: employee.role,
    name: employee.name,
    employeeNumber: employee.employeeNumber,
    phone: employee.phone,
    profileImageUrl: employee.profileImageUrl,
    nationalId: employee.nationalId,
    kraPin: employee.kraPin,
    nssfNumber: employee.nssfNumber,
    nhifNumber: employee.nhifNumber,
    position: employee.position,
    designation: employee.designation,
    dateOfJoining: employee.dateOfJoining,
    basicSalary: employee.basicSalary,
    grossSalary: employee.grossSalary,
    netSalary: employee.netSalary,
    salaryType: employee.salaryType,
    annualLeaveBalance: employee.annualLeaveBalance,
    annualLeaveTaken: employee.annualLeaveTaken,
    sickLeaveBalance: employee.sickLeaveBalance,
    sickLeaveTaken: employee.sickLeaveTaken,
    companyId: employee.companyId,
    shiftCategoryId: employee.shiftCategoryId,
    shiftCategory: employee.shiftCategory
      ? {
          id: employee.shiftCategory.id,
          companyId: employee.shiftCategory.companyId,
          name: employee.shiftCategory.name,
          description: employee.shiftCategory.description,
          isActive: employee.shiftCategory.isActive,
          createdBy: employee.shiftCategory.createdBy,
          updatedBy: employee.shiftCategory.updatedBy,
          createdAt: employee.shiftCategory.createdAt,
          updatedAt: employee.shiftCategory.updatedAt,
        }
      : null,
    departmentId: employee.departmentId,
    department: employee.department
      ? {
          id: employee.department.id,
          name: employee.department.name,
          description: employee.department.description,
          manager: employee.department.manager,
          budget: employee.department.budget,
          companyId: employee.department.companyId,
          createdAt: employee.department.createdAt,
          updatedAt: employee.department.updatedAt,
        }
      : null,
    isActive: employee.isActive,
    forcePasswordChange: employee.forcePasswordChange,
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
  };
}

export function serializeEmployeeProfile(employee: User): EmployeeProfileResponseDto {
  const company = employee.company;
  return {
    ...serializeEmployee(employee),
    isTemporaryPassword: employee.isTemporaryPassword,
    requirePasswordChange: employee.requirePasswordChange,
    company: company
      ? {
          id: company.id,
          name: company.name,
          kraPin: company.kraPin,
          email: company.email,
          phone: company.phone,
          address: company.address,
          city: company.city,
          postalCode: company.postalCode,
          registrationNumber: company.registrationNumber,
          industry: company.industry,
          website: company.website,
          businessType: company.businessType,
          incorporationDate: company.incorporationDate,
          numberOfEmployees: company.numberOfEmployees,
          logo: company.logo,
          isActive: company.isActive,
          workingDays: company.workingDays,
          workingHours: company.workingHours,
          clockOutTime: company.clockOutTime,
          clockInTime: company.clockInTime,
          isDeleted: company.isDeleted,
          deletedAt: company.deletedAt,
          deletedBy: company.deletedBy,
          monthlyPayrollBudget: company.monthlyPayrollBudget,
          createdAt: company.createdAt,
          updatedAt: company.updatedAt,
        }
      : undefined,
  };
}

export function serializeEmployeeDetails(
  employee: User,
  annualLeaveTaken: number,
  sickLeaveTaken: number,
  allowances: EmployeeAllowance[],
  salaryStructure: EmployeeSalaryStructure | null,
): EmployeeDetailsResponseDto {
  const base = serializeEmployee(employee);
  return {
    ...base,
    isTemporaryPassword: employee.isTemporaryPassword,
    requirePasswordChange: employee.requirePasswordChange,
    annualLeaveTaken,
    sickLeaveTaken,
    allowances: allowances.map(allowance => ({
      id: allowance.id,
      employeeId: allowance.employeeId,
      companyId: allowance.companyId,
      allowanceType: allowance.allowanceType,
      customAllowanceName: allowance.customAllowanceName,
      amount: allowance.amount,
      isActive: allowance.isActive,
      description: allowance.description,
      createdAt: allowance.createdAt,
      updatedAt: allowance.updatedAt,
    })),
    salaryStructure: salaryStructure
      ? {
          id: salaryStructure.id,
          employeeId: salaryStructure.employeeId,
          companyId: salaryStructure.companyId,
          basicSalary: salaryStructure.basicSalary,
          grossSalary: salaryStructure.grossSalary,
          netSalary: salaryStructure.netSalary,
          salaryType: salaryStructure.salaryType,
          totalAllowances: salaryStructure.totalAllowances,
          allowanceBreakdown: salaryStructure.allowanceBreakdown,
          totalDeductions: salaryStructure.totalDeductions,
          deductionBreakdown: salaryStructure.deductionBreakdown,
          effectiveFrom: salaryStructure.effectiveFrom,
          isActive: salaryStructure.isActive,
          notes: salaryStructure.notes,
          createdAt: salaryStructure.createdAt,
          updatedAt: salaryStructure.updatedAt,
        }
      : null,
  };
}
