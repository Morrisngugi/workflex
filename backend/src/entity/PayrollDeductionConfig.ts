import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { Company } from './Company';
import { DeductionTier } from './DeductionTier';

export enum DeductionType {
  PAYE = 'PAYE',
  HOUSING_LEVY = 'HOUSING_LEVY',
  SHIF = 'SHIF',
  NSSF = 'NSSF',
}

export enum DeductionCalculationType {
  FIXED = 'FIXED', // Fixed amount
  PERCENTAGE = 'PERCENTAGE', // Percentage of gross salary
  TIERED = 'TIERED', // Tiered calculation (PAYE, NSSF)
}

export enum AppliedTo {
  EMPLOYEE = 'EMPLOYEE',
  EMPLOYER = 'EMPLOYER',
  BOTH = 'BOTH',
}

@Entity()
export class PayrollDeductionConfig {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'enum', enum: DeductionType })
  deductionType!: DeductionType;

  @Column()
  name!: string; // e.g., "PAYE Tax", "Housing Levy"

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ type: 'enum', enum: DeductionCalculationType })
  calculationType!: DeductionCalculationType;

  @Column({ type: 'enum', enum: AppliedTo })
  appliedTo!: AppliedTo;

  // For PERCENTAGE and FIXED types
  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  rate?: number; // For percentage, value like 2.75 for SHIF

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  fixedAmount?: number; // For fixed amount deductions

  // For percentage type - max deduction cap
  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  maximumDeduction?: number;

  @Column({ default: true })
  isActive!: boolean;

  @Column({ nullable: true })
  remittedTo?: string; // e.g., "KRA", "NSSF", "SHIF"

  @Column({ nullable: true })
  remittanceDeadline?: string; // e.g., "9th of following month"

  // Company-specific override
  @ManyToOne(() => Company)
  @JoinColumn()
  company?: Company;

  @Column({ nullable: true })
  companyId?: number;

  @OneToMany(() => DeductionTier, tier => tier.deductionConfig, { cascade: true, eager: true })
  tiers?: DeductionTier[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
