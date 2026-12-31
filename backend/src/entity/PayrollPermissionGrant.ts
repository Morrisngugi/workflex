import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export enum PayrollPermission {
  MANAGE_PAYROLL_AUTHORIZATION = 'MANAGE_PAYROLL_AUTHORIZATION',
  VIEW_PAYROLL = 'VIEW_PAYROLL',
  MANAGE_PAYROLL_ELIGIBILITY = 'MANAGE_PAYROLL_ELIGIBILITY',
  MANAGE_PAYROLL_WORKFLOW = 'MANAGE_PAYROLL_WORKFLOW',
  PAYROLL_PREPARE = 'PAYROLL_PREPARE',
  PAYROLL_REVIEW = 'PAYROLL_REVIEW',
  PAYROLL_APPROVE = 'PAYROLL_APPROVE',
  PAYROLL_FINANCIAL_APPROVAL = 'PAYROLL_FINANCIAL_APPROVAL',
  PAYMENT_PROCESS = 'PAYMENT_PROCESS',
  PAYMENT_CONFIRM = 'PAYMENT_CONFIRM',
}

@Entity({ name: 'company_payroll_permission_grant', synchronize: false })
export class PayrollPermissionGrant {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'int' })
  companyId!: number;

  @Column({ type: 'int' })
  userId!: number;

  @Column({ type: 'varchar', length: 60 })
  permission!: PayrollPermission;

  @Column({ type: 'int' })
  grantedByUserId!: number;

  @Column({ type: 'varchar', length: 180 })
  idempotencyKey!: string;

  @Column({ type: 'varchar', length: 200 })
  grantReason!: string;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @Column({ type: 'int', nullable: true })
  bootstrapId?: number | null;

  @CreateDateColumn({ type: 'timestamp' })
  grantedAt!: Date;

  @Column({ type: 'timestamp', nullable: true })
  revokedAt?: Date | null;

  @Column({ type: 'int', nullable: true })
  revokedByUserId?: number | null;

  @Column({ type: 'varchar', length: 180, nullable: true })
  revocationIdempotencyKey?: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  revocationReason?: string | null;
}
