import { createPostgresClientConfig } from '../database';
import { Client } from 'pg';

export interface PayrollDuplicateGroup {
  companyId: number;
  payrollMonth: number;
  payrollYear: number;
  runIds: number[];
}

export interface PayrollPreflightResult {
  passed: boolean;
  duplicateGroups: PayrollDuplicateGroup[];
  invalidRunIds: number[];
  invalidCompanyIds: number[];
  duplicateCount: number;
  invalidCount: number;
}

interface PreflightQueryClient {
  query(sql: string): Promise<{ rows: any[] }>;
}

export async function runPayrollUniquenessPreflight(
  client: PreflightQueryClient,
  reportToConsole: boolean = true
): Promise<PayrollPreflightResult> {
  const duplicateRows = await client.query(`
    SELECT "companyId", "payrollMonth", "payrollYear",
           array_agg("id" ORDER BY "id") AS "runIds"
    FROM "payroll_run"
    WHERE "companyId" IS NOT NULL
      AND "payrollMonth" IS NOT NULL
      AND "payrollYear" IS NOT NULL
    GROUP BY "companyId", "payrollMonth", "payrollYear"
    HAVING count(*) > 1
    ORDER BY "companyId", "payrollYear", "payrollMonth"
  `);

  const invalidRows = await client.query(`
    SELECT "id", "companyId"
    FROM "payroll_run"
    WHERE "companyId" IS NULL
       OR "companyId" <= 0
       OR "payrollMonth" IS NULL
       OR "payrollMonth" NOT BETWEEN 1 AND 12
       OR "payrollYear" IS NULL
       OR "payrollYear" < 2000
    ORDER BY "id"
  `);

  const duplicateGroups = duplicateRows.rows.map((row: any) => ({
    companyId: Number(row.companyId),
    payrollMonth: Number(row.payrollMonth),
    payrollYear: Number(row.payrollYear),
    runIds: (row.runIds as number[]).map(Number)
  }));
  const invalidRunIds = invalidRows.rows.map((row: any) => Number(row.id));
  const invalidCompanyIds = Array.from(new Set(
    invalidRows.rows
      .map((row: any) => row.companyId)
      .filter((value: unknown) => value != null)
      .map((value: unknown) => Number(value))
  ));

  const result: PayrollPreflightResult = {
    passed: duplicateGroups.length === 0 && invalidRunIds.length === 0,
    duplicateGroups,
    invalidRunIds,
    invalidCompanyIds,
    duplicateCount: duplicateGroups.length,
    invalidCount: invalidRunIds.length
  };

  if (reportToConsole) {
    if (result.passed) {
      console.log('PASS: Payroll uniqueness preflight found no duplicate or invalid company-period runs.');
    } else {
      console.error(
        `FAIL: Payroll uniqueness preflight found ${result.duplicateCount} duplicate group(s) ` +
        `and ${result.invalidCount} invalid run(s).`
      );
      for (const group of duplicateGroups) {
        console.error(
          `Duplicate companyId=${group.companyId} period=${group.payrollMonth}/${group.payrollYear} runIds=${group.runIds.join(',')}`
        );
      }
    }
  }
  return result;
}

async function main(): Promise<void> {
  const client = new Client(createPostgresClientConfig(process.env));
  await client.connect();
  try {
    const result = await runPayrollUniquenessPreflight(client);
    process.exitCode = result.passed ? 0 : 1;
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error('Payroll uniqueness preflight failed:', error);
    process.exitCode = 1;
  });
}
