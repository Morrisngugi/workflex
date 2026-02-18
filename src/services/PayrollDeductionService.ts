import { getRepository } from 'typeorm';
import { PayrollDeductionConfig, DeductionType, DeductionCalculationType } from '../entity/PayrollDeductionConfig';
import { PayrollSetting } from '../entity/PayrollSetting';
import { Decimal } from 'decimal.js';

export interface DeductionBreakdown {
  deductionType: DeductionType;
  name: string;
  appliedTo: string; // EMPLOYEE, EMPLOYER, or BOTH
  employeeDeduction: number;
  employerDeduction: number;
  totalDeduction: number;
  calculationDetails?: string;
}

export interface PayrollDeductionResult {
  grossSalary: number;
  totalEmployeeDeductions: number;
  totalEmployerDeductions: number;
  netSalary: number;
  breakdown: DeductionBreakdown[];
}

export class PayrollDeductionService {
  /**
   * Calculate all deductions for an employee salary
   */
  static async calculateDeductions(
    grossSalary: number,
    companyId: number
  ): Promise<PayrollDeductionResult> {
    const deductionRepo = getRepository(PayrollDeductionConfig);
    const payrollSettingRepo = getRepository(PayrollSetting);

    // Fetch all active deductions - both company-specific and global
    const allDeductions = await deductionRepo
      .createQueryBuilder('deduction')
      .leftJoinAndSelect('deduction.tiers', 'tiers')
      .where('deduction.isActive = :isActive', { isActive: true })
      .andWhere(
        '(deduction.companyId = :companyId OR deduction.companyId IS NULL)',
        { companyId }
      )
      .orderBy('deduction.createdAt', 'ASC')
      .addOrderBy('tiers.order', 'ASC')
      .getMany();

    // Deduplicate: prefer company-specific over global deductions by deductionType
    const deductionMap = new Map<DeductionType | string, PayrollDeductionConfig>();
    for (const deduction of allDeductions) {
      const key = deduction.deductionType;
      // Only add if we haven't seen this type yet, or if this one is company-specific
      if (!deductionMap.has(key) || deduction.companyId === companyId) {
        deductionMap.set(key, deduction);
      }
    }
    const deductions = Array.from(deductionMap.values());

    // Fetch payroll settings
    let payrollSetting = await payrollSettingRepo.findOne({
      where: { companyId }
    });
    if (!payrollSetting) {
      // Create default settings if none exist
      payrollSetting = new PayrollSetting();
      payrollSetting.companyId = companyId;
      await payrollSettingRepo.save(payrollSetting);
    }

    let totalEmployeeDeductions = 0;
    let totalEmployerDeductions = 0;
    const breakdown: DeductionBreakdown[] = [];

    for (const deduction of deductions) {
      const result = this.calculateSingleDeduction(
        deduction,
        grossSalary,
        payrollSetting
      );

      breakdown.push(result);
      totalEmployeeDeductions += result.employeeDeduction;
      totalEmployerDeductions += result.employerDeduction;
    }

    const netSalary = grossSalary - totalEmployeeDeductions;

    return {
      grossSalary,
      totalEmployeeDeductions,
      totalEmployerDeductions,
      netSalary,
      breakdown,
    };
  }

  /**
   * Calculate a single deduction
   */
  private static calculateSingleDeduction(
    deduction: PayrollDeductionConfig,
    grossSalary: number,
    payrollSetting: PayrollSetting
  ): DeductionBreakdown {
    const gross = new Decimal(grossSalary);
    let employeeDeduction = 0;
    let employerDeduction = 0;
    let calculationDetails = '';

    switch (deduction.deductionType) {
      case DeductionType.PAYE:
        ({employeeDeduction, calculationDetails} = this.calculatePAYE(
          gross,
          payrollSetting
        ));
        break;

      case DeductionType.HOUSING_LEVY:
        ({employeeDeduction, employerDeduction, calculationDetails} = 
          this.calculateHousingLevy(gross, payrollSetting));
        break;

      case DeductionType.SHIF:
        ({employeeDeduction, calculationDetails} = this.calculateSHIF(
          gross,
          payrollSetting
        ));
        break;

      case DeductionType.NSSF:
        ({employeeDeduction, employerDeduction, calculationDetails} = 
          this.calculateNSSF(gross, payrollSetting));
        break;

      default:
        // Generic calculation for fixed or percentage-based deductions
        ({employeeDeduction, employerDeduction} = this.calculateGeneric(
          deduction,
          gross
        ));
    }

    return {
      deductionType: deduction.deductionType,
      name: deduction.name,
      appliedTo: deduction.appliedTo,
      employeeDeduction: Number(employeeDeduction),
      employerDeduction: Number(employerDeduction),
      totalDeduction: Number(employeeDeduction) + Number(employerDeduction),
      calculationDetails,
    };
  }

  /**
   * Calculate PAYE with graduated tax bands and reliefs
   */
  private static calculatePAYE(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; calculationDetails: string } {
    // Tax bands: Up to 24,000 → 10%, 24,001-32,333 → 25%, Above 32,333 → 30%
    const bands = [
      { limit: 24000, rate: 0.1 },
      { limit: 32333, rate: 0.25 },
      { limit: Infinity, rate: 0.3 },
    ];

    let taxableIncome = grossSalary;
    let tax = new Decimal(0);
    let previousLimit = 0;

    for (const band of bands) {
      if (taxableIncome.lessThanOrEqualTo(previousLimit)) break;

      const bandAmount = Math.min(
        Number(taxableIncome),
        band.limit
      ) - previousLimit;

      if (bandAmount > 0) {
        tax = tax.plus(new Decimal(bandAmount).times(band.rate));
      }

      previousLimit = band.limit;
    }

    // Apply personal relief (KES 2,400)
    const personalRelief = new Decimal(payrollSetting.payePersonalRelief);
    tax = tax.minus(personalRelief);
    tax = tax.lessThan(0) ? new Decimal(0) : tax;

    const details = `Gross: ${grossSalary.toString()} | Tax before relief: ${tax.plus(personalRelief).toString()} | Personal relief: -${personalRelief.toString()} | Final PAYE: ${tax.toString()}`;

    return {
      employeeDeduction: Number(tax),
      calculationDetails: details,
    };
  }

  /**
   * Calculate Affordable Housing Levy (1.5% employee, 1.5% employer)
   */
  private static calculateHousingLevy(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; employerDeduction: number; calculationDetails: string } {
    const employeeRate = new Decimal(payrollSetting.housingLevyEmployeeRate).dividedBy(100);
    const employerRate = new Decimal(payrollSetting.housingLevyEmployerRate).dividedBy(100);

    const employeeDeduction = grossSalary.times(employeeRate);
    const employerDeduction = grossSalary.times(employerRate);

    const details = `Gross: ${grossSalary.toString()} | Employee: 1.5% = ${employeeDeduction.toString()} | Employer: 1.5% = ${employerDeduction.toString()}`;

    return {
      employeeDeduction: Number(employeeDeduction),
      employerDeduction: Number(employerDeduction),
      calculationDetails: details,
    };
  }

  /**
   * Calculate SHIF - Social Health Insurance Fund (2.75% employee only)
   */
  private static calculateSHIF(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; calculationDetails: string } {
    const rate = new Decimal(payrollSetting.shifRate).dividedBy(100);
    const deduction = grossSalary.times(rate);

    const details = `Gross: ${grossSalary.toString()} | SHIF rate: 2.75% = ${deduction.toString()}`;

    return {
      employeeDeduction: Number(deduction),
      calculationDetails: details,
    };
  }

  /**
   * Calculate NSSF with two tiers (Tier I: first 7,000, Tier II: 7,001-36,000)
   * Employee: 6%, Employer: 6%
   */
  private static calculateNSSF(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; employerDeduction: number; calculationDetails: string } {
    const LEL = new Decimal(payrollSetting.nssfLowerEarningsLimit); // 7,000
    const UEL = new Decimal(payrollSetting.nssfUpperEarningsLimit); // 36,000
    const employeeRate = new Decimal(payrollSetting.nssfEmployeeRate).dividedBy(100); // 6%
    const employerRate = new Decimal(payrollSetting.nssfEmployerRate).dividedBy(100); // 6%

    let employeeTier1 = new Decimal(0);
    let employeeTier2 = new Decimal(0);
    let employerTier1 = new Decimal(0);
    let employerTier2 = new Decimal(0);

    // Tier I: First 7,000
    if (grossSalary.greaterThanOrEqualTo(LEL)) {
      employeeTier1 = LEL.times(employeeRate); // 7,000 * 6% = 420
      employerTier1 = LEL.times(employerRate); // 7,000 * 6% = 420
    } else {
      employeeTier1 = grossSalary.times(employeeRate);
      employerTier1 = grossSalary.times(employeeRate);
    }

    // Tier II: 7,001 - 36,000
    if (grossSalary.greaterThan(LEL)) {
      const tier2Salary = Decimal.min(grossSalary, UEL).minus(LEL);
      employeeTier2 = tier2Salary.times(employeeRate);
      employerTier2 = tier2Salary.times(employerRate);
    }

    let employeeDeduction = employeeTier1.plus(employeeTier2);
    let employerDeduction = employerTier1.plus(employerTier2);

    // Apply caps
    const maxEmployee = new Decimal(payrollSetting.nssfMaxEmployeeDeduction);
    const maxEmployer = new Decimal(payrollSetting.nssfMaxEmployerDeduction);

    employeeDeduction = Decimal.min(employeeDeduction, maxEmployee);
    employerDeduction = Decimal.min(employerDeduction, maxEmployer);

    const details = `Gross: ${grossSalary.toString()} | Tier I (7,000): 6% = ${employeeTier1.toString()} | Tier II (7,001-36,000): 6% = ${employeeTier2.toString()} | Employee total: ${employeeDeduction.toString()} (max 2,160) | Employer total: ${employerDeduction.toString()} (max 2,160)`;

    return {
      employeeDeduction: Number(employeeDeduction),
      employerDeduction: Number(employerDeduction),
      calculationDetails: details,
    };
  }

  /**
   * Generic calculation for fixed or percentage-based deductions
   */
  private static calculateGeneric(
    deduction: PayrollDeductionConfig,
    grossSalary: Decimal
  ): { employeeDeduction: number; employerDeduction: number } {
    let employeeDeduction = 0;
    let employerDeduction = 0;

    if (deduction.calculationType === DeductionCalculationType.FIXED) {
      const amount = new Decimal(deduction.fixedAmount || 0);
      if (deduction.appliedTo === 'EMPLOYEE' || deduction.appliedTo === 'BOTH') {
        employeeDeduction = Number(amount);
      }
      if (deduction.appliedTo === 'EMPLOYER' || deduction.appliedTo === 'BOTH') {
        employerDeduction = Number(amount);
      }
    } else if (deduction.calculationType === DeductionCalculationType.PERCENTAGE) {
      const rate = new Decimal(deduction.rate || 0).dividedBy(100);
      const amount = grossSalary.times(rate);

      if (deduction.appliedTo === 'EMPLOYEE' || deduction.appliedTo === 'BOTH') {
        employeeDeduction = Number(amount);
        if (deduction.maximumDeduction) {
          employeeDeduction = Math.min(
            employeeDeduction,
            Number(deduction.maximumDeduction)
          );
        }
      }
      if (deduction.appliedTo === 'EMPLOYER' || deduction.appliedTo === 'BOTH') {
        employerDeduction = Number(amount);
        if (deduction.maximumDeduction) {
          employerDeduction = Math.min(
            employerDeduction,
            Number(deduction.maximumDeduction)
          );
        }
      }
    }

    return { employeeDeduction, employerDeduction };
  }
}
