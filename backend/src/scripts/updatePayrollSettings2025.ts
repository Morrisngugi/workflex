import { createConnection, getRepository } from 'typeorm';
import { PayrollSetting } from '../entity/PayrollSetting';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

/**
 * Update PayrollSettings to match Kenya Finance Act 2025 requirements
 * - NSSF: 72,000 UEL with max deduction of 4,320
 * - SHIF: 2.75% with minimum 300
 * - New progressive PAYE bands
 */
async function updatePayrollSettings() {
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

    console.log('\n✅ All payroll settings updated successfully!');
    console.log('\nNew NSSF Configuration:');
    console.log('  - Upper Earnings Limit (UEL): KES 72,000');
    console.log('  - Employee Rate: 6%');
    console.log('  - Employer Rate: 6%');
    console.log('  - Max Employee Deduction: KES 4,320');
    console.log('  - Max Employer Deduction: KES 4,320');
    console.log('\nSHIF Configuration:');
    console.log('  - Rate: 2.75%');
    console.log('  - Minimum: KES 300 (enforced in calculation)');
    console.log('\nPAYE Configuration:');
    console.log('  - Personal Relief: KES 2,400');
    console.log('  - Progressive bands: 10%, 25%, 30%, 32.5%, 35%');
    console.log('  - Taxable income = Gross - (NSSF + SHIF + Housing Levy)');

    await connection.close();
  } catch (error) {
    console.error('Error updating payroll settings:', error);
    process.exit(1);
  }
}

// Run the update
updatePayrollSettings();
