// Type definitions matching backend entities

export interface User {
  [x: string]: any;
  id: number;
  email: string;
  name: string;
  employeeNumber?: string;
  phone?: string;
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  basicSalary?: number;
  grossSalary?: number;
  netSalary?: number;
  salaryType?: 'GROSS' | 'NET';
  role: "system_admin" | "ceo" | "managing_director" | "cfo" | "finance_manager" | "hr_manager" | "hr_officer" | "accountant" | "payroll_officer" | "department_head" | "employee";
  companyId?: number;
  departmentId?: number;
  shiftCategoryId?: number;
  shiftCategory?: { id: number; name: string; isActive?: boolean } | null;
  department?: string;
  designation?: string;
  position?: string;
  annualLeaveBalance: number;
  sickLeaveBalance: number;
  annualLeaveTaken: number;
  sickLeaveTaken: number;
  createdAt: string;
  updatedAt: string;
  dateOfJoining?: string; // Date when employee joined the company
  companyLogo?: string;
  profileImageUrl?: string;
  requirePasswordChange?: boolean;
  isTemporaryPassword?: boolean;
  forcePasswordChange?: boolean;
  // Extended properties for employee details
  allowances?: EmployeeAllowance[];
  salaryStructure?: {
    basicSalary: number;
    grossSalary: number;
    netSalary: number;
    salaryType: string;
    totalAllowances: number;
    totalDeductions: number;
    effectiveFrom: string;
    deductionBreakdown: Array<{
      name: string;
      deductionType: string;
      employeeDeduction: number;
      employerDeduction: number;
      totalDeduction: number;
    }>;
  };
}

export enum AllowanceType {
  HOUSE = 'HOUSE',
  TRANSPORT = 'TRANSPORT',
  MEDICAL = 'MEDICAL',
  LEAVE = 'LEAVE',
  LUNCH = 'LUNCH',
  AIRTIME = 'AIRTIME',
  RISK = 'RISK',
  ACTING = 'ACTING',
  HARDSHIP = 'HARDSHIP',
  OVERTIME = 'OVERTIME',
  COMMUTER = 'COMMUTER',
  ENTERTAINMENT = 'ENTERTAINMENT',
  UTILITY = 'UTILITY',
  FUEL = 'FUEL',
  CAR = 'CAR',
  TRAVEL = 'TRAVEL',
  EDUCATION = 'EDUCATION',
  RESPONSIBILITY = 'RESPONSIBILITY',
  OTHER = 'OTHER'
}

export interface EmployeeAllowance {
  id: number;
  employeeId: number;
  companyId: number;
  allowanceType: AllowanceType;
  customAllowanceName?: string;
  amount: number;
  isActive: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AllowanceTypeOption {
  value: AllowanceType;
  label: string;
}

export interface SalaryCalculationRequest {
  basicSalary: number;
  salaryType: 'GROSS' | 'NET';
  allowances?: Array<{
    allowanceType: AllowanceType;
    amount: number;
  }>;
}

export interface SalaryCalculationResponse {
  salaryType: 'GROSS' | 'NET';
  enteredValue: number;
  basicSalary: number;
  totalAllowances: number;
  grossSalary: number;
  totalDeductions: number;
  netSalary: number;
  deductionBreakdown: any;
  message: string;
  iterations?: number;
}

export interface ClockInLocation {
  id?: string | number;
  name?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  enabled: boolean;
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
  clockInLocations?: ClockInLocation[];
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

export interface PayrollSetting {
  id: number;
  companyId: number;
  payePersonalRelief: number;
  payeInsuranceReliefRate: number;
  payeInsuranceReliefCap: number;
  nssfLowerEarningsLimit: number;
  nssfUpperEarningsLimit: number;
  nssfEmployeeRate: number;
  nssfEmployerRate: number;
  nssfMaxEmployeeDeduction: number;
  nssfMaxEmployerDeduction: number;
  shifRate: number;
  housingLevyEmployeeRate: number;
  housingLevyEmployerRate: number;
  payPeriod: string;
  payDay: number;
  currency: string;
  taxYearStart: string;
  createdAt: string;
  updatedAt: string;
}

export type PayrollEligibilityState = "UNSET" | "ELIGIBLE" | "INELIGIBLE";

export interface PayrollEligibilityEmployee {
  employeeId: number;
  name: string | null;
  employeeNumber: string | null;
  isActive: boolean;
  state: PayrollEligibilityState;
  version: number;
  effectiveAt: string | null;
}

export interface PayrollEligiblePopulationPreview {
  companyId: number;
  cutoff: string;
  employeeCount: number;
  employees: Array<{
    employeeId: number;
    name: string | null;
    employeeNumber: string | null;
    eligibilityHistoryId: number;
    eligibilityVersion: number;
    frozenAt: string;
  }>;
}

export type PayrollWorkflowLifecycleState = "DRAFT" | "ACTIVE" | "ARCHIVED";
export type PayrollWorkflowDecisionRule = "ANY" | "ALL" | "QUORUM";
export type PayrollWorkflowApprovalPermission =
  | "PAYROLL_REVIEW"
  | "PAYROLL_APPROVE"
  | "PAYROLL_FINANCIAL_APPROVAL";

export interface PayrollWorkflowStageInput {
  name: string;
  decisionRule: PayrollWorkflowDecisionRule;
  quorumThreshold?: number | null;
  requiredPermission: PayrollWorkflowApprovalPermission;
  assigneeUserIds: number[];
}

export interface PayrollWorkflowAssignee {
  userId: number;
  displayName: string | null;
  employeeNumber: string | null;
}

export interface PayrollWorkflowStage {
  id?: number;
  stageOrder: number;
  name: string;
  decisionRule: PayrollWorkflowDecisionRule;
  quorumThreshold: number | null;
  requiredPermission: PayrollWorkflowApprovalPermission;
  assignees: PayrollWorkflowAssignee[];
}

export interface PayrollWorkflowDefinition {
  id: number;
  companyId: number;
  workflowId: number;
  version: number;
  revision: number;
  name: string;
  description: string | null;
  state: PayrollWorkflowLifecycleState;
  createdByUserId: number;
  updatedByUserId: number;
  createdAt: string;
  updatedAt: string;
  activatedAt: string | null;
  archivedAt: string | null;
  stages: PayrollWorkflowStage[];
}

export interface PayrollRunWorkflowSnapshot {
  companyId: number;
  payrollRunId: number;
  workflowId: number;
  workflowDefinitionId: number;
  workflowVersion: number;
  workflowName: string;
  workflowDescription: string | null;
  capturedByUserId: number;
  capturedAt: string;
  stages: PayrollWorkflowStage[];
}

export interface PayrollWorkflowAssigneeOption extends PayrollWorkflowAssignee {
  permissions: PayrollWorkflowApprovalPermission[];
}

export type PayrollWorkflowExecutionState =
  | "PENDING"
  | "IN_PROGRESS"
  | "APPROVED"
  | "REJECTED"
  | "RETURNED";

export interface PayrollWorkflowExecutionStageView {
  stageOrder: number;
  name: string;
  decisionRule: "ANY" | "ALL" | "QUORUM";
  quorumThreshold: number | null;
  requiredPermission: PayrollWorkflowApprovalPermission;
  state: "PENDING" | "IN_PROGRESS" | "APPROVED" | "REJECTED" | "RETURNED";
  cycleVersion: number;
  stageVersion: number;
  version: number;
  effectiveAssignees: number[];
}

export interface PayrollWorkflowExecutionDecisionView {
  id: number;
  snapshotStageOrder: number;
  cycleVersion: number;
  stageVersion: number;
  actorUserId: number;
  decision: "APPROVE" | "REJECT" | "RETURN_FOR_CORRECTION";
  reason: string | null;
  comment: string | null;
  idempotencyKey: string;
  createdAt: string;
}

export interface PayrollWorkflowExecutionReassignmentView {
  id: number;
  snapshotStageOrder: number;
  cycleVersion: number;
  oldAssigneeUserId: number;
  newAssigneeUserId: number;
  actorUserId: number;
  reason: string;
  createdAt: string;
}

export interface PayrollWorkflowExecutionCorrectionView {
  id: number;
  fromCycleVersion: number;
  toCycleVersion: number;
  actorUserId: number;
  reason: string;
  createdAt: string;
}

export interface PayrollWorkflowExecutionAuditView {
  id: number;
  actorUserId: number | null;
  action: string;
  reason: string | null;
  cycleVersion: number;
  stageVersion: number;
  stageOrder: number | null;
  createdAt: string;
}

export interface PayrollWorkflowExecutionView {
  id: number;
  companyId: number;
  payrollRunId: number;
  snapshotId: number;
  state: PayrollWorkflowExecutionState;
  currentStageOrder: number | null;
  cycleVersion: number;
  stageVersion: number;
  openedByUserId: number;
  openedAt: string;
  updatedAt: string;
  stages: PayrollWorkflowExecutionStageView[];
  decisions: PayrollWorkflowExecutionDecisionView[];
  reassignments: PayrollWorkflowExecutionReassignmentView[];
  corrections: PayrollWorkflowExecutionCorrectionView[];
  audit: PayrollWorkflowExecutionAuditView[];
}

export interface DeductionTier {
  id: number;
  deductionConfigId: number;
  tierName: string;
  minAmount: number;
  maxAmount: number | null;
  rate: number;
  fixedAmount: number | null;
  order: number;
  isActive: boolean;
}

export interface PayrollDeductionConfig {
  id: number;
  deductionType: string;
  name: string;
  description: string;
  calculationType: string;
  appliedTo: string;
  rate: number | null;
  fixedAmount: number | null;
  maximumDeduction: number | null;
  isActive: boolean;
  remittedTo: string;
  remittanceDeadline: string;
  companyId: number | null;
  tiers?: DeductionTier[];
  createdAt: string;
  updatedAt: string;
}

export interface DaySchedule {
  enabled: boolean;
  startTime: string;
  endTime: string;
  startTime2?: string;
  endTime2?: string;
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


// Request/Response types
export interface LoginRequest {
  email: string;
  password: string;
  companyId?: number;
}

export interface LoginResponse {
  token: string;
  user: User;
  requirePasswordChange?: boolean;
  isTemporaryPassword?: boolean;
  forcePasswordChange?: boolean;
  firstLogin?: boolean;
}

export interface CreateEmployeeRequest {
  email: string;
  name: string;
  departmentId: number; // Required: every employee must belong to a department
  employeeNumber?: string;
  phone?: string;
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  grossSalary?: number;
  role?: "system_admin" | "ceo" | "managing_director" | "cfo" | "finance_manager" | "hr_manager" | "hr_officer" | "accountant" | "payroll_officer" | "department_head" | "employee";
  annualLeaveBalance?: number;
  sickLeaveBalance?: number;
  dateOfJoining?: string; // ISO date string (YYYY-MM-DD)
}

export interface UpdateEmployeeRequest {
  name?: string;
  email?: string;
  phone?: string;
  employeeNumber?: string;
  departmentId?: number; // Can update department assignment
  nationalId?: string;
  kraPin?: string;
  nssfNumber?: string;
  nhifNumber?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  grossSalary?: number;
  role?: "system_admin" | "ceo" | "managing_director" | "cfo" | "finance_manager" | "hr_manager" | "hr_officer" | "accountant" | "payroll_officer" | "department_head" | "employee";
  annualLeaveBalance?: number;
  sickLeaveBalance?: number;
  dateOfJoining?: string; // ISO date string (YYYY-MM-DD)
}

export interface AttendanceStats {
  totalEmployees: number;
  present: number;
  absent: number;
  onLeave: number;
  presentPercentage: string;
}

export interface Payslip {
  id: number;
  employeeId: number;
  companyId: number;
  payPeriodStart: string;
  payPeriodEnd: string;
  grossSalary: number;
  deductions: PayslipDeduction[];
  totalDeductions: number;
  netSalary: number;
  employerContributions: number;
  status: "DRAFT" | "PROCESSED" | "PAID";
  pdfPath?: string;
  notes?: string;
  processedById: number;
  createdAt: string;
  employee?: User;
}

export interface PayslipDeduction {
  name: string;
  type: string;
  amount: number;
  appliedTo: string;
}
