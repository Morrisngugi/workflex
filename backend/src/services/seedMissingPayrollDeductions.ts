import { getRepository } from 'typeorm';
import { Company } from '../entity/Company';
import { PayrollDeductionConfig, DeductionType, DeductionCalculationType, AppliedTo } from '../entity/PayrollDeductionConfig';
import { DeductionTier } from '../entity/DeductionTier';

/**
 * Ensures every existing company that doesn't have deductions gets the default deductions
 * This runs on server startup to maintain consistency
 */
export async function seedMissingPayrollDeductions() {
  try {
    const companyRepo = getRepository(Company);
    const deductionRepo = getRepository(PayrollDeductionConfig);
    const tierRepo = getRepository(DeductionTier);

    // Get all companies
    const companies = await companyRepo.find();

    for (const company of companies) {
      // Check if company has any deductions
      const hasDeductions = await deductionRepo.count({
        where: { companyId: company.id }
      });

      if (hasDeductions === 0) {
        console.log(`✓ Initializing default deductions for company: ${company.name} (ID: ${company.id})`);
        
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
              { tierName: 'Tier I (Up to 7,000)', minAmount: 0, maxAmount: 7000, rate: 6, order: 1 },
              { tierName: 'Tier II (7,001 - 72,000)', minAmount: 7001, maxAmount: 72000, rate: 6, order: 2 },
            ],
          },
        ];

        for (const deductionData of defaultDeductions) {
          const { tiers, ...deductionInfo } = deductionData;
          const deduction = deductionRepo.create({
            ...deductionInfo,
            companyId: company.id,
            isActive: true,
          });
          const savedDeduction = await deductionRepo.save(deduction);

          // Save tiers
          if (tiers) {
            for (const tier of tiers) {
              const newTier = new DeductionTier();
              Object.assign(newTier, {
                deductionConfigId: savedDeduction.id,
                ...tier,
                isActive: true,
              });
              await tierRepo.save(newTier);
            }
          }
        }
      }
    }

    console.log('✅ Missing payroll deductions seeding completed');
  } catch (error) {
    console.error('❌ Error seeding missing payroll deductions:', error);
  }
}
