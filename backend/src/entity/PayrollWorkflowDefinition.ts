import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

export enum PayrollWorkflowLifecycleState {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

@Entity({ name: 'payroll_workflow_definition', synchronize: false })
@Unique('uq_payroll_workflow_definition_id_company', ['id', 'companyId'])
@Unique('uq_payroll_workflow_definition_version_scope', [
  'id',
  'companyId',
  'workflowId',
  'version',
])
export class PayrollWorkflowDefinition {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  workflowId!: number;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({ type: 'varchar', length: 12 })
  state!: PayrollWorkflowLifecycleState;

  @Column({ type: 'int', default: 1 })
  revision!: number;

  @Column({ type: 'int' })
  createdByUserId!: number;

  @Column({ type: 'int' })
  updatedByUserId!: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;

  @Column({ type: 'timestamp', nullable: true })
  activatedAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  archivedAt?: Date | null;
}
