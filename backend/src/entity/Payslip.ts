import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './User';
import { Company } from './Company';
import { PayrollRun } from './PayrollRun';

export enum PayslipStatus {
  DRAFT = 'DRAFT',
  PROCESSED = 'PROCESSED',
  PAID = 'PAID',
}

@Entity()
export class Payslip {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User)
  @JoinColumn()
  employee!: User;

  @Column({ type: 'int' })
  employeeId!: number;

  @ManyToOne(() => Company)
  @JoinColumn()
  company!: Company;

  @Column({ type: 'int' })
  companyId!: number;

  @ManyToOne(() => PayrollRun, { nullable: true })
  @JoinColumn()
  payrollRun?: PayrollRun;

  @Column({ type: 'int', nullable: true })
  payrollRunId?: number;

  @Column({ type: 'timestamp' })
  payPeriodStart!: Date;

  @Column({ type: 'timestamp' })
  payPeriodEnd!: Date;

  // Salary breakdown
  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true })
  basicSalary?: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  grossSalary!: number;

  // Allowances breakdown stored as JSON
  @Column({ type: 'json', nullable: true })
  allowances?: {
    allowanceType: string;
    amount: number;
    customAllowanceName?: string;
  }[];

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  totalAllowances!: number;

  // Deductions breakdown stored as JSON
  @Column({ type: 'json' })
  deductions!: {
    name: string;
    type: string;
    amount: number;
    appliedTo: string;
  }[];

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  totalDeductions!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  netSalary!: number;

  @Column({ type: 'decimal', precision: 12, scale: 2, default: 0 })
  employerContributions!: number;

  @Column({ type: 'enum', enum: PayslipStatus, default: PayslipStatus.PROCESSED })
  status!: PayslipStatus;

  @Column({ nullable: true })
  pdfPath?: string; // Path to the generated PDF file

  @Column({ nullable: true })
  pdfPassword?: string; // Password to open the PDF file

  @Column({ nullable: true })
  notes?: string;

  @ManyToOne(() => User)
  @JoinColumn()
  processedBy!: User;

  @Column()
  processedById!: number;

  @CreateDateColumn()
  createdAt!: Date;
}
