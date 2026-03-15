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

export enum AllowanceType {
  HOUSE = 'HOUSE',
  TRANSPORT = 'TRANSPORT',
  MEDICAL = 'MEDICAL',
  LEAVE = 'LEAVE',
  LUNCH = 'LUNCH',
  AIRTIME = 'AIRTIME',
  RISK = 'RISK',
  ACTING = 'ACTING',
  HARDSHIP = 'HARDSHIP',
  OVERTIME = 'OVERTIME',
  COMMUTER = 'COMMUTER',
  ENTERTAINMENT = 'ENTERTAINMENT',
  UTILITY = 'UTILITY',
  FUEL = 'FUEL',
  CAR = 'CAR',
  TRAVEL = 'TRAVEL',
  EDUCATION = 'EDUCATION',
  RESPONSIBILITY = 'RESPONSIBILITY',
  OTHER = 'OTHER',
}

@Entity('employee_allowance')
export class EmployeeAllowance {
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

  @Column({
    type: 'enum',
    enum: AllowanceType,
  })
  allowanceType!: AllowanceType;

  @Column({ type: 'varchar', length: 255, nullable: true })
  customAllowanceName?: string; // For "OTHER" type

  @Column({ type: 'decimal', precision: 10, scale: 2 })
  amount!: number;

  @Column({ default: true })
  isActive!: boolean;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
