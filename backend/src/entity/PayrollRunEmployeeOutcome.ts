import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { User } from './User';
import { PayrollRun } from './PayrollRun';
import { PayrollItem } from './PayrollItem';

export enum PayrollEmployeeOutcomeStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  FAILED = 'FAILED',
  COMPLETED = 'COMPLETED',
}

export enum PayrollEmployeeFailureCategory {
  MISSING_EMPLOYEE = 'MISSING_EMPLOYEE',
  MISSING_SALARY = 'MISSING_SALARY',
  AMBIGUOUS_SALARY = 'AMBIGUOUS_SALARY',
  INVALID_CALCULATION = 'INVALID_CALCULATION',
  DATABASE_FAILURE = 'DATABASE_FAILURE',
  DATABASE_PERMANENT_FAILURE = 'DATABASE_PERMANENT_FAILURE',
  CALCULATION_FAILURE = 'CALCULATION_FAILURE',
  STALE_INPUTS = 'STALE_INPUTS',
  PROCESSING_INTERRUPTED = 'PROCESSING_INTERRUPTED',
}

@Entity('payroll_run_employee_outcome')
@Unique('uq_payroll_outcome_run_employee', ['payrollRunId', 'employeeId'])
@Unique('uq_payroll_outcome_payroll_item', ['payrollItemId'])
@Index('IDX_payroll_outcome_run_status', ['payrollRunId', 'status'])
@Index('IDX_payroll_outcome_employee', ['employeeId'])
@Check(
  'ck_payroll_outcome_status',
  `"status" IN ('PENDING', 'PROCESSING', 'FAILED', 'COMPLETED')`
)
@Check(
  'ck_payroll_outcome_item_matches_status',
  `("status" = 'COMPLETED' AND "payrollItemId" IS NOT NULL) OR ("status" <> 'COMPLETED' AND "payrollItemId" IS NULL)`
)
@Check(
  'ck_payroll_outcome_failure_category',
  `"failureCategory" IS NULL OR "failureCategory" IN ('MISSING_EMPLOYEE', 'MISSING_SALARY', 'AMBIGUOUS_SALARY', 'INVALID_CALCULATION', 'DATABASE_FAILURE', 'DATABASE_PERMANENT_FAILURE', 'CALCULATION_FAILURE', 'STALE_INPUTS', 'PROCESSING_INTERRUPTED')`
)
@Check(
  'ck_payroll_outcome_failure_details',
  `("status" = 'FAILED' AND "failureCategory" IS NOT NULL AND "diagnosticCode" IS NOT NULL AND "diagnosticMessage" IS NOT NULL) OR ("status" <> 'FAILED' AND "failureCategory" IS NULL AND "diagnosticCode" IS NULL AND "diagnosticMessage" IS NULL)`
)
@Check(
  'ck_payroll_outcome_claim_generation',
  `"claimGeneration" >= 0`
)
export class PayrollRunEmployeeOutcome {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => PayrollRun, (run) => run.employeeOutcomes, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'payrollRunId' })
  payrollRun!: PayrollRun;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'employeeId' })
  employee!: User;

  @Column({ type: 'int' })
  employeeId!: number;

  @Column({ type: 'varchar', length: 20, default: PayrollEmployeeOutcomeStatus.PENDING })
  status!: PayrollEmployeeOutcomeStatus;

  @OneToOne(() => PayrollItem, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'payrollItemId' })
  payrollItem?: PayrollItem;

  @Column({ type: 'int', nullable: true })
  payrollItemId?: number | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  failureCategory?: PayrollEmployeeFailureCategory | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  diagnosticCode?: string | null;

  @Column({ type: 'varchar', length: 240, nullable: true })
  diagnosticMessage?: string | null;

  @Column({ type: 'int', default: 0 })
  retryCount!: number;

  @Column({ type: 'int', default: 0 })
  claimGeneration!: number;

  @Column({ type: 'timestamp', nullable: true })
  lastAttemptAt?: Date;

  @Column({ type: 'varchar', length: 64, nullable: true })
  initialInputFingerprint?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
