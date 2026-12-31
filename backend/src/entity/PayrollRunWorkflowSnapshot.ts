import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity({ name: 'payroll_run_workflow_snapshot', synchronize: false })
@Unique('uq_payroll_run_workflow_snapshot_run', ['payrollRunId'])
@Unique('uq_payroll_run_workflow_snapshot_scope', ['companyId', 'payrollRunId'])
export class PayrollRunWorkflowSnapshot {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @Column({ type: 'int' })
  workflowId!: number;

  @Column({ type: 'int' })
  workflowDefinitionId!: number;

  @Column({ type: 'int' })
  workflowVersion!: number;

  @Column({ type: 'varchar', length: 120 })
  workflowName!: string;

  @Column({ type: 'text', nullable: true })
  workflowDescription?: string | null;

  @Column({ type: 'int' })
  capturedByUserId!: number;

  @CreateDateColumn({ type: 'timestamp' })
  capturedAt!: Date;
}
