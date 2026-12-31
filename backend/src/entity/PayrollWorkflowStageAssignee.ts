import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity({ name: 'payroll_workflow_stage_assignee', synchronize: false })
@Unique('uq_payroll_workflow_stage_assignee', [
  'companyId',
  'definitionId',
  'stageId',
  'userId',
])
export class PayrollWorkflowStageAssignee {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  definitionId!: number;

  @Column({ type: 'int' })
  stageId!: number;

  @Column({ type: 'int' })
  userId!: number;

  @CreateDateColumn({ type: 'timestamp' })
  configuredAt!: Date;
}
