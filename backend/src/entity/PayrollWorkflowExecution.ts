import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

export enum PayrollWorkflowExecutionState {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  RETURNED = 'RETURNED',
}

@Entity({ name: 'payroll_workflow_execution', synchronize: false })
@Unique('uq_payroll_workflow_execution_run', ['payrollRunId'])
@Unique('uq_payroll_workflow_execution_scope', ['companyId', 'payrollRunId'])
export class PayrollWorkflowExecution {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @Column({ type: 'int' })
  snapshotId!: number;

  @Column({ type: 'varchar', length: 20 })
  state!: PayrollWorkflowExecutionState;

  @Column({ type: 'int', nullable: true })
  currentStageOrder!: number | null;

  @Column({ type: 'int', default: 1 })
  cycleVersion!: number;

  @Column({ type: 'int', default: 1 })
  stageVersion!: number;

  @Column({ type: 'int' })
  openedByUserId!: number;

  @CreateDateColumn({ type: 'timestamp' })
  openedAt!: Date;

  @Column({ type: 'timestamp' })
  updatedAt!: Date;
}
