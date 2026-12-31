import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

export enum PayrollWorkflowExecutionStageState {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  RETURNED = 'RETURNED',
}

@Entity({ name: 'payroll_workflow_execution_stage', synchronize: false })
@Unique('uq_payroll_workflow_execution_stage', ['executionId', 'snapshotStageOrder', 'cycleVersion'])
export class PayrollWorkflowExecutionStage {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @Column({ type: 'int' })
  executionId!: number;

  @Column({ type: 'int' })
  snapshotStageOrder!: number;

  @Column({ type: 'int' })
  cycleVersion!: number;

  @Column({ type: 'int' })
  stageVersion!: number;

  @Column({ type: 'varchar', length: 20 })
  state!: PayrollWorkflowExecutionStageState;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'timestamp' })
  updatedAt!: Date;
}
