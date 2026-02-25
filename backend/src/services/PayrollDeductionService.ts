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

    // STEP 1: Try to load company-specific deductions ONLY
    let deductionsRaw = await deductionRepo
      .createQueryBuilder('deduction')
      .where('deduction.isActive = :isActive', { isActive: true })
      .andWhere('deduction.companyId = :companyId', { companyId })
      .orderBy('deduction.id', 'ASC')
      .getMany();

    // STEP 2: If company has NO deductions, fall back to GLOBAL deductions ONLY
    if (deductionsRaw.length === 0) {
      deductionsRaw = await deductionRepo
        .createQueryBuilder('deduction')
        .where('deduction.isActive = :isActive', { isActive: true })
        .andWhere('deduction.companyId IS NULL')
        .orderBy('deduction.id', 'ASC')
        .getMany();
    }

    // Load tiers for each deduction separately (avoids leftJoinAndSelect duplicates)
    const deductions = await Promise.all(
      deductionsRaw.map(async (deduction) => {
        const tiers = await getRepository(PayrollDeductionConfig)
          .createQueryBuilder()
          .relation(PayrollDeductionConfig, 'tiers')
          .of(deduction)
          .loadMany();
        deduction.tiers = tiers as any;
        return deduction;
      })
    );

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
    let payeDeduction: PayrollDeductionConfig | null = null;
    let totalInsuranceDeduction = 0;
    let nssfDeduction = 0;
    let shifDeduction = 0;
    let housingLevyDeduction = 0;

    // First pass: Calculate all deductions EXCEPT PAYE
    for (const deduction of deductions) {
      if (deduction.deductionType === DeductionType.PAYE) {
        payeDeduction = deduction;
        continue; // Skip PAYE for now, calculate it last
      }

      const result = this.calculateSingleDeduction(
        deduction,
        grossSalary,
        payrollSetting
      );

      breakdown.push(result);
      totalEmployeeDeductions += result.employeeDeduction;
      totalEmployerDeductions += result.employerDeduction;

      // Track statutory deductions for taxable income calculation
      if (deduction.deductionType === DeductionType.NSSF) {
        nssfDeduction = result.employeeDeduction;
      } else if (deduction.deductionType === DeductionType.SHIF) {
        shifDeduction = result.employeeDeduction;
      } else if (deduction.deductionType === DeductionType.HOUSING_LEVY) {
        housingLevyDeduction = result.employeeDeduction;
      }

      // Track insurance-related deductions for PAYE relief
      // Only actual insurance premiums are eligible (life/medical insurance)
      // NSSF, SHIF, and Housing Levy are NOT eligible for insurance relief
      if (deduction.deductionType !== DeductionType.NSSF && 
          deduction.deductionType !== DeductionType.SHIF && 
          deduction.deductionType !== DeductionType.HOUSING_LEVY &&
          deduction.deductionType !== DeductionType.PAYE) {
        // This would apply to custom insurance-type deductions only
        totalInsuranceDeduction += result.employeeDeduction;
      }
    }

    // Second pass: Calculate PAYE with taxable income (Gross - NSSF - SHIF - Housing Levy)
    if (payeDeduction) {
      const result = this.calculateSingleDeductionWithInsuranceRelief(
        payeDeduction,
        grossSalary,
        payrollSetting,
        totalInsuranceDeduction,
        nssfDeduction,
        shifDeduction,
        housingLevyDeduction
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
   * Calculate a single deduction including PAYE with insurance relief
   */
  private static calculateSingleDeductionWithInsuranceRelief(
    deduction: PayrollDeductionConfig,
    grossSalary: number,
    payrollSetting: PayrollSetting,
    insuranceDeductionAmount: number,
    nssfDeduction: number = 0,
    shifDeduction: number = 0,
    housingLevyDeduction: number = 0
  ): DeductionBreakdown {
    const gross = new Decimal(grossSalary);
    let employeeDeduction = 0;
    let employerDeduction = 0;
    let calculationDetails = '';

    if (deduction.deductionType === DeductionType.PAYE) {
      ({employeeDeduction, calculationDetails} = this.calculatePAYE(
        gross,
        payrollSetting,
        insuranceDeductionAmount,
        nssfDeduction,
        shifDeduction,
        housingLevyDeduction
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
   * Taxable Income = Gross - (NSSF + SHIF + HousingLevy)
   * Progressive bands: 10%, 25%, 30%, 32.5%, 35%
   */
  private static calculatePAYE(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting,
    insuranceDeductionAmount: number = 0,
    nssfDeduction: number = 0,
    shifDeduction: number = 0,
    housingLevyDeduction: number = 0
  ): { employeeDeduction: number; calculationDetails: string } {
    // Calculate taxable income: Gross - (NSSF + SHIF + Housing Levy)
    const statutoryDeductions = new Decimal(nssfDeduction)
      .plus(shifDeduction)
      .plus(housingLevyDeduction);
    const taxableIncome = grossSalary.minus(statutoryDeductions);

    // Progressive tax bands (as per Kenya Finance Act 2025)
    // Up to 24,000 → 10%
    // 24,001 - 32,333 → 25%
    // 32,334 - 500,000 → 30%
    // 500,001 - 800,000 → 32.5%
    // Above 800,000 → 35%
    const bands = [
      { limit: 24000, rate: 0.10 },      // 10% on first 24,000
      { limit: 8333, rate: 0.25 },       // 25% on next 8,333 (up to 32,333)
      { limit: 467667, rate: 0.30 },     // 30% on next 467,667 (up to 500,000)
      { limit: 300000, rate: 0.325 },    // 32.5% on next 300,000 (up to 800,000)
      { limit: Infinity, rate: 0.35 },   // 35% on amount above 800,000
    ];

    let tax = new Decimal(0);
    let remaining = taxableIncome;

    for (const band of bands) {
      if (remaining.lessThanOrEqualTo(0)) break;

      const taxableAmount = Decimal.min(remaining, new Decimal(band.limit));
      if (taxableAmount.greaterThan(0)) {
        tax = tax.plus(taxableAmount.times(band.rate));
        remaining = remaining.minus(taxableAmount);
      }
    }

    // Apply personal relief (KES 2,400)
    const personalRelief = new Decimal(payrollSetting.payePersonalRelief);
    tax = tax.minus(personalRelief);
    tax = tax.lessThan(0) ? new Decimal(0) : tax;

    // Apply insurance relief (15% of insurance premium, capped at KES 5,000)
    let insuranceRelief = new Decimal(0);
    if (insuranceDeductionAmount > 0) {
      const insuranceReliefRate = new Decimal(payrollSetting.payeInsuranceReliefRate).dividedBy(100);
      const insuranceReliefCap = new Decimal(payrollSetting.payeInsuranceReliefCap);
      insuranceRelief = new Decimal(insuranceDeductionAmount).times(insuranceReliefRate);
      insuranceRelief = insuranceRelief.greaterThan(insuranceReliefCap) ? insuranceReliefCap : insuranceRelief;
      tax = tax.minus(insuranceRelief);
      tax = tax.lessThan(0) ? new Decimal(0) : tax;
    }

    const details = `Gross: ${grossSalary.toString()} | Statutory deductions: -${statutoryDeductions.toString()} (NSSF: ${nssfDeduction}, SHIF: ${shifDeduction}, Housing: ${housingLevyDeduction}) | Taxable income: ${taxableIncome.toString()} | Tax before reliefs: ${tax.plus(personalRelief).plus(insuranceRelief).toString()} | Personal relief: -${personalRelief.toString()}${insuranceDeductionAmount > 0 ? ` | Insurance relief (15% of ${insuranceDeductionAmount}): -${insuranceRelief.toString()}` : ''} | Final PAYE: ${tax.toString()}`;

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
   * Calculate SHIF - Social Health Insurance Fund (2.75% employee only, minimum 300)
   */
  private static calculateSHIF(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; calculationDetails: string } {
    const rate = new Decimal(payrollSetting.shifRate).dividedBy(100);
    let deduction = grossSalary.times(rate);
    
    // Apply minimum of KES 300
    const minimum = new Decimal(300);
    deduction = Decimal.max(deduction, minimum);

    const details = `Gross: ${grossSalary.toString()} | SHIF rate: 2.75% = ${grossSalary.times(rate).toString()} | Minimum: 300 | Final: ${deduction.toString()}`;

    return {
      employeeDeduction: Number(deduction),
      calculationDetails: details,
    };
  }

  /**
   * Calculate NSSF (6% on pensionable pay, capped at UEL of 72,000)
   * Maximum deduction: 4,320 (6% of 72,000)
   * Employee: 6%, Employer: 6%
   */
  private static calculateNSSF(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; employerDeduction: number; calculationDetails: string } {
    const UEL = new Decimal(72000); // Upper Earnings Limit
    const rate = new Decimal(0.06); // 6%
    const maxDeduction = new Decimal(4320); // 6% of 72,000

    // Calculate 6% of gross salary
    const pensionablePay = Decimal.min(grossSalary, UEL);
    let employeeDeduction = pensionablePay.times(rate);
    let employerDeduction = pensionablePay.times(rate);

    // Apply cap of 4,320
    employeeDeduction = Decimal.min(employeeDeduction, maxDeduction);
    employerDeduction = Decimal.min(employerDeduction, maxDeduction);

    const details = `Gross: ${grossSalary.toString()} | Pensionable pay (capped at 72,000): ${pensionablePay.toString()} | Employee (6%): ${employeeDeduction.toString()} | Employer (6%): ${employerDeduction.toString()} | Max: 4,320`;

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
