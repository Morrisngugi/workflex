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
@Check(
  'ck_payroll_outcome_archive_claim_generations',
  `jsonb_typeof("outcomeData"->'claimGeneration') = 'number' AND ("outcomeData"->>'claimGeneration')::numeric >= 0 AND jsonb_array_length("attemptsData") = jsonb_array_length(jsonb_path_query_array("attemptsData", '$[*] ? (@.claimGeneration.type() == "number" && @.claimGeneration >= 0)'))`
)
@Check(
  'ck_payroll_outcome_archive_snapshot_shapes',
  `("runData" IS NULL OR jsonb_typeof("runData") = 'object') AND ("itemData" IS NULL OR jsonb_typeof("itemData") = 'array')`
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

  @Column({ type: 'jsonb', nullable: true })
  runData?: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  itemData?: Record<string, unknown>[] | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  calculationRulesVersion?: string | null;

  @CreateDateColumn()
  archivedAt!: Date;
}
