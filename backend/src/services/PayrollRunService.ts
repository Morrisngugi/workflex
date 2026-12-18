import { getRepository, getConnection } from 'typeorm';
import { PayrollRun, PayrollRunStatus } from '../entity/PayrollRun';
import { PayrollItem, PayrollItemStatus } from '../entity/PayrollItem';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { PayrollCalculationService } from './PayrollCalculationService';
import { Decimal } from 'decimal.js';
import { Permission } from '../middleware/permissions';
import { resolvePayrollActor } from './payrollActor';

export interface PayrollRunSummary {
  payrollRun: PayrollRun;
  items: PayrollItem[];
  totals: {
    employeeCount: number;
    totalBasicSalary: number;
    totalGross: number;
    totalNet: number;
    totalAllowances: number;
    totalDeductions: number;
    totalEmployerContributions: number;
  };
}

export class PayrollRunService {
  /**
   * Generate a new payroll run for all active employees in a company
   * @param useAttendance - If false (default), assumes all employees worked all days. If true, uses actual attendance records.
   */
  static async generatePayrollRun(
    companyId: number,
    month: number,
    year: number,
    generatedById: number,
    useAttendance: boolean = false
  ): Promise<PayrollRunSummary> {
    return getConnection().transaction(async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const payrollItemRepo = manager.getRepository(PayrollItem);
      const userRepo = manager.getRepository(User);
      const companyRepo = manager.getRepository(Company);

      await resolvePayrollActor(
        manager,
        generatedById,
        companyId,
        Permission.INITIATE_PAYROLL
      );

    // Validate inputs
    if (month < 1 || month > 12) {
      throw new Error('Invalid month. Must be between 1 and 12');
    }

    // Check if company exists
    const company = await companyRepo.findOne({ where: { id: companyId } });
    if (!company) {
      throw new Error(`Company ${companyId} not found`);
    }

    // Check if generator user exists and belongs to company
    const generator = await userRepo.findOne({
      where: { id: generatedById, companyId },
    });
    if (!generator) {
      throw new Error(`Generator user ${generatedById} not found or not in company`);
    }

    // Calculate pay period dates (assume monthly payroll)
    const payPeriodStart = new Date(year, month - 1, 1);
    const payPeriodEnd = new Date(year, month, 0); // Last day of month

    // Check if payroll run already exists for this period
    const existingRun = await payrollRunRepo.findOne({
      where: {
        companyId,
        payrollMonth: month,
        payrollYear: year,
      },
    });

    if (existingRun) {
      throw new Error(
        `Payroll run already exists for ${month}/${year}. Please edit or delete the existing run.`
      );
    }

    // Create payroll run
    const payrollRun = new PayrollRun();
    payrollRun.companyId = companyId;
    payrollRun.payrollMonth = month;
    payrollRun.payrollYear = year;
    payrollRun.payPeriodStart = payPeriodStart;
    payrollRun.payPeriodEnd = payPeriodEnd;
    payrollRun.status = PayrollRunStatus.DRAFT;
    payrollRun.generatedById = generatedById;
    payrollRun.currency = 'KES';

    const savedRun = await payrollRunRepo.save(payrollRun);

    // Get all active employees in the company
    const employees = await userRepo.find({
      where: { companyId, isActive: true },
      order: { name: 'ASC' },
    });

    if (employees.length === 0) {
      throw new Error('No active employees found in company');
    }

    // Calculate payroll for each employee
    const employeeIds = employees.map((e) => e.id);
    const calculations = await PayrollCalculationService.calculateBatchPayroll(
      employeeIds,
      companyId,
      payPeriodStart,
      payPeriodEnd,
      useAttendance
    );

    // Create payroll items
    const payrollItems: PayrollItem[] = [];

    for (const calc of calculations) {
      const item = new PayrollItem();
      item.payrollRunId = savedRun.id;
      item.employeeId = calc.employeeId;
      item.companyId = companyId;

      // Snapshot employee data
      item.employeeName = calc.employeeName;
      item.employeeNumber = calc.employeeNumber;
      item.position = calc.position;
      item.department = calc.department;
      item.bankName = calc.bankName;
      item.bankAccountNumber = calc.bankAccountNumber;
      item.bankAccountName = calc.bankAccountName;

      // Salary data
      item.basicSalary = calc.basicSalary;
      item.grossSalary = calc.grossSalary;
      item.netSalary = calc.netSalary;

      // Allowances
      item.totalAllowances = calc.totalAllowances;
      item.allowanceBreakdown = calc.allowanceBreakdown;

      // Deductions - Map DeductionBreakdown to DeductionBreakdownItem
      item.totalDeductions = calc.totalDeductions;
      item.deductionBreakdown = calc.deductionBreakdown.map((d) => ({
        name: d.name,
        type: d.deductionType,
        amount: d.totalDeduction,
        employeeAmount: d.employeeDeduction,
        employerAmount: d.employerDeduction,
        appliedTo: d.appliedTo,
        rate: undefined, // Not available in DeductionBreakdown
      }));
      item.employerContributions = calc.employerContributions;

      // Attendance
      item.workingDaysInPeriod = calc.attendance.totalWorkingDays;
      item.daysPresent = calc.attendance.daysPresent;
      item.daysAbsent = calc.attendance.daysAbsent;
      item.unpaidLeaveDays = calc.attendance.unpaidLeaveDays;

      // Proration
      if (calc.prorated && calc.proratedSalary) {
        item.proratedSalary = calc.proratedSalary;
      }

      // Additional deductions
      item.loanDeductions = calc.loanDeductions;
      item.advanceDeductions = calc.advanceDeductions;
      item.otherDeductions = calc.otherDeductions;

      item.status = PayrollItemStatus.PENDING;

      payrollItems.push(item);
    }

    // Save all items
    const savedItems = await payrollItemRepo.save(payrollItems);

    // Calculate and update totals
    await this.calculateTotals(savedRun.id, manager);

    // Reload the run with updated totals
    const updatedRun = await payrollRunRepo.findOne({ where: { id: savedRun.id } });

    return {
      payrollRun: updatedRun!,
      items: savedItems,
      totals: {
        employeeCount: savedItems.length,
        totalBasicSalary: Number(updatedRun!.totalBasicSalary),
        totalGross: Number(updatedRun!.totalGross),
        totalNet: Number(updatedRun!.totalNet),
        totalAllowances: Number(updatedRun!.totalAllowances),
        totalDeductions: Number(updatedRun!.totalDeductions),
        totalEmployerContributions: Number(updatedRun!.totalEmployerContributions),
      },
    };
    });
  }

  /**
   * Recalculate totals for a payroll run based on its items
   */
  static async calculateTotals(payrollRunId: number, manager?: import('typeorm').EntityManager): Promise<void> {
    const payrollRunRepo = manager ? manager.getRepository(PayrollRun) : getRepository(PayrollRun);
    const payrollItemRepo = manager ? manager.getRepository(PayrollItem) : getRepository(PayrollItem);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    const items = await payrollItemRepo.find({ where: { payrollRunId } });

    let totalBasicSalary = new Decimal(0);
    let totalGross = new Decimal(0);
    let totalNet = new Decimal(0);
    let totalAllowances = new Decimal(0);
    let totalDeductions = new Decimal(0);
    let totalEmployerContributions = new Decimal(0);

    for (const item of items) {
      totalBasicSalary = totalBasicSalary.plus(item.basicSalary);
      totalGross = totalGross.plus(item.grossSalary);
      totalNet = totalNet.plus(item.netSalary);
      totalAllowances = totalAllowances.plus(item.totalAllowances);
      totalDeductions = totalDeductions.plus(item.totalDeductions);
      totalEmployerContributions = totalEmployerContributions.plus(item.employerContributions);
    }

    payrollRun.totalBasicSalary = Number(totalBasicSalary.toFixed(2));
    payrollRun.totalGross = Number(totalGross.toFixed(2));
    payrollRun.totalNet = Number(totalNet.toFixed(2));
    payrollRun.totalAllowances = Number(totalAllowances.toFixed(2));
    payrollRun.totalDeductions = Number(totalDeductions.toFixed(2));
    payrollRun.totalEmployerContributions = Number(totalEmployerContributions.toFixed(2));
    payrollRun.employeeCount = items.length;

    await payrollRunRepo.save(payrollRun);
  }

  /**
   * Submit payroll run for HR review
   */
  static async submitForReview(
    payrollRunId: number,
    submitterId: number
  ): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    if (payrollRun.status !== PayrollRunStatus.DRAFT) {
      throw new Error(`Can only submit DRAFT payroll runs for review`);
    }

    // Verify user belongs to company
    const userRepo = getRepository(User);
    const submitter = await userRepo.findOne({
      where: { id: submitterId, companyId: payrollRun.companyId },
    });

    if (!submitter) {
      throw new Error(`User ${submitterId} not found in company`);
    }

    payrollRun.status = PayrollRunStatus.PENDING_HR_REVIEW;
    return await payrollRunRepo.save(payrollRun);
  }

  /**
   * Cancel a payroll run (only in DRAFT or PENDING states)
   */
  static async cancelPayrollRun(
    payrollRunId: number,
    cancelledById: number,
    reason?: string
  ): Promise<PayrollRun> {
    return getConnection().transaction(async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      await resolvePayrollActor(manager, cancelledById, payrollRun.companyId, Permission.INITIATE_PAYROLL);
      const cancellableStates = [
        PayrollRunStatus.DRAFT,
        PayrollRunStatus.PENDING_HR_REVIEW,
        PayrollRunStatus.PENDING_CEO_APPROVAL,
        PayrollRunStatus.PENDING_FINANCE_APPROVAL,
      ];
      if (!cancellableStates.includes(payrollRun.status)) {
        throw new Error(`Cannot cancel payroll run in ${payrollRun.status} status`);
      }
      payrollRun.status = PayrollRunStatus.CANCELLED;
      payrollRun.rejectionReason = reason || 'Cancelled by user';
      return await payrollRunRepo.save(payrollRun);
    });
  }

  /**
   * Lock payroll run to prevent edits (after approval)
   */
  static async lockPayrollRun(payrollRunId: number): Promise<PayrollRun> {
    const payrollRunRepo = getRepository(PayrollRun);

    const payrollRun = await payrollRunRepo.findOne({ where: { id: payrollRunId } });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    // Lock if approved or beyond
    const lockedStates = [
      PayrollRunStatus.APPROVED,
      PayrollRunStatus.PROCESSING_PAYMENT,
      PayrollRunStatus.PAID,
    ];

    if (!lockedStates.includes(payrollRun.status)) {
      throw new Error(`Can only lock payroll runs that are APPROVED or beyond`);
    }

    // Mark all items as approved
    const payrollItemRepo = getRepository(PayrollItem);
    await payrollItemRepo.update(
      { payrollRunId },
      { status: PayrollItemStatus.APPROVED }
    );

    return payrollRun;
  }

  /**
   * Get payroll run with all items
   */
  static async getPayrollRunWithItems(payrollRunId: number): Promise<PayrollRunSummary> {
    const payrollRunRepo = getRepository(PayrollRun);
    const payrollItemRepo = getRepository(PayrollItem);

    const payrollRun = await payrollRunRepo.findOne({ 
      where: { id: payrollRunId },
      relations: ['generatedBy', 'approvedByCEO', 'approvedByFinance']
    });
    if (!payrollRun) {
      throw new Error(`Payroll run ${payrollRunId} not found`);
    }

    const items = await payrollItemRepo.find({
      where: { payrollRunId },
      order: { employeeName: 'ASC' },
    });

    return {
      payrollRun,
      items,
      totals: {
        employeeCount: Number(payrollRun.employeeCount),
        totalBasicSalary: Number(payrollRun.totalBasicSalary),
        totalGross: Number(payrollRun.totalGross),
        totalNet: Number(payrollRun.totalNet),
        totalAllowances: Number(payrollRun.totalAllowances),
        totalDeductions: Number(payrollRun.totalDeductions),
        totalEmployerContributions: Number(payrollRun.totalEmployerContributions),
      },
    };
  }

  /**
   * Update a single payroll item (only in DRAFT mode)
   */
  static async updatePayrollItem(
    payrollItemId: number,
    updates: Record<string, unknown>,
    payrollRunId?: number,
    actorId?: number
  ): Promise<PayrollItem> {
    return getConnection().transaction(async manager => {
      const payrollItemRepo = manager.getRepository(PayrollItem);
      const payrollRunRepo = manager.getRepository(PayrollRun);
      if (payrollRunId === undefined || actorId === undefined) {
        throw new Error('Payroll item update requires a verified run and actor');
      }
      const payrollRunForActor = await payrollRunRepo.findOne({
        where: { id: payrollRunId }
      });
      if (!payrollRunForActor) throw new Error(`Payroll run not found`);
      await resolvePayrollActor(
        manager,
        actorId,
        payrollRunForActor.companyId,
        Permission.INITIATE_PAYROLL
      );
      const item = await payrollItemRepo.findOne({
        where: { id: payrollItemId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!item) throw new Error(`Payroll item ${payrollItemId} not found`);
      if (payrollRunId !== undefined && item.payrollRunId !== payrollRunId) {
        throw new Error(`Payroll item ${payrollItemId} does not belong to payroll run ${payrollRunId}`);
      }
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: item.payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run not found`);
      if (payrollRun.status !== PayrollRunStatus.DRAFT) {
        throw new Error(`Cannot edit payroll items when run is not in DRAFT status`);
      }
      if (payrollRun.companyId !== item.companyId) {
        throw new Error(`Payroll item company does not match its payroll run`);
      }
      const allowedFields = ['employeeName','employeeNumber','position','department','bankName','bankAccountNumber','bankAccountName','notes'] as const;
      const forbiddenFields = ['id','companyId','payrollRunId','employeeId','processedById','basicSalary','grossSalary','netSalary','totalAllowances','allowanceBreakdown','totalDeductions','deductionBreakdown','employerContributions','workingDaysInPeriod','daysPresent','daysAbsent','unpaidLeaveDays','proratedSalary','loanDeductions','advanceDeductions','otherDeductions','otherDeductionsDescription','status','approvedBy','approvedById','approvedAt','paidAt','bankPaymentReference'];
      for (const field of forbiddenFields) {
        if (Object.prototype.hasOwnProperty.call(updates, field)) {
          throw new Error(`Payroll item field ${field} is not editable`);
        }
      }
      for (const field of allowedFields) {
        if (Object.prototype.hasOwnProperty.call(updates, field)) {
          (item as any)[field] = updates[field];
        }
      }
      const updatedItem = await payrollItemRepo.save(item);
      await this.calculateTotals(item.payrollRunId, manager);
      return updatedItem;
    });
  }

  /**
   * Delete a payroll run (only if in DRAFT)
   */
  static async deletePayrollRun(payrollRunId: number, actorId: number): Promise<void> {
    await getConnection().transaction(async manager => {
      const payrollRunRepo = manager.getRepository(PayrollRun);
      const payrollRun = await payrollRunRepo.findOne({
        where: { id: payrollRunId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!payrollRun) throw new Error(`Payroll run ${payrollRunId} not found`);
      await resolvePayrollActor(manager, actorId, payrollRun.companyId, Permission.INITIATE_PAYROLL);
      if (payrollRun.status !== PayrollRunStatus.DRAFT) {
        throw new Error(`Can only delete DRAFT payroll runs`);
      }
      await payrollRunRepo.remove(payrollRun);
    });
  }
}
