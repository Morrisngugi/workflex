import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

@Entity('payroll_run_employee_outcome_archive')
@Unique('uq_payroll_outcome_archive_source', ['sourceOutcomeId'])
@Index('IDX_payroll_outcome_archive_company_run', ['companyId', 'payrollRunId'])
@Check(
  'ck_payroll_outcome_archive_json_shapes',
  `jsonb_typeof("outcomeData") = 'object' AND jsonb_typeof("attemptsData") = 'array'`
)
export class PayrollRunEmployeeOutcomeArchive {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  sourceOutcomeId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  employeeId!: number;

  @Column({ type: 'jsonb' })
  outcomeData!: Record<string, unknown>;

  @Column({ type: 'jsonb' })
  attemptsData!: Record<string, unknown>[];

  @CreateDateColumn()
  archivedAt!: Date;
}
