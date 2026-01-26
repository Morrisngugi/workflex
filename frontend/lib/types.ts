// Type definitions matching backend entities

export interface User {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  grossSalary?: number;
  role: "admin" | "hr_manager" | "employee" | "system_admin";
  companyId?: number;
  annualLeaveBalance: number;
  sickLeaveBalance: number;
  annualLeaveTaken: number;
  sickLeaveTaken: number;
  createdAt: string;
  updatedAt: string;
  temporaryPassword?: string; // Only in API response for newly created users
}

export interface Company {
  id: number;
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  kraPin?: string;
  city?: string;
  postalCode?: string;
  registrationNumber?: string;
  industry?: string;
  website?: string;
  businessType?: string;
  incorporationDate?: string;
  numberOfEmployees?: number;
  logo?: string;
  isActive?: boolean;
  workingDays?: string[];
  workingHours?: WorkingHours;
  createdAt: string;
  updatedAt: string;
}

export interface WorkingHours {
  monday: DaySchedule;
  tuesday: DaySchedule;
  wednesday: DaySchedule;
  thursday: DaySchedule;
  friday: DaySchedule;
  saturday: DaySchedule;
  sunday: DaySchedule;
}

export interface DaySchedule {
  enabled: boolean;
  startTime: string;
  endTime: string;
}

export interface AttendanceRecord {
  id: number;
  userId: number;
  date: string;
  checkIn?: string;
  checkOut?: string;
  status: "present" | "absent" | "leave" | "holiday";
  notes?: string;
  user?: User;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequest {
  id: number;
  userId: number;
  leaveType: "annual" | "sick";
  startDate: string;
  endDate: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewedBy?: number;
  reviewedAt?: string;
  user?: User;
  createdAt: string;
  updatedAt: string;
}

export interface Holiday {
  id: number;
  name: string;
  date: string;
  isRecurring: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollSetting {
  id: number;
  companyId: number;
  payPeriod: "monthly" | "weekly" | "bi-weekly";
  payDay: number;
  overtimeRate: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeductionTier {
  id: number;
  configId: number;
  minAmount: number;
  maxAmount?: number;
  rate: number;
  fixedAmount: number;
}

export interface PayrollDeductionConfig {
  id: number;
  companyId: number;
  deductionType: string;
  isActive: boolean;
  tiers: DeductionTier[];
  createdAt: string;
  updatedAt: string;
}

// Request/Response types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface CreateEmployeeRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  grossSalary?: number;
  role?: "employee";
  annualLeaveBalance?: number;
  sickLeaveBalance?: number;
}

export interface UpdateEmployeeRequest {
  firstName?: string;
  lastName?: string;
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  grossSalary?: number;
  annualLeaveBalance?: number;
  sickLeaveBalance?: number;
}

export interface AttendanceStats {
  totalEmployees: number;
  present: number;
  absent: number;
  onLeave: number;
  presentPercentage: string;
}
