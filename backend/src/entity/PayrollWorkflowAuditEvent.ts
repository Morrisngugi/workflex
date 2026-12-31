import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type PayrollWorkflowAuditEventType =
  | 'CREATED'
  | 'DRAFT_UPDATED'
  | 'ACTIVATED'
  | 'ARCHIVED';

@Entity({ name: 'payroll_workflow_audit_event', synchronize: false })
export class PayrollWorkflowAuditEvent {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  workflowId!: number;

  @Column({ type: 'int' })
  definitionId!: number;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'int' })
  revision!: number;

  @Column({ type: 'int' })
  actorUserId!: number;

  @Column({ type: 'varchar', length: 20 })
  eventType!: PayrollWorkflowAuditEventType;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}
