import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PayrollRun } from './PayrollRun';
import { User } from './User';

export enum PayrollApprovalLevel {
  HR_REVIEW = 'HR_REVIEW',
  CEO = 'CEO',
  MANAGING_DIRECTOR = 'MANAGING_DIRECTOR',
  CFO = 'CFO',
  FINANCE_MANAGER = 'FINANCE_MANAGER',
}

export enum PayrollApprovalAction {
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  SENT_BACK = 'SENT_BACK',
  CANCELLED = 'CANCELLED',
}

@Entity('payroll_approval')
export class PayrollApproval {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => PayrollRun, (run) => run.approvals, { onDelete: 'CASCADE' })
  @JoinColumn()
  payrollRun!: PayrollRun;

  @Column()
  payrollRunId!: number;

  @ManyToOne(() => User)
  @JoinColumn()
  approver!: User;

  @Column()
  approverId!: number;

  @Column()
  approverName!: string; // Snapshot of approver name

  @Column()
  approverRole!: string; // Role at time of approval

  @Column({
    type: 'enum',
    enum: PayrollApprovalLevel,
  })
  approvalLevel!: PayrollApprovalLevel;

  @Column({
    type: 'enum',
    enum: PayrollApprovalAction,
  })
  action!: PayrollApprovalAction;

  @Column({ type: 'text', nullable: true })
  comments?: string;

  @Column({ type: 'text', nullable: true })
  rejectionReason?: string;

  // Audit information
  @Column({ nullable: true })
  ipAddress?: string;

  @Column({ nullable: true })
  userAgent?: string;

  @CreateDateColumn()
  createdAt!: Date;
}
