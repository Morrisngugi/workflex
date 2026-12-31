import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

@Entity({ name: 'payroll_run_employee_population', synchronize: false })
@Unique('uq_payroll_population_run_employee', ['payrollRunId', 'employeeId'])
@Unique('uq_payroll_population_snapshot_scope', ['payrollRunId', 'companyId', 'employeeId'])
@Index('idx_payroll_population_company_run', ['companyId', 'payrollRunId'])
@Index('idx_payroll_population_employee', ['companyId', 'employeeId'])
@Check('ck_payroll_population_eligibility_version', '"eligibilityVersion" > 0')
@Check('ck_payroll_population_reconciliation_version', '"reconciliationVersion" >= 0')
@Check('ck_payroll_population_reconciliation_timestamp', 'NOT "reconciliationRequired" OR "reconciliationRequiredAt" IS NOT NULL')
export class PayrollRunEmployeePopulation {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @Column({ type: 'int' })
  employeeId!: number;

  @Column({ type: 'int' })
  eligibilityHistoryId!: number;

  @Column({ type: 'int' })
  eligibilityVersion!: number;

  @Column({ type: 'timestamp' })
  frozenAt!: Date;

  @Column({ type: 'boolean', default: false })
  reconciliationRequired!: boolean;

  @Column({ type: 'int', default: 0 })
  reconciliationVersion!: number;

  @Column({ type: 'timestamp', nullable: true })
  reconciliationRequiredAt?: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}
