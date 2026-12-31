import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'payroll_workflow_execution_audit', synchronize: false })
export class PayrollWorkflowExecutionAudit {
  @PrimaryGeneratedColumn()
  id!: number;
  @Column({ type: 'int' }) companyId!: number;
  @Column({ type: 'int' }) payrollRunId!: number;
  @Column({ type: 'int' }) executionId!: number;
  @Column({ type: 'int', nullable: true }) actorUserId!: number | null;
  @Column({ type: 'varchar', length: 40 }) action!: string;
  @Column({ type: 'text', nullable: true }) reason!: string | null;
  @Column({ type: 'int' }) cycleVersion!: number;
  @Column({ type: 'int' }) stageVersion!: number;
  @Column({ type: 'int', nullable: true }) stageOrder!: number | null;
  @CreateDateColumn({ type: 'timestamp' }) createdAt!: Date;
}
