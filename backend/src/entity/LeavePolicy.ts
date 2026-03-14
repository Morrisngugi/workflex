import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Company } from './Company';

@Entity()
export class LeavePolicy {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => Company, company => company.leavePolicies, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId' })
  company!: Company;

  @Column({ type: 'int' })
  companyId!: number;

  @Column()
  leaveType!: string; // e.g. "Annual Leave", "Sick Leave", "Maternity Leave", "Bereavement Leave"

  @Column({ type: 'int' })
  daysPerYear!: number;

  @Column({ nullable: true })
  description!: string;

  @Column({ default: true })
  isActive!: boolean;

  @Column({ default: 'calendar_year' }) // 'calendar_year', 'financial_year', 'rolling_year'
  accrualPeriod!: string;

  @Column({ default: false })
  isCarryoverAllowed!: boolean; // Can unused days be carried over?

  @Column({ default: 0 })
  maxCarryoverDays!: number; // Max days that can be carried over

  @Column({ default: false })
  requiresApproval!: boolean; // Must HR approve?

  @Column({ default: false })
  canRequestPartial!: boolean; // Can request in half-days?

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
