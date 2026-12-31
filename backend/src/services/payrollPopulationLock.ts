import { EntityManager, getConnection } from 'typeorm';

const PAYROLL_POPULATION_LOCK_NAMESPACE = 1464288345;
type PayrollPopulationIsolationLevel =
  | 'READ UNCOMMITTED'
  | 'READ COMMITTED'
  | 'REPEATABLE READ'
  | 'SERIALIZABLE';

export async function withPayrollPopulationLock<T>(
  companyId: number,
  isolationLevel: PayrollPopulationIsolationLevel,
  operation: (manager: EntityManager) => Promise<T>,
): Promise<T> {
  const queryRunner = getConnection().createQueryRunner();
  await queryRunner.connect();
  let lockAcquired = false;
  try {
    await queryRunner.query(
      'SELECT pg_advisory_lock($1, $2)',
      [PAYROLL_POPULATION_LOCK_NAMESPACE, companyId],
    );
    lockAcquired = true;
    await queryRunner.startTransaction(isolationLevel);
    try {
      const result = await operation(queryRunner.manager);
      await queryRunner.commitTransaction();
      return result;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    }
  } finally {
    if (lockAcquired) {
      await queryRunner.query(
        'SELECT pg_advisory_unlock($1, $2)',
        [PAYROLL_POPULATION_LOCK_NAMESPACE, companyId],
      );
    }
    await queryRunner.release();
  }
}
