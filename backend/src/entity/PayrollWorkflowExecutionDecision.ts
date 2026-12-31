import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

export enum PayrollWorkflowDecisionType {
  APPROVE = 'APPROVE',
  REJECT = 'REJECT',
  RETURN_FOR_CORRECTION = 'RETURN_FOR_CORRECTION',
}

@Entity({ name: 'payroll_workflow_execution_decision', synchronize: false })
@Unique('uq_payroll_workflow_decision_idempotency', ['companyId', 'payrollRunId', 'idempotencyKey'])
@Unique('uq_payroll_workflow_decision_actor_stage', ['executionId', 'snapshotStageOrder', 'cycleVersion', 'actorUserId'])
export class PayrollWorkflowExecutionDecision {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' }) companyId!: number;
  @Column({ type: 'int' }) payrollRunId!: number;
  @Column({ type: 'int' }) executionId!: number;
  @Column({ type: 'int' }) snapshotStageOrder!: number;
  @Column({ type: 'int' }) cycleVersion!: number;
  @Column({ type: 'int' }) stageVersion!: number;
  @Column({ type: 'int' }) actorUserId!: number;
  @Column({ type: 'varchar', length: 24 }) decision!: PayrollWorkflowDecisionType;
  @Column({ type: 'text', nullable: true }) reason!: string | null;
  @Column({ type: 'text', nullable: true }) comment!: string | null;
  @Column({ type: 'varchar', length: 180 }) idempotencyKey!: string;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
}
