import { createConnection, getRepository } from 'typeorm';
import { PayrollSetting } from '../entity/PayrollSetting';
import { PayrollDeductionConfig, DeductionType } from '../entity/PayrollDeductionConfig';
import { DeductionTier } from '../entity/DeductionTier';
import * as dotenv from 'dotenv';

dotenv.config();

async function queryDatabase() {
  try {
    const isProd = process.env.NODE_ENV === 'production';
    let connectionOptions: any = {
      type: 'postgres' as const,
      synchronize: false,
      logging: false,
      entities: ['src/entity/**/*.ts', 'dist/entity/**/*.js'],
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
    } else {
      connectionOptions = {
        ...connectionOptions,
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '5432'),
        username: process.env.DB_USERNAME || 'workflex',
        password: process.env.DB_PASSWORD || 'workflexpass',
        database: process.env.DB_NAME || 'workflex',
      };
    }

    const connection = await createConnection(connectionOptions);
    console.log('✅ Database connected\n');

    // Query PayrollSettings
    console.log('=== PAYROLL SETTINGS ===');
    const settings = await getRepository(PayrollSetting).find();
    settings.forEach(s => {
      console.log(`Company ID: ${s.companyId}`);
      console.log(`  NSSF UEL: ${s.nssfUpperEarningsLimit}`);
      console.log(`  NSSF Max Employee Deduction: ${s.nssfMaxEmployeeDeduction}`);
      console.log(`  NSSF Max Employer Deduction: ${s.nssfMaxEmployerDeduction}`);
      console.log(`  SHIF Rate: ${s.shifRate}%`);
      console.log(`  Housing Levy Employee Rate: ${s.housingLevyEmployeeRate}%`);
      console.log(`  PAYE Personal Relief: ${s.payePersonalRelief}`);
      console.log('');
    });

    // Query PAYE Deduction Tiers
    console.log('\n=== PAYE TAX TIERS ===');
    const payeConfigs = await getRepository(PayrollDeductionConfig).find({
      where: { deductionType: DeductionType.PAYE },
      relations: ['tiers']
    });

    for (const config of payeConfigs) {
      console.log(`Company ID: ${config.companyId}`);
      const tiers = await getRepository(DeductionTier)
        .createQueryBuilder('tier')
        .where('tier.deductionConfigId = :configId', { configId: config.id })
        .orderBy('tier.order', 'ASC')
        .getMany();
      
      if (tiers.length > 0) {
        tiers.forEach(tier => {
          const maxDisplay = tier.maxAmount ? `${tier.maxAmount}` : 'No limit';
          console.log(`  ${tier.tierName}: ${tier.minAmount} - ${maxDisplay} @ ${tier.rate}%`);
        });
      } else {
        console.log('  ⚠️  NO TIERS FOUND!');
      }
      console.log('');
    }

    // Query NSSF Deduction Tiers
    console.log('\n=== NSSF TIERS ===');
    const nssfConfigs = await getRepository(PayrollDeductionConfig).find({
      where: { deductionType: DeductionType.NSSF },
      relations: ['tiers']
    });

    for (const config of nssfConfigs) {
      console.log(`Company ID: ${config.companyId}`);
      const tiers = await getRepository(DeductionTier)
        .createQueryBuilder('tier')
        .where('tier.deductionConfigId = :configId', { configId: config.id })
        .orderBy('tier.order', 'ASC')
        .getMany();
      
      if (tiers.length > 0) {
        tiers.forEach(tier => {
          const maxDisplay = tier.maxAmount ? `${tier.maxAmount}` : 'No limit';
          console.log(`  ${tier.tierName}: ${tier.minAmount} - ${maxDisplay} @ ${tier.rate}%`);
        });
      } else {
        console.log('  ⚠️  NO TIERS FOUND!');
      }
      console.log('');
    }

    await connection.close();
    process.exit(0);
  } catch (error) {
    console.error('❌ Error querying database:', error);
    process.exit(1);
  }
}

queryDatabase();
