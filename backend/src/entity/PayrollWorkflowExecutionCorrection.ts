import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity({ name: 'payroll_workflow_execution_correction', synchronize: false })
@Unique('uq_payroll_workflow_correction_idempotency', ['companyId', 'payrollRunId', 'idempotencyKey'])
export class PayrollWorkflowExecutionCorrection {
  @PrimaryGeneratedColumn()
  id!: number;
  @Column({ type: 'int' }) companyId!: number;
  @Column({ type: 'int' }) payrollRunId!: number;
  @Column({ type: 'int' }) executionId!: number;
  @Column({ type: 'int' }) fromCycleVersion!: number;
  @Column({ type: 'int' }) toCycleVersion!: number;
  @Column({ type: 'int' }) actorUserId!: number;
  @Column({ type: 'text' }) reason!: string;
  @Column({ type: 'varchar', length: 180 }) idempotencyKey!: string;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
}
