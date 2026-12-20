import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
  Unique,
  Check,
} from 'typeorm';
import { Company } from './Company';
import { User } from './User';

// Forward declarations for circular dependency avoidance
import type { PayrollItem } from './PayrollItem';
import type { PayrollApproval } from './PayrollApproval';
import type { PayrollRunEmployeeOutcome } from './PayrollRunEmployeeOutcome';

export enum PayrollGenerationStatus {
  GENERATING = 'GENERATING',
  INCOMPLETE = 'INCOMPLETE',
  COMPLETE = 'COMPLETE',
  FAILED = 'FAILED',
}

export enum PayrollRunStatus {
  DRAFT = 'DRAFT',
  PENDING_HR_REVIEW = 'PENDING_HR_REVIEW',
  PENDING_CEO_APPROVAL = 'PENDING_CEO_APPROVAL',
  PENDING_FINANCE_APPROVAL = 'PENDING_FINANCE_APPROVAL',
  APPROVED = 'APPROVED',
  PROCESSING_PAYMENT = 'PROCESSING_PAYMENT',
  PAID = 'PAID',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

@Entity('payroll_run')
@Unique('uq_payroll_run_company_period', ['companyId', 'payrollMonth', 'payrollYear'])
@Check(
  'ck_payroll_run_generation_status',
  `"generationStatus" IN ('GENERATING', 'INCOMPLETE', 'COMPLETE', 'FAILED')`
)
@Check(
  'ck_payroll_run_generation_counts',
  `"expectedEmployeeCount" >= 0 AND "completedEmployeeCount" >= 0 AND "failedEmployeeCount" >= 0 AND "completedEmployeeCount" + "failedEmployeeCount" <= "expectedEmployeeCount"`
)
export class PayrollRun {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Company, { onDelete: 'CASCADE' })
  @JoinColumn()
  company!: Company;

  @Column()
  companyId!: number;

  // Pay period identification
  @Column()
  payrollMonth!: number; // 1-12

  @Column()
  payrollYear!: number; // e.g., 2026

  @Column({ type: 'date' })
  payPeriodStart!: Date;

  @Column({ type: 'date' })
  payPeriodEnd!: Date;

  // Status tracking
  @Column({
    type: 'enum',
    enum: PayrollRunStatus,
    default: PayrollRunStatus.DRAFT,
  })
  status!: PayrollRunStatus;

  // User tracking
  @ManyToOne(() => User)
  @JoinColumn()
  generatedBy!: User;

  @Column()
  generatedById!: number;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn()
  approvedByCEO?: User;

  @Column({ nullable: true })
  approvedByCEOId?: number;

  @Column({ type: 'timestamp', nullable: true })
  approvedByCEOAt?: Date;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn()
  approvedByFinance?: User;

  @Column({ nullable: true })
  approvedByFinanceId?: number;

  @Column({ type: 'timestamp', nullable: true })
  approvedByFinanceAt?: Date;

  // Financial totals
  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalBasicSalary!: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalGross!: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalNet!: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalAllowances!: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalDeductions!: number;

  @Column({ type: 'decimal', precision: 15, scale: 2, default: 0 })
  totalEmployerContributions!: number;

  // Employee count
  @Column({ default: 0 })
  employeeCount!: number;

  @Column({ type: 'varchar', length: 20, default: PayrollGenerationStatus.COMPLETE })
  generationStatus!: PayrollGenerationStatus;

  @Column({ type: 'int', default: 0 })
  expectedEmployeeCount!: number;

  @Column({ type: 'int', default: 0 })
  completedEmployeeCount!: number;

  @Column({ type: 'int', default: 0 })
  failedEmployeeCount!: number;

  @Column({ default: false })
  usesAttendance!: boolean;

  @Column({ type: 'timestamp', nullable: true })
  generationStartedAt?: Date;

  @Column({ type: 'timestamp', nullable: true })
  generationCompletedAt?: Date;

  // Payment tracking
  @Column({ nullable: true })
  csvFilePath?: string;

  @Column({ nullable: true })
  bankPaymentReference?: string;

  @Column({ type: 'timestamp', nullable: true })
  paidAt?: Date;

  // Additional info
  @Column({ default: 'KES' })
  currency!: string;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @Column({ type: 'text', nullable: true })
  rejectionReason?: string;

  // Relations
  @OneToMany('PayrollItem', 'payrollRun')
  payrollItems!: PayrollItem[];

  @OneToMany('PayrollApproval', 'payrollRun')
  approvals!: PayrollApproval[];

  @OneToMany('PayrollRunEmployeeOutcome', 'payrollRun')
  employeeOutcomes!: PayrollRunEmployeeOutcome[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
