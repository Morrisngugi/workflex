import { getRepository, Between } from 'typeorm';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { EmployeeSalaryStructure } from '../entity/EmployeeSalaryStructure';
import { EmployeeAllowance } from '../entity/EmployeeAllowance';
import { AttendanceRecord } from '../entity/AttendanceRecord';
import { LeaveRequest } from '../entity/LeaveRequest';
import { PayrollDeductionService, DeductionBreakdown } from './PayrollDeductionService';
import { Decimal } from 'decimal.js';
import { countUniqueAttendanceBusinessDates, formatBusinessDate } from './shiftAttendance';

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
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  if (applicable.length === 0) return null;
  const latestDate = applicable[0].effectiveFrom
    ? new Date(applicable[0].effectiveFrom).getTime()
    : 0;
  const ambiguous = applicable.filter((structure) => {
    const date = structure.effectiveFrom
      ? new Date(structure.effectiveFrom).getTime()
      : 0;
    return date === latestDate;
  });
  if (ambiguous.length > 1 &&
      ambiguous.some((structure) =>
        Number(structure.grossSalary) !== Number(ambiguous[0].grossSalary)
      )) {
    throw new Error('Ambiguous overlapping active salary structures for payroll period');
  }
  return applicable[0];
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
    useAttendance: boolean = false
  ): Promise<PayrollCalculationResult> {
    const userRepo = getRepository(User);
    const allowanceRepo = getRepository(EmployeeAllowance);
    const salaryStructureRepo = getRepository(EmployeeSalaryStructure);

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
      order: { effectiveFrom: 'DESC', createdAt: 'DESC' },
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
      useAttendance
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
      companyId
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
    useAttendance: boolean = false
  ): Promise<AttendanceSummary> {
    const attendanceRepo = getRepository(AttendanceRecord);
    const leaveRepo = getRepository(LeaveRequest);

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
    
    while (current <= endDate) {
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
    useAttendance: boolean = false
  ): Promise<PayrollCalculationResult[]> {
    const results: PayrollCalculationResult[] = [];

    for (const employeeId of employeeIds) {
      try {
        const result = await this.calculateEmployeePayroll(
          employeeId,
          companyId,
          payPeriodStart,
          payPeriodEnd,
          useAttendance
        );
        results.push(result);
      } catch (error) {
        console.error(`Failed to calculate payroll for employee ${employeeId}:`, error);
        // Continue with other employees
      }
    }

    return results;
  }
}
