import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

@Entity({ name: 'payroll_run_employee_population_reconciliation', synchronize: false })
@Unique('uq_payroll_population_reconciliation_version', [
  'companyId',
  'payrollRunId',
  'employeeId',
  'reconciliationVersion',
])
@Unique('uq_payroll_population_reconciliation_idempotency', [
  'companyId',
  'payrollRunId',
  'employeeId',
  'idempotencyKey',
])
@Index('idx_payroll_population_reconciliation_run', ['companyId', 'payrollRunId'])
@Check('ck_payroll_population_reconciliation_action', `"action" = 'CONFIRM_FROZEN_INCLUSION'`)
@Check('ck_payroll_population_reconciliation_version_positive', '"reconciliationVersion" > 0')
export class PayrollRunEmployeePopulationReconciliation {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @Column({ type: 'int' })
  employeeId!: number;

  @Column({ type: 'int' })
  reconciliationVersion!: number;

  @Column({ type: 'varchar', length: 40 })
  action!: 'CONFIRM_FROZEN_INCLUSION';

  @Column({ type: 'int' })
  actorUserId!: number;

  @Column({ type: 'text' })
  reason!: string;

  @Column({ type: 'varchar', length: 120 })
  idempotencyKey!: string;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}
