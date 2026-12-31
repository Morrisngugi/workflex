import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity({ name: 'payroll_run_workflow_snapshot_assignee', synchronize: false })
@Unique('uq_payroll_run_workflow_snapshot_assignee', [
  'companyId',
  'payrollRunId',
  'stageOrder',
  'userId',
])
export class PayrollRunWorkflowSnapshotAssignee {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  payrollRunId!: number;

  @Column({ type: 'int' })
  stageOrder!: number;

  @Column({ type: 'int' })
  userId!: number;

  @Column({ type: 'varchar', length: 120, nullable: true })
  displayName?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  employeeNumber?: string | null;
}
