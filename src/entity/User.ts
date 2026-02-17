import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Company } from './Company';
import { Department } from './Department';

@Entity()
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true })
  email!: string;

  @Column()
  password!: string;

  @Column({ default: 'employee' })
  role!: 'system_admin' | 'hr_manager' | 'employee';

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
  position!: string;

  @Column({ nullable: true })
  department!: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  grossSalary?: number;

  @Column({ default: true })
  isTemporaryPassword!: boolean;

  @Column({ default: true })
  requirePasswordChange!: boolean;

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

  @ManyToOne(() => Department, department => department.employees, { nullable: true })
  @JoinColumn({ name: 'departmentId' })
  departmentEntity?: Department;

  @Column({ nullable: true })
  departmentId?: number;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
