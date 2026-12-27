import { Router } from 'express';
import { getRepository } from 'typeorm';
import { authenticateJWT } from '../middleware/auth';
import { requirePermission, Permission, hasPermission } from '../middleware/permissions';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { PayrollDeductionConfig, DeductionType, DeductionCalculationType, AppliedTo } from '../entity/PayrollDeductionConfig';
import { DeductionTier } from '../entity/DeductionTier';
import { PayrollSetting } from '../entity/PayrollSetting';
import { Payslip } from '../entity/Payslip';
import { PayrollRun } from '../entity/PayrollRun';
import { PayrollItem } from '../entity/PayrollItem';
import { PayrollDeductionService } from '../services/PayrollDeductionService';
import { PayslipService } from '../services/PayslipService';
import { PayrollRunService } from '../services/PayrollRunService';
import { PayrollApprovalService } from '../services/PayrollApprovalService';
import { CSVExportService } from '../services/CSVExportService';
import { resolvePrivateFilePath } from '../services/privateFileAccess';
import { serializePayslip, serializePayslips } from '../services/payslipSerialization';
import fs from 'fs';

const router = Router();

function getAuthenticatedCompanyId(req: any): number | null {
  return req.user?.role === 'system_admin' ? null : (req.user?.companyId ?? null);
}

function canAccessCompany(req: any, companyId: number): boolean {
  if (req.user?.role === 'system_admin') return true;
  return req.user?.companyId != null && Number(req.user.companyId) === Number(companyId);
}

function hasPayrollPreparationRole(user: User): boolean {
  return user.role === 'hr_manager' ||
    user.role === 'payroll_officer' ||
    user.role === 'ceo' ||
    user.role === 'managing_director';
}

function hasPayrollViewRole(user: User): boolean {
  return hasPayrollPreparationRole(user) ||
    user.role === 'finance_manager' ||
    user.role === 'cfo' ||
    user.role === 'accountant';
}

export type PayrollOperation =
  | 'read'
  | 'configure'
  | 'prepare'
  | 'execute'
  | 'approve-executive'
  | 'approve-finance'
  | 'payment';

export function authorizePayrollOperation(
  user: User,
  operation: PayrollOperation,
  companyId: number,
  employeeId?: number
): boolean {
  if (!Number.isInteger(companyId) || companyId <= 0) return false;

  if (user.role === 'system_admin') {
    return operation === 'read';
  }
  if (user.companyId == null || Number(user.companyId) !== Number(companyId)) {
    return false;
  }
  if (operation === 'approve-executive') {
    return hasPermission(user.role as any, Permission.APPROVE_PAYROLL_EXECUTIVE);
  }
  if (operation === 'approve-finance') {
    return hasPermission(user.role as any, Permission.APPROVE_PAYROLL_FINANCE);
  }
  if (operation === 'payment') {
    return hasPermission(user.role as any, Permission.PROCESS_BANK_PAYMENT);
  }
  if (operation === 'configure') {
    return hasPermission(user.role as any, Permission.MANAGE_DEDUCTIONS) ||
      hasPermission(user.role as any, Permission.MANAGE_SALARY);
  }
  if (operation === 'prepare') {
    return hasPermission(user.role as any, Permission.INITIATE_PAYROLL) ||
      hasPermission(user.role as any, Permission.GENERATE_PAYSLIPS);
  }
  if (operation === 'execute') {
    return hasPermission(user.role as any, Permission.PROCESS_BANK_PAYMENT);
  }
  if (operation === 'read') {
    if (employeeId !== undefined) {
      return user.role === 'employee'
        ? Number(user.id) === Number(employeeId)
        : hasPermission(user.role as any, Permission.VIEW_ALL_PAYSLIPS);
    }
    return hasPermission(user.role as any, Permission.VIEW_PAYROLL) ||
      hasPermission(user.role as any, Permission.VIEW_ALL_PAYSLIPS) ||
      hasPermission(user.role as any, Permission.VIEW_DEDUCTIONS);
  }
  return false;
}

function authorizePayrollRoute(
  req: any,
  res: any,
  user: User,
  operation: PayrollOperation,
  companyId: number,
  employeeId?: number
): boolean {
  if (authorizePayrollOperation(user, operation, companyId, employeeId)) return true;
  res.status(403).json({ message: 'Payroll operation not authorized' });
  return false;
}

export function canRejectOrSendBackPayroll(user: User, companyId: number): boolean {
  return authorizePayrollOperation(user, 'approve-executive', companyId) ||
    authorizePayrollOperation(user, 'approve-finance', companyId);
}

async function getAuthorizedPayrollRun(req: any, res: any, runId: number): Promise<PayrollRun | null> {
  const payrollRun = await getRepository(PayrollRun).findOne({ where: { id: runId } });
  if (!payrollRun) {
    res.status(404).json({ message: 'Payroll run not found' });
    return null;
  }
  if (!canAccessCompany(req, payrollRun.companyId)) {
    res.status(403).json({ message: 'Access denied to this payroll run' });
    return null;
  }
  return payrollRun;
}

// Get payroll settings for a company (HR Manager or System Admin)
router.get('/settings/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'read', Number(companyId))) return;

    let payrollSetting = await getRepository(PayrollSetting).findOne({
      where: { companyId: Number(companyId) }
    });
    if (!payrollSetting) {
      // Create default payroll settings if missing
      const defaultSetting = getRepository(PayrollSetting).create({
        companyId: Number(companyId),
        payPeriod: 'MONTHLY',
        payDay: 28,
        currency: 'KES',
        taxYearStart: '01-01',
        payePersonalRelief: 2400,
        payeInsuranceReliefRate: 15,
        payeInsuranceReliefCap: 5000,
        housingLevyEmployeeRate: 1.5,
        housingLevyEmployerRate: 1.5,
        shifRate: 2.75
      });
      payrollSetting = await getRepository(PayrollSetting).save(defaultSetting);
    }
    res.json({ payrollSetting });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Update payroll settings
router.put('/settings/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'configure', Number(companyId))) return;

    const payrollSettingRepo = getRepository(PayrollSetting);
    let payrollSetting = await payrollSettingRepo.findOne({
      where: { companyId: Number(companyId) }
    });

    const allowedSettingFields = [
      'payPeriod',
      'payDay',
      'currency',
      'taxYearStart',
      'payePersonalRelief',
      'payeInsuranceReliefRate',
      'payeInsuranceReliefCap',
      'housingLevyEmployeeRate',
      'housingLevyEmployerRate',
      'shifRate',
      'nssfLowerEarningsLimit',
      'nssfUpperEarningsLimit',
      'nssfEmployeeRate',
      'nssfEmployerRate',
      'nssfMaxEmployeeDeduction',
      'nssfMaxEmployerDeduction'
    ] as const;

    const updates: Record<string, unknown> = {};
    for (const field of allowedSettingFields) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        updates[field] = req.body[field];
      }
    }

    if (!payrollSetting) {
      payrollSetting = new PayrollSetting();
      payrollSetting.companyId = Number(companyId);
      Object.assign(payrollSetting, updates);
    } else {
      Object.assign(payrollSetting, updates);
    }

    await payrollSettingRepo.save(payrollSetting);
    res.json({ message: 'Payroll settings updated', payrollSetting });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all deduction configurations for a company
router.get('/deductions/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'read', Number(companyId))) return;

    // Fetch both company-specific deductions and global deductions (where companyId is null)
    const deductionRepo = getRepository(PayrollDeductionConfig);
    const deductions = await deductionRepo
      .createQueryBuilder('deduction')
      .leftJoinAndSelect('deduction.tiers', 'tiers')
      .where('deduction.companyId = :companyId', { companyId: Number(companyId) })
      .orWhere('deduction.companyId IS NULL')
      .orderBy('deduction.createdAt', 'ASC')
      .addOrderBy('tiers.order', 'ASC')
      .getMany();

    res.json({ deductions });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Create or update a deduction configuration
router.post('/deductions/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'configure', Number(companyId))) return;

    const { deductionType, name, description, calculationType, appliedTo, rate, fixedAmount, maximumDeduction, tiers } = req.body;

    const deductionRepo = getRepository(PayrollDeductionConfig);
    
    // Check if deduction already exists for this company
    let deduction = await deductionRepo.findOne({
      where: { deductionType, companyId: Number(companyId) },
    });

    if (!deduction) {
      deduction = deductionRepo.create({
        deductionType,
        name,
        description,
        calculationType,
        appliedTo,
        rate,
        fixedAmount,
        maximumDeduction,
        companyId: Number(companyId),
      });
    } else {
      Object.assign(deduction, {
        name,
        description,
        calculationType,
        appliedTo,
        rate,
        fixedAmount,
        maximumDeduction,
      });
    }

    await deductionRepo.save(deduction);

    // Save tiers if provided
    if (tiers && Array.isArray(tiers)) {
      const tierRepo = getRepository(DeductionTier);
      await tierRepo.delete({ deductionConfigId: deduction.id });

      for (const tier of tiers) {
        const newTier = tierRepo.create({
          deductionConfigId: deduction.id,
          tierName: tier.tierName,
          minAmount: tier.minAmount,
          maxAmount: tier.maxAmount,
          rate: tier.rate,
          fixedAmount: tier.fixedAmount,
          order: tier.order || 0,
          isActive: tier.isActive !== false,
        });
        await tierRepo.save(newTier);
      }
    }

    // Reload with tiers
    const updatedDeduction = await deductionRepo.findOne({
      where: { id: deduction.id },
      relations: ['tiers']
    });
    res.status(201).json({ message: 'Deduction configuration saved', deduction: updatedDeduction });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Toggle deduction active status
router.patch('/deductions/:companyId/:deductionId/toggle', authenticateJWT, async (req, res) => {
  try {
    const { companyId, deductionId } = req.params;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    // Only HR Manager and CEO can toggle deductions
    if (!hasPermission(user.role as any, Permission.MANAGE_DEDUCTIONS)) {
      return res.status(403).json({ message: 'Access denied. Only HR Manager and CEO can manage deductions.' });
    }

    if (!canAccessCompany(req as any, Number(companyId))) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const deductionRepo = getRepository(PayrollDeductionConfig);
    const deduction = await deductionRepo.findOne({
      where: { id: Number(deductionId), companyId: Number(companyId) },
    });

    if (!deduction) {
      return res.status(404).json({ message: 'Deduction not found' });
    }

    deduction.isActive = !deduction.isActive;
    await deductionRepo.save(deduction);

    res.json({ message: 'Deduction status updated', deduction });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Calculate deductions for a given salary (Test endpoint)
router.post('/calculate/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const { grossSalary } = req.body;
    const userId = (req as any).user.id;

    if (!grossSalary || grossSalary <= 0) {
      return res.status(400).json({ message: 'Invalid gross salary' });
    }

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'configure', Number(companyId))) return;

    const result = await PayrollDeductionService.calculateDeductions(grossSalary, Number(companyId));
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Initialize default deductions for a company
router.post('/init-defaults/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const userId = (req as any).user.id;

    // Verify user access - HR manager for their company or system admin
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'configure', Number(companyId))) return;

    const deductionRepo = getRepository(PayrollDeductionConfig);
    const company = await getRepository(Company).findOne({
      where: { id: Number(companyId) }
    });

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // Create default deductions if they don't exist
    const defaultDeductions = [
      {
        deductionType: DeductionType.PAYE,
        name: 'PAYE Tax',
        description: 'Pay As You Earn - Income tax with graduated bands and reliefs',
        calculationType: DeductionCalculationType.TIERED,
        appliedTo: AppliedTo.EMPLOYEE,
        remittedTo: 'KRA',
        remittanceDeadline: '9th of following month',
        tiers: [
          { tierName: 'Up to 24,000', minAmount: 0, maxAmount: 24000, rate: 10, order: 1 },
          { tierName: '24,001 - 32,333', minAmount: 24001, maxAmount: 32333, rate: 25, order: 2 },
          { tierName: 'Above 32,333', minAmount: 32334, maxAmount: null, rate: 30, order: 3 },
        ],
      },
      {
        deductionType: DeductionType.HOUSING_LEVY,
        name: 'Affordable Housing Levy',
        description: 'Contribution towards Affordable Housing Programme (1.5% employee + 1.5% employer)',
        calculationType: DeductionCalculationType.PERCENTAGE,
        appliedTo: AppliedTo.BOTH,
        rate: 1.5,
        remittedTo: 'KRA',
        remittanceDeadline: 'Monthly via iTax',
      },
      {
        deductionType: DeductionType.SHIF,
        name: 'SHIF',
        description: 'Social Health Insurance Fund - Mandatory national health insurance',
        calculationType: DeductionCalculationType.PERCENTAGE,
        appliedTo: AppliedTo.EMPLOYEE,
        rate: 2.75,
        remittedTo: 'SHIF',
        remittanceDeadline: 'Monthly',
      },
      {
        deductionType: DeductionType.NSSF,
        name: 'NSSF',
        description: 'National Social Security Fund - Mandatory retirement savings',
        calculationType: DeductionCalculationType.TIERED,
        appliedTo: AppliedTo.BOTH,
        remittedTo: 'NSSF',
        remittanceDeadline: '9th of following month',
        tiers: [
          { tierName: 'Tier I (First 7,000)', minAmount: 0, maxAmount: 7000, rate: 6, order: 1 },
          { tierName: 'Tier II (7,001 - 36,000)', minAmount: 7001, maxAmount: 36000, rate: 6, order: 2 },
        ],
      },
    ];

    for (const deductionData of defaultDeductions) {
      const existing = await deductionRepo.findOne({
        where: { deductionType: deductionData.deductionType, companyId: Number(companyId) },
      });

      if (!existing) {
        const { tiers, ...deductionInfo } = deductionData;
        const deduction = deductionRepo.create({
          ...deductionInfo,
          companyId: Number(companyId),
          isActive: true,
        });
        await deductionRepo.save(deduction);

        // Save tiers
        if (tiers) {
          const tierRepo = getRepository(DeductionTier);
          for (const tier of tiers) {
            const newTier = new DeductionTier();
            Object.assign(newTier, {
              deductionConfigId: deduction.id,
              ...tier,
              isActive: true,
            });
            await tierRepo.save(newTier);
          }
        }
      }
    }

    // Initialize payroll settings if not exists
    let payrollSetting = await getRepository(PayrollSetting).findOne({
      where: { companyId: Number(companyId) }
    });
    if (!payrollSetting) {
      payrollSetting = new PayrollSetting();
      payrollSetting.companyId = Number(companyId);
      await getRepository(PayrollSetting).save(payrollSetting);
    }

    const deductions = await deductionRepo.find({
      where: { companyId: Number(companyId) },
      relations: ['tiers'],
    });

    res.status(201).json({
      message: 'Default deductions initialized',
      deductions,
      payrollSetting,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Process payroll for all employees in a company
router.post('/process-bulk/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const { payPeriodStart, payPeriodEnd } = req.body;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'prepare', Number(companyId))) return;

    if (!payPeriodStart || !payPeriodEnd) {
      return res.status(400).json({ message: 'Pay period start and end dates are required' });
    }

    const startInput = new Date(payPeriodStart);
    const endInput = new Date(payPeriodEnd);
    if (
      isNaN(startInput.getTime()) ||
      isNaN(endInput.getTime())
    ) {
      return res.status(400).json({ message: 'Invalid pay period dates' });
    }

    // Enforce single-month period and normalize to month boundaries
    if (
      startInput.getFullYear() !== endInput.getFullYear() ||
      startInput.getMonth() !== endInput.getMonth()
    ) {
      return res.status(400).json({ message: 'Pay period must be within a single calendar month' });
    }

    const normalizedStart = new Date(startInput.getFullYear(), startInput.getMonth(), 1);
    normalizedStart.setHours(0, 0, 0, 0);
    const normalizedEnd = new Date(startInput.getFullYear(), startInput.getMonth() + 1, 0);
    normalizedEnd.setHours(23, 59, 59, 999);

    const payslipService = new PayslipService();
    const payslips = await payslipService.processPayrollForCompany(
      Number(companyId),
      normalizedStart,
      normalizedEnd,
      userId
    );

    res.json({
      message: `Processed payroll for ${payslips.length} employees`,
      payslips: serializePayslips(payslips),
      count: payslips.length,
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Process payroll for a single employee
router.post('/process-single/:employeeId', authenticateJWT, async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { payPeriodStart, payPeriodEnd } = req.body;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const employee = await getRepository(User).findOne({ where: { id: Number(employeeId) } });
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'prepare', Number(employee.companyId), Number(employeeId))) return;

    if (!payPeriodStart || !payPeriodEnd) {
      return res.status(400).json({ message: 'Pay period start and end dates are required' });
    }

    const startInput = new Date(payPeriodStart);
    const endInput = new Date(payPeriodEnd);
    if (
      isNaN(startInput.getTime()) ||
      isNaN(endInput.getTime())
    ) {
      return res.status(400).json({ message: 'Invalid pay period dates' });
    }

    // Enforce single-month period and normalize to month boundaries
    if (
      startInput.getFullYear() !== endInput.getFullYear() ||
      startInput.getMonth() !== endInput.getMonth()
    ) {
      return res.status(400).json({ message: 'Pay period must be within a single calendar month' });
    }

    const normalizedStart = new Date(startInput.getFullYear(), startInput.getMonth(), 1);
    normalizedStart.setHours(0, 0, 0, 0);
    const normalizedEnd = new Date(startInput.getFullYear(), startInput.getMonth() + 1, 0);
    normalizedEnd.setHours(23, 59, 59, 999);

    const payslipService = new PayslipService();
    const payslip = await payslipService.processPayrollForEmployee(
      Number(employeeId),
      normalizedStart,
      normalizedEnd,
      userId
    );

    res.json({
      message: 'Payroll processed successfully',
      payslip: serializePayslip(payslip),
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Download payslip PDF - Match /payslips/:payslipId/download BEFORE /payslips/:companyId
router.get('/payslips/:payslipId/download', authenticateJWT, async (req, res) => {
  try {
    const payslipIdParam = req.params.payslipId;
    const payslipId = Number(Array.isArray(payslipIdParam) ? payslipIdParam[0] : payslipIdParam);
    if (!Number.isInteger(payslipId) || payslipId <= 0) {
      return res.status(400).json({ message: 'Invalid payslip ID' });
    }
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const payslip = await getRepository(Payslip).findOne({
      where: { id: Number(payslipId) },
      relations: ['employee'],
    });

    if (!payslip) {
      return res.status(404).json({ message: 'Payslip not found' });
    }

    if (user.role !== 'system_admin' && Number(user.companyId) !== Number(payslip.companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (user.role === 'employee') {
      if (payslip.employeeId !== userId) {
        return res.status(403).json({ message: 'Access denied' });
      }
    } else if (user.role !== 'system_admin') {
      if (!hasPermission(user.role as any, Permission.VIEW_ALL_PAYSLIPS)) {
        return res.status(403).json({ message: 'Payroll payslip view permission required' });
      }
    }

    if (!payslip.pdfPath) {
      return res.status(404).json({ message: 'PDF not generated yet' });
    }

    const filePath = resolvePrivateFilePath(payslip.pdfPath, 'payslips');
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'PDF file not found' });
    }

    res.download(filePath, `payslip_${payslip.id}.pdf`);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Get all payslips for a company (HR view)
router.get('/payslips/:companyId', authenticateJWT, async (req, res) => {
  try {
    const { companyId } = req.params;
    const { startDate, endDate, employeeId } = req.query;
    const userId = (req as any).user.id;

    // Verify user access
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'read', Number(companyId))) return;

    const payslipRepo = getRepository(Payslip);
    let query = payslipRepo
      .createQueryBuilder('payslip')
      .leftJoinAndSelect('payslip.employee', 'employee')
      .where('payslip.companyId = :companyId', { companyId: Number(companyId) })
      .orderBy('payslip.createdAt', 'DESC');

    if (startDate) {
      query = query.andWhere('payslip.payPeriodStart >= :startDate', { startDate });
    }

    if (endDate) {
      query = query.andWhere('payslip.payPeriodEnd <= :endDate', { endDate });
    }

    if (employeeId) {
      query = query.andWhere('payslip.employeeId = :employeeId', { employeeId: Number(employeeId) });
    }

    const payslips = await query.getMany();

    res.json({ payslips: serializePayslips(payslips), count: payslips.length });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Get payslips for the logged-in employee
router.get('/my-payslips', authenticateJWT, async (req, res) => {
  try {
    const userId = (req as any).user.id;

    const payslipRepo = getRepository(Payslip);
    const payslips = await payslipRepo.find({
      where: { employeeId: userId },
      order: { createdAt: 'DESC' },
    });

    res.json({ payslips: serializePayslips(payslips), count: payslips.length });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
});

// Removed duplicate - keeping only /payslips/:payslipId/download as standard

// Generate payslip for a single employee
router.post('/generate-single', authenticateJWT, async (req, res) => {
  try {
    const { employeeId, payPeriodStart, payPeriodEnd } = req.body;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(403).json({ message: 'User not found' });
    }

    const employee = await getRepository(User).findOne({ where: { id: Number(employeeId) } });
    if (!employee) return res.status(404).json({ message: 'Employee not found' });
    if (!authorizePayrollRoute(req as any, res, user, 'prepare', Number(employee.companyId), Number(employeeId))) return;

    const payslipService = new PayslipService();
    const payslip = await payslipService.processPayrollForEmployee(
      employeeId,
      new Date(payPeriodStart),
      new Date(payPeriodEnd),
      userId
    );

    res.json(serializePayslip(payslip));
  } catch (error) {
    res.status(500).json({ message: 'Error generating payslip', error: String(error) });
  }
});

// Generate payslips for all employees in a company
router.post('/generate-bulk', authenticateJWT, async (req, res) => {
  try {
    const { companyId, payPeriodStart, payPeriodEnd } = req.body;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) return res.status(403).json({ message: 'User not found' });
    if (!authorizePayrollRoute(req as any, res, user, 'prepare', Number(companyId))) return;

    const payslipService = new PayslipService();
    const payslips = await payslipService.processPayrollForCompany(
      companyId,
      new Date(payPeriodStart),
      new Date(payPeriodEnd),
      userId
    );

    res.json(serializePayslips(payslips));
  } catch (error) {
    res.status(500).json({ message: 'Error generating payslips', error: String(error) });
  }
});

// ===========================
// PAYROLL RUN ENDPOINTS
// ===========================

// Generate new payroll run for a company
router.post('/runs/generate', authenticateJWT, requirePermission(Permission.INITIATE_PAYROLL), async (req, res) => {
  try {
    const { companyId, month, year, useAttendance = false } = req.body;
    const userId = (req as any).user.id;

    // Validate inputs
    if (!companyId || !month || !year) {
      return res.status(400).json({ message: 'Company ID, month, and year are required' });
    }

    if (month < 1 || month > 12) {
      return res.status(400).json({ message: 'Month must be between 1 and 12' });
    }

    // Verify user access to this company
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    if (!canAccessCompany(req as any, Number(companyId))) {
      return res.status(403).json({ message: 'Access denied to this company' });
    }

    const summary = await PayrollRunService.generatePayrollRun(
      Number(companyId),
      month,
      year,
      userId,
      Boolean(useAttendance)
    );

    res.status(201).json({
      message: summary.payrollRun.generationStatus === 'COMPLETE'
        ? 'Payroll run generated successfully'
        : 'Payroll run generated with employee calculation failures',
      data: summary
    });
  } catch (error: any) {
    if (error.code === '23505' ||
        error.message?.includes('already exists') ||
        error.message?.includes('duplicate')) {
      return res.status(409).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error generating payroll run', error: error.message });
  }
});

// Get all payroll runs with filters
router.get('/runs', authenticateJWT, requirePermission(Permission.VIEW_PAYROLL), async (req, res) => {
  try {
    const userId = (req as any).user.id;
    const { companyId, status, month, year, page = 1, limit = 20 } = req.query;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const payrollRunRepo = getRepository(PayrollRun);
    let query = payrollRunRepo.createQueryBuilder('run')
      .leftJoinAndSelect('run.company', 'company')
      .leftJoinAndSelect('run.generatedBy', 'generatedBy')
      .leftJoinAndSelect('run.approvedByCEO', 'ceo')
      .leftJoinAndSelect('run.approvedByFinance', 'finance');

    // Filter by company (HR managers can only see their company)
    if (user.role === 'system_admin') {
      if (companyId) {
        query = query.andWhere('run.companyId = :companyId', { companyId: Number(companyId) });
      }
    } else {
      query = query.andWhere('run.companyId = :companyId', { companyId: user.companyId });
    }

    // Additional filters
    if (status) {
      query = query.andWhere('run.status = :status', { status });
    }
    if (month) {
      query = query.andWhere('run.month = :month', { month: Number(month) });
    }
    if (year) {
      query = query.andWhere('run.year = :year', { year: Number(year) });
    }

    // Pagination
    const skip = (Number(page) - 1) * Number(limit);
    query = query
      .orderBy('run.createdAt', 'DESC')
      .skip(skip)
      .take(Number(limit));

    const [runs, total] = await query.getManyAndCount();

    res.json({
      data: runs,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching payroll runs', error: error.message });
  }
});

// Get a single payroll run with all items
router.get('/runs/:id', authenticateJWT, requirePermission(Permission.VIEW_PAYROLL), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const payrollRun = await PayrollRunService.getPayrollRunWithItems(Number(id));

    // Verify user access
    if (!canAccessCompany(req as any, payrollRun.payrollRun.companyId)) {
      return res.status(403).json({ message: 'Access denied to this payroll run' });
    }

    res.json(payrollRun);
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error fetching payroll run', error: error.message });
  }
});

router.post('/runs/:runId/outcomes/:outcomeId/retry', authenticateJWT, requirePermission(Permission.INITIATE_PAYROLL), async (req, res) => {
  try {
    const runId = Number(req.params.runId);
    const outcomeId = Number(req.params.outcomeId);
    const userId = (req as any).user.id;
    if (!Number.isInteger(runId) || !Number.isInteger(outcomeId)) {
      return res.status(400).json({ message: 'Invalid payroll run or employee outcome ID' });
    }
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) return res.status(401).json({ message: 'User not found' });
    const run = await getAuthorizedPayrollRun(req as any, res, runId);
    if (!run) return;
    if (!authorizePayrollRoute(req as any, res, user, 'prepare', run.companyId)) return;

    const outcome = await PayrollRunService.retryFailedEmployee(runId, outcomeId, userId);
    res.json({
      message: outcome.status === 'COMPLETED'
        ? 'Employee payroll calculation completed'
        : 'Employee payroll calculation remains incomplete',
      data: {
        id: outcome.id,
        employeeId: outcome.employeeId,
        status: outcome.status,
        failureCategory: outcome.failureCategory,
        diagnosticCode: outcome.diagnosticCode,
        diagnosticMessage: outcome.diagnosticMessage,
        retryCount: outcome.retryCount,
        payrollItemId: outcome.payrollItemId,
      },
    });
  } catch (error: any) {
    if (error.message?.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    const message = String(error.message || '');
    const normalizedMessage = message.toLowerCase();
    if (normalizedMessage.includes('only failed') ||
        normalizedMessage.includes('already completed') ||
        normalizedMessage.includes('already processing') ||
        normalizedMessage.includes('inputs changed') ||
        normalizedMessage.includes('fingerprint') ||
        normalizedMessage.includes('regenerate') ||
        normalizedMessage.includes('manual reconciliation')) {
      return res.status(409).json({ message });
    }
    res.status(500).json({ message: 'Unable to retry employee payroll calculation' });
  }
});

router.post('/runs/:runId/resume', authenticateJWT, requirePermission(Permission.INITIATE_PAYROLL), async (req, res) => {
  try {
    const runId = Number(req.params.runId);
    const userId = (req as any).user.id;
    if (!Number.isInteger(runId)) {
      return res.status(400).json({ message: 'Invalid payroll run ID' });
    }
    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) return res.status(401).json({ message: 'User not found' });
    const run = await getAuthorizedPayrollRun(req as any, res, runId);
    if (!run) return;
    if (!authorizePayrollRoute(req as any, res, user, 'prepare', run.companyId)) return;

    const summary = await PayrollRunService.resumePayrollRun(runId, userId);
    res.json({
      message: `Payroll generation resumed: ${summary.payrollRun.generationStatus.toLowerCase()}`,
      data: summary,
    });
  } catch (error: any) {
    if (error.message?.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message?.includes('DRAFT') ||
        error.message?.includes('manual reconciliation')) {
      return res.status(409).json({ message: error.message });
    }
    res.status(500).json({ message: 'Unable to resume payroll generation' });
  }
});

// Update a payroll item (only in DRAFT status)
router.put('/runs/:runId/items/:itemId', authenticateJWT, requirePermission(Permission.INITIATE_PAYROLL), async (req, res) => {
  try {
    const { runId, itemId } = req.params;
    const userId = (req as any).user.id;
    const updates = req.body;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    // Verify access to payroll run
    const runIdNumber = Number(runId);
    const itemIdNumber = Number(itemId);
    if (!Number.isInteger(runIdNumber) || !Number.isInteger(itemIdNumber)) {
      return res.status(400).json({ message: 'Invalid payroll run or item ID' });
    }

    const payrollRun = await getAuthorizedPayrollRun(req as any, res, runIdNumber);
    if (!payrollRun) return;
    if (!authorizePayrollRoute(req as any, res, user, 'prepare', payrollRun.companyId)) return;

    const payrollItem = await getRepository(PayrollItem).findOne({
      where: { id: itemIdNumber, payrollRunId: runIdNumber }
    });
    if (!payrollItem) {
      return res.status(404).json({ message: 'Payroll item not found in the specified payroll run' });
    }
    if (payrollItem.payrollRunId !== runIdNumber ||
        payrollItem.companyId !== payrollRun.companyId) {
      return res.status(403).json({ message: 'Payroll item ownership mismatch' });
    }

    const updatedItem = await PayrollRunService.updatePayrollItem(
      itemIdNumber,
      updates,
      runIdNumber,
      userId
    );

    res.json({
      message: 'Payroll item updated successfully',
      data: updatedItem
    });
  } catch (error: any) {
    if (error.message.includes('not editable')) {
      return res.status(400).json({ message: error.message });
    }
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('only be edited') || error.message.includes('DRAFT')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error updating payroll item', error: error.message });
  }
});

// Submit payroll run for CEO approval
router.post('/runs/:id/submit-ceo', authenticateJWT, requirePermission(Permission.INITIATE_PAYROLL), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const { comments } = req.body;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    // Verify access
    const payrollRun = await getRepository(PayrollRun).findOne({ 
      where: { id: Number(id) } 
    });

    if (!payrollRun) {
      return res.status(404).json({ message: 'Payroll run not found' });
    }

    if (!authorizePayrollRoute(req as any, res, user, 'prepare', payrollRun.companyId)) return;

    const context = {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    };

    const updatedRun = await PayrollApprovalService.submitForCEOApproval(
      Number(id),
      userId,
      context
    );

    res.json({
      message: 'Payroll submitted for CEO approval',
      data: updatedRun
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('current status') ||
        error.message.includes('incomplete') ||
        error.message.includes('reconcile')) {
      return res.status(409).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error submitting for approval', error: error.message });
  }
});

// CEO/Managing Director approves payroll
router.post('/runs/:id/approve-ceo', authenticateJWT, requirePermission(Permission.APPROVE_PAYROLL_EXECUTIVE), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const { comments } = req.body;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const context = {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    };

    const payrollRun = await getAuthorizedPayrollRun(req as any, res, Number(id));
    if (!payrollRun) return;

    const updatedRun = await PayrollApprovalService.approveByCEO(
      Number(id),
      userId,
      comments,
      context
    );

    res.json({
      message: 'Payroll approved by CEO',
      data: updatedRun
    });
  } catch (error: any) {
    console.error('❌ CEO approval error:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });

    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('must be') || error.message.includes('role')) {
      return res.status(403).json({ message: error.message });
    }
    if (error.message.includes('incomplete') || error.message.includes('reconcile')) {
      return res.status(409).json({ message: error.message });
    }
    if (error.message.includes('PENDING_CEO_APPROVAL')) {
      return res.status(400).json({ message: error.message });
    }
    
    res.status(500).json({ 
      message: error.message || 'Error approving payroll',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Finance Manager/CFO provides final approval
router.post('/runs/:id/approve-finance', authenticateJWT, requirePermission(Permission.APPROVE_PAYROLL_FINANCE), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const { comments } = req.body;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const context = {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    };

    const payrollRun = await getAuthorizedPayrollRun(req as any, res, Number(id));
    if (!payrollRun) return;
    const updatedRun = await PayrollApprovalService.approveByFinance(
      Number(id),
      userId,
      comments,
      context
    );

    res.json({
      message: 'Payroll approved by Finance',
      data: updatedRun
    });
  } catch (error: any) {
    console.error('❌ Finance approval error:', {
      message: error.message,
      stack: error.stack,
      name: error.name
    });

    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('must be') || error.message.includes('role')) {
      return res.status(403).json({ message: error.message });
    }
    if (error.message.includes('incomplete') || error.message.includes('reconcile')) {
      return res.status(409).json({ message: error.message });
    }
    if (error.message.includes('PENDING_FINANCE_APPROVAL')) {
      return res.status(400).json({ message: error.message });
    }
    
    // Return the detailed error message for any other failures
    res.status(500).json({ 
      message: error.message || 'Error approving payroll',
      details: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
});

// Reject payroll run
router.post('/runs/:id/reject', authenticateJWT, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const { reason } = req.body;

    if (!reason || reason.trim().length === 0) {
      return res.status(400).json({ message: 'Rejection reason is required' });
    }

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const context = {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    };

    const payrollRun = await getAuthorizedPayrollRun(req as any, res, Number(id));
    if (!payrollRun) return;
    if (!canRejectOrSendBackPayroll(user, payrollRun.companyId)) {
      return res.status(403).json({ message: 'Payroll rejection permission required' });
    }
    const updatedRun = await PayrollApprovalService.rejectPayroll(
      Number(id),
      userId,
      reason,
      context
    );

    res.json({
      message: 'Payroll rejected',
      data: updatedRun
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('current status')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error rejecting payroll', error: error.message });
  }
});

// Send payroll back for correction
router.post('/runs/:id/send-back', authenticateJWT, async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const { reason } = req.body;

    if (!reason || reason.trim().length === 0) {
      return res.status(400).json({ message: 'Correction reason is required' });
    }

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const context = {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    };

    const payrollRun = await getAuthorizedPayrollRun(req as any, res, Number(id));
    if (!payrollRun) return;
    if (!canRejectOrSendBackPayroll(user, payrollRun.companyId)) {
      return res.status(403).json({ message: 'Payroll send-back permission required' });
    }
    const updatedRun = await PayrollApprovalService.sendBackForCorrection(
      Number(id),
      userId,
      reason,
      context
    );

    res.json({
      message: 'Payroll sent back for correction',
      data: updatedRun
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('current status')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error sending back payroll', error: error.message });
  }
});

// Get approval history for a payroll run
router.get('/runs/:id/approvals', authenticateJWT, requirePermission(Permission.VIEW_PAYROLL), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    // Verify access
    const payrollRun = await getRepository(PayrollRun).findOne({ 
      where: { id: Number(id) } 
    });

    if (!payrollRun) {
      return res.status(404).json({ message: 'Payroll run not found' });
    }

    if (!canAccessCompany(req as any, payrollRun.companyId)) {
      return res.status(403).json({ message: 'Access denied to this payroll run' });
    }

    const approvals = await PayrollApprovalService.getApprovalHistory(Number(id));

    res.json({
      data: approvals
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching approval history', error: error.message });
  }
});

// Mark payroll as processing payment
router.post('/runs/:id/process-payment', authenticateJWT, requirePermission(Permission.PROCESS_BANK_PAYMENT), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const payrollRun = await getAuthorizedPayrollRun(req as any, res, Number(id));
    if (!payrollRun) return;
    const updatedRun = await PayrollApprovalService.markAsProcessingPayment(
      Number(id),
      userId
    );

    res.json({
      message: 'Payroll marked as processing payment',
      data: updatedRun
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('current status')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error processing payment', error: error.message });
  }
});

// Mark payroll as paid
router.post('/runs/:id/mark-paid', authenticateJWT, requirePermission(Permission.PROCESS_BANK_PAYMENT), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const { bankPaymentReference } = req.body;

    if (!bankPaymentReference || bankPaymentReference.trim().length === 0) {
      return res.status(400).json({ message: 'Bank payment reference is required' });
    }

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const context = {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    };

    const payrollRun = await getAuthorizedPayrollRun(req as any, res, Number(id));
    if (!payrollRun) return;
    const updatedRun = await PayrollApprovalService.markAsPaid(
      Number(id),
      userId,
      bankPaymentReference,
      context
    );

    res.json({
      message: 'Payroll marked as paid',
      data: updatedRun
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('current status')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error marking as paid', error: error.message });
  }
});

// Download CSV for bank payment
router.get('/runs/:id/download-csv', authenticateJWT, requirePermission(Permission.APPROVE_PAYROLL_FINANCE), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;

    console.log(`📥 CSV download request for payroll run ${id} by user ${userId}`);

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    // Get payroll run to verify access
    const payrollRun = await getRepository(PayrollRun).findOne({ where: { id: Number(id) } });
    if (!payrollRun) {
      return res.status(404).json({ message: 'Payroll run not found' });
    }

    // Verify user has access to this company's payroll
    if (user.role !== 'system_admin' && user.companyId !== payrollRun.companyId) {
      return res.status(403).json({ message: 'Access denied to this payroll run' });
    }

    // Payroll must be approved to download CSV
    if (payrollRun.status !== 'APPROVED' && payrollRun.status !== 'PROCESSING_PAYMENT' && payrollRun.status !== 'PAID') {
      return res.status(400).json({ message: `CSV is only available for approved payroll runs. Current status: ${payrollRun.status}` });
    }

    console.log(`🔍 Fetching CSV for payroll run ${id}...`);
    // Get CSV file
    const { filePath, fileName } = await CSVExportService.downloadCSV(Number(id));

    console.log(`📤 Sending CSV file: ${fileName}`);
    // Send file
    res.download(filePath, fileName, (err) => {
      if (err) {
        if (!res.headersSent) {
          console.error(`❌ CSV download error:`, err);
          res.status(500).json({ message: 'Error downloading CSV file', error: err.message });
        }
      } else {
        console.log(`✅ CSV downloaded successfully: ${fileName}`);
      }
    });
  } catch (error: any) {
    console.error('❌ CSV download error:', {
      message: error.message,
      stack: error.stack
    });

    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('not been generated')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error downloading CSV', error: error.message });
  }
});

// Cancel payroll run
router.post('/runs/:id/cancel', authenticateJWT, requirePermission(Permission.INITIATE_PAYROLL), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;
    const { reason } = req.body;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    // Verify access
    const payrollRun = await getRepository(PayrollRun).findOne({ 
      where: { id: Number(id) } 
    });

    if (!payrollRun) {
      return res.status(404).json({ message: 'Payroll run not found' });
    }

    if (!canAccessCompany(req as any, payrollRun.companyId)) {
      return res.status(403).json({ message: 'Access denied to this payroll run' });
    }

    const updatedRun = await PayrollRunService.cancelPayrollRun(Number(id), userId, reason);

    res.json({
      message: 'Payroll run cancelled',
      data: updatedRun
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('cannot be cancelled')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error cancelling payroll run', error: error.message });
  }
});

// Delete payroll run (DRAFT only)
router.delete('/runs/:id', authenticateJWT, requirePermission(Permission.INITIATE_PAYROLL), async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    // Verify access
    const payrollRun = await getRepository(PayrollRun).findOne({ 
      where: { id: Number(id) } 
    });

    if (!payrollRun) {
      return res.status(404).json({ message: 'Payroll run not found' });
    }

    if (!canAccessCompany(req as any, payrollRun.companyId)) {
      return res.status(403).json({ message: 'Access denied to this payroll run' });
    }

    await PayrollRunService.deletePayrollRun(Number(id), userId);

    res.json({
      message: 'Payroll run deleted successfully'
    });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('only delete') || error.message.includes('DRAFT')) {
      return res.status(400).json({ message: error.message });
    }
    res.status(500).json({ message: 'Error deleting payroll run', error: error.message });
  }
});

export default router;
