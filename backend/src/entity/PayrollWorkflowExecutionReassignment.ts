import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity({ name: 'payroll_workflow_execution_reassignment', synchronize: false })
@Unique('uq_payroll_workflow_reassignment_idempotency', ['companyId', 'payrollRunId', 'idempotencyKey'])
export class PayrollWorkflowExecutionReassignment {
  @PrimaryGeneratedColumn()
  id!: number;
  @Column({ type: 'int' }) companyId!: number;
  @Column({ type: 'int' }) payrollRunId!: number;
  @Column({ type: 'int' }) executionId!: number;
  @Column({ type: 'int' }) snapshotStageOrder!: number;
  @Column({ type: 'int' }) cycleVersion!: number;
  @Column({ type: 'int' }) oldAssigneeUserId!: number;
  @Column({ type: 'int' }) newAssigneeUserId!: number;
  @Column({ type: 'int' }) actorUserId!: number;
  @Column({ type: 'text' }) reason!: string;
  @Column({ type: 'varchar', length: 180 }) idempotencyKey!: string;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
}
