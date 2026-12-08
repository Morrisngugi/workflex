import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, Unique, Index, Check } from 'typeorm';
import { Company } from './Company';
import { Department } from './Department';

@Entity()
@Unique(['email', 'companyId']) // Email unique per company
@Index('UQ_user_single_system_admin', ['role'], { unique: true, where: `"role" = 'system_admin'` })
@Check(
  'CHK_user_role_company_scope',
  `("role" = 'system_admin' AND "companyId" IS NULL) OR ("role" <> 'system_admin' AND "companyId" IS NOT NULL)`
)
@Check(
  'CHK_user_system_admin_active',
  `"role" <> 'system_admin' OR "isActive" = true`
)
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column()
  email!: string; // Email unique per company, not globally

  @Column()
  password!: string;

  @Column({ default: 'employee' })
  role!: 'system_admin' | 'ceo' | 'managing_director' | 'cfo' | 'finance_manager' | 'hr_manager' | 'hr_officer' | 'accountant' | 'payroll_officer' | 'department_head' | 'employee';

  @Column({ nullable: true })
  name!: string;

  @Column({ nullable: true, unique: true })
  employeeNumber!: string;

  @Column({ nullable: true })
  phone!: string;

  @Column({ nullable: true })
  profileImageUrl!: string;

  // Identification Documents
  @Column({ nullable: true })
  nationalId!: string;

  @Column({ nullable: true })
  kraPin!: string;

  // Financial & Statutory Documents
  @Column({ nullable: true })
  nssfNumber!: string;

  @Column({ nullable: true })
  nhifNumber!: string;

  @Column({ nullable: true })
  bankAccountNumber!: string;

  @Column({ nullable: true })
  bankAccountName!: string;

  @Column({ nullable: true })
  bankName!: string;

  @Column({ nullable: true })
  bankBranchCode!: string; // Bank branch/sort code for payment processing

  @Column({ nullable: true })
  position!: string;

  @Column({ nullable: true })
  designation!: string; // Job title/designation for payslips

  @Column({ type: 'timestamp', nullable: true })
  dateOfJoining!: Date; // Date the employee joined the company

  // Salary Structure
  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  basicSalary?: number; // Base salary before allowances

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  grossSalary?: number; // Basic + Allowances

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  netSalary?: number; // Gross - Deductions

  @Column({ type: 'varchar', nullable: true })
  salaryType?: 'BASIC' | 'GROSS' | 'NET'; // Indicates which value was entered by HR

  @Column({ default: true })
  isTemporaryPassword!: boolean;

  @Column({ default: true })
  requirePasswordChange!: boolean;

  @Column({ type: 'varchar', length: 64, nullable: true, select: false })
  accountTokenHash?: string | null;

  @Column({ type: 'timestamp', nullable: true })
  accountTokenExpiresAt?: Date | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  accountTokenPurpose?: 'activation' | 'password_reset' | null;

  @Column({ default: false })
  forcePasswordChange!: boolean; // Set by HR forced password reset

  @Column({ default: 21 })
  annualLeaveBalance!: number;

  @Column({ default: 0 })
  annualLeaveTaken!: number;

  @Column({ default: 7 })
  sickLeaveBalance!: number;

  @Column({ default: 0 })
  sickLeaveTaken!: number;

  @ManyToOne(() => Company, company => company.users, { nullable: true })
  @JoinColumn({ name: 'companyId' })
  company?: Company;

  @Column({ nullable: true })
  companyId?: number;

  @ManyToOne(() => Department, { nullable: true, eager: true })
  @JoinColumn({ name: 'departmentId' })
  department?: Department;

  @Column({ nullable: true })
  departmentId?: number;

  @Column({ default: true })
  isActive!: boolean; // Soft delete: false = deactivated employee

  @Column({ default: true })
  isActivated!: boolean;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
