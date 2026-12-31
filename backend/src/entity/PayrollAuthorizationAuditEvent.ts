import { CreateDateColumn, Entity, PrimaryGeneratedColumn, Column } from 'typeorm';
import { PayrollPermission } from './PayrollPermissionGrant';

export enum PayrollAuthorizationAuditEventType {
  PERMISSION_GRANTED = 'PERMISSION_GRANTED',
  PERMISSION_REVOKED = 'PERMISSION_REVOKED',
  AUTHORITY_BOOTSTRAPPED = 'AUTHORITY_BOOTSTRAPPED',
}

@Entity({ name: 'company_payroll_authorization_audit_event', synchronize: false })
export class PayrollAuthorizationAuditEvent {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  actorUserId!: number;

  @Column({ type: 'int' })
  subjectUserId!: number;

  @Column({ type: 'varchar', length: 40 })
  eventType!: PayrollAuthorizationAuditEventType;

  @Column({ type: 'int', nullable: true })
  grantId?: number | null;

  @Column({ type: 'int', nullable: true })
  bootstrapId?: number | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  permission?: PayrollPermission | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  reason?: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;
}
