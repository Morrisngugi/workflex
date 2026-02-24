import { getRepository } from 'typeorm';
import { PayrollDeductionConfig, DeductionType, DeductionCalculationType, AppliedTo } from '../entity/PayrollDeductionConfig';
import { DeductionTier } from '../entity/DeductionTier';

const defaultDeductions = [
  {
    deductionType: DeductionType.PAYE,
    name: 'PAYE Tax',
    description: 'Pay As You Earn - Income tax with graduated bands and reliefs (2025)',
    calculationType: DeductionCalculationType.TIERED,
    appliedTo: AppliedTo.EMPLOYEE,
    remittedTo: 'KRA',
    remittanceDeadline: '9th of following month',
    tiers: [
      { tierName: 'Up to 24,000', minAmount: 0, maxAmount: 24000, rate: 10, order: 1 },
      { tierName: '24,001 - 32,333', minAmount: 24001, maxAmount: 32333, rate: 25, order: 2 },
      { tierName: '32,334 - 500,000', minAmount: 32334, maxAmount: 500000, rate: 30, order: 3 },
      { tierName: '500,001 - 800,000', minAmount: 500001, maxAmount: 800000, rate: 32.5, order: 4 },
      { tierName: 'Above 800,000', minAmount: 800001, maxAmount: null, rate: 35, order: 5 },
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
    description: 'Social Health Insurance Fund - Mandatory national health insurance (2.75%, min 300)',
    calculationType: DeductionCalculationType.PERCENTAGE,
    appliedTo: AppliedTo.EMPLOYEE,
    rate: 2.75,
    remittedTo: 'SHIF',
    remittanceDeadline: 'Monthly',
  },
  {
    deductionType: DeductionType.NSSF,
    name: 'NSSF',
    description: 'National Social Security Fund - Mandatory retirement savings (2025: UEL 72,000)',
    calculationType: DeductionCalculationType.TIERED,
    appliedTo: AppliedTo.BOTH,
    remittedTo: 'NSSF',
    remittanceDeadline: '9th of following month',
    tiers: [
      { tierName: 'Tier I (First 7,000)', minAmount: 0, maxAmount: 7000, rate: 6, order: 1 },
      { tierName: 'Tier II (7,001 - 72,000)', minAmount: 7001, maxAmount: 72000, rate: 6, order: 2 },
    ],
  },
];

export async function seedDefaultPayrollDeductions() {
  try {
    const deductionRepo = getRepository(PayrollDeductionConfig);
    const tierRepo = getRepository(DeductionTier);

    // Seed global (system-wide) deduction configs that are not tied to a specific company
    for (const deductionData of defaultDeductions) {
      const existing = await deductionRepo.findOne({
        where: { deductionType: deductionData.deductionType }
      });

      if (!existing) {
        const { tiers, ...deductionInfo } = deductionData;
        const deduction = new PayrollDeductionConfig();
        Object.assign(deduction, {
          ...deductionInfo,
          isActive: true,
          companyId: null, // System-wide configuration
        });
        await deductionRepo.save(deduction);

        // Save tiers
        if (tiers) {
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

    console.log('✅ Default payroll deductions seeded');
  } catch (error) {
    console.error('❌ Error seeding payroll deductions:', error);
  }
}
