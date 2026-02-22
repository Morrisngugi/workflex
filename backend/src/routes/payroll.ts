import { Router } from 'express';
import { getRepository } from 'typeorm';
import { authenticateJWT } from '../middleware/auth';
import { User } from '../entity/User';
import { Company } from '../entity/Company';
import { PayrollDeductionConfig, DeductionType, DeductionCalculationType, AppliedTo } from '../entity/PayrollDeductionConfig';
import { DeductionTier } from '../entity/DeductionTier';
import { PayrollSetting } from '../entity/PayrollSetting';
import { Payslip } from '../entity/Payslip';
import { PayrollDeductionService } from '../services/PayrollDeductionService';
import { PayslipService } from '../services/PayslipService';
import path from 'path';
import fs from 'fs';

const router = Router();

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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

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
    console.error('Error fetching payroll settings:', error);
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const payrollSettingRepo = getRepository(PayrollSetting);
    let payrollSetting = await payrollSettingRepo.findOne({
      where: { companyId: Number(companyId) }
    });

    if (!payrollSetting) {
      payrollSetting = new PayrollSetting();
      payrollSetting.companyId = Number(companyId);
      Object.assign(payrollSetting, req.body);
    } else {
      Object.assign(payrollSetting, req.body);
    }

    await payrollSettingRepo.save(payrollSetting);
    res.json({ message: 'Payroll settings updated', payrollSetting });
  } catch (error) {
    console.error('Error updating payroll settings:', error);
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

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
    console.error('Error fetching deductions:', error);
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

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
    console.error('Error saving deduction:', error);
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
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
    console.error('Error toggling deduction:', error);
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const result = await PayrollDeductionService.calculateDeductions(grossSalary, Number(companyId));
    res.json(result);
  } catch (error) {
    console.error('Error calculating deductions:', error);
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

    // Allow system admin or HR manager for their own company
    if (user.role !== 'system_admin' && (user.role !== 'hr_manager' || Number(user.companyId) !== Number(companyId))) {
      return res.status(403).json({ message: 'Access denied' });
    }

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
    console.error('Error initializing defaults:', error);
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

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
      payslips,
      count: payslips.length,
    });
  } catch (error) {
    console.error('Error processing bulk payroll:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Process payroll for a single employee
router.post('/process-single/:employeeId', authenticateJWT, async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { payPeriodStart, payPeriodEnd, grossSalaryOverride } = req.body;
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(employee.companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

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
      userId,
      grossSalaryOverride ? Number(grossSalaryOverride) : undefined
    );

    res.json({
      message: 'Payroll processed successfully',
      payslip,
    });
  } catch (error) {
    console.error('Error processing single payroll:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Download payslip PDF - Match /payslips/:payslipId/download BEFORE /payslips/:companyId
router.get('/payslips/:payslipId/download', authenticateJWT, async (req, res) => {
  try {
    const { payslipId } = req.params;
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

    // Check access: employee can only download their own, HR can download any from their company
    if (user.role === 'employee' && payslip.employeeId !== userId) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(payslip.companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (!payslip.pdfPath) {
      return res.status(404).json({ message: 'PDF not generated yet' });
    }

    const filePath = path.join(process.cwd(), payslip.pdfPath);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'PDF file not found' });
    }

    res.download(filePath, `payslip_${payslip.id}.pdf`);
  } catch (error) {
    console.error('Error downloading payslip:', error);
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

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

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

    res.json({ payslips, count: payslips.length });
  } catch (error) {
    console.error('Error fetching payslips:', error);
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

    res.json({ payslips, count: payslips.length });
  } catch (error) {
    console.error('Error fetching employee payslips:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Removed duplicate - keeping only /payslips/:payslipId/download as standard

// Generate payslip for a single employee
router.post('/generate-single', authenticateJWT, async (req, res) => {
  try {
    const { employeeId, payPeriodStart, payPeriodEnd, processedById, grossSalaryOverride } = req.body;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user || user.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Only HR managers can generate payslips' });
    }

    const payslipService = new PayslipService();
    const payslip = await payslipService.processPayrollForEmployee(
      employeeId,
      new Date(payPeriodStart),
      new Date(payPeriodEnd),
      processedById,
      grossSalaryOverride
    );

    res.json(payslip);
  } catch (error) {
    console.error('Error generating single payslip:', error);
    res.status(500).json({ message: 'Error generating payslip', error: String(error) });
  }
});

// Generate payslips for all employees in a company
router.post('/generate-bulk', authenticateJWT, async (req, res) => {
  try {
    const { companyId, payPeriodStart, payPeriodEnd, processedById } = req.body;
    const userId = (req as any).user.id;

    const user = await getRepository(User).findOne({ where: { id: userId } });
    if (!user || user.role !== 'hr_manager') {
      return res.status(403).json({ message: 'Only HR managers can generate payslips' });
    }

    if (user.role === 'hr_manager' && Number(user.companyId) !== Number(companyId)) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const payslipService = new PayslipService();
    const payslips = await payslipService.processPayrollForCompany(
      companyId,
      new Date(payPeriodStart),
      new Date(payPeriodEnd),
      processedById
    );

    res.json(payslips);
  } catch (error) {
    console.error('Error generating bulk payslips:', error);
    res.status(500).json({ message: 'Error generating payslips', error: String(error) });
  }
});

export default router;
