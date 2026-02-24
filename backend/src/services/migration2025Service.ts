import { getRepository } from 'typeorm';
import { PayrollSetting } from '../entity/PayrollSetting';
import { PayrollDeductionConfig, DeductionType } from '../entity/PayrollDeductionConfig';
import { DeductionTier } from '../entity/DeductionTier';

/**
 * Update PayrollSettings to match Kenya Finance Act 2025 requirements
 * - NSSF: 72,000 UEL with max deduction of 4,320
 * - SHIF: 2.75% with minimum 300
 * - New progressive PAYE bands
 */
export async function migratePayrollSettings2025(): Promise<{ success: boolean; message: string; updatedCount: number }> {
  try {
    const settingsRepo = getRepository(PayrollSetting);
    const allSettings = await settingsRepo.find();

    console.log(`Found ${allSettings.length} payroll settings to update`);

    for (const setting of allSettings) {
      // Update NSSF limits to match 2025 requirements
      // UEL: 72,000 (up from 36,000)
      // Max deduction: 4,320 (6% of 72,000, up from 2,160)
      setting.nssfUpperEarningsLimit = 72000;
      setting.nssfMaxEmployeeDeduction = 4320;
      setting.nssfMaxEmployerDeduction = 4320;
      
      // NSSF rates remain at 6%
      setting.nssfEmployeeRate = 6;
      setting.nssfEmployerRate = 6;

      // SHIF rate remains at 2.75%
      setting.shifRate = 2.75;

      // Housing Levy rates remain at 1.5%
      setting.housingLevyEmployeeRate = 1.5;
      setting.housingLevyEmployerRate = 1.5;

      // PAYE Personal Relief remains at 2,400
      setting.payePersonalRelief = 2400;
      
      // Insurance relief remains at 15% capped at 5,000
      setting.payeInsuranceReliefRate = 15;
      setting.payeInsuranceReliefCap = 5000;

      await settingsRepo.save(setting);
      console.log(`✓ Updated payroll settings for company ID: ${setting.companyId}`);
    }

    return {
      success: true,
      message: 'All payroll settings updated successfully',
      updatedCount: allSettings.length
    };
  } catch (error) {
    console.error('Error updating payroll settings:', error);
    throw error;
  }
}

/**
 * Update PayrollDeductionConfig tiers to match Kenya Finance Act 2025
 * - PAYE: Add 32.5% and 35% brackets
 * - NSSF: Update UEL from 36,000 to 72,000
 */
export async function migrateDeductionTiers2025(): Promise<{ success: boolean; message: string; payeUpdated: number; nssfUpdated: number }> {
  try {
    const deductionRepo = getRepository(PayrollDeductionConfig);
    const tierRepo = getRepository(DeductionTier);

    // Update PAYE tiers (add missing 32.5% and 35% brackets)
    const payeDeductions = await deductionRepo.find({
      where: { deductionType: DeductionType.PAYE },
      relations: ['tiers']
    });

    console.log(`\nUpdating PAYE tiers for ${payeDeductions.length} configurations...`);

    for (const paye of payeDeductions) {
      // Delete existing tiers
      if (paye.tiers && paye.tiers.length > 0) {
        await tierRepo.remove(paye.tiers);
      }

      // Create new 2025 PAYE tiers with 5 brackets
      const newTiers = [
        { 
          deductionConfig: paye,
          deductionConfigId: paye.id,
          tierName: 'Up to 24,000', 
          minAmount: 0, 
          maxAmount: 24000, 
          rate: 10, 
          order: 1 
        },
        { 
          deductionConfig: paye,
          deductionConfigId: paye.id,
          tierName: '24,001 - 32,333', 
          minAmount: 24001, 
          maxAmount: 32333, 
          rate: 25, 
          order: 2 
        },
        { 
          deductionConfig: paye,
          deductionConfigId: paye.id,
          tierName: '32,334 - 500,000', 
          minAmount: 32334, 
          maxAmount: 500000, 
          rate: 30, 
          order: 3 
        },
        { 
          deductionConfig: paye,
          deductionConfigId: paye.id,
          tierName: '500,001 - 800,000', 
          minAmount: 500001, 
          maxAmount: 800000, 
          rate: 32.5, 
          order: 4 
        },
        { 
          deductionConfig: paye,
          deductionConfigId: paye.id,
          tierName: 'Above 800,000', 
          minAmount: 800001, 
          rate: 35, 
          order: 5 
        },
      ];

      await tierRepo.save(newTiers);
      console.log(`✓ Updated PAYE tiers for company ID: ${paye.companyId}`);
    }

    // Update NSSF tiers (increase UEL to 72,000)
    const nssfDeductions = await deductionRepo.find({
      where: { deductionType: DeductionType.NSSF },
      relations: ['tiers']
    });

    console.log(`\nUpdating NSSF tiers for ${nssfDeductions.length} configurations...`);

    for (const nssf of nssfDeductions) {
      // Delete existing tiers
      if (nssf.tiers && nssf.tiers.length > 0) {
        await tierRepo.remove(nssf.tiers);
      }

      // Create new 2025 NSSF tiers with increased UEL
      const newTiers = [
        { 
          deductionConfig: nssf,
          deductionConfigId: nssf.id,
          tierName: 'Tier I (Up to 7,000)', 
          minAmount: 0, 
          maxAmount: 7000, 
          rate: 6, 
          order: 1 
        },
        { 
          deductionConfig: nssf,
          deductionConfigId: nssf.id,
          tierName: 'Tier II (7,001 - 72,000)', 
          minAmount: 7001, 
          maxAmount: 72000, 
          rate: 6, 
          order: 2 
        },
      ];

      await tierRepo.save(newTiers);
      console.log(`✓ Updated NSSF tiers for company ID: ${nssf.companyId}`);
    }

    return {
      success: true,
      message: 'All deduction tiers updated successfully',
      payeUpdated: payeDeductions.length,
      nssfUpdated: nssfDeductions.length
    };
  } catch (error) {
    console.error('Error updating deduction tiers:', error);
    throw error;
  }
}

/**
 * Run both migrations in sequence
 */
export async function runAll2025Migrations(): Promise<{ 
  success: boolean; 
  message: string; 
  details: {
    payrollSettings: { updatedCount: number };
    deductionTiers: { payeUpdated: number; nssfUpdated: number };
  }
}> {
  try {
    console.log('Starting 2025 Kenya Finance Act migrations...\n');

    // Step 1: Update PayrollSettings
    console.log('Step 1: Updating PayrollSettings...');
    const settingsResult = await migratePayrollSettings2025();
    
    // Step 2: Update DeductionTiers
    console.log('\nStep 2: Updating DeductionTiers...');
    const tiersResult = await migrateDeductionTiers2025();

    console.log('\n✅ All migrations completed successfully!');
    console.log('\nSummary:');
    console.log(`  - PayrollSettings updated: ${settingsResult.updatedCount}`);
    console.log(`  - PAYE configurations updated: ${tiersResult.payeUpdated}`);
    console.log(`  - NSSF configurations updated: ${tiersResult.nssfUpdated}`);
    console.log('\nNew 2025 Configuration:');
    console.log('  NSSF: UEL 72,000, Max deduction 4,320 (6%)');
    console.log('  PAYE: 5 progressive brackets (10%, 25%, 30%, 32.5%, 35%)');
    console.log('  SHIF: 2.75% with 300 minimum');
    console.log('  Housing Levy: 1.5% employee + employer');

    return {
      success: true,
      message: 'All 2025 Kenya Finance Act migrations completed successfully',
      details: {
        payrollSettings: { updatedCount: settingsResult.updatedCount },
        deductionTiers: { 
          payeUpdated: tiersResult.payeUpdated, 
          nssfUpdated: tiersResult.nssfUpdated 
        }
      }
    };
  } catch (error) {
    console.error('Migration failed:', error);
    throw error;
  }
}
