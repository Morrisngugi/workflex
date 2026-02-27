import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PayrollRun } from './PayrollRun';
import { User } from './User';
import { Company } from './Company';

export interface AllowanceBreakdownItem {
  allowanceType: string;
  amount: number;
  customAllowanceName?: string;
  description?: string;
}

export interface DeductionBreakdownItem {
  name: string;
  type: string;
  amount: number;
  employeeAmount?: number;
  employerAmount?: number;
  appliedTo?: string;
  rate?: number;
}

export enum PayrollItemStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  PAID = 'PAID',
  ON_HOLD = 'ON_HOLD',
}

@Entity('payroll_item')
export class PayrollItem {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => PayrollRun, (run) => run.payrollItems, { onDelete: 'CASCADE' })
  @JoinColumn()
  payrollRun!: PayrollRun;

  @Column()
  payrollRunId!: number;

  @ManyToOne(() => User)
  @JoinColumn()
  employee!: User;

  @Column()
  employeeId!: number;

  @ManyToOne(() => Company)
  @JoinColumn()
  company!: Company;

  @Column()
  companyId!: number;

  // Employee data snapshot (frozen at generation time)
  @Column()
  employeeName!: string;

  @Column({ nullable: true })
  employeeNumber?: string;

  @Column({ nullable: true })
  position?: string;

  @Column({ nullable: true })
  department?: string;

  @Column({ nullable: true })
  bankName?: string;

  @Column({ nullable: true })
  bankAccountNumber?: string;

  @Column({ nullable: true })
  bankAccountName?: string;

  // Salary breakdown
  @Column({ type: 'decimal', precision: 12, scale: 2 })
  basicSalary!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  grossSalary!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  netSalary!: number;

  // Allowances
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  totalAllowances!: number;

  @Column({ type: 'json', nullable: true })
  allowanceBreakdown?: AllowanceBreakdownItem[];

  // Deductions
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  totalDeductions!: number;

  @Column({ type: 'json', nullable: true })
  deductionBreakdown?: DeductionBreakdownItem[];

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  employerContributions!: number;

  // Attendance & Working Days
  @Column({ default: 0 })
  workingDaysInPeriod!: number;

  @Column({ default: 0 })
  daysPresent!: number;

  @Column({ default: 0 })
  daysAbsent!: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 0 })
  unpaidLeaveDays!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  proratedSalary?: number; // If salary was prorated due to absences

  // Additional deductions
  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  loanDeductions!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  advanceDeductions!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  otherDeductions!: number;

  @Column({ type: 'text', nullable: true })
  otherDeductionsDescription?: string;

  // Status
  @Column({
    type: 'enum',
    enum: PayrollItemStatus,
    default: PayrollItemStatus.PENDING,
  })
  status!: PayrollItemStatus;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
