import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Company } from './Company';

@Entity()
export class PayrollSetting {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Company)
  @JoinColumn()
  company!: Company;

  @Column()
  companyId!: number;

  // Basic Payroll Configuration
  @Column({ default: 'MONTHLY' })
  payPeriod!: string; // MONTHLY, BI_WEEKLY, WEEKLY

  @Column({ type: 'int', default: 25 })
  payDay!: number; // Day of month (1-31)

  @Column({ default: 'KES' })
  currency!: string;

  @Column({ default: '01-01' })
  taxYearStart!: string; // MM-DD format

  // PAYE Settings
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 2400 })
  payePersonalRelief!: number; // KES 2,400 per month

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 15 })
  payeInsuranceReliefRate!: number; // 15% of premium

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 5000 })
  payeInsuranceReliefCap!: number; // Max KES 5,000

  // NSSF Settings
  @Column({ type: 'decimal', precision: 10, scale: 2, default: 7000 })
  nssfLowerEarningsLimit!: number; // LEL: KES 7,000

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 72000 })
  nssfUpperEarningsLimit!: number; // UEL: KES 72,000 (2025)

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 6 })
  nssfEmployeeRate!: number; // 6%

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 6 })
  nssfEmployerRate!: number; // 6%

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 4320 })
  nssfMaxEmployeeDeduction!: number; // Max KES 4,320 (2025)

  @Column({ type: 'decimal', precision: 10, scale: 2, default: 4320 })
  nssfMaxEmployerDeduction!: number; // Max KES 4,320 (2025)

  // SHIF Settings
  @Column({ type: 'decimal', precision: 5, scale: 2, default: 2.75 })
  shifRate!: number; // 2.75%

  // Housing Levy Settings
  @Column({ type: 'decimal', precision: 5, scale: 2, default: 1.5 })
  housingLevyEmployeeRate!: number; // 1.5%

  @Column({ type: 'decimal', precision: 5, scale: 2, default: 1.5 })
  housingLevyEmployerRate!: number; // 1.5%

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
