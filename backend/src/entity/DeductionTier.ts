import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PayrollDeductionConfig } from './PayrollDeductionConfig';

@Entity()
export class DeductionTier {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => PayrollDeductionConfig, config => config.tiers, { onDelete: 'CASCADE' })
  @JoinColumn()
  deductionConfig!: PayrollDeductionConfig;

  @Column({ type: 'int' })
  deductionConfigId!: number;

  @Column()
  tierName!: string; // e.g., "Tier I", "Up to 24,000"

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  minAmount!: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  maxAmount?: number; // null means no upper limit

  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  rate?: number; // Percentage rate (e.g., 10 for 10%)

  @Column({ type: 'decimal', precision: 10, scale: 2, nullable: true })
  fixedAmount?: number; // Fixed deduction for this tier

  @Column({ type: 'integer', default: 0 })
  order!: number; // Order of tier processing

  @Column({ default: true })
  isActive!: boolean;
}
