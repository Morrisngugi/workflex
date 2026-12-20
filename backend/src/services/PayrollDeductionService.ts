import { EntityManager, getRepository, IsNull } from 'typeorm';
import { PayrollDeductionConfig, DeductionType, DeductionCalculationType } from '../entity/PayrollDeductionConfig';
import { PayrollSetting } from '../entity/PayrollSetting';
import { Decimal } from 'decimal.js';
import { createHash } from 'crypto';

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

export class PayrollDeductionService {
  static async getCompanyPayrollSetting(
    companyId: number,
    manager?: EntityManager
  ): Promise<PayrollSetting | null> {
    const settingsRepo = manager
      ? manager.getRepository(PayrollSetting)
      : getRepository(PayrollSetting);
    const settings = await settingsRepo.find({
      where: { companyId },
      order: { id: 'ASC' },
    });
    if (settings.length > 1) {
      throw new Error('Multiple payroll settings are configured for this company');
    }
    return settings[0] || null;
  }

  static async getInputFingerprint(companyId: number, manager?: EntityManager): Promise<string> {
    const deductionRepo = manager
      ? manager.getRepository(PayrollDeductionConfig)
      : getRepository(PayrollDeductionConfig);
    let deductions = await deductionRepo.find({
      where: { companyId, isActive: true },
      order: { id: 'ASC' },
    });
    if (deductions.length === 0) {
      deductions = await deductionRepo.find({
        where: { companyId: IsNull(), isActive: true },
        order: { id: 'ASC' },
      });
    }
    const deductionInputs = deductions.map((deduction) => ({
        id: deduction.id,
        deductionType: deduction.deductionType,
        name: deduction.name,
        calculationType: deduction.calculationType,
        appliedTo: deduction.appliedTo,
        rate: deduction.rate,
        fixedAmount: deduction.fixedAmount,
        maximumDeduction: deduction.maximumDeduction,
        companyId: deduction.companyId,
      }));
    const settings = await this.getCompanyPayrollSetting(companyId, manager);
    const settingInputs = settings && {
      payePersonalRelief: settings.payePersonalRelief,
      payeInsuranceReliefRate: settings.payeInsuranceReliefRate,
      payeInsuranceReliefCap: settings.payeInsuranceReliefCap,
    };
    const serialized = stableSerialize({ deductionInputs, settings: settingInputs || null });
    return createHash('sha256').update(serialized).digest('hex');
  }

  /**
   * Calculate all deductions for an employee salary
   */
  static async calculateDeductions(
    grossSalary: number,
    companyId: number,
    manager?: EntityManager
  ): Promise<PayrollDeductionResult> {
    const deductionRepo = manager
      ? manager.getRepository(PayrollDeductionConfig)
      : getRepository(PayrollDeductionConfig);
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
        const tiersRepository = manager
          ? manager.getRepository(PayrollDeductionConfig)
          : getRepository(PayrollDeductionConfig);
        const tiers = await tiersRepository
          .createQueryBuilder()
          .relation(PayrollDeductionConfig, 'tiers')
          .of(deduction)
          .loadMany();
        deduction.tiers = tiers as any;
        return deduction;
      })
    );

    // Fetch payroll settings
    let payrollSetting = await this.getCompanyPayrollSetting(companyId, manager);
    if (!payrollSetting) {
      // Create default settings if none exist
      payrollSetting = new PayrollSetting();
      payrollSetting.companyId = companyId;
      const payrollSettingRepo = manager
        ? manager.getRepository(PayrollSetting)
        : getRepository(PayrollSetting);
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
   * Calculate PAYE with graduated tax bands and cumulative relief logic
   * Taxable Income = Gross - (NSSF + SHIF + HousingLevy)
   * Uses cumulative band calculation to prevent rounding errors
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

    // Use cumulative band logic to avoid rounding errors
    // Band 1 (10%): MIN(TaxablePay, 24000) * 0.10
    // Band 2 (25%): MAX(0, MIN(TaxablePay, 32333) - 24000) * 0.25
    // Band 3 (30%): MAX(0, MIN(TaxablePay, 500000) - 32333) * 0.30
    // Band 4 (32.5%): MAX(0, MIN(TaxablePay, 800000) - 500000) * 0.325
    // Band 5 (35%): MAX(0, TaxablePay - 800000) * 0.35
    const bands = [
      { lower: 0, upper: 24000, rate: 0.10 },
      { lower: 24000, upper: 32333, rate: 0.25 },
      { lower: 32333, upper: 500000, rate: 0.30 },
      { lower: 500000, upper: 800000, rate: 0.325 },
      { lower: 800000, upper: Infinity, rate: 0.35 },
    ];

    let tax = new Decimal(0);

    for (const band of bands) {
      // Cumulative logic: MAX(0, MIN(TaxablePay, upper) - lower) * rate
      const amountInBand = Decimal.max(0, Decimal.min(taxableIncome, new Decimal(band.upper)).minus(band.lower));
      if (amountInBand.greaterThan(0)) {
        tax = tax.plus(amountInBand.times(band.rate));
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
    // Fixed rates: 1.5% employee, 1.5% employer per Kenyan law
    const employeeRate = new Decimal(0.015);
    const employerRate = new Decimal(0.015);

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
   * Calculate SHIF - Social Health Insurance Fund (2.75% employee only, no minimum)
   */
  private static calculateSHIF(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; calculationDetails: string } {
    // Fixed rate: 2.75% per Kenyan law - NO minimum
    const rate = new Decimal(0.0275);
    const deduction = grossSalary.times(rate);

    const details = `Gross: ${grossSalary.toString()} | SHIF rate: 2.75% = ${deduction.toString()}`;

    return {
      employeeDeduction: Number(deduction),
      calculationDetails: details,
    };
  }

  /**
   * Calculate NSSF (6% on gross, capped at 4,320)
   * Maximum deduction: 4,320 (6% of 72,000 upper earnings limit)
   * Employee: 6%, Employer: 6%
   */
  private static calculateNSSF(
    grossSalary: Decimal,
    payrollSetting: PayrollSetting
  ): { employeeDeduction: number; employerDeduction: number; calculationDetails: string } {
    const rate = new Decimal(0.06); // 6%
    const maxDeduction = new Decimal(4320); // 6% of 72,000 (UEL)

    // Calculate 6% of gross and cap at 4,320
    let employeeDeduction = grossSalary.times(rate);
    let employerDeduction = grossSalary.times(rate);

    // Apply cap of 4,320
    employeeDeduction = Decimal.min(employeeDeduction, maxDeduction);
    employerDeduction = Decimal.min(employerDeduction, maxDeduction);

    const details = `Gross: ${grossSalary.toString()} | Employee (6%, capped at 4,320): ${employeeDeduction.toString()} | Employer (6%, capped at 4,320): ${employerDeduction.toString()}`;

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
