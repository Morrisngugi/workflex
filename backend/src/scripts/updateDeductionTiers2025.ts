import { createConnection, getRepository } from 'typeorm';
import { PayrollDeductionConfig, DeductionType } from '../entity/PayrollDeductionConfig';
import { DeductionTier } from '../entity/DeductionTier';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

/**
 * Update PayrollDeductionConfig tiers to match Kenya Finance Act 2025
 * - PAYE: Add 32.5% and 35% brackets
 * - NSSF: Update UEL from 36,000 to 72,000
 */
async function updateDeductionTiers2025() {
  try {
    // Use Railway DATABASE_URL or fallback to environment variables
    const isProd = process.env.NODE_ENV === 'production';
    let connectionOptions: any = {
      type: 'postgres' as const,
      synchronize: false,
      logging: true,
      entities: ['src/entity/**/*.ts', 'dist/entity/**/*.js'],
      migrations: ['src/migration/**/*.ts', 'dist/migration/**/*.js'],
    };

    if (process.env.DATABASE_URL) {
      const url = new URL(process.env.DATABASE_URL);
      connectionOptions = {
        ...connectionOptions,
        host: url.hostname,
        port: parseInt(url.port),
        username: url.username,
        password: url.password,
        database: url.pathname.slice(1),
        ssl: isProd ? { rejectUnauthorized: true, ...(process.env.DATABASE_CA_CERT ? { ca: process.env.DATABASE_CA_CERT } : {}) } : false,
      };
      console.log(`Using DATABASE_URL: ${url.hostname}:${url.port}/${url.pathname.slice(1)}`);
    } else {
      connectionOptions = {
        ...connectionOptions,
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        username: process.env.DB_USERNAME || 'workflex',
        password: process.env.DB_PASSWORD || 'workflexpass',
        database: process.env.DB_NAME || 'workflex',
      };
      console.log(`Using env vars: ${connectionOptions.host}:${connectionOptions.port}/${connectionOptions.database}`);
    }

    const connection = await createConnection(connectionOptions);
    console.log('Database connected');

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

      // Create new 2025 PAYE tiers
      const newTiers = [
        { 
          config: paye, 
          tierName: 'Up to 24,000', 
          minAmount: 0, 
          maxAmount: 24000, 
          rate: 10, 
          order: 1 
        },
        { 
          config: paye, 
          tierName: '24,001 - 32,333', 
          minAmount: 24001, 
          maxAmount: 32333, 
          rate: 25, 
          order: 2 
        },
        { 
          config: paye, 
          tierName: '32,334 - 500,000', 
          minAmount: 32334, 
          maxAmount: 500000, 
          rate: 30, 
          order: 3 
        },
        { 
          config: paye, 
          tierName: '500,001 - 800,000', 
          minAmount: 500001, 
          maxAmount: 800000, 
          rate: 32.5, 
          order: 4 
        },
        { 
          config: paye, 
          tierName: 'Above 800,000', 
          minAmount: 800001, 
          rate: 35, 
          order: 5 
        },
      ];

      await tierRepo.save(newTiers);
      console.log(`✓ Updated PAYE tiers: ${paye.name} (${paye.companyId ? `Company ${paye.companyId}` : 'Global'})`);
    }

    // Update NSSF tiers (UEL from 36,000 to 72,000)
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

      // Create new 2025 NSSF tiers
      const newTiers = [
        { 
          config: nssf, 
          tierName: 'Tier I (First 7,000)', 
          minAmount: 0, 
          maxAmount: 7000, 
          rate: 6, 
          order: 1 
        },
        { 
          config: nssf, 
          tierName: 'Tier II (7,001 - 72,000)', 
          minAmount: 7001, 
          maxAmount: 72000, 
          rate: 6, 
          order: 2 
        },
      ];

      await tierRepo.save(newTiers);
      console.log(`✓ Updated NSSF tiers: ${nssf.name} (${nssf.companyId ? `Company ${nssf.companyId}` : 'Global'})`);
    }

    console.log('\n✅ All deduction tiers updated successfully to 2025 standards!');
    console.log('\n📊 New PAYE Brackets:');
    console.log('  1. Up to 24,000 → 10%');
    console.log('  2. 24,001 - 32,333 → 25%');
    console.log('  3. 32,334 - 500,000 → 30%');
    console.log('  4. 500,001 - 800,000 → 32.5%');
    console.log('  5. Above 800,000 → 35%');
    console.log('\n📊 New NSSF Structure:');
    console.log('  - Tier I: 0 - 7,000 @ 6%');
    console.log('  - Tier II: 7,001 - 72,000 @ 6%');
    console.log('  - Max Deduction: 4,320 (6% of 72,000)');

    await connection.close();
  } catch (error) {
    console.error('Error updating deduction tiers:', error);
    process.exit(1);
  }
}

// Run the update
updateDeductionTiers2025();
