import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { PayrollRunEmployeeOutcome } from './PayrollRunEmployeeOutcome';

@Entity('payroll_run_employee_outcome_attempt')
@Unique('uq_payroll_outcome_attempt_number', ['outcomeId', 'attemptNumber'])
@Check(
  'ck_payroll_outcome_attempt_status',
  `"status" IN ('PROCESSING', 'FAILED', 'COMPLETED')`
)
@Check(
  'ck_payroll_outcome_attempt_completion',
  `("status" = 'PROCESSING' AND "completedAt" IS NULL) OR ("status" IN ('FAILED', 'COMPLETED') AND "completedAt" IS NOT NULL)`
)
@Check(
  'ck_payroll_outcome_attempt_failure_category',
  `"failureCategory" IS NULL OR "failureCategory" IN ('MISSING_EMPLOYEE', 'MISSING_SALARY', 'AMBIGUOUS_SALARY', 'INVALID_CALCULATION', 'DATABASE_FAILURE', 'DATABASE_PERMANENT_FAILURE', 'CALCULATION_FAILURE', 'STALE_INPUTS', 'PROCESSING_INTERRUPTED')`
)
@Check(
  'ck_payroll_outcome_attempt_failure_details',
  `("status" = 'FAILED' AND "failureCategory" IS NOT NULL AND "diagnosticCode" IS NOT NULL AND "diagnosticMessage" IS NOT NULL) OR ("status" IN ('PROCESSING', 'COMPLETED') AND "failureCategory" IS NULL AND "diagnosticCode" IS NULL AND "diagnosticMessage" IS NULL)`
)
@Check(
  'ck_payroll_outcome_attempt_claim_generation',
  `"claimGeneration" >= 0`
)
export class PayrollRunEmployeeOutcomeAttempt {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => PayrollRunEmployeeOutcome, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'outcomeId' })
  outcome!: PayrollRunEmployeeOutcome;

  @Column({ type: 'int' })
  outcomeId!: number;

  @Column({ type: 'int' })
  attemptNumber!: number;

  @Column({ type: 'int' })
  claimGeneration!: number;

  @Column({ type: 'varchar', length: 20 })
  status!: 'PROCESSING' | 'FAILED' | 'COMPLETED';

  @Column({ type: 'varchar', length: 40, nullable: true })
  failureCategory?: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  diagnosticCode?: string | null;

  @Column({ type: 'varchar', length: 240, nullable: true })
  diagnosticMessage?: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  inputFingerprint?: string;

  @CreateDateColumn()
  startedAt!: Date;

  @Column({ type: 'timestamp', nullable: true })
  completedAt?: Date | null;
}
