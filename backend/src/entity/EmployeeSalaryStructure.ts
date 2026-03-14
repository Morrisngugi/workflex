import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './User';
import { Company } from './Company';

export interface AllowanceItem {
  allowanceType: string;
  amount: number;
  customAllowanceName?: string;
}

export interface DeductionBreakdownItem {
  name: string;
  amount: number;
  employeeAmount?: number;
  employerAmount?: number;
  rate?: number;
}

@Entity('employee_salary_structure')
export class EmployeeSalaryStructure {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn()
  employee!: User;

  @Column({ type: 'int' })
  employeeId!: number;

  @ManyToOne(() => Company, { onDelete: 'CASCADE' })
  @JoinColumn()
  company!: Company;

  @Column({ type: 'int' })
  companyId!: number;

  // Salary amounts
  @Column({ type: 'decimal', precision: 10, scale: 2 })
  basicSalary!: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  grossSalary!: number;

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  netSalary!: number;

  // What the HR entered (BASIC, GROSS, or NET)
  @Column({ type: 'varchar', length: 10 })
  salaryType!: 'BASIC' | 'GROSS' | 'NET';

  // Allowances
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  totalAllowances!: number;

  @Column({ type: 'json', nullable: true })
  allowanceBreakdown?: AllowanceItem[];

  // Deductions
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 0 })
  totalDeductions!: number;

  @Column({ type: 'json', nullable: true })
  deductionBreakdown?: DeductionBreakdownItem[];

  // When this salary structure becomes effective
  @Column({ type: 'date', nullable: true })
  effectiveFrom?: Date;

  // Whether this is the current active salary structure
  @Column({ default: true })
  isActive!: boolean;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
