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

  @Column()
  employeeId!: number;

  @ManyToOne(() => Company)
  @JoinColumn()
  company!: Company;

  @Column()
  companyId!: number;

  @Column()
  payPeriodStart!: Date;

  @Column()
  payPeriodEnd!: Date;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  grossSalary!: number;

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
  notes?: string;

  @ManyToOne(() => User)
  @JoinColumn()
  processedBy!: User;

  @Column()
  processedById!: number;

  @CreateDateColumn()
  createdAt!: Date;
}
