import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { User } from './User';
import { LeavePolicy } from './LeavePolicy';

@Entity()
export class Company {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true })
  name!: string;

  @Column({ nullable: true, unique: true })
  kraPin?: string;

  @Column({ nullable: true, unique: true })
  email?: string;

  @Column({ nullable: true, unique: true })
  phone?: string;

  @Column({ nullable: true })
  address?: string;

  @Column({ nullable: true })
  city?: string;

  @Column({ nullable: true })
  postalCode?: string;

  @Column({ nullable: true })
  registrationNumber?: string;

  @Column({ nullable: true })
  industry?: string;

  @Column({ nullable: true })
  website?: string;

  @Column({ nullable: true })
  businessType?: string;

  @Column({ nullable: true })
  incorporationDate?: Date;

  @Column({ nullable: true })
  numberOfEmployees?: number;

  @Column({ nullable: true })
  logo?: string;

  @Column({ default: true })
  isActive!: boolean;

  @Column('simple-array', { default: 'Monday,Tuesday,Wednesday,Thursday,Friday' })
  workingDays!: string[];

  @Column('simple-json', { nullable: true })
  workingHours?: {
    monday?: { start?: string; end?: string; start2?: string; end2?: string; enabled?: boolean };
    tuesday?: { start?: string; end?: string; start2?: string; end2?: string; enabled?: boolean };
    wednesday?: { start?: string; end?: string; start2?: string; end2?: string; enabled?: boolean };
    thursday?: { start?: string; end?: string; start2?: string; end2?: string; enabled?: boolean };
    friday?: { start?: string; end?: string; start2?: string; end2?: string; enabled?: boolean };
    saturday?: { start?: string; end?: string; start2?: string; end2?: string; enabled?: boolean };
    sunday?: { start?: string; end?: string; start2?: string; end2?: string; enabled?: boolean };
  };

  @Column({ default: '17:00' })
  clockOutTime!: string; // Expected clock-out time (HH:mm format, e.g., "17:00")

  @Column({ default: '08:00' })
  clockInTime!: string; // Expected clock-in time (HH:mm format, e.g., "08:00")

  // HR-set allowed clock-in geolocations (for clock-in/clock-out)
  @Column('simple-json', { nullable: true })
  clockInLocations?: Array<{
    id?: string | number;
    name?: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    enabled: boolean;
  }>;

  @OneToMany(() => User, user => user.company)
  users!: User[];

  @OneToMany(() => LeavePolicy, leavePolicy => leavePolicy.company)
  leavePolicies!: LeavePolicy[];

  @Column({ default: false })
  isDeleted!: boolean; // Soft delete flag

  @Column({ nullable: true })
  deletedAt?: Date; // When the company was soft-deleted

  @Column({ nullable: true })
  deletedBy?: number; // ID of the user who deleted it

  @Column({ type: 'decimal', precision: 12, scale: 2, nullable: true, default: 500000 })
  monthlyPayrollBudget?: number; // Monthly payroll budget for CEO metrics

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}

