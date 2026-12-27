import { EntityManager, getRepository } from 'typeorm';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { EmployeeAllowance } from '../entity/EmployeeAllowance';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { LeaveRequest } from '../entity/LeaveRequest';
import { PayrollDeductionService, DeductionBreakdown } from './PayrollDeductionService';
import { Decimal } from 'decimal.js';
import { countUniqueAttendanceBusinessDates, formatBusinessDate } from './shiftAttendance';
import { createHash } from 'crypto';
import { PAYROLL_CALCULATION_RULES_VERSION } from './payrollCalculationRulesVersion';

export { PAYROLL_CALCULATION_RULES_VERSION };

export type PayrollCalculationFailureCategory =
  | 'MISSING_EMPLOYEE'
  | 'MISSING_SALARY'
  | 'AMBIGUOUS_SALARY'
  | 'STALE_INPUTS'
  | 'INVALID_CALCULATION'
  | 'DATABASE_FAILURE'
  | 'DATABASE_PERMANENT_FAILURE'
  | 'CALCULATION_FAILURE';

export type DatabaseFailureDisposition = 'TRANSIENT' | 'PERMANENT' | null;

function isErrorRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function classifyDatabaseFailure(error: unknown): DatabaseFailureDisposition {
  const pending: unknown[] = [error];
  const visited = new Set<object>();
  const transientCodes = new Set([
    '40001',
    '40P01',
    '55P03',
    '57P01',
    '57P02',
    '57P03',
    'ECONNABORTED',
    'ECONNREFUSED',
    'ECONNRESET',
    'EHOSTUNREACH',
    'EPIPE',
    'ETIMEDOUT',
    'EAI_AGAIN',
    'ENETUNREACH',
  ]);
  let databaseError = false;

  while (pending.length > 0) {
    const current = pending.pop();
    if (!isErrorRecord(current) || visited.has(current)) continue;
    visited.add(current);

    const name = typeof current.name === 'string' ? current.name : '';
    const code = typeof current.code === 'string'
      ? current.code
      : typeof current.sqlState === 'string'
        ? current.sqlState
        : '';
    if (name === 'QueryFailedError' || name === 'DatabaseError' ||
        name === 'ConnectionError' || name === 'ConnectionNotFoundError') {
      databaseError = true;
    }
    if (transientCodes.has(code) || code.startsWith('08')) return 'TRANSIENT';

    for (const nested of [current.driverError, current.cause, current.originalError]) {
      if (nested !== undefined) pending.push(nested);
    }
  }

  return databaseError ? 'PERMANENT' : null;
}

export type PayrollEmployeeCalculationOutcome =
  | {
      employeeId: number;
      status: 'COMPLETED';
      result: PayrollCalculationResult;
      inputFingerprint: string;
    }
  | {
      employeeId: number;
      status: 'FAILED';
      failureCategory: PayrollCalculationFailureCategory;
      diagnosticCode: string;
      diagnosticMessage: string;
      inputFingerprint?: string;
    };

function stableSerialize(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) =>
      `${JSON.stringify(key)}:${stableSerialize(record[key])}`
    ).join(',')}}`;
  }
  return JSON.stringify(value) || 'null';
}

export function fingerprintPayrollInputs(
  snapshot: unknown,
  rulesVersion: string = PAYROLL_CALCULATION_RULES_VERSION
): string {
  return createHash('sha256')
    .update(stableSerialize({ rulesVersion, snapshot }))
    .digest('hex');
}

function classifyCalculationFailure(error: unknown): {
  category: PayrollCalculationFailureCategory;
  code: string;
  message: string;
} {
  const databaseDisposition = classifyDatabaseFailure(error);
  if (databaseDisposition === 'TRANSIENT') {
    return { category: 'DATABASE_FAILURE', code: 'PAYROLL_DATA_ACCESS_FAILED', message: 'A temporary database availability issue prevented payroll processing. Retry after system health is restored.' };
  }
  if (databaseDisposition === 'PERMANENT') {
    return { category: 'DATABASE_PERMANENT_FAILURE', code: 'PAYROLL_DATA_OPERATION_FAILED', message: 'A database operation prevented payroll processing. Administrator review is required before retrying.' };
  }
  const message = error instanceof Error ? error.message : '';
  if (message.includes('not found or inactive')) {
    return { category: 'MISSING_EMPLOYEE', code: 'EMPLOYEE_UNAVAILABLE', message: 'Employee is unavailable for this payroll run.' };
  }
  if (message.includes('no salary configured')) {
    return { category: 'MISSING_SALARY', code: 'SALARY_NOT_CONFIGURED', message: 'No applicable salary structure is configured.' };
  }
  if (message.includes('Ambiguous overlapping')) {
    return { category: 'AMBIGUOUS_SALARY', code: 'SALARY_STRUCTURE_AMBIGUOUS', message: 'More than one applicable salary structure conflicts for this period.' };
  }
  if (message.includes('invalid') || message.includes('Invalid')) {
    return { category: 'INVALID_CALCULATION', code: 'PAYROLL_INPUT_INVALID', message: 'Payroll inputs are invalid and require correction.' };
  }
  return { category: 'CALCULATION_FAILURE', code: 'PAYROLL_CALCULATION_FAILED', message: 'Payroll calculation failed. Review the employee payroll inputs before retrying.' };
}

export interface AttendanceSummary {
  totalWorkingDays: number;
  daysPresent: number;
  daysAbsent: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  effectiveWorkingDays: number; // present + paid leave
}

export interface PayrollCalculationResult {
  employeeId: number;
  employeeName: string;
  employeeNumber?: string;
  position?: string;
  department?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountName?: string;
  
  // Salary components
  basicSalary: number;
  grossSalary: number;
  netSalary: number;
  
  // Allowances
  totalAllowances: number;
  allowanceBreakdown: Array<{
    allowanceType: string;
    amount: number;
    customAllowanceName?: string;
    description?: string;
  }>;
  
  // Deductions
  totalDeductions: number;
  deductionBreakdown: DeductionBreakdown[];
  employerContributions: number;
  
  // Attendance-based adjustments
  attendance: AttendanceSummary;
  prorated: boolean;
  proratedSalary?: number;
  
  // Additional deductions (to be implemented later)
  loanDeductions: number;
  advanceDeductions: number;
  otherDeductions: number;
}

export function selectApplicableSalaryStructure(
  structures: EmployeeSalaryStructure[],
  payPeriodStart: Date
): EmployeeSalaryStructure | null {
  const payrollDate = new Date(payPeriodStart);
  payrollDate.setHours(0, 0, 0, 0);

  const applicable = structures.filter((structure) => {
    if (!structure.isActive) return false;
    if (!structure.effectiveFrom) return true;
    const effectiveFrom = new Date(structure.effectiveFrom);
    effectiveFrom.setHours(0, 0, 0, 0);
    return effectiveFrom <= payrollDate;
  }).sort((a, b) => {
    const aDate = a.effectiveFrom ? new Date(a.effectiveFrom).getTime() : 0;
    const bDate = b.effectiveFrom ? new Date(b.effectiveFrom).getTime() : 0;
    if (aDate !== bDate) return bDate - aDate;
    const createdAtDifference =
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return createdAtDifference || a.id - b.id;
  });

  if (applicable.length === 0) return null;
  const latestStructure = applicable[0];
  const latestDate = latestStructure.effectiveFrom
    ? new Date(latestStructure.effectiveFrom).getTime()
    : 0;
  const latestCreatedAt = new Date(latestStructure.createdAt).getTime();
  const sameEffectiveDate = applicable.filter((structure) => {
    const date = structure.effectiveFrom
      ? new Date(structure.effectiveFrom).getTime()
      : 0;
    return date === latestDate;
  });
  const signature = (structure: EmployeeSalaryStructure) => stableSerialize({
    basicSalary: Number(structure.basicSalary),
    grossSalary: Number(structure.grossSalary),
    totalAllowances: Number(structure.totalAllowances || 0),
    allowanceBreakdown: structure.allowanceBreakdown || [],
  });
  const exactTie = sameEffectiveDate.filter((structure) =>
    new Date(structure.createdAt).getTime() === latestCreatedAt
  );
  if ((sameEffectiveDate.length > 1 &&
       sameEffectiveDate.some((structure) =>
         Number(structure.grossSalary) !== Number(sameEffectiveDate[0].grossSalary)
       )) ||
      (exactTie.length > 1 &&
       exactTie.some((structure) => signature(structure) !== signature(exactTie[0])))) {
    throw new Error('Ambiguous overlapping active salary structures for payroll period');
  }
  return latestStructure;
}

export class PayrollCalculationService {
  /**
   * Calculate payroll for a single employee for a specific pay period
   * @param useAttendance - If false, assumes employee worked all days. If true, uses actual attendance records.
   */
  static async calculateEmployeePayroll(
    employeeId: number,
    companyId: number,
    payPeriodStart: Date,
    payPeriodEnd: Date,
    useAttendance: boolean = false,
    manager?: EntityManager
  ): Promise<PayrollCalculationResult> {
    const userRepo = manager ? manager.getRepository(User) : getRepository(User);
    const allowanceRepo = manager ? manager.getRepository(EmployeeAllowance) : getRepository(EmployeeAllowance);
    const salaryStructureRepo = manager
      ? manager.getRepository(EmployeeSalaryStructure)
      : getRepository(EmployeeSalaryStructure);

    // Get employee details
    const employee = await userRepo.findOne({
      where: { id: employeeId, companyId, isActive: true },
    });

    if (!employee) {
      throw new Error(`Employee ${employeeId} not found or inactive`);
    }

    // Try to get saved salary structure first
    let basicSalary = 0;
    let grossSalary = 0;
    let totalAllowances = 0;
    let allowanceBreakdown: any[] = [];

    const applicableStructures = await salaryStructureRepo.find({
      where: { employeeId, companyId, isActive: true },
      order: { effectiveFrom: 'DESC', createdAt: 'DESC', id: 'ASC' },
    });
    const savedStructure = selectApplicableSalaryStructure(applicableStructures, payPeriodStart);

    if (savedStructure) {
      // Use saved structure
      basicSalary = Number(savedStructure.basicSalary);
      grossSalary = Number(savedStructure.grossSalary);
      totalAllowances = Number(savedStructure.totalAllowances || 0);
      allowanceBreakdown = savedStructure.allowanceBreakdown || [];
    } else if (employee.grossSalary && employee.grossSalary > 0) {
      // Legacy compatibility only: this current employee value has no effective-date/audit history
      // and must not be treated as an authoritative historical period salary.
      grossSalary = Number(employee.grossSalary);
      basicSalary = Number(employee.basicSalary || grossSalary);

      // Get allowances
      const employeeAllowances = await allowanceRepo.find({
        where: { employeeId, companyId },
      });

      allowanceBreakdown = employeeAllowances.map((a) => ({
        allowanceType: a.allowanceType,
        amount: Number(a.amount),
        customAllowanceName: a.customAllowanceName,
        description: a.description,
      }));

      totalAllowances = allowanceBreakdown.reduce((sum, a) => sum + a.amount, 0);
    } else {
      throw new Error(`Employee ${employeeId} has no salary configured`);
    }

    // Calculate attendance summary
    const attendance = await this.calculateAttendanceSummary(
      employeeId,
      payPeriodStart,
      payPeriodEnd,
      useAttendance,
      manager
    );

    // Check if salary needs proration due to attendance (only if useAttendance is enabled)
    let finalGrossSalary = grossSalary;
    let prorated = false;
    let proratedSalary: number | undefined;

    if (useAttendance && (attendance.unpaidLeaveDays > 0 || attendance.effectiveWorkingDays < attendance.totalWorkingDays)) {
      // Prorate salary based on effective working days
      const prorationRatio = attendance.effectiveWorkingDays / attendance.totalWorkingDays;
      proratedSalary = Number(new Decimal(grossSalary).mul(prorationRatio).toFixed(2));
      finalGrossSalary = proratedSalary;
      prorated = true;
    }

    // Calculate deductions on the final gross salary
    const deductionResult = await PayrollDeductionService.calculateDeductions(
      finalGrossSalary,
      companyId,
      manager
    );

    // Calculate additional deductions (loans, advances)
    // TODO: Implement loan and advance deduction logic
    const loanDeductions = 0;
    const advanceDeductions = 0;
    const otherDeductions = 0;

    const totalDeductions = deductionResult.totalEmployeeDeductions + loanDeductions + advanceDeductions + otherDeductions;
    const netSalary = finalGrossSalary - totalDeductions;

    return {
      employeeId: employee.id,
      employeeName: employee.name || 'Unknown',
      employeeNumber: employee.employeeNumber,
      position: employee.position,
      department: employee.department?.name,
      bankName: employee.bankName,
      bankAccountNumber: employee.bankAccountNumber,
      bankAccountName: employee.bankAccountName,
      
      basicSalary,
      grossSalary: finalGrossSalary,
      netSalary: Number(new Decimal(netSalary).toFixed(2)),
      
      totalAllowances,
      allowanceBreakdown,
      
      totalDeductions: Number(new Decimal(totalDeductions).toFixed(2)),
      deductionBreakdown: deductionResult.breakdown,
      employerContributions: deductionResult.totalEmployerDeductions,
      
      attendance,
      prorated,
      proratedSalary,
      
      loanDeductions,
      advanceDeductions,
      otherDeductions,
    };
  }

  /**
   * Calculate attendance summary for an employee during a pay period
   * @param useAttendance - If false, assumes employee worked all days. If true, uses actual attendance records.
   */
  static async calculateAttendanceSummary(
    employeeId: number,
    payPeriodStart: Date,
    payPeriodEnd: Date,
    useAttendance: boolean = false,
    manager?: EntityManager
  ): Promise<AttendanceSummary> {
    const attendanceRepo = manager ? manager.getRepository(AttendanceRecord) : getRepository(AttendanceRecord);
    const leaveRepo = manager ? manager.getRepository(LeaveRequest) : getRepository(LeaveRequest);

    // Calculate total working days (excluding weekends)
    const totalWorkingDays = this.calculateWorkingDays(payPeriodStart, payPeriodEnd);

    // If attendance tracking is disabled, assume employee worked all days
    if (!useAttendance) {
      return {
        totalWorkingDays,
        daysPresent: totalWorkingDays,
        daysAbsent: 0,
        paidLeaveDays: 0,
        unpaidLeaveDays: 0,
        effectiveWorkingDays: totalWorkingDays,
      };
    }

    // Get attendance records for the period (count unique days with clock-in)
    const attendanceRecords = await attendanceRepo
      .createQueryBuilder('attendance')
      .innerJoin('attendance.user', 'user')
      .where('user.id = :employeeId', { employeeId })
      .andWhere(
        'COALESCE(attendance.attendanceBusinessDate, DATE(attendance.timestamp_in)) BETWEEN :startBusinessDate AND :endBusinessDate',
        {
          startBusinessDate: formatBusinessDate(payPeriodStart),
          endBusinessDate: formatBusinessDate(payPeriodEnd),
        }
      )
      .getMany();

    // Count unique days present (in case of multiple clock-ins per day)
    const uniqueDaysPresent = countUniqueAttendanceBusinessDates(attendanceRecords);

    const daysPresent = uniqueDaysPresent;

    // Get approved leave requests for the period
    const leaveRequests = await leaveRepo
      .createQueryBuilder('leave')
      .innerJoin('leave.employee', 'employee')
      .where('employee.id = :employeeId', { employeeId })
      .andWhere('leave.status = :status', { status: 'Approved' })
      .andWhere(
        '(leave.start_date BETWEEN :start AND :end OR leave.end_date BETWEEN :start AND :end OR (leave.start_date <= :start AND leave.end_date >= :end))',
        { start: payPeriodStart, end: payPeriodEnd }
      )
      .getMany();

    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;

    for (const leave of leaveRequests) {
      // Calculate overlapping days with pay period
      const leaveStart = leave.start_date > payPeriodStart ? leave.start_date : payPeriodStart;
      const leaveEnd = leave.end_date < payPeriodEnd ? leave.end_date : payPeriodEnd;
      const leaveDays = this.calculateWorkingDays(leaveStart, leaveEnd);

      if (leave.type === 'UNPAID') {
        unpaidLeaveDays += leaveDays;
      } else {
        paidLeaveDays += leaveDays;
      }
    }

    const effectiveWorkingDays = daysPresent + paidLeaveDays;
    const daysAbsent = totalWorkingDays - daysPresent - paidLeaveDays - unpaidLeaveDays;

    return {
      totalWorkingDays,
      daysPresent,
      daysAbsent: Math.max(0, daysAbsent), // Ensure non-negative
      paidLeaveDays,
      unpaidLeaveDays,
      effectiveWorkingDays,
    };
  }

  /**
   * Calculate working days between two dates (excluding weekends)
   */
  static calculateWorkingDays(startDate: Date, endDate: Date): number {
    let count = 0;
    const current = new Date(startDate);
    const finalDate = new Date(endDate);
    
    while (current <= finalDate) {
      const day = current.getDay();
      // Exclude Saturday (6) and Sunday (0)
      if (day !== 0 && day !== 6) {
        count++;
      }
      current.setDate(current.getDate() + 1);
    }
    
    return count;
  }

  /**
   * Batch calculate payroll for multiple employees
   * @param useAttendance - If false, assumes all employees worked all days. If true, uses actual attendance records.
   */
  static async calculateBatchPayroll(
    employeeIds: number[],
    companyId: number,
    payPeriodStart: Date,
    payPeriodEnd: Date,
    useAttendance: boolean = false,
    manager?: EntityManager
  ): Promise<PayrollEmployeeCalculationOutcome[]> {
    const results: PayrollEmployeeCalculationOutcome[] = [];
    for (const employeeId of employeeIds) {
      results.push(await this.calculateEmployeePayrollOutcome(
        employeeId,
        companyId,
        payPeriodStart,
        payPeriodEnd,
        useAttendance,
        manager
      ));
    }
    return results;
  }

  static async calculateEmployeePayrollOutcome(
    employeeId: number,
    companyId: number,
    payPeriodStart: Date,
    payPeriodEnd: Date,
    useAttendance: boolean = false,
    manager?: EntityManager,
    expectedInputFingerprint?: string
  ): Promise<PayrollEmployeeCalculationOutcome> {
    let inputFingerprint: string | undefined;
    try {
      inputFingerprint = await this.getPayrollInputFingerprint(
        employeeId, companyId, payPeriodStart, payPeriodEnd, useAttendance, manager
      );
      if (expectedInputFingerprint && inputFingerprint !== expectedInputFingerprint) {
        return {
          employeeId,
          status: 'FAILED',
          failureCategory: 'STALE_INPUTS',
          diagnosticCode: 'PAYROLL_INPUTS_CHANGED',
          diagnosticMessage: 'Payroll inputs changed since this run was generated. Delete and regenerate the draft run to reconcile it.',
          inputFingerprint,
        };
      }
      const result = await this.calculateEmployeePayroll(
        employeeId, companyId, payPeriodStart, payPeriodEnd, useAttendance, manager
      );
      const calculatedValues = [
        result.basicSalary,
        result.grossSalary,
        result.netSalary,
        result.totalAllowances,
        result.totalDeductions,
        result.employerContributions,
        ...result.deductionBreakdown.flatMap((item) => [
          item.employeeDeduction,
          item.employerDeduction,
          item.totalDeduction,
        ]),
      ];
      if (calculatedValues.some((value) => !Number.isFinite(value))) {
        throw new Error('Calculated payroll contains a non-finite value');
      }
      return { employeeId, status: 'COMPLETED', result, inputFingerprint };
    } catch (error) {
      const failure = classifyCalculationFailure(error);
      return {
        employeeId,
        status: 'FAILED',
        failureCategory: failure.category,
        diagnosticCode: failure.code,
        diagnosticMessage: failure.message,
        inputFingerprint,
      };
    }
  }

  static async getPayrollInputFingerprint(
    employeeId: number,
    companyId: number,
    payPeriodStart: Date,
    payPeriodEnd: Date,
    useAttendance: boolean,
    manager?: EntityManager,
    sharedDeductionsFingerprint?: string
  ): Promise<string> {
    // This detects changes to period, salary/allowances, attendance/leave, deductions/settings,
    // eligibility, and fallback pay; it is not a snapshot, though each calculation uses REPEATABLE READ.
    const userRepo = manager ? manager.getRepository(User) : getRepository(User);
    const salaryRepo = manager
      ? manager.getRepository(EmployeeSalaryStructure)
      : getRepository(EmployeeSalaryStructure);
    const allowanceRepo = manager ? manager.getRepository(EmployeeAllowance) : getRepository(EmployeeAllowance);
    const attendanceRepo = manager ? manager.getRepository(AttendanceRecord) : getRepository(AttendanceRecord);
    const leaveRepo = manager ? manager.getRepository(LeaveRequest) : getRepository(LeaveRequest);
    const employee = await userRepo.findOne({ where: { id: employeeId, companyId, isActive: true } });
    const structures = await salaryRepo.find({
      where: { employeeId, companyId, isActive: true },
      order: { effectiveFrom: 'DESC', createdAt: 'DESC', id: 'ASC' },
    });
    let selectedStructureId: number | null = null;
    try {
      selectedStructureId = selectApplicableSalaryStructure(structures, payPeriodStart)?.id || null;
    } catch (error) {
      if (!(error instanceof Error) ||
          !error.message.includes('Ambiguous overlapping active salary structures')) {
        throw error;
      }
    }
    const hasApplicableStructure = structures.some((structure) => {
      if (!structure.isActive) return false;
      if (!structure.effectiveFrom) return true;
      const effectiveFrom = new Date(structure.effectiveFrom);
      effectiveFrom.setHours(0, 0, 0, 0);
      const payrollDate = new Date(payPeriodStart);
      payrollDate.setHours(0, 0, 0, 0);
      return effectiveFrom <= payrollDate;
    });
    const allowances = !hasApplicableStructure && employee?.grossSalary && employee.grossSalary > 0
      ? await allowanceRepo.find({ where: { employeeId, companyId }, order: { id: 'ASC' } })
      : [];
    let attendanceBusinessDates: string[] = [];
    let leaves: LeaveRequest[] = [];
    if (useAttendance) {
      const attendance = await attendanceRepo
        .createQueryBuilder('attendance')
        .innerJoin('attendance.user', 'user')
        .where('user.id = :employeeId', { employeeId })
        .andWhere(
          'COALESCE(attendance.attendanceBusinessDate, DATE(attendance.timestamp_in)) BETWEEN :startBusinessDate AND :endBusinessDate',
          {
            startBusinessDate: formatBusinessDate(payPeriodStart),
            endBusinessDate: formatBusinessDate(payPeriodEnd),
          }
        )
        .orderBy('attendance.id', 'ASC')
        .getMany();
      attendanceBusinessDates = Array.from(new Set(
        attendance.map((record) =>
          formatBusinessDate(record.attendanceBusinessDate || record.timestamp_in)
        )
      )).sort();
      leaves = await leaveRepo
        .createQueryBuilder('leave')
        .innerJoin('leave.employee', 'employee')
        .where('employee.id = :employeeId', { employeeId })
        .andWhere('leave.status = :status', { status: 'Approved' })
        .andWhere(
          '(leave.start_date BETWEEN :start AND :end OR leave.end_date BETWEEN :start AND :end OR (leave.start_date <= :start AND leave.end_date >= :end))',
          { start: payPeriodStart, end: payPeriodEnd }
        )
        .orderBy('leave.id', 'ASC')
        .getMany();
    }
    const deductionsFingerprint = sharedDeductionsFingerprint ||
      await PayrollDeductionService.getInputFingerprint(companyId, manager);
    const payrollDate = new Date(payPeriodStart);
    payrollDate.setHours(0, 0, 0, 0);
    const applicableSalaryInputs = structures.filter((structure) => {
      if (!structure.effectiveFrom) return true;
      const effectiveFrom = new Date(structure.effectiveFrom);
      effectiveFrom.setHours(0, 0, 0, 0);
      return effectiveFrom <= payrollDate;
    });
    const latestEffectiveDate = applicableSalaryInputs.reduce((latest, structure) => {
      const effectiveFrom = structure.effectiveFrom
        ? new Date(structure.effectiveFrom).getTime()
        : 0;
      return Math.max(latest, effectiveFrom);
    }, -1);
    const salaryInputs = applicableSalaryInputs
      .filter((structure) => {
        const effectiveFrom = structure.effectiveFrom
          ? new Date(structure.effectiveFrom).getTime()
          : 0;
        return effectiveFrom === latestEffectiveDate;
      })
      .map((structure) => ({
      id: structure.id,
      effectiveFrom: structure.effectiveFrom,
      createdAt: structure.createdAt,
      basicSalary: structure.basicSalary,
      grossSalary: structure.grossSalary,
      totalAllowances: structure.totalAllowances,
      allowanceBreakdown: structure.allowanceBreakdown || [],
    })).sort((a, b) => a.id - b.id);
    const employeeInput = employee && {
      id: employee.id,
      companyId: employee.companyId,
      isActive: employee.isActive,
      ...(hasApplicableStructure
        ? {}
        : {
            grossSalary: employee.grossSalary,
            basicSalary: employee.basicSalary,
          }),
    };
    const allowanceInputs = allowances.map((allowance) => ({
      id: allowance.id,
      allowanceType: allowance.allowanceType,
      amount: allowance.amount,
      customAllowanceName: allowance.customAllowanceName,
      description: allowance.description,
    }));
    const leaveInputs = leaves.map((leave) => ({
      type: leave.type,
      startDate: formatBusinessDate(leave.start_date),
      endDate: formatBusinessDate(leave.end_date),
    })).sort((a, b) =>
      a.startDate.localeCompare(b.startDate) ||
      a.endDate.localeCompare(b.endDate) ||
      a.type.localeCompare(b.type)
    );
    const snapshot = {
      payPeriodStart: formatBusinessDate(payPeriodStart),
      payPeriodEnd: formatBusinessDate(payPeriodEnd),
      employee: employeeInput || null,
      structures: salaryInputs,
      selectedStructureId,
      allowances: allowanceInputs,
      useAttendance,
      attendanceBusinessDates,
      leaves: leaveInputs,
      deductionsFingerprint,
    };
    return fingerprintPayrollInputs(snapshot);
  }
}
